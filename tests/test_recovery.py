"""A forgotten password: the recovery code, who gets one, what it opens, and what it never does."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import math
from pathlib import Path
import re
import sqlite3
import tempfile
import time
import unittest
from unittest.mock import patch

from app import cloud_store
from app.cloud_store import CODE_LETTERS, CloudStore, totp, typed_code, utc
from co_chill_server import CloudApplication, recovery_code_by_username
from tests.test_cloud import Client, FakeEngine, PASSWORD, TEST_TOTP
from tests.test_online_http import HttpClient

NEW = 'another-long-password'
CODE = re.compile(f'[{CODE_LETTERS}]{{4}}(-[{CODE_LETTERS}]{{4}}){{3}}')
REAL_SCRYPT = hashlib.scrypt


def quick_scrypt(password, *, salt, n, r, p, dklen):
    """The same function with little work: these tests ask who gets in, not how long a guess takes."""
    if (n, r) != (16384, 8):
        raise AssertionError('The server asked for a weaker hash.')
    return REAL_SCRYPT(password, salt=salt, n=16, r=r, p=p, dklen=dklen)


class RecoveryTests(unittest.TestCase):
    def setUp(self):
        Path('var/tests').mkdir(parents=True, exist_ok=True)
        self.temp = tempfile.TemporaryDirectory(dir='var/tests')
        self.path = Path(self.temp.name) / 'recovery.sqlite3'
        quick = patch('app.cloud_store.hashlib.scrypt', quick_scrypt)
        quick.start()
        self.addCleanup(quick.stop)
        self.app = CloudApplication(self.path, public_origin='', admin_totp_secret=TEST_TOTP, engine=FakeEngine())
        self.client = Client(self.app)
        status, result, headers = self.client.register()
        self.assertEqual((status, headers['Cache-Control']), (201, 'no-store'), result)
        self.code = result['recoveryCode']
        self.assertEqual(self.saved(self.client)[0], 200)

    def tearDown(self):
        self.temp.cleanup()

    def post(self, client, path, **data):
        status, result, _ = client.request(path, 'POST', data)
        return status, result

    def recover(self, code, name='player1', password=NEW, ip='127.0.0.9', client=None):
        return self.post(client or Client(self.app, ip), '/api/auth/recover', username=name, code=code, password=password)

    def login(self, password, name='player1', ip='127.0.0.8', **more):
        return self.post(Client(self.app, ip), '/api/auth/login', username=name, password=password, **more)

    def saved(self, client):
        """What the page sends when somebody presses "I saved the code"."""
        return self.post(client, '/api/account/recovery-code', saved=True)

    def row(self, name='player1'):
        with self.app.store.connect() as db:
            return dict(db.execute('SELECT * FROM users WHERE username=?', (name,)).fetchone())

    def set(self, **values):
        with self.app.store.connect(True) as db:
            db.execute(f"UPDATE users SET {','.join(key + '=?' for key in values)} WHERE username='player1'", tuple(values.values()))

    def test_a_new_account_gets_a_code_that_nobody_can_read_again(self):
        self.assertRegex(self.code, CODE)
        status, session, _ = self.client.request('/api/session')
        self.assertEqual((status, session['capabilities']['passwordRecovery']), (200, True))
        self.assertEqual(session['user']['recoveryCodeAt'][:10], utc()[:10], 'the day it was saved')
        exported = self.client.request('/api/export')[1]
        self.assertEqual(exported['account']['recoveryCodeAt'], session['user']['recoveryCodeAt'])
        row = self.row()
        self.assertTrue(row['password_hash'].startswith('scrypt$16384$8$5$') and row['recovery_hash'].startswith('scrypt$16384$8$1$'))
        with self.app.store.connect() as db:
            kept = '\n'.join(db.iterdump())
        for written in (json.dumps(session), json.dumps(exported), kept):
            for form in (self.code, typed_code(self.code)):
                self.assertNotIn(form, written)
        self.assertNotIn('scrypt', json.dumps([session, exported]))

    def test_codes_are_random_and_survive_paper_and_vietnamese_keyboards(self):
        with self.app.store.connect(True) as db, patch('app.cloud_store.password_hash', return_value='x'):  # not the slow hash
            codes = {self.app.store.new_recovery_code(db, self.client.csrf) for _ in range(200)}
        self.assertEqual(len(codes), 200)
        used = set(''.join(codes)) - {'-'}
        self.assertEqual(used, set(CODE_LETTERS), 'every letter of the alphabet comes up')
        self.assertGreaterEqual(16 * math.log2(len(CODE_LETTERS)), 64)
        # Telex and VNI change a vowel, D and W; 0/O and 1/I/L look alike on paper. Z, S, G and B are read as 2, 5, 6 and 8.
        self.assertFalse(used & set('AEIOUYDWL01ZSGB'))
        for typed in ('k7mp4rtx92hcvt6n', ' K7MP 4RTX 92HC VT6N ', 'K7MP–4RTX—92HC.VT6N', 'K7MP-4RTX-9ZHC-VTGN'):
            self.assertEqual(typed_code(typed), 'K7MP4RTX92HCVT6N', typed)
        for wrong in (None, 7, ['K7MP'], {}):
            self.assertEqual(typed_code(wrong), '')

    def test_the_code_sets_a_new_password_once_and_keeps_the_progress(self):
        self.client.request('/api/state', 'PUT', {'revision': 0, 'state': {'games': [{'id': 'g1'}]}})
        self.assertEqual(self.recover('K7MP-4RTX-92HC-VT6N')[0], 401)
        phone = Client(self.app, '127.0.0.9')
        status, result = self.recover(self.code.lower().replace('-', ' '), name='PLAYER1', client=phone)
        self.assertEqual((status, result['authenticated']), (200, True), result)
        self.assertRegex(result['recoveryCode'], CODE)
        self.assertNotEqual(result['recoveryCode'], self.code)
        self.assertEqual(phone.request('/api/state')[1]['state'], {'games': [{'id': 'g1'}]})
        self.saved(phone)
        self.assertFalse(self.client.request('/api/session')[1]['authenticated'], 'the other device is signed out')
        self.assertEqual(self.login(PASSWORD)[0], 401)
        self.assertEqual(self.recover(self.code)[0], 401, 'a code works once')
        self.assertEqual(self.login(NEW)[0], 200)
        self.assertEqual(self.recover(result['recoveryCode'], password='a-third-long-password')[0], 200)

    def test_the_answer_does_not_tell_which_part_was_wrong(self):
        with self.app.store.connect(True) as db:
            for role in ('admin', 'report'):
                self.app.store.create_user(db, {'username': 'staff-' + role, 'password': PASSWORD}, role)
        with patch('app.cloud_store.verify_password', wraps=cloud_store.verify_password) as slow:
            wrong = self.recover('K7MP-4RTX-92HC-VT6N')
            self.assertEqual((wrong[0], wrong[1]['code']), (401, 'invalid_recovery'))
            for name in ('nobody', 'staff-admin', 'staff-report', 'x' * 5000, None, 7, ['player1']):
                self.assertEqual(self.recover(self.code, name=name), wrong, name)
            self.set(recovery_hash=None, recovery_at=None)
            self.assertEqual(self.recover(self.code), wrong, 'an account without a code')
            self.assertEqual(slow.call_count, 9, 'the slow check runs every time, so the waiting time says nothing either')
        self.assertEqual(self.recover('', ip='127.0.0.7'), wrong)
        self.assertEqual(self.login(PASSWORD)[0], 200, 'nothing was changed')

    def test_a_staff_account_has_no_code_even_if_one_is_stored(self):
        self.set(role='admin')
        self.assertEqual(self.recover(self.code)[0], 401, 'the second factor of the operator cannot be passed by')
        self.set(role='report')
        self.assertEqual(self.recover(self.code)[0], 401)
        status, result, _ = self.client.request('/api/account/recovery-code', 'POST', {'currentPassword': PASSWORD})
        self.assertEqual((status, result['code']), (409, 'operator_no_recovery'))
        status, result, _ = self.client.request('/api/account', 'PATCH', {'currentPassword': PASSWORD, 'newPassword': NEW})
        self.assertEqual((status, result['recoveryCode']), (200, None))
        with self.app.store.connect(True) as db:
            self.app.store.create_user(db, {'username': 'owner', 'password': PASSWORD}, 'admin')
        self.assertIsNone(self.login(PASSWORD, 'owner', totpCode=totp(TEST_TOTP, int(time.time() / 30)))[1]['recoveryCode'])
        self.assertIsNone(self.row('owner')['recovery_hash'])

    def test_a_refused_password_does_not_use_up_the_code(self):
        for bad in ('short', None, 'x' * 257):
            status, result = self.recover(self.code, password=bad)
            self.assertEqual((status, result['code']), (400, 'password_policy'))
        self.assertEqual(self.login(PASSWORD)[0], 200)
        self.assertEqual(self.recover(self.code)[0], 200)

    def test_two_requests_with_the_same_code_open_the_account_once(self):
        def slowly(*args, real=cloud_store.verify_password):
            time.sleep(.3)  # as long as the real hash, so that the two overlap
            return real(*args)

        with patch('app.cloud_store.verify_password', slowly), ThreadPoolExecutor(2) as pool:
            answers = list(pool.map(lambda ip: self.recover(self.code, ip=ip)[0], ('127.0.0.31', '127.0.0.32')))
        self.assertEqual(sorted(answers), [200, 401])

    def test_a_locked_account_stays_locked_and_keeps_its_code(self):
        self.set(locked_until=time.time() + 3600, lock_reason='Phá ván')
        status, result = self.recover(self.code)
        self.assertEqual((status, result['code'], result['reason']), (403, 'account_locked', 'Phá ván'))
        self.assertEqual(self.recover('K7MP-4RTX-92HC-VT6N')[1]['code'], 'invalid_recovery', 'the lock is told only to its owner')
        self.set(locked_until=None)
        self.assertEqual(self.login(PASSWORD)[0], 200)
        self.assertEqual(self.recover(self.code)[0], 200)

    def test_wrong_passwords_do_not_close_the_way_back_and_wrong_codes_meet_limits(self):
        with patch('app.cloud_store.verify_password', return_value=False):  # the limits are tested here, not the slow hash
            self.assertEqual([self.login('incorrect', ip='203.0.113.9')[0] for _ in range(11)], [401] * 10 + [429])
        self.assertEqual(self.recover('K7MP-4RTX-92HC-VT6N', ip='203.0.113.9')[0], 401)
        with patch('app.cloud_store.verify_password', return_value=False):
            self.assertEqual([self.recover(self.code, ip='203.0.113.9')[0] for _ in range(10)], [401] * 9 + [429])
            self.assertEqual({self.recover(self.code, ip=f'198.51.100.{n % 12}')[0] for n in range(90)}, {401})
            self.assertEqual(self.recover(self.code, ip='192.0.2.7')[0], 429, 'many addresses together')
        self.assertEqual(self.login(PASSWORD, ip='192.0.2.8')[0], 200, 'and the owner still signs in with the password')

    def test_only_from_the_page_itself_and_only_when_signed_out(self):
        self.assertEqual(self.client.request('/api/auth/recover', 'POST', {'username': 'player1', 'code': self.code, 'password': NEW})[0], 409)
        stranger = Client(self.app, '127.0.0.9')
        for origin in (None, 'https://evil.example'):
            self.assertEqual(stranger.request('/api/auth/recover', 'POST', {'username': 'player1', 'code': self.code, 'password': NEW}, origin=origin)[0], 403)
        self.assertEqual(stranger.request('/api/auth/recover')[0], 401)
        self.assertEqual(self.recover(self.code)[0], 200)

    def test_not_in_the_middle_of_a_game_as_a_guest(self):
        lan, minh = HttpClient(self.app, '127.0.0.21'), HttpClient(self.app, '127.0.0.22')
        for guest in (lan, minh):
            self.assertEqual(guest.guest()[0], 201)
        room = lan.request('/api/rooms', 'POST', {'visibility': 'private'})[1]['code']
        minh.request(f'/api/rooms/{room}/join', 'POST')
        for guest in (lan, minh):
            guest.request(f'/api/rooms/{room}/ready', 'POST')
        status, result, _ = lan.request('/api/auth/recover', 'POST', {'username': 'player1', 'code': self.code, 'password': NEW})
        self.assertEqual((status, result['code']), (409, 'guest_game_live'), result)
        self.assertEqual(self.recover(self.code)[0], 200, 'the code was not used')

    def test_a_new_code_needs_the_password_and_ends_the_old_one(self):
        ask = lambda **data: self.client.request('/api/account/recovery-code', 'POST', data)[:2]
        for wrong in ({}, {'currentPassword': 'incorrect'}, {'currentPassword': None}):
            status, result = ask(**wrong)
            self.assertEqual((status, result['code']), (401, 'invalid_credentials'))
        self.assertEqual(self.client.request('/api/account/recovery-code', 'POST', {'currentPassword': PASSWORD}, csrf=False)[0], 403)
        self.assertEqual(self.post(Client(self.app, '127.0.0.6'), '/api/account/recovery-code', currentPassword=PASSWORD)[0], 401)
        status, result = ask(currentPassword=PASSWORD)
        self.assertEqual(status, 200)
        self.assertRegex(result['recoveryCode'], CODE)
        self.assertIsNone(result['user']['recoveryCodeAt'], 'not saved yet')
        self.assertTrue(self.client.request('/api/session')[1]['authenticated'], 'this device stays signed in')
        self.assertEqual(self.recover(self.code)[0], 401)
        self.assertEqual(self.recover(result['recoveryCode'])[0], 200)

    def test_guessing_the_password_there_meets_the_limit_of_the_account_page(self):
        with patch('co_chill_server.verify_password', return_value=False):
            answers = [self.client.request('/api/account/recovery-code', 'POST', {'currentPassword': 'x'})[0] for _ in range(20)]
        self.assertEqual(answers, [401] * 19 + [429], 'together with the "saved" of setUp')

    def test_a_new_password_brings_a_new_code_and_other_changes_do_not(self):
        # Somebody who knew the old password may have made a code for themselves: it has to end with that password.
        self.assertEqual(self.client.request('/api/account', 'PATCH', {'displayName': 'Tên mới'})[1].get('recoveryCode'), None)
        self.assertEqual(self.client.request('/api/account', 'PATCH', {'username': 'renamed', 'currentPassword': PASSWORD})[0], 200)
        self.client.request('/api/account', 'PATCH', {'username': 'player1', 'currentPassword': PASSWORD})
        status, result, _ = self.client.request('/api/account', 'PATCH', {'currentPassword': PASSWORD, 'newPassword': NEW})
        self.assertEqual(status, 200)
        self.assertRegex(result['recoveryCode'], CODE)
        self.assertEqual(self.recover(self.code, password='a-third-long-password')[0], 401)
        self.assertEqual(self.recover(result['recoveryCode'], password='a-third-long-password')[0], 200)

    def test_until_a_code_is_saved_every_sign_in_brings_a_new_one(self):
        # An account from before the codes, a page that was closed too early, an answer that never arrived: all the same.
        self.assertIsNone(self.login(PASSWORD)[1]['recoveryCode'], 'saved: it stays as it is')
        self.set(recovery_hash=None, recovery_at=None)
        self.assertIsNone(self.login('incorrect')[1].get('recoveryCode'))
        self.assertIsNone(self.row()['recovery_hash'])
        codes = []
        for _ in range(2):
            page = Client(self.app, '127.0.0.8')
            codes.append(self.post(page, '/api/auth/login', username='player1', password=PASSWORD)[1])
            self.assertRegex(codes[-1]['recoveryCode'], CODE)
            self.assertIsNone(codes[-1]['user']['recoveryCodeAt'])
        self.assertNotEqual(codes[0]['recoveryCode'], codes[1]['recoveryCode'])
        status, result = self.saved(page)
        self.assertEqual((status, result['recoveryCode'], result['user']['recoveryCodeAt'][:10]), (200, None, utc()[:10]))
        self.assertIsNone(self.login(PASSWORD)[1]['recoveryCode'])
        self.assertEqual(self.recover(codes[0]['recoveryCode'])[0], 401)
        self.assertEqual(self.recover(codes[1]['recoveryCode'])[0], 200)
        self.assertRegex(self.login(NEW)[1]['recoveryCode'], CODE, 'the code after a recovery has to be saved as well')

    def test_a_code_works_even_when_nobody_said_that_it_is_saved(self):
        status, result, _ = Client(self.app, '127.0.0.6').register('in-a-hurry')
        self.assertEqual((status, result['user']['recoveryCodeAt']), (201, None))
        self.assertEqual(self.recover(result['recoveryCode'], name='in-a-hurry')[0], 200)

    def test_saying_saved_needs_a_session_and_a_code(self):
        self.assertEqual(self.saved(Client(self.app, '127.0.0.6'))[0], 401)
        self.assertEqual(self.client.request('/api/account/recovery-code', 'POST', {'saved': True}, csrf=False)[0], 403)
        for almost in ('true', 1, None):
            self.assertEqual(self.post(self.client, '/api/account/recovery-code', saved=almost)[0], 401, 'anything else asks for the password')
        day = self.row()['recovery_at']
        self.saved(self.client)
        self.assertEqual(self.row()['recovery_at'], day, 'the first time counts')
        self.set(recovery_hash=None, recovery_at=None)
        self.assertIsNone(self.saved(self.client)[1]['user']['recoveryCodeAt'])

    def test_lists_of_accounts_do_not_say_who_has_a_code(self):
        with self.app.store.connect(True) as db:
            self.app.store.create_user(db, {'username': 'owner', 'password': PASSWORD}, 'admin')
        boss = Client(self.app, '127.0.0.5')
        self.assertEqual(self.post(boss, '/api/auth/login', username='owner', password=PASSWORD, totpCode=totp(TEST_TOTP, int(time.time() / 30)))[0], 200)
        for path in ('/api/admin/users', '/api/admin/users/' + self.row()['id']):
            self.assertNotIn('recovery', json.dumps(boss.request(path)[1]), path)

    def test_a_database_from_before_the_codes_is_brought_up_to_date(self):
        old = Path(self.temp.name) / 'old.sqlite3'
        store = CloudStore(old)
        with store.connect(True) as db:
            store.create_user(db, {'username': 'earlier', 'password': PASSWORD})
        with sqlite3.connect(old) as db:
            for column in ('recovery_hash', 'recovery_at'):
                db.execute(f'ALTER TABLE users DROP COLUMN {column}')
        db.close()
        for _ in range(2):
            store = CloudStore(old)
        with store.connect() as db:
            row = db.execute('SELECT * FROM users').fetchone()
            self.assertEqual((row['username'], row['recovery_hash'], row['recovery_at']), ('earlier', None, None))
            self.assertIsNone(store.user_view(row)['recoveryCodeAt'])

    def test_the_operator_hands_out_a_code_without_learning_the_password(self):
        before = self.row()
        info = recovery_code_by_username(self.app.store, 'Player1')
        self.assertEqual((info['username'], info['displayName'], info['recoveryCode']), ('player1', 'Người chơi', None))
        self.assertEqual(info['savedCodeAt'], utc(before['recovery_at']))
        self.assertEqual(self.row(), before, 'a preview changes nothing')
        info = recovery_code_by_username(self.app.store, 'player1', confirm=True)
        self.assertRegex(info['recoveryCode'], CODE)
        with self.app.store.connect() as db:
            self.assertEqual([tuple(row) for row in db.execute('SELECT actor_id,subject_id,action FROM audit')], [(None, before['id'], 'recovery-code')])
        self.assertEqual(self.recover(self.code)[0], 401)
        self.assertTrue(self.client.request('/api/session')[1]['authenticated'], 'nobody is signed out')
        self.assertEqual(self.row()['password_hash'], before['password_hash'], 'the password still works')
        self.assertEqual(self.recover(info['recoveryCode'])[0], 200)
        with self.app.store.connect(True) as db:
            self.app.store.create_user(db, {'username': 'owner', 'password': PASSWORD}, 'admin')
        for name in ('nobody', 'owner'):
            with self.assertRaises(ValueError):
                recovery_code_by_username(self.app.store, name, confirm=True)
        self.assertIsNone(self.row('owner')['recovery_hash'])


if __name__ == '__main__':
    unittest.main()
