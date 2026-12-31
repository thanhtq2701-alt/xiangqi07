"""Account/sync/security tests against the actual WSGI routes and isolated SQLite."""
import io
import hashlib
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit

from app.cloud_store import CloudStore, totp, verify_password, metrics, SCRYPT_PREFIX
from co_chill_server import CloudApplication, check_backup, delete_account_by_username
from app.rules import START_FEN
from app.static_version import content_version

# Test-only RFC-style secret. No production credentials are embedded here.
TEST_TOTP = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
PASSWORD = 'test-password-strong'
ROOT = Path(__file__).resolve().parents[1]


PLACED_FEN = '3k5/9/9/9/9/9/9/9/9/R3K4 w'


class FakeEngine:
    def status(self):
        return {'available': False, 'fallback': True}

    def analyze(self, fen, **kwargs):
        if fen not in ('test-fen', START_FEN, PLACED_FEN):
            raise ValueError('FEN không hợp lệ.')
        return {'best_move': 'a0a1', 'engine': 'test-engine', 'fallback': True,
                'score': 12, 'candidates': [{'move': 'a0a1', 'score': 12}]}


class Client:
    def __init__(self, app, ip='127.0.0.1'):
        self.app, self.ip, self.cookie, self.csrf = app, ip, '', ''

    def request(self, path, method='GET', data=None, origin='http://localhost:8769', csrf=True, host='localhost:8769', content_type='application/json', raw=None):
        body = raw if raw is not None else json.dumps(data or {}, ensure_ascii=False).encode()
        target = urlsplit(path)
        env = {'REQUEST_METHOD': method, 'PATH_INFO': target.path, 'QUERY_STRING': target.query,
               'SERVER_NAME': 'localhost', 'SERVER_PORT': '8769', 'HTTP_HOST': host,
               'wsgi.url_scheme': 'http', 'wsgi.input': io.BytesIO(body), 'CONTENT_TYPE': content_type,
               'CONTENT_LENGTH': str(len(body)), 'REMOTE_ADDR': self.ip, 'HTTP_COOKIE': self.cookie}
        if origin is not None:
            env['HTTP_ORIGIN'] = origin
        if csrf:
            env['HTTP_X_CSRF_TOKEN'] = self.csrf
        result = {}

        def start(status, headers):
            result['status'], result['headers'] = int(status.split()[0]), dict(headers)

        output = b''.join(self.app(env, start))
        if 'Set-Cookie' in result['headers']:
            self.cookie = result['headers']['Set-Cookie'].split(';')[0]
        payload = json.loads(output) if result['headers']['Content-Type'].startswith('application/json') else output
        if isinstance(payload, dict) and payload.get('csrf'):
            self.csrf = payload['csrf']
        return result['status'], payload, result['headers']

    def register(self, name='player1', **extra):
        return self.request('/api/auth/register', 'POST', {'username': name, 'password': PASSWORD, 'displayName': 'Người chơi', **extra})


