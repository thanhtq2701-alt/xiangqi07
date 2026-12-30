"""tools/check_secrets.py: finds planted keys, accepts made-up passwords, never prints a value."""
from pathlib import Path
from unittest import mock
import contextlib
import io
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
import check_secrets  # noqa: E402

# Put together here, so that this file does not look like a leak itself.
LETTERS = 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8s9T0'
PLANTED = {
    'private key': '-----BEGIN RSA ' + 'PRIVATE KEY-----',
    'Amazon key': 'AKIA' + 'ABCDEFGH12345678',
    'GitHub token': 'ghp_' + LETTERS[:36],
    'Google key': 'AIza' + LETTERS[:35],
    'Google sign-in secret': 'GOCSPX-' + LETTERS[:24],
    'Slack token': 'xoxb-' + '1234567890-abc',
    'AI service key': 'sk-' + 'ant-' + LETTERS[:30],
    'login inside an address': 'postgres' + '://owner:' + 'hunter22@db.local/x',
    'value of a secret': 'SESSION_SECRET = ' + "'" + LETTERS[:24] + "'",
}


class CheckSecretsTests(unittest.TestCase):
    def test_each_kind_is_found_on_its_line(self):
        for kind, text in PLANTED.items():
            with self.subTest(kind=kind):
                self.assertIn((3, kind), check_secrets.findings('app/x.py', f'one\ntwo\nvalue {text}\n'.encode()))

    def test_settings_without_quotation_marks(self):
        line = ('CO_CHILL_TOKEN=' + LETTERS[:20]).encode()
        self.assertEqual(check_secrets.findings('deploy/cochill.env.example', line), [(1, 'value of a secret')])
        for harmless in (b'CO_CHILL_TOKEN=', b'CO_CHILL_TOKEN=<your token 1>', b'CO_CHILL_TOKEN=$TOKEN_FROM_1'):
            self.assertEqual(check_secrets.findings('deploy/cochill.env.example', harmless), [])

    def test_made_up_values_and_plain_code_are_accepted(self):
        for text in ("PASSWORD = 'test-password-strong'", "password: 'new-password-long'", "token = 'example-token-123'",
                     "token = secrets.token_hex(16)", "password=data['currentPassword']", 'https://cochill.vn:443/a@b'):
            with self.subTest(text=text):
                self.assertEqual(check_secrets.findings('tests/x.py', text.encode()), [])

    def test_private_files_are_found_by_name(self):
        for name in ('.env', '.env.production', 'deploy/server.pem', 'var/cochill.sqlite3', 'backup.db', 'keys/id_rsa'):
            self.assertEqual(check_secrets.findings(name, b''), [(0, 'file that belongs outside the repository')], name)
        for name in ('.env.example', 'deploy/cochill.env.example', 'web/keyboard.js', 'tests/test_environment.py'):
            self.assertEqual(check_secrets.findings(name, b''), [], name)

    def test_the_value_is_never_printed(self):
        shown = io.StringIO()
        with mock.patch.object(check_secrets, 'working_copy', lambda: [('app/x.py', PLANTED['GitHub token'].encode())]), contextlib.redirect_stdout(shown):
            self.assertEqual(check_secrets.main([]), 1)
        self.assertIn('app/x.py:1: GitHub token', shown.getvalue())
        self.assertNotIn(LETTERS[:8], shown.getvalue())


if __name__ == '__main__':
    unittest.main()
