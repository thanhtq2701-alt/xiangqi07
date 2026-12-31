"""Links to finished games: what their owner shares, and what anybody with the link sees.

Every function works inside the caller's transaction. A link is a random id: it is listed nowhere, and it ends for good
when its owner switches it off, deletes the game or deletes the account. A game from a room is read from the record of the
server every time. Any other game is a copy that its player sent: the rules check the moves, and it holds no free text.
"""
import json
import re
import secrets
import time

from app import board_card
from app.cloud_store import APIError, utc
from app.rules import Position

ONLINE = 'online-'  # a game from a room is in the learner's library under this and the id of the record
DECIDED = ('resigned', 'timeout')  # a winner that the board does not show; the words are in web/public-profile.js
MAX_SHARED = 100
MAX_MOVES = 400


def install(db):
    db.execute('''CREATE TABLE IF NOT EXISTS shared_games (
        id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        game_id TEXT NOT NULL, created_at REAL NOT NULL, data TEXT NOT NULL, UNIQUE(owner_id,game_id))''')


def _record(db, game_id):
    row = db.execute('SELECT data FROM online_results WHERE game_id=?', (game_id[len(ONLINE):],)).fetchone()
    return json.loads(row['data']) if row else None


def _copy(data):
    """A game that was not played in a room, as its player sent it."""
    mode, player, level, start, moves = (data.get(key) for key in ('mode', 'player', 'level', 'initialFen', 'moves'))
    winner, reason = data.get('winner'), data.get('reason', '')
    if (mode not in ('bot', 'local', 'import') or player not in ('w', 'b') or reason not in ('', 'draw_agreed', *DECIDED)
            or winner not in (('w', 'b') if reason in DECIDED else (None,)) or not (level is None or type(level) is int and 1 <= level <= 7)
            or not isinstance(moves, list) or not 1 <= len(moves) <= MAX_MOVES):
        raise APIError(400, 'Không chia sẻ được ván này.', 'share_invalid')
    try:
        first = position = Position.from_fen(start)
        for move in moves:
            position = position.play(move)
    except ValueError:
        raise APIError(400, 'Ván này có nước không đúng luật nên không chia sẻ được.', 'share_illegal_move')
    end = position.status()  # a mate on the board counts more than what the page says
    if end['over']:
        winner, reason = end['winner'], end['reason']
    return {'mode': mode, 'side': None if mode == 'local' else player, 'level': level if mode == 'bot' else None,
            'initialFen': first.fen(), 'moves': moves, 'winner': winner, 'reason': reason}


def _listed(row):
    return {'id': row['id'], 'gameId': row['game_id'], 'createdAt': utc(row['created_at'])}


def listed(db, owner):
    return [_listed(row) for row in db.execute('SELECT * FROM shared_games WHERE owner_id=? ORDER BY created_at DESC', (owner,))]


def share(db, owner, data):
    """The link of this game: the one it already has, or a new one."""
    game_id, known = data.get('gameId'), 'SELECT * FROM shared_games WHERE owner_id=? AND game_id=?'
    if not isinstance(game_id, str) or not re.fullmatch('[A-Za-z0-9_-]{1,80}', game_id):
        raise APIError(400, 'Không chia sẻ được ván này.', 'share_invalid')
    row = db.execute(known, (owner, game_id)).fetchone()
    if row:
        return _listed(row)
    if db.execute('SELECT COUNT(*) FROM shared_games WHERE owner_id=?', (owner,)).fetchone()[0] >= MAX_SHARED:
        raise APIError(409, 'Bạn đang chia sẻ 100 ván. Hãy tắt bớt link rồi thử lại.', 'share_limit')
    copy = {}
    if game_id.startswith(ONLINE):
        record = _record(db, game_id)
        if not record or not record['moves'] or owner not in [person['id'] for person in record['players'].values()]:
            raise APIError(404, 'Không tìm thấy ván này trên máy chủ.', 'game_not_found')
    else:
        copy = _copy(data)
    db.execute('INSERT INTO shared_games VALUES (?,?,?,?,?)', (secrets.token_hex(8), owner, game_id, time.time(), json.dumps(copy, ensure_ascii=False)))
    return _listed(db.execute(known, (owner, game_id)).fetchone())


def end(db, owner, share_id=None):
    """Switch off one link of this owner, or all of them. The same game gets a new address if it is shared again."""
    if share_id is None:
        db.execute('DELETE FROM shared_games WHERE owner_id=?', (owner,))
    elif not db.execute('DELETE FROM shared_games WHERE id=? AND owner_id=?', (share_id, owner)).rowcount:
        raise APIError(404, 'Link này đã tắt rồi.', 'share_not_found')


