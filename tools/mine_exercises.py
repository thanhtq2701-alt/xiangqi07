"""Mine multi-move exercise candidates from Pikafish self-play (docs/PROJECT.md section 8).

Run on the owner's PC or another test machine with the real Pikafish, never on the
production VM (it keeps several CPUs busy for as long as it runs):

    python tools/mine_exercises.py --confirm-test-machine --engine PATH --nnue PATH \
        --minutes 30 --workers 6 --out var/mine/candidates.jsonl

It follows the owner's workbook, whose sources are "Ván tự đấu Pikafish (kiểm chứng 800k
nodes/lượt)" for capture exercises and "Pikafish + chứng minh vét cạn" for checkmates:
1. Server bot levels 2-6 play each other (close levels, a few random first moves). With
   --fewer-pieces each game starts without the same 2-4 Rooks, Horses or Cannons on both
   sides, to reach Soldier endgames sooner; the candidate's source and start say so.
2. Every position from half-move 6 on is scanned with a short search (60k nodes, MultiPV 2).
3. Checkmate: Pikafish sees a mate in 3-7. The line is rebuilt at 800k nodes per move
   (MultiPV 3): only one first move mates in time, every learner move gives check
   (consecutive checks, as in the owner's exercises) and the defender plays Pikafish's
   longest defence. The rules then prove the mate exhaustively: the attacker may only
   give check, and every legal reply of the defender is tried.
4. Material: the opponent's last move turned a level position (at most +1 Soldier for the
   side to move) into at least +3; the first move is at least 2 Soldiers better than the
   second; following Pikafish's best moves at 800k nodes, the learner wins material (rough
   piece values, as the importer counts) only on the 3rd to 6th decision, and Pikafish
   still sees the learner at least 2 Soldiers ahead afterwards.
5. Each candidate carries facts for writing its explanation (checks, captures, replies
   left, the opponent's threat if it were their turn) and a suggested workbook topic.

Nothing here reaches learners: a candidate becomes an exercise only after a person writes
and checks its texts, and the importer checks every move again. A material line is
Pikafish's choice at 800k nodes, not a proof of the best line. Output: JSON lines appended
to --out, and a summary. Exit code: 0, or 2 on setup errors.
"""
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from time import monotonic
import argparse
import json
import random
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.pikafish import AnalysisEngine, EngineConfig, EngineUnavailable, _UciProcess, _position  # noqa: E402
from app.rules import Position, START_FEN, parse_move  # noqa: E402

SCAN_NODES, VERIFY_NODES, THREAT_NODES = 60000, 800000, 200000
MATE_DECISIONS = (3, 7)          # owner's levels: intermediate 3-4 decisions, hard 5-7
MATERIAL_DECISIONS = (3, 6)
LEVEL, CLEAR, UNIQUE_GAP, STILL_AHEAD = 100, 300, 200, 200   # centipawns, side to move
MIN_GAIN = 3                     # rough piece values: a Horse or a Cannon net, at least
# Rough piece values, the same table as tools/import_curriculum_xlsx.py and web/line-practice.js.
VALUES = {'r': 9, 'c': 4.5, 'h': 4, 'a': 2, 'e': 2, 'p': 1, 'k': 0}
TOPICS = {'r': 'Xe', 'c': 'Pháo', 'h': 'Mã', 'p': 'Tốt'}
SOURCES = {'mate': 'Ván tự đấu Pikafish (kiểm chứng 800k nodes/lượt), chứng minh vét cạn chuỗi chiếu bằng bộ luật',
           'material': 'Ván tự đấu Pikafish (kiểm chứng 800k nodes/lượt)'}
FEWER_SOURCE = ('Ván tự đấu Pikafish', 'Ván tự đấu Pikafish từ thế đầu đã bớt quân')
REMOVABLE = 'RHC'                # --fewer-pieces: Rooks, Horses and Cannons; Soldiers and the palace stay


