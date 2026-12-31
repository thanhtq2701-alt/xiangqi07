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

from app import shared_games
from app.cloud_store import APIError, password_hash
from app.rules import START_FEN
from co_chill_server import CloudApplication, delete_account_by_username
from tests.test_online_http import Engine, HttpClient, PASSWORD

SHARES = '/api/account/shares'
MATE_FEN, MATE = '3k5/8R/9/9/9/9/9/9/9/R3K4 w', 'a0a9'
HIDDEN = {'name': 'Người chơi ẩn', 'kind': 'private', 'publicId': None}
OWNER = {'name': 'Người chia sẻ', 'kind': 'owner', 'publicId': None}


def bot_game(game_id='g1767000000000', **changes):
    return {'gameId': game_id, 'mode': 'bot', 'player': 'w', 'level': 3, 'initialFen': START_FEN, 'moves': ['h2e2', 'h9g7', 'h0g2'],
            'winner': 'b', 'reason': 'resigned', **changes}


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

    def page(self, query, method='GET'):
        """The raw page, as a chat or a browser asks for it: HttpClient reads JSON only."""
        answer = {}
        env = {'REQUEST_METHOD': method, 'PATH_INFO': '/', 'QUERY_STRING': query, 'HTTP_HOST': 'localhost:8769', 'wsgi.url_scheme': 'http',
               'wsgi.input': io.BytesIO(), 'REMOTE_ADDR': '127.0.0.9'}
        body = b''.join(self.app(env, lambda status, headers: answer.update(status=status, headers=dict(headers))))
        return answer['status'], body.decode('utf-8'), answer['headers']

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
                                      'description': 'Đen thắng · 2 nước · Xem lại từng nước trên bàn cờ.'})
        self.assertIn('<meta name="robots" content="noindex">', page)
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
