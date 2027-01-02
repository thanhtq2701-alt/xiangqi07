"""Run the checks shipped in the V6 source pack. No downloaded dependencies."""
from pathlib import Path
import argparse
import json
import re
import shutil
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
PYTHON_TESTS = ['test_rules', 'test_repetition', 'test_cloud', 'test_pikafish', 'test_online_rooms', 'test_online_http',
                'test_import_positions', 'test_import_curriculum_xlsx', 'test_public_profile', 'test_load_rooms',
                'test_calibrate_bot_levels', 'test_mine_exercises', 'test_check_secrets', 'test_player_safety', 'test_recovery', 'test_shared_games', 'test_daily_usage']
JS_TESTS = ['test_preview_learning', 'test_preview_experience', 'test_preview_game_tools',
            'test_cloud_client', 'test_engine_client', 'test_v5_ui', 'test_v6_ui',
            'test_v6_learning', 'test_v6_online_ui', 'test_v6_learning_ui', 'test_i18n_en',
            'test_progress_import', 'test_public_profile_ui', 'test_curriculum_pack',
            'test_local_review', 'test_guest_bot', 'test_beginner', 'test_board_steps', 'test_next_practice', 'test_public_pages', 'test_keyboard', 'test_arrows_lines', 'test_model_games', 'test_opening_tree', 'test_reminders', 'test_content_status', 'test_hints', 'test_player_safety', 'test_share_game', 'test_usage', 'test_startup']


def stopped_early(command, printed):
    """Node ends without an error when a test waits for something that never comes, so a test file has to reach its last line."""
    return command[1].startswith('tools/test_') and not re.search(r'^(\d+(/\d+)? .*passed\.?|SKIPPED.*)\s*\Z', printed, re.M)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--node', default=shutil.which('node'), help='Node executable (only needed for tests)')
    parser.add_argument('--report', help='Optional JSON result path, outside source recommended')
    args = parser.parse_args()
    if not args.node:
        parser.error('Install Node.js for checks or supply --node PATH. The app itself does not need Node.')
    # Compile without creating .pyc artifacts in the delivered source.
    sources = [ROOT / 'co_chill_server.py', *(ROOT / 'app').glob('*.py'),
               *(ROOT / 'tests').glob('*.py'), *(ROOT / 'tools').glob('*.py')]
    for source in sources:
        compile(source.read_bytes(), str(source), 'exec')
    commands = [[sys.executable, 'tools/stamp_static_versions.py', '--check'],
                [sys.executable, 'tools/check_secrets.py'],
                [sys.executable, '-m', 'unittest', '-v', *('tests.' + x for x in PYTHON_TESTS)],
                [sys.executable, 'tools/check_online_preview.py'],
                [sys.executable, 'tools/check_browser_rules.py', '--node', args.node]]
    commands += [[args.node, '--check', str(p.relative_to(ROOT))] for p in sorted((ROOT / 'web').glob('*.js'))]
    commands += [[args.node, 'tools/' + name + '.cjs'] for name in JS_TESTS]
    # One account on several machines: the real server on this computer, with a temporary database.
    commands += [[args.node, 'tools/test_two_devices.cjs', '--python', sys.executable]]
    # Whole journeys in an installed Chrome, Chromium or Edge; says SKIPPED when there is none.
    commands += [[args.node, 'tools/test_browser.cjs', '--python', sys.executable]]
    results = []
    for command in commands:
        started = time.monotonic()
        print('CHECK ' + ' '.join(command[1:]), flush=True)
        try:
            result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=600)
            output = result.stdout + result.stderr
            code = result.returncode
            if code == 0 and stopped_early(command, result.stdout):
                output, code = output + 'STOPPED before its last test\n', 1
        except subprocess.TimeoutExpired:
            output, code = 'Timed out after 600 seconds', 124
        print(output, end='' if output.endswith('\n') else '\n', flush=True)
        results.append({'command': command, 'exitCode': code, 'seconds': round(time.monotonic()-started, 2), 'output': output})
    report = {'passed': all(r['exitCode'] == 0 for r in results), 'pythonSourcesCompiled': len(sources), 'checks': results}
    if args.report:
        target = Path(args.report)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print('ALL CHECKS PASSED' if report['passed'] else 'FAILED: inspect output above')
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    sys.exit(main())