def material(pos, side):
    total = 0
    for piece in pos.board:
        if piece != '.':
            total += VALUES[piece.lower()] * (1 if piece.isupper() == (side == 'w') else -1)
    return total


def value(line):
    """A comparable score for the side to move: any mate ranks above any centipawn score."""
    if line['score_type'] == 'mate':
        return 30000 - line['score'] if line['score'] > 0 else -30000 - line['score']
    return line['score']


class ProofBudget(Exception):
    pass


def prove_checking_mate(pos, decisions, budget=20000, first=None):
    """(True, n) when the side to move mates within `decisions` of its own moves using only
    checking moves, whatever the defender replies; (False, n) when it cannot; (None, n) when
    the budget of n positions ran out. Every legal reply of the defender is tried."""
    # The pure-Python rules try roughly 500 positions a second; proofs of real candidates
    # needed under 1,500 (05/12/2026), so the default budget stops a hopeless proof within a minute.
    learner, memo, count = pos.turn, {}, [0]

    def checks(p):
        found = []
        for move in p.legal_moves():
            count[0] += 1
            if count[0] > budget:
                raise ProofBudget
            after = p.play(move)
            if after.in_check():
                found.append((move, after))
        return found

    def attack(p, left):
        key = (p.fen(), left)
        if key in memo:
            return memo[key]
        memo[key] = False
        options = []
        for move, after in checks(p):
            status = after.status()
            if status['over']:
                if status['winner'] == learner:
                    memo[key] = True
                    return True
                continue
            # Try the given first move, then the checks that leave the fewest replies.
            options.append((move != first, len(after.legal_moves()), move, after))
        if left > 1:
            for _, _, _, after in sorted(options, key=lambda option: option[:3]):
                if all(attack(after.play(reply), left - 1) for reply in after.legal_moves()):
                    memo[key] = True
                    break
        return memo[key]

    try:
        return attack(pos, decisions), count[0]
    except ProofBudget:
        return None, count[0]


class Searcher:
    """One long-lived Pikafish for fixed-node searches, through the server adapter's UCI process."""

    def __init__(self, config):
        self.process = _UciProcess(config, monotonic() + config.startup_seconds + 5)
        self.process.__enter__()

    def search(self, pos, nodes, multipv=1):
        state, command, _ = _position(pos.fen(), None)
        self.process.deadline = monotonic() + 120
        self.process.output_bytes = 0
        return self.process.search(state, command, 60000, multipv, nodes=nodes)[0]

    def close(self):
        self.process.close()


def node_facts(pos, move, after, **extra):
    """What the rules say about one learner move, for writing its explanation."""
    src, dst = parse_move(move)
    captured = pos.board[dst]
    return {'fen': pos.fen(), 'move': move, 'piece': pos.board[src].lower(), 'check': after.in_check(),
            'captured': None if captured == '.' else captured.lower(), 'repliesLeft': len(after.legal_moves()), **extra}


def add_reply(node, pos, reply):
    captured = pos.board[parse_move(reply)[1]]
    node['reply'], node['replyCaptured'] = reply, None if captured == '.' else captured.lower()


def verify_mate(searcher, pos, decisions):
    """Rebuilds a consecutive-checks mate at VERIFY_NODES per move, or None."""
    learner, line, nodes, left = pos.turn, [], [], decisions
    for step in range(decisions):
        lines = searcher.search(pos, VERIFY_NODES, multipv=3)
        best = lines[0]
        if best['score_type'] != 'mate' or not 0 < best['score'] <= left or best.get('bound', 'exact') != 'exact':
            return None
        left = best['score']
        others = [x['move'] for x in lines[1:] if x['score_type'] == 'mate' and 0 < x['score'] <= left]
        if step == 0 and others:
            return None                                   # the key move must be the only one
        move = best['move']
        after = pos.play(move)
        if not after.in_check():
            return None                                   # consecutive checks only
        nodes.append(node_facts(pos, move, after, mateIn=left, alternatives=[m for m in others if pos.play(m).in_check()]))
        line.append(move)
        pos = after
        status = pos.status()
        if status['over']:
            return {'line': line, 'nodes': nodes, 'decisions': step + 1} if status['winner'] == learner else None
        reply = searcher.search(pos, VERIFY_NODES)[0]['move']
        add_reply(nodes[-1], pos, reply)
        line.append(reply)
        pos = pos.play(reply)
        left -= 1
    return None


