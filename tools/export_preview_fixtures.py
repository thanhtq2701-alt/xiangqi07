"""Export original synthetic exercises with legal moves from the Python rules.

Run from any directory. This script does not download games or generate engine
claims: solutions are teaching examples, not asserted unique best moves.
"""
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.puzzles import PUZZLES
from app.rules import NAMES, Position, parse_move, square

SKILL_NAMES = {
    'material': 'Quan sát quân và đường đi',
    'cannon': 'Đường đi của Pháo',
    'horse': 'Đường đi của Mã',
    'safety': 'An toàn của Tướng',
}

# Neutral titles do not reveal the intended move before reflection.
TITLES = {
    'loose-rook': 'Quan sát toàn bàn',
    'loose-cannon': 'Dừng lại trước khi chọn',
    'sideways-rook': 'Nhìn từ một góc khác',
    'cannon-file': 'Một vị trí cần quan sát',
    'cannon-rank': 'Thêm một góc nhìn',
    'cannon-enemy-screen': 'Đọc kỹ cấu trúc bàn cờ',
    'horse-fork': 'Chọn một phương án',
    'horse-side': 'Đổi vị trí, giữ cách nghĩ',
    'horse-back': 'Quan sát đủ các hướng',
    'check-capture': 'Ưu tiên điều quan trọng',
    'check-cannon': 'Một quyết định cần kiểm tra',
    'check-blocker': 'Cân nhắc trước khi đi',
}

# Each exercise has its own goal: it names what to look at, never the piece, target or move.
GOALS = {
    'loose-rook': 'Quét hết cả hàng ngang và cột dọc của Xe trước khi chọn. Tìm nước có lợi về quân mà vẫn giữ an toàn cho Tướng.',
    'loose-cannon': 'Trước khi đi, xem quân Đen nào không có quân bảo vệ. Chọn nước có lợi về quân, giữ an toàn cho Tướng và nói rõ lý do.',
    'sideways-rook': 'Xét mọi hướng Xe có thể đi, không chỉ hướng tiến. Tìm nước có lợi về quân và giải thích vì sao đường đi trống.',
    'cannon-file': 'Pháo ăn quân cần đúng một ngòi. Với từng quân Đen, đếm số quân nằm giữa nó và Pháo rồi chọn nước có lợi về quân.',
    'cannon-rank': 'Kiểm tra cả đường dọc lẫn đường ngang của Pháo. Tìm nước ăn quân hợp lệ và nói rõ quân nào làm ngòi.',
    'cannon-enemy-screen': 'Nhìn mọi quân nằm trên đường Pháo, của bên nào cũng vậy. Tìm nước có lợi về quân và giải thích vì sao nước đó hợp lệ.',
    'horse-fork': 'Liệt kê các ô Mã có thể tới và kiểm tra chân Mã của từng ô. Chọn nước có lợi về quân, giữ an toàn cho Tướng.',
    'horse-side': 'Giữ cách nghĩ với Mã ở vị trí mới: kiểm tra chân Mã trước, rồi xem ô đến có quân Đen nào. Tìm nước có lợi về quân.',
    'horse-back': 'Mã có tới tám hướng đi; xét đủ cả những hướng dễ bỏ sót. Chọn nước có lợi về quân và giải thích lý do.',
    'check-capture': 'Tướng Đỏ đang bị chiếu. Liệt kê mọi cách thoát chiếu, rồi chọn cách có lợi nhất và giải thích.',
    'check-cannon': 'Tướng Đỏ đang bị chiếu. So sánh các nước thoát chiếu hợp lệ; chọn nước vừa an toàn vừa có lợi về quân.',
    'check-blocker': 'Tướng Đỏ đang bị chiếu. Đừng dừng ở cách thoát đầu tiên: xét cả bắt quân chiếu, che chiếu và đi Tướng.',
}

