"""Links to finished games: who may share what, what strangers see, and when a link ends."""
from functools import partial
import io
import json
from pathlib import Path
import re
import tempfile
import time
import unittest
from unittest.mock import patch
import zlib

from app import board_card, shared_games
from app.cloud_store import APIError, password_hash
from app.rules import START_FEN, Position
from co_chill_server import CloudApplication, delete_account_by_username
from tests.test_online_http import Engine, HttpClient, PASSWORD

SHARES = '/api/account/shares'
MATE_FEN, MATE = '3k5/8R/9/9/9/9/9/9/9/R3K4 w', 'a0a9'
MIDDLE_FEN = '2ea1kc2/5r3/h3e4/2p5p/pcP1pRp2/P2r5/4P1P1P/1C4H2/9/R1EAKAE2 w'
HIDDEN = {'name': 'Người chơi ẩn', 'kind': 'private', 'publicId': None}
OWNER = {'name': 'Người chia sẻ', 'kind': 'owner', 'publicId': None}


def bot_game(game_id='g1767000000000', **changes):
    return {'gameId': game_id, 'mode': 'bot', 'player': 'w', 'level': 3, 'initialFen': START_FEN, 'moves': ['h2e2', 'h9g7', 'h0g2'],
            'winner': 'b', 'reason': 'resigned', **changes}


def picture(png):
    """The rows of colours in a card; the sum of every part of the file is checked on the way."""
    assert png[:8] == b'\x89PNG\r\n\x1a\n'
    at, parts = 8, {}
    while at < len(png):
        size = int.from_bytes(png[at:at + 4], 'big')
        name, body = png[at + 4:at + 8], png[at + 8:at + 8 + size]
        assert zlib.crc32(name + body) == int.from_bytes(png[at + 8 + size:at + 12 + size], 'big'), name
        parts[name], at = body, at + size + 12
    assert list(parts) == [b'IHDR', b'IDAT', b'IEND'] and parts[b'IHDR'] == bytes([0, 0, 4, 176, 0, 0, 2, 118, 8, 2, 0, 0, 0])
    raw = zlib.decompress(parts[b'IDAT'])
    assert len(raw) == 630 * 3601 and not any(raw[::3601])
    return [raw[y * 3601 + 1:(y + 1) * 3601] for y in range(630)]


def cell(rows, column, line):
    """The 60 x 60 pixels around a point of the board, as it is seen."""
    return b''.join(row[(330 + column * 60) * 3:(390 + column * 60) * 3] for row in rows[15 + line * 60:75 + line * 60])


