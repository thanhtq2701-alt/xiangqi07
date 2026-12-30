"""Reports, blocks and hidden profiles: who meets whom, who may read what, and what is deleted when."""
import json
from pathlib import Path
import sqlite3
import tempfile
import time
import unittest
from unittest.mock import patch

from app import player_safety
from app.cloud_store import APIError, CloudStore, totp
from app.online_rooms import GUEST_PREFIX, MESSAGES, OnlineRooms
from co_chill_server import CloudApplication, delete_account_by_username
from tests.test_online_http import Engine, HttpClient, PASSWORD

TEST_TOTP = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'  # test-only, as in tests/test_cloud.py


class RoomSafetyTests(unittest.TestCase):
    def setUp(self):
        Path('var/tests').mkdir(parents=True, exist_ok=True)
        self.temp = tempfile.TemporaryDirectory(dir='var/tests')
        self.path = Path(self.temp.name) / 'rooms.sqlite3'
        self.now = 1000.0
        self.rooms = OnlineRooms(self.path, clock=lambda: self.now)
        self.a = {'id': 'user_one', 'displayName': 'Một'}
        self.b = {'id': 'user_two', 'displayName': 'Hai'}
        self.c = {'id': 'user_three', 'displayName': 'Ba'}

    def tearDown(self):
        self.temp.cleanup()

    def assert_api(self, status, code, fn):
        with self.assertRaises(APIError) as caught:
            fn()
        self.assertEqual((caught.exception.status, caught.exception.code), (status, code))
        return caught.exception.message

    def together(self, first, second, visibility='private'):
        code = self.rooms.create(first, {'visibility': visibility})['code']
        self.rooms.join(second, code)
        return code

    def started(self, first=None, second=None, visibility='private'):
        first, second = first or self.a, second or self.b
        code = self.together(first, second, visibility)
        self.rooms.action(first, code, 'ready')
        room = self.rooms.action(second, code, 'ready')
        red = first if room['players']['w']['id'] == first['id'] else second
        return code, red, second if red is first else first

    def finish(self, code, loser):
        self.assertEqual(self.rooms.action(loser, code, 'resign', {'confirm': True})['status'], 'finished')

    def blocked_before(self, blocker, blocked):
        """The two met once, one blocked the other, and both left."""
        code, red, _ = self.started(blocker, blocked)
        self.finish(code, red)
        self.rooms.block(blocker, code, {'userId': blocked['id']})
        for person in (blocker, blocked):
            self.rooms.action(person, code, 'leave')

    def listed(self, user):
        return [room['code'] for room in self.rooms.list_public(user)['rooms']]

    def test_blocked_people_do_not_see_or_enter_each_others_rooms(self):
        self.blocked_before(self.a, self.b)
        for host, visitor, knows in ((self.a, self.b, False), (self.b, self.a, True)):
            code = self.rooms.create(host, {'visibility': 'public'})['code']
            self.assertEqual(self.listed(visitor), [])
            self.assertEqual(self.listed(self.c), [code], 'everybody else still sees the room')
            for watch in (False, True):
                said = self.assert_api(403, 'room_blocked', lambda: self.rooms.join(visitor, code, spectator=watch))
                # Only the person who set the block is told about it.
                self.assertEqual('chặn' in said.lower(), knows, said)
            self.assert_api(403, 'room_forbidden', lambda: self.rooms.snapshot(visitor, code))
            self.rooms.action(host, code, 'leave')

    def test_a_private_room_is_closed_to_a_blocked_person_who_has_the_code(self):
        self.blocked_before(self.a, self.b)
        code = self.together(self.a, self.c)
        self.assert_api(403, 'room_blocked', lambda: self.rooms.join(self.b, code, spectator=True))

    def test_matching_never_pairs_blocked_people(self):
        self.blocked_before(self.a, self.b)
        waiting = self.rooms.match(self.a, {'preset': 'blitz'})['code']
        other = self.rooms.match(self.b, {'preset': 'blitz'})
        self.assertNotEqual(other['code'], waiting)
        self.assertEqual(sum(p is not None for p in other['players'].values()), 1)
        self.now += 1
        self.assertIn(self.rooms.match(self.c, {'preset': 'blitz'})['code'], (waiting, other['code']))

    def test_matching_goes_on_when_a_block_appears_after_the_list_was_read(self):
        waiting = self.rooms.match(self.a, {'preset': 'blitz'})['code']
        listing = self.rooms.list_public(self.b)
        with self.rooms.connect() as db:
            player_safety.block(db, self.a['id'], self.b['id'], 'Hai', self.now)
        with patch.object(self.rooms, 'list_public', return_value=listing):
            room = self.rooms.match(self.b, {'preset': 'blitz'})
        self.assertNotEqual(room['code'], waiting)

    def test_blocking_in_a_waiting_room_separates_at_once(self):
        code = self.together(self.a, self.b)
        answer = self.rooms.block(self.a, code, {'userId': self.b['id']})   # The host blocks the visitor.
        self.assertTrue(answer['blocked'])
        self.assertEqual([p['id'] for p in answer['room']['players'].values() if p], [self.a['id']])
        self.assert_api(403, 'room_forbidden', lambda: self.rooms.snapshot(self.b, code))
        self.assertEqual(self.rooms.join(self.c, code)['status'], 'waiting', 'the seat is free for somebody else')
        self.rooms.action(self.c, code, 'leave')
        self.rooms.action(self.a, code, 'leave')
        code = self.together(self.c, self.b)
        answer = self.rooms.block(self.b, code, {'userId': self.c['id']})   # The visitor blocks the host.
        self.assertIsNone(answer['room'], 'whoever does not own the room leaves it')
        self.assertEqual([p['id'] for p in self.rooms.snapshot(self.c, code)['players'].values() if p], [self.c['id']])
        self.assertEqual(self.rooms.create(self.b)['status'], 'waiting', 'and is free to open another one')

    def test_a_running_game_goes_on_and_no_move_on_its_way_is_refused(self):
        code, red, black = self.started()
        before, saved = self.rooms.snapshot(red, code), self.saved(code)
        self.now += 4
        answer = self.rooms.block(black, code, {'userId': red['id']})
        self.assertEqual(answer['room']['blocked'], [red['id']])
        self.assertEqual(self.saved(code), saved, 'the game itself is not written again')
        self.assertEqual(answer['room']['clock']['w'], 596000, 'the answer has the clock of this moment')
        self.assertEqual(self.rooms.snapshot(red, code)['blocked'], [], 'the other player is not told')
        after = self.rooms.action(red, code, 'move', {'move': 'a3a4', 'nonce': 'nonce_0001', 'expectedRevision': before['revision']})
        self.assertEqual(after['moves'], ['a3a4'])
        self.assertEqual({p['displayName'] for p in answer['room']['players'].values()}, {'Một', 'Hai'}, 'players still see each other')
        self.assertEqual(self.rooms.join(black, code)['side'], 'b', 'a player comes back to their own game')

    def test_no_new_game_between_blocked_people(self):
        code, red, black = self.started()
        self.finish(code, red)
        self.rooms.action(red, code, 'rematch')
        self.rooms.block(red, code, {'userId': black['id']})
        self.assertEqual(self.rooms.snapshot(black, code)['rematch'], [], 'the invitation is taken back with the block')
        said = self.assert_api(409, 'rematch_blocked', lambda: self.rooms.action(red, code, 'rematch'))
        self.assertIn('chặn', said)
        room = self.rooms.action(black, code, 'rematch')
        self.assertEqual((room['status'], room['rematch']), ('finished', [black['id']]), 'it waits like any other invitation')
        self.assertEqual(self.rooms.snapshot(red, code)['rematch'], [], 'the blocker does not see it')
        [block] = self.rooms.blocks(red)['blocks']
        self.rooms.unblock(red, block['id'])
        self.assertEqual(self.rooms.action(red, code, 'rematch')['status'], 'waiting', 'after unblocking both may play again')

    def test_a_blocked_spectator_is_put_out_without_disturbing_the_game(self):
        code, red, black = self.started()
        self.rooms.join(self.c, code, spectator=True)
        revision = self.rooms.snapshot(red, code)['revision']
        room = self.rooms.block(black, code, {'userId': self.c['id']})['room']
        self.assertEqual((room['spectators'], room['revision']), ([], revision))
        self.assert_api(403, 'room_forbidden', lambda: self.rooms.snapshot(self.c, code))
        self.assert_api(403, 'room_blocked', lambda: self.rooms.join(self.c, code, spectator=True))
        self.assertFalse(self.rooms.has_live_context(self.c))

    def test_a_spectator_who_blocks_a_player_may_stay(self):
        code, red, _ = self.started()
        self.rooms.join(self.c, code, spectator=True)
        self.assertEqual(self.rooms.block(self.c, code, {'userId': red['id']})['room']['blocked'], [red['id']])
        self.assertEqual(self.rooms.join(self.c, code, spectator=True)['side'], None, 'and may open the page again')

    def saved(self, code):
        with self.rooms.connect(write=False) as db:
            return tuple(db.execute('SELECT updated_at,data FROM online_rooms WHERE code=?', (code,)).fetchone())

    def block_directly(self, blocker, blocked):
        with self.rooms.connect() as db:
            player_safety.block(db, blocker, blocked, 'Tên', self.now)

    def test_a_blocked_spectator_leaves_when_the_blocker_sits_down(self):
        self.block_directly(self.a['id'], self.c['id'])
        code = self.rooms.create(self.b)['code']
        self.rooms.join(self.c, code, spectator=True)
        self.assertEqual(self.rooms.join(self.a, code)['spectators'], [])
        self.assert_api(403, 'room_forbidden', lambda: self.rooms.snapshot(self.c, code))
        # The other way round, a blocked person who sits down cannot send away somebody who only watches.
        self.rooms.action(self.a, code, 'leave')
        self.block_directly('user_six', self.a['id'])
        self.rooms.join({'id': 'user_six', 'displayName': 'Sáu'}, code, spectator=True)
        self.assertEqual([x['id'] for x in self.rooms.join(self.a, code)['spectators']], ['user_six'])

    def test_messages_of_a_blocked_person_are_hidden_from_the_blocker_only(self):
        code, red, black = self.started()
        self.rooms.join(self.c, code, spectator=True)
        self.rooms.action(red, code, 'chat', {'message': 'hello'})
        self.rooms.action(black, code, 'chat', {'message': 'thanks'})
        room = self.rooms.block(black, code, {'userId': red['id']})['room']
        self.assertEqual([m['message'] for m in room['messages']], [MESSAGES['thanks']])
        for person in (red, self.c):
            self.assertEqual(len(self.rooms.snapshot(person, code)['messages']), 2)

    def test_the_list_of_blocks_belongs_to_one_person_and_gives_no_account_id(self):
        self.blocked_before(self.a, self.b)
        listing = self.rooms.blocks(self.a)
        [block] = listing['blocks']
        self.assertEqual((block['name'], block['guest'], set(block)), ('Hai', False, {'id', 'name', 'createdAt', 'guest'}))
        self.assertNotIn(self.b['id'], json.dumps(listing))
        self.assertEqual(self.rooms.blocks(self.b)['blocks'], [], 'the other person is not told')
        self.assert_api(404, 'block_not_found', lambda: self.rooms.unblock(self.b, block['id']))
        self.assertEqual(self.rooms.unblock(self.a, block['id'])['blocks'], [])
        code = self.rooms.create(self.a, {'visibility': 'public'})['code']
        self.assertEqual(self.listed(self.b), [code])

    def test_blocking_needs_another_person_in_the_same_room(self):
        code, red, black = self.started()
        for method in (self.rooms.block, self.rooms.report):
            self.assert_api(403, 'room_forbidden', lambda: method(self.c, code, {'userId': red['id'], 'reason': 'name'}))
            self.assert_api(404, 'player_not_here', lambda: method(red, code, {'userId': self.c['id'], 'reason': 'name'}))
            self.assert_api(404, 'player_not_here', lambda: method(red, code, {'userId': red['id'], 'reason': 'name'}))
            self.assert_api(404, 'player_not_here', lambda: method(red, code, {'userId': ['x'], 'reason': 'name'}))
            self.assert_api(404, 'player_not_here', lambda: method(red, code, {}))
        self.rooms.block(red, code, {'userId': black['id']})
        self.rooms.block(red, code, {'userId': black['id']})
        self.assertEqual(len(self.rooms.blocks(red)['blocks']), 1, 'blocking twice is one block')

    def test_a_person_can_block_a_limited_number_of_people(self):
        with self.rooms.connect() as db:
            for number in range(player_safety.MAX_BLOCKS):
                player_safety.block(db, self.a['id'], f'other_{number}', 'Tên', self.now)
            player_safety.block(db, self.a['id'], 'other_0', 'Tên', self.now)
            self.assert_api(409, 'block_limit', lambda: player_safety.block(db, self.a['id'], self.b['id'], 'Hai', self.now))

    def reports(self):
        with self.rooms.connect() as db:
            return [dict(row) for row in db.execute('SELECT * FROM player_reports ORDER BY created_at')]

    def test_a_report_is_kept_once_and_does_not_touch_the_game(self):
        code, red, black = self.started()
        before = self.rooms.snapshot(red, code)
        for _ in range(2):
            self.assertEqual(self.rooms.report(red, code, {'userId': black['id'], 'reason': 'harass'}), {'sent': True})
        self.rooms.report(red, code, {'userId': black['id'], 'reason': 'name'})
        rows = self.reports()
        self.assertEqual([(r['reporter_id'], r['subject_id'], r['reason'], r['place'], r['game_id'], r['status']) for r in rows],
                         [(red['id'], black['id'], reason, 'room', before['gameId'], 'new') for reason in ('harass', 'name')])
        self.assertEqual(rows[0]['shown_name'], black['displayName'])
        self.assertEqual(self.rooms.snapshot(red, code)['revision'], before['revision'])
        for reason in ('other', '', None, ['name'], 'Tên không phù hợp'):
            self.assert_api(400, 'report_reason', lambda: self.rooms.report(red, code, {'userId': black['id'], 'reason': reason}))
        self.assertNotIn('report', json.dumps(self.rooms.snapshot(black, code)), 'the reported person sees nothing')

    def test_a_deleted_person_leaves_no_block_and_no_report_about_them(self):
        code, red, black = self.started()
        self.rooms.block(red, code, {'userId': black['id']})
        self.rooms.block(black, code, {'userId': red['id']})
        self.rooms.report(red, code, {'userId': black['id'], 'reason': 'stall'})
        self.rooms.report(black, code, {'userId': red['id'], 'reason': 'cheat'})
        self.rooms.delete_identity(red['id'])
        with self.rooms.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM player_blocks').fetchone()[0], 0)
        [row] = self.reports()
        self.assertEqual((row['subject_id'], row['reason']), (black['id'], 'stall'), 'what they reported stays, without them')
        self.assertTrue(row['reporter_id'].startswith('deleted_'))

    def test_prune_removes_blocks_of_ended_guests_and_old_reports(self):
        guest, guest2 = GUEST_PREFIX + 'a1', GUEST_PREFIX + 'b2'
        with self.rooms.connect() as db:
            for pair in ((guest, 'user_one'), ('user_one', guest2), ('user_one', 'user_two')):
                player_safety.block(db, *pair, 'Tên', self.now)
            player_safety.report(db, 'user_one', 'user_two', 'Hai', 'name', 'profile', now=self.now)
        counts = lambda confirm=False: self.pruned(confirm)
        listed = lambda: sorted(block['guest'] for block in self.rooms.blocks({'id': 'user_one', 'displayName': 'Một'})['blocks'])
        self.now += 23 * 3600
        self.assertEqual(counts(), (0, 0))
        self.assertEqual(listed(), [False, True])
        self.now += 2 * 3600
        self.assertEqual(listed(), [False], 'a block with an ended guest is over before the daily cleaning')
        self.assertEqual(counts(), (2, 0))
        self.assertEqual(counts(), (2, 0), 'a preview changes nothing')
        counts(confirm=True)
        self.assertEqual(counts(), (0, 0))
        self.assertEqual([b['name'] for b in self.rooms.blocks({'id': 'user_one', 'displayName': 'Một'})['blocks']], ['Tên'], 'blocks between accounts stay')
        self.now += (player_safety.REPORT_DAYS - 1) * 86400
        self.assertEqual(counts(), (0, 1))
        counts(confirm=True)
        self.assertEqual(self.reports(), [])

    def pruned(self, confirm):
        with self.rooms.connect() as db:
            counts = OnlineRooms.prune_in_db(db, now=self.now, confirm=confirm)
        return counts['endedGuestBlocks'], counts['oldReports']


