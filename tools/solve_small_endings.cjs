/* Solves a small ending completely with the rules of the app: every position of the two Generals and a few pieces, worked
 * backwards from the positions where Black has no legal move (mated or not, that side loses). No engine and no estimate.
 * The numbers on the public page about endings (ENDINGS in tools/public_articles.cjs) come from here. Run on a computer:
 *   node tools/solve_small_endings.cjs "P|" "H|a"     red pieces | black pieces, letters as in web/xiangqi.js
 * One attacker against a bare General takes seconds, one defender more takes about a minute.
 * tools/test_public_pages.cjs solves the two quick ones again. Repeated positions count as no win. */
'use strict';
const path = require('node:path');
const XQ = require(path.join(__dirname, '..', 'web', 'xiangqi.js'));
const PALACE = {K:[66,67,68,75,76,77,84,85,86], k:[3,4,5,12,13,14,21,22,23]}, EVERYWHERE = [...Array(90).keys()];
const SPOTS = {A:[66,68,76,84,86], a:[3,5,13,21,23], E:[47,51,63,67,71,83,87], e:[2,6,18,22,26,38,42], P:EVERYWHERE.filter(i => i < 45 || i < 63 && i % 9 % 2 === 0)};
const ATTACKERS = 'RHCP', key = pos => pos.board.join('') + pos.turn, solved = new Map();

// {positions, won, longest, all}: positions with Red to move, how many Red wins by force, the most moves a win can need,
// and for each position the number of half-moves until Black has no legal move, plus one (0: no forced win).
function solve(red, black = '') {
  const name = red + '|' + black; if (solved.has(name)) return solved.get(name);
  const pieces = red + black, states = new Map(), info = [];
  const place = (n, board, from) => {
    if (n === pieces.length) { for (const turn of 'wb') { let pos; try { pos = XQ.Position.fromFen(new XQ.Position([...board], turn).fen()); } catch { continue; } states.set(key(pos), info.length); info.push({pos, red:turn === 'w', win:0, back:[], left:0, slowest:0}); } return; }
    const spots = SPOTS[pieces[n]] || EVERYWHERE;
    for (let i = n && pieces[n - 1] === pieces[n] ? from + 1 : 0; i < spots.length; i++) if (board[spots[i]] === '.') { board[spots[i]] = pieces[n]; place(n + 1, board, i); board[spots[i]] = '.'; }
  };
  for (const K of PALACE.K) for (const k of PALACE.k) { const board = Array(90).fill('.'); board[K] = 'K'; board[k] = 'k'; place(0, board, -1); }
  // A capture leads to a smaller ending. Without an attacker Red cannot win.
  const smaller = pos => { const left = side => pieces.split('').reduce(({text, board}, piece) => { const at = board.indexOf(piece); if (side.includes(piece) && at >= 0) { board[at] = '.'; return {text:text + piece, board}; } return {text, board}; }, {text:'', board:[...pos.board]}).text;
    const r = left(red), b = left(black); if (![...r].some(piece => ATTACKERS.includes(piece))) return 0; const other = solve(r, b); return other.all.get(key(pos)) || 0; };
  const queue = [], add = (i, win) => (queue[win] ||= []).push(i);
  info.forEach((state, i) => {
    const moves = state.pos.legalMoves(); if (!moves.length) { if (!state.red) add(i, 1); return; }
    let quickest = 0;
    for (const move of moves) { const next = state.pos.play(move), at = states.get(key(next)); if (at !== undefined) { info[at].back.push(i); state.left++; continue; }
      const win = smaller(next); if (state.red) { if (win && (!quickest || win < quickest)) quickest = win; } else if (win) state.slowest = Math.max(state.slowest, win); else state.left = Infinity; }
    if (state.red && quickest) add(i, quickest + 1); if (!state.red && state.left === 0) add(i, state.slowest + 1);
  });
  for (let win = 1; win < queue.length; win++) for (const i of queue[win] || []) { const state = info[i]; if (state.win) continue; state.win = win;
    for (const j of state.back) { const before = info[j]; if (before.win) continue; if (before.red) add(j, win + 1); else { before.slowest = Math.max(before.slowest, win); if (--before.left === 0) add(j, before.slowest + 1); } } }
  const reds = info.filter(state => state.red), won = reds.filter(state => state.win);
  const result = {positions:reds.length, won:won.length, longest:won.reduce((most, state) => Math.max(most, state.win / 2), 0), all:new Map(info.map(state => [key(state.pos), state.win]))};
  solved.set(name, result); return result;
}
module.exports = {solve, key};
if (require.main === module) for (const name of process.argv.slice(2)) { const [red, black] = name.split('|'), {positions, won, longest} = solve(red, black); console.log(name, JSON.stringify({positions, won, longest})); }