class SharedGameTests(unittest.TestCase):
    def setUp(self):
        Path('var/tests').mkdir(parents=True, exist_ok=True)
        self.temp = tempfile.TemporaryDirectory(dir='var/tests')
        self.path = Path(self.temp.name) / 'data.sqlite3'
        quick = patch('app.cloud_store.password_hash', partial(password_hash, passes=1))   # these tests are not about passwords
        quick.start()
        self.addCleanup(quick.stop)
        self.app = CloudApplication(self.path, public_origin='', admin_totp_secret='', engine=Engine())
        self.a, self.b, self.c, self.anon = [HttpClient(self.app, '127.0.0.' + str(i)) for i in (1, 2, 3, 4)]

    def tearDown(self):
        self.temp.cleanup()

    def ok(self, answer):
        self.assertIn(answer[0], (200, 201), answer[1])
        return answer[1]

    def refused(self, answer, status, code):
        self.assertEqual((answer[0], answer[1].get('code')), (status, code), answer[1])

    def share(self, client, game):
        return self.ok(client.request(SHARES, 'POST', game))['share']['id']

    def seen(self, share_id):
        return self.ok(self.anon.request('/api/public/games/' + share_id))

    def gone(self, share_id):
        self.refused(self.anon.request('/api/public/games/' + share_id), 404, 'share_not_found')

    def visible(self, client, value='public'):
        self.ok(client.request('/api/account/visibility', 'POST', {'visibility': value}))

    def direct(self, game):
        """Share without the limits of the web address; the answer is the code of the refusal, or None."""
        try:
            with self.app.store.connect(True) as db:
                shared_games.share(db, self.a.uid, game)
        except APIError as refusal:
            return refusal.status, refusal.code

    def played(self, first, second, moves=('h2e2', 'h9g7'), finish=True):
        """A game in a room; the side to move resigns. Returns its id in the learner's library, who had Red, and who had Black."""
        code = self.ok(first.request('/api/rooms', 'POST', {'preset': 'untimed'}))['code']
        self.ok(second.request(f'/api/rooms/{code}/join', 'POST'))
        self.ok(first.request(f'/api/rooms/{code}/ready', 'POST'))
        room = self.ok(second.request(f'/api/rooms/{code}/ready', 'POST'))
        red = first if room['players']['w']['id'] == first.uid else second
        black = second if red is first else first
        for i, move in enumerate(moves):
            mover = red if i % 2 == 0 else black
            room = self.ok(mover.request(f'/api/rooms/{code}/move', 'POST', {'move': move, 'expectedRevision': room['revision'], 'nonce': f'nonce_{i:08d}'}))
        self.resign = lambda: self.ok((red if len(moves) % 2 == 0 else black).request(f'/api/rooms/{code}/resign', 'POST', {'confirm': True}))
        if finish:
            self.resign()
        return 'online-' + room['gameId'], red, black

    def page(self, query, method='GET', path='/'):
        """The raw page, as a chat or a browser asks for it: HttpClient reads JSON only."""
        answer = {}
        env = {'REQUEST_METHOD': method, 'PATH_INFO': path, 'QUERY_STRING': query, 'HTTP_HOST': 'localhost:8769', 'wsgi.url_scheme': 'http',
               'wsgi.input': io.BytesIO(), 'REMOTE_ADDR': '127.0.0.9'}
        body = b''.join(self.app(env, lambda status, headers: answer.update(status=status, headers=dict(headers))))
        return answer['status'], body if answer['headers']['Content-Type'] == 'image/png' else body.decode('utf-8'), answer['headers']

    def test_a_game_from_a_room_shows_names_only_as_each_player_allows(self):
        self.a.register('alice')
        self.b.register('bobby')
        game_id, red, black = self.played(self.a, self.b)
        self.refused(self.anon.request(SHARES, 'POST', {'gameId': game_id}), 401, 'session_expired')
        share_id = self.share(red, {'gameId': game_id, 'winner': 'b', 'moves': ['a0a9'], 'player': 'nobody'})
        game = self.seen(share_id)
        self.assertEqual((game['mode'], game['side'], game['initialFen'], game['moves'], game['winner'], game['reason']),
                         ('online', 'w', START_FEN, ['h2e2', 'h9g7'], 'b', 'resigned'), 'read from the record, not from the request')
        self.assertEqual(game['players'], {'w': OWNER, 'b': HIDDEN})
        text = json.dumps(game, ensure_ascii=False)
        for secret in (self.a.uid, self.b.uid, 'alice', 'bobby', 'username', 'clock', 'fenBefore', game_id):
            self.assertNotIn(secret, text)
        self.visible(red)
        self.visible(black)
        names = {client: self.ok(client.request('/api/session'))['user'] for client in (red, black)}
        shown = {client: {'name': user['displayName'], 'kind': 'public', 'publicId': user['publicId']} for client, user in names.items()}
        self.assertEqual(self.seen(share_id)['players'], {'w': shown[red], 'b': shown[black]})
        with self.app.store.connect(True) as db:
            db.execute("UPDATE users SET profile_hidden_at=1,profile_hidden_reason='x' WHERE id=?", (black.uid,))
        self.assertEqual(self.seen(share_id)['players']['b'], HIDDEN, 'hidden by the operator')
        self.visible(red, 'private')
        self.assertEqual(self.seen(share_id)['players']['w'], OWNER)

    def test_only_the_two_players_share_a_finished_game_and_each_has_a_link(self):
        for client, name in ((self.a, 'alice'), (self.b, 'bobby'), (self.c, 'carol')):
            client.register(name)
        game_id, red, black = self.played(self.a, self.b)
        self.refused(self.c.request(SHARES, 'POST', {'gameId': game_id}), 404, 'game_not_found')
        mine, theirs = self.share(red, {'gameId': game_id}), self.share(black, {'gameId': game_id})
        self.assertNotEqual(mine, theirs)
        self.assertEqual((self.seen(mine)['side'], self.seen(theirs)['side']), ('w', 'b'))
        self.assertEqual(self.seen(theirs)['players'], {'w': HIDDEN, 'b': OWNER})
        self.ok(red.request(f'{SHARES}/{mine}', 'DELETE', {}))
        self.gone(mine)
        self.seen(theirs)
        for wrong in ('online-' + 'f' * 32, 'online-'):
            self.refused(red.request(SHARES, 'POST', {'gameId': wrong}), 404, 'game_not_found')

    def test_a_running_game_or_one_without_a_move_has_no_link(self):
        self.a.register('alice')
        self.b.register('bobby')
        game_id = self.played(self.a, self.b, finish=False)[0]
        self.refused(self.a.request(SHARES, 'POST', {'gameId': game_id}), 404, 'game_not_found')
        self.resign()
        self.seen(self.share(self.a, {'gameId': game_id}))
        self.refused(self.a.request(SHARES, 'POST', {'gameId': self.played(self.a, self.b, moves=())[0]}), 404, 'game_not_found')

    def test_a_guest_and_a_deleted_player_have_no_name(self):
        self.a.register('alice')
        self.b.guest('Bé Na')
        game_id, red, _ = self.played(self.a, self.b)
        share_id, side = self.share(self.a, {'gameId': game_id}), 'b' if red is self.a else 'w'
        self.assertEqual(self.seen(share_id)['players'][side], {'name': 'Khách', 'kind': 'guest', 'publicId': None})
        self.c.register('carol')
        self.visible(self.c)
        game_id, red, _ = self.played(self.a, self.c)
        share_id, side = self.share(self.a, {'gameId': game_id}), 'b' if red is self.a else 'w'
        self.assertEqual(self.seen(share_id)['players'][side]['name'], 'carol')
        self.ok(self.c.request('/api/account', 'DELETE', {'password': PASSWORD}))
        self.assertEqual(self.seen(share_id)['players'][side], {'name': 'Người chơi đã xóa', 'kind': 'deleted', 'publicId': None})

    def test_a_game_with_the_computer_is_a_copy_that_the_rules_checked(self):
        self.a.register('alice')
        game = self.seen(self.share(self.a, bot_game()))
        self.assertEqual(game, {'mode': 'bot', 'side': 'w', 'level': 3, 'initialFen': START_FEN, 'moves': ['h2e2', 'h9g7', 'h0g2'], 'winner': 'b',
                                'reason': 'resigned', 'players': {'w': OWNER, 'b': {'name': 'Máy cấp 3', 'kind': 'bot', 'publicId': None}}})
        game = self.seen(self.share(self.a, bot_game('g2', level=None, player='b', winner=None, reason='', title='Gọi 0900 000 000', note='x')))
        self.assertEqual((game['players']['w']['name'], game['players']['b'], game['winner'], game['reason']), ('Máy cơ bản', OWNER, None, ''))
        self.assertNotIn('0900', json.dumps(game), 'free text is not kept')
        for mode, side in (('local', None), ('import', 'b')):
            game = self.seen(self.share(self.a, bot_game('g-' + mode, mode=mode, player='b')))
            self.assertEqual((game['mode'], game['side'], game['level'], game['players']), (mode, side, None, {}), mode)
        self.visible(self.a)
        self.assertEqual(self.seen(self.share(self.a, bot_game()))['players']['w']['name'], 'alice')

    def test_the_board_decides_who_won(self):
        self.a.register('alice')
        for said in ({'winner': 'b', 'reason': 'resigned'}, {'winner': None, 'reason': 'draw_agreed'}, {'winner': None, 'reason': ''}):
            share_id = self.share(self.a, bot_game('g-mate', initialFen=MATE_FEN, moves=[MATE], **said))
            self.assertEqual((self.seen(share_id)['winner'], self.seen(share_id)['reason']), ('w', 'Chiếu hết'), said)
            self.ok(self.a.request(f'{SHARES}/{share_id}', 'DELETE', {}))

    def test_what_is_not_a_finished_legal_game_is_refused(self):
        self.a.register('alice')
        for wrong in ({'mode': 'online'}, {'mode': None}, {'player': 'x'}, {'level': 8}, {'level': True}, {'level': '3'}, {'moves': []}, {'moves': 'h2e2'},
                      {'moves': ['h2e2', 'h9g7'] * 201}, {'reason': 'cheated'}, {'winner': None}, {'winner': 'x'}, {'reason': ''}, {'reason': 'draw_agreed'},
                      {'reason': ['resigned']}, {'gameId': ''}, {'gameId': None}, {'gameId': 'a b'}, {'gameId': 'x' * 81}):
            self.assertEqual(self.direct(bot_game(**wrong)), (400, 'share_invalid'), wrong)
        for wrong in ({'moves': ['h2e3']}, {'moves': ['h2e2', 'h0g2']}, {'moves': [None]}, {'moves': [['h2e2']]}, {'moves': ['h2']}, {'initialFen': '9/9 w'}, {'initialFen': None}):
            self.assertEqual(self.direct(bot_game(**wrong)), (400, 'share_illegal_move'), wrong)
        self.assertEqual(self.ok(self.a.request(SHARES))['shares'], [])
        self.refused(self.a.request(SHARES, 'POST', bot_game(moves=['h2e3'])), 400, 'share_illegal_move')

    def test_a_game_has_one_link_until_it_is_switched_off_and_then_another_one(self):
        self.a.register('alice')
        self.b.register('bobby')
        first = self.share(self.a, bot_game())
        self.assertRegex(first, '^[0-9a-f]{16}$')
        self.assertEqual(self.share(self.a, bot_game()), first)
        other = self.share(self.b, bot_game())   # two accounts can have a game with the same id
        self.assertNotEqual(other, first)
        listed = self.ok(self.a.request(SHARES))['shares']
        self.assertEqual([(item['id'], item['gameId']) for item in listed], [(first, 'g1767000000000')])
        self.assertRegex(listed[0]['createdAt'], r'^\d{4}-\d\d-\d\dT')
        self.refused(self.b.request(f'{SHARES}/{first}', 'DELETE', {}), 404, 'share_not_found')
        self.assertEqual(self.ok(self.a.request(f'{SHARES}/{first}', 'DELETE', {}))['shares'], [])
        self.gone(first)
        self.refused(self.a.request(f'{SHARES}/{first}', 'DELETE', {}), 404, 'share_not_found')
        self.assertNotEqual(self.share(self.a, bot_game()), first)
        self.share(self.a, bot_game('g2'))
        self.assertEqual(self.ok(self.a.request(SHARES, 'DELETE', {}))['shares'], [])
        self.seen(other)
        for wrong in ('0' * 16, '', 'x', '../account', first.upper(), first + '0'):
            self.gone(wrong)

    def test_the_writes_need_the_page_of_this_account(self):
        self.a.register('alice')
        share_id = self.share(self.a, bot_game())
        for path, method in ((SHARES, 'POST'), (SHARES, 'DELETE'), (f'{SHARES}/{share_id}', 'DELETE')):
            self.assertEqual(self.a.request(path, method, bot_game(), csrf=False)[0], 403)
            self.assertEqual(self.a.request(path, method, bot_game(), origin='https://evil.example')[0], 403)
            self.assertEqual(self.anon.request(path, method, bot_game())[0], 401)
        self.assertEqual(self.anon.request(SHARES)[0], 401)
        self.assertEqual(self.a.request(f'{SHARES}/{share_id}')[0], 404)
        self.seen(share_id)

    def test_one_account_has_at_most_a_hundred_links_and_twenty_changes_a_minute(self):
        self.a.register('alice')
        with self.app.store.connect(True) as db:
            for i in range(shared_games.MAX_SHARED - 1):
                shared_games.share(db, self.a.uid, bot_game(f'g{i}'))
        self.share(self.a, bot_game('last'))
        self.refused(self.a.request(SHARES, 'POST', bot_game('more')), 409, 'share_limit')
        self.share(self.a, bot_game('g5'))   # one that has a link already
        answers = [self.a.request(f'{SHARES}/{"0" * 15}{i % 10}', 'DELETE', {})[0] for i in range(20)]
        self.assertEqual((answers[0], answers[-1]), (404, 429))

    def test_a_game_deleted_from_the_library_takes_its_link_along(self):
        self.a.register('alice')
        first, second, unsaved = [self.share(self.a, bot_game(name)) for name in ('g1', 'g2', 'g3')]
        def save(revision, *ids, wrapped=False):
            state = {'games': [{'id': name, 'moves': []} for name in ids]}
            return self.a.request('/api/state', 'PUT', {'revision': revision, 'state': {'learning': state} if wrapped else state})
        self.ok(save(0, 'g1', 'g2'))
        self.ok(save(1, 'g1', 'g2', 'g4'))
        for share_id in (first, second, unsaved):
            self.seen(share_id)   # g3 is not saved yet: another device wrote first
        self.refused(save(1, 'g2'), 409, 'revision_conflict')
        self.seen(first)
        self.ok(save(2, 'g2', 'g3', wrapped=True))
        self.gone(first)
        self.seen(second)
        self.ok(save(3))
        self.gone(second)
        self.gone(unsaved)
        for odd in ({'games': 'x'}, {'games': [None, {'id': 5}]}, {'learning': []}, {}):
            self.share(self.a, bot_game())
            revision = self.ok(self.a.request('/api/state'))['revision']
            self.ok(self.a.request('/api/state', 'PUT', {'revision': revision, 'state': odd}))

    def test_deleting_the_account_ends_its_links(self):
        self.a.register('alice')
        self.b.register('bobby')
        links = [self.share(client, bot_game()) for client in (self.a, self.b)]
        self.ok(self.a.request('/api/account', 'DELETE', {'password': PASSWORD}))
        self.gone(links[0])
        self.seen(links[1])
        delete_account_by_username(self.app.store, 'bobby', confirm=True)
        self.gone(links[1])
        with self.app.store.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM shared_games').fetchone()[0], 0)

    def test_the_export_lists_the_links(self):
        self.a.register('alice')
        share_id = self.share(self.a, bot_game())
        exported = self.ok(self.a.request('/api/export'))
        self.assertEqual([item['id'] for item in exported['sharedGames']], [share_id])

    def test_a_chat_shows_a_card_about_the_game_and_no_name(self):
        self.a.register('alice')
        self.visible(self.a)
        share_id, usual = self.share(self.a, bot_game()), self.page('')[1]
        status, page, headers = self.page('van=' + share_id)
        self.assertTrue(status.startswith('200'))
        self.assertEqual(headers['Cache-Control'], 'no-store')
        card = lambda text: dict(re.findall('<meta property="og:([a-z_]+)" content="([^"]*)">', text))
        self.assertEqual(card(page), {**card(usual), 'title': 'Ván cờ được chia sẻ · Cờ Chill', 'url': f'https://cochill.vn/?van={share_id}',
                                      'description': 'Đen thắng · 2 nước · Xem lại từng nước trên bàn cờ.', 'image': f'https://cochill.vn/van/{share_id}.png'})
        self.assertIn('<meta name="robots" content="noindex">', page)
        self.assertIn('<meta property="og:image:alt" content="Bàn cờ lúc hết ván">', page)
        self.assertNotIn('rel="canonical"', page)
        self.assertNotIn('alice', page)
        self.assertEqual(page[page.index('<link rel="icon"'):], usual[usual.index('<link rel="icon"'):], 'the same files and the same page')
        english = card(self.page(f'lang=en&van={share_id}')[1])
        self.assertEqual((english['title'], english['description'], english['url']),
                         ('A shared game · Cờ Chill', 'Black won · 2 moves · Replay it move by move on the board.', f'https://cochill.vn/?van={share_id}&amp;lang=en'))
        for wrong in ('van=', 'van=x', 'van=' + '0' * 16, 'van=%22%3E%3Cscript%3E', 'lang=en', 'v=1'):
            self.assertEqual(self.page(wrong)[1], usual, wrong)
        self.assertEqual(self.page('van=' + share_id, 'HEAD')[:2], (status, ''))
        self.ok(self.a.request(SHARES, 'DELETE', {}))
        self.assertEqual(self.page('van=' + share_id)[1], usual)

    def test_the_card_of_a_game_has_a_picture_of_its_last_position(self):
        self.a.register('alice')
        share_id = self.share(self.a, bot_game())
        status, png, headers = self.page('', path=f'/van/{share_id}.png')
        self.assertEqual((status, headers['Content-Type'], headers['Cache-Control'], headers['X-Robots-Tag'], headers['Content-Length']),
                         ('200 OK', 'image/png', 'no-store', 'noindex', str(len(png))))
        position = Position.from_fen(START_FEN).play('h2e2').play('h9g7').play('h0g2')
        self.assertTrue(png == board_card.draw(position.board, 'h0g2'))
        self.assertEqual(self.page('', 'HEAD', f'/van/{share_id}.png')[:2], ('200 OK', b''))
        black = self.share(self.a, bot_game('g2', player='b'))
        self.assertTrue(self.page('', path=f'/van/{black}.png')[1] == board_card.draw(position.board, 'h0g2', True), 'the side of the one who shares it is below')
        for wrong in ('0' * 16, share_id.upper() + 'x', share_id + '/x', ''):
            self.assertEqual(self.page('', path=f'/van/{wrong}.png')[0], '404 Not Found', wrong)
        self.assertEqual(self.page('', 'POST', f'/van/{share_id}.png')[0], '405 Method Not Allowed')
        self.ok(self.a.request(SHARES, 'DELETE', {}))
        self.assertEqual(self.page('', path=f'/van/{share_id}.png')[0], '404 Not Found', 'switched off')

    def test_the_link_of_a_position_has_a_card_with_that_position(self):
        code, usual = MIDDLE_FEN.replace('/', '-').replace(' ', '-'), self.page('')[1]
        card = lambda text: dict(re.findall('<meta property="og:([a-z_]+)" content="([^"]*)">', text))
        page = self.page('the=' + code)[1]
        self.assertEqual(card(page), {**card(usual), 'title': 'Thế cờ được chia sẻ · Cờ Chill', 'description': 'Đỏ đi trước. Mở ra để xem và chơi tiếp từ thế này.',
                                      'url': f'https://cochill.vn/?the={code}', 'image': f'https://cochill.vn/the/{code}.png'})
        self.assertIn('<meta name="robots" content="noindex">', page)
        self.assertIn('<meta property="og:image:alt" content="Bàn cờ với thế này">', page)
        self.assertNotIn('rel="canonical"', page)
        english = card(self.page(f'the={code[:-1]}b&lang=en')[1])
        self.assertEqual((english['title'], english['description'], english['url']),
                         ('A shared position · Cờ Chill', 'Black moves first. Open it to look and play on from here.', f'https://cochill.vn/?the={code[:-1]}b&amp;lang=en'))
        status, png, headers = self.page('', path=f'/the/{code}.png')
        self.assertEqual((status, headers['Content-Type'], headers['X-Robots-Tag']), ('200 OK', 'image/png', 'noindex'))
        self.assertTrue(png == board_card.draw(Position.from_fen(MIDDLE_FEN).board))
        for wrong in ('', 'x', code[:-2], code + '-w', code[:-1] + 'x', '4k4-9-9-9-9-9-9-9-9-4K4-w', '%22%3E%3Cscript%3E', '9' * 5000,
                      code + '%0A', code.replace('-', '/'), code[:-2] + '%20w%20%22%3E%3Cscript%3E%20a%20b-c'):
            self.assertEqual(self.page('the=' + wrong)[1], usual, wrong[:40])
            self.assertEqual(self.page('', path=f'/the/{wrong}.png')[0], '404 Not Found', wrong[:40])

    def test_the_picture_shows_every_piece_where_it_stands(self):
        board = Position.from_fen(START_FEN).board
        rows, empty = picture(board_card.draw(board)), picture(board_card.draw(('.',) * 90))
        looks = {}
        for point, piece in enumerate(board):
            line, column = divmod(point, 9)
            here = cell(rows, column, line)
            if piece == '.':
                self.assertTrue(here == cell(empty, column, line), point)
            else:
                looks.setdefault(piece, here[60 * 3 * 12:60 * 3 * 48])
                middle = [here[(y * 60 + x) * 3:(y * 60 + x) * 3 + 3] for y in range(18, 42) for x in range(18, 42)]
                self.assertEqual(any(r > 150 and g < 90 for r, g, _ in middle), piece.isupper(), 'red letters on the pieces of Red only')
        self.assertEqual(len(set(looks.values())), 14, 'every kind of piece looks different')
        turned = picture(board_card.draw(board, None, True))
        inside = lambda card, column, line: [cell(card, column, line)[(y * 60 + 15) * 3:(y * 60 + 45) * 3] for y in range(15, 45)]
        self.assertTrue(inside(turned, 4, 9) == inside(rows, 4, 0) != inside(rows, 4, 9), 'the General of Black below')
        self.assertTrue(inside(turned, 1, 7) == inside(rows, 7, 2) != inside(rows, 1, 7))
        self.assertTrue(rows[0] == empty[0])

    def test_the_drawn_parts_are_as_the_server_reads_them(self):
        png = board_card.PARTS.read_bytes()
        self.assertEqual(png[16:29], bytes([0, 0, 4, 176, 0, 0, 2, 178, 8, 6, 0, 0, 0]), '1200 x 690 with transparency')
        size = int.from_bytes(png[33:37], 'big')
        self.assertEqual((png[37:41], png[41 + size + 8:41 + size + 12]), (b'IDAT', b'IEND'))
        raw = zlib.decompress(png[41:41 + size])
        self.assertEqual((len(raw), any(raw[::4801])), (690 * 4801, False), 'no row is filtered')
        self.assertTrue(all(value == 255 for y in range(630) for value in raw[y * 4801 + 4:(y + 1) * 4801:4]), 'the card itself hides everything')

    def test_the_picture_marks_the_last_move(self):
        after = Position.from_fen(START_FEN).play('h2e2').board
        plain, marked = picture(board_card.draw(after)), picture(board_card.draw(after, 'h2e2'))
        differ = {(column, line) for line in range(10) for column in range(9) if cell(plain, column, line) != cell(marked, column, line)}
        self.assertEqual(differ, {(7, 7), (4, 7)})
        self.assertEqual(cell(marked, 7, 7)[(30 * 60 + 30) * 3:][:3], b'\xff' * 3)
        turned = picture(board_card.draw(after, 'h2e2', True))
        self.assertEqual(cell(turned, 1, 2)[(30 * 60 + 30) * 3:][:3], b'\xff' * 3)

    def test_pictures_are_small_quick_and_limited(self):
        board_card.draw(('.',) * 90)
        start = time.perf_counter()
        png = board_card.draw(Position.from_fen(MIDDLE_FEN).board, 'a0a1')
        self.assertLess(time.perf_counter() - start, 2)
        self.assertLess(len(png), 300_000, 'the largest picture that every chat takes')
        code = '4k4-9-9-9-9-9-9-9-9-3K5-w'
        answers = [self.page('', path=f'/the/{code}.png')[0] for _ in range(61)]
        self.assertEqual((set(answers[:60]), answers[60]), ({'200 OK'}, '429 Too Many Requests'))

    def test_the_card_counts_moves_and_names_a_result_only_when_there_is_one(self):
        game = {'moves': ['x'], 'winner': None, 'reason': ''}
        self.assertEqual(shared_games.preview(game)[1], '1 nước · Xem lại từng nước trên bàn cờ.')
        self.assertEqual(shared_games.preview(game, True)[1], '1 move · Replay it move by move on the board.')
        self.assertEqual(shared_games.preview({'moves': ['x'] * 61, 'winner': None, 'reason': 'draw_agreed'})[1], 'Hòa · 31 nước · Xem lại từng nước trên bàn cờ.')
        self.assertEqual(shared_games.preview({'moves': ['x'] * 12, 'winner': None, 'reason': 'repetition'}, True)[1], 'Draw · 6 moves · Replay it move by move on the board.')
        self.assertEqual(shared_games.preview({'moves': ['x'] * 60, 'winner': 'w', 'reason': 'Chiếu hết'}, True)[1], 'Red won · 30 moves · Replay it move by move on the board.')

    def test_a_long_game_is_checked_quickly(self):
        self.a.register('alice')
        moves = [('h0g2', 'h9g7', 'g2h0', 'g7h9')[i % 4] for i in range(shared_games.MAX_MOVES)]
        started = time.perf_counter()
        share_id = self.share(self.a, bot_game(moves=moves))
        self.assertLess(time.perf_counter() - started, 1, 'the other writers wait for this one')
        self.assertEqual(self.seen(share_id)['moves'], moves)


if __name__ == '__main__':
    unittest.main()
