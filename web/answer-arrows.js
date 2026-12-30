/* Arrows as answers. Before the solution a learner may point on the board instead of writing: two taps draw an arrow and
 * write one short sentence into the answer that is open. The sentence is all that is saved; the arrows on the board are
 * read back from it, so an answer keeps its form and an edited sentence takes its arrow with it.
 * An arrow is the learner's own idea. The rules decide where a piece can go; nothing here says whether the idea is good. */
(function (root, factory) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const api = factory(root, node ? require('./xiangqi.js') : root.XQ, node ? require('./game-tools.js') : root.CC, node ? require('./lesson-steps.js') : root.CCSteps);
  if (node) module.exports = api;
  root.CCArrows = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root, XQ, tools, Steps) {
  'use strict';
  const NAMES = {k:'Tướng',a:'Sĩ',e:'Tượng',r:'Xe',h:'Mã',c:'Pháo',p:'Tốt'}, LIMIT = 1500, HOW = 'Bấm một quân của bên nào cũng được, rồi bấm nơi nó tới';
  const html = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const english = text => root.CCV6UI?.t?.(text, 'en') || text;
  const inEnglish = () => typeof document !== 'undefined' && document.documentElement?.lang === 'en';

  // Where the piece on this square may go, whoever is to move: its legal moves, and the enemy General it attacks.
  function goals(pos, from) {
    const src = XQ.index(from), piece = pos.board[src]; if (piece === '.') return [];
    const own = XQ.side(piece) === pos.turn ? pos : new XQ.Position(pos.board, XQ.side(piece));
    const general = pos.targets(src).filter(to => pos.board[to].toLowerCase() === 'k').map(XQ.square);
    return [...own.legalMoves().filter(move => move.startsWith(from)).map(move => move.slice(2)), ...general];
  }
  // "Xe Đen ăn Mã (X1.5)": which piece, what it does there, and the move as a game record writes it.
  function words(pos, move) {
    const [from, to] = XQ.parseMove(move), piece = pos.board[from], taken = pos.board[to];
    return `${NAMES[piece.toLowerCase()]} ${XQ.side(piece) === 'w' ? 'Đỏ' : 'Đen'} ${taken === '.' ? 'tới ô trống' : taken.toLowerCase() === 'k' ? 'chiếu Tướng' : 'ăn ' + NAMES[taken.toLowerCase()]} (${tools.notateReach(pos, move)})`;
  }
  const said = (answer, text) => [text, english(text)].find(form => String(answer || '').includes(form)) || null;
  // The arrows an answer speaks of, in the order of the board.
  function read(pos, answer) {
    if (!/\([^()]+\)/.test(String(answer || ''))) return [];
    return pos.board.flatMap((piece, i) => piece === '.' ? [] : goals(pos, XQ.square(i)).map(to => XQ.square(i) + to)).filter(move => said(answer, words(pos, move)));
  }
  // Draw an arrow into an answer, or take it out when it is there already. Null when the answer has no room left.
  function change(pos, answer, move) {
    const text = words(pos, move), next = Steps.toggle(answer, said(answer, text) || (inEnglish() ? english(text) : text));
    return next.length > LIMIT ? null : next;
  }

  // ---- Drawing: which answer is being drawn into, and the piece tapped first ----
  let drawing = null, first = null;
  const active = key => key !== null && drawing === key;
  function start(key) { drawing = active(key) ? null : key; first = null; }
  function drop() { first = null; }
  // One tap on the board. {answer} when an arrow was drawn or removed, {message} when the tap could not be used.
  function tap(pos, square, answer) {
    const piece = pos.board[XQ.index(square)];
    if (first === square) { first = null; return {}; }
    if (first && goals(pos, first).includes(square)) {
      const next = change(pos, answer, first + square); first = null;
      return next === null ? {message:'Câu trả lời đã dài. Hãy bớt chữ trước khi vẽ thêm.'} : {answer:next};
    }
    if (piece !== '.') { first = square; return {}; }
    return {message:first ? 'Quân này không tới được ô đó.' : 'Hãy bấm một quân trước, của bên nào cũng được.'};
  }
  // What the board shows for the answer that is open.
  function board(key, pos, answer, {showTargets = true} = {}) {
    const arrows = read(pos, answer);
    if (!active(key)) return {arrows};
    return {arrows, chosen:first, points:first && showTargets ? goals(pos, first) : [], said:arrows.length ? `Đã vẽ ${arrows.length} mũi tên` : HOW};
  }
  // The button under the quick answers, and every arrow drawn with a way to take it out. attr(kind, value): the
  // attributes that make a button of the page.
  function tool(key, pos, answer, attr) {
    const on = active(key), arrows = read(pos, answer);
    return `<div class="arrow-tool"><button type="button" class="secondary" ${attr('draw', '')} aria-pressed="${on}"><span aria-hidden="true">↗ </span><span>${on ? 'Vẽ xong' : 'Vẽ mũi tên trên bàn cờ'}</span></button>${on ? `<p class="arrow-hint subtle">${HOW}</p>` : ''}${arrows.length ? `<ul class="arrow-list" aria-label="Mũi tên đã vẽ">${arrows.map(move => `<li><button type="button" ${attr('erase', move)}><span class="sr-only">Bỏ mũi tên:</span> <span>${html(words(pos, move))}</span><span aria-hidden="true"> ×</span></button></li>`).join('')}</ul>` : ''}</div>`;
  }
  // The arrows themselves, from edge to edge of the two points; place(square) gives the middle, [x, y]. Several arrows
  // each keep a little to their own right, so that two on the same line stay two.
  function draw(arrows, place) {
    if (!arrows?.length) return '';
    const lines = arrows.map(move => {
      const [x, y] = place(move.slice(0, 2)), [u, v] = place(move.slice(2)), long = Math.hypot(u - x, v - y) || 1, aside = arrows.length > 1 ? 6 / long : 0;
      const at = d => `${(x + (u - x) * d / long - (v - y) * aside).toFixed(1)} ${(y + (v - y) * d / long + (u - x) * aside).toFixed(1)}`;
      return `<path d="M${at(18)}L${at(long - 25)}"`;
    });
    return `<svg class="board-overlay drawn" viewBox="0 0 450 500" aria-hidden="true"><defs><marker id="drawn-arrow" markerWidth="4" markerHeight="4" refX="2.4" refY="2" orient="auto"><path class="head" d="M0 0L4 2L0 4Z"/></marker></defs>${lines.map(line => line + ' class="halo"/>').join('')}${lines.map(line => line + ' class="line" marker-end="url(#drawn-arrow)"/>').join('')}</svg>`;
  }
  return Object.freeze({goals, words, read, change, active, start, drop, tap, board, tool, draw});
});