def verify_material(searcher, pos):
    """Pikafish's line at VERIFY_NODES that wins material on decision 3-6 only, or None."""
    learner, start, line, nodes = pos.turn, material(pos, pos.turn), [], []
    for step in range(MATERIAL_DECISIONS[1]):
        lines = searcher.search(pos, VERIFY_NODES, multipv=2)
        best = lines[0]
        if step == 0:
            second = lines[1] if len(lines) > 1 else None
            if best['score_type'] != 'cp' or best['score'] < CLEAR or (second and value(best) - value(second) < UNIQUE_GAP):
                return None
        move = best['move']
        after = pos.play(move)
        if after.status()['over']:
            return None                                   # a mate belongs to a checkmate exercise
        gain = material(after, learner) - start
        nodes.append(node_facts(pos, move, after, gain=gain, score=best['score'] if best['score_type'] == 'cp' else None))
        line.append(move)
        pos = after
        if gain >= MIN_GAIN:
            if step + 1 < MATERIAL_DECISIONS[0]:
                return None                               # won too early: no padding up to 3 decisions
            confirm = searcher.search(pos, VERIFY_NODES)[0]
            if value(confirm) > -STILL_AHEAD:
                return None                               # the opponent to move must stay clearly behind
            return {'line': line, 'nodes': nodes, 'decisions': step + 1, 'gain': gain, 'finalScore': -value(confirm)}
        reply = searcher.search(pos, VERIFY_NODES)[0]['move']
        add_reply(nodes[-1], pos, reply)
        line.append(reply)
        pos = pos.play(reply)
    return None


def suggest_topic(kind, pos, line, ply):
    """The workbook topic (chu_de) this candidate most likely belongs to; a person decides."""
    pieces = sum(1 for piece in pos.board if piece != '.')
    if kind == 'material' and ply <= 20 and pieces >= 26:
        return 'Khai cuộc'
    if pieces <= 12:
        return 'Tàn cuộc'
    movers = []
    for i, move in enumerate(line):
        if i % 2 == 0:
            movers.append(pos.board[parse_move(move)[0]].lower())
        pos = pos.play(move)
    top = max(TOPICS, key=lambda piece: (movers.count(piece), movers[-1] == piece))
    return TOPICS[top] if 2 * movers.count(top) >= len(movers) else 'Phối hợp quân'


def opponent_threat(searcher, pos):
    """The opponent's best move if it were their turn: why the learner must act now."""
    if pos.in_check():
        return {'inCheck': True}
    board, turn = pos.fen().split()[:2]
    flipped = Position.from_fen(f'{board} {"b" if turn == "w" else "w"}')
    if flipped.status()['over']:
        return None
    best = searcher.search(flipped, THREAT_NODES)[0]
    captured = flipped.board[parse_move(best['move'])[1]]
    return {'move': best['move'], 'scoreType': best['score_type'], 'score': best['score'],
            'captures': None if captured == '.' else captured.lower()}