# The exercises written by Claude have their own texts: title, goal, move, reason, what to check next time, how it was checked.
MATE_HOW = 'Kiểm tra ba điều: Tướng còn chạy được đâu, có quân nào ra che được, có ai ăn được quân đang chiếu không.'
OPEN_HOW = 'Mỗi khi đối thủ vừa đi, xem nước đó để lại quân nào không ai giữ, rồi kiểm tra ăn xong có bị ăn lại không.'
CHECKED = {
    'mate': 'Bộ luật xác nhận đây là nước chiếu hết duy nhất; bài chưa được chuyên gia thẩm định.',
    'engine': 'Pikafish 2026-09-06 (700 nghìn nút) thấy nước này hơn hẳn nước đứng thứ hai; bài chưa được chuyên gia thẩm định.',
    # Checked on 30/12/2026, MultiPV 4: the solution comes first in all twelve.
    'first': 'Pikafish 2026-09-06 (700 nghìn nút) xếp nước này ở đầu; bài chưa được chuyên gia thẩm định.',
    'guard': 'Pikafish 2026-09-06 (700 nghìn nút) xếp hai nước này ở đầu; bài chưa được chuyên gia thẩm định.',
    'ending': 'Đã xét hết mọi thế một Tốt bằng bộ luật: chỉ hai nước này còn thắng; bài chưa được chuyên gia thẩm định.',
}
# The goal may say what to look at, never which piece to move, and never what it does (tools/test_v6_learning.cjs).
TEXTS = {
    'open-guard': ('Đỏ vừa vào Pháo đầu',
        'Bạn cầm Đen. Xem Đỏ vừa dọa ăn quân nào, rồi đưa một quân ở hàng cuối ra giữ quân đó.',
        'Mã 8 tiến 7 (M8.7), giữ Tốt giữa. Đưa Mã kia ra phía giữa (M2.3) cũng đúng.',
        'Từ chỗ mới, Mã ăn lại được quân nào ăn Tốt giữa. Nếu Pháo Đỏ vẫn ăn Tốt thì Đỏ mất Pháo.',
        'Khi đối thủ vừa đi, hỏi ngay: quân nào của mình đang bị dọa, và quân nào giữ được nó?', 'guard'),
    'open-loose': ('Đen vừa đưa Pháo ra biên',
        'Xem Đen có để quân nào không ai giữ. Chọn nước có lợi nhất cho Đỏ.',
        'Pháo 5 tiến 4 (P5.4), ăn Tốt giữa của Đen.',
        'Tốt giữa của Đỏ làm ngòi. Hai Mã Đen chưa ra nên không quân nào ăn lại được Pháo.',
        OPEN_HOW, 'engine'),
    'open-chariot-file': ('Sau bốn nước của mỗi bên',
        'Quân Đen vừa đi có đứng đúng chỗ không? Tìm nước có lợi về quân cho Đỏ.',
        'Xe 2 tiến 5 (X2.5), ăn Mã Đen.',
        'Cột 2 trống từ Xe tới Mã. Không quân Đen nào giữ con Mã này.',
        OPEN_HOW, 'engine'),
    'open-deep-cannon': ('Quân Đen đã vào sâu',
        'Hai quân Đen đã sang bên Đỏ. Tìm cách ăn một quân mà không bị ăn lại.',
        'Pháo 8 đi ngang sang lộ 2 (P8-2), ăn Pháo Đen.',
        'Giữa hai Pháo có đúng một quân là Pháo còn lại của Đỏ, nên nó làm ngòi. Không quân Đen nào ăn lại được.',
        OPEN_HOW, 'engine'),
    'open-empty-centre': ('Pháo Đỏ vừa rời cột giữa',
        'Bạn cầm Đen. Xem nước vừa rồi của Đỏ làm thay đổi điều gì, rồi chọn nước có lợi về quân.',
        'Pháo 5 tiến 4 (P5.4), ăn Tốt giữa của Đỏ.',
        'Tốt giữa của Đen làm ngòi. Pháo Đỏ đã đi khỏi và hai Mã Đỏ chưa ra, nên không quân nào ăn lại được.',
        OPEN_HOW, 'engine'),
    'pawn-choose': ('Tốt đứng giữa hai quân Đen',
        'Tìm nước có lợi nhất về quân cho Đỏ và nói rõ vì sao.',
        'Tốt 6 đi ngang sang lộ 7 (B6-7), ăn Xe Đen.',
        'Tốt qua sông ăn được cả phía trước lẫn hai bên. Xe đáng giá hơn Mã; còn nếu ăn Mã thì Xe Đen ăn lại Tốt.',
        'Khi ăn được nhiều quân, so sánh giá trị từng quân và xem ăn xong có bị ăn lại không.', 'engine'),
    'pawn-last-step': ('Một Tốt trước Tướng',
        'Tướng Đen đang dọa ăn Tốt. Tìm nước giữ được thế thắng.',
        'Tốt 5 đi ngang sang lộ 6 (B5-6). Đi sang lộ 4 (B5-4) cũng thắng.',
        'Xuống hàng cuối thì Tốt chỉ còn đi ngang và không thắng được nữa. Đi ngang ở hàng này thì Tốt vẫn còn một nước tiến.',
        'Trước khi đẩy Tốt xuống hàng cuối, hỏi: sau đó nó còn làm được gì?', 'ending'),
    'pawn-screen': ('Ba quân Đỏ cùng phối hợp',
        'Đỏ chiếu hết trong một nước. Xem mỗi quân Đỏ đang giữ những ô nào.',
        'Tốt 7 đi ngang sang lộ 6 (B7-6), chiếu hết.',
        'Tốt vào cột của Tướng Đen thì thành ngòi cho Pháo. Tốt giữ ô trước Tướng, còn Tướng Đỏ giữ cột giữa.',
        MATE_HOW, 'mate'),
    'pawn-palace': ('Sĩ Đen đứng kín cung',
        'Đỏ chiếu hết trong một nước. Xem Tướng Đen còn đi được ô nào.',
        'Tốt 6 tiến 1 (B6.1), chiếu hết.',
        'Tốt chiếu theo hàng cuối và có Mã giữ. Hai ô còn lại quanh Tướng đã có Sĩ Đen đứng. Xuống hàng cuối thường là dở, nhưng chiếu hết thì khác.',
        MATE_HOW, 'mate'),
    'pawn-chariot': ('Tốt và Xe cùng một phía',
        'Đỏ chiếu hết trong một nước. Quân nào chiếu, quân nào giữ?',
        'Tốt 8 đi ngang sang lộ 7 (B8-7), chiếu hết.',
        'Tốt chiếu theo hàng ngang và có Xe giữ. Xe cũng giữ hàng cuối, còn hai ô kia đã có Sĩ Đen đứng.',
        MATE_HOW, 'mate'),
    'mate-horse': ('Tướng Đen bị nhìn từ hai phía',
        'Đỏ chiếu hết trong một nước. Xem Tướng Đen có chạy sang bên được không.',
        'Mã 5 tiến 3 (M5.3), chiếu hết.',
        'Pháo lấy Sĩ Đen làm ngòi để giữ một bên, Tướng Đỏ giữ bên kia. Ô trước Tướng đã có Sĩ Đen đứng.',
        MATE_HOW, 'mate'),
    'mate-cannon': ('Tướng Đen còn đủ hai Sĩ',
        'Đỏ chiếu hết trong một nước. Xem Tướng Đen còn chạy sang đâu được.',
        'Pháo 2 tiến 2 (P2.2), chiếu hết.',
        'Sĩ Đen ở hàng cuối làm ngòi cho Pháo. Xe giữ cột bên cạnh, nên Tướng không chạy sang đó được.',
        MATE_HOW, 'mate'),
    'mate-chariots': ('Hai Xe trên một hàng',
        'Đỏ chiếu hết trong một nước. Nếu Sĩ Đen muốn ra che thì sao?',
        'Xe 8 tiến 4 (X8.4), chiếu hết.',
        'Xe chiếu theo hàng cuối. Sĩ Đen không ra che được: nó rời cột giữa thì hai Tướng nhìn thẳng nhau.',
        MATE_HOW, 'mate'),
    'mate-chariot-horse': ('Tướng Đen đã rời hàng cuối',
        'Đỏ chiếu hết trong một nước. Xem những ô quanh Tướng Đen đã có ai giữ.',
        'Xe 2 tiến 6 (X2.6), chiếu hết.',
        'Xe chiếu theo hàng ngang. Mã giữ cả ô phía trên và ô phía dưới Tướng Đen.',
        MATE_HOW, 'mate'),
    'mate-as-black': ('Đến lượt Đen',
        'Bạn cầm Đen. Chiếu hết Tướng Đỏ trong một nước.',
        'Pháo 2 đi ngang sang lộ 4 (P2-4), chiếu hết.',
        'Sĩ Đỏ đứng trước Tướng làm ngòi cho Pháo. Mã Đen giữ ô bên cạnh, nên Tướng Đỏ không chạy được.',
        MATE_HOW, 'mate'),
}

