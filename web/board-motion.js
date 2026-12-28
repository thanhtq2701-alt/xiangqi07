/* Pieces that slide to their new point, so a beginner can see what moved and what was taken; a new page fades in.
 * The page is rebuilt with innerHTML on every change, so this file compares the board that was shown before with the
 * one that is shown now (data-fen in app.js) and animates the difference. It never changes the position, and it adds
 * nothing when the reader asked the system for less motion. When a game ends, it brings the result into view. */
(function (root, factory) {
  'use strict';
  const rules = typeof module !== 'undefined' && module.exports ? require('./xiangqi.js') : root.XQ;
  const api = factory(root, rules);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CCMotion = api;
  if (root.document && typeof MutationObserver !== 'undefined') api.install();
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root, XQ) {
  'use strict';
  const BOT_PAUSE = 1000;   // the bot answers at once; the learner needs time to see their own move land
  const MAX_CHANGES = 4;    // two half-moves touch at most four points; more means another position, not a move

  function boardOf(fen) {
    const board = [];
    for (const row of fen.split(' ')[0].split('/')) for (const c of row) { if (/[1-9]/.test(c)) for (let i = 0; i < Number(c); i++) board.push('.'); else board.push(c); }
    return board.length === 90 ? board : null;
  }
  /* Which pieces go where between two positions: { moves:[{piece, from, to}], taken:[{piece, at}] }, or null when the
   * change is not one or two half-moves (a new puzzle, a jump in the record). Works backwards too: stepping back. */
  function plan(before, after) {
    if (!before || !after || before === after) return null;
    const a = boardOf(before), b = boardOf(after);
    if (!a || !b) return null;
    const changed = a.map((piece, i) => i).filter(i => a[i] !== b[i]);
    if (!changed.length || changed.length > MAX_CHANGES) return null;
    const left = changed.filter(i => a[i] !== '.'), moves = [], used = new Set();
    for (const to of changed) {
      if (b[to] === '.') continue;
      const near = left.filter(from => from !== to && a[from] === b[to] && !used.has(from));
      if (!near.length) continue;
      const from = near.length > 1 ? near.find(x => legal(before, x, to)) ?? near[0] : near[0];
      used.add(from); moves.push({piece:b[to], from, to});
    }
    if (!moves.length) return null;
    return {moves, taken:left.filter(i => !used.has(i)).map(at => ({piece:a[at], at}))};
  }
  function legal(fen, from, to) { try { return XQ.Position.fromFen(fen).targets(from).includes(to); } catch { return false; } }
  // Long slides take a little more time, never so much that the game feels slow.
  function duration(from, to) { return Math.min(560, 260 + 42 * Math.hypot(from % 9 - to % 9, Math.floor(from / 9) - Math.floor(to / 9))); }

  let installed = false, shown = new Map(), page = null, over = false;
  const still = () => !!root.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const now = () => root.performance.now();
  function animate(board, item, elapsed) {
    const flip = board.dataset.flip === '1', cell = i => { const j = flip ? 89 - i : i; return [j % 9, Math.floor(j / 9)]; };
    const width = board.clientWidth / 9, height = board.clientHeight / 10;
    for (const {from, to} of item.plan.moves) {
      const square = board.querySelector(`[data-square="${XQ.square(to)}"]`), piece = square?.querySelector('.piece'), time = duration(from, to);
      if (!piece || elapsed >= time) continue;
      const [fx, fy] = cell(from), [tx, ty] = cell(to), dx = (fx - tx) * width, dy = (fy - ty) * height;
      square.classList.add('moving');
      const slide = piece.animate([{transform:`translate(${dx}px,${dy}px) scale(1.1)`}, {transform:`translate(${dx * .06}px,${dy * .06}px) scale(1.1)`, offset:.82}, {transform:'translate(0,0) scale(1)'}], {duration:time, easing:'cubic-bezier(.3,.05,.2,1)'});
      slide.currentTime = elapsed;
      slide.onfinish = slide.oncancel = () => square.classList.remove('moving');
    }
    for (const {piece, at} of item.plan.taken) {
      // The captured piece stays until the other one arrives, then fades.
      const square = board.querySelector(`[data-square="${XQ.square(at)}"]`), arrival = item.plan.moves.find(move => move.to === at), time = arrival ? duration(arrival.from, at) : 240;
      if (!square || elapsed >= time + 160) continue;
      const ghost = root.document.createElement('span'), style = square.closest('.board').querySelector('.piece')?.className.match(/\b(?:han|vi|icon)\b/)?.[0] || 'han';
      ghost.className = 'piece-ghost'; ghost.setAttribute('aria-hidden', 'true'); ghost.dataset.noTranslate = '';
      ghost.innerHTML = `<span class="piece${piece === piece.toUpperCase() ? ' red' : ''} ${style}">${root.CCPieces?.face(piece, style, root.CCV6UI?.language?.() === 'en') ?? ''}</span>`;
      square.prepend(ghost);
      const fade = ghost.animate([{opacity:1, transform:'scale(1)'}, {opacity:1, transform:'scale(1)', offset:time / (time + 160) * .82}, {opacity:0, transform:'scale(.7)'}], {duration:time + 160, fill:'forwards'});
      fade.currentTime = elapsed; fade.onfinish = fade.oncancel = () => ghost.remove();
    }
  }
  // A game ends where the board or "give up" is, and its result stands at the top of the page: bring it into view once,
  // after the last move was seen. A finished game that is opened later starts at the top anyway.
  function showResult(main, opened, moved) {
    const before = over, here = root.location.hash;
    over = !!main.querySelector('.game-result');
    if (!over || before || opened) return;
    root.setTimeout(() => {
      const card = root.location.hash === here && main.querySelector('.game-result'); if (!card) return;
      const box = card.getBoundingClientRect(), edge = bar => root.document.querySelector(bar)?.offsetHeight || 0;
      if (box.top < edge('.site-header') || box.bottom > root.innerHeight - edge('.mobile-nav')) card.scrollIntoView({block:'start', behavior:still() ? 'auto' : 'smooth'});
    }, moved ? BOT_PAUSE : 0);
  }
  // Runs after the page changed and before it is painted, so nothing flickers.
  function update() {
    const here = root.location.hash, main = root.document.getElementById('main');
    if (!main) return;
    const opened = page !== here; let moved = false;
    if (opened) { if (page !== null && !still()) main.animate([{opacity:0}, {opacity:1}], {duration:220, easing:'ease-out'}); page = here; shown = new Map(); }
    const next = new Map();
    main.querySelectorAll('.board[data-fen]').forEach((board, index) => {
      const fen = board.dataset.fen, old = shown.get(index);
      if (old?.board === board) { next.set(index, old); return; }
      const item = {board, fen, plan:null, start:0};
      if (old && old.fen !== fen) { item.plan = still() ? null : plan(old.fen, fen); item.start = now(); }
      // The same position drawn again (a save, a poll, the bot starting to think): the slide goes on where it was.
      else if (old?.plan) { item.plan = old.plan; item.start = old.start; }
      if (item.plan) { const elapsed = now() - item.start; if (elapsed < 900) { animate(board, item, elapsed); moved = true; } else item.plan = null; }
      next.set(index, item);
    });
    shown = next;
    showResult(main, opened, moved);
  }
  function install() {
    const main = root.document.getElementById('main');
    if (installed || !main) return;
    installed = true;
    new MutationObserver(update).observe(main, {childList:true, subtree:true});
    update();
  }
  // Resolves when the bot may show its move: BOT_PAUSE after it started to think.
  function botTurn(started) { return new Promise(done => root.setTimeout(done, Math.max(0, BOT_PAUSE - (Date.now() - started)))); }
  return {plan, duration, install, botTurn, BOT_PAUSE};
});