def examine(searcher, pos, best, previous, ply, stats):
    """A verified candidate for this position, or None. best: its scan line; previous: the
    scan line of the position before the opponent's last move (opponent to move), or None."""
    before = None if previous is None else -value(previous)
    if best['score_type'] == 'mate' and MATE_DECISIONS[0] <= best['score'] <= MATE_DECISIONS[1]:
        stats['mateHits'] += 1
        found = verify_mate(searcher, pos, best['score'])
        if not found or found['decisions'] < MATE_DECISIONS[0]:
            return None
        proved, positions = prove_checking_mate(pos, found['decisions'], first=found['line'][0])
        if not proved:
            stats['unproved'] += 1
            return None
        kind, extra = 'mate', {'proof': {'method': 'exhaustive-checking-mate', 'positions': positions}}
    elif best['score_type'] == 'cp' and best['score'] >= CLEAR and before is not None and before <= LEVEL:
        stats['materialHits'] += 1
        found = verify_material(searcher, pos)
        if not found:
            return None
        kind, extra = 'material', {}
    else:
        return None
    stats[kind] += 1
    return {'kind': kind, 'fen': pos.fen(), 'learner': pos.turn, 'ply': ply,
            'pieces': sum(1 for piece in pos.board if piece != '.'), 'evalBefore': before,
            'topic': suggest_topic(kind, pos, found['line'], ply), 'source': SOURCES[kind],
            'verifiedNodes': VERIFY_NODES, 'threat': opponent_threat(searcher, pos), **found, **extra}


def fewer_pieces_start(rng):
    """The start position without the same 2-4 Rooks, Horses or Cannons on both sides (each
    removed Red piece takes the Black piece on the same file with it), so games reach
    Soldier endgames sooner. Every Soldier, Advisor, Elephant and both Kings stay."""
    board, turn = START_FEN.split()
    rows = []
    for row in board.split('/'):
        cells = []
        for char in row:
            cells.extend('.' * int(char) if char.isdigit() else char)
        rows.append(cells)
    squares = [(r, c) for r, cells in enumerate(rows) for c, piece in enumerate(cells) if piece in REMOVABLE]
    for r, c in rng.sample(squares, rng.randint(2, 4)):
        rows[r][c] = rows[9 - r][c] = '.'
    packed = []
    for cells in rows:
        text, empty = '', 0
        for piece in cells:
            if piece == '.':
                empty += 1
                continue
            text, empty = text + (str(empty) if empty else '') + piece, 0
        packed.append(text + (str(empty) if empty else ''))
    return f'{"/".join(packed)} {turn}'


def mine_game(bot, searcher, rng, seen, stats, stop, max_plies=160, fewer_pieces=False):
    """Plays one game between close bot levels and returns the candidates found in it."""
    low = rng.randint(2, 5)
    levels = [low, max(1, min(6, low + rng.choice((-1, 0, 1))))]
    rng.shuffle(levels)
    start = fewer_pieces_start(rng) if fewer_pieces else START_FEN
    pos, history, found, previous, cooldown = Position.from_fen(start), [], [], None, 0
    for _ in range(rng.randint(0, 4)):
        move = rng.choice(sorted(pos.legal_moves()))
        pos, history = pos.play(move), history + [move]
    while len(history) < max_plies and not pos.status()['over'] and monotonic() < stop:
        scanned, key = None, pos.fen()
        if len(history) >= 6 and len(history) >= cooldown and key not in seen:
            seen.add(key)
            stats['positions'] += 1
            scanned = searcher.search(pos, SCAN_NODES, multipv=2)[0]
            candidate = examine(searcher, pos, scanned, previous, len(history), stats)
            if candidate:
                candidate.update(levels=levels, history=list(history), start=start)
                if fewer_pieces:
                    candidate['source'] = candidate['source'].replace(*FEWER_SOURCE, 1)
                found.append(candidate)
                cooldown = len(history) + 2 * candidate['decisions'] + 2   # one exercise per attack
        previous = scanned
        result = bot.analyze(pos.fen(), purpose='bot', level=levels[0] if pos.turn == 'w' else levels[1])
        if result.get('fallback') is not False or result.get('best_move') not in pos.legal_moves():
            raise EngineUnavailable('bot_fallback')
        pos, history = pos.play(result['best_move']), history + [result['best_move']]
    stats['games'] += 1
    return found