class CloudTests(unittest.TestCase):
    def setUp(self):
        Path('var/tests').mkdir(parents=True, exist_ok=True)
        self.temp = tempfile.TemporaryDirectory(dir='var/tests')
        self.db_path = Path(self.temp.name) / 'cloud.sqlite3'
        self.app = CloudApplication(self.db_path, public_origin='', admin_totp_secret=TEST_TOTP, engine=FakeEngine())
        self.client = Client(self.app)

    def tearDown(self):
        self.temp.cleanup()

    def admin(self):
        with self.app.store.connect(True) as db:
            admin = self.app.store.create_user(db, {'username': 'owner', 'password': PASSWORD}, 'admin')
        client = Client(self.app, '127.0.0.2')
        status, result, _ = client.request('/api/auth/login', 'POST', {'username': 'owner', 'password': PASSWORD, 'totpCode': totp(TEST_TOTP, int(time.time() / 30))})
        self.assertEqual(status, 200, result)
        return client, admin['id']

    def test_registration_hash_permissions_cookie(self):
        status, result, headers = self.client.register(role='admin', emailVerified=True)
        self.assertEqual(status, 201)
        self.assertEqual(result['user']['role'], 'user')
        self.assertFalse(result['user']['emailVerified'])
        self.assertTrue(result['capabilities']['passwordRecovery'])  # with a recovery code: tests/test_recovery.py
        self.assertIn('HttpOnly', headers['Set-Cookie'])
        self.assertIn('SameSite=Strict', headers['Set-Cookie'])
        with self.app.store.connect() as db:
            row = db.execute('SELECT * FROM users').fetchone()
            self.assertNotEqual(row['password_hash'], PASSWORD)
            self.assertTrue(row['password_hash'].startswith(SCRYPT_PREFIX))
            self.assertTrue(verify_password(PASSWORD, row['password_hash']))
            self.assertNotIn(self.client.cookie.split('=')[1], db.execute('SELECT token_hash FROM sessions').fetchone()[0])
        self.assertNotIn('password_hash', json.dumps(result))
        self.assertEqual(self.client.request('/api/admin/stats')[0], 403)

    def test_guest_static_and_private_files(self):
        self.assertFalse(self.client.request('/api/session')[1]['authenticated'])
        for path in ('/', '/app.js', '/learning.js', '/style.css'):
            status, _, headers = self.client.request(path)
            self.assertEqual(status, 200, path)
            self.assertIn('Content-Security-Policy', headers)
        for path, kind in (('/robots.txt', 'text/plain'), ('/sitemap.xml', 'xml')):  # what search engines ask for
            status, body, headers = self.client.request(path)
            self.assertEqual((status, body), (200, (Path(__file__).resolve().parents[1] / 'web' / path[1:]).read_bytes()), path)
            self.assertIn(kind, headers['Content-Type'])
        for path in ('/co_chill_server.py', '/README.md', '/requirements.txt', '/var/co_chill_accounts.sqlite3', '/.env',
                     '/%2e%2e/server.py', '/legacy/server.py'):
            self.assertEqual(self.client.request(path)[0], 404, path)
        for path in ('/api/state', '/api/export', '/api/admin/users'):
            self.assertEqual(self.client.request(path)[0], 401, path)

    def test_a_file_name_that_the_system_refuses_is_not_found(self):
        # A null character or a very long name is an error on Linux with Python 3.12, which was answered as 500.
        for path in ('/%00', '/app.js%00', '/\0', '/' + 'a' * 300 + '.js'):
            self.assertEqual(self.client.request(path)[0], 404, repr(path[:20]))

    def test_static_files_are_cached_only_for_their_current_version(self):
        web = Path(__file__).resolve().parents[1] / 'web'
        forever = 'public, max-age=31536000, immutable'
        version = {name: content_version((web / name).read_bytes()) for name in ('app.js', 'style.css', 'cover-co-chill.webp', 'index.html')}
        for name in ('app.js', 'style.css', 'cover-co-chill.webp'):
            status, body, headers = self.client.request(f'/{name}?v={version[name]}')
            self.assertEqual((status, headers['Cache-Control']), (200, forever), name)
            self.assertEqual(body, (web / name).read_bytes())
            self.assertIn('Content-Security-Policy', headers)
        for path in ('/app.js', '/app.js?v=00000000', f'/app.js?v={version["app.js"]}&v=00000000', '/',
                     f'/?v={version["index.html"]}', f'/index.html?v={version["index.html"]}', f'/api/session?v={version["app.js"]}'):
            self.assertEqual(self.client.request(path)[2]['Cache-Control'], 'no-store', path)
        self.assertEqual(content_version(b'a\r\nb\r\n'), content_version(b'a\nb\n'))
        self.assertNotEqual(content_version(b'a'), content_version(b'b'))

    def test_origin_csrf_host_json_size_and_unsafe_json(self):
        self.assertEqual(self.client.request('/api/auth/register', 'POST', {'username': 'bad', 'password': PASSWORD}, origin='https://evil.example')[0], 403)
        self.assertEqual(self.client.request('/api/session', host='evil.example')[0], 403)
        self.client.register()
        self.assertEqual(self.client.request('/api/state', 'PUT', {'revision': 0, 'state': {}}, csrf=False)[0], 403)
        self.assertEqual(self.client.request('/api/state', 'PUT', {'revision': 0, 'state': {}}, origin=None)[0], 403)
        self.assertEqual(self.client.request('/api/state', 'PUT', content_type='text/plain')[0], 415)
        self.assertEqual(self.client.request('/api/state', 'PUT', raw=b'{broken')[0], 400)
        self.assertEqual(self.client.request('/api/state', 'PUT', raw=b'[]')[0], 400)
        self.assertEqual(self.client.request('/api/state', 'PUT', raw=b'{"revision":0,"state":{"score":NaN}}')[0], 400)
        self.assertEqual(self.client.request('/api/state', 'PUT', {'revision': 0, 'state': {'__proto__': {'admin': True}}})[0], 400)
        self.assertEqual(self.client.request('/api/state', 'PUT', {'revision': 0, 'state': {'large': 'x' * (2 * 1024 * 1024)}})[0], 413)

    def test_malformed_token_and_revision_are_refused_without_a_server_error(self):
        self.client.register()
        for revision, expected in ((2 ** 63 - 1, 409), (2 ** 63, 400), (10 ** 30, 400)):
            self.assertEqual(self.client.request('/api/state', 'PUT', {'revision': revision, 'state': {}})[0], expected, revision)
        self.client.csrf = 'é' * 64
        for path, method in (('/api/state', 'PUT'), ('/api/engine/analyze', 'POST'), ('/api/rooms', 'POST')):
            status, result, _ = self.client.request(path, method, {})
            self.assertEqual((status, result['code']), (403, 'csrf_rejected'), path)

    def test_half_an_emoji_does_not_stop_the_sync(self):
        # The page cuts a name in the title of a saved game at a fixed length, which can fall inside an emoji.
        # That half could not be stored, so every later save of the learner failed with 500 (found 23/12/2026).
        self.client.register()
        send = lambda path, method, data: self.client.request(path, method, raw=json.dumps(data).encode())[0]
        for revision, (name, stored) in enumerate((('An \ud83d', 'An ?'), ('An \ude00 😀', 'An ? 😀'), ('An 😀', 'An 😀'))):
            self.assertEqual(send('/api/state', 'PUT', {'revision': revision, 'state': {'profile': {'name': name}}}), 200)
            self.assertEqual(self.client.request('/api/state')[1]['state'], {'profile': {'name': stored}})
        self.assertEqual(send('/api/account', 'PATCH', {'displayName': 'An \ud83d'}), 200)
        self.assertEqual(send('/api/feedback', 'POST', {'category': 'interface', 'message': 'Nút khó bấm \ud83d'}), 201)
        self.assertEqual(self.client.request('/api/state', 'PUT', raw=b'{"revision":3,"state":{"name":"\xed\xa0\xbd"}}')[0], 400)

    def test_single_session_and_expiry(self):
        self.client.register()
        second = Client(self.app, '127.0.0.2')
        self.assertEqual(second.request('/api/auth/login', 'POST', {'username': 'PLAYER1', 'password': PASSWORD})[0], 200)
        self.assertFalse(self.client.request('/api/session')[1]['authenticated'])
        self.assertEqual(self.client.request('/api/state', 'PUT', {'revision': 0, 'state': {}})[0], 401)
        with self.app.store.connect(True) as db:
            db.execute('UPDATE sessions SET expires_at=?', (time.time() - 1,))
        self.assertFalse(second.request('/api/session')[1]['authenticated'])

    def test_state_isolation_revision_and_cross_device_sync(self):
        self.client.register()
        state = {'games': [{'id': 'g1'}], 'records': {}, 'session': {'answers': ['private answer']}, 'prefs': {'theme': 'dark'}}
        self.assertEqual(self.client.request('/api/state')[1]['revision'], 0)
        status, result, _ = self.client.request('/api/state', 'PUT', {'revision': 0, 'state': state})
        self.assertEqual((status, result['revision']), (200, 1))
        conflict = self.client.request('/api/state', 'PUT', {'revision': 0, 'state': {'lost': True}})
        self.assertEqual(conflict[0], 409)
        self.assertEqual(self.client.request('/api/state')[1]['state'], state)
        other = Client(self.app, '127.0.0.2')
        other.register('player2')
        self.assertEqual(other.request('/api/state')[1]['state'], {})
        device = Client(self.app, '127.0.0.3')
        device.request('/api/auth/login', 'POST', {'username': 'player1', 'password': PASSWORD})
        self.assertEqual(device.request('/api/state')[1]['state'], state)

    def test_generic_login_errors_and_throttling(self):
        self.client.register()
        attacker = Client(self.app, '127.0.0.4')
        unknown = attacker.request('/api/auth/login', 'POST', {'username': 'unknown', 'password': 'incorrect'})
        wrong = attacker.request('/api/auth/login', 'POST', {'username': 'player1', 'password': 'incorrect'})
        self.assertEqual(unknown[:2], wrong[:2])
        for _ in range(9):
            attacker.request('/api/auth/login', 'POST', {'username': 'player1', 'password': 'incorrect'})
        status, payload, headers = attacker.request('/api/auth/login', 'POST', {'username': 'player1', 'password': PASSWORD})
        self.assertEqual(status, 429)
        self.assertIn('Retry-After', headers)

    def test_wrong_passwords_from_one_address_do_not_lock_the_owner_out(self):
        self.client.register()
        login = lambda ip, password: Client(self.app, ip).request('/api/auth/login', 'POST', {'username': 'player1', 'password': password})[0]
        self.assertEqual([login('203.0.113.9', 'incorrect') for _ in range(11)], [401] * 10 + [429])
        self.assertEqual(login('198.51.100.7', PASSWORD), 200)

    def test_wrong_passwords_from_many_addresses_still_meet_a_limit(self):
        self.client.register()
        login = lambda ip: Client(self.app, ip).request('/api/auth/login', 'POST', {'username': 'player1', 'password': 'incorrect'})[0]
        with patch('app.cloud_store.verify_password', return_value=False):  # the limit is tested here, not the slow hash
            self.assertEqual([login(f'203.0.113.{n % 10}') for n in range(100)], [401] * 100)
            self.assertEqual(login('198.51.100.7'), 429)

    def test_password_change_rotates_session_and_username_requires_old_password(self):
        self.client.register()
        original_cookie = self.client.cookie
        self.assertEqual(self.client.request('/api/account', 'PATCH', {'username': 'player1', 'displayName': 'Đổi tên hiển thị'})[0], 200)
        self.assertEqual(self.client.request('/api/account', 'PATCH', {'username': 'renamed'})[0], 401)
        self.assertEqual(self.client.request('/api/account', 'PATCH', {'role': 'admin'})[0], 400)
        status, payload, _ = self.client.request('/api/account', 'PATCH', {'username': 'renamed', 'displayName': 'Tên mới', 'currentPassword': PASSWORD, 'newPassword': 'new-password-long'})
        self.assertEqual(status, 200, payload)
        self.assertNotEqual(self.client.cookie, original_cookie)
        self.assertEqual(payload['user']['username'], 'renamed')
        self.client.request('/api/auth/logout', 'POST')
        self.assertFalse(self.client.request('/api/session')[1]['authenticated'])
        self.assertEqual(self.client.request('/api/auth/login', 'POST', {'username': 'renamed', 'password': PASSWORD})[0], 401)
        self.assertEqual(self.client.request('/api/auth/login', 'POST', {'username': 'renamed', 'password': 'new-password-long'})[0], 200)

    def test_mfa_required_and_replay_protection(self):
        admin, _ = self.admin()
        other = Client(self.app, '127.0.0.3')
        self.assertEqual(other.request('/api/auth/login', 'POST', {'username': 'owner', 'password': PASSWORD})[0], 401)
        # Replay the exact code admin() just used; recomputing from the clock flakes when a 30-second step boundary passes mid-test.
        with self.app.store.connect() as db:
            used_step = db.execute("SELECT totp_step FROM users WHERE username='owner'").fetchone()[0]
        self.assertEqual(other.request('/api/auth/login', 'POST', {'username': 'owner', 'password': PASSWORD, 'totpCode': totp(TEST_TOTP, used_step)})[0], 401)
        self.assertEqual(admin.request('/api/admin/stats')[0], 200)
        self.assertNotIn(TEST_TOTP, json.dumps(admin.request('/api/export')[1]))

    def test_legacy_password_upgrades_only_after_valid_login(self):
        self.client.register()
        self.client.request('/api/auth/logout', 'POST')
        salt = '01' * 16
        legacy = 'scrypt$16384$8$1$' + salt + '$' + hashlib.scrypt(PASSWORD.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1, dklen=32).hex()
        with self.app.store.connect(True) as db:
            db.execute("UPDATE users SET password_hash=? WHERE username='player1'", (legacy,))
        self.assertEqual(self.client.request('/api/auth/login', 'POST', {'username': 'player1', 'password': 'incorrect'})[0], 401)
        with self.app.store.connect() as db:
            self.assertEqual(db.execute('SELECT password_hash FROM users').fetchone()[0], legacy)
        self.assertEqual(self.client.request('/api/auth/login', 'POST', {'username': 'player1', 'password': PASSWORD})[0], 200)
        with self.app.store.connect() as db:
            updated = db.execute('SELECT password_hash FROM users').fetchone()[0]
            self.assertTrue(updated.startswith(SCRYPT_PREFIX))
            self.assertTrue(verify_password(PASSWORD, updated))

    def test_owner_deletion_block_and_account_mutation_rollback(self):
        admin, owner_id = self.admin()
        self.assertEqual(admin.request('/api/account', 'DELETE', {'password': 'incorrect'})[0], 401)
        self.assertEqual(admin.request('/api/account', 'DELETE', {'password': PASSWORD})[0], 409)
        self.assertEqual(admin.request('/api/session')[1]['user']['id'], owner_id)
        self.client.register()
        original = self.client.request('/api/session')[1]['user']
        failed = self.client.request('/api/account', 'PATCH', {'displayName': 'Should not persist', 'username': 'owner', 'currentPassword': PASSWORD})
        self.assertEqual(failed[0], 409)
        self.assertEqual(self.client.request('/api/session')[1]['user'], original)
        with self.app.store.connect() as db:
            self.assertNotIn(PASSWORD, '\n'.join(db.iterdump()))

    def test_admin_private_answers_excluded_and_report_cannot_mutate(self):
        self.client.register()
        state = {'games': [{'id': 'g1', 'fen': 'fen', 'moves': ['a0a1'], 'notes': 'private game note'},
                           {'id': 'g2', 'notes': [{'ply': 1, 'text': 'private move note', 'at': '2026-12-29T03:00:00Z'}]}],
                 'starred': [{'id': 'private-star', 'at': '2026-12-29T03:00:00Z'}], 'session': {'answers': ['private answer']}, 'records': {}}
        self.client.request('/api/state', 'PUT', {'revision': 0, 'state': state})
        user_id = self.client.request('/api/session')[1]['user']['id']
        admin, _ = self.admin()
        status, detail, _ = admin.request('/api/admin/users/' + user_id)
        self.assertEqual(status, 200)
        self.assertNotIn('private answer', json.dumps(detail))
        for private in ('private game note', 'private move note', 'private-star'):
            self.assertNotIn(private, json.dumps(detail))
        self.assertFalse(detail['privateAnswersIncluded'])
        with self.app.store.connect(True) as db:
            self.app.store.create_user(db, {'username': 'reporter', 'password': PASSWORD}, 'report')
        reporter = Client(self.app, '127.0.0.3')
        reporter.request('/api/auth/login', 'POST', {'username': 'reporter', 'password': PASSWORD})
        self.assertEqual(reporter.request('/api/admin/users')[0], 200)
        self.assertEqual(reporter.request('/api/admin/stats')[0], 200)
        self.assertEqual(reporter.request('/api/admin/users/' + user_id)[0], 200)
        self.assertEqual(reporter.request('/api/admin/content')[0], 403)
        self.assertEqual(reporter.request('/api/admin/feedback')[0], 403)
        self.assertEqual(admin.request('/api/admin/content')[0], 200)
        self.assertEqual(admin.request('/api/admin/feedback')[0], 200)
        self.assertEqual(reporter.request('/api/admin/users/' + user_id + '/lock', 'POST', {'locked': False})[0], 403)

    def test_lock_revokes_session_has_reason_and_unlock(self):
        self.client.register()
        uid = self.client.request('/api/session')[1]['user']['id']
        admin, _ = self.admin()
        from app.cloud_store import utc
        status = admin.request('/api/admin/users/' + uid + '/lock', 'POST', {'locked': True, 'until': utc(time.time() + 3600), 'reason': 'Kiểm tra tài khoản'})[0]
        self.assertEqual(status, 200)
        self.assertFalse(self.client.request('/api/session')[1]['authenticated'])
        other = Client(self.app, '127.0.0.3')
        status, result, _ = other.request('/api/auth/login', 'POST', {'username': 'player1', 'password': PASSWORD})
        self.assertEqual(status, 403)
        self.assertEqual(result['reason'], 'Kiểm tra tài khoản')
        admin.request('/api/admin/users/' + uid + '/lock', 'POST', {'locked': False})
        self.assertEqual(other.request('/api/auth/login', 'POST', {'username': 'player1', 'password': PASSWORD})[0], 200)

    def test_feedback_export_and_true_deletion(self):
        self.client.register()
        self.client.request('/api/state', 'PUT', {'revision': 0, 'state': {'session': {'draft': 'sensitive'}}})
        status, feedback, _ = self.client.request('/api/feedback', 'POST', {'category': 'interface', 'message': 'Nút khó bấm', 'context': {'route': '#learn', 'puzzleId': 'test'}})
        self.assertEqual(status, 201)
        admin, _ = self.admin()
        self.assertEqual(admin.request('/api/admin/feedback/' + feedback['id'], 'PATCH', {'status': 'reviewing'})[0], 200)
        exported = self.client.request('/api/export')[1]
        self.assertEqual(exported['feedback'][0]['status'], 'reviewing')
        self.assertNotIn('password', json.dumps(exported).replace('passwordLogin', '').replace('passwordRecovery', '').replace('"password"', ''))
        self.assertEqual(self.client.request('/api/account', 'DELETE', {'password': PASSWORD})[0], 200)
        self.assertFalse(self.client.request('/api/session')[1]['authenticated'])
        with self.app.store.connect() as db:
            self.assertFalse(db.execute("SELECT 1 FROM users WHERE username='player1'").fetchone())
            self.assertEqual(db.execute('SELECT COUNT(*) FROM feedback').fetchone()[0], 0)
            self.assertNotIn('sensitive', '\n'.join(r[0] for r in db.execute('SELECT data FROM states')))

    def test_account_export_preserves_personal_work_without_unopened_answer_keys(self):
        self.client.register()
        draft = {'puzzleId': 'pending', 'stage': 'reflect', 'answers': ['my reasoning'], 'candidate': 'a0a1', 'selected': 'a0',
                 'puzzle': {'solution': 'hidden-solution', 'why': 'hidden-explanation'}}
        state = {'games': [{'moves': [{'move': 'a0a1', 'before': START_FEN}], 'moments': [{'solution': 'hidden-moment'}],
                            'notes': [{'ply': 1, 'text': 'my note', 'at': '2026-12-29T03:00:00Z'}]}],
                 'starred': [{'id': 'pending', 'at': '2026-12-29T03:00:00Z'}], 'preferences': {'theme': 'dark'}, 'session': draft,
                 'records': {'pending': {'dueAt': '2026-10-25T10:00:00Z', 'attempts': [{'answers': ['my old reasoning'], 'firstCandidate': 'a0a1'}],
                                         'pendingReview': {'dueAt': '2026-10-25T10:00:00Z', 'session': draft}}}}
        self.assertEqual(self.client.request('/api/state', 'PUT', {'revision': 0, 'state': state})[0], 200)
        exported = self.client.request('/api/export')[1]
        self.assertFalse(exported['answerKeysIncluded'])
        self.assertNotIn('hidden-', json.dumps(exported))
        personal = exported['state']
        self.assertEqual(personal['session']['answers'], ['my reasoning'])
        self.assertEqual(personal['session']['candidate'], 'a0a1')
        self.assertEqual(personal['session']['selected'], 'a0')
        self.assertEqual(personal['records']['pending']['pendingReview']['session']['answers'], ['my reasoning'])
        self.assertEqual(personal['records']['pending']['pendingReview']['dueAt'], '2026-10-25T10:00:00Z')
        self.assertEqual(personal['records']['pending']['attempts'][0]['firstCandidate'], 'a0a1')
        self.assertEqual(personal['preferences']['theme'], 'dark')
        self.assertEqual(personal['games'][0]['moves'][0]['move'], 'a0a1')
        self.assertEqual((personal['games'][0]['notes'][0]['text'], personal['starred'][0]['id']), ('my note', 'pending'))
        # Export redaction must not mutate the internal persistence needed to resume.
        self.assertEqual(self.client.request('/api/state')[1]['state'], state)

    def test_engine_no_live_coaching_and_bot_redaction(self):
        self.client.register()
        game = {'id': 'live', 'mode': 'bot', 'player': 'b', 'status': {'over': False}, 'initialFen': START_FEN, 'fen': START_FEN, 'moves': []}
        self.client.request('/api/state', 'PUT', {'revision': 0, 'state': {'games': [game]}})
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', {'fen': START_FEN, 'gameId': 'live', 'purpose': 'review-scan'})[0], 409)
        status, result, _ = self.client.request('/api/engine/analyze', 'POST', {'fen': START_FEN, 'gameId': 'live', 'purpose': 'bot'})
        self.assertEqual(status, 200)
        self.assertEqual(result['best_move'], 'a0a1')
        self.assertNotIn('score', result)
        self.assertNotIn('candidates', result)
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', {'fen': START_FEN, 'gameId': 'other', 'purpose': 'bot'})[0], 409)

    def test_engine_answers_a_bot_game_that_starts_from_another_position(self):
        self.client.register()
        game = {'id': 'placed', 'mode': 'bot', 'player': 'b', 'status': {'over': False}, 'initialFen': PLACED_FEN, 'fen': PLACED_FEN, 'moves': []}
        self.client.request('/api/state', 'PUT', {'revision': 0, 'state': {'games': [game]}})
        body = {'gameId': 'placed', 'purpose': 'bot'}
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', {**body, 'fen': PLACED_FEN})[0], 200)
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', {**body, 'fen': START_FEN})[0], 409)

    def test_engine_review_scan_validates_game_history(self):
        self.client.register()
        game = {'id': 'finished', 'status': {'over': True}, 'initialFen': START_FEN, 'moves': [{'move': 'a0a1'}]}
        self.client.request('/api/state', 'PUT', {'revision': 0, 'state': {'games': [game]}})
        base = {'fen': START_FEN, 'gameId': 'finished', 'purpose': 'review-scan', 'moves': [], 'selectedMove': 'a0a1'}
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', base)[0], 200)
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', {**base, 'selectedMove': 'h2e2'})[0], 409)
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', {**base, 'moves': ['h2e2']})[0], 409)

    def test_engine_practice_requires_synced_reflection(self):
        self.client.register()
        request = {'fen': START_FEN, 'purpose': 'practice'}
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', request)[0], 409)
        session = {'stage': 'reflect', 'puzzle': {'fen': START_FEN}, 'answers': ['a', 'b', 'c'], 'candidate': 'a0a1'}
        self.client.request('/api/state', 'PUT', {'revision': 0, 'state': {'session': session}})
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', request)[0], 409)
        session['stage'] = 'explain'
        self.client.request('/api/state', 'PUT', {'revision': 1, 'state': {'session': session}})
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', request)[0], 200)

    def test_engine_compares_the_moves_of_a_model_game_without_an_open_exercise(self):
        self.client.register()
        request = {'fen': START_FEN, 'purpose': 'lesson', 'selectedMove': 'a0a1'}
        status, result, _ = self.client.request('/api/engine/analyze', 'POST', request)
        self.assertEqual(status, 200, result)
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', {**request, 'moves': ['a0a1']})[0], 400)
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', {**request, 'fen': 'test-fen'})[0], 400)
        game = {'id': 'live', 'mode': 'bot', 'player': 'b', 'status': {'over': False}, 'initialFen': START_FEN, 'fen': START_FEN, 'moves': []}
        self.client.request('/api/state', 'PUT', {'revision': 0, 'state': {'games': [game]}})
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', request)[0], 409, 'no coaching during a live game')

    def test_engine_line_check_only_judges_the_waiting_move(self):
        self.client.register()
        request = {'fen': START_FEN, 'purpose': 'line-check', 'selectedMove': 'a0a1', 'mode': 'deep'}
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', request)[0], 409)
        line = {'stage': 'practice', 'nodeId': 'n0', 'firstAnswers': ['a', 'b', 'c'], 'candidate': 'a0a1'}
        self.client.request('/api/state', 'PUT', {'revision': 0, 'state': {'lineSession': line}})
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', request)[0], 409, 'no move is waiting')
        line.update(stage='awaiting_verification', pendingVerification={'nodeId': 'n0', 'move': 'a0a1'}, firstAnswers=['a', ' ', 'c'])
        self.client.request('/api/state', 'PUT', {'revision': 1, 'state': {'lineSession': line}})
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', request)[0], 409, 'three first answers come first')
        line['firstAnswers'] = ['a', 'b', 'c']
        self.client.request('/api/state', 'PUT', {'revision': 2, 'state': {'lineSession': line}})
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', {**request, 'selectedMove': 'a0a2'})[0], 409, 'only the waiting move')
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', {**request, 'moves': ['a0a1']})[0], 409)
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', {**request, 'fen': 'test-fen'})[0], 400)
        status, result, _ = self.client.request('/api/engine/analyze', 'POST', request)
        self.assertEqual(status, 200, result)
        game = {'id': 'live', 'mode': 'bot', 'player': 'b', 'status': {'over': False}, 'initialFen': START_FEN, 'fen': START_FEN, 'moves': []}
        self.client.request('/api/state', 'PUT', {'revision': 3, 'state': {'lineSession': line, 'games': [game]}})
        self.assertEqual(self.client.request('/api/engine/analyze', 'POST', request)[0], 409, 'no coaching during a live game')

    def test_content_draft_validation_publish_edit_withdraw(self):
        self.assertEqual(self.client.request('/api/content')[1]['puzzles'], [])
        admin, _ = self.admin()
        content = {'title': 'Bài tự soạn', 'fen': START_FEN, 'solution': 'a0a1', 'alternatives': ['a0a2'],
                   'skill': 'material', 'what': 'Tự quan sát', 'why': 'Kiểm tra đường Xe', 'how': 'Kiểm tra đối phương', 'source': 'Tự soạn, không trích sách'}
        self.assertEqual(admin.request('/api/admin/content', 'POST', {**content, 'solution': 'a0b1'})[0], 400)
        self.assertEqual(admin.request('/api/admin/content', 'POST', {**content, 'alternatives': ['a0b1']})[0], 400)
        self.assertEqual(admin.request('/api/admin/content', 'POST', {**content, 'pv': ['a0a1', 'a0a2']})[0], 400)
        self.assertEqual(admin.request('/api/admin/content', 'POST', {**content, 'status': 'published'})[0], 400)
        status, result, _ = admin.request('/api/admin/content', 'POST', content)
        self.assertEqual(status, 201, result)
        identity = result['content']['id']
        self.assertEqual(result['content']['version'], 1)
        self.assertEqual(self.client.request('/api/content')[1]['puzzles'], [])
        path = '/api/admin/content/' + identity
        for version in (None, True, '1', 0):
            self.assertEqual(admin.request(path, 'PATCH', {'status': 'published', 'version': version})[0], 400)
        self.assertEqual(admin.request(path, 'PATCH', {'status': 'published', 'version': 1})[0], 200)
        published = self.client.request('/api/content')[1]['puzzles']
        self.assertEqual(len(published), 1)
        self.assertEqual(published[0]['solution'], 'a0a1')
        self.assertFalse(published[0]['provenance']['engineVerified'])
        self.assertEqual(admin.request(path, 'PATCH', {'version': 1, 'status': 'withdrawn'})[0], 409)
        status, result, _ = admin.request(path, 'PATCH', {'title': 'Sửa bài', 'version': 2})
        self.assertEqual(status, 200, result)
        self.assertEqual(result['content']['status'], 'draft')
        self.assertEqual(self.client.request('/api/content')[1]['puzzles'], [])
        self.assertEqual(admin.request(path, 'PATCH', {'status': 'published', 'version': 2})[0], 409)
        self.assertEqual(admin.request(path, 'PATCH', {'status': 'published', 'version': 3})[0], 200)
        self.assertEqual(admin.request(path, 'PATCH', {'status': 'withdrawn', 'version': 4})[0], 200)
        self.assertEqual(self.client.request('/api/content')[1]['puzzles'], [])
        with self.app.store.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM content_history WHERE content_id=?', (identity,)).fetchone()[0], 5)
        ordinary = Client(self.app, '127.0.0.4')
        ordinary.register()
        self.assertEqual(ordinary.request('/api/admin/content', 'POST', content)[0], 403)

    def test_content_correction_replaces_stale_variation_and_requires_review(self):
        admin, _ = self.admin()
        content = {'title': 'Bài sửa đáp án', 'fen': START_FEN, 'solution': 'a0a1',
                   'pv': ['a0a1', 'a9a8'], 'skill': 'material', 'what': 'Quan sát',
                   'why': 'Kiểm tra Xe', 'how': 'Xem phản ứng', 'source': 'Tự soạn'}
        status, created, _ = admin.request('/api/admin/content', 'POST', content)
        self.assertEqual(status, 201, created)
        path = '/api/admin/content/' + created['content']['id']
        self.assertEqual(admin.request(path, 'PATCH', {'version': 1, 'status': 'published'})[0], 200)
        status, updated, _ = admin.request(path, 'PATCH', {'version': 2, 'solution': 'a0a2'})
        self.assertEqual(status, 200, updated)
        self.assertEqual(updated['content']['pv'], ['a0a2'])
        self.assertEqual(updated['content']['status'], 'draft')
        self.assertEqual(self.client.request('/api/content')[1]['puzzles'], [])
        # An explicitly supplied replacement still has to be legal; it cannot
        # use the automatic reset to bypass validation or advance the version.
        status, _, _ = admin.request(path, 'PATCH', {'version': 3, 'solution': 'a0a1', 'pv': ['a0a2']})
        self.assertEqual(status, 400)
        status, updated, _ = admin.request(path, 'PATCH', {'version': 3, 'fen': START_FEN.replace(' w', ' b'), 'solution': 'a9a8'})
        self.assertEqual(status, 200, updated)
        self.assertEqual(updated['content']['pv'], ['a9a8'])

    def test_backup_can_restore_state_and_https_cookie(self):
        self.client.register()
        self.client.request('/api/state', 'PUT', {'revision': 0, 'state': {'version': 3}})
        path = Path(self.temp.name) / 'backup.sqlite3'
        self.app.store.backup(path)
        restored = CloudStore(path)
        with restored.connect() as db:
            row = db.execute("SELECT id FROM users WHERE username='player1'").fetchone()
            self.assertEqual(restored.state(db, row['id'])['state']['version'], 3)
        secure = CloudApplication(Path(self.temp.name) / 'https.sqlite3', public_origin='https://chill.example', admin_totp_secret=TEST_TOTP, engine=FakeEngine())
        status, _, headers = Client(secure).request('/api/auth/register', 'POST', {'username': 'secure', 'password': PASSWORD}, origin='https://chill.example', host='chill.example')
        self.assertEqual(status, 201)
        self.assertIn('; Secure', headers['Set-Cookie'])
        self.assertIn('Strict-Transport-Security', headers)

    def test_a_backup_can_be_tried_without_touching_it_or_the_live_database(self):
        self.client.register()
        self.client.request('/api/state', 'PUT', {'revision': 0, 'state': {'version': 3}})
        Client(self.app, '127.0.0.3').register('player2')
        folder = Path(self.temp.name)
        path, live = folder / 'daily.sqlite3', Path(self.app.store.path)
        self.app.store.backup(path)
        before, names = (path.read_bytes(), live.read_bytes()), sorted(item.name for item in folder.iterdir())
        found = check_backup(path)
        self.assertEqual((found['accounts'], found['progress'], found['onlineGames']), (2, 1, 0))
        self.assertTrue(found['lastActivity'])
        self.assertEqual((path.read_bytes(), live.read_bytes()), before)
        self.assertEqual(sorted(item.name for item in folder.iterdir()), names, 'nothing is left next to it')

        def broken(name, change):
            copy = folder / name
            copy.write_bytes(before[0])
            db = sqlite3.connect(copy)
            db.execute('PRAGMA ignore_check_constraints=ON')
            db.execute(change)
            db.commit()
            db.close()
            return copy
        older = broken('older.sqlite3', 'DROP TABLE daily_counts')   # from before a table was added: the copy gets it, the file does not
        saved = older.read_bytes()
        self.assertEqual(check_backup(older)['accounts'], 2)
        self.assertEqual(older.read_bytes(), saved)
        cut = folder / 'cut.sqlite3'
        cut.write_bytes(before[0][:len(before[0]) // 2])
        text = folder / 'text.sqlite3'
        text.write_text('not a database, only some words that are long enough to be read as a header' * 9, encoding='utf-8')
        empty = folder / 'empty.sqlite3'
        empty.write_bytes(b'')
        for bad in (cut, text, empty, folder / 'missing.sqlite3', broken('json.sqlite3', "UPDATE states SET data='{\"version\":'"),
                    broken('rows.sqlite3', 'DELETE FROM states'), broken('role.sqlite3', "UPDATE users SET role='king'"), broken('owner.sqlite3', "INSERT INTO states(user_id,data) VALUES ('nobody','{}')")):
            with self.subTest(bad.name), self.assertRaises((ValueError, sqlite3.Error)):
                check_backup(bad)

    def test_the_backup_command_never_opens_the_live_database(self):
        self.client.register()
        path, elsewhere = Path(self.temp.name) / 'daily.sqlite3', Path(self.temp.name) / 'live' / 'accounts.sqlite3'
        self.app.store.backup(path)

        def run(file):
            return subprocess.run([sys.executable, '-X', 'utf8', str(ROOT / 'co_chill_server.py'), 'check-backup', '--db', str(elsewhere), '--file', str(file)],
                                  capture_output=True, text=True, encoding='utf-8', timeout=60)
        good, bad = run(path), run(path.with_name('missing.sqlite3'))
        self.assertEqual(good.returncode, 0, good.stderr)
        self.assertIn('Accounts: 1 | with synced progress: 0 | finished online games: 0', good.stdout)
        self.assertIn('\nUSABLE.', good.stdout)
        self.assertNotIn('player1', good.stdout)
        self.assertEqual((bad.returncode, bad.stdout), (1, 'NOT USABLE: There is no such file.\n'))
        self.assertFalse(elsewhere.parent.exists())

    def test_operator_delete_account_previews_then_deletes_like_self_deletion(self):
        self.client.register('Kid1')
        self.client.request('/api/state', 'PUT', {'revision': 0, 'state': {'version': 3}})
        self.client.request('/api/feedback', 'POST', {'category': 'other', 'message': 'hello'})
        other = Client(self.app, '127.0.0.3')
        other.register('player2')
        preview = delete_account_by_username(self.app.store, 'kid1')
        self.assertEqual((preview['username'], preview['displayName'], preview['role']), ('kid1', 'Người chơi', 'user'))
        self.assertTrue(preview['hasProgress'])
        self.assertEqual((preview['feedback'], preview['onlineGames'], preview['deleted']), (1, 0, False))
        self.assertEqual(self.client.request('/api/state')[0], 200, 'a preview changes nothing')
        self.assertTrue(delete_account_by_username(self.app.store, 'KID1', confirm=True)['deleted'])
        self.assertEqual(self.client.request('/api/state')[0], 401, 'the deleted account session ends')
        with self.app.store.connect() as db:
            self.assertEqual([row['username'] for row in db.execute('SELECT username FROM users')], ['player2'])
            for table in ('states', 'feedback'):
                self.assertEqual(db.execute(f'SELECT COUNT(*) FROM {table} WHERE user_id NOT IN (SELECT id FROM users)').fetchone()[0], 0, table)
        self.assertEqual(other.request('/api/state')[0], 200, 'other accounts are untouched')
        with self.assertRaises(ValueError):
            delete_account_by_username(self.app.store, 'kid1', confirm=True)
        self.admin()
        with self.assertRaises(ValueError):
            delete_account_by_username(self.app.store, 'owner', confirm=True)
        with self.app.store.connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM users WHERE username='owner'").fetchone()[0], 1)

    def test_metric_threshold_dedup_and_no_fake_level(self):
        first = {'id': 'a1', 'success': True, 'assisted': False, 'firstExposure': True}
        state = {'records': {'p1': {'attempts': [first, first]}}}
        self.assertEqual(metrics(state)['learningAttempts'], 1)
        self.assertIsNone(metrics(state)['independentRate'])
        self.assertIsNone(metrics(state)['verifiedLevel'])


if __name__ == '__main__':
    unittest.main()
