"""Look for keys, passwords and private data files that must never be in this public repository.

    python tools/check_secrets.py             # files of the working copy, also those not committed yet
    python tools/check_secrets.py --history   # every version of every file in the Git history (about ten seconds)

tools/run_checks.py runs the first form. Only the place and the kind of a finding are printed, never the value itself.
A made-up password in a test is fine when it is made of words; a value with digits must contain "test", "example" or "fake".
A key that was pushed once has to be replaced with a new one. Deleting the line is not enough.
"""
from pathlib import Path
import argparse
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
KINDS = {
    'private key': rb'-----BEGIN [A-Z ]{0,20}PRIVATE KEY-----',
    'Amazon key': rb'\bAKIA[0-9A-Z]{16}\b',
    'GitHub token': rb'\b(?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_\w{40})',
    'Google key': rb'\bAIza[0-9A-Za-z_\-]{35}',
    'Google sign-in secret': rb'\bGOCSPX-[\w\-]{20}',
    'Slack token': rb'\bxox[abprs]-[\w\-]{10}',
    'AI service key': rb'\bsk-(?:ant-|proj-)?[A-Za-z0-9_\-]{24}',
    'login inside an address': rb'\b[a-z][a-z0-9+]{1,15}://[^\s/:@"\'<>]{1,40}:[^\s/@"\'<>]{3,80}@',
}
KINDS = {kind: re.compile(pattern) for kind, pattern in KINDS.items()}
# NAME = 'value' in code, NAME=value in a settings file.
NAME = rb'(?:secret|token|passw(?:or)?d|api_?key|pepper)\w{0,20}'
IN_CODE = re.compile(rb'(?i)' + NAME + rb'["\']?\s{0,3}[:=]\s{0,3}["\']([\w+/=\-]{12,200})["\']')
IN_SETTINGS = re.compile(rb'(?im)^\s{0,8}(?:export |Environment=)?\w{0,30}' + NAME + rb'=([^\s"\'$<{]{8,200})\s*$')
SETTINGS = re.compile(r'(?i)(\.env(\.\w+)*|\.(service|conf|ini|toml|ya?ml|sh|example))$')
MADE_UP = re.compile(rb'(?i)test|example|fake')
FILE_NAMES = re.compile(r'(?i)(^|/)(\.env(\.(?!example$)[\w.-]+)?|id_(rsa|ed25519|ecdsa)|[^/]+\.(pem|key|p12|pfx|sqlite3?|db|sqlite3-(wal|shm)))$')
PICTURES = re.compile(r'(?i)\.(webp|png|jpe?g|ico|woff2?|pdf|docx|xlsx|zip)$')
# Looked at by hand on 30/12/2026, in files removed long ago: the published sample key of a sign-in code test, and the
# words "paste your key here" in a guide.
KNOWN = {('var/v5-2026-10-23/serve_qa.py', 'value of a secret'), ('var/package-check-wl0iyom_/docs/DEPLOY_V5.md', 'value of a secret')}


def findings(name, data):
    """[(line, kind)] for one file. A bad file name has line 0."""
    found = [(0, 'file that belongs outside the repository')] if FILE_NAMES.search(name) else []
    if PICTURES.search(name):
        return found
    line = lambda match: data.count(b'\n', 0, match.start()) + 1
    for kind, pattern in KINDS.items():
        found += [(line(match), kind) for match in pattern.finditer(data) if not MADE_UP.search(match.group())]
    for pattern in [IN_CODE] + ([IN_SETTINGS] if SETTINGS.search(name) else []):
        found += [(line(match), 'value of a secret') for match in pattern.finditer(data)
                  if re.search(rb'\d', match.group(1)) and not MADE_UP.search(match.group(1))]
    return sorted(set(found))


def git(*arguments):
    return subprocess.run(['git', *arguments], cwd=ROOT, check=True, capture_output=True).stdout


def working_copy():
    for name in git('ls-files', '-z', '--cached', '--others', '--exclude-standard').decode('utf-8').split('\0'):
        path = ROOT / name
        if name and path.is_file():
            yield name, path.read_bytes()


def history():
    names = {}
    for entry in git('rev-list', '--all', '--objects').decode('utf-8', 'replace').splitlines():
        if len(entry) > 41:
            names[entry[:40]] = entry[41:]
    with subprocess.Popen(['git', 'cat-file', '--batch'], cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE) as reader:
        for sha, name in names.items():
            reader.stdin.write(sha.encode() + b'\n')
            reader.stdin.flush()
            _, kind, size = reader.stdout.readline().split()
            data = reader.stdout.read(int(size))
            reader.stdout.read(1)
            if kind == b'blob':
                yield name, data
        reader.stdin.close()


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--history', action='store_true', help='look at every version of every file in the Git history')
    args = parser.parse_args(argv)
    if not (ROOT / '.git').exists():
        print('SKIPPED: this copy has no Git data, so there is no list of the files that would be published.')
        return 0
    files, found = 0, set()
    for name, data in history() if args.history else working_copy():
        files += 1
        found |= {(name, line, kind) for line, kind in findings(name, data) if not (args.history and (name, kind) in KNOWN)}
    for name, line, kind in sorted(found):
        print(f'SECRET? {name}{f":{line}" if line else ""}: {kind}')
    print(f'{files} files looked at, {len(found)} possible secrets')
    return 1 if found else 0


if __name__ == '__main__':
    sys.exit(main())
