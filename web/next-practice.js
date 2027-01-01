/* What to practice next, from what is already saved: one exercise for today, the mistakes that come back from game to
 * game, exercises of the same kind as a mistake, the week in a few sentences, and the list of all exercises with how
 * far each one has come, with badges and a plan for the week made from that. It counts reviewed games and names a mistake the way its explanation does (lesson-steps.js);
 * it does not grade the learner, and it saves nothing. */
(function (root, factory) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const api = factory(root, node ? require('./lesson-steps.js') : root.CCSteps, node ? require('./xiangqi.js') : root.XQ);
  if (node) module.exports = api;
  root.CCPractice = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root, S, XQ) {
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
  const when = game => new Date(game?.createdAt).getTime() || 0;   // a number for games on this device, a text for online games
  function themeOf(p) { try { return S.theme(p); } catch { return null; } }   // a move saved by an older version may lack its line
  /* The latest reviewed games of the learner, oldest first, and which mistakes each one had. A game of two people on one
   * device belongs to both, so it is left out. */
  function patterns(games, theme = themeOf, limit = GAMES) {
    const seen = list(games).filter(g => g?.status?.over && g.mode !== 'local' && Array.isArray(g.moments)).sort((a, b) => when(a) - when(b)).slice(-limit);
    const found = seen.map(g => new Set(g.moments.map(theme).filter(Boolean)));
    const rows = ORDER.map((key, rank) => ({key, rank, ...THEMES[key], games:found.map(set => set.has(key)), count:found.filter(set => set.has(key)).length})).filter(row => row.count)
      .sort((a, b) => b.count - a.count || a.rank - b.rank);
    const engines = new Set(seen.map(g => !!g.analysis?.fallback));
    return {games:seen, rows, top:rows.find(row => row.count > 1 && row.tip) || null, mixed:engines.size > 1};
  }

  // ---- Does a mistake come less often than it did? ----
  /* The first reviewed games of the learner against the latest ones, as many on both sides and never the same game twice.
   * Only games that one engine reviewed: Pikafish finds more than the engine on the device. A difference of a single game
   * says nothing. practiced: how many own moves with this mistake the learner has found a better move for since. */
  const SIDE = 5, LEAST = 3;
  function change(saved, theme = themeOf) {
    const all = patterns(saved?.games, theme, Infinity).games, kind = g => !!g.analysis?.fallback, same = all.filter(g => kind(g) === kind(all.at(-1)));
    const size = Math.min(SIDE, Math.floor(same.length / 2)); if (size < LEAST) return {size:0, missing:LEAST * 2 - same.length, rows:[]};
    const kinds = same.map(g => new Set(g.moments.map(theme))), had = (sets, key) => sets.filter(set => set.has(key)).length;
    const solved = p => list(saved.records?.[p.id]?.attempts).some(a => a?.success === true && dayOf(a.completedAt) !== null);
    return {size, missing:0, rows:ORDER.filter(key => THEMES[key].tip).map(key => {
      const first = had(kinds.slice(0, size), key), latest = had(kinds.slice(-size), key);
      return {key, name:THEMES[key].name, first, latest, trend:first - latest > 1 ? 'less' : latest - first > 1 ? 'more' : 'same', practiced:same.flatMap(g => g.moments).filter(p => theme(p) === key && solved(p)).length};
    }).filter(row => row.first || row.latest)};
  }

  // ---- Where in the game the mistakes are ----
  const PHASES = {opening:'Khai cuộc', middle:'Trung cuộc', end:'Tàn cuộc'}, OPENING = 20, FEW = 4;
  const place = fen => String(fen || XQ.START_FEN).split(' ').slice(0, 2).join(' ');
  // A plain count, not a judgement: few Chariots, Cannons and Horses left is the endgame, the first ten moves of each side are the opening.
  function phaseOf(moment, game) {
    if ((String(moment.fen).split(' ')[0].match(/[rch]/gi) || []).length <= FEW) return 'end';
    return moment.ply < OPENING && place(game?.initialFen) === place() ? 'opening' : 'middle';
  }
  // top: the phase with more than half of the mistakes, once there are enough of them to say so.
  function byPhase(games, theme = themeOf) {
    const count = {opening:0, middle:0, end:0}; for (const g of games) for (const p of g.moments) if (theme(p)) count[phaseOf(p, g)]++;
    const total = count.opening + count.middle + count.end;
    return {count, total, top:total >= 3 && Object.keys(count).find(key => count[key] * 2 > total) || null};
  }

  // ---- Exercises of the same kind as a mistake ----
  const ALIKE = 4, CHAPTER = {r:'rook', c:'cannon', h:'horse', p:'pawn'}, TAG = {...CHAPTER, a:'advisor', e:'elephant', k:'king'};
  /* The piece that matters in a mistake: the opponent's piece that took something, or else the one that moves most in the
   * better line (in a mate that was allowed: in the line of the opponent). On the exercises of the chapters Chariot,
   * Cannon, Horse and Soldier that names the piece of the chapter far more often than the first or the last move does. */
  function pieceOf(p, kind) {
    try {
      let pos = XQ.Position.fromFen(p.fen); const own = pos.turn, mine = ['missed_mate', 'missed'].includes(kind), moves = new Map();
      for (const move of mine ? p.pv?.length ? p.pv : [p.solution] : p.played.pv) {
        const step = S.half(pos, move), piece = step.piece.toLowerCase();
        if ((pos.turn === own) === mine) { if (kind === 'lost' && step.taken) return piece; moves.set(piece, (moves.get(piece) || 0) + 1); }
        pos = step.next;
      }
      return kind === 'lost' ? '' : [...moves].reduce((a, b) => b[1] > a[1] ? b : a, ['', 0])[0];
    } catch { return ''; }
  }
  // Escaping a check and giving mate are both "General safety"; only the second one is about a mate that was missed.
  function mates(p) { try { const after = XQ.Position.fromFen(p.fen).play(p.solution); return after.inCheck() && !after.legalMoves().length; } catch { return false; } }
  /* A few exercises for one mistake, always the same ones, so the learner can finish the set: the same goal (mate or win
   * material), the same piece, about the same length, short ones first. Newcomers start with a basic one. */
  function alike({kind, piece = '', length = 3, seed = kind, level = 'beginner', basics = [], lines = []}) {
    const theme = THEMES[kind]; if (!theme?.skill) return [];
    const mate = kind.endsWith('mate'), skill = !mate && ({c:'cannon', h:'horse'})[piece] || theme.skill, lot = item => draw(seed + ':' + item.id);
    const first = level === 'intermediate' ? [] : basics.filter(p => kind === 'missed_mate' ? mates(p) : p.skill === skill && !(mate && mates(p))).sort((a, b) => lot(b) - lot(a)).slice(0, 1);
    const far = e => (CHAPTER[piece] && e.chapterId === CHAPTER[piece] ? 0 : list(e.pieceTags).includes(TAG[piece]) ? 1 : 2);
    const rest = lines.filter(e => (e.objective !== 'material') === mate)
      .sort((a, b) => (a.difficulty === 'advanced') - (b.difficulty === 'advanced') || far(a) - far(b) || Math.abs(a.decisions - length) - Math.abs(b.decisions - length) || lot(b) - lot(a)).slice(0, ALIKE - first.length);
    return [...first.map(item => ({type:'basic', item})), ...rest.sort((a, b) => a.decisions - b.decisions).map(item => ({type:'line', item}))];
  }

  // ---- The week, Monday to Sunday in Vietnam ----
  const GOAL = {practice:3, review:1};
  const mondayOf = day => day - (day + 3) % 7;   // day 0 (1970-01-01) was a Thursday
  // Everything that counts as learning, with its day: exercises that were finished, and games that were looked at again.
  function activity(saved, today) {
    const known = item => item.day !== null && item.day <= today, games = list(saved?.games).filter(g => g?.status?.over);
    const tries = Object.entries(saved?.records || {}).flatMap(([id, record]) => list(record?.attempts).map(a => ({id, day:dayOf(a?.completedAt), alone:a?.success === true && !a.assisted})));
    const lines = list(saved?.lineAttempts).filter(a => a?.success === true).map(a => ({id:a.puzzleId, day:dayOf(a.completedAt), alone:!a.assisted}));
    return {tries:[...tries, ...lines].filter(known), reviews:games.filter(g => Array.isArray(g.moments)).map(game => ({game, day:dayOf(game.analysis?.at) ?? dayOf(when(game))})).filter(known),
      played:games.filter(g => g.mode !== 'import').map(g => ({day:dayOf(when(g))})).filter(known)};
  }
  // back: 0 is this week, 1 the week before. oldest: how far back there is something to see.
  function week(saved, {now = Date.now(), back = 0, theme = themeOf} = {}) {
    const today = dayOf(now), all = activity(saved, today), monday = mondayOf(today), from = monday - 7 * back, inside = item => item.day >= from && item.day < from + 7;
    const tries = all.tries.filter(inside), reviews = all.reviews.filter(inside), first = Math.min(today, ...[...all.tries, ...all.reviews, ...all.played].map(item => item.day));
    const practice = new Set(tries.map(item => item.id + ' ' + item.day)).size;   // the same exercise twice on one day is one exercise
    return {from, practiced:tries.length, alone:tries.filter(item => item.alone).length, reviewed:reviews.length, played:all.played.filter(inside).length,
      days:new Set([...tries, ...reviews].map(item => item.day)).size, top:patterns(reviews.map(item => item.game), theme, Infinity).rows.find(row => row.tip) || null,
      goal:{practice, review:reviews.length, met:practice >= GOAL.practice || reviews.length >= GOAL.review}, oldest:(monday - mondayOf(first)) / 7};
  }
  // Days in a row with some learning. Today is not over yet, so an empty today does not end it.
  function streak(saved, now = Date.now()) {
    const today = dayOf(now), all = activity(saved, today), days = new Set([...all.tries, ...all.reviews].map(item => item.day));
    let day = days.has(today) ? today : today - 1, count = 0;
    while (days.has(day)) { count++; day--; }
    return count;
  }

  // ---- How far one exercise has come ----
  const STATES = {due:'Đến hạn ôn', learning:'Đang học', new:'Chưa học', known:'Đã thuộc'}, KNOWN = 3;
  // "known" is a rule of thumb, not a certificate: every try on the last three practice days was solved without help, and it is not due now.
  function statusOf({attempts = [], due = null, open = false, now = Date.now()} = {}) {
    if (due !== null && Date.parse(due) <= now) return 'due';
    const done = list(attempts).filter(a => dayOf(a?.completedAt) !== null).sort((a, b) => Date.parse(a.completedAt) - Date.parse(b.completedAt));
    if (open || !done.length) return open || due !== null ? 'learning' : 'new';
    const days = new Set(); for (const a of done.reverse()) { if (a.success !== true || a.assisted) break; days.add(dayOf(a.completedAt)); }
    return days.size >= KNOWN ? 'known' : 'learning';
  }
  const latest = attempts => list(attempts).filter(a => dayOf(a?.completedAt) !== null).reduce((a, b) => a && Date.parse(a.completedAt) >= Date.parse(b.completedAt) ? a : b, null);
  // Minutes of the latest try; nothing when it was left open for more than an hour, because then it says nothing.
  function minutes(attempts) {
    const last = latest(attempts), spent = last ? Date.parse(last.completedAt) - Date.parse(last.startedAt) : NaN;
    return spent > 0 && spent <= 3600000 ? Math.round(spent / 60000) : null;
  }
  const LEVELS = {basic:'Cơ bản', intermediate:'Trung cấp', advanced:'Khó'}, URGENT = {due:0, learning:1};
  // What is waiting comes first, then the easier exercises; otherwise the order of the lessons.
  function search(items, {skill = '', phase = '', level = '', size = '', status = ''} = {}) {
    const rank = Object.keys(LEVELS), wait = item => URGENT[item.status] ?? 2;
    return items.map((item, i) => ({item, i})).filter(({item}) => (!skill || item.skill === skill) && (!phase || item.phase === phase) && (!level || item.level === level) && (!size || sizeOf(item.pieces) === size) && (!status || (status === 'starred' ? item.starred : item.status === status)))
      .sort((a, b) => wait(a.item) - wait(b.item) || rank.indexOf(a.item.level) - rank.indexOf(b.item.level) || a.i - b.i).map(({item}) => item);
  }

  // ---- How many pieces are on the board ----
  const SIZES = {few:'Tới 10', some:'11 đến 20', many:'Từ 21'};
  const pieces = fen => (String(fen).split(' ')[0].match(/[a-z]/gi) || []).length;
  const sizeOf = count => count <= 10 ? 'few' : count <= 20 ? 'some' : 'many';

  // ---- Badges ----
  // Different exercises of one chapter that were solved without help at least once. A count of what was done, not a grade.
  const STEPS = [3, 8, 15];
  const levelOf = count => STEPS.filter(step => count >= step).length;
  // groups: [{id, ids}]. Nothing is saved: a badge follows from the attempts, on every device of the account.
  function badges(saved, groups, now = Date.now()) {
    const alone = new Set(activity(saved, dayOf(now)).tries.filter(item => item.alone).map(item => item.id));
    return groups.map(group => { const count = new Set(group.ids.filter(id => alone.has(id))).size, level = levelOf(count); return {id:group.id, count, level, left:level < STEPS.length ? STEPS[level] - count : 0}; });
  }

  // ---- The plan of the week ----
  /* A few things to do until Sunday, from the most frequent mistake in the games reviewed before Monday. It is worked out
   * again on every visit, so everything it chooses from is what was known on Monday: doing a task ticks it off and does
   * not change the plan. Only who had no such mistake yet gets the plan from the games of this week. */
  function plan({saved, now = Date.now(), theme = themeOf, level = 'beginner', basics = [], lines = [], weight = () => 0}) {
    const today = dayOf(now), from = mondayOf(today), all = activity(saved, today), told = reviews => { const found = patterns(reviews.map(item => item.game), theme); return {found, row:found.rows.find(row => row.tip)}; };
    let {found, row} = told(all.reviews.filter(item => item.day < from)); if (!row) ({found, row} = told(all.reviews)); if (!row) return null;
    const before = new Set(all.tries.filter(item => item.day < from).map(item => item.id)), now7 = new Set(all.tries.filter(item => item.day >= from).map(item => item.id)), fresh = item => !before.has(item.id);
    const choice = {kind:row.key, seed:'plan-' + from, level}; let set = alike({...choice, basics:basics.filter(fresh), lines:lines.filter(fresh)});
    if (set.length < ALIKE) set = alike({...choice, basics, lines});
    const own = found.games.flatMap(g => g.moments).filter(p => p?.id && theme(p) && fresh(p) && (now7.has(p.id) || !saved.records?.[p.id]?.pendingReview)).sort((a, b) => weight(b) - weight(a))[0];
    const inWeek = item => item.day >= from, played = list(saved?.games).filter(g => g?.status?.over && g.mode !== 'import' && dayOf(when(g)) >= from && dayOf(when(g)) <= today), reviewed = new Set(all.reviews.filter(inWeek).map(item => item.game));
    const tasks = [{key:'alike', done:set.filter(({item}) => now7.has(item.id)).length, total:set.length, next:set.find(({item}) => !now7.has(item.id)) || null}];
    if (own) tasks.push({key:'own', done:now7.has(own.id) ? 1 : 0, total:1, next:own});
    tasks.push({key:'game', done:played.some(g => reviewed.has(g)) ? 1 : 0, total:1, next:played.find(g => !Array.isArray(g.moments)) || null});
    return {from, key:row.key, name:row.name, tip:row.tip, count:row.count, games:found.games.length, tasks, done:tasks.filter(task => task.done >= task.total).length};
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
  const MOST = {opening:['Hơn một nửa số lỗi nằm ở khai cuộc.', 'Luyện bài khai cuộc →'], middle:['Hơn một nửa số lỗi nằm ở trung cuộc.', 'Luyện bài trung cuộc →'], end:['Hơn một nửa số lỗi nằm ở tàn cuộc.', 'Luyện bài tàn cuộc →']};
  function phaseHTML(games) {
    const {count, total, top} = byPhase(games); if (total < 2) return '';
    return `<h3 id="phase-title">Lỗi nằm ở đâu trong ván</h3><ul class="pattern-rows phase-rows">${Object.entries(PHASES).map(([key, name]) => `<li><b>${name}</b><span class="pattern-count">${`${count[key]} lỗi`}</span></li>`).join('')}</ul>
      ${top ? `<p>${MOST[top][0]}</p>${act(MOST[top][1], 'find-phase', top, 'secondary')}${top === 'opening' ? ' <a class="quiet" href="#tree">Đi cây khai cuộc →</a>' : ''}` : '<p>Chưa có giai đoạn nào nhiều lỗi hơn hẳn.</p>'}
      <details class="more separation"><summary>Cách chia giai đoạn</summary><p class="subtle">Khai cuộc là 10 nước đầu của mỗi bên. Tàn cuộc là khi cả hai bên cộng lại còn nhiều nhất 4 quân Xe, Pháo, Mã. Phần còn lại là trung cuộc. Đây là cách đếm đơn giản của Cờ Chill.</p>${games.some(g => g.analysis?.fallback) ? '<p class="subtle">Với ván dài, máy trên thiết bị chỉ xem những nước gần nhất, nên lỗi đầu ván có thể bị thiếu.</p>' : ''}</details>`;
  }
  const TREND = {less:'↓ Ít gặp hơn', more:'↑ Gặp nhiều hơn', same:'Chưa đổi rõ'};
  function changeHTML() {
    const {size, missing, rows} = change(state), title = '<h3 id="change-title">Lỗi có bớt đi không?</h3>';
    if (!size) return `${title}<p class="subtle">${`Xem lại thêm ${missing} ván nữa để so những ván đầu với những ván gần đây.`}</p>`;
    if (!rows.length) return '';
    return `${title}<p class="subtle">${`Số ván có lỗi này: ${size} ván đầu tiên so với ${size} ván gần nhất bạn đã xem lại.`}</p>
      <ul class="pattern-rows change-rows">${rows.map(row => `<li><div><b>${row.name}</b>${row.practiced ? `<p class="subtle">${`Bạn đã tự tìm lại ${row.practiced} nước loại này.`}</p>` : ''}</div><span>${`Trước ${row.first}/${size}, nay ${row.latest}/${size}`}</span><b class="trend ${row.trend}">${TREND[row.trend]}</b></li>`).join('')}</ul>
      <details class="more separation"><summary>So sánh này nói được gì?</summary><p class="subtle">Chỉ so những ván do cùng một máy xem lại. Lệch một ván thì coi như chưa đổi. Số ván còn ít và đối thủ mỗi ván một khác, nên đây là dấu hiệu để bạn tự theo dõi, chưa chứng minh được là nhờ luyện.</p></details>`;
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
    const next = found.top ? `<div class="step-card remember"><p class="step-count">Nên luyện trước</p><h3>${found.top.name}</h3><p>${found.top.tip}</p><div class="button-row">${practice(found)}<a class="secondary" href="#similar/${found.top.key}">Các bài cùng loại →</a></div></div>` : found.rows.some(row => row.count > 1) || !found.rows.length ? '' : '<p>Chưa có lỗi nào xuất hiện ở hai ván trở lên.</p>';
    return `${head}${table}${next}${changeHTML()}${phaseHTML(found.games)}<p class="subtle">Chỉ đếm lỗi máy tìm được trong ${total} ván gần nhất đã xem lại, không phải điểm trình độ.${found.mixed ? ' Pikafish thấy nhiều lỗi hơn máy trên thiết bị, nên đừng so hai loại ván với nhau.' : ''}</p></section>`;
  }
  const goalHTML = goal => `<ul class="week-goal">${[['practice', 'bài đã luyện'], ['review', 'ván đã xem lại']].map(([key, unit]) => `<li${goal[key] >= GOAL[key] ? ' class="met"' : ''}><b>${Math.min(goal[key], GOAL[key])}/${GOAL[key]}</b> <span>${unit}</span></li>`).join('')}</ul>`;
  const streakHTML = () => { const days = streak(state); return days > 1 ? `<p class="week-streak">${`Bạn đã học ${days} ngày liền.`}</p>` : ''; };
  // The week in sentences, under the calendar of the page "Tiến độ". Only counts of what was done, no grade.
  function report(back = 0) {
    const w = week(state, {back}), before = week(state, {back:back + 1});
    const said = [w.days ? `Bạn học trong ${w.days} ngày: luyện ${w.practiced} lượt, chơi ${w.played} ván, xem lại ${w.reviewed} ván.` : w.played ? `Bạn chơi ${w.played} ván, chưa xem lại ván nào.` : 'Chưa có lượt luyện hay ván nào trong tuần này.'];
    if (w.practiced) said.push(`Bạn tự làm được ${w.alone} trong ${w.practiced} lượt luyện, không cần trợ giúp.`);
    if (w.top) said.push(`Lỗi hay gặp nhất: ${w.top.name}, có ở ${w.top.count} ván.`);
    if (before.practiced || before.reviewed) said.push(`Tuần trước đó: ${before.practiced} lượt luyện, ${before.reviewed} ván xem lại.`);
    const goal = `<div class="week-target"><h4>${w.goal.met ? '✓ Đã đạt mục tiêu tuần' : 'Mục tiêu tuần'}</h4><p class="subtle">Luyện 3 bài, hoặc xem lại 1 ván.</p>${goalHTML(w.goal)}</div>`;
    return `<div class="week-report"><ul class="plain-list">${said.map(line => `<li>${line}</li>`).join('')}</ul>${goal}</div>${back ? '' : streakHTML()}`;
  }
  // The plan with the real exercises; not during a game, where nothing may point at what to look for.
  function weekPlan(now = Date.now()) {
    if (activeGame()) return null;
    const C = root.CCCurriculum, monday = new Date(mondayOf(dayOf(now)) * DAY).toISOString().slice(0, 10);   // exercises that open later in the week would change the choice
    return plan({saved:state, now, level:prefs.level, basics:puzzleBank().filter(p => !p.id.startsWith('custom-')), lines:list(C?.exercises).filter(e => C.isReleased(e, monday)), weight:p => momentWeight(p) % 1e6});   // without the bonus for a move that was not practiced yet
  }
  const TASKS = {alike:'Luyện các bài cùng loại với lỗi này', own:'Tự tìm lại một nước trong ván của bạn', game:'Chơi một ván mới rồi xem lại'};
  function taskButton({key, next}) {
    if (key === 'game') return next ? `<a class="secondary" href="#mistakes">Xem lại ván vừa chơi →</a>` : `<a class="secondary" href="#play">Chơi một ván →</a>`;
    if (key === 'own') return act('Tự tìm nước tốt hơn →', 'start', next.id, 'secondary');
    const item = entry(next.type, next.item); return exerciseButton(item, 'Luyện bài tiếp theo →');
  }
  // On the page "Tiến độ", right under the mistakes it comes from.
  function planHTML() {
    const p = weekPlan(); if (!p) return '';
    const end = new Date((p.from + 6) * DAY).toISOString(), all = p.done === p.tasks.length;
    return `<section class="panel week-plan" aria-labelledby="plan-title"><div class="week-head"><h2 id="plan-title">${all ? '✓ Bạn đã làm xong kế hoạch tuần này' : 'Kế hoạch tuần này'}</h2><p class="subtle">${`Xong ${p.done}/${p.tasks.length} việc · tới Chủ nhật ${end.slice(8, 10)}/${end.slice(5, 7)}`}</p></div>
      <p><span>Lỗi hay gặp nhất:</span> <b>${p.name}</b> · <b>${p.count}/${p.games}</b> <span>ván đã xem lại</span></p>
      <ol class="plan-tasks">${p.tasks.map(task => { const met = task.done >= task.total; return `<li${met ? ' class="met"' : ''}><span class="plan-mark" aria-hidden="true">${met ? '✓' : ''}</span><div><h3>${TASKS[task.key]}</h3><p>${met ? 'Đã xong' : task.total > 1 ? `Đã luyện ${task.done}/${task.total} bài` : 'Chưa làm'}</p></div>${met ? '' : taskButton(task)}</li>`; }).join('')}</ol>
      <p class="subtle">Kế hoạch là gợi ý, không bắt buộc. Thứ Hai có kế hoạch mới. Bài đến hạn ôn vẫn ở trang Ôn tập.</p></section>`;
  }
  // One badge for each chapter, and one for the moves of the learner's own games.
  function medals() {
    const chapters = list(root.CCCurriculum?.chapters), basics = puzzleBank().filter(p => !p.id.startsWith('custom-')), lines = list(root.CCCurriculum?.exercises);
    // The same exercises that the page of the chapter shows (v6-learning-ui.js), and the branches of the opening tree.
    const ids = c => [...lines.filter(e => e.chapterId === c.id), ...basics.filter(p => [...list(c.fixtureSkills), c.id].includes(p.chapterId || p.skill))].map(item => item.id).concat(c.id === 'opening-foundation' && root.CCTree ? root.CCTree.BRANCHES.map(root.CCTree.idOf) : []);
    const shown = [...chapters.map(c => ({id:c.id, name:c.title, icon:c.icon, href:'chapter/' + c.id, ids:ids(c)})), {id:'own', name:'Nước trong ván của bạn', icon:'譜', href:'mistakes', ids:list(state.games).flatMap(g => list(g.moments).map(p => p.id))}];
    return badges(state, shown).map((row, i) => ({...shown[i], ...row}));
  }
  function badgeHTML() {
    const rows = medals(), got = rows.filter(row => row.level).length;
    const said = ({id, count, level, left}) => { const unit = id === 'own' ? 'nước' : 'bài'; return !count ? `Tự làm ${left} ${unit} để nhận huy hiệu.` : !left ? `Tự làm được ${count} ${unit}. Đây là mức cao nhất.` : !level ? `Tự làm được ${count} ${unit}. Thêm ${left} ${unit} nữa để nhận huy hiệu.` : `Tự làm được ${count} ${unit}. Thêm ${left} ${unit} nữa để lên mức ${level + 1}.`; };
    return `<section class="panel badges" aria-labelledby="badges-title"><div class="week-head"><h2 id="badges-title">Huy hiệu kỹ năng</h2><p class="subtle">${`Đã nhận ${got}/${rows.length} huy hiệu`}</p></div>
      <ul class="badge-list">${rows.map(row => `<li class="level-${row.level}"><span class="mini-icon" aria-hidden="true">${html(row.icon)}</span><div><h3><a href="#${html(row.href)}">${html(row.name)}</a>${row.level ? ` <span class="tiny-badge">${`Mức ${row.level}/${STEPS.length}`}</span>` : ''}</h3><p>${said(row)}</p></div></li>`).join('')}</ul>
      <details class="more"><summary>Huy hiệu được tính thế nào?</summary><p class="subtle">Mỗi huy hiệu đếm số bài khác nhau bạn tự làm được ít nhất một lần, không cần trợ giúp: 3 bài là mức 1, 8 bài là mức 2, 15 bài là mức 3. Mỗi nhánh khai cuộc tính là một bài. Huy hiệu cho biết bạn đã luyện gì, không phải chứng nhận trình độ. Xóa một ván thì các nước của ván đó không còn được đếm.</p></details></section>`;
  }
  /* The picture at the top of the page: the piece of a badge that was earned, with a ring for its level. Only the choice is
   * saved. Without the badge (a deleted game, another account) it is the first letter of the name again. */
  function avatar() { return prefs.avatar === 'name' ? null : medals().find(row => row.id === prefs.avatar && row.level) || null; }
  function avatarHTML() {
    const rows = medals(), own = avatar(), letter = (state.profile.name || 'C').slice(0, 1).toUpperCase();
    const button = (id, face, name, level, open) => `<button type="button" data-action="avatar" data-value="${html(id)}" aria-pressed="${id === (own?.id || 'name')}"${open ? '' : ' disabled'}><span class="avatar${level ? ' level-' + level : ''}" aria-hidden="true"${id === 'name' ? ' data-no-translate' : ''}>${html(face)}</span><span>${name}</span></button>`;
    return `<h4 class="separation" id="avatar-title">Ảnh đại diện</h4><p class="subtle"><span>${rows.some(row => row.level) ? 'Mỗi huy hiệu mở một ảnh. Viền đổi màu theo mức: đồng, bạc, vàng.' : 'Mỗi huy hiệu mở một ảnh. Tự làm được 3 bài trong một chương là có ảnh đầu tiên.'}</span> <span>Người chơi khác không thấy ảnh này.</span></p>
      <div class="avatar-choice" role="group" aria-labelledby="avatar-title">${button('name', letter, 'Chữ đầu tên', 0, true)}${rows.map(row => button(row.id, row.icon, html(row.name), row.level, !!row.level)).join('')}</div>`;
  }
  // On the home page: only for someone who has started, and without a main button.
  function goalCard() {
    const w = week(state); if (!w.oldest && !w.practiced && !w.reviewed && !w.played) return '';
    const planned = weekPlan();
    return `<section class="panel week-line" aria-labelledby="goal-title"><div><h2 id="goal-title">${w.goal.met ? '✓ Đã đạt mục tiêu tuần' : 'Mục tiêu tuần này'}</h2><p>${w.goal.met ? 'Học thêm hay nghỉ đều được.' : 'Luyện 3 bài, hoặc xem lại 1 ván.'}</p>${planned ? `<p>${`Kế hoạch theo lỗi hay gặp: xong ${planned.done}/${planned.tasks.length} việc.`}</p>` : ''}${streakHTML()}</div>${goalHTML(w.goal)}<a class="secondary" href="#profile">Xem cả tuần →</a></section>`;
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
  // The saved history of one exercise, basic or multi-move, in one shape.
  function history(id) {
    const s = state.session, l = state.lineSession;
    if (!root.CCCurriculum?.findExercise(id)) { const record = state.records[id]; return {attempts:list(record?.attempts), due:record ? CC.reviewDueAt(record) : null, open:s?.puzzleId === id && !['summary', 'parked', 'complete', 'related_pending'].includes(s.stage)}; }
    const attempts = list(state.lineAttempts).filter(a => a?.puzzleId === id && a.success === true), last = attempts.reduce((a, b) => a && Date.parse(a.completedAt) >= Date.parse(b.completedAt) ? a : b, null), open = l?.exerciseId === id && l.stage !== 'finished';
    return {attempts, due:open && l.stage === 'parked' ? l.pendingReviewAt : last?.dueAt ?? null, open};
  }
  function mark(id) {
    const known = history(id), status = statusOf(known), n = known.attempts.length, alone = known.attempts.filter(a => a.success === true && !a.assisted).length, spent = minutes(known.attempts), hints = latest(known.attempts)?.hints;
    return `<span class="study-state is-${status}">${STATES[status]}</span>${n ? ` <span class="study-tries">${alone ? `Đã làm ${n} lần, tự làm được ${alone} lần.` : `Đã làm ${n} lần, chưa tự làm được.`}</span>` : ''}${spent === null ? '' : ` <span class="study-tries">${spent ? `Lần gần nhất: khoảng ${spent} phút.` : 'Lần gần nhất: dưới 1 phút.'}</span>`}${hints ? ` <span class="study-tries">${`Lần gần nhất mở ${hints} gợi ý.`}</span>` : ''}`;
  }
  /* ★ on an exercise the learner wants to meet again (learning.js, toggleStar). The button is told apart by aria-pressed
   * alone, so app.js can turn it without building the page again. In a list only the star itself is shown. */
  const star = (id, small = false) => `<button type="button" class="quiet star${small ? ' small' : ''}" data-action="star" data-value="${html(id)}" aria-pressed="${CC.isStarred(state, id)}" aria-label="Đánh dấu để ôn lại" title="${small ? 'Đánh dấu để ôn lại' : ''}"><span aria-hidden="true">${small ? '' : '<span>Đánh dấu để ôn lại</span><span>Đã đánh dấu để ôn</span>'}</span></button>`;
  // On the page "Ôn tập": the newest star first. An exercise this page cannot find or that is not open yet stays starred, but is not shown.
  function starred() {
    const rows = list(state.starred).slice().reverse().map(({id}) => { const e = root.CCCurriculum?.findExercise(id), p = e ? null : findPuzzle(id); return e ? root.CCCurriculum.isReleased(e) && entry('line', e) : p ? {...entry('basic', p), own:!!p.gameId} : null; }).filter(Boolean);
    return rows.length ? `<section class="panel separation"><h2>Bài bạn đánh dấu ★</h2><p class="subtle">Luyện lại lúc nào cũng được. Dấu ★ không đổi lịch ôn.</p><div class="list">${rows.map(row).join('')}</div></section>` : '';
  }
  // The page "Tìm bài": every open exercise in one list. The choices last until the page is loaded again.
  const PAGE = 20; let chosen = {}, shown = PAGE;
  function choose(key, value) { chosen = key ? {...chosen, [key]:value} : {}; shown = PAGE; }
  function more() { shown += PAGE; }
  const entry = (type, e) => { const known = history(e.id); return {id:e.id, title:e.title, skill:e.skill, phase:e.phase, pieces:pieces(e.fen), level:type === 'line' ? e.difficulty : 'basic', line:type === 'line', mate:e.objective !== 'material', open:known.open, status:statusOf(known), starred:CC.isStarred(state, e.id)}; };
  const released = () => list(root.CCCurriculum?.exercises).filter(e => root.CCCurriculum.isReleased(e));
  // An exercise that is still open goes on where it was; starting it again would throw its draft away.
  const exerciseButton = (item, label) => item.open ? item.line ? `<a class="secondary" href="#line/${html(item.id)}">${label}</a>` : act(label, 'resume', item.id, 'secondary')
    : item.line ? `<button type="button" class="secondary" data-line-action="start" data-value="${html(item.id)}">${label}</button>` : act(label, item.status === 'due' ? 'start-review' : 'start', item.id, 'secondary');
  function row(item) {
    const label = item.status === 'due' ? 'Ôn lại' : item.status === 'new' ? 'Luyện' : item.status === 'known' ? 'Luyện lại' : 'Luyện tiếp';
    const button = exerciseButton(item, label);
    return `<div class="list-row find-row"><div><h3>${html(item.title)}</h3><p>${item.own ? '<span class="tiny-badge">Từ ván của bạn</span>' : `<span class="tiny-badge">${LEVELS[item.level] || LEVELS.basic}</span> <span class="tiny-badge">${PHASES[item.phase] || PHASES.end}</span> <span class="tiny-badge">${`${item.pieces} quân`}</span>`}${item.line ? ` <span class="tiny-badge">${item.mate ? 'Chiếu hết' : 'Ăn quân'}</span>` : ''}</p><p>${mark(item.id)}</p></div><div class="button-row">${star(item.id, true)}${button}</div></div>`;
  }
  function find() {
    const items = [...puzzleBank().map(p => entry('basic', p)), ...released().map(e => entry('line', e))];
    const found = search(items, chosen), select = (key, label, options) => `<label class="field"><span>${label}</span><select data-find="${key}"><option value="">Tất cả</option>${Object.entries(options).map(([value, name]) => `<option value="${value}"${chosen[key] === value ? ' selected' : ''}>${name}</option>`).join('')}</select></label>`;
    return `${heading('Tìm bài', 'Chọn đúng thứ bạn muốn luyện.', 'lessons')}<section class="panel"><div class="find-filters">${select('skill', 'Kỹ năng', SKILLS)}${select('phase', 'Giai đoạn', PHASES)}${select('level', 'Độ khó', LEVELS)}${select('size', 'Số quân trên bàn', SIZES)}${select('status', 'Trạng thái', {...STATES, starred:'Đã đánh dấu ★'})}</div>
      <p class="find-count" role="status"><b>${found.length}</b> <span>bài phù hợp</span></p>
      ${found.length ? `<h2 class="sr-only">Danh sách bài</h2><div class="list">${found.slice(0, shown).map(row).join('')}</div>` : '<p>Không có bài nào khớp. Thử bỏ bớt một lựa chọn.</p>'}
      <div class="button-row">${found.length > shown ? act('Xem thêm bài', 'find-more', '', 'secondary') : ''}${Object.values(chosen).some(Boolean) ? act('Bỏ hết lựa chọn', 'find-clear', '', 'quiet') : ''}</div></section>
      <details class="more separation"><summary>Các nhãn nghĩa là gì?</summary><ul class="plain-list"><li><b>Đến hạn ôn:</b> <span>đã tới ngày hẹn gặp lại bài này.</span></li><li><b>Đang học:</b> <span>đã làm, nhưng chưa tự làm được trong cả ba ngày luyện gần nhất.</span></li><li><b>Đã thuộc:</b> <span>ba ngày luyện gần nhất đều tự làm được, không cần trợ giúp.</span></li><li><b>★:</b> <span>bài bạn đánh dấu để ôn lại, có trong trang Ôn tập.</span></li></ul><p class="subtle">Đây là quy tắc thử của Cờ Chill, không phải chứng nhận trình độ. Độ khó cũng chỉ là mức dự kiến.</p></details>`;
  }
  /* The page "Bài cùng loại": a few exercises for one mistake. id is a moment of the learner's game, or a kind of mistake.
   * The kind and the piece give away what to look for, so a moment opens it only after the learner has worked on it. */
  const doneMoment = p => !!state.records[p?.id]?.completedAt;
  function similarTo(id) {
    const game = state.games.find(g => list(g.moments).some(p => p.id === id)), p = game?.moments.find(p => p.id === id), kind = p ? themeOf(p) : Object.hasOwn(THEMES, id) ? id : null;
    return {game, p, kind, items:kind && (!p || doneMoment(p)) ? alike({kind, seed:id, piece:p ? pieceOf(p, kind) : '', length:Math.max(3, p?.mateIn || 3), level:prefs.level, basics:puzzleBank().filter(b => !b.id.startsWith('custom-')), lines:released()}) : []};
  }
  // The way in from a moment; nothing while the moment is still to be worked on, or when no exercise fits it.
  const similarLink = (p, cls = 'quiet') => similarTo(p?.id).items.length ? `<a class="${cls}" href="#similar/${html(p.id)}">Luyện các bài cùng loại →</a>` : '';
  function similar(id) {
    const {game, p, kind, items} = similarTo(id), top = heading('Bài cùng loại', 'Gặp lại một ý trong vài thế cờ khác nhau thì dễ nhớ hơn.', p ? 'moments/' + html(game.id) : 'profile');
    if (p && !doneMoment(p)) return `${top}<section class="panel"><p>Hãy tự luyện nước này trước. Các bài cùng loại sẽ mở sau đó, để không lộ lời giải.</p>${act('Tự tìm nước tốt hơn →', 'start', p.id)}</section>`;
    if (!items.length) return `${top}<section class="panel"><p>Chưa có bài nào cùng loại với lỗi này.</p><a class="primary" href="#find">Tìm bài khác →</a></section>`;
    const rows = items.map(({type, item}) => entry(type, item)), done = rows.filter(item => history(item.id).attempts.length).length;
    return `${top}<section class="panel"><h2>${THEMES[kind].name}</h2><p>${THEMES[kind].tip}</p>${['allowed_mate', 'lost'].includes(kind) ? '<p class="notice">Cờ Chill chưa có bài phòng thủ riêng. Ở đây bạn ngồi vào chỗ đối thủ và tự tìm đòn đó, để lần sau nhận ra nó sớm hơn.</p>' : ''}
      <p class="find-count"><b>${done}/${rows.length}</b> <span>bài đã luyện</span></p><div class="list">${rows.map(row).join('')}</div>
      <p class="subtle separation">Bài được chọn theo loại lỗi, quân cờ và số nước, xếp từ ngắn đến dài.</p></section>`;
  }
  // Home, under the next step. That one keeps the only main button of the page.
  function home() { if (activeGame()) return ''; const daily = dailyCard(), cards = goalCard() + daily + patternCard() + (daily ? root.CCModel?.card() || '' : ''); return cards ? `<div class="today">${cards}</div>` : ''; }
  return Object.freeze({THEMES, daily, patterns, change, week, streak, statusOf, minutes, search, phaseOf, byPhase, pieceOf, alike, pieces, badges, plan, report, home, progress, planHTML, badgeHTML, avatar, avatarHTML, mark, star, starred, find, choose, more, similar, similarLink});
});