PIECE_CODES ={'k': 'Tg', 'a': 'S', 'e': 'T', 'r': 'X', 'h': 'M', 'c': 'P', 'p': 'B'}


def intervening_squares(src, dst):
    """Straight-line interior squares; callers only use this for Rook/Cannon."""
    sx, sy, dx, dy = src % 9, src // 9, dst % 9, dst // 9
    assert sx == dx or sy == dy
    step = (1 if dx > sx else -1) if sy == dy else (9 if dy > sy else -9)
    return list(range(src + step, dst, step))


def file_number(index, piece):
    column = index % 9
    return 9 - column if piece.isupper() else column + 1


def notation(pos, src, dst, piece):
    rank_from, rank_to = 9 - src // 9, 9 - dst // 9
    from_file, to_file = file_number(src, piece), file_number(dst, piece)
    if src // 9 == dst // 9:
        action, sign, number = f'đi ngang sang lộ {to_file}', '-', to_file
    else:
        forward = rank_to > rank_from if piece.isupper() else rank_to < rank_from
        direction, sign = ('tiến', '.') if forward else ('lui', '/')
        number = to_file if piece.lower() in 'aeh' else abs(rank_to - rank_from)
        action = f'{direction} sang lộ {to_file}' if piece.lower() in 'aeh' else f'{direction} {number}'
    peers = [i for i, current in enumerate(pos.board) if current == piece and i % 9 == src % 9]
    assert len(peers) == 1, 'Same-side pieces of the same type on one file are not supported.'
    return f'{PIECE_CODES[piece.lower()]}{from_file}{sign}{number}', action


