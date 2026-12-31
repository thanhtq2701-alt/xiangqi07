"""A position that keeps coming back (app/repetition.py), with the examples of tools/test_preview_game_tools.cjs.
tools/check_browser_rules.py compares many more games between this version and the one of the pages."""
import unittest

from app.repetition import MOVE_COUNT, ruling
from app.rules import Position, START_FEN, index, square

CHECKS = '4k4/3R5/9/9/9/9/9/9/9/5K3 w', 'd8e8 e9d9 e8d8 d9e9'
DRAWS = [('5k3/9/9/9/9/9/9/9/9/3K5 w', 'd0d1 f9f8 d1d0 f8f9'),
         (START_FEN, 'b0a2 b9a7 a2b0 a7b9'),
         (START_FEN, 'h2g2 f9e8 g2h2 e8f9'),  # each threat of the Cannon is against another piece
         (CHECKS[0], CHECKS[1] + ' d8d7 e9e8 d7d8 e8e9'),  # one move without a check
         ('9/5k3/9/9/7h1/9/6R2/9/4K4/9 w', 'e1e2 h5f4 e2e1 f4h5'),  # check and threat in turn
         ('3k5/9/9/3c5/9/9/9/9/3K5/3H5 b', 'd6d5 d1d2 d5d6 d2d1')]  # the Cannon may not leave the file of the two Generals
BOTH_CHECK = '6H2/5P3/4kc3/9/9/4h4/6C2/4C4/5K3/4R1R2 b', 'e4f6 e2f2 f6e4 f2e2'
CHASE = '5k3/9/9/9/c8/9/9/9/R8/3K5 b', 'a5b5 a1b1 b5a5 b1a1'
CHASE_IN_TURN = '3k5/8c/9/9/8h/9/6R2/9/4K3C/9 w', 'g3b3 i5h3 b3g3 h3i5'  # the Horse threatens, then the Cannon behind it
BOTH_CHASE = '2ck5/9/9/9/3H3r1/9/9/7R1/9/4K4 w', 'h2h0 h5h3 h0h2 h3h5'


def played(fen, moves):
    fens = [Position.from_fen(fen).fen()]
    for move in moves:
        fens.append(Position.from_fen(fens[-1]).play(move).fen())
    return ruling(fens, moves)


def seen(times, example):
    return played(example[0], example[1].split() * (times - 1))


def turned(example):
    """The same game with the colors swapped."""
    pos, far = Position.from_fen(example[0]), lambda point: square(89 - index(point))
    board = tuple(piece.swapcase() for piece in reversed(pos.board))
    return Position(board, 'b' if pos.turn == 'w' else 'w').fen(), ' '.join(far(m[:2]) + far(m[2:]) for m in example[1].split())


class RepetitionTests(unittest.TestCase):
    def assert_ruling(self, got, over, winner, code, *words):
        self.assertEqual((got['over'], got['winner'], got['code']), (over, winner, code), got)
        for part in words:
            self.assertIn(part, got['reason'])

    def test_nothing_is_decided_before_the_fourth_time_and_the_third_is_announced(self):
        for example, words in ((CHECKS, 'Đỏ đang chiếu ở mọi nước'), (DRAWS[0], 'là hòa'), (DRAWS[1], 'là hòa'), (BOTH_CHECK, 'là hòa'), (CHASE, 'Cờ Chill không tự xử')):
            self.assert_ruling(seen(2, example), False, None, 'none')
            self.assertEqual(seen(2, example)['reason'], '')
            self.assert_ruling(seen(3, example), False, None, 'repetition-warning', words, 'đã xuất hiện 3 lần')
            self.assertFalse(seen(3, example)['needsVerification'])

    def test_the_side_that_gives_check_with_every_move_loses(self):
        second = '3k5/4P4/8C/9/3r5/1p7/3c5/C8/5p3/3K5 b', 'd3e3 a2d2 e3d3 d2a2'  # Red checks with every second move
        threat = '9/3k5/9/5CR1r/8r/4h4/9/9/5K3/9 b', 'e4d2 f1f2 d2e4 f2f1'  # Red threatens a piece
        for example, winner, loser in ((CHECKS, 'b', 'Đỏ'), (turned(CHECKS), 'w', 'Đen'), (second, 'w', 'Đen'), (threat, 'w', 'Đen'), (turned(threat), 'b', 'Đỏ')):
            for times in (4, 5):
                self.assert_ruling(seen(times, example), True, winner, 'perpetual-check', f'{loser} thua: chiếu ở mọi nước', f'{times} lần')

    def test_it_is_a_draw_when_both_sides_check_or_nobody_keeps_checking_or_chasing(self):
        for example in DRAWS:
            for one in (example, turned(example)):
                self.assert_ruling(seen(4, one), True, None, 'quiet-repetition', 'Hòa: ', 'không bên nào chiếu hay đuổi cùng một quân')
        self.assert_ruling(seen(4, BOTH_CHECK), True, None, 'quiet-repetition', 'Hòa: ', 'hai bên cùng chiếu')

    def test_a_perpetual_chase_is_only_suspected(self):
        for example, code, who in ((CHASE, 'perpetual-chase-review', 'Đỏ'), (turned(CHASE), 'perpetual-chase-review', 'Đen'),
                                   (CHASE_IN_TURN, 'perpetual-chase-review', 'Đen'), (BOTH_CHASE, 'mutual-chase-review', 'Cả hai bên')):
            got = seen(4, example)
            self.assert_ruling(got, False, None, code, f'{who} đe dọa bắt cùng một quân', 'có thể là đuổi dai', 'không tự xử')
            self.assertTrue(got['needsVerification'])

    def test_only_the_moves_between_the_same_positions_count(self):
        got = played('4k4/R8/9/9/8p/9/9/9/9/5K3 w', ['a8d8', 'i5i4'] + CHECKS[1].split() * 3)  # the first move gave no check
        self.assert_ruling(got, True, 'b', 'perpetual-check')
        # A game saved before this rule can go on after the fourth time: the last four times count.
        got = played(CHECKS[0], ('d8d7 e9e8 d7d8 e8e9 ' + ' '.join([CHECKS[1]] * 3)).split())
        self.assert_ruling(got, True, 'b', 'perpetual-check', '5 lần')

    def test_fifty_moves_without_a_capture_are_announced_and_not_decided(self):
        # Two Chariots walk up and down their files; their paths are 7 and 8 moves long, so no position comes back.
        red = [f'a{n}a{n + 1}' for n in range(6)] + ['a6a0']
        black = [f'i{n}i{n - 1}' for n in range(9, 2, -1)] + ['i2i9']
        walk = [side[i % len(side)] for i in range(51) for side in (red, black)]
        quiet, capture = '5k2r/9/9/9/9/9/9/9/9/R2K5 w', '5k2r/9/9/9/9/9/9/9/p8/R2K5 w'  # the first move takes the Soldier, or takes nothing
        for fen, plies in ((quiet, 100), (capture, 101)):
            self.assert_ruling(played(fen, walk[:plies - 1]), False, None, 'none')
            got = played(fen, walk[:plies])
            self.assert_ruling(got, False, None, 'natural-movecount-review')
            self.assertEqual((got['reason'], got['needsVerification']), (MOVE_COUNT, True))


if __name__ == '__main__':
    unittest.main()
