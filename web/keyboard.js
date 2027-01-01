/* Keyboard, screen readers and presses. The page is rebuilt with innerHTML on every change, so the place of the keyboard was
 * lost and nothing told a blind reader what the engine had played. This file puts the keyboard back on the same control, makes
 * a board one Tab stop, says what changed, and keeps a press from getting lost. It only reads what the page already shows.
 * Loaded last, so it wraps the finished render. */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CCKeyboard = api;
  if (typeof document !== 'undefined' && typeof render === 'function') api.install();
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const CONTROLS = 'button,a[href],input,select,summary', TYPING = /^(text|search|password|number|email|url|)$/;
  const clean = text => String(text ?? '').replace(/\s+/g, ' ').trim();

  // ---- The same control in the page before and after ----
  // exact: with its value; loose: without it, for a switch whose value turns over when it is pressed.
  function keys(control) {
    const tag = control.tagName, read = name => control.getAttribute(name);
    if (read('data-square')) return {exact:'square ' + read('data-square'), loose:null};
    const marks = control.getAttributeNames().filter(name => name.startsWith('data-') && !['data-value', 'data-name', 'data-letter'].includes(name)).sort().map(name => name + '=' + read(name));
    for (const name of ['id', 'name', 'href']) if (read(name)) marks.push(name + '=' + read(name));
    // A heading of a folded section or a plain submit button has nothing but its words.
    if (!marks.length) return {exact:tag + ' ' + clean(control.textContent), loose:null};
    const loose = tag + ' ' + marks.join(' '), value = read('data-value') ?? (tag === 'INPUT' ? read('value') : null);
    return {exact:value === null ? loose : loose + ' value=' + value, loose:value === null ? null : loose};
  }
  // Where the keyboard stands: which control, and the how-manieth of its kind.
  function place(control, controls) {
    if (control.tagName === 'TEXTAREA' || control.tagName === 'INPUT' && TYPING.test(control.getAttribute('type') || '')) return null;
    const own = keys(control), same = controls.filter(item => keys(item).exact === own.exact);
    return {...own, nth:Math.max(0, same.indexOf(control))};
  }
  function find(wanted, controls) {
    const exact = controls.filter(item => keys(item).exact === wanted.exact);
    if (exact.length) return exact[Math.min(wanted.nth, exact.length - 1)];
    const loose = wanted.loose ? controls.filter(item => { const key = keys(item); return (key.loose || key.exact) === wanted.loose; }) : [];
    return loose.length === 1 ? loose[0] : null;
  }

  // ---- What is new on the page, in the page's own words ----
  function changes(before, now) {
    if (!before || before.language !== now.language) return '';
    return ['board', 'result', 'turn', 'status', 'card'].filter(part => now[part] && now[part] !== before[part]).map(part => now[part])
      .filter((text, i, all) => all.indexOf(text) === i).join(' ');
  }

  const NOWHERE = {exact:'', loose:null, nth:0};   // on the board or the card itself, not on a control
  let installed = false, shown = null, heard = null, waiting = null, square = null;
  const main = () => document.getElementById('main');
  const controls = () => ['#page-tabs', '#main'].flatMap(area => [...(document.querySelector(area)?.querySelectorAll(CONTROLS) || [])]);
  const text = selector => [...(main()?.querySelectorAll(selector) || [])].map(item => clean(item.textContent)).filter(Boolean).join(' ');
  function listen(before) {
    const caption = main()?.querySelector('.board-caption > span:nth-child(2)'), card = main()?.querySelector('.step-card');
    // While a piece is chosen the line under the board describes that piece; the square itself already says so.
    const board = !caption ? '' : caption.querySelector('b') ? before?.board || '' : clean(caption.textContent);
    return {language:document.documentElement.lang, board, result:text('.game-result h2'), turn:text('.game-panel > h2'), status:text('[role="status"],[role="alert"]'),
      card:card ? [...card.querySelectorAll('h2,h3,h4,legend,p:not(.step-count)')].filter(item => item.offsetParent !== null).map(item => clean(item.textContent)).filter(Boolean).join(' ').slice(0, 400) : ''};
  }
  function say(words) {
    const region = document.getElementById('said');
    // The same words twice in a row are still news: a space at the end makes the region change.
    if (region && words) region.textContent = region.textContent === words ? words + '\u00a0' : words;
  }

  // ---- One Tab stop for a board; the arrow keys walk over it (app.js) ----
  function tabStop(board, stop) { for (const item of board.querySelectorAll('[data-square]')) item.setAttribute('tabindex', item === stop ? '0' : '-1'); }
  function boards() {
    for (const board of main()?.querySelectorAll('.board') || []) {
      const squares = [...board.querySelectorAll('[data-square]:not(:disabled)')]; if (!squares.length) continue;
      // Where the reader was, else the chosen piece, else the General's point at the bottom.
      const own = board.dataset.flip === '1' ? 'e9' : 'e0', named = name => squares.find(item => item.dataset.square === name);
      tabStop(board, square && named(square) || squares.find(item => item.classList.contains('selected')) || named(own) || squares[0]);
      board.setAttribute('aria-describedby', 'board-help');
    }
  }

  function putBack(wanted) {
    const target = find(wanted, controls()), board = target?.closest('.board');
    waiting = null;
    if (target && !target.disabled) return target.focus({preventScroll:true});
    // The board does not take moves while the engine thinks: the keyboard waits on the board and returns to its square.
    const rest = board || main()?.querySelector('.step-card') || main(); if (!rest) return;
    if (target) waiting = wanted;
    if (!rest.hasAttribute('tabindex')) rest.setAttribute('tabindex', '-1');
    rest.focus({preventScroll:true});
  }
  // ---- A browser forgets a click when its control is built again between press and release ----
  // So a redraw that comes in the middle of a press waits for the release, but not longer than HOLD.
  const HOLD = 3000; let down = 0, later = 0;
  function release() { down = 0; if (later) { clearTimeout(later); later = setTimeout(() => render(), 30); } }
  function install() {
    if (installed) return; installed = true;
    const base = render;
    render = function keyboardRender() {
      clearTimeout(later); later = 0;
      const wait = down && down + HOLD - Date.now(); if (wait > 0) { later = setTimeout(() => render(), wait); return; }
      const page = root.location.hash, same = page === shown, active = document.activeElement;
      const inside = same && active && active !== document.body && active.closest?.('#main,#page-tabs');
      const wanted = !inside ? null : active.matches('.board,.step-card,#main') ? waiting || NOWHERE : active.matches(CONTROLS) ? place(active, controls()) : null;
      if (!same) { square = null; waiting = null; }
      base();
      shown = page; boards();
      const now = document.activeElement;
      if (wanted && (!now || now === document.body)) putBack(wanted);
      const news = listen(same ? heard : null);
      if (same) say(changes(heard, news));
      heard = news;
    };
    document.addEventListener('pointerdown', event => { down = event.target.closest?.('button,a[href],summary,label') ? Date.now() : 0; }, true);
    for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, release, true);
    document.addEventListener('focusin', event => {
      const item = event.target.closest?.('#main [data-square]'); if (!item) return;
      square = item.dataset.square; tabStop(item.closest('.board'), item);
    });
    boards();
  }
  return {install, keys, place, find, changes};
});