def written(puzzle, pos):
    title, goal, what, why, how, checked = TEXTS[puzzle['id']]
    opening = puzzle['phase'] == 'opening'
    return {
        'id': puzzle['id'], 'family': puzzle['family'],
        'skill': puzzle['skill'], 'skillName': SKILL_NAMES[puzzle['skill']],
        **({'chapterId': puzzle['chapter']} if puzzle['chapter'] else {}),
        'title': title,
        'description': 'Thế cờ dựng từ vài nước đầu ván để luyện quan sát; không trích từ một ván đấu thật.' if opening else 'Thế cờ tổng hợp ít quân để luyện quan sát và kiểm tra nước đi; không trích từ một ván đấu thật.',
        'goal': goal,
        'fen': pos.fen(), 'turn': pos.turn,
        'pieces': {square(i): p for i, p in enumerate(pos.board) if p != '.'},
        'solution': puzzle['solution'], 'alternatives': puzzle['alternatives'], 'legal': pos.legal_moves(),
        'what': what, 'why': why, 'how': how, 'focus': [],
        'source': puzzle['source'], 'phase': puzzle['phase'],
        'phaseNote': 'Bài ngắn từ những nước đầu ván; không phải giáo trình khai cuộc đã thẩm định.' if opening else 'Bài tập ít quân được xếp vào mục tàn cuộc để tiện tìm; không phải giáo trình tàn cuộc đã thẩm định.',
        'verification': CHECKED[checked],
    }


