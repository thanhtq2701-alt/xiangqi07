/* The opponent on this device, for a learner without an account.
 * In the opening it plays the moves of the opening tree (opening-tree-data.js). After that it looks at each of its own
 * moves and then only at captures, until nothing is left to take (CCLocalReview.lines): it takes what is free and does
 * not put a piece where it is simply taken, but it makes no plans and misses anything that needs a quiet move first.
 * Among moves that are about as good it picks at random; it likes to bring out pieces that are still at home, and it
 * avoids a position that was already on the board in this game. Not Pikafish and not rated. */
(function (root, factory) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const api = node ? factory(require('./xiangqi.js'), require('./local-review.js'), require('./opening-tree.js')) : factory(root.XQ, root.CCLocalReview, root.CCTree);
  if (node) module.exports = api;
  root.CCGuestBot = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (XQ, Review, Tree) {
  'use strict';
  const CLOSE = 30;       // moves this many points below the best one count as about as good
  const OPENING = 24;     // half-moves in which pieces at home are brought out first
  const DEVELOPING = 'rhea';

  // The same position with left and right exchanged: the opening tree holds one side only.
  const mirrored = text => text.replace(/[a-i](?=[0-9])/g, file => String.fromCharCode(202 - file.charCodeAt(0)));
  const mirroredFen = fen => { const [board, ...rest] = fen.split(' '); return [board.split('/').map(rank => [...rank].reverse().join('')).join('/'), ...rest].join(' '); };

  // Position → the moves that follow it in the tree, for both sides; a move of several branches is there several times and
  // comes more often. Built for the first game that needs it.
  let tree = null;
  function known(fen) {
    if (!tree) {
      tree = new Map();
      for (const branch of Tree.BRANCHES) branch.moves.forEach((move, ply) => {
        const key = Tree.position(branch, ply).fen();
        tree.set(key, [...(tree.get(key) || []), move]);
      });
    }
    return [...(tree.get(fen) || []), ...(tree.get(mirroredFen(fen)) || []).map(mirrored)];
  }

  function pick(items, weight, random) {
    let left = random() * items.reduce((sum, item) => sum + weight(item), 0);
    return items.find(item => (left -= weight(item)) < 0) || items[items.length - 1];
  }

  /* One legal move for the side to move: { move, depth }, with depth 0 for a move from the opening tree.
   * history: the half-moves of this game so far, { move, before, after } each, as in state.games. */
  function choose(position, { history = [], depth = 1, maxMs = 400, random = Math.random } = {}) {
    const book = known(position.fen());
    if (book.length) return { move: pick(book, () => 1, random), depth: 0 };
    const lines = Review.lines(position, { count: 8, depth, maxMs }).lines;
    if (!lines.length) return { move: XQ.analyze(position, { depth: 1, maxMs }).bestMove, depth: 1 };  // a very slow device, or no legal move
    const seen = new Set(history.flatMap(({ before, after }) => [before, after]));
    const fresh = lines.filter(({ move }) => !seen.has(position.afterUnchecked(move).fen())), able = fresh.length ? fresh : lines, best = able[0];
    const good = best.score_type === 'mate' ? [best] : able.filter(line => line.score_type !== 'mate' && line.score >= best.score - CLOSE);
    const home = position.turn === 'w' ? '0' : '9', last = history.at(-2)?.move.slice(2);
    const weight = ({ move }) => {
      if (move.startsWith(last)) return 0.3;  // the piece that moved last time rests
      return history.length < OPENING && move[1] === home && DEVELOPING.includes(position.board[XQ.index(move.slice(0, 2))].toLowerCase()) ? 4 : 1;
    };
    return { move: pick(good, weight, random).move, depth };
  }

  return Object.freeze({ choose });
});
