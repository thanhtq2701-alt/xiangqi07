/* The opening tree: short branches that the learner walks move by move and meets again on the page "Ôn tập". The branches,
 * their words and Pikafish's grades are in opening-tree-data.js; nothing is calculated while a page opens and nothing is
 * sent. A finished branch is saved as one record, like an exercise (learning.js, finishBranch). A branch that is not
 * finished stays in this tab. */
(function (root, factory) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const api = factory(root, node ? require('./opening-tree-data.js') : root.CCOpeningTree, node ? require('./xiangqi.js') : root.XQ, node ? require('./lesson-steps.js') : root.CCSteps);
  if (node) module.exports = api;
  root.CCTree = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root, DATA, XQ, S) {
  'use strict';
  const SIDE = {w:'Đỏ', b:'Đen'};
  const html = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cut = (text = '', size = 4) => text.match(new RegExp(`.{${size}}`, 'g')) || [];
  // moves: every half-move from the start of the game. asks: how many of them stand on the board at each question.
  const TREES = Object.freeze(DATA.map(tree => Object.freeze({...tree, branches:Object.freeze(tree.branches.map(branch => {
    const moves = cut(branch.before), asks = [];
    for (const {reply, move} of branch.steps) { if (reply) moves.push(reply); asks.push(moves.length); moves.push(move); }
    return Object.freeze({...branch, side:tree.side, moves:Object.freeze(moves), asks:Object.freeze(asks)});
  }))})));
  const BRANCHES = TREES.flatMap(tree => tree.branches), find = id => BRANCHES.find(branch => branch.id === id) || null;
  const idOf = branch => 'opening:' + branch.id;
  // Vietnamese and English of every text; v6-ui.js gives them to the English interface once every file has loaded.
  function pairs() {
    return DATA.flatMap(tree => [tree.title, tree.intro, ...tree.branches.flatMap(({title, name, about, keep, steps}) =>
      [title, name, about, keep, ...steps.flatMap(({ask, why, other = {}}) => [ask, why, ...Object.values(other)])])]).filter(Boolean);
  }
  // Every position is played out once; the branches of a tree share their first moves.
  const played = new Map();
  function position(branch, ply) {
    const key = branch.moves.slice(0, ply).join('');
    if (!played.has(key)) played.set(key, ply ? position(branch, ply - 1).play(branch.moves[ply - 1]) : XQ.Position.fromFen(XQ.START_FEN));
    return played.get(key);
  }
  // right: the move of the branch. near: Pikafish scores it about as high. weak: a clear loss, with Pikafish's answer. fair: all others.
  function judge(branch, i, move) {
    const step = branch.steps[i], weak = cut(step.weak, 8).find(pair => pair.startsWith(move));
    return move === step.move ? {kind:'right'} : cut(step.near).includes(move) ? {kind:'near'} : weak ? {kind:'weak', reply:weak.slice(4)} : {kind:'fair'};
  }

  // ---- What is saved about a branch ----
  const dueAt = branch => { const at = CC.reviewDueAt(state.records[idOf(branch)]); return at ? Date.parse(at) : Infinity; };
  const walked = branch => dueAt(branch) < Infinity;
  const byDate = () => BRANCHES.filter(walked).sort((a, b) => dueAt(a) - dueAt(b));
  // The branch to go to: one that is due, else the first one that was never walked.
  const nextOf = except => [...byDate().filter(branch => dueAt(branch) <= Date.now()), ...BRANCHES.filter(branch => !walked(branch))].find(branch => branch !== except) || null;

  // ---- The ways in from other pages ----
  const link = (branch, label, cls) => `<a class="${cls}" href="#tree/${branch.id}">${label}</a>`;
  function card(level = 2) {
    const done = BRANCHES.filter(walked).length;
    return `<section class="panel week-game tree-card" aria-labelledby="tree-card-title"><div><p class="eyebrow">Khai cuộc</p><h${level} id="tree-card-title">Cây khai cuộc</h${level}><p>Tự đi từng nước khai cuộc, gặp vài cách đáp của đối thủ, rồi ôn lại đúng hẹn.</p>${done ? `<p class="subtle">${`Bạn đã đi ${done}/${BRANCHES.length} nhánh.`}</p>` : ''}</div><a class="secondary" href="#tree">Mở cây khai cuộc →</a></section>`;
  }
  // At the end of a lesson that shows the same moves.
  function lessonLink(id) { const branch = BRANCHES.find(item => item.lesson === id); return branch ? `<p>${link(branch, 'Tự đi lại từng nước →', 'primary')}</p>` : ''; }
  // On the home page (beginner-ui.js), until the first branch is finished.
  function firstStep() { return BRANCHES.some(walked) ? null : {title:'Tập mấy nước đầu của ván', copy:'Tự đi một nhánh khai cuộc ngắn, khoảng 3 phút.', cta:'<a class="primary" href="#tree">Mở cây khai cuộc →</a>'}; }
  function queue() {
    const rows = byDate();
    return rows.length ? `<section class="panel separation"><h2>Từ cây khai cuộc</h2>${rows.map(branch => { const late = dueAt(branch) <= Date.now(); return `<div class="list-row"><div><h3>${html(branch.title[0])}</h3><p class="${late ? 'due-now' : ''}">Ôn nhánh khai cuộc · ${late ? 'Đến hạn' : 'Hẹn ' + date(dueAt(branch))}</p></div>${link(branch, 'Ôn lại', 'secondary')}</div>`; }).join('')}</section>` : '';
  }

  // ---- The page #tree: all branches ----
  const count = branch => `<span class="tiny-badge">${`${branch.steps.length} nước`}</span>`;
  // A small board with the answer that the branch is about: the first one after the moves that every branch shares.
  function picture(branch) {
    const at = branch.asks[branch.before ? 0 : 1] - 1, move = branch.moves[at];
    return root.CCPieces?.diagram({fen:position(branch, at).fen(), flip:branch.side === 'b', arrow:[move.slice(0, 2), move.slice(2)], note:'Cách đi của đối thủ trong nhánh này'}, prefs.pieces, root.CCV6UI?.language?.() === 'en') || '';
  }
  function row(branch) {
    const late = dueAt(branch) <= Date.now();
    return `<li><div class="tree-board">${picture(branch)}</div><div><h3>${html(branch.title[0])}</h3><p>${branch.name ? `<span class="tiny-badge">${html(branch.name[0])}</span> ` : ''}${count(branch)} ${root.CCPractice?.mark(idOf(branch)) || ''}</p>${link(branch, late ? 'Ôn lại →' : walked(branch) ? 'Luyện lại →' : 'Bắt đầu →', 'secondary')}</div></li>`;
  }
  function nextUp() {
    const branch = nextOf(null), late = branch && walked(branch);
    if (!branch) return '<div class="next-up"><div><strong>Chưa có nhánh nào đến hạn ôn</strong><p>Thử các nước này trong một ván thật.</p></div><a class="primary" href="#play">Chơi một ván →</a></div>';
    return `<div class="next-up"><div><strong>${late ? 'Đến lúc ôn nhánh này' : byDate().length ? 'Nhánh tiếp theo' : 'Bắt đầu từ nhánh này'}</strong><p>${html(branch.title[0])}</p></div>${link(branch, late ? 'Ôn lại →' : 'Bắt đầu →', 'primary')}</div>`;
  }
  const origin = () => `<details class="more separation"><summary>Cây này từ đâu ra?</summary><p>Claude (AI) chọn các nhánh và viết lời giảng. Bộ luật chạy lại mọi nước. Ở mỗi câu hỏi, Pikafish đã chấm điểm từng nước có thể đi.</p><p>Trang gọi một nước là tốt khi nó kém nước cao điểm nhất không quá 40 điểm; mọi nước của nhánh đều vậy. Từ 100 điểm thì trang nói là kém rõ. Hai mốc này do trang tự đặt.</p><p>Đây chỉ là vài nhánh nhỏ, chưa phải cả lý thuyết khai cuộc, và chưa có người chơi giỏi duyệt.</p></details><details class="more"><summary>Nhánh được hẹn ôn thế nào?</summary><p>Đi đúng cả nhánh ngay lần đầu thì lần ôn sau cách 1, 2, 7, 14, rồi 30 ngày. Có nước đi sai hoặc cần gợi ý thì ôn lại sau 2 ngày. Có nước phải xem thì ôn lại sau 1 ngày.</p><p>Đi đúng lại một nhánh trước ngày hẹn vẫn được tính là đã luyện, nhưng ngày hẹn giữ nguyên.</p></details>`;
  function listHTML() {
    return `${heading('Cây khai cuộc', 'Tự đi từng nước, rồi gặp những cách đáp khác nhau của đối thủ.', 'lessons')}${nextUp()}<div class="grid-2">${TREES.map(tree => `<section class="panel tree"><h2>${html(tree.title[0])}</h2><p>${html(tree.intro[0])}</p><ul class="tree-branches">${tree.branches.map(row).join('')}</ul></section>`).join('')}</div>${origin()}`;
  }

  // ---- The page #tree/<branch>: walking one branch ----
  /* id and account: whose walk this is. ply: how many half-moves stand on the board. done: how each answered question went
   * (own, helped or shown). tried: the last other move at this question. hint: the piece is
   * circled. missed: a wrong move or a hint at this question. end: the last card is open. saved, kept: what became of it. */
  let now = null, turned = null, installed = false;
  function start(branch) { now = {id:branch.id, account:KEY, startedAt:Date.now(), ply:branch.asks[0], done:[], tried:null, hint:false, missed:false, end:false, saved:null, kept:false}; selected = null; }
  const act = (label, kind, cls = 'primary', off = false) => `<button type="button" class="${cls}" data-tree="${kind}" ${off ? 'disabled' : ''}>${label}</button>`;
  const reached = branch => branch.asks[now.done.length] ?? branch.moves.length;   // the furthest position the learner has seen
  const asking = branch => now.done.length < branch.steps.length && now.ply === reached(branch);
  const dots = branch => `<ol class="step-dots" aria-hidden="true">${branch.steps.map((_, i) => `<li class="${i < now.done.length ? 'done' : i === now.done.length ? 'now' : ''}"></li>`).join('')}</ol>`;
  const said = (who, pos, move) => `<b>${S.say(who, S.half(pos, move))}</b> <span class="tiny-badge">${html(CC.notateMove(pos, move))}</span>`;
  const back = () => act('← Trước', 'back', 'secondary', !now.ply && !now.end);
  // On a phone the board leaves room for five lines: first what just happened, then the question, then what can wait.
  function questionHTML(branch) {
    const i = now.done.length, step = branch.steps[i], pos = position(branch, now.ply), tried = now.tried, words = step.other?.[tried?.move];
    if (tried?.kind === 'weak') return `<div class="step-card tree-step">${dots(branch)}<h3 aria-level="2">Nước này kém rõ</h3><p>${said('Bạn', pos, tried.move)}</p><p>Pikafish đáp lại như mũi tên trên bàn cờ:</p><p>${said('Đối thủ', pos.play(tried.move), tried.reply)}</p><div class="step-nav">${act('Thử lại', 'retry')}</div></div>`;
    const first = words ? html(words[0]) : tried ? `<b>${tried.kind === 'near' ? 'Nước này cũng tốt, nhưng nhánh này cần nước khác.' : 'Nước này đi được, nhưng Pikafish chấm thấp hơn.'}</b>`
      : now.hint ? `<b>${`Gợi ý: quân ${root.CCPieces.nameOf(pos.board[XQ.index(step.move.slice(0, 2))])} đang được khoanh tròn.`}</b>`
      : `<span class="step-count">${`Nước ${i + 1}/${branch.steps.length} của bạn`}</span>${step.reply ? ` · ${said(SIDE[XQ.other(branch.side)], position(branch, now.ply - 1), step.reply)}` : ''}`;
    const later = i || tried || now.hint ? '' : `<p class="subtle">${html(branch.about?.[0] || 'Bấm quân, rồi bấm chỗ đến.')}</p>`;
    return `<div class="step-card tree-step">${dots(branch)}<p>${first}</p><h3 aria-level="2" class="tree-ask">${html(step.ask[0])}</h3>${later}<div class="step-nav">${back()}${now.hint ? act('Xem nước này', 'show', 'secondary') : act('Gợi ý', 'hint', 'secondary')}</div></div>`;
  }
  function storyHTML(branch) {
    const at = now.ply - 1, i = branch.asks.indexOf(at), end = now.ply === branch.moves.length, far = reached(branch) - now.ply > 1;
    const nav = `<div class="step-nav">${back()}${end ? act('Xem kết quả →', 'end') : act('Tiếp →', 'next')}</div>${far ? act(now.done.length < branch.steps.length ? 'Về câu đang hỏi ⇥' : 'Tới nước cuối ⇥', 'jump', 'quiet model-jump') : ''}`;
    if (at < 0) return `<div class="step-card tree-step">${dots(branch)}<h3 aria-level="2">Thế cờ ban đầu</h3><p>${branch.side === 'w' ? 'Bạn cầm Đỏ.' : 'Bạn cầm Đen.'}</p>${nav}</div>`;
    const pos = position(branch, at), own = pos.turn === branch.side, told = `<p>${said(own ? 'Bạn' : SIDE[pos.turn], pos, branch.moves[at])}</p>`;
    if (i < 0) return `<div class="step-card tree-step" aria-live="polite">${dots(branch)}<h3 aria-level="2">Các nước trước</h3>${told}${nav}</div>`;
    return `<div class="step-card tree-step" aria-live="polite">${dots(branch)}<h3 aria-level="2">${now.done[i] === 'shown' ? 'Nước của nhánh này' : 'Đúng rồi!'}</h3>${told}<p>${html(branch.steps[i].why[0])}</p>${nav}</div>`;
  }
  function endHTML(branch) {
    const own = now.done.filter(how => how === 'own').length, total = branch.steps.length, record = state.records[idOf(branch)], next = nextOf(branch);
    const missed = branch.asks.filter((_, i) => now.done[i] !== 'own').map(at => { const pos = position(branch, at); return `<li>${said('Bạn', pos, branch.moves[at])}</li>`; });
    const reason = now.kept ? 'Chưa tới ngày hẹn cũ, nên lịch ôn giữ nguyên.' : now.done.includes('shown') ? 'Có nước bạn phải xem, nên ngày mai ôn lại.' : own < total ? 'Có nước bạn cần thử lại hoặc cần gợi ý, nên hai ngày nữa ôn lại.' : 'Bạn đi đúng cả nhánh, nên lần sau hẹn xa dần.';
    const when = now.saved ? record ? `<p><span>Hẹn ôn lại:</span> <b>${date(record.dueAt)}</b></p>` : '' : '<p class="notice">Chưa ghi được kết quả. Ngày giờ của máy có thể đang sai.</p>';
    return `<div class="step-card tree-step remember" aria-live="polite">${dots(branch)}<h3 aria-level="2">Bạn đã đi hết nhánh này</h3><p><b>${`Bạn tự tìm được ${own}/${total} nước ngay lần đầu.`}</b></p>${when}<p>${html(branch.keep[0])}</p>${missed.length ? `<p>Nước cần nhớ thêm:</p><ul class="plain-list">${missed.join('')}</ul>` : ''}${now.saved && record ? `<p class="subtle">${reason}</p>` : ''}<div class="step-nav">${back()}${next ? link(next, walked(next) ? 'Ôn nhánh tiếp →' : 'Nhánh tiếp →', 'primary') : '<a class="primary" href="#tree">Về cây khai cuộc →</a>'}</div></div>`;
  }
  function page(id) {
    if (!id) return listHTML();
    const branch = find(id); if (!branch) return empty('Không có nhánh này', 'Chọn lại từ cây khai cuộc.', 'tree', 'Mở cây khai cuộc');
    if (now?.id !== id || now.account !== KEY) start(branch);
    // app.js turns the board to the learner's side only for its own pages (ownSide).
    if (turned !== root.location?.hash) { turned = root.location?.hash; boardFlipped = branch.side === 'b'; }
    const ask = !now.end && asking(branch), tried = ask ? now.tried : null, weak = tried?.kind === 'weak', before = position(branch, now.ply), pos = weak ? before.play(tried.move) : before;
    const board = boardHTML(pos, weak ? {last:tried.move, mark:tried.reply}
      : {interactive:ask, chosen:selected, last:branch.moves[now.ply - 1] || null, mark:ask && !selected && tried?.move || null, focus:ask && now.hint ? [branch.steps[now.done.length].move.slice(0, 2)] : []});
    const more = now.end ? `<div class="button-row">${act('Luyện lại nhánh này', 'again', 'secondary')}${playFrom(pos, branch.side)}</div>` : '';
    return `${heading(branch.title[0], branch.name ? branch.name[0] : 'Cây khai cuộc', 'tree')}<div class="learn-grid"><div class="board-panel">${board}<p id="move-feedback" class="feedback" role="status"></p></div><section class="panel learning-panel">${now.end ? endHTML(branch) : ask ? questionHTML(branch) : storyHTML(branch)}${more}<p class="subtle">Nhánh và lời giảng do Claude (AI) soạn, Pikafish chấm điểm các nước.</p></section></div>`;
  }

  // ---- What the learner does ----
  function pass(branch, how) {
    now.done.push(how); now.ply++; now.tried = null; now.hint = now.missed = false; playSound(how === 'shown' ? 'move' : 'success');
    if (now.done.length === branch.steps.length) keep(branch);
  }
  function keep(branch) {
    const before = state.records[idOf(branch)]?.dueAt;
    try {
      state = CC.finishBranch(state, idOf(branch), {startedAt:now.startedAt, now:Date.now(), success:!now.done.includes('shown'), assisted:now.done.some(how => how !== 'own')});
      save(); now.saved = true; now.kept = state.records[idOf(branch)].dueAt === before;
    } catch { now.saved = false; }
  }
  // A reload would lose these answers (v5-ui.js, occupied).
  const walking = () => route()[0] === 'tree' && now?.id === route()[1] && now.saved === null && (now.done.length > 0 || now.missed || !!now.tried);
  const show = () => { render(); if (typeof showStep === 'function') showStep(); };
  function tap(square) {
    const branch = now && find(now.id); if (!branch || now.end || !asking(branch) || now.tried?.kind === 'weak') return;
    const pos = position(branch, now.ply), piece = pos.board[XQ.index(square)], i = now.done.length;
    if (piece !== '.' && XQ.side(piece) === pos.turn) { selected = selected === square ? null : square; return render(); }
    if (!selected) return tapHint(piece, pos.turn);
    const move = selected + square; if (!pos.legalMoves().includes(move)) return invalidMove(null, pos, move);
    const {kind, reply} = judge(branch, i, move); selected = null;
    if (kind === 'right') pass(branch, now.missed ? 'helped' : 'own');
    else {
      now.tried = {kind, move, reply};
      if (kind !== 'near') now.missed = true;
      playSound(kind === 'near' ? 'move' : 'error');
    }
    show();
  }
  function press(kind) {
    const branch = now && find(now.id); if (!branch) return;
    const from = now.ply, ask = !now.end && asking(branch); selected = null;
    if (kind === 'again') start(branch);
    else if (kind === 'retry') now.tried = null;
    else if (kind === 'back') { if (now.end) now.end = false; else now.ply = Math.max(0, now.ply - 1); }
    else if (kind === 'hint') { if (ask) { now.hint = now.missed = true; now.tried = null; } }
    else if (kind === 'show') { if (ask && now.hint) pass(branch, 'shown'); }
    else if (ask || now.end) return;                  // no way past a question without an answer
    else if (kind === 'end') now.end = now.ply === branch.moves.length;
    else now.ply = kind === 'jump' ? reached(branch) : Math.min(reached(branch), now.ply + 1);
    if (kind === 'next' && now.ply === from + 1) { const step = S.half(position(branch, from), branch.moves[from]); playSound(step.check ? 'check' : step.taken ? 'capture' : 'move'); }
    show();
  }
  function install() {
    if (installed) return; installed = true;
    document.addEventListener('click', event => {
      const button = event.target.closest?.('[data-tree]'); if (button) return press(button.dataset.tree);
      const square = event.target.closest?.('[data-square]'); if (square && route()[0] === 'tree' && !activeGame()) tap(square.dataset.square);
    });
    // A finished walk is over once the reader leaves it: coming back starts the branch again.
    root.addEventListener?.('hashchange', () => { turned = null; if (now && now.saved !== null) now = null; });
  }
  if (typeof document !== 'undefined' && document.addEventListener) install();
  return Object.freeze({TREES, BRANCHES, find, idOf, pairs, position, judge, card, lessonLink, firstStep, queue, page, walking, press, tap});
});
