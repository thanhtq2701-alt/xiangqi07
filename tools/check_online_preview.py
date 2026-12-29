"""Check exported public demo fixtures against the real local rules (no network)."""
import json
import re
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app.puzzles import PUZZLES, BASE, DEFINITIONS
from app.rules import Position
from export_preview_fixtures import make_fixtures, SKILL_NAMES


def main():
    source = (ROOT / 'web/fixtures.js').read_text(encoding='utf-8')
    fixtures = json.loads(source.removeprefix('const FIXTURES = ').strip().removesuffix(';'))
    assert len(fixtures) == len(PUZZLES) == 27
    assert len({f['id'] for f in fixtures}) == len(fixtures)
    assert fixtures == make_fixtures(), 'Export is stale; run tools/export_preview_fixtures.py'
    for i, fixture in enumerate(fixtures):
        original = PUZZLES[i]
        pos = Position.from_fen(original['fen'])
        assert fixture['id'] == original['id']
        assert fixture['fen'] == original['fen']
        assert fixture['turn'] == pos.turn
        if i < len(DEFINITIONS):
            assert fixture['pieces'] == BASE | DEFINITIONS[i][3]
        assert fixture['solution'] == original['solution']
        assert len(fixture['legal']) == len(set(fixture['legal']))
        assert set(fixture['legal']) == set(pos.legal_moves())
        after = pos.play(fixture['solution'])
        assert not after.in_check(pos.turn)
        assert fixture['skill'] == original['skill']
        assert fixture['skillName'] == SKILL_NAMES[original['skill']]
        assert fixture['source'] == original['source'] == ('synthetic-codex-v1' if i < len(DEFINITIONS) else 'synthetic-claude-v1')
        assert fixture['phase'] in ('opening', 'middle', 'end')
        # Every accepted move is legal, and an exercise that asks for mate accepts every mate there is.
        accepted = [fixture['solution'], *fixture.get('alternatives', [])]
        assert len(set(accepted)) == len(accepted) and set(accepted) <= set(fixture['legal'])
        mates = [move for move in fixture['legal'] if (after_move := pos.play(move)).in_check(after_move.turn) and not after_move.legal_moves()]
        assert ('chiếu hết' in fixture['what']) == bool(mates) and (not mates or sorted(mates) == sorted(accepted)), fixture['id']
        for field in ('title', 'description', 'goal', 'what', 'why', 'how', 'phaseNote', 'verification'):
            assert isinstance(fixture[field], str) and fixture[field].strip()
        for field in ('what', 'why'):
            assert not re.search(r'(?<![A-Za-z0-9])[a-i][0-9](?![0-9A-Za-z])', fixture[field]), f'Machine coordinate in {field}: {fixture["id"]}'
        assert fixture['solution'] not in fixture['title']
        # The goal is shown before reflection: no move, no notation, no square.
        notation = re.search(r'\(([^)]+)\)', fixture['what']).group(1)
        for text in (fixture['title'], fixture['goal']):
            assert fixture['solution'] not in text and notation not in text, f'Goal or title gives the move away: {fixture["id"]}'
            assert not re.search(r'(?<![A-Za-z0-9])[a-i][0-9](?![0-9A-Za-z])', text), f'Machine coordinate in goal/title: {fixture["id"]}'
    assert len({f['goal'] for f in fixtures}) == len(fixtures), 'Every basic exercise needs its own goal'
    assert {f['skill'] for f in fixtures} == set(SKILL_NAMES)
    print('PASS: all 27 synthetic fixtures, grounded text, provenance and complete legal-move sets match project rules.')


if __name__ == '__main__':
    main()