def _library(state):
    state = state.get('learning', state.get('state', state))
    games = state.get('games') if isinstance(state, dict) else None
    return {game['id'] for game in games if isinstance(game, dict) and isinstance(game.get('id'), str)} if isinstance(games, list) else set()


def follow(db, owner, before, after):
    """A game that its owner deletes takes its link along. One that is only not there yet, from another device, does not."""
    db.executemany('DELETE FROM shared_games WHERE owner_id=? AND game_id=?', [(owner, game_id) for game_id in _library(before) - _library(after)])


def find(db, share_id):
    """The game behind a link, with the ids of the people who played it; None when the link is wrong or switched off."""
    row = db.execute('SELECT * FROM shared_games WHERE id=?', (share_id,)).fetchone()
    if not row:
        return None
    game, people = json.loads(row['data']), {}
    if row['game_id'].startswith(ONLINE):
        record = _record(db, row['game_id'])
        if not record:
            return None
        people = {side: person['id'] for side, person in record['players'].items()}
        game = {'mode': 'online', 'side': 'w' if people['w'] == row['owner_id'] else 'b', 'level': None, 'initialFen': record['initialFen'],
                'moves': [move['move'] for move in record['moves']], 'winner': record['result']['winner'], 'reason': record['result']['reason']}
    elif game['mode'] == 'bot':
        people = {game['side']: row['owner_id']}
    return {**game, 'owner': row['owner_id'], 'people': people}


def view(db, share_id, shown):
    """What anybody with the link sees. shown(person) is a player the way that person's own setting allows."""
    game = find(db, share_id)
    if not game:
        raise APIError(404, 'Link này đã tắt hoặc không đúng.', 'share_not_found')
    owner, players = game.pop('owner'), {}
    for side, person in game.pop('people').items():
        players[side] = shown(person)
        if person == owner and players[side]['kind'] != 'public':
            players[side] = {'name': 'Người chia sẻ', 'kind': 'owner', 'publicId': None}
    if game['mode'] == 'bot':
        name = f"Máy cấp {game['level']}" if game['level'] else 'Máy cơ bản'
        players['b' if game['side'] == 'w' else 'w'] = {'name': name, 'kind': 'bot', 'publicId': None}
    return {**game, 'players': players}


def preview(game, english=False):
    """Title and text of the card that a chat shows for the link. Nobody's name: chats keep such cards as long as they like."""
    count = (len(game['moves']) + 1) // 2
    ends = {'w': ('Đỏ thắng', 'Red won'), 'b': ('Đen thắng', 'Black won')}.get(game['winner'])
    if game['reason'] in ('draw_agreed', 'repetition'):
        ends = ('Hòa', 'Draw')
    if english:
        words = ([ends[1]] if ends else []) + [f"{count} move{'' if count == 1 else 's'}", 'Replay it move by move on the board.']
        return 'A shared game · Cờ Chill', ' · '.join(words)
    return 'Ván cờ được chia sẻ · Cờ Chill', ' · '.join(([ends[0]] if ends else []) + [f'{count} nước', 'Xem lại từng nước trên bàn cờ.'])


def picture(game):
    """The board at the end of the game, seen from the side of the one who shares it."""
    position = Position.from_fen(game['initialFen'])
    for move in game['moves']:
        position = position.after_unchecked(move)   # the rules checked every move before it was kept
    return board_card.draw(position.board, game['moves'][-1], game['side'] == 'b')


def position_from(code):
    """The position in a link, None when the link is wrong: a FEN with '-' for every '/' and space, as positionCode() in web/game-tools.js writes it."""
    if not re.fullmatch('[0-9A-Za-z]+(-[0-9A-Za-z]+){10}', code):   # it is written into the page as it came
        return None
    try:
        return Position.from_fen(' '.join(code.replace('-', '/').rsplit('/', 1)))
    except ValueError:
        return None


def position_preview(position, english=False):
    red = position.turn == 'w'
    if english:
        return 'A shared position · Cờ Chill', f"{'Red' if red else 'Black'} moves first. Open it to look and play on from here."
    return 'Thế cờ được chia sẻ · Cờ Chill', ('Đỏ đi trước.' if red else 'Đen đi trước.') + ' Mở ra để xem và chơi tiếp từ thế này.'