def worker(job):
    """One process: its own bot engine and search engine, playing games until time is up."""
    engine, nnue, seed, minutes, max_plies, fewer_pieces = job
    config = EngineConfig(command=(engine,), nnue_path=nnue, hash_mb=64, startup_seconds=20.0)
    rng, seen, found = random.Random(seed), set(), []
    stats = dict(games=0, positions=0, mateHits=0, materialHits=0, unproved=0, mate=0, material=0, engineErrors=0)
    stop = monotonic() + minutes * 60
    while monotonic() < stop:
        bot = searcher = None
        try:
            bot, searcher = AnalysisEngine(config), Searcher(config)
            while monotonic() < stop:
                found.extend(mine_game(bot, searcher, rng, seen, stats, stop, max_plies, fewer_pieces))
        except EngineUnavailable:
            stats['engineErrors'] += 1                    # start fresh engines and go on
            if stats['engineErrors'] > 20:
                break
        finally:
            for engine_process in (searcher, bot):
                if engine_process is not None:
                    engine_process.close()
    return found, stats


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--confirm-test-machine', action='store_true',
                        help='Required: this keeps several CPUs busy; never run it on the production VM')
    parser.add_argument('--engine', help='Pikafish binary (default: PIKAFISH_PATH)')
    parser.add_argument('--nnue', help='NNUE file (default: PIKAFISH_NNUE_PATH)')
    parser.add_argument('--minutes', type=float, default=30.0)
    parser.add_argument('--workers', type=int, default=4)
    parser.add_argument('--seed', type=int, help='Default: the current time')
    parser.add_argument('--max-plies', type=int, default=160)
    parser.add_argument('--fewer-pieces', action='store_true',
                        help='Start each game without the same 2-4 Rooks, Horses or Cannons on both sides, '
                             'to reach Soldier endgames sooner; the source says so')
    parser.add_argument('--out', default=str(ROOT / 'var' / 'mine' / 'candidates.jsonl'))
    args = parser.parse_args(argv)
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, 'reconfigure'):
            stream.reconfigure(encoding='utf-8')
    if not args.confirm_test_machine:
        parser.error('Add --confirm-test-machine: run this on a test machine with Pikafish, never on the production VM.')
    if not 1 <= args.workers <= 32 or not 0 < args.minutes <= 24 * 60 or not 20 <= args.max_plies <= 400:
        parser.error('Use 1-32 workers, 0-1440 minutes and 20-400 half-moves per game.')
    base = EngineConfig.from_env()
    engine = args.engine or (base.command[0] if base.command else '')
    nnue = args.nnue if args.nnue is not None else base.nnue_path
    config = EngineConfig(command=(str(Path(engine).resolve()),) if engine else (), nnue_path=str(Path(nnue).resolve()) if nnue else '')
    if config.availability() != 'configured_unverified':
        print(f'Pikafish is not usable ({config.availability()}). Give --engine and --nnue, or set PIKAFISH_PATH.', file=sys.stderr)
        return 2
    seed = int(time.time()) if args.seed is None else args.seed
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    started = time.time()
    jobs = [(config.command[0], config.nnue_path, seed + i, args.minutes, args.max_plies, args.fewer_pieces)
            for i in range(args.workers)]
    with ProcessPoolExecutor(args.workers) as pool:
        results = list(pool.map(worker, jobs))
    totals, seen, written = {}, set(), 0
    with out.open('a', encoding='utf-8') as handle:
        for found, stats in results:
            for key, count in stats.items():
                totals[key] = totals.get(key, 0) + count
            for candidate in found:
                if candidate['fen'] not in seen:
                    seen.add(candidate['fen'])
                    handle.write(json.dumps(candidate, ensure_ascii=False) + '\n')
                    written += 1
    print(json.dumps({'seed': seed, 'workers': args.workers, 'minutes': args.minutes, 'fewerPieces': args.fewer_pieces, 'written': written,
                      'out': str(out), 'seconds': round(time.time() - started), **totals}, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    sys.exit(main())
