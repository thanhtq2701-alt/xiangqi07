"""tools/mine_exercises.py with scripted searches and small rules-checked positions (not Pikafish)."""
from pathlib import Path
import contextlib
import io
import random
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
import mine_exercises as mine  # noqa: E402
from app.rules import Position, START_FEN  # noqa: E402

# Red mates in exactly 2 with checks only: R i7-i8+, K f8-f9 (the only reply), R d5-d9#.
CHECKS_MATE = '2e6/5k3/5a2R/9/3R5/9/9/3K5/9/9 w'
# Red mates in 2 only with the quiet H e1-d3 first; no checking first move works.
QUIET_MATE = 'R8/9/3k1a3/9/9/9/9/9/4H3C/4K4 w'
# Red wins Black's Rook on its third move: H h0-g2, H g2-f4, then R a0xa9.
ROOK_WIN = 'r3k4/9/9/2p6/9/9/4P4/9/9/R3K2H1 w'


def line(move, score, kind='cp', bound='exact'):
    return {'move': move, 'score': score, 'score_type': kind, 'bound': bound, 'depth': 20}


class Scripted:
    """Answers searches from a table keyed by position; anything else gets a level score."""

    def __init__(self, table=None):
        self.table, self.calls = dict(table or {}), []

    def search(self, pos, nodes, multipv=1):
        self.calls.append((pos.fen(), nodes, multipv))
        lines = self.table.get(pos.fen())
        if lines is None:
            lines = [line(sorted(pos.legal_moves())[0], 0)]
        return lines[:multipv]


def play(fen, *moves):
    pos = Position.from_fen(fen)
    for move in moves:
        pos = pos.play(move)
    return pos


