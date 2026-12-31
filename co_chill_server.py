"""Cờ Chill pilot WSGI server: website, accounts, rooms and SQLite sync.

Local: python co_chill_server.py serve --port 8769
Production (single instance, persistent volume): gunicorn co_chill_server:application
The retired local-only app is kept for reference in old/legacy/.
"""
import argparse
import base64
import getpass
import hmac
import ipaddress
import json
import mimetypes
import os
from pathlib import Path
import re
import secrets
import shutil
import sqlite3
import tempfile
import time
from socketserver import ThreadingMixIn
from threading import Lock
from html import escape
from http import HTTPStatus
from http.cookies import SimpleCookie
from urllib.parse import parse_qs, unquote, urlsplit
from wsgiref.simple_server import make_server, WSGIRequestHandler, WSGIServer

from app.cloud_store import APIError, CloudStore, MAX_STATE_BYTES, SESSION_SECONDS, display_name, metrics, personal_export, sha, utc, verify_password
from app import board_card, content_store, daily_usage, player_safety, shared_games
from app.rules import Position
from app.online_rooms import GUEST_PREFIX, GUEST_RETENTION_DAYS, OnlineRooms
from app.static_version import content_version

ROOT = Path(__file__).resolve().parent
COOKIE = 'co_chill_session'
ROOM_COOKIE = 'co_chill_room_guest'
GUEST_ROOM_SECONDS = 24 * 3600
MAX_BODY = MAX_STATE_BYTES + 65536
SIGN_IN = ('/api/auth/login', '/api/auth/register', '/api/auth/recover')  # the writes that need no session yet
SHARES = '/api/account/shares'
CARD = re.compile('/(van|the)/([0-9A-Za-z-]{1,100})[.]png')   # the picture of a shared game or position


def same_token(given, expected):
    # compare_digest() raises an error on text that is not ASCII, so compare the bytes.
    return hmac.compare_digest(given.encode(), expected.encode())


class MemoryRateLimit:
    """Fixed-window counter in this process, for room polls only.

    A poll every 2 seconds per person must not be a database write (measured
    20/11/2026: tools/load_rooms.py). Writes and logins keep the SQLite limiter,
    whose counts survive restarts. One instance, one worker, as for presence.
    """

    def __init__(self, clock=None):
        self.clock, self.lock, self.windows = clock or (lambda: time.time()), Lock(), {}

    def hit(self, key, maximum, period):
        now = self.clock()
        with self.lock:
            start, count = self.windows.get(key, (now, 0))
            if start + period <= now:
                start, count = now, 0
            if count >= maximum:
                raise APIError(429, 'Có nhiều yêu cầu liên tiếp. Hãy chờ rồi thử lại.', 'rate_limited',
                               retryAfter=max(1, int(start + period - now)))
            self.windows[key] = (start, count + 1)
            if len(self.windows) > 10000:
                for old in [k for k, (begun, _) in self.windows.items() if begun + period <= now]:
                    del self.windows[old]


