"""The daily sums: what is counted, that nothing says who, and who may read them."""
from datetime import datetime
from functools import partial
from pathlib import Path
import re
import tempfile
import time
import unittest
from unittest.mock import patch

from app import daily_usage
from app.cloud_store import password_hash
from co_chill_server import CloudApplication
from tests.test_online_http import Engine, HttpClient, PASSWORD

USAGE = '/api/usage'
MORNING = datetime.fromisoformat('2027-01-06T09:00:00+07:00').timestamp()
HOUR, DAY = 3600, 86400


class DailyUsageTests(unittest.TestCase):
    def setUp(self):
        Path('var/tests').mkdir(parents=True, exist_ok=True)
        self.temp = tempfile.TemporaryDirectory(dir='var/tests')
        self.path = Path(self.temp.name) / 'data.sqlite3'
        quick = patch('app.cloud_store.password_hash', partial(password_hash, passes=1))   # these tests are not about passwords
        quick.start()
        self.addCleanup(quick.stop)
        self.app = CloudApplication(self.path, public_origin='', admin_totp_secret='', engine=Engine())
        self.a, self.b = [HttpClient(self.app, '10.20.30.' + str(i)) for i in (1, 2)]

    def tearDown(self):
        self.temp.cleanup()

    def send(self, client, *names):
        answer = client.request(USAGE, 'POST', {'names': list(names)}, csrf=False)
        self.assertEqual(answer[:2], (200, {'ok': True}))

    def add(self, now, *names):
        with self.app.store.connect(True) as db:
            daily_usage.add(db, {'names': list(names)}, now)

    def table(self, now=MORNING, **options):
        with self.app.store.connect() as db:
            return daily_usage.table(db, now, **options)

    def test_a_browser_without_a_session_is_added_to_the_sums_of_the_day(self):
        self.send(self.a, 'open', 'start')
        self.send(self.b, 'open', 'next-day', 'finish')
        row, = self.table(time.time())
        self.assertEqual({key: value for key, value in row.items() if value and key != 'day'}, {'open': 2, 'start': 1, 'finish': 1, 'next-day': 1, 'new': 1})
        self.assertRegex(row['day'], r'^\d{4}-\d\d-\d\d$')

    def test_nothing_in_the_database_says_who(self):
        self.a.request('/api/auth/register', 'POST', {'username': 'learner', 'password': PASSWORD, 'consent': True})
        def rows(db):
            tables = [row['name'] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")]
            return {name: [tuple(row) for row in db.execute(f'SELECT * FROM "{name}"')] for name in tables}
        with self.app.store.connect() as db:
            before = rows(db)
        self.send(self.a, 'open', 'practice')
        with self.app.store.connect() as db:
            after = rows(db)
            self.assertEqual([column['name'] for column in db.execute('PRAGMA table_info(daily_counts)')], ['day', 'name', 'count'])
        changed = {name: set(after[name]) - set(before[name]) for name in after if after[name] != before[name]}
        self.assertEqual(set(changed), {'daily_counts', 'rate_limits'})
        # The limit against floods keeps a keyed hash of the address, and no name of what was done.
        (bucket, _, count), = changed['rate_limits']
        self.assertTrue(re.fullmatch('[0-9a-f]{64}', bucket))
        self.assertEqual(count, 1)
        self.assertNotIn('10.20.30.1', str(after))

    def test_only_the_known_names_and_nothing_else_are_accepted(self):
        for data in ({}, {'names': []}, {'names': 'open'}, {'names': ['open', 'open']}, {'names': ['open', 'username']}, {'names': [1]}, {'names': [['open']]},
                     {'names': ['next-day', 'later']}, {'names': ['open'], 'user': 'learner'}):
            with self.subTest(data=data):
                status, body, *_ = self.a.request(USAGE, 'POST', data, csrf=False)
                self.assertEqual((status, body['code']), (400, 'usage_invalid'))
        self.assertEqual(self.table(9e9), [])
        self.assertEqual(self.a.request(USAGE, 'POST', {'names': ['open']}, origin='https://other.test')[0], 403)
        self.assertNotEqual(self.a.request(USAGE)[0], 200)

    def test_a_flood_from_one_address_stops_and_others_go_on(self):
        with patch.object(daily_usage, 'DAILY_LIMIT', 3):
            for _ in range(3):
                self.send(self.a, 'open')
            self.assertEqual(self.a.request(USAGE, 'POST', {'names': ['open']}, csrf=False)[0], 429)
            self.send(self.b, 'open')
        self.assertEqual(self.table(time.time())[0]['open'], 4)

    def test_the_day_is_the_day_in_vietnam(self):
        self.add(MORNING + 14.9 * HOUR, 'open')   # 23:54
        self.add(MORNING + 15.1 * HOUR, 'open', 'next-day')   # 00:06
        self.assertEqual([(row['day'], row['open'], row['new']) for row in self.table(MORNING + DAY)], [('2027-01-07', 1, 0), ('2027-01-06', 1, 1)])

    def test_the_table_has_thirty_days_and_a_first_visit_is_never_negative(self):
        for back in (0, 29, 30):
            self.add(MORNING - back * DAY, 'open')
        self.add(MORNING, 'later')
        self.add(MORNING, 'later')
        rows = self.table()
        self.assertEqual([row['day'] for row in rows], ['2027-01-06', '2026-12-08'])
        self.assertEqual((rows[0]['later'], rows[0]['new']), (2, 0))
        self.assertEqual(set(rows[0]), {'day', 'new', *daily_usage.NAMES})

    def test_only_the_operator_and_the_report_role_read_the_sums(self):
        self.send(self.a, 'open')
        self.assertEqual(self.b.request('/api/admin/stats')[0], 401)
        self.b.request('/api/auth/register', 'POST', {'username': 'learner', 'password': PASSWORD, 'consent': True})
        self.assertEqual(self.b.request('/api/admin/stats')[0], 403)
        with self.app.store.connect(True) as db:
            self.app.store.create_user(db, {'username': 'reporter', 'password': PASSWORD}, 'report')
        reporter = HttpClient(self.app, '10.20.30.3')
        reporter.request('/api/auth/login', 'POST', {'username': 'reporter', 'password': PASSWORD})
        status, stats, *_ = reporter.request('/api/admin/stats')
        self.assertEqual((status, stats['usage'][0]['open']), (200, 1))
        self.assertIn('accounts', stats)

    def test_the_page_and_the_server_know_the_same_names(self):
        page = Path('web/usage.js').read_text(encoding='utf-8')
        columns = re.findall(r"\['([\w-]+)', '", page[page.index('COLUMNS ='):page.index('const vietnamDay')])
        self.assertEqual(set(columns), {'new', *daily_usage.NAMES})


if __name__ == '__main__':
    unittest.main()
