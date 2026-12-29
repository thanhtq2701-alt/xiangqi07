"""Original synthetic teaching fixtures, not human games or a gold dataset."""
from app.rules import Position, index


def position(pieces, turn='w'):
    board = ['.'] * 90
    for sq, piece in pieces.items():
        board[index(sq)] = piece
    return Position.from_fen(Position(tuple(board), turn).fen()).fen()


BASE = {'e0': 'K', 'e9': 'k', 'e4': 'P'}
DEFINITIONS = [
    ('loose-rook', 'material', 'Nhìn cả hai cánh', {'a2': 'R', 'a7': 'r', 'i6': 'p'}, 'a2a7', 'a2b2'),
    ('loose-cannon', 'material', 'Đếm quân trước khi đi', {'h2': 'R', 'h7': 'c', 'a6': 'p'}, 'h2h7', 'h2g2'),
    ('sideways-rook', 'material', 'Thay đổi hướng quan sát', {'b3': 'R', 'g3': 'r', 'a6': 'p'}, 'b3g3', 'b3b2'),
    ('cannon-file', 'cannon', 'Một quân ngòi', {'b2': 'C', 'b4': 'H', 'b7': 'r', 'i6': 'p'}, 'b2b7', 'b2a2'),
    ('cannon-rank', 'cannon', 'Ngòi trên hàng ngang', {'a3': 'C', 'c3': 'H', 'h3': 'r', 'a6': 'p'}, 'a3h3', 'a3a2'),
    ('cannon-enemy-screen', 'cannon', 'Quân đối thủ cũng là ngòi', {'g2': 'C', 'g4': 'p', 'g7': 'r', 'a6': 'p'}, 'g2g7', 'g2h2'),
    ('horse-fork', 'horse', 'Đường Mã thông thoáng', {'c3': 'H', 'd5': 'r', 'a6': 'p'}, 'c3d5', 'c3a2'),
    ('horse-side', 'horse', 'Mã hướng sang cánh', {'f3': 'H', 'h4': 'c', 'a6': 'p'}, 'f3h4', 'f3d2'),
    ('horse-back', 'horse', 'Không bỏ qua nước lùi', {'g5': 'H', 'e6': 'r', 'a6': 'p'}, 'g5e6', 'g5i4'),
    ('check-capture', 'safety', 'Thoát chiếu chủ động', {'a0': 'r', 'a2': 'R', 'i6': 'p'}, 'a2a0', 'e0e1'),
    ('check-cannon', 'safety', 'Gỡ chiếu ở hàng cuối', {'i0': 'r', 'i2': 'R', 'a6': 'p'}, 'i2i0', 'e0e1'),
    ('check-blocker', 'safety', 'Kiểm tra mọi cách thoát chiếu', {'e2': 'r', 'a2': 'R', 'i6': 'p'}, 'a2e2', 'e0d0'),
]

# Written by Claude, 2026-12-29. id, skill, phase, chapter (empty: the chapter of the skill), FEN, solution, other correct moves.
# Mates: the only mate by the rules. pawn-last-step: every one-Soldier position was solved. The rest: Pikafish 2026-09-06,
# 700,000 nodes, at least 250 points better than its second choice (open-guard: its first two choices).
MORE = [
    ('open-guard', 'material', 'opening', 'opening-foundation', 'rheakaehr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RHEAKAEHR b', 'h9g7', ['b9c7']),
    ('open-loose', 'cannon', 'opening', 'opening-foundation', 'rheakaehr/9/1c6c/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RHEAKAEHR w', 'e2e6', []),
    ('open-chariot-file', 'material', 'opening', 'opening-foundation', 'r1eakae1r/9/1ch4c1/p1p1p3p/6ph1/2P6/P3P1P1P/1C2C1H2/9/RHEAKAER1 w', 'h0h5', []),
    ('open-deep-cannon', 'cannon', 'opening', 'opening-foundation', 'rheakaehr/9/9/p1p1p1p1p/9/9/P1P1c1P1P/HC2C2c1/4A4/R1EAK1EHR w', 'b2h2', []),
    ('open-empty-centre', 'cannon', 'opening', 'opening-foundation', 'rheakaehr/9/4c2c1/p1p1p1p1p/9/9/P1P1P1P1P/1C4C2/9/RHEAKAEHR b', 'e7e3', []),
    ('pawn-choose', 'material', 'end', 'pawn', '3ak4/4a4/9/2rPh4/9/9/9/2H6/4A4/3AK4 w', 'd6c6', []),
    ('pawn-last-step', 'material', 'end', 'pawn', '9/4P4/4k4/9/9/9/9/9/9/3K5 w', 'e8d8', ['e8f8']),
    ('pawn-screen', 'cannon', 'end', 'pawn', '3k5/9/2P6/8p/9/9/9/9/3CK4/9 w', 'c7d7', []),
    ('pawn-palace', 'safety', 'end', 'pawn', '4ka3/3Pa4/2H6/8p/9/9/9/9/4K4/9 w', 'd8d9', []),
    ('pawn-chariot', 'safety', 'end', 'pawn', '2R6/1P1ka4/3a5/8p/9/9/9/9/9/3K5 w', 'b8c8', []),
    ('mate-horse', 'horse', 'end', '', '4k4/4a4/3aH4/p8/9/9/9/3C5/9/5K3 w', 'e7g8', []),
    ('mate-cannon', 'cannon', 'end', '', '4ka3/4a4/7C1/3R5/9/1c7/9/9/9/4K4 w', 'h7h9', []),
    ('mate-chariots', 'safety', 'end', 'end-basic', '4k4/4a4/9/9/1R1R5/9/6r2/9/9/4K4 w', 'b5b9', []),
    ('mate-chariot-horse', 'safety', 'end', 'end-basic', '3a1a3/2H1k4/9/p8/9/9/9/7R1/9/3K5 w', 'h2h8', []),
    ('mate-as-black', 'cannon', 'end', '', '5k3/9/9/9/2C6/1c7/9/3A5/2h1A4/3K5 b', 'b4d4', []),
]


def bank():
    return [dict(id=pid, family=pid, skill=skill, title=title,
                 fen=position(BASE | pieces), solution=solution, demo_mistake=mistake,
                 source='synthetic-codex-v1', verification='legal rules + local depth-2 search; owner review pending', level='Cơ bản')
            for pid, skill, title, pieces, solution, mistake in DEFINITIONS] + [
            dict(id=pid, family=pid, skill=skill, phase=phase, chapter=chapter, fen=Position.from_fen(fen).fen(), solution=solution,
                 alternatives=alternatives, source='synthetic-claude-v1', level='Cơ bản')
            for pid, skill, phase, chapter, fen, solution, alternatives in MORE]


PUZZLES = bank()