def make_fixtures():
    fixtures = []
    for puzzle in PUZZLES:
        pos = Position.from_fen(puzzle['fen'])
        if puzzle['id'] in TEXTS:
            fixtures.append(written(puzzle, pos))
            continue
        src, dst = parse_move(puzzle['solution'])
        piece, captured = pos.board[src], pos.board[dst]
        after = pos.play(puzzle['solution'])
        assert captured != '.' and not after.in_check(pos.turn)
        move_notation, action = notation(pos, src, dst, piece)
        captured_color = 'Đỏ' if captured.isupper() else 'Đen'
        what = f'{NAMES[piece.lower()]} {file_number(src, piece)} {action} ({move_notation}), ăn {NAMES[captured.lower()]} {captured_color}.'
        if pos.in_check():
            what += ' Nước này đồng thời giúp Tướng Đỏ thoát chiếu.'
        focus = []
        if piece.lower() == 'r':
            route = intervening_squares(src, dst)
            assert not any(pos.board[i] != '.' for i in route)
            why = 'Xe đi thẳng theo hàng hoặc cột. Các ô giữa điểm xuất phát và điểm đến đều trống; ở đích là quân đối phương.'
            how = 'Kiểm tra Tướng có đang bị chiếu không. Sau đó nhìn dọc cả hàng và cột của Xe, kiểm tra vật cản và quân ở đích trước khi chọn nước.'
        elif piece.lower() == 'c':
            screens = [i for i in intervening_squares(src, dst) if pos.board[i] != '.']
            assert len(screens) == 1
            screen = screens[0]
            screen_color = 'Đỏ' if pos.board[screen].isupper() else 'Đen'
            why = f'Giữa Pháo và quân bị ăn có đúng một quân làm ngòi: {NAMES[pos.board[screen].lower()]} {file_number(screen, pos.board[screen])} của {screen_color}. Pháo được ăn quân bằng cách nhảy qua đúng một ngòi; ngòi có thể thuộc một trong hai bên.'
            how = 'Với mỗi đường Pháo, đếm chính xác số quân nằm giữa Pháo và mục tiêu. Phân biệt nước đi không ăn quân với nước ăn quân, rồi kiểm tra an toàn của Tướng.'
            focus = [square(screen)]
        elif piece.lower() == 'h':
            dx, dy = dst % 9 - src % 9, dst // 9 - src // 9
            leg = src + (dx // 2 if abs(dx) == 2 else (dy // 2) * 9)
            assert pos.board[leg] == '.'
            leg_column, source_column = leg % 9, src % 9
            leg_rank, source_rank = 9 - leg // 9, 9 - src // 9
            if leg_rank != source_rank:
                leg_direction = 'phía trên' if leg_rank > source_rank else 'phía dưới'
            else:
                leg_direction = 'bên phải' if leg_column > source_column else 'bên trái'
            why = f'Mã đi một bước thẳng rồi một bước chéo, tạo độ lệch 2–1. Chân Mã ở đây là ô sát {leg_direction} Mã; ô này đang trống nên đường đi không bị cản.'
            how = 'Xem đủ các hướng Mã có thể đi, kể cả nước lùi. Với mỗi ô đích, kiểm tra chân Mã trước, rồi quân ở đích và an toàn của Tướng.'
            focus = [square(leg)]
        else:
            raise AssertionError('Add a verified movement explanation for this piece.')
        if pos.in_check():
            why += ' Bắt quân đang chiếu ở thế này loại bỏ đe dọa trực tiếp; bộ luật xác nhận Tướng Đỏ an toàn sau nước đi.'
            how = 'Khi bị chiếu, ưu tiên tìm nước hợp lệ để thoát chiếu: bắt quân chiếu, che đường chiếu khi có thể, hoặc di chuyển Tướng. Sau đó so sánh kết quả của từng phương án.'
        else:
            why += ' Bộ luật xác nhận nước mẫu không để Tướng Đỏ bị chiếu.'
        fixtures.append({
            'id': puzzle['id'], 'family': puzzle['family'],
            'skill': puzzle['skill'], 'skillName': SKILL_NAMES[puzzle['skill']],
            'title': TITLES[puzzle['id']],
            'description': 'Thế cờ tổng hợp ít quân để luyện quan sát và kiểm tra nước đi; không trích từ một ván đấu thật.',
            'goal': GOALS[puzzle['id']],
            'fen': pos.fen(), 'turn': pos.turn,
            'pieces': {square(i): p for i, p in enumerate(pos.board) if p != '.'},
            'solution': puzzle['solution'], 'legal': pos.legal_moves(),
            'what': what, 'why': why, 'how': how, 'focus': focus,
            'source': puzzle['source'], 'phase': 'end',
            'phaseNote': 'Bài tập ít quân được xếp vào mục tàn cuộc để tiện tìm; không phải giáo trình tàn cuộc đã thẩm định.',
            'verification': CHECKED['first'],
        })
    return fixtures


def main():
    target = ROOT / 'web/fixtures.js'
    # write_bytes keeps LF on Windows, matching the committed file and its ?v= stamp.
    target.write_bytes(('const FIXTURES = ' + json.dumps(make_fixtures(), ensure_ascii=False, indent=2) + ';\n').encode('utf-8'))
    print(f'Exported {len(PUZZLES)} original synthetic exercises to web/fixtures.js')


if __name__ == '__main__':
    main()
