"""A position that keeps coming back: what the rules decide, and what is left to the players.

The same answers, word for word, as repetitionStatus in web/game-tools.js, which the pages use for games on one device;
tools/check_browser_rules.py compares the two. A position comes back when the board and the side to move are the same.
The sources, and why a perpetual chase is only ever suspected, are in docs/PROJECT.md, section 3.
"""
from functools import lru_cache

from app.rules import Position, other, parse_move, side, square

NAMES = {'w': 'Đỏ', 'b': 'Đen'}
CHASE = 'có thể là đuổi dai. Theo luật, bên đuổi dai phải đổi nước. Luật này có nhiều ngoại lệ nên Cờ Chill không tự xử.'
MOVE_COUNT = 'Mỗi bên đã đi ít nhất 50 nước mà không bên nào bắt quân. Theo luật, một bên có thể xin hòa, nhưng nước chiếu được đếm riêng nên Cờ Chill không tự xử.'


def _captures(pos, turn):
    """Every capture this side could make if it had the move."""
    mine, found = Position(pos.board, turn), set()
    for src, piece in enumerate(pos.board):
        if piece == '.' or side(piece) != turn:
            continue
        for dst in mine.targets(src):
            if pos.board[dst] not in '.kK' and not mine.after_unchecked(square(src) + square(dst)).in_check(turn):
                found.add((src, dst))
    return found


@lru_cache(maxsize=32)  # a page asks again every two seconds
def _cycle(fens, moves):
    """The sides that give check with every move of a cycle, and the sides that threaten one and the same piece with every move.

    A move threatens a piece when the moved piece can capture it now, or when another piece gains that capture. Broad on
    purpose: whether the piece is protected, and the exceptions for Generals and Soldiers, are not looked at."""
    positions, piece = [Position.from_fen(fen) for fen in fens], list(range(90))  # nothing is captured in a cycle
    checks, victims = {'w': True, 'b': True}, {'w': None, 'b': None}
    for before, move, after in zip(positions, moves, positions[1:]):
        (src, dst), turn = parse_move(move), before.turn
        piece[dst] = piece[src]
        if after.in_check():
            victims[turn] = set()
            continue
        checks[turn] = False
        if victims[turn] is None or victims[turn]:
            old = _captures(before, turn)
            new = {piece[b] for a, b in _captures(after, turn) if a == dst or (a, b) not in old}
            victims[turn] = new if victims[turn] is None else victims[turn] & new
    return [turn for turn in NAMES if checks[turn]], [turn for turn in NAMES if victims[turn]]


def _pieces(fen):
    return sum(letter.isalpha() for letter in fen.split()[0])


def ruling(fens, moves):
    """What is said after the last move of a game that is not over by the board. fens: every position, the first and the
    current one included; moves: what was played between them."""
    times, answer = fens.count(fens[-1]), {'over': False, 'winner': None, 'reason': '', 'code': 'none', 'needsVerification': False}
    if times < 3:
        if len(moves) >= 100 and _pieces(fens[-101]) == _pieces(fens[-1]):
            answer.update(code='natural-movecount-review', needsVerification=True, reason=MOVE_COUNT)
        return answer
    last, start = times > 3, [i for i, fen in enumerate(fens) if fen == fens[-1]][-min(times, 4)]
    checking, chasing = _cycle(tuple(fens[start:]), tuple(moves[start:]))
    seen = f'thế cờ này đã xuất hiện {times} lần'
    if len(checking) == 1:
        who, code = NAMES[checking[0]], 'perpetual-check'
        reason = f'{who} thua: chiếu ở mọi nước và {seen}.' if last else f'{who} đang chiếu ở mọi nước và {seen}. Thêm một lần như vậy nữa là thua.'
        answer.update(over=last, winner=other(checking[0]) if last else None)
    elif checking or not chasing:
        how, code = 'hai bên cùng chiếu' if checking else 'không bên nào chiếu hay đuổi cùng một quân', 'quiet-repetition'
        reason = f'Hòa: {seen}, {how} ở mọi nước.' if last else f'Thế cờ này đã xuất hiện {times} lần. Thêm một lần như vậy nữa là hòa.'
        answer.update(over=last)
    else:
        who, code = (NAMES[chasing[0]], 'perpetual-chase-review') if len(chasing) == 1 else ('Cả hai bên', 'mutual-chase-review')
        reason = f'{who} đe dọa bắt cùng một quân ở mọi nước và {seen}: {CHASE}'
        answer.update(needsVerification=last)
    return {**answer, 'code': code if last else 'repetition-warning', 'reason': reason}
