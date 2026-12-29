/* What to practice next, from what is already saved: one exercise for today, and the mistakes that come back from game
 * to game. It counts reviewed games and names a mistake the way its explanation does (lesson-steps.js); it does not
 * grade the learner, and it saves nothing. */
(function (root, factory) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const api = factory(root, node ? require('./lesson-steps.js') : root.CCSteps);
  if (node) module.exports = api;
  root.CCPractice = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root, S) {
  'use strict';
  const DAY = 86400000, GAMES = 10;
  const list = value => Array.isArray(value) ? value : [];
  const html = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dayOf = value => { const at = typeof value === 'number' ? value : Date.parse(value); return Number.isFinite(at) ? Math.floor((at + 7 * 3600000) / DAY) : null; };   // Vietnam time, like the week calendar (learning.js)

  // ---- One exercise a day ----
  // Every exercise gets a number from the day and its id, and the largest wins: the choice stays the same all day, also
  // when the list changes, and the next day is another draw.
  function draw(text) { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h = Math.imul(h ^ h >>> 15, 2246822507); return (h ^ h >>> 13) >>> 0; }
  const firstDone = attempts => attempts.map(a => dayOf(a?.completedAt)).filter(day => day !== null).reduce((a, b) => Math.min(a, b), Infinity);
  /* Newcomers get the basic exercises first, then short multi-move ones; whoever plays already starts there, and the hard
   * ones come last. An exercise finished on an earlier day is left out: spaced review brings it back, not this. */
  function daily({now = Date.now(), level = 'beginner', basics = [], lines = [], records = {}, lineAttempts = []}) {
    const today = dayOf(now), done = new Map(), finished = new Set();
    for (const p of basics) {
      const record = records[p.id], attempts = list(record?.attempts);
      done.set(p.id, firstDone(attempts.length ? attempts : [record]));
      if (attempts.some(a => dayOf(a?.completedAt) === today)) finished.add(p.id);
    }
    for (const a of list(lineAttempts)) if (a?.success === true) {
      const day = dayOf(a.completedAt); if (day === null) continue;
      done.set(a.puzzleId, Math.min(done.get(a.puzzleId) ?? Infinity, day));
      if (day === today) finished.add(a.puzzleId);
    }
    const line = difficulty => lines.filter(e => e.difficulty === difficulty).map(e => ({type:'line', item:e}));
    const groups = [level === 'intermediate' ? [] : basics.map(p => ({type:'basic', item:p})), line('intermediate'), line('advanced')];
    for (const group of groups) {
      const open = group.filter(({item}) => (done.get(item.id) ?? Infinity) >= today);
      if (!open.length) continue;
      const best = open.reduce((a, b) => draw(today + ':' + b.item.id) > draw(today + ':' + a.item.id) ? b : a);
      return {...best, day:today, done:finished.has(best.item.id)};
    }
    return null;
  }

  // ---- Mistakes that come back ----
  // skill: which basic exercises practice it when the learner's own moves are all done.
  const THEMES = {
    allowed_mate:{name:'Để đối thủ chiếu hết', tip:'Trước khi đi, tìm mọi nước đối thủ có thể chiếu Tướng của bạn.', skill:'safety'},
    missed_mate:{name:'Bỏ lỡ chiếu hết', tip:'Khi chiếu được Tướng, xem hết các nước chiếu trước khi chọn nước khác.', skill:'safety'},
    lost:{name:'Mất quân', tip:'Trước khi đi, xem đối thủ ăn được quân nào của bạn sau nước đó.', skill:'material'},
    missed:{name:'Bỏ lỡ cơ hội ăn quân', tip:'Mỗi lượt, xem quân nào của đối thủ ăn được mà bạn không bị ăn lại.', skill:'material'},
    // Something else got worse: listed, but there is no single habit to practice.
    position:{name:'Thế cờ kém đi, chưa mất quân'}
  };
  const ORDER = Object.keys(THEMES);
  const when = game => Date.parse(game?.createdAt) || 0;
  function themeOf(p) { try { return S.theme(p); } catch { return null; } }   // a move saved by an older version may lack its line
  /* The latest reviewed games of the learner, oldest first, and which mistakes each one had. A game of two people on one
   * device belongs to both, so it is left out. */
  function patterns(games, theme = themeOf) {
    const seen = list(games).filter(g => g?.status?.over && g.mode !== 'local' && Array.isArray(g.moments)).sort((a, b) => when(a) - when(b)).slice(-GAMES);
    const found = seen.map(g => new Set(g.moments.map(theme).filter(Boolean)));
    const rows = ORDER.map((key, rank) => ({key, rank, ...THEMES[key], games:found.map(set => set.has(key)), count:found.filter(set => set.has(key)).length})).filter(row => row.count)
      .sort((a, b) => b.count - a.count || a.rank - b.rank);
    const engines = new Set(seen.map(g => !!g.analysis?.fallback));
    return {games:seen, rows, top:rows.find(row => row.count > 1 && row.tip) || null, mixed:engines.size > 1};
  }

  // ---- On the pages ----
  const act = (label, action, value, cls = 'primary') => `<button type="button" class="${cls}" data-action="${action}" data-value="${html(value)}">${label}</button>`;
  // The way to practice a mistake: the learner's own move first, the most serious one; then a basic exercise.
  function practice(found) {
    const waiting = found.games.flatMap(g => g.moments).filter(p => themeOf(p) === found.top.key && !state.records[p.id]?.completedAt && !state.records[p.id]?.pendingReview).sort((a, b) => momentWeight(b) - momentWeight(a))[0];
    if (waiting) return act('Luyện nước này từ ván của bạn →', 'start', waiting.id);
    const basic = root.CCRecommendBasicPuzzle?.(found.top.skill);
    return basic ? act('Luyện một bài cùng loại →', 'start', basic.id) : '<a class="primary" href="#lessons">Chọn bài luyện →</a>';
  }
  const share = (row, total) => `<b>${row.count}/${total}</b> <span>ván</span>`;
  // The page "Tiến độ": every game is a column, so the learner sees whether a mistake still comes back.
  function progress() {
    const found = patterns(state.games), total = found.games.length;
    if (!total) return '';
    const head = '<section class="panel patterns" aria-labelledby="patterns-title"><h2 id="patterns-title">Lỗi hay lặp lại</h2>';
    if (total === 1) return `${head}<p>Bạn mới xem lại một ván. Xem lại thêm một ván nữa để biết lỗi nào lặp lại.</p><a class="secondary" href="#mistakes">Ván của tôi →</a></section>`;
    const table = found.rows.length ? `<p class="subtle">Mỗi chấm là một ván đã xem lại, ván mới nhất ở bên phải. Chấm đỏ: ván đó có lỗi này.</p><ul class="pattern-rows">${found.rows.map(row => `<li><b>${row.name}</b><span class="pattern-dots" aria-hidden="true">${row.games.map(had => `<i${had ? ' class="had"' : ''}></i>`).join('')}</span><span class="pattern-count">${share(row, total)}</span></li>`).join('')}</ul>`
      : '<p>Máy chưa thấy lỗi rõ nào trong những ván bạn đã xem lại. Điều đó chưa chứng minh các ván hoàn hảo.</p>';
    const next = found.top ? `<div class="step-card remember"><p class="step-count">Nên luyện trước</p><h3>${found.top.name}</h3><p>${found.top.tip}</p>${practice(found)}</div>` : found.rows.some(row => row.count > 1) || !found.rows.length ? '' : '<p>Chưa có lỗi nào xuất hiện ở hai ván trở lên.</p>';
    return `${head}${table}${next}<p class="subtle">Chỉ đếm lỗi máy tìm được trong ${total} ván gần nhất đã xem lại, không phải điểm trình độ.${found.mixed ? ' Pikafish thấy nhiều lỗi hơn máy trên thiết bị, nên đừng so hai loại ván với nhau.' : ''}</p></section>`;
  }
  const picture = (fen, flip) => root.CCPieces?.diagram({fen, flip, note:'Thế cờ của bài hôm nay'}, prefs.pieces, root.CCV6UI?.language?.() === 'en') || '';
  function dailyCard() {
    // A newcomer meets the pieces first; nothing here during a game.
    if (prefs.level === 'new' && prefs.pieceStep < 7 && !state.games.some(g => g.status?.over)) return '';
    const C = root.CCCurriculum, found = daily({level:prefs.level, basics:puzzleBank().filter(p => !p.id.startsWith('custom-')), lines:list(C?.exercises).filter(e => C.isReleased(e)), records:state.records, lineAttempts:state.lineAttempts});
    if (!found) return '';
    const {type, item, done} = found, date = new Date(found.day * DAY).toISOString(), turn = item.fen.split(' ')[1];
    const button = type === 'line' ? `<button type="button" class="secondary" data-line-action="start" data-value="${html(item.id)}">Thử bài hôm nay →</button>` : act('Thử bài hôm nay →', 'start', item.id, 'secondary');
    return `<section class="panel today-card" aria-labelledby="daily-title"><div class="today-board">${picture(item.fen, turn === 'b')}</div><div><p class="eyebrow"><span>Bài hôm nay</span> · ${date.slice(8, 10)}/${date.slice(5, 7)}</p><h2 id="daily-title">${html(item.title)}</h2><p>${html(item.goal)}</p>${done ? '<p class="today-done">✓ <span>Bạn đã làm bài hôm nay. Mai có bài khác.</span></p>' : button}</div></section>`;
  }
  function patternCard() {
    const found = patterns(state.games);
    return found.top ? `<section class="panel today-card pattern-card" aria-labelledby="pattern-title"><div><p class="eyebrow">Lỗi hay lặp lại</p><h2 id="pattern-title">${found.top.name}</h2><p>${found.top.tip}</p></div><div class="pattern-side"><p class="pattern-count">${share(found.top, found.games.length)}</p><a class="secondary" href="#profile">Xem từng ván →</a></div></section>` : '';
  }
  // Home, under the next step. That one keeps the only main button of the page.
  function home() { if (activeGame()) return ''; const cards = dailyCard() + patternCard(); return cards ? `<div class="today">${cards}</div>` : ''; }
  return Object.freeze({THEMES, daily, patterns, home, progress});
});