class MineExercisesTests(unittest.TestCase):
    def test_the_rules_prove_a_consecutive_checks_mate_and_nothing_else(self):
        pos = Position.from_fen(CHECKS_MATE)
        self.assertEqual(pos.play('i7i8').legal_moves(), ['f8f9'])
        self.assertIs(mine.prove_checking_mate(pos, 2)[0], True)
        self.assertIs(mine.prove_checking_mate(pos, 1)[0], False, 'no mate in one')
        self.assertIs(mine.prove_checking_mate(Position.from_fen(QUIET_MATE), 2)[0], False, 'the only mate needs a quiet move')
        self.assertIsNone(mine.prove_checking_mate(pos, 2, budget=5)[0], 'out of budget is not a proof')

    def test_a_mate_line_is_rebuilt_move_by_move_with_the_longest_defence(self):
        root, after = Position.from_fen(CHECKS_MATE), play(CHECKS_MATE, 'i7i8', 'f8f9')
        searcher = Scripted({root.fen(): [line('i7i8', 2, 'mate'), line('d5d8', 300), line('i7f7', 250)],
                             play(CHECKS_MATE, 'i7i8').fen(): [line('f8f9', -1, 'mate')],
                             after.fen(): [line('d5d9', 1, 'mate')]})
        found = mine.verify_mate(searcher, root, 2)
        self.assertEqual(found['line'], ['i7i8', 'f8f9', 'd5d9'])
        self.assertEqual(found['decisions'], 2)
        first = found['nodes'][0]
        self.assertEqual((first['piece'], first['check'], first['repliesLeft'], first['reply'], first['mateIn']), ('r', True, 1, 'f8f9', 2))
        self.assertTrue(all(nodes == mine.VERIFY_NODES for _, nodes, _ in searcher.calls), 'every move checked at 800k nodes')

    def test_a_mate_with_two_key_moves_a_quiet_move_or_a_bound_is_refused(self):
        root = Position.from_fen(CHECKS_MATE)
        two = Scripted({root.fen(): [line('i7i8', 2, 'mate'), line('d5d8', 2, 'mate')]})
        self.assertIsNone(mine.verify_mate(two, root, 2), 'the key move must be the only one')
        bound = Scripted({root.fen(): [line('i7i8', 2, 'mate', 'lowerbound')]})
        self.assertIsNone(mine.verify_mate(bound, root, 2))
        quiet = Position.from_fen(QUIET_MATE)
        self.assertIsNone(mine.verify_mate(Scripted({quiet.fen(): [line('e1d3', 2, 'mate')]}), quiet, 2), 'checks only')

    def test_a_material_line_must_win_on_its_third_decision_or_later_and_stay_ahead(self):
        root = Position.from_fen(ROOK_WIN)
        moves = ['h0g2', 'c6c5', 'g2f4', 'c5c4', 'a0a9']
        table = {root.fen(): [line('h0g2', 450), line('e3e4', 100)]}
        pos = root
        for i, move in enumerate(moves):
            if i:
                table.setdefault(pos.fen(), [line(move, 400 if i % 2 == 0 else -400)])
            pos = pos.play(move)
        table[pos.fen()] = [line('e9e8', -800)]
        found = mine.verify_material(Scripted(table), root)
        self.assertEqual((found['line'], found['decisions'], found['gain'], found['finalScore']), (moves, 3, 9, 800))
        self.assertEqual([n['captured'] for n in found['nodes']], [None, None, 'r'])
        self.assertEqual(found['nodes'][2]['gain'], 9)

        close = dict(table, **{root.fen(): [line('h0g2', 450), line('e3e4', 400)]})
        self.assertIsNone(mine.verify_material(Scripted(close), root), 'the first move must stand out')
        early = dict(table, **{root.fen(): [line('a0a9', 900), line('h0g2', 100)]})
        self.assertIsNone(mine.verify_material(Scripted(early), root), 'winning on the first move is no 3-decision exercise')
        level = dict(table, **{pos.fen(): [line('e9e8', -100)]})
        self.assertIsNone(mine.verify_material(Scripted(level), root), 'the opponent must stay clearly behind')

    def test_topics_follow_the_pieces_that_move(self):
        self.assertEqual(mine.suggest_topic('mate', Position.from_fen(CHECKS_MATE), ['i7i8', 'f8f9', 'd5d9'], 40), 'Tàn cuộc')
        start = Position.from_fen(START_FEN)
        self.assertEqual(mine.suggest_topic('material', start, ['h2e2', 'h9g7', 'b0c2'], 10), 'Khai cuộc')
        self.assertEqual(mine.suggest_topic('material', start, ['h2e2', 'h9g7', 'e2e6', 'b9c7', 'b0c2'], 30), 'Pháo')
        self.assertEqual(mine.suggest_topic('material', start, ['h2e2', 'h9g7', 'b0c2', 'b9c7', 'a0a1'], 30), 'Phối hợp quân')

    def test_the_threat_is_what_the_opponent_would_play_now(self):
        black_to_move = Position.from_fen(ROOK_WIN.replace(' w', ' b'))
        searcher = Scripted({black_to_move.fen(): [line('a9a0', 900)]})
        threat = mine.opponent_threat(searcher, Position.from_fen(ROOK_WIN))
        self.assertEqual(searcher.calls, [(black_to_move.fen(), mine.THREAT_NODES, 1)], 'searched with Black to move')
        self.assertEqual(threat, {'move': 'a9a0', 'scoreType': 'cp', 'score': 900, 'captures': 'r'})
        self.assertEqual(mine.opponent_threat(searcher, play(CHECKS_MATE, 'i7i8')), {'inCheck': True}, 'no threat search while in check')

    def test_a_game_with_level_scores_yields_nothing_and_counts_its_positions(self):
        class Bot:
            def analyze(self, fen, purpose, level):
                return {'fallback': False, 'best_move': sorted(Position.from_fen(fen).legal_moves())[0]}
        stats = dict(games=0, positions=0, mateHits=0, materialHits=0, unproved=0, mate=0, material=0)
        found = mine.mine_game(Bot(), Scripted(), random.Random(1), set(), stats, float('inf'), max_plies=30)
        self.assertEqual(found, [])
        self.assertEqual(stats['games'], 1)
        self.assertGreater(stats['positions'], 10)

    def test_a_fewer_pieces_start_drops_the_same_major_pieces_on_both_sides(self):
        full = Position.from_fen(START_FEN)
        for seed in range(30):
            start = mine.fewer_pieces_start(random.Random(seed))
            pos = Position.from_fen(start)
            self.assertEqual(pos.fen(), start, 'a valid FEN')
            self.assertEqual(pos.turn, 'w')
            removed = [i for i, piece in enumerate(full.board) if piece != pos.board[i]]
            self.assertTrue(all(pos.board[i] == '.' and full.board[i].upper() in mine.REMOVABLE for i in removed))
            self.assertIn(len(removed), (4, 6, 8), '2-4 pieces on each side')
            self.assertEqual(sorted(full.board[i] for i in removed if full.board[i].isupper()),
                             sorted(full.board[i].upper() for i in removed if full.board[i].islower()), 'the same pieces')
            self.assertEqual(sum(1 for piece in pos.board if piece.lower() == 'p'), 10, 'every Soldier stays')
            self.assertTrue(pos.legal_moves())

    def test_a_fewer_pieces_game_starts_there_and_labels_its_source(self):
        class Bot:
            def analyze(self, fen, purpose, level):
                return {'fallback': False, 'best_move': sorted(Position.from_fen(fen).legal_moves())[0]}
        stats = dict(games=0, positions=0, mateHits=0, materialHits=0, unproved=0, mate=0, material=0)
        calls = []

        def examine(searcher, pos, best, previous, ply, stats):
            calls.append(pos.fen())
            return None if len(calls) > 1 else {'kind': 'mate', 'decisions': 3, 'source': mine.SOURCES['mate']}
        original, mine.examine = mine.examine, examine
        try:
            found = mine.mine_game(Bot(), Scripted(), random.Random(7), set(), stats, float('inf'), max_plies=30, fewer_pieces=True)
        finally:
            mine.examine = original
        start = Position.from_fen(found[0]['start'])
        self.assertNotEqual(start.fen(), Position.from_fen(START_FEN).fen())
        self.assertEqual(sum(1 for piece in start.board if piece.lower() == 'p'), 10)
        self.assertTrue(found[0]['source'].startswith('Ván tự đấu Pikafish từ thế đầu đã bớt quân (kiểm chứng 800k'))
        replay = Position.from_fen(found[0]['start'])
        for move in found[0]['history']:
            replay = replay.play(move)
        self.assertEqual(replay.fen(), calls[0], 'start + history rebuild the position')

    def test_the_tool_refuses_to_run_without_confirmation_or_an_engine(self):
        with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            mine.main(['--minutes', '1'])
        error = io.StringIO()
        with contextlib.redirect_stderr(error):
            self.assertEqual(mine.main(['--confirm-test-machine', '--engine', str(ROOT / 'var' / 'no-such-engine')]), 2)
        self.assertIn('not usable', error.getvalue())


if __name__ == '__main__':
    unittest.main()
