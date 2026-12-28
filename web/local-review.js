/* On-device review of a finished game, for learners without an account.
 * It tries every legal move and follows captures until nothing is left to take. The move played and every move
 * offered as an answer are then checked again with checks included, for both sides. That shows what costs
 * beginners their games: a piece left to be taken, a free capture missed, a mate missed or allowed.
 * Every move comes from XQ.Position: this module has no move rules of its own (docs/PROJECT.md, section 3).
 * It does not see quiet plans, so it never claims the best move. Not Pikafish. */
(function (root, factory) {
  'use strict';
  const rules = typeof module !== 'undefined' && module.exports ? require('./xiangqi.js') : root.XQ;
  const api = factory(rules);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CCLocalReview = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (XQ) {
  'use strict';
  const MATE = 100000, MATE_LINE = 90000;
  const MAX_PLY = 12;     // captures are followed at most this far
  const EVADE_PLY = 6;    // up to here a side in check may answer with any legal move
  const CHECKS_PLY = 4;   // the second look also tries checks up to here: enough for a mate in two
  const SAME = 35;        // moves this close to the best one count as equally good, as in analyzeGame
  const FLAG = 180;       // an Advisor or an Elephant: smaller losses were too often wrong when Pikafish judged them
  const TIMEOUT = {};
  const now = () => typeof performance !== 'undefined' ? performance.now() : Date.now();
  const value = piece => XQ.VALUES[piece.toLowerCase()] || 0;

  // Has the side to move no legal move at all? Checkmate or not, that side has lost.
  function stuck(pos) {
    for (let src = 0; src < 90; src++) {
      const piece = pos.board[src];
      if (piece === '.' || XQ.side(piece) !== pos.turn) continue;
      for (const dst of pos.targets(src)) if (!pos.afterUnchecked(XQ.square(src) + XQ.square(dst)).inCheck(pos.turn)) return false;
    }
    return true;
  }

  // Legal captures, the most valuable piece first and the cheapest attacker first; then checks when asked for.
  function forcing(pos, withChecks) {
    const found = [];
    pos.board.forEach((piece, src) => {
      if (piece === '.' || XQ.side(piece) !== pos.turn) return;
      for (const dst of pos.targets(src)) {
        const taken = pos.board[dst], captures = taken !== '.' && taken.toLowerCase() !== 'k';
        if (!captures && !withChecks) continue;
        const move = XQ.square(src) + XQ.square(dst), next = pos.afterUnchecked(move);
        if ((captures || next.inCheck()) && !next.inCheck(pos.turn)) found.push({ move, next, order: captures ? value(taken) * 16 - value(piece) : -1e6 });
      }
    });
    return found.sort((a, b) => b.order - a.order || (a.move < b.move ? -1 : 1));
  }

  // The value for the side to move once every worthwhile capture (and check) has been played. The side to move
  // may always stop, except in check, where it must answer.
  function settle(pos, alpha, beta, ply, deadline, checks) {
    if (now() >= deadline) throw TIMEOUT;
    const checked = ply < EVADE_PLY && pos.inCheck();
    let best = checked ? -MATE + ply : XQ.evaluate(pos), pv = [];
    if (ply >= MAX_PLY || (!checked && best >= beta)) return { score: best, pv };
    alpha = Math.max(alpha, best);
    const replies = checked ? pos.legalMoves().map(move => ({ move, next: pos.afterUnchecked(move) })) : forcing(pos, checks && ply <= CHECKS_PLY);
    for (const { move, next } of replies) {
      const child = settle(next, -beta, -alpha, ply + 1, deadline, checks), score = -child.score;
      if (score > best) { best = score; pv = [move, ...child.pv]; }
      alpha = Math.max(alpha, score);
      if (alpha >= beta) break;
    }
    return { score: best, pv };
  }

  // Between moves that keep the same material, prefer the one that leaves more points to move to.
  function freedom(pos, side) {
    let total = 0;
    pos.board.forEach((piece, i) => { if (piece !== '.') total += XQ.side(piece) === side ? pos.targets(i).length : -pos.targets(i).length; });
    return total;
  }
  const byWorth = (a, b) => b.score - a.score || b.freedom - a.freedom || (a.move < b.move ? -1 : 1);
  const asLine = line => {
    const mate = Math.abs(line.score) >= MATE_LINE;
    return { move: line.move, pv: line.pv, score: mate ? Math.sign(line.score) * Math.ceil(line.pv.length / 2) : line.score, score_type: mate ? 'mate' : 'heuristic_cp' };
  };

  /* Returns { bestMove, ranked, depth, complete }. ranked holds { move, score, score_type, pv }, best first.
   * options.selected: the move played in the game. When time runs out nothing is ranked: complete is false. */
  function analyze(position, options = {}) {
    const pos = typeof position === 'string' ? XQ.Position.fromFen(position) : position, selected = options.selected || null;
    const deadline = now() + (Number.isFinite(options.maxMs) ? Math.max(0, options.maxMs) : 1500);
    const empty = { bestMove: null, ranked: [], depth: 0, complete: false };
    const lines = [];
    // The second look, once per line. A score below `floor` is not worked out exactly.
    const check = (line, floor = -MATE) => {
      if (line.checked) return;
      line.checked = true;
      const next = pos.afterUnchecked(line.move), child = settle(next, -MATE, -floor, 1, deadline, true);
      line.score = -child.score; line.pv = [line.move, ...child.pv];
      if (line.score > -MATE_LINE) for (const reply of next.legalMoves()) {
        if (now() >= deadline) throw TIMEOUT;
        if (stuck(next.afterUnchecked(reply))) { line.score = -MATE + 2; line.pv = [line.move, reply]; break; }
      }
    };
    try {
      for (const move of pos.legalMoves()) {
        const next = pos.afterUnchecked(move);
        if (stuck(next)) { lines.push({ move, pv: [move], score: MATE - 1, freedom: 0, checked: true }); continue; }
        const child = settle(next, -MATE, MATE, 1, deadline, false);
        lines.push({ move, pv: [move, ...child.pv], score: -child.score, freedom: freedom(next, pos.turn), checked: false });
      }
      if (!lines.length) return { ...empty, complete: true };
      const played = lines.find(line => line.move === selected);
      if (played) check(played);
      lines.sort(byWorth);
      while (!lines[0].checked) { check(lines[0]); lines.sort(byWorth); }
      if (played && lines[0].score - played.score >= FLAG) {
        for (const line of lines.filter(line => lines[0].score - line.score <= SAME)) check(line, lines[0].score - SAME - 1);
        lines.sort(byWorth);
      }
    } catch (error) { if (error !== TIMEOUT) throw error; return empty; }
    return { bestMove: lines[0].move, ranked: lines.map(asLine), depth: 1, complete: true };
  }

  return Object.freeze({ analyze, SAME, FLAG });
});
