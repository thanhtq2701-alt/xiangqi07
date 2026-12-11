"""Stamp ?v=<content version> on the static files the frontend loads.

The server lets browsers cache a file for a year only when ?v= matches its current
content, so a changed file always reaches users once its reference is stamped again.

Run after editing anything in web/:  python tools/stamp_static_versions.py
tools/run_checks.py runs this with --check and fails if a stamp is out of date. Both modes also
fail when curriculum-pack.js names another version of a chapter text file (curriculum-text-*.js),
which the browser loads by itself; the curriculum importer writes those versions.
"""
from pathlib import Path
import argparse
import json
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app.static_version import content_version  # noqa: E402

WEB = ROOT / 'web'
STAMP = rb'(?:\?v=[0-9a-f]{8})?'
# Images and fonts referenced from scripts and stylesheets. They reference nothing, so they are versioned first.
IMAGE_REF = re.compile(rb'(?<![\w./-])([\w-]+\.(?:webp|svg|png|jpg|jpeg|ico|woff2))' + STAMP + rb'(?![\w.-])')
# Everything index.html loads. index.html itself is never cached, so it is stamped last.
INDEX_REF = re.compile(rb'((?:src|href)=")([\w-]+\.(?:js|css|webp|svg|png|jpg|jpeg|ico))' + STAMP + rb'"')


def planned_files(web=WEB):
    """Return {path: bytes} for every file whose stamped content differs from disk."""
    def stamp_image(match):
        target = web / match.group(1).decode('ascii')
        if not target.is_file():
            return match.group(0)
        return match.group(1) + b'?v=' + content_version(target.read_bytes()).encode('ascii')

    current, changed = {}, {}
    for path in sorted([*web.glob('*.js'), *web.glob('*.css')]):
        raw = path.read_bytes()
        current[path.name] = IMAGE_REF.sub(stamp_image, raw)
        if current[path.name] != raw:
            changed[path] = current[path.name]

    def stamp_index(match):
        name = match.group(2).decode('ascii')
        target = web / name
        if not target.is_file():
            raise SystemExit('index.html references a missing file: ' + name)
        raw = current.get(name, target.read_bytes())
        return match.group(1) + match.group(2) + b'?v=' + content_version(raw).encode('ascii') + b'"'

    index = web / 'index.html'
    raw = index.read_bytes()
    stamped = INDEX_REF.sub(stamp_index, raw)
    if stamped != raw:
        changed[index] = stamped
    return changed


def stale_text_versions(web=WEB):
    """Chapter text files whose content version differs from the one curriculum-pack.js names.

    The browser asks for curriculum-text-<chapter>.js?v=<version> from the pack, so a stale version would
    leave learners with an uncached file. tools/import_curriculum_xlsx.py writes both together; this is
    the check that they still match."""
    pack = web / 'curriculum-pack.js'
    if not pack.is_file():
        return []
    text = pack.read_text(encoding='utf-8')
    if '/*PACK-JSON-START*/' not in text:
        return []
    data = json.loads(text.split('/*PACK-JSON-START*/', 1)[1].split('/*PACK-JSON-END*/', 1)[0])
    stale = []
    for meta in (data.get('texts') or {}).values():
        target = web / meta['file']
        if not target.is_file() or content_version(target.read_bytes()) != meta['version']:
            stale.append(meta['file'])
    return sorted(stale)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Fail if a stamp is out of date; change nothing')
    args = parser.parse_args()
    stale = stale_text_versions()
    if stale:
        print('curriculum-pack.js names other versions of: ' + ', '.join(stale))
        print('Run: python tools/import_curriculum_xlsx.py --write')
        return 1
    changed = planned_files()
    names = sorted(path.name for path in changed)
    if args.check:
        if changed:
            print('Static versions are out of date in: ' + ', '.join(names))
            print('Run: python tools/stamp_static_versions.py')
            return 1
        print('PASS: static file versions are current.')
        return 0
    for path, raw in changed.items():
        path.write_bytes(raw)
    print('Stamped: ' + ', '.join(names) if names else 'Already current.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
