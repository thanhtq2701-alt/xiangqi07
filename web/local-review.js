/* On-device review of a finished game, for learners without an account.
 * For one position it looks a few moves ahead for both sides: every move, quiet ones too, then captures until nothing
 * is left to take. It answers one question: was there a clearly better move than the one played in the game? When there
 * seems to be one it looks again, deeper, before it says so.
 * Every move comes from XQ.Position.targets: this module has no move rules of its own (docs/PROJECT.md, section 3).
 * It sees less than Pikafish and does not judge plans, so it never claims the best move. */
(function (root, factory) {
  'use strict';
  const rules = typeof module !== 'undefined' && module.exports ? require('./xiangqi.js') : root.XQ;
  const api = factory(rules);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CCLocalReview = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (XQ) {
  'use strict';
  const DEPTH = 3;      // half-moves looked at in full, one more in the second look; after them only captures are followed
  const BETTER = 0.2;   // a clearly better move adds this much to the winning chances, which go from -1 to 1
  const SAME = 0.12;    // moves this close to the best one count as equally good
  const LOST = 1000;    // this far behind, avoiding a mate teaches nothing new
  // Hand-picked, in points like XQ.VALUES: each point a Chariot, Horse or Cannon can go to, a Chariot with hardly any
  // left, and being the side to move.
  const FREEDOM = { R: 6, H: 12, C: 2, r: 6, h: 12, c: 2 }, SHUT_IN = 50, TO_MOVE = 12;
  const MARGIN = 400;   // freedom hardly ever adds up to more: when material alone decides, it is not counted
  const MATE = 100000, MATE_LINE = 90000, ILLEGAL = 1000000, TIMEOUT = {};
  const now = () => typeof performance !== 'undefined' ? performance.now() : Date.now();

  // What a score means for the result: a piece decides an even game and changes little in one already won or lost.
  const chance = score => Math.abs(score) >= MATE_LINE ? Math.sign(score) : Math.tanh(score / 550);
  // The lowest score whose winning chances are `gap` above those of `score`. Beyond the scale only a mate is left.
  function shifted(score, gap) {
    const goal = chance(score) + gap;
    return goal >= 1 ? MATE_LINE : goal <= -1 ? -MATE_LINE : Math.ceil(550 * Math.atanh(goal));
  }
  // What a move must reach to be clearly better than the one played. When that one still mates, only a mate at once is;
  // when it lets the opponent mate, any move that keeps the game going is.
  function clearlyBetter(played) {
    if (played >= MATE_LINE) return played === MATE - 1 ? ILLEGAL : MATE - 1;
    return played <= -MATE_LINE ? -LOST : shifted(played, BETTER);
  }
  const freedom = (piece, points) => !FREEDOM[piece] ? 0 : FREEDOM[piece] * points - (points <= 3 && (piece === 'R' || piece === 'r') ? SHUT_IN : 0);
  const byScore = (a, b) => b.score - a.score || (a.move < b.move ? -1 : 1);

  class Search {
    constructor(position, deadline) {
      // XQ.Position keeps its board frozen. A search visits thousands of positions, so it changes one copy and changes
      // it back; targets() of the rules still decides every move and every check.
      this.pos = Object.create(XQ.Position.prototype);
      this.board = this.pos.board = position.board.slice();
      this.pos.turn = position.turn;
      this.known = new Map();              // positions searched before
      this.useful = new Int32Array(8100);  // quiet moves that refuted something are tried earlier next time
      this.line = [];                      // the moves behind the last score
      this.looked = new Map();             // the last finding about each move of the position under review
      this.nodes = 0; this.deadline = deadline;
    }
    count() { if (++this.nodes % 256 === 1 && now() >= this.deadline) throw TIMEOUT; }
    pass() { this.pos.turn = this.pos.turn === 'w' ? 'b' : 'w'; }
    // Inside the search a move is the number from * 90 + to.
    make(move) {
      const from = Math.floor(move / 90), to = move % 90, taken = this.board[to];
      this.board[to] = this.board[from]; this.board[from] = '.'; this.pass();
      return taken;
    }
    unmake(move, taken) {
      const from = Math.floor(move / 90), to = move % 90;
      this.board[from] = this.board[to]; this.board[to] = taken; this.pass();
    }
    // The moves of the side to move, the most promising first: the best one known, then the most valuable captures.
    // Null when the enemy King could be taken: the move before was illegal. Notes on the way how free the pieces are.
    moves(capturesOnly, first) {
      const found = [];
      this.ours = 0;
      for (let from = 0; from < 90; from++) {
        const piece = this.board[from];
        if (piece === '.' || XQ.side(piece) !== this.pos.turn) continue;
        const points = this.pos.targets(from);
        this.ours += freedom(piece, points.length);
        for (const to of points) {
          const taken = this.board[to], move = from * 90 + to;
          if (taken === 'k' || taken === 'K') return null;
          if (taken === '.' && capturesOnly) continue;
          found.push({ move, order: move === first ? 1e9 : taken === '.' ? this.useful[move] : 1e8 + XQ.VALUES[taken.toLowerCase()] * 16 - XQ.VALUES[piece.toLowerCase()] });
        }
      }
      return found.sort((a, b) => b.order - a.order || a.move - b.move);
    }
    // The side that just moved: does it give check, and how free are its pieces?
    checks() {
      const king = this.board.indexOf(this.pos.turn === 'w' ? 'K' : 'k');
      let check = false;
      this.theirs = 0;
      for (let from = 0; from < 90; from++) {
        const piece = this.board[from];
        if (piece === '.' || XQ.side(piece) === this.pos.turn) continue;
        const points = this.pos.targets(from);
        if (points.includes(king)) check = true;
        this.theirs += freedom(piece, points.length);
      }
      return check;
    }
    // Captures until nothing is worth taking. A side may always stop, except in check on the first step. The board then
    // counts as the side to move sees it: material and, when that can matter, how free the pieces are.
    settle(alpha, beta, ply, step = 0) {
      this.count(); this.line = [];
      const checked = step === 0 && this.checks(), material = XQ.evaluate(this.pos);
      if (!checked && material - MARGIN >= beta) return material;
      const moves = this.moves(!checked);
      if (!moves) return ILLEGAL;
      let best = checked ? -MATE + ply : material, line = [];
      if (!checked && material + MARGIN > alpha) {
        if (step) this.checks();
        best += this.ours - this.theirs + TO_MOVE;
      }
      if (best >= beta || step > 10) return best;
      alpha = Math.max(alpha, best);
      for (const { move } of moves) {
        const taken = this.make(move), score = -this.settle(-beta, -alpha, ply + 1, step + 1);
        this.unmake(move, taken);
        if (score === -ILLEGAL || score <= best) continue;
        best = score; line = [move, ...this.line]; alpha = Math.max(alpha, score);
        if (alpha >= beta) break;
      }
      this.line = line;
      return best;
    }
    // Alpha-beta search. The score is exact between alpha and beta and only a bound outside them.
    search(depth, alpha, beta, ply, mayPass = true) {
      if (depth <= 0) return this.settle(alpha, beta, ply);
      this.count(); this.line = [];
      const testing = beta - alpha === 1, key = this.pos.turn + this.board.join(''), known = this.known.get(key);
      if (testing && known?.depth >= depth) {
        const score = known.score > MATE_LINE ? known.score - ply : known.score < -MATE_LINE ? known.score + ply : known.score;
        if (known.bound === 'exact' || (known.bound === 'lower' ? score >= beta : score <= alpha)) return score;
      }
      const moves = this.moves(false, known?.move);
      if (!moves) return ILLEGAL;
      const checked = this.checks();
      if (checked && ply < 10) depth++;
      // Good enough even after passing a turn? Then this position needs no closer look. A full move is still looked at
      // after the pass, because a threat of mate must not be missed.
      if (testing && mayPass && !checked && depth >= 3 && XQ.evaluate(this.pos) + 60 >= beta) {
        this.pass();
        const score = -this.search(depth - 2, -beta, 1 - beta, ply + 1, false);
        this.pass();
        if (score >= beta && score < MATE_LINE) return score;
      }
      const start = alpha;
      let best = -ILLEGAL, line = [], choice = null, tried = 0;
      for (const { move } of moves) {
        // The first move is searched in full. The others only have to show whether they are better, late quiet ones a
        // half-move less deep; one that does is searched again.
        const taken = this.make(move), late = testing && tried >= 4 && depth >= 3 && taken === '.' && !checked;
        let score = -this.search(depth - (late ? 2 : 1), tried ? -alpha - 1 : -beta, -alpha, ply + 1);
        if (late && score > alpha) score = -this.search(depth - 1, -alpha - 1, -alpha, ply + 1);
        if (tried && score > alpha && score < beta) score = -this.search(depth - 1, -beta, -alpha, ply + 1);
        this.unmake(move, taken);
        if (score === -ILLEGAL) continue;
        tried++;
        if (score <= best) continue;
        best = score; choice = move;
        if (score <= alpha) continue;
        alpha = score; line = [move, ...this.line];
        if (alpha >= beta) { if (taken === '.') this.useful[move] += depth * depth; break; }
      }
      if (!tried) best = -MATE + ply;  // no legal move: the side to move has lost, in check or not
      this.line = line;
      this.known.set(key, { depth, move: choice, bound: best >= beta ? 'lower' : best <= start ? 'upper' : 'exact', score: best > MATE_LINE ? best + ply : best < -MATE_LINE ? best - ply : best });
      return best;
    }
    // One move of the position under review.
    look(name, depth = DEPTH, alpha = -ILLEGAL, beta = ILLEGAL) {
      const [from, to] = XQ.parseMove(name), move = from * 90 + to, taken = this.make(move);
      const score = -this.search(depth - 1, -beta, -alpha, 1), line = this.line;
      this.unmake(move, taken);
      const found = { move: name, score, bound: score >= beta ? 'lowerbound' : score <= alpha ? 'upperbound' : 'exact',
        pv: [name, ...line.map(next => XQ.square(Math.floor(next / 90)) + XQ.square(next % 90))].slice(0, 20) };
      this.looked.set(name, found);
      return found;
    }
    reaches(name, goal, depth = DEPTH) { return this.look(name, depth, goal - 1, goal).score >= goal; }
    // The best of these moves with its exact score, then the moves that are as good. All of them reach `goal`.
    answers(names, goal) {
      const asGood = score => score >= MATE_LINE ? score : Math.max(goal, shifted(score, -SAME));
      let best = this.look(names[0]), others = [];
      for (const name of names.slice(1)) {
        if (!this.reaches(name, asGood(best.score))) continue;
        const line = best.score < MATE - 1 && this.reaches(name, best.score + 1) ? this.look(name, DEPTH, best.score) : null;
        if (line?.score > best.score) { others.push(best.move); best = line; } else others.push(name);
      }
      others = others.filter(name => this.reaches(name, asGood(best.score)));  // the best one may have changed since
      return [best, ...others.map(name => this.looked.get(name)).sort(byScore)];
    }
  }

  const asLine = (line, answer) => {
    const mate = Math.abs(line.score) >= MATE_LINE;
    return { ...line, answer, score: mate ? Math.sign(line.score) * Math.ceil((MATE - Math.abs(line.score)) / 2) : line.score, score_type: mate ? 'mate' : 'heuristic_cp' };
  };

  /* Returns { bestMove, ranked, depth, nodes, complete }. options.selected is the move played in the game.
   * ranked starts with the answers: the best move found and those as good as it, or the move played when no other one
   * was clearly better. Then come the move played and all other moves, each with the bound that ruled it out.
   * When time runs out nothing is ranked: complete is false. */
  function analyze(position, options = {}) {
    const pos = typeof position === 'string' ? XQ.Position.fromFen(position) : position, selected = options.selected;
    const search = new Search(pos, now() + (Number.isFinite(options.maxMs) ? Math.max(0, options.maxMs) : 5000));
    const legal = pos.legalMoves();
    if (!legal.length) return { bestMove: null, ranked: [], depth: 0, nodes: 0, complete: true };
    let played, answers;
    try {
      search.count();
      if (!legal.includes(selected)) throw new Error('Nước đi không hợp lệ.');
      for (let depth = 1; depth <= DEPTH; depth++) played = search.look(selected, depth);  // short searches speed up the long one
      const goal = clearlyBetter(played.score), better = legal.filter(move => move !== selected && search.reaches(move, goal));
      answers = better.length ? search.answers(better.map(move => search.looked.get(move)).sort(byScore).map(line => line.move), goal) : [played];
      if (answers[0].score < goal) answers = [played];
      if (answers[0] !== played) {
        // The second look, at the move played and at the best one. When a mate shows only now, only a mate is as good.
        played = search.look(selected, DEPTH + 1);
        const best = search.look(answers[0].move, DEPTH + 1);
        if (best.score < clearlyBetter(played.score)) answers = [played];
        else answers = [best, ...answers.slice(1).filter(line => best.score < MATE_LINE || search.reaches(line.move, best.score, DEPTH + 1))];
      }
    } catch (error) {
      if (error !== TIMEOUT) throw error;
      return { bestMove: null, ranked: [], depth: 0, nodes: search.nodes, complete: false };
    }
    if (answers[0] !== played) search.looked.delete(selected);
    for (const line of answers) search.looked.delete(line.move);
    const others = [...(answers[0] === played ? [] : [played]), ...[...search.looked.values()].sort(byScore)];
    return { bestMove: answers[0].move, ranked: [...answers.map(line => asLine(line, true)), ...others.map(line => asLine(line, false))], depth: answers[0] === played ? DEPTH : DEPTH + 1, nodes: search.nodes, complete: true };
  }

  /* The best `count` moves of a position with their exact scores, for a reader who asks for them after answering.
   * One half-move deeper each time, until options.depth (else DEPTH + 1) or the end of the time; the last finished depth is the answer.
   * options.selected is judged at the same depth, also when it is not among the best. */
  function lines(position, options = {}) {
    const pos = typeof position === 'string' ? XQ.Position.fromFen(position) : position, count = options.count || 3, selected = options.selected || null;
    const search = new Search(pos, now() + (Number.isFinite(options.maxMs) ? Math.max(0, options.maxMs) : 2500));
    let names = pos.legalMoves(), done = null;
    if (selected && !names.includes(selected)) throw new Error('Nước đi không hợp lệ.');
    try {
      for (let depth = 1; names.length && depth <= (options.depth || DEPTH + 1); depth++) {
        let best = [];
        for (const name of names) {
          const floor = best.length < count ? -ILLEGAL : best[count - 1].score, line = search.look(name, depth, floor);
          if (line.score > floor) best = [...best, line].sort(byScore).slice(0, count);
        }
        const own = !selected ? null : best.find(line => line.move === selected) || search.look(selected, depth);
        done = { best, own, depth };
        names = [...best.map(line => line.move), ...names.filter(name => !best.some(line => line.move === name))];
      }
    } catch (error) { if (error !== TIMEOUT) throw error; }
    return { lines: done ? done.best.map(line => asLine(line, true)) : [], selected: done?.own ? asLine(done.own, false) : null, depth: done?.depth || 0, nodes: search.nodes, complete: !!done };
  }

  return Object.freeze({ analyze, lines, chance, BETTER, SAME });
});