class SafetyHttpTests(unittest.TestCase):
    def setUp(self):
        Path('var/tests').mkdir(parents=True, exist_ok=True)
        self.temp = tempfile.TemporaryDirectory(dir='var/tests')
        self.path = Path(self.temp.name) / 'data.sqlite3'
        self.app = CloudApplication(self.path, public_origin='', admin_totp_secret=TEST_TOTP, engine=Engine())
        self.a, self.b, self.c, self.anon = [HttpClient(self.app, '127.0.0.' + str(i)) for i in (1, 2, 3, 4)]

    def tearDown(self):
        self.temp.cleanup()

    def expect(self, status, answer, code=None):
        self.assertEqual(answer[0], status, answer[1])
        if code:
            self.assertEqual(answer[1]['code'], code)
        return answer[1]

    def me(self, client):
        return client.request('/api/session')[1]['user']

    def staff(self, role, name, ip):
        with self.app.store.connect(True) as db:
            self.app.store.create_user(db, {'username': name, 'password': PASSWORD}, role)
        client = HttpClient(self.app, ip)
        code = {'totpCode': totp(TEST_TOTP, int(time.time() / 30))} if role == 'admin' else {}
        self.expect(200, client.request('/api/auth/login', 'POST', {'username': name, 'password': PASSWORD, **code}))
        return client

    def go_public(self, *clients):
        for client in clients:
            self.expect(200, client.request('/api/account/visibility', 'POST', {'visibility': 'public'}))

    def game(self, first, second):
        """A finished game between two people; both are still in the room."""
        code = self.expect(201, first.request('/api/rooms', 'POST', {'preset': 'untimed'}))['code']
        self.expect(200, second.request(f'/api/rooms/{code}/join', 'POST'))
        for client in (first, second):
            self.expect(200, client.request(f'/api/rooms/{code}/ready', 'POST'))
        self.expect(200, first.request(f'/api/rooms/{code}/resign', 'POST', {'confirm': True}))
        return code

    def test_guests_and_accounts_report_and_block_in_a_room(self):
        self.a.guest('Khách Lan')
        self.b.register('bobby')
        code = self.game(self.a, self.b)
        self.expect(401, self.anon.request(f'/api/rooms/{code}/report', 'POST', {'userId': self.b.uid, 'reason': 'name'}))
        self.expect(403, self.a.request(f'/api/rooms/{code}/report', 'POST', {'userId': self.b.uid, 'reason': 'name'}, csrf=False))
        self.expect(403, self.a.request(f'/api/rooms/{code}/block', 'POST', {'userId': self.b.uid}, csrf=False))
        self.assertEqual(self.expect(200, self.a.request(f'/api/rooms/{code}/report', 'POST', {'userId': self.b.uid, 'reason': 'harass'})), {'sent': True})
        answer = self.expect(200, self.b.request(f'/api/rooms/{code}/block', 'POST', {'userId': self.a.uid}))
        self.assertEqual(answer['room']['blocked'], [self.a.uid])
        [block] = self.expect(200, self.b.request('/api/rooms/blocks'))['blocks']
        self.assertEqual((block['name'], block['guest']), ('Khách Lan', True), 'a block with a guest ends by itself')
        self.expect(403, self.b.request('/api/rooms/blocks/' + block['id'], 'DELETE', csrf=False))
        self.expect(404, self.a.request('/api/rooms/blocks/' + block['id'], 'DELETE'), 'block_not_found')
        self.expect(404, self.b.request('/api/rooms/blocks/../../x', 'DELETE'))
        self.assertEqual(self.expect(200, self.b.request('/api/rooms/blocks/' + block['id'], 'DELETE')), {'blocks': []})

    def test_reports_are_limited_per_person_and_per_address(self):
        self.a.register('alice')
        self.b.register('bobby')
        code = self.game(self.a, self.b)
        send = lambda: self.a.request(f'/api/rooms/{code}/report', 'POST', {'userId': self.b.uid, 'reason': 'stall'})
        for _ in range(10):
            self.expect(200, send())
        status, body, headers = send()
        self.assertEqual((status, body['code']), (429, 'rate_limited'))
        self.assertIn('Retry-After', headers)
        self.expect(200, self.b.request(f'/api/rooms/{code}/report', 'POST', {'userId': self.a.uid, 'reason': 'stall'}))
        self.expect(200, self.a.request(f'/api/rooms/{code}/block', 'POST', {'userId': self.b.uid}))
        self.go_public(self.b)
        profile = '/api/public/' + self.me(self.b)['publicId'] + '/report'
        self.expect(429, self.a.request(profile, 'POST', {'reason': 'name'}), 'rate_limited')   # One limit for rooms and profiles.
        for number in range(60):
            self.app.limit_reports(f'user_{number}', '10.0.0.1')
        with self.assertRaises(APIError) as caught:
            self.app.limit_reports('user_new', '10.0.0.1')
        self.assertEqual(caught.exception.status, 429)

    def test_a_public_profile_can_be_reported_and_blocked_by_other_accounts_only(self):
        self.a.register('alice')
        self.b.register('bobby')
        self.go_public(self.b)
        bobby = self.me(self.b)
        path = '/api/public/' + bobby['publicId']
        for _ in range(70):   # Nobody without an account uses up the reports of the people at the same address.
            self.expect(401, self.anon.request(path + '/report', 'POST', {'reason': 'name'}))
        with self.app.store.connect() as db:
            self.assertLess(db.execute('SELECT COUNT(*) FROM rate_limits').fetchone()[0], 8)
        self.c.guest()
        self.expect(401, self.c.request(path + '/block', 'POST', {}))
        self.expect(403, self.a.request(path + '/block', 'POST', {}, csrf=False))
        self.expect(409, self.b.request(path + '/report', 'POST', {'reason': 'name'}), 'own_profile')
        self.expect(409, self.b.request(path + '/block', 'POST', {}), 'own_profile')
        self.expect(400, self.a.request(path + '/report', 'POST', {'reason': 'stall'}), 'report_reason')
        self.assertEqual(self.expect(200, self.a.request(path + '/report', 'POST', {'reason': 'contact'})), {'sent': True})
        self.assertEqual(self.expect(200, self.a.request(path + '/block', 'POST', {})), {'blocked': True})
        self.assertEqual([b['name'] for b in self.expect(200, self.a.request('/api/rooms/blocks'))['blocks']], ['bobby'])
        room = self.expect(201, self.a.request('/api/rooms', 'POST', {'visibility': 'public'}))
        self.assertEqual(self.expect(200, self.b.request('/api/rooms'))['rooms'], [])
        self.expect(403, self.b.request(f"/api/rooms/{room['code']}/join", 'POST'), 'room_blocked')
        self.expect(200, self.b.request('/api/account/visibility', 'POST', {'visibility': 'private'}))
        for action in ('report', 'block'):   # A private profile answers like one that does not exist.
            self.expect(404, self.a.request(path + '/' + action, 'POST', {'reason': 'name'}), 'profile_not_found')
            self.expect(404, self.a.request('/api/public/000000000000/' + action, 'POST', {'reason': 'name'}), 'profile_not_found')

    def test_a_block_from_a_profile_separates_a_waiting_room(self):
        self.a.register('alice')
        self.b.register('bobby')
        self.go_public(self.b)
        code = self.expect(201, self.a.request('/api/rooms', 'POST', {}))['code']
        self.expect(200, self.b.request(f'/api/rooms/{code}/join', 'POST'))
        self.expect(200, self.a.request('/api/public/' + self.me(self.b)['publicId'] + '/block', 'POST', {}))
        self.expect(403, self.b.request('/api/rooms/' + code), 'room_forbidden')

    def test_only_the_operator_reads_reports_grouped_by_person(self):
        self.a.register('alice')
        self.b.register('bobby')
        self.c.guest('Khách Lan')
        admin, report = self.staff('admin', 'owner1', '127.0.0.8'), self.staff('report', 'helper', '127.0.0.9')
        code = self.game(self.a, self.b)
        for reason in ('name', 'harass'):
            self.expect(200, self.a.request(f'/api/rooms/{code}/report', 'POST', {'userId': self.b.uid, 'reason': reason}))
        for client in (self.a, self.b):
            self.expect(200, client.request(f'/api/rooms/{code}/leave', 'POST'))
        code = self.game(self.c, self.b)
        self.expect(200, self.c.request(f'/api/rooms/{code}/report', 'POST', {'userId': self.b.uid, 'reason': 'name'}))
        self.expect(200, self.b.request(f'/api/rooms/{code}/report', 'POST', {'userId': self.c.uid, 'reason': 'stall'}))
        for client, status in ((self.anon, 401), (self.a, 403), (report, 403)):
            self.expect(status, client.request('/api/admin/player-reports'))
        found = self.expect(200, admin.request('/api/admin/player-reports'))
        self.assertEqual(found['new'], 4)
        bobby = next(p for p in found['people'] if p['username'] == 'bobby')
        guest = next(p for p in found['people'] if p['kind'] == 'guest')
        self.assertEqual((bobby['kind'], bobby['name'], bobby['reporters'], bobby['new'], len(bobby['reports'])), ('account', 'bobby', 2, 3, 3))
        self.assertEqual((guest['name'], guest['username'], guest['reports'][0]['by']['username']), ('Khách Lan', None, 'bobby'))
        self.assertEqual({r['by']['name'] for r in bobby['reports']}, {'alice', 'Khách'})
        seen = [r['id'] for r in bobby['reports']][:2]
        self.expect(403, report.request('/api/admin/player-reports', 'PATCH', {'reports': seen, 'status': 'resolved'}))
        self.expect(403, self.a.request('/api/admin/player-reports', 'PATCH', {'reports': seen, 'status': 'resolved'}))
        for bad in ({'reports': seen, 'status': 'gone'}, {'reports': [], 'status': 'resolved'}, {'reports': 'x', 'status': 'resolved'},
                    {'reports': [1], 'status': 'resolved'}, {'status': 'resolved'}):
            self.expect(400, admin.request('/api/admin/player-reports', 'PATCH', bad))
        self.expect(200, admin.request('/api/admin/player-reports', 'PATCH', {'reports': seen, 'status': 'resolved'}))
        found = self.expect(200, admin.request('/api/admin/player-reports'))
        self.assertEqual(found['new'], 2, 'only what the operator had seen is closed')
        self.assertEqual(found['people'][0]['new'] and found['people'][1]['new'], 1, 'both people still have something new')
        # After the operator has dealt with it, the same thing can be reported again.
        self.expect(200, admin.request('/api/admin/player-reports', 'PATCH', {'reports': [r['id'] for p in found['people'] for r in p['reports']], 'status': 'declined'}))
        self.assertEqual(self.expect(200, admin.request('/api/admin/player-reports'))['new'], 0)
        for _ in range(2):
            self.expect(200, self.c.request(f'/api/rooms/{code}/report', 'POST', {'userId': self.b.uid, 'reason': 'name'}))
        found = self.expect(200, admin.request('/api/admin/player-reports'))
        self.assertEqual((found['new'], found['people'][0]['username'], len(found['people'][0]['reports'])), (1, 'bobby', 4), 'and comes first')
        self.assertEqual(self.expect(404, admin.request('/api/admin/player-reports', 'PATCH', {'reports': ['0' * 32], 'status': 'resolved'}))['code'], 'report_not_found')
        with self.app.store.connect() as db:
            self.assertEqual([r[0] for r in db.execute("SELECT action FROM audit WHERE action='player-reports'")], ['player-reports'] * 2)

    def hide(self, admin, user_id, hidden=True, reason='Tên hiển thị xúc phạm người khác.'):
        return admin.request(f'/api/admin/users/{user_id}/profile', 'POST', {'hidden': hidden, 'reason': reason})

    def test_a_hidden_profile_is_private_for_everyone_and_its_owner_reads_why(self):
        self.a.register('alice')
        self.b.register('bobby')
        self.go_public(self.a, self.b)
        self.game(self.a, self.b)
        admin, report = self.staff('admin', 'owner1', '127.0.0.8'), self.staff('report', 'helper', '127.0.0.9')
        alice, bobby = self.me(self.a), self.me(self.b)
        self.assertIsNone(bobby['profileHidden'])
        self.expect(403, self.hide(report, bobby['id']))
        self.expect(403, self.hide(self.a, bobby['id']))
        for reason in ('', 'ab', 'x' * 501, None, 5):
            self.expect(400, self.hide(admin, bobby['id'], reason=reason))
        self.expect(400, self.hide(admin, bobby['id'], hidden='yes'))
        self.expect(409, self.hide(admin, self.me(admin)['id']), 'operator_profile_private')
        self.expect(200, self.hide(admin, bobby['id']))
        self.expect(404, self.anon.request('/api/public/' + bobby['publicId']), 'profile_not_found')
        profile = self.expect(200, self.anon.request('/api/public/' + alice['publicId']))
        self.assertEqual(profile['games'][0]['opponent'], {'name': 'Người chơi ẩn', 'kind': 'private', 'publicId': None})
        hidden = self.me(self.b)['profileHidden']
        self.assertEqual(hidden['reason'], 'Tên hiển thị xúc phạm người khác.')
        self.assertRegex(hidden['since'], r'^20\d\d-')
        self.expect(409, self.b.request('/api/account/visibility', 'POST', {'visibility': 'public'}), 'profile_hidden')
        self.expect(200, self.b.request('/api/state'))   # Signed in as before: hiding is not a lock.
        for client in (admin, report):   # Lists and details say that it is hidden; the words are for its owner and the operator.
            row = next(u for u in self.expect(200, client.request('/api/admin/users'))['users'] if u['username'] == 'bobby')
            self.assertIs(row['profileHidden'], True)
            self.assertIs(self.expect(200, client.request('/api/admin/users/' + bobby['id']))['user']['profileHidden'], True)
        self.expect(200, self.hide(admin, bobby['id'], hidden=False, reason=''))
        self.assertIsNone(self.me(self.b)['profileHidden'])
        self.expect(200, self.anon.request('/api/public/' + bobby['publicId']))
        with self.app.store.connect() as db:
            self.assertEqual([tuple(r) for r in db.execute("SELECT action,subject_id FROM audit WHERE action LIKE 'profile-%' ORDER BY id")],
                             [('profile-hide', bobby['id']), ('profile-show', bobby['id'])])

    def test_a_hidden_person_has_a_neutral_name_in_new_rooms(self):
        self.a.register('alice')
        self.b.register('bobby')
        admin = self.staff('admin', 'owner1', '127.0.0.8')
        self.expect(200, self.hide(admin, self.me(self.b)['id']))
        code = self.expect(201, self.a.request('/api/rooms', 'POST', {}))['code']
        room = self.expect(200, self.b.request(f'/api/rooms/{code}/join', 'POST'))
        self.assertEqual({p['displayName'] for p in room['players'].values()}, {'alice', 'Người chơi'})

    def test_export_has_what_a_person_sent_and_not_what_others_said_about_them(self):
        self.a.register('alice')
        self.b.register('bobby')
        code = self.game(self.a, self.b)
        self.expect(200, self.a.request(f'/api/rooms/{code}/report', 'POST', {'userId': self.b.uid, 'reason': 'cheat'}))
        self.expect(200, self.a.request(f'/api/rooms/{code}/block', 'POST', {'userId': self.b.uid}))
        mine = self.expect(200, self.a.request('/api/export'))
        self.assertEqual([(r['reason'], r['place'], r['shownName']) for r in mine['playerReports']], [('cheat', 'room', 'bobby')])
        self.assertEqual([b['name'] for b in mine['blockedPlayers']], ['bobby'])
        self.assertNotIn(self.b.uid, json.dumps(mine), 'no account id of the other person')
        theirs = self.expect(200, self.b.request('/api/export'))
        self.assertEqual((theirs['playerReports'], theirs['blockedPlayers']), ([], []))

    def test_deleting_an_account_or_a_guest_session_removes_their_blocks_and_the_reports_about_them(self):
        for name in ('alice', 'carol', 'david'):
            client = HttpClient(self.app, '127.0.1.' + str(len(name) + ord(name[0])))
            client.register(name)
            setattr(self, name, client)
        self.b.guest('Khách Lan')
        code = self.game(self.alice, self.b)
        for client, other in ((self.alice, self.b), (self.b, self.alice)):
            self.expect(200, client.request(f'/api/rooms/{code}/report', 'POST', {'userId': other.uid, 'reason': 'name'}))
            self.expect(200, client.request(f'/api/rooms/{code}/block', 'POST', {'userId': other.uid}))
        self.expect(200, self.b.request('/api/rooms/guest', 'DELETE'))
        self.assertEqual(self.rows(), (0, [(self.alice.uid, True)]))
        self.expect(200, self.alice.request('/api/account', 'DELETE', {'password': PASSWORD}))
        self.assertEqual(self.rows(), (0, []))
        code = self.game(self.carol, self.david)
        self.expect(200, self.carol.request(f'/api/rooms/{code}/report', 'POST', {'userId': self.david.uid, 'reason': 'name'}))
        self.expect(200, self.carol.request(f'/api/rooms/{code}/block', 'POST', {'userId': self.david.uid}))
        delete_account_by_username(self.app.store, 'david', confirm=True)   # The operator, on request.
        self.assertEqual(self.rows(), (0, []))

    def rows(self):
        with self.app.store.connect() as db:
            return (db.execute('SELECT COUNT(*) FROM player_blocks').fetchone()[0],
                    [(r[0], r[1].startswith('deleted_')) for r in db.execute('SELECT subject_id,reporter_id FROM player_reports')])

    def test_an_older_database_gets_the_new_columns_and_tables(self):
        old = Path(self.temp.name) / 'old.sqlite3'
        db = sqlite3.connect(old)
        try:
            db.executescript('''CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL COLLATE NOCASE,
                display_name TEXT NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('user','admin','report')),
                created_at REAL NOT NULL, last_login REAL, last_activity REAL, locked_until REAL, lock_reason TEXT NOT NULL DEFAULT '',
                totp_step INTEGER NOT NULL DEFAULT -1, test_account INTEGER NOT NULL DEFAULT 0,
                public_id TEXT, profile_visibility TEXT NOT NULL DEFAULT 'unset');''')
            db.execute("INSERT INTO users(id,username,display_name,password_hash,role,created_at,public_id,profile_visibility) "
                       "VALUES ('u1','olduser','Cũ','x','user',1,'0123456789ab','public')")
            db.commit()
        finally:
            db.close()
        store = CloudStore(old)
        CloudStore(old)  # running the migration twice is harmless
        with store.connect() as db:
            row = store.public_user(db, '0123456789ab')
            self.assertEqual((row['display_name'], row['profile_hidden_at'], row['profile_hidden_reason']), ('Cũ', None, ''), 'nobody is hidden by the update')
            self.assertEqual(db.execute('SELECT (SELECT COUNT(*) FROM player_blocks)+(SELECT COUNT(*) FROM player_reports)').fetchone()[0], 0)


if __name__ == '__main__':
    unittest.main()