class CloudApplication:
    def __init__(self, db_path=None, public_origin=None, admin_totp_secret=None, static_root=None, engine=None,
                 trusted_proxies=None):
        self.store = CloudStore(db_path or os.environ.get('CO_CHILL_DB_PATH', str(ROOT / 'var/co_chill_accounts.sqlite3')),
                                os.environ.get('CO_CHILL_ADMIN_TOTP_SECRET', '') if admin_totp_secret is None else admin_totp_secret)
        self.public_origin = (os.environ.get('CO_CHILL_PUBLIC_ORIGIN', '') if public_origin is None else public_origin).rstrip('/')
        if trusted_proxies is None:
            trusted_proxies = os.environ.get('CO_CHILL_TRUSTED_PROXIES', '')
        self.trusted_proxies = frozenset(
            ipaddress.ip_address(value.strip())
            for value in trusted_proxies.split(',')
            if value.strip()
        )
        if self.public_origin:
            parsed = urlsplit(self.public_origin)
            if parsed.scheme not in ('http', 'https') or not parsed.netloc or parsed.path or parsed.query or parsed.fragment or parsed.username:
                raise ValueError('CO_CHILL_PUBLIC_ORIGIN must be one exact origin, for example https://co-chill.example.com.')
            if parsed.scheme != 'https' and parsed.hostname not in ('localhost', '127.0.0.1', '::1'):
                raise ValueError('Public origin requires HTTPS.')
        self.static_root = (Path(static_root) if static_root else ROOT / 'web').resolve()
        if engine is None:
            from app.pikafish import AnalysisEngine
            engine = AnalysisEngine()
        self.engine = engine
        self.rooms = OnlineRooms(self.store.path)
        self.room_reads = MemoryRateLimit()
        with self.store.connect(True) as db:
            db.execute('''CREATE TABLE IF NOT EXISTS room_guest_sessions (
                token_hash TEXT PRIMARY KEY, user_id TEXT UNIQUE NOT NULL,
                display_name TEXT NOT NULL, csrf TEXT NOT NULL,
                created_at REAL NOT NULL, expires_at REAL NOT NULL)''')
            shared_games.install(db)
            daily_usage.install(db)

    def valid_host(self, environ):
        host = environ.get('HTTP_HOST', '')
        if self.public_origin:
            return host.lower() == urlsplit(self.public_origin).netloc.lower()
        try:
            parsed = urlsplit('http://' + host)
            return parsed.hostname in ('localhost', '127.0.0.1', '::1') and not parsed.username and not parsed.path and not parsed.query and not parsed.fragment
        except ValueError:
            return False

    def expected_origin(self, environ):
        return self.public_origin or environ.get('wsgi.url_scheme', 'http') + '://' + environ.get('HTTP_HOST', '')

    def client_ip(self, environ):
        remote_addr = environ.get('REMOTE_ADDR', 'unknown')
        try:
            proxy_ip = ipaddress.ip_address(remote_addr)
        except ValueError:
            return remote_addr
        if proxy_ip not in self.trusted_proxies:
            return remote_addr
        try:
            return str(ipaddress.ip_address(environ.get('HTTP_X_REAL_IP', '')))
        except ValueError:
            return remote_addr

    def cookie(self, token='', clear=False, name=COOKIE, seconds=SESSION_SECONDS):
        value = f'{name}={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age={0 if clear else seconds}'
        if self.public_origin.startswith('https://'):
            value += '; Secure'
        return value

    @staticmethod
    def read_cookie(environ, name=COOKIE):
        cookie = SimpleCookie()
        try:
            cookie.load(environ.get('HTTP_COOKIE', ''))
            return cookie[name].value if name in cookie else ''
        except Exception:
            return ''

    @staticmethod
    def body(environ):
        if environ.get('CONTENT_TYPE', '').split(';')[0].strip().lower() != 'application/json':
            raise APIError(415, 'Yêu cầu cần JSON.')
        try:
            size = int(environ.get('CONTENT_LENGTH', '0'))
        except ValueError:
            raise APIError(400, 'Độ dài yêu cầu không hợp lệ.')
        if not 0 < size <= MAX_BODY:
            raise APIError(413, 'Yêu cầu trống hoặc quá lớn.')
        try:
            raw = environ['wsgi.input'].read(size)
            if len(raw) != size:
                raise ValueError('short body')
            data = json.loads(raw.decode(), parse_constant=lambda value: (_ for _ in ()).throw(ValueError(value)))
            if b'\\ud' in raw.lower():
                # Half an emoji, cut by a length limit in the page, cannot be stored: it becomes '?'.
                data = json.loads(json.dumps(data, ensure_ascii=False).encode('utf-8', 'replace'))
        except (UnicodeDecodeError, ValueError, RecursionError):
            raise APIError(400, 'JSON không hợp lệ.')
        if not isinstance(data, dict):
            raise APIError(400, 'JSON phải là object.')
        return data

    def response(self, start_response, status, payload, mime='application/json; charset=utf-8', headers=None, cache_control='no-store'):
        raw = json.dumps(payload, ensure_ascii=False, allow_nan=False).encode('utf-8') if mime.startswith('application/json') else payload
        response_headers = [('Content-Type', mime), ('Content-Length', str(len(raw))), ('Cache-Control', cache_control),
                            ('X-Content-Type-Options', 'nosniff'), ('Referrer-Policy', 'no-referrer'), ('X-Frame-Options', 'DENY'),
                            ('Permissions-Policy', 'camera=(), microphone=(), geolocation=()'),
                            ('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")]
        if self.public_origin.startswith('https://'):
            response_headers.append(('Strict-Transport-Security', 'max-age=31536000'))
        response_headers.extend(headers or [])
        start_response(f'{status} {HTTPStatus(status).phrase}', response_headers)
        return [raw]

    def __call__(self, environ, start_response):
        try:
            if not self.valid_host(environ):
                raise APIError(403, 'Địa chỉ máy chủ chưa được cấu hình.', 'invalid_host')
            path, method = environ.get('PATH_INFO', '/'), environ.get('REQUEST_METHOD', 'GET').upper()
            if not path.startswith('/api/'):
                if method not in ('GET', 'HEAD'):
                    raise APIError(405, 'Phương thức không được hỗ trợ.')
                card = CARD.fullmatch(path)
                if card:
                    png = self.card_picture(card[1], card[2], self.client_ip(environ))
                    return self.response(start_response, 200, b'' if method == 'HEAD' else png, 'image/png', [('X-Robots-Tag', 'noindex')])
                relative = 'index.html' if path == '/' else unquote(path).lstrip('/')
                if '\\' in relative or '\0' in relative or any(part.startswith('.') for part in relative.split('/')):
                    raise APIError(404, 'Không tìm thấy trang.')
                file = (self.static_root / relative).resolve()
                if not file.is_relative_to(self.static_root) or file.suffix.lower() not in {'.html', '.js', '.css', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.ico', '.woff2', '.txt', '.xml'} or not os.path.isfile(file):
                    raise APIError(404, 'Không tìm thấy trang.')
                mime = {'.js': 'text/javascript', '.css': 'text/css'}.get(file.suffix, mimetypes.guess_type(file.name)[0] or 'application/octet-stream')
                if mime.startswith('text/'):
                    mime += '; charset=utf-8'
                raw, query = file.read_bytes(), parse_qs(environ.get('QUERY_STRING', ''))
                if relative == 'index.html' and ('van' in query or 'the' in query):
                    raw = self.shared_page(raw, query)
                # A year of browser caching only when ?v= matches this exact content (tools/stamp_static_versions.py).
                # index.html is never cached, so a new deploy always points browsers at the new files.
                versioned = file.suffix.lower() != '.html' and query.get('v') == [content_version(raw)]
                return self.response(start_response, 200, b'' if method == 'HEAD' else raw, mime,
                                     cache_control='public, max-age=31536000, immutable' if versioned else 'no-store')
            write = method in ('POST', 'PUT', 'PATCH', 'DELETE')
            if method not in ('GET', 'POST', 'PUT', 'PATCH', 'DELETE'):
                raise APIError(405, 'Phương thức không được hỗ trợ.')
            if write and (environ.get('HTTP_ORIGIN', '') != self.expected_origin(environ) or environ.get('HTTP_SEC_FETCH_SITE', '') == 'cross-site'):
                raise APIError(403, 'Yêu cầu phải đến từ trang Cờ Chill đang mở.', 'origin_rejected')
            data = self.body(environ) if write else {}
            ip = self.client_ip(environ)
            if path.startswith('/api/auth/') and write:
                self.store.throttle('auth-ip', ip, 40, 900)
                if path in ('/api/auth/login', '/api/auth/recover'):
                    identity = data.get('username', '')
                    identity = identity.lower() if isinstance(identity, str) else ''
                    # Apart from each other: ten wrong passwords must not close the way back with the recovery code.
                    kind = 'auth' if path == '/api/auth/login' else 'recover'
                    # Counted per address first, so that a stranger's wrong passwords do not lock the owner out;
                    # the second limit covers many addresses that try the same account.
                    self.store.throttle(kind + '-user-ip', identity[:100] + ' ' + ip, 10, 900)
                    self.store.throttle(kind + '-user', identity[:100], 100, 900)
                elif path == '/api/auth/register':
                    self.store.throttle('register-ip', ip, 20, 3600)
            if path == '/api/usage' and method == 'POST':
                # Before the session is read: these sums have nothing to do with an account.
                self.store.throttle('usage', ip, daily_usage.DAILY_LIMIT, 86400)
                with self.store.connect(True) as db:
                    daily_usage.add(db, data, time.time())
                return self.response(start_response, 200, {'ok': True})
            token = self.read_cookie(environ)
            if path == '/api/rooms' or path.startswith('/api/rooms/'):
                status, result, extra = self.dispatch_rooms(token, path, method, data, environ)
                return self.response(start_response, status, result, headers=extra)
            # Room operations use their own short write transactions. Check live
            # server-owned rooms before entering the legacy API transaction.
            if path == '/api/engine/analyze' and write:
                with self.store.connect() as db:
                    actor = self.store.session(db, token)
                    actor = dict(actor) if actor else None
                if actor:
                    csrf = environ.get('HTTP_X_CSRF_TOKEN', '')
                    if not csrf or not same_token(csrf, actor['csrf']):
                        raise APIError(403, 'Mã bảo vệ phiên không hợp lệ. Hãy tải lại trang.', 'csrf_rejected')
                if actor and self.rooms.has_live_context(actor):
                    raise APIError(409, 'Kết thúc hoặc rời phần xem ván trực tuyến trước khi mở máy phân tích.', 'live_online_no_coaching')
            if path in SIGN_IN and write:
                guest = self.room_guest(environ)
                if guest and self.rooms.has_live_context(guest):
                    raise APIError(409, 'Hãy hoàn tất ván khách hoặc rời phần xem trước khi đổi tài khoản.', 'guest_game_live')
            if path.startswith('/api/public/'):
                self.store.throttle('public-read', ip, 120, 60)
                if write and path.endswith('/report'):
                    with self.store.connect() as db:
                        actor = self.store.session(db, token)
                    if actor:
                        self.limit_reports(actor['id'], ip)
            # Rate-limit before transaction: failure counters survive rollback.
            limited = SHARES if path.startswith(SHARES) else path
            if limited in ('/api/account', '/api/account/visibility', '/api/account/recovery-code', SHARES, '/api/engine/analyze', '/api/feedback') and write:
                self.store.throttle('action-' + limited, sha(token) if token else ip, 30 if path == '/api/engine/analyze' else 20, 60)
            with self.store.connect(transaction=write and path != '/api/engine/analyze') as db:
                user = self.store.session(db, token)
                if write and path not in SIGN_IN:
                    if not user:
                        raise APIError(401, 'Phiên đã hết hạn hoặc tài khoản vừa đăng nhập ở thiết bị khác.', 'session_expired')
                    csrf = environ.get('HTTP_X_CSRF_TOKEN', '')
                    if not csrf or not same_token(csrf, user['csrf']):
                        raise APIError(403, 'Mã bảo vệ phiên không hợp lệ. Hãy tải lại trang.', 'csrf_rejected')
                status, result, extra = self.dispatch(db, user, token, path, method, data, environ)
            return self.response(start_response, status, result, headers=extra)
        except APIError as exc:
            headers = [('Retry-After', str(exc.extra['retryAfter']))] if 'retryAfter' in exc.extra else []
            return self.response(start_response, exc.status, dict(error=exc.message, code=exc.code, **exc.extra), headers=headers)
        except Exception:
            # No request body, cookies, passwords, raw exception or learner text in logs.
            return self.response(start_response, 500, {'error': 'Không xử lý được yêu cầu. Dữ liệu chưa lưu đã được hoàn tác.', 'code': 'server_error'})

    def session_result(self, user, csrf=None):
        return {'authenticated': bool(user), 'user': self.store.user_view(user) if user else None, 'csrf': csrf or (user['csrf'] if user else None),
                'capabilities': {'accounts': True, 'cloudSync': True, 'passwordLogin': True, 'emailLogin': False, 'oauth': False, 'passwordRecovery': True, 'adminMfa': True, 'guestCloudSync': False,
                                 'onlineRooms': True, 'guestRooms': True, 'ranked': False, 'freeTextChat': False},
                'privacy': {'training': False, 'guestStorage': 'learning-browser-only', 'guestRoomStorage': 'server',
                            'deletion': 'server-hard-delete', 'maxStateBytes': MAX_STATE_BYTES}}

    def sign_in(self, db, user, headers, new_code):
        """A new session. With new_code also the next recovery code, which is in this one answer and nowhere else; staff has none."""
        code = self.store.new_recovery_code(db, user['id']) if new_code and user['role'] == 'user' else None
        token, csrf = self.store.new_session(db, user)
        headers.append(('Set-Cookie', self.cookie(token)))
        user = db.execute('SELECT * FROM users WHERE id=?', (user['id'],)).fetchone()
        return {**self.session_result(user, csrf), 'recoveryCode': code}

    def room_guest(self, environ):
        token = self.read_cookie(environ, ROOM_COOKIE)
        if not re.fullmatch(r'[0-9a-f]{64}', token):
            return None
        with self.store.connect() as db:
            row = db.execute('SELECT * FROM room_guest_sessions WHERE token_hash=? AND expires_at>?', (sha(token), time.time())).fetchone()
        if not row:
            return None
        return {'id': row['user_id'], 'displayName': row['display_name'], 'csrf': row['csrf'],
                'expiresAt': row['expires_at'], 'guest': True}

    def room_session_result(self, actor):
        guest = bool(actor and actor.get('guest'))
        return {'authenticated': bool(actor and not guest), 'guest': guest,
                'user': self.rooms.identity(actor) if actor else None,
                'csrf': actor['csrf'] if actor else None,
                'expiresAt': utc(actor['expiresAt']) if guest else None,
                'capabilities': {'onlineRooms': True, 'guestRooms': True, 'ranked': False,
                                 'freeTextChat': False, 'transport': 'polling'},
                'notice': 'Khách có phiên phòng 24 giờ; tiến độ học khách vẫn ở trình duyệt.' if guest else None}

    def limit_reports(self, person, ip):
        """In rooms and on profiles together, counted before the transaction like the other limits."""
        self.store.throttle('report', person, 10, 3600)
        self.store.throttle('report-ip', ip, 60, 3600)

    def dispatch_rooms(self, token, path, method, data, environ):
        """Authenticate in a short read connection, then let rooms transact.

        Guest tokens are separate capabilities, never account or admin sessions.
        No user/seat/role field supplied by a browser is trusted as identity.
        """
        ip = self.client_ip(environ)
        headers = []
        with self.store.connect() as db:
            user = self.store.session(db, token)
            user = dict(user) if user else None
        guest = self.room_guest(environ)
        # An expired or revoked account cookie must not silently downgrade to
        # a leftover guest identity (which could display another person's room).
        if token and not user:
            raise APIError(401, 'Phiên tài khoản đã hết hạn. Hãy đăng nhập lại.', 'session_expired')
        actor = user or guest
        if path == '/api/rooms/session' and method == 'GET':
            return 200, self.room_session_result(actor), headers
        if path == '/api/rooms/guest' and method == 'POST':
            if user:
                raise APIError(409, 'Bạn đang dùng tài khoản; không cần tạo phiên khách.', 'already_authenticated')
            if guest:
                return 200, self.room_session_result(guest), headers
            self.store.throttle('room-guest-ip', ip, 20, 3600)
            name = display_name(data.get('displayName', 'Khách Cờ Chill'))
            now, new_token, csrf = time.time(), secrets.token_hex(32), secrets.token_hex(32)
            actor = {'id': GUEST_PREFIX + secrets.token_hex(16), 'displayName': name, 'csrf': csrf,
                     'expiresAt': now + GUEST_ROOM_SECONDS, 'guest': True}
            with self.store.connect(True) as db:
                db.execute('DELETE FROM room_guest_sessions WHERE expires_at<=?', (now,))
                db.execute('INSERT INTO room_guest_sessions VALUES (?,?,?,?,?,?)',
                           (sha(new_token), actor['id'], name, csrf, now, actor['expiresAt']))
            headers.append(('Set-Cookie', self.cookie(new_token, name=ROOM_COOKIE, seconds=GUEST_ROOM_SECONDS)))
            return 201, self.room_session_result(actor), headers
        if not actor:
            raise APIError(401, 'Hãy đăng nhập hoặc chọn phiên khách để vào phòng.', 'room_session_required')
        write = method in ('POST', 'PUT', 'PATCH', 'DELETE')
        if write:
            self.store.throttle('room-write', actor['id'], 120, 60)
        else:
            self.room_reads.hit(actor['id'], 180, 60)
        if write:
            csrf = environ.get('HTTP_X_CSRF_TOKEN', '')
            if not csrf or not same_token(csrf, actor['csrf']):
                raise APIError(403, 'Mã bảo vệ phiên phòng không hợp lệ. Hãy tải lại trang.', 'csrf_rejected')
        if path == '/api/rooms/guest' and method == 'DELETE':
            if not guest or user:
                raise APIError(409, 'Đang dùng phiên tài khoản; thao tác này chỉ xóa phiên khách.', 'not_guest_session')
            with self.store.connect(True) as db:
                self.rooms.delete_identity(guest['id'], db=db)
                db.execute('DELETE FROM room_guest_sessions WHERE user_id=?', (guest['id'],))
            headers.append(('Set-Cookie', self.cookie(clear=True, name=ROOM_COOKIE)))
            return 200, {'deleted': True, 'guest': False}, headers
        if path == '/api/rooms':
            if method == 'GET':
                return 200, self.rooms.list_public(actor), headers
            if method == 'POST':
                return 201, self.rooms.create(actor, data), headers
        if path == '/api/rooms/match' and method == 'POST':
            return 200, self.rooms.match(actor, data), headers
        if path == '/api/rooms/history' and method == 'GET':
            return 200, self.rooms.history(actor), headers
        if path == '/api/rooms/blocks' and method == 'GET':
            return 200, self.rooms.blocks(actor), headers
        match = re.fullmatch(r'/api/rooms/blocks/([0-9a-f]{32})', path)
        if match and method == 'DELETE':
            return 200, self.rooms.unblock(actor, match[1]), headers
        match = re.fullmatch(r'/api/rooms/([0-9a-fA-F]{10})(?:/([a-z-]+))?', path)
        if match:
            code, action = match.groups()
            if method == 'POST' and action == 'report':
                self.limit_reports(actor['id'], ip)
                return 200, self.rooms.report(actor, code, data), headers
            if method == 'POST' and action == 'block':
                return 200, self.rooms.block(actor, code, data), headers
            if action is None and method == 'GET':
                return 200, self.rooms.snapshot(actor, code), headers
            if method == 'POST' and action in ('join', 'watch'):
                return 200, self.rooms.join(actor, code, spectator=action == 'watch'), headers
            if method == 'POST' and action:
                return 200, self.rooms.action(actor, code, action, data), headers
        raise APIError(404, 'Không tìm thấy thao tác phòng.', 'room_route_not_found')

    def shared(self, kind, code):
        """The game ('van') or the position ('the') of a link, None when the link is wrong or switched off."""
        if kind == 'the':
            return shared_games.position_from(code)
        with self.store.connect() as db:
            return shared_games.find(db, code)

    def card_picture(self, kind, code, ip):
        self.store.throttle('card-picture', ip, 60, 60)
        found = self.shared(kind, code)
        if not found:
            raise APIError(404, 'Không tìm thấy trang.')
        return shared_games.picture(found) if kind == 'van' else board_card.draw(found.board)

    def shared_page(self, raw, query):
        """index.html for the link of a shared game or position: the same page, but the card in a chat speaks of it and shows its board."""
        kind, english = 'van' if 'van' in query else 'the', query.get('lang') == ['en']
        code = query[kind][0]
        found = self.shared(kind, code)
        if not found:
            return raw   # the page itself says that the link is wrong or switched off
        title, text = (shared_games.preview if kind == 'van' else shared_games.position_preview)(found, english)
        picture = {'van': ('Bàn cờ lúc hết ván', 'The board at the end of the game'), 'the': ('Bàn cờ với thế này', 'The board with this position')}[kind][english]
        page = raw.decode('utf-8')
        for name, value in (('title', title), ('description', text)):
            page = re.sub(f'(<meta property="og:{name}" content=")[^"]*', lambda tag: tag[1] + escape(value), page, count=1)
        page = re.sub('<meta property="og:url" content="[^"]*', lambda tag: tag[0] + escape(f"?{kind}={code}{'&lang=en' if english else ''}"), page, count=1)
        page = re.sub('(<meta property="og:image" content="[^"]*/)[^"/]*">', lambda tag: f'{tag[1]}{kind}/{code}.png">\n  <meta property="og:image:alt" content="{picture}">', page, count=1)
        # For the people who were given the link, not for search engines.
        return re.sub('<link rel="canonical"[^>]*>', '<meta name="robots" content="noindex">', page, count=1).encode('utf-8')

    def shown(self, db, person, known):
        """A player as strangers see them: by name only while that person's own profile is public. known: accounts already read."""
        if person.startswith(GUEST_PREFIX):
            return {'name': 'Khách', 'kind': 'guest', 'publicId': None}
        if person not in known:
            known[person] = db.execute('SELECT * FROM users WHERE id=?', (person,)).fetchone()
        account = known[person]
        if not account:
            return {'name': 'Người chơi đã xóa', 'kind': 'deleted', 'publicId': None}
        if self.store.profile_visible(account):
            return {'name': account['display_name'], 'kind': 'public', 'publicId': account['public_id']}
        return {'name': 'Người chơi ẩn', 'kind': 'private', 'publicId': None}

    def public_profile(self, db, public_id):
        """Owner decisions 19/11/2026: only online games; opponents follow their own setting.

        Private, unset, locked, hidden, operator and unknown profiles all answer the same 404.
        """
        row = self.store.public_user(db, public_id)
        if not row:
            raise APIError(404, 'Không tìm thấy hồ sơ công khai.', 'profile_not_found')
        uid, people = row['id'], {}
        records = OnlineRooms.results_in_db(db, uid, limit=1000)
        totals = {'games': len(records), 'wins': 0, 'losses': 0, 'draws': 0}
        games = []
        for index, record in enumerate(records):
            side = 'w' if record['players']['w']['id'] == uid else 'b'
            winner = record.get('result', {}).get('winner')
            outcome = 'draw' if winner is None else 'win' if winner == side else 'loss'
            totals[{'draw': 'draws', 'win': 'wins', 'loss': 'losses'}[outcome]] += 1
            if index < 20:
                games.append({'gameId': record['gameId'], 'endedAt': utc(record['endedAt']), 'side': side, 'outcome': outcome,
                              'reason': record.get('result', {}).get('reason', ''), 'opponent': self.shown(db, record['players']['b' if side == 'w' else 'w']['id'], people),
                              'initialFen': record['initialFen'], 'moves': [m['move'] for m in record['moves']]})
        return {'publicId': row['public_id'], 'displayName': row['display_name'], 'joined': utc(row['created_at'])[:7],
                'totals': totals, 'games': games, 'source': 'server-recorded online games', 'ranked': False}

    def dispatch(self, db, user, token, path, method, data, environ):
        headers = []
        if path == '/api/health' and method == 'GET':
            return 200, {'ok': True, 'service': 'co-chill-v6', 'persistence': 'sqlite-single-instance',
                         'rooms': {'enabled': True, 'transport': 'polling', 'ranked': False, 'workers': 1}}, headers
        if path == '/api/session' and method == 'GET':
            return 200, self.session_result(user), headers
        if path == '/api/content' and method == 'GET':
            return 200, {'puzzles': content_store.list_content(db, published=True), 'updatedAt': utc()}, headers
        if path.startswith('/api/public/games/') and method == 'GET':
            return 200, shared_games.view(db, path[len('/api/public/games/'):], lambda person: self.shown(db, person, {})), headers
        if path.startswith('/api/public/') and method == 'GET':
            return 200, self.public_profile(db, path[len('/api/public/'):]), headers
        if path in SIGN_IN and method == 'POST':
            if user:
                raise APIError(409, 'Hãy đăng xuất trước khi đổi tài khoản.', 'already_authenticated')
            if path == '/api/auth/login':
                user = self.store.login(db, data)
                # Nobody has said that a code is saved: the account is older than the codes, or the page with the code was
                # closed or never arrived. So here is a new one.
                return 200, self.sign_in(db, user, headers, new_code=not user['recovery_at']), headers
            if path == '/api/auth/recover':
                return 200, self.sign_in(db, self.store.recover(db, data), headers, new_code=True), headers
            return 201, self.sign_in(db, self.store.create_user(db, data), headers, new_code=True), headers
        if not user:
            raise APIError(401, 'Hãy đăng nhập để dùng tính năng này.', 'authentication_required')
        uid = user['id']
        match = re.fullmatch(r'/api/public/([^/]+)/(report|block)', path)
        if match and method == 'POST':
            target = self.store.public_user(db, match[1])
            if not target:
                raise APIError(404, 'Không tìm thấy hồ sơ công khai.', 'profile_not_found')
            if target['id'] == uid:
                raise APIError(409, 'Đây là hồ sơ của bạn.', 'own_profile')
            if match[2] == 'report':
                player_safety.report(db, uid, target['id'], target['display_name'], data.get('reason'), 'profile')
                return 200, {'sent': True}, headers
            player_safety.block(db, uid, target['id'], target['display_name'])
            self.rooms.separate(db, uid, target['id'])
            return 200, {'blocked': True}, headers
        if path == '/api/auth/logout' and method == 'POST':
            db.execute('DELETE FROM sessions WHERE token_hash=?', (sha(token),))
            headers.append(('Set-Cookie', self.cookie(clear=True)))
            return 200, {'ok': True}, headers
        if path == '/api/account/visibility' and method == 'POST':
            return 200, {'user': self.store.user_view(self.store.set_profile_visibility(db, user, data))}, headers
        if path == '/api/account/recovery-code' and method == 'POST':
            code = None
            if data.get('saved') is True:
                self.store.recovery_code_saved(db, uid)
            else:
                if not verify_password(data.get('currentPassword'), user['password_hash']):
                    raise APIError(401, 'Mật khẩu hiện tại chưa đúng.', 'invalid_credentials')
                if user['role'] != 'user':
                    raise APIError(409, 'Tài khoản quản trị không dùng mã khôi phục.', 'operator_no_recovery')
                code = self.store.new_recovery_code(db, uid)
            return 200, {'recoveryCode': code, 'user': self.store.user_view(self.store.session(db, token))}, headers
        if path == '/api/account' and method == 'PATCH':
            updated = self.store.update_account(db, user, data)
            if 'newPassword' in data:
                # Whoever knew the old password may have made a code of their own: it ends together with that password.
                return 200, self.sign_in(db, updated, headers, new_code=True), headers
            return 200, {'user': self.store.user_view(updated)}, headers
        if path == '/api/account' and method == 'DELETE':
            if not verify_password(data.get('password'), user['password_hash']):
                raise APIError(401, 'Mật khẩu hiện tại chưa đúng.', 'invalid_credentials')
            if user['role'] == 'admin':
                raise APIError(409, 'Tài khoản chủ quản trị cần được bàn giao quyền trên máy chủ trước khi xóa.', 'owner_deletion_requires_operator')
            self.rooms.delete_identity(uid, db=db)
            self.store.delete_user(db, uid)
            headers.append(('Set-Cookie', self.cookie(clear=True)))
            return 200, {'ok': True, 'deleted': True, 'notice': 'Đã xóa tài khoản, tiến độ và phản hồi trên cơ sở dữ liệu đang chạy. Bản xuất hoặc bản sao lưu do người vận hành giữ cần được xóa riêng.'}, headers
        if path == '/api/state' and method == 'GET':
            return 200, self.store.state(db, uid), headers
        if path == '/api/state' and method == 'PUT':
            before = self.store.state(db, uid)['state'] if shared_games.listed(db, uid) else None
            saved = self.store.save_state(db, uid, data)
            if before:
                shared_games.follow(db, uid, before, data['state'])
            return 200, saved, headers
        if path == SHARES and method == 'POST':
            return 200, {'share': shared_games.share(db, uid, data)}, headers
        match = re.fullmatch(SHARES + '(?:/([0-9a-f]{16}))?', path)
        if match and (method == 'DELETE' or method == 'GET' and not match[1]):
            if method == 'DELETE':
                shared_games.end(db, uid, match[1])
            return 200, {'shares': shared_games.listed(db, uid)}, headers
        if path == '/api/export' and method == 'GET':
            state = self.store.state(db, uid)
            state['state'] = personal_export(state['state'])
            feedback = [self.feedback_view(row) for row in db.execute('SELECT id,category,message,context,status,created_at,updated_at FROM feedback WHERE user_id=? ORDER BY created_at', (uid,))]
            return 200, {'format': 'co-chill-account-export-v1', 'exportedAt': utc(), 'account': self.store.user_view(user), **state, 'feedback': feedback,
                         'onlineGames': self.rooms.history(user, db=db)['games'], 'sharedGames': shared_games.listed(db, uid),
                         'blockedPlayers': player_safety.blocks(db, uid), 'playerReports': player_safety.sent(db, uid),
                         'answerKeysIncluded': False, 'notice': 'Bản sao dữ liệu cá nhân để đọc; không bao gồm khóa đáp án hoặc dùng như bản sao lưu toàn database.'}, headers
        if path == '/api/feedback' and method == 'POST':
            category, message = data.get('category', 'other'), data.get('message')
            if category not in ('rules', 'analysis', 'interface', 'account', 'content', 'other') or not isinstance(message, str) or not 1 <= len(message.strip()) <= 3000:
                raise APIError(400, 'Chọn loại phản hồi và viết từ 1 đến 3.000 ký tự.')
            context = data.get('context', '')
            if isinstance(context, dict):
                if set(context) - {'route', 'puzzleId'} or any(value is not None and (not isinstance(value, str) or len(value) > 200) for value in context.values()):
                    raise APIError(400, 'Phản hồi chỉ đính kèm trang và mã bài; không đính kèm câu trả lời riêng tư.')
                context = json.dumps(context, ensure_ascii=False)
            if not isinstance(context, str) or len(context) > 500:
                raise APIError(400, 'Thông tin vị trí phản hồi quá dài.')
            fid, now = secrets.token_hex(16), time.time()
            db.execute('INSERT INTO feedback VALUES (?,?,?,?,?,?,?,?)', (fid, uid, category, message.strip(), context, 'new', now, now))
            return 201, {'id': fid, 'status': 'new', 'createdAt': utc(now)}, headers
        if path == '/api/feedback' and method == 'GET':
            return 200, {'feedback': [self.feedback_view(row) for row in db.execute('SELECT id,category,message,context,status,created_at,updated_at FROM feedback WHERE user_id=? ORDER BY created_at DESC LIMIT 100', (uid,))]}, headers
        if path == '/api/engine/status' and method == 'GET':
            return 200, self.engine.status(), headers
        if path == '/api/engine/analyze' and method == 'POST':
            purpose = data.get('purpose', 'review-scan')
            if purpose not in ('review', 'review-scan', 'practice', 'lesson', 'line-check', 'bot'):
                raise APIError(400, 'Mục đích phân tích không hợp lệ.')
            if 'requireStrong' in data and type(data['requireStrong']) is not bool:
                raise APIError(400, 'requireStrong phải là true hoặc false.', 'invalid_engine_policy')
            # Bot level 1–7 (docs/BOT_LEVELS.md): the server decides nodes and MultiPV;
            # the client only names the level, and only for the bot's own move.
            level = data.get('level')
            if level is not None and (purpose != 'bot' or type(level) is not int or not 1 <= level <= 7):
                raise APIError(400, 'Cấp máy chỉ dùng cho nước của máy và phải từ 1 đến 7.', 'invalid_bot_level')
            state = self.store.state(db, uid)['state']
            state = state.get('learning', state.get('state', state))
            games = state.get('games', []) if isinstance(state, dict) else []
            games = games if isinstance(games, list) else []
            # Online reviews use the server's completed record, not a modified
            # client JSON claiming that a different game has already finished.
            if purpose in ('review', 'review-scan') and str(data.get('gameId', '')).startswith('online-'):
                verified = next((g for g in self.rooms.history(user, db=db)['games'] if g['id'] == data['gameId']), None)
                if not verified:
                    raise APIError(409, 'Chưa có biên bản online hoàn tất của bạn để xem lại.', 'online_game_not_finished')
                games = [g for g in games if isinstance(g, dict) and g.get('id') != data['gameId']] + [verified]
            active = any(isinstance(g, dict) and isinstance(g.get('status'), dict) and g['status'].get('over') is not True for g in games)
            if active and purpose != 'bot':
                raise APIError(409, 'Kết thúc ván đang chơi trước khi mở phân tích hoặc hướng dẫn.', 'live_game_no_coaching')
            self.validate_engine_context(state, games, data, purpose)
            if data.get('mode', 'quick') not in ('quick', 'deep'):
                raise APIError(400, 'Chế độ phân tích không hợp lệ.')
            try:
                result = self.engine.analyze(data.get('fen'), moves=data.get('moves'), selected_move=data.get('selected_move', data.get('selectedMove')),
                                             mode=data.get('mode', 'quick'), purpose=purpose, owner=uid, level=level)
            except ValueError as exc:
                raise APIError(400, str(exc), 'invalid_position')
            except Exception as exc:
                if exc.__class__.__name__ == 'EngineUnavailable':
                    raise APIError(429, 'Máy phân tích đang bận. Bản nháp của bạn vẫn được giữ.', 'engine_busy', retryAfter=5)
                raise
            if data.get('requireStrong') is True and result.get('fallback') is not False:
                # A request for the configured strong engine must never silently
                # consume a shallow local score or move, even when the adapter
                # recovers from an unavailable binary by producing a fallback.
                raise APIError(503, 'Pikafish chưa sẵn sàng. Bản nháp vẫn được giữ; hãy thử lại hoặc chọn bài đã được duyệt.',
                               'engine_unavailable', retryAfter=5)
            if purpose == 'bot':
                result = {key: result.get(key) for key in ('best_move', 'engine', 'engine_name', 'fallback', 'status', 'warnings', 'provenance', 'bot')}
            # A room may have started while a slow engine request was running.
            if self.rooms.has_live_context(user):
                raise APIError(409, 'Ván trực tuyến đang hoạt động; kết quả phân tích đã được bỏ.', 'live_online_no_coaching')
            return 200, result, headers
        if not path.startswith('/api/admin/'):
            raise APIError(404, 'Không tìm thấy chức năng.')
        if user['role'] not in ('admin', 'report'):
            raise APIError(403, 'Bạn không có quyền quản trị.', 'forbidden')
        if method != 'GET' and user['role'] != 'admin':
            raise APIError(403, 'Vai trò này chỉ được xem báo cáo.', 'read_only_role')
        if user['role'] == 'report' and not (path in ('/api/admin/stats', '/api/admin/users') or re.fullmatch(r'/api/admin/users/[0-9a-f]{32}', path)):
            raise APIError(403, 'Vai trò báo cáo chỉ xem thống kê, danh sách tài khoản và biên bản; không xem phản hồi riêng hoặc bản nháp nội dung.', 'report_scope')
        query = parse_qs(environ.get('QUERY_STRING', ''))
        if path == '/api/admin/stats' and method == 'GET':
            try:
                days = int(query.get('days', ['7'])[0])
            except ValueError:
                raise APIError(400, 'Số ngày không hợp lệ.')
            if days not in (1, 7, 30, 90, 365):
                raise APIError(400, 'Chọn 1, 7, 30, 90 hoặc 365 ngày.')
            return 200, {**self.store.stats(db, days), 'usage': daily_usage.table(db, time.time())}, headers
        if path == '/api/admin/users' and method == 'GET':
            try:
                offset = max(0, int(query.get('offset', ['0'])[0]))
                limit = min(100, max(1, int(query.get('limit', ['50'])[0])))
            except ValueError:
                raise APIError(400, 'Phân trang không hợp lệ.')
            return 200, self.store.admin_users(db, query.get('q', [''])[0][:100], limit, offset), headers
        match = re.fullmatch(r'/api/admin/users/([0-9a-f]{32})(/lock|/profile)?', path)
        if match:
            target = db.execute('SELECT * FROM users WHERE id=?', (match[1],)).fetchone()
            if not target:
                raise APIError(404, 'Không có tài khoản này.')
            if not match[2] and method == 'GET':
                state = self.store.state(db, target['id'])['state']
                state = state.get('learning', state.get('state', state))
                games = state.get('games', []) if isinstance(state, dict) else []
                public_games = []
                for g in games if isinstance(games, list) else []:
                    if not isinstance(g, dict):
                        continue
                    moves = g.get('moves', [])
                    moves = [m.get('move') if isinstance(m, dict) else m for m in moves] if isinstance(moves, list) else []
                    public_games.append({'id': str(g.get('id', ''))[:100], 'title': str(g.get('title', 'Ván đã đồng bộ'))[:120], 'fen': str(g.get('fen', ''))[:200], 'initialFen': str(g.get('initialFen', g.get('startFen', '')))[:200],
                                         'moves': [m for m in moves if isinstance(m, str) and re.fullmatch('[a-i][0-9][a-i][0-9]', m)],
                                         'over': bool(isinstance(g.get('status'), dict) and g['status'].get('over'))})
                return 200, {'user': self.store.staff_view(target), 'metrics': metrics(state), 'games': public_games, 'privateAnswersIncluded': False}, headers
            if match[2] == '/profile' and method == 'POST':
                hidden = self.store.hide_profile(db, target, data)
                db.execute('INSERT INTO audit(actor_id,subject_id,action,created_at) VALUES (?,?,?,?)', (uid, target['id'], 'profile-hide' if hidden else 'profile-show', time.time()))
                return 200, {'ok': True, 'hidden': hidden}, headers
            if match[2] == '/lock' and method == 'POST':
                if target['role'] == 'admin' or target['id'] == uid:
                    raise APIError(409, 'Không khóa tài khoản quản trị bằng chức năng này.')
                if not isinstance(data.get('locked'), bool):
                    raise APIError(400, 'Cần chọn khóa hoặc mở khóa.')
                locked = data['locked']
                until = None
                reason = data.get('reason', '')
                if locked:
                    if not isinstance(reason, str) or not 3 <= len(reason.strip()) <= 500:
                        raise APIError(400, 'Cần nêu lý do khóa từ 3 đến 500 ký tự.')
                    try:
                        from datetime import datetime
                        expires = datetime.fromisoformat(str(data.get('until', '')).replace('Z', '+00:00'))
                        if expires.tzinfo is None:
                            raise ValueError('timezone required')
                        until = expires.timestamp()
                    except (ValueError, OverflowError):
                        raise APIError(400, 'Cần thời điểm kết thúc khóa có múi giờ.')
                    if not time.time() < until <= time.time() + 365 * 86400:
                        raise APIError(400, 'Thời hạn khóa cần ở tương lai và không quá một năm.')
                db.execute('UPDATE users SET locked_until=?,lock_reason=? WHERE id=?', (until, reason.strip() if locked else '', target['id']))
                db.execute('DELETE FROM sessions WHERE user_id=?', (target['id'],))
                db.execute('INSERT INTO audit(actor_id,subject_id,action,created_at) VALUES (?,?,?,?)', (uid, target['id'], 'lock' if locked else 'unlock', time.time()))
                return 200, {'ok': True, 'locked': locked, 'until': utc(until) if until else None}, headers
        if path == '/api/admin/player-reports' and method in ('GET', 'PATCH'):
            if method == 'PATCH':
                player_safety.close(db, data)
                db.execute('INSERT INTO audit(actor_id,action,created_at) VALUES (?,?,?)', (uid, 'player-reports', time.time()))
            return 200, player_safety.for_operator(db), headers
        if path == '/api/admin/feedback' and method == 'GET':
            return 200, {'feedback': [self.feedback_view(row) for row in db.execute('SELECT id,user_id,category,message,context,status,created_at,updated_at FROM feedback ORDER BY created_at DESC LIMIT 200')]}, headers
        if path == '/api/admin/content' and method == 'GET':
            return 200, {'content': content_store.list_content(db)}, headers
        if path == '/api/admin/content' and method == 'POST':
            return 201, {'content': content_store.create(db, uid, data)}, headers
        match = re.fullmatch(r'/api/admin/content/(custom-[0-9a-f]{32})', path)
        if match and method == 'PATCH':
            return 200, {'content': content_store.update(db, uid, match[1], data)}, headers
        match = re.fullmatch(r'/api/admin/feedback/([0-9a-f]{32})', path)
        if match and method == 'PATCH':
            if data.get('status') not in ('new', 'reviewing', 'resolved', 'declined'):
                raise APIError(400, 'Trạng thái phản hồi không hợp lệ.')
            cursor = db.execute('UPDATE feedback SET status=?,updated_at=? WHERE id=?', (data['status'], time.time(), match[1]))
            if not cursor.rowcount:
                raise APIError(404, 'Không tìm thấy phản hồi.')
            db.execute('INSERT INTO audit(actor_id,action,created_at) VALUES (?,?,?)', (uid, 'feedback-status', time.time()))
            return 200, {'ok': True, 'status': data['status']}, headers
        raise APIError(404, 'Không tìm thấy chức năng.')

    @staticmethod
    def feedback_view(row):
        result = dict(row)
        result['createdAt'] = utc(result.pop('created_at'))
        result['updatedAt'] = utc(result.pop('updated_at'))
        if 'user_id' in result:
            result['userId'] = result.pop('user_id')
        return result

    @staticmethod
    def validate_engine_context(state, games, data, purpose):
        """Validate analysis against synced context, not a client 'reflected' flag.

        Review scans necessarily send candidate analysis to the frontend before
        reflection; the UI must keep it hidden. This is an educational boundary,
        not server-authoritative anti-cheat (the user's own sync state is editable).
        """
        try:
            requested = Position.from_fen(data.get('fen'))
        except ValueError as exc:
            raise APIError(400, str(exc), 'invalid_position')
        moves = data.get('moves') or []
        if not isinstance(moves, list) or len(moves) > 600 or any(not isinstance(m, str) for m in moves):
            raise APIError(400, 'Lịch sử nước đi không hợp lệ.', 'invalid_history')
        if purpose == 'practice':
            session = state.get('session') if isinstance(state, dict) else None
            session = session if isinstance(session, dict) else {}
            answers = session.get('firstAnswers') or session.get('answers')
            responded = session.get('unknown') is True or (isinstance(answers, list) and len(answers) == 3 and all(isinstance(a, str) and a.strip() for a in answers))
            puzzle = session.get('puzzle')
            try:
                expected = Position.from_fen(puzzle.get('fen') if isinstance(puzzle, dict) else None)
            except ValueError:
                expected = None
            candidate = session.get('firstCandidate') or session.get('candidate')
            responded = responded and (session.get('unknown') is True or (expected is not None and candidate in expected.legal_moves()))
            if session.get('stage') not in ('explain', 'retry', 'complete', 'summary') or not responded or not expected or expected.fen() != requested.fen() or moves:
                raise APIError(409, 'Hãy gửi suy nghĩ hoặc xin trợ giúp trong bài trước khi mở phân tích.', 'reflection_required')
            return
        if purpose == 'lesson':
            # A stop of a model game (web/model-games.js). The learner's answer stays in the tab, so there is
            # nothing here to check it against; the page asks only after it has shown the move of the game.
            if moves:
                raise APIError(400, 'Lịch sử nước đi không hợp lệ.', 'invalid_history')
            return
        if purpose == 'line-check':
            # A multi-move exercise move outside the reviewed tree (docs/PROJECT.md §2): only the
            # move the synced draft is waiting on, after the three first answers. The server does
            # not hold the exercise trees, so the position is the client's, like the draft itself.
            line = state.get('lineSession') if isinstance(state, dict) else None
            line = line if isinstance(line, dict) else {}
            pending = line.get('pendingVerification')
            pending = pending if isinstance(pending, dict) else {}
            answers = line.get('firstAnswers')
            responded = isinstance(answers, list) and len(answers) == 3 and all(isinstance(a, str) and a.strip() for a in answers)
            selected = data.get('selected_move', data.get('selectedMove'))
            if (line.get('stage') != 'awaiting_verification' or not responded or not isinstance(selected, str)
                    or pending.get('move') != selected or pending.get('nodeId') != line.get('nodeId') or moves):
                raise APIError(409, 'Hãy gửi suy nghĩ và thử nước trong bài trước khi nhờ Pikafish kiểm tra.', 'reflection_required')
            if selected not in requested.legal_moves():
                raise APIError(409, 'Nước cần kiểm tra không hợp lệ ở thế cờ này.', 'position_mismatch')
            return
        game = next((g for g in games if isinstance(g, dict) and g.get('id') == data.get('gameId')), None)
        if not game:
            raise APIError(409, 'Đồng bộ ván trước khi yêu cầu máy phân tích.', 'game_not_synced')
        recorded = game.get('moves', [])
        if not isinstance(recorded, list) or len(recorded) > 600:
            raise APIError(400, 'Lịch sử ván quá dài hoặc chưa hợp lệ.', 'invalid_history')
        recorded = [m.get('move') if isinstance(m, dict) else m for m in recorded]
        if any(not isinstance(m, str) for m in recorded):
            raise APIError(400, 'Lịch sử ván chưa hợp lệ.', 'invalid_history')
        status = game.get('status')
        status = status if isinstance(status, dict) else {}
        try:
            initial = Position.from_fen(game.get('initialFen', game.get('startFen')))
            if purpose == 'bot':
                current = initial
                for move in recorded:
                    current = current.play(move)
                if status.get('over') is True or game.get('mode') != 'bot' or game.get('player') not in ('w', 'b') or current.turn == game['player']:
                    raise APIError(409, 'Chỉ tính nước cho lượt của máy trong ván đang chơi.', 'not_bot_turn')
                if not ((requested.fen() == current.fen() and not moves) or (requested.fen() == initial.fen() and moves == recorded)):
                    raise APIError(409, 'Thế cờ không khớp lượt máy đã đồng bộ.', 'position_mismatch')
            else:
                if status.get('over') is not True:
                    raise APIError(409, 'Ván chưa kết thúc.', 'live_game_no_coaching')
                if requested.fen() != initial.fen() or len(moves) > len(recorded) or moves != recorded[:len(moves)]:
                    raise APIError(409, 'Vị trí phân tích không khớp biên bản đã đồng bộ.', 'position_mismatch')
                selected = data.get('selected_move', data.get('selectedMove'))
                if selected is not None and (len(moves) >= len(recorded) or selected != recorded[len(moves)]):
                    raise APIError(409, 'Nước cần so sánh không khớp biên bản.', 'position_mismatch')
                current = initial
                for move in moves:
                    current = current.play(move)
                if selected is not None:
                    current.play(selected)
        except (ValueError, TypeError) as exc:
            raise APIError(400, 'Biên bản hoặc thế cờ chứa nước không hợp lệ.', 'invalid_history') from exc


_application = None
_application_lock = Lock()


def application(environ, start_response):
    """Lazy factory avoids creating a database just by importing test helpers."""
    global _application
    if _application is None:
        with _application_lock:
            if _application is None:
                _application = CloudApplication()
    return _application(environ, start_response)


class QuietHandler(WSGIRequestHandler):
    def log_message(self, fmt, *args):
        pass  # Never log cookies, query strings or learner content.


class LocalThreadedServer(ThreadingMixIn, WSGIServer):
    """Threaded WSGI server used by `serve`, locally and by deploy/cochill.service
    (Gunicorn is optional, see deploy/DEPLOY_GCP_VI.md §8). One process, one worker."""
    daemon_threads = True
    # socketserver's default listen backlog is 5: with a few hundred people polling,
    # bursts of new connections were refused (tools/load_rooms.py, 21/11/2026).
    request_queue_size = 128


def check_backup(path):
    """Try a restore without touching anything: copy the backup to a private temporary folder and open the copy.

    Raises ValueError (or sqlite3.Error) when the copy could not take the place of the live database. The copy holds
    private user data, so it is deleted before this returns.
    """
    source = Path(path)
    if not source.is_file():
        raise ValueError('There is no such file.')
    with tempfile.TemporaryDirectory(prefix='co-chill-restore-') as folder:
        copy = Path(folder) / 'restored.sqlite3'
        shutil.copyfile(source, copy)
        db = sqlite3.connect(copy)
        try:
            # Before the store opens it: the store would add the tables that are missing.
            tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if not {'users', 'states', 'online_results'} <= tables:
                raise ValueError('This is not a Cờ Chill database.')
            damage = [row[0] for row in db.execute('PRAGMA integrity_check')]
            if damage != ['ok']:
                raise ValueError('SQLite found damage: ' + damage[0])
            if db.execute('PRAGMA foreign_key_check').fetchone():
                raise ValueError('Some rows belong to an account that is not in the file.')
        finally:
            db.close()
        store = CloudApplication(db_path=copy, public_origin='', admin_totp_secret='', engine=False, trusted_proxies='').store
        with store.connect() as db:
            users = db.execute('SELECT id,last_activity FROM users').fetchall()
            if db.execute('SELECT 1 FROM users WHERE id NOT IN (SELECT user_id FROM states)').fetchone():
                raise ValueError('An account has no place for its progress.')
            progress = sum(bool(store.state(db, user['id'])['state']) for user in users)
            games = db.execute('SELECT COUNT(*) FROM online_results').fetchone()[0]
        latest = max((user['last_activity'] or 0 for user in users), default=0)
        return {'accounts': len(users), 'progress': progress, 'onlineGames': games, 'lastActivity': utc(latest) if latest else None}


def delete_account_by_username(store, username, confirm=False):
    """Operator deletion on request, e.g. from a parent when the learner forgot the password.

    Preview by default. With confirm, removes exactly what the account's own deletion
    (DELETE /api/account) removes; backups keep older copies until they rotate.
    """
    with store.connect(True) as db:
        user = db.execute('SELECT * FROM users WHERE username=?', (username,)).fetchone()
        if not user:
            raise ValueError('No account with this username; nothing changed.')
        if user['role'] == 'admin':
            raise ValueError('The owner admin cannot be deleted here; hand the role over on the server first.')
        state = db.execute('SELECT data FROM states WHERE user_id=?', (user['id'],)).fetchone()
        summary = {'username': user['username'], 'displayName': user['display_name'], 'role': user['role'],
                   'createdAt': utc(user['created_at']), 'lastActivity': utc(user['last_activity']) if user['last_activity'] else None,
                   'hasProgress': bool(state and state['data'] not in ('', '{}')),
                   'feedback': db.execute('SELECT COUNT(*) FROM feedback WHERE user_id=?', (user['id'],)).fetchone()[0],
                   'onlineGames': len(OnlineRooms.results_in_db(db, user['id'])), 'deleted': False}
        if confirm:
            OnlineRooms.delete_identity_in_db(db, user['id'])
            store.delete_user(db, user['id'])
            summary['deleted'] = True
        return summary


def recovery_code_by_username(store, username, confirm=False):
    """For somebody who has neither the password nor a code, once the operator is sure who is asking.

    Preview by default. With confirm, makes a code to hand over: that person then sets a password alone, so the
    operator never knows it, and the code is used up.
    """
    with store.connect(True) as db:
        user = store.named(db, username)
        if not user:
            raise ValueError('No account with this username; nothing changed.')
        if user['role'] != 'user':
            raise ValueError('Only a learner account has a recovery code; nothing changed.')
        code = None
        if confirm:
            code = store.new_recovery_code(db, user['id'])
            db.execute('INSERT INTO audit(subject_id,action,created_at) VALUES (?,?,?)', (user['id'], 'recovery-code', time.time()))
        return {'username': user['username'], 'displayName': user['display_name'], 'createdAt': utc(user['created_at']),
                'lastActivity': utc(user['last_activity']) if user['last_activity'] else None,
                'savedCodeAt': utc(user['recovery_at']) if user['recovery_at'] else None, 'recoveryCode': code}


def main():
    parser = argparse.ArgumentParser(description='Cờ Chill accounts, sync and website (single-instance SQLite pilot)')
    parser.add_argument('command', nargs='?', choices=('serve', 'create-admin', 'create-report', 'backup', 'prune-inactive', 'prune-rooms', 'check-backup', 'delete-account', 'recovery-code', 'generate-admin-totp'), default='serve')
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=int(os.environ.get('PORT', '8769')))
    parser.add_argument('--db', default=os.environ.get('CO_CHILL_DB_PATH', str(ROOT / 'var/co_chill_accounts.sqlite3')))
    parser.add_argument('--username')
    parser.add_argument('--output')
    parser.add_argument('--file', help='check-backup: the backup file to try')
    parser.add_argument('--confirm', action='store_true')
    parser.add_argument('--days', type=int, default=GUEST_RETENTION_DAYS, help='prune-rooms: keep this many days (default %(default)s)')
    args = parser.parse_args()
    if args.command == 'generate-admin-totp':
        print('Keep this setup secret private. Add it to your authenticator and CO_CHILL_ADMIN_TOTP_SECRET environment variable; never commit it:')
        print(base64.b32encode(secrets.token_bytes(20)).decode().rstrip('='))
        return
    if args.command == 'serve':
        app = CloudApplication(db_path=args.db)
        with make_server(args.host, args.port, app, server_class=LocalThreadedServer, handler_class=QuietHandler) as server:
            print(f'Co Chill: http://{args.host}:{server.server_port} (Ctrl+C to stop)', flush=True)
            server.serve_forever()
        return
    if args.command == 'check-backup':  # before the store: this command never opens the live database
        if not args.file:
            parser.error('--file is required (a backup file)')
        try:
            found = check_backup(args.file)
        except (ValueError, OSError, sqlite3.Error) as exc:
            print(f'NOT USABLE: {exc}')
            raise SystemExit(1)
        print(f"Accounts: {found['accounts']} | with synced progress: {found['progress']} | finished online games: {found['onlineGames']}")
        print(f"Latest activity in it: {found['lastActivity'] or 'none'}")
        print('USABLE. A copy opened with this version of the server and every saved progress could be read. The backup and the live database were not changed.')
        return
    store = CloudStore(args.db, os.environ.get('CO_CHILL_ADMIN_TOTP_SECRET', ''))
    if args.command in ('create-admin', 'create-report'):
        if not args.username:
            parser.error('--username is required')
        if args.command == 'create-admin' and not store.admin_totp_secret:
            parser.error('Set CO_CHILL_ADMIN_TOTP_SECRET first; owner admin requires an authenticator.')
        password = getpass.getpass('Password (10+ characters, hidden): ')
        if password != getpass.getpass('Confirm password: '):
            parser.error('Passwords do not match')
        with store.connect(True) as db:
            if args.command == 'create-admin' and db.execute("SELECT 1 FROM users WHERE role='admin'").fetchone():
                parser.error('An owner admin already exists. Do not create a backdoor account.')
            user = store.create_user(db, {'username': args.username, 'password': password}, 'admin' if args.command == 'create-admin' else 'report')
            print('Created ' + user['role'] + ' account: ' + user['username'])
    elif args.command == 'backup':
        if not args.output:
            parser.error('--output is required (new path only)')
        store.backup(args.output)
        print('Backup created. It contains private user data; protect it and apply deletion requests to backups separately.')
    elif args.command == 'prune-inactive':
        with store.connect(True) as db:
            ids = [row['id'] for row in db.execute("SELECT id FROM users WHERE role!='admin' AND last_activity<?", (time.time() - 365 * 86400,))]
            if args.confirm:
                for uid in ids:
                    OnlineRooms.delete_identity_in_db(db, uid)
                    store.delete_user(db, uid)
            print(f'{len(ids)} inactive accounts ' + ('deleted.' if args.confirm else 'eligible. Run with --confirm to delete. Admin owner is excluded.'))
    elif args.command == 'delete-account':
        if not args.username:
            parser.error('--username is required')
        try:
            info = delete_account_by_username(store, args.username, confirm=args.confirm)
        except ValueError as exc:
            parser.error(str(exc))
        print(f"Account: {info['username']} | display name: {info['displayName']} | role: {info['role']}")
        print(f"Created {info['createdAt']} | last activity {info['lastActivity'] or 'never'}")
        print(f"Synced progress: {'yes' if info['hasProgress'] else 'no'} | feedback: {info['feedback']} | finished online games: {info['onlineGames']}")
        print('Deleted. Finished online games stay for the other player under the deleted-player name. Backups still hold old copies until they rotate.'
              if info['deleted'] else 'Preview only; nothing changed. Check the details above, then run again with --confirm to delete this account.')
    elif args.command == 'recovery-code':
        if not args.username:
            parser.error('--username is required')
        try:
            info = recovery_code_by_username(store, args.username, confirm=args.confirm)
        except ValueError as exc:
            parser.error(str(exc))
        print(f"Account: {info['username']} | display name: {info['displayName']}")
        print(f"Created {info['createdAt']} | last activity {info['lastActivity'] or 'never'} | saved a code: {info['savedCodeAt'] or 'never'}")
        if info['recoveryCode']:
            print(f"New recovery code: {info['recoveryCode']}")
            print('It is shown only now and works once, under "Forgot your password?" on the sign-in page. Give it to the owner of this account alone.')
        else:
            print('Preview only; nothing changed. Make sure who is asking, then run again with --confirm to make a new code.')
    elif args.command == 'prune-rooms':
        if args.days < 1:
            parser.error('--days must be at least 1')
        with store.connect(True) as db:
            counts = OnlineRooms.prune_in_db(db, days=args.days, confirm=args.confirm)
        print(f"Rooms idle over {args.days} days: {counts['rooms']}")
        print(f"Finished games with a guest older than {args.days} days: {counts['guestGamesAnonymized']} keep the account player's copy "
              f"(guest anonymized), {counts['guestGamesDeleted']} have no account and are deleted")
        print(f"Expired guest room sessions: {counts['expiredGuestSessions']} | blocks with an ended guest: {counts['endedGuestBlocks']}")
        print(f"Reports about players older than {player_safety.REPORT_DAYS} days: {counts['oldReports']}")
        print('Done. Backups still hold old copies until they rotate.' if args.confirm else 'Preview only; nothing changed. Run again with --confirm to apply.')


if __name__ == '__main__':
    main()
