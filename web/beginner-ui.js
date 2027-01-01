/* First steps for someone who has never played, and the next useful step for everyone: who the pieces are, how each
 * one moves, what this site is for, what to do now. One thing at a time, with a picture and a move to try. The moves
 * come from XQ.Position and the pictures from piece-guide.js; what is finished is kept with the preferences, so it
 * follows the account. */
(function (root, factory) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const api = factory(root, node ? require('./xiangqi.js') : root.XQ, node ? require('./piece-guide.js') : root.CCPieces);
  if (node) module.exports = api;
  root.CCBeginner = api;
  if (root.document && typeof render === 'function') api.install();
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root, XQ, P) {
  'use strict';
  /* One small task per piece: bring it to the star. best: the fewest moves, checked by tools/test_beginner.cjs. */
  const TASKS = {
    k:{fen:'4k4/9/9/4p4/9/9/9/9/9/4K4 w', from:'e0', star:'d1', best:2, say:'Đưa Tướng tới ngôi sao. Tướng đi từng ô và không ra khỏi cung.', done:'Tướng đi chậm, nên cần các quân khác bảo vệ.'},
    r:{fen:'3k5/7h1/9/9/9/9/9/9/9/1R3K3 w', from:'b0', star:'h8', best:2, say:'Dùng Xe ăn Mã Đen ở ngôi sao. Đi dọc một nước, rồi đi ngang một nước.', done:'Xe đi hết đường thẳng chỉ trong một nước. Vì vậy Xe là quân mạnh nhất.'},
    c:{fen:'3k5/4r4/9/9/4P4/9/9/1C7/9/5K3 w', from:'b2', star:'e8', best:2, say:'Dùng Pháo ăn Xe Đen ở ngôi sao. Pháo cần đúng một quân đứng giữa để nhảy qua.', done:'Tốt của bạn đã làm ngòi cho Pháo. Không có ngòi, Pháo không ăn được.'},
    h:{fen:'3k5/9/9/9/2P6/2H6/9/9/9/5K3 w', from:'c4', star:'e7', best:3, say:'Đưa Mã tới ngôi sao. Tốt đứng ngay phía trên đang cản chân Mã, nên hãy đi vòng.', done:'Bạn đã đi vòng qua chỗ bị cản. Trước khi đi Mã, hãy nhìn điểm đứng sát nó.'},
    p:{fen:'3k5/9/9/9/9/4P4/9/9/9/5K3 w', from:'e4', star:'d5', best:2, say:'Đưa Tốt qua sông, rồi đi ngang tới ngôi sao.', done:'Qua sông, Tốt đi ngang được nên mạnh hơn hẳn. Nhưng Tốt không bao giờ lùi.'},
    a:{fen:'4k4/9/9/4p4/9/9/9/9/9/3AK4 w', from:'d0', star:'f2', best:2, say:'Đưa Sĩ tới ngôi sao. Sĩ chỉ đi chéo từng ô trong cung.', done:'Sĩ luôn ở trong cung, sát bên Tướng để che chắn.'},
    e:{fen:'3k5/9/9/9/9/9/9/9/9/2E2K3 w', from:'c0', star:'g4', best:2, say:'Đưa Tượng tới ngôi sao. Mỗi nước, Tượng đi chéo đúng hai ô.', done:'Tượng không qua sông được. Nó ở nhà để phòng thủ.'}
  };
  /* The example on the first screen: a mistake many beginners make, and what it costs. The test checks it with the
   * on-device review: the Cannon takes the middle Soldier and is taken by the Horse; the Horse move is as good as the best. */
  const DEMO = {fen:'rheakae1r/9/1c4hc1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RHEAKAEHR w', played:['e2e6', 'g7e6'], better:'h0g2'};
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const act = (label, action, value = '', cls = 'primary') => `<button type="button" class="${cls}" data-guide="${action}" data-value="${esc(value)}">${label}</button>`;
  const english = () => root.CCV6UI?.language?.() === 'en';
  const picture = (piece, style = prefs.pieces) => P.picture(piece, style, english());
  const diagram = (example, style = prefs.pieces) => P.diagram(example, style, english());
  const pet = () => root.CCV6UI?.mascot?.() || '';
  const examples = kind => `<div class="guide-pair">${P.EXAMPLES[kind].map(example => `<figure>${diagram(example)}<figcaption>${example.note}</figcaption></figure>`).join('')}</div>`;
  // Like the exercises, these pages say who made them.
  const MADE = '<p class="subtle separation">Hình vẽ, thế cờ và câu chữ ở trang này do AI (Claude) soạn. Chỗ quân đi được do bộ luật của ứng dụng tính.</p>';
  // The two characters printed on a real set: Red's and Black's.
  const faces = kind => `<span class="meet-pieces">${picture(kind.toUpperCase(), 'han')}${picture(kind, 'han')}</span>`;
  // Asked once the pieces are known: only the characters, or each with its name. The same buttons stay under every board.
  const styleChoice = () => `<h3>Khi chơi, bạn muốn quân cờ hiện thế nào?</h3><div class="style-choice" role="group" aria-label="Cách hiện quân cờ">${PIECE_STYLES.map(([style, label]) => `<button type="button" data-action="pieces" data-value="${style}" aria-pressed="${prefs.pieces === style}"><span>${picture('H', style)}${picture('r', style)}</span>${label}</button>`).join('')}</div>`;

  // ---- Trainer: the page #pieces ----
  const LAST = P.ORDER.length;               // 0-6: a piece each; 7: all pieces met; 8: also tried the characters
  let step = null, board = null, chosen = null, last = null, count = 0, quiz = null;
  const lift = pos => new XQ.Position(pos.board, 'w');   // the learner moves again and again; nobody answers
  const options = (pos, from) => pos.legalMoves().filter(move => move.startsWith(from) && pos.board[XQ.index(move.slice(2))] !== 'k');
  const task = () => TASKS[P.ORDER[step]];
  function open(index) { step = index; board = task() ? XQ.Position.fromFen(task().fen) : null; chosen = task()?.from ?? null; last = null; count = 0; quiz = null; }
  const solved = () => !!task() && last?.slice(2) === task().star;
  function tap(square) {
    if (!task() || solved()) return;
    const piece = board.board[XQ.index(square)];
    if (piece !== '.' && XQ.side(piece) === 'w') { chosen = chosen === square ? null : square; return render(); }
    if (!chosen) return tapHint(piece, 'w');
    const move = chosen + square;
    if (!options(board, chosen).includes(move)) return invalidMove(null, board, move);   // says which rule stops it
    playSound(piece === '.' ? 'move' : 'capture');
    board = lift(board.play(move)); last = move; chosen = square; count++;
    if (solved()) { chosen = null; playSound('success'); reached(step + 1); }
    render();
  }
  function reached(value) { if (value > prefs.pieceStep) { prefs = CC.preferences({...prefs, pieceStep:value}); save(); } }
  // The seven pieces as buttons: the steps of the trainer, or shortcuts to the cards of the rules page.
  function row(done, action = 'piece') { const now = action === 'piece' ? step : null; return `<ol class="piece-row" aria-label="Bảy quân cờ">${P.ORDER.map((kind, i) => `<li class="${i === now ? 'now' : i < done ? 'done' : ''}"><button type="button" data-guide="${action}" data-value="${i}"${i === now ? ' aria-current="step"' : ''}>${picture(kind.toUpperCase(), 'han')}<span>${P.PIECES[kind].name}</span></button></li>`).join('')}</ol>`; }
  function trainer() {
    if (step === null) open(Math.min(prefs.pieceStep, LAST));
    const top = heading('Làm quen bảy quân cờ', '', 'howto') + (quiz && quiz.index < LAST ? '' : row(prefs.pieceStep));   // the row would give the answers away
    if (step >= LAST) return top + (quiz ? quizHTML() : finishedHTML());
    const kind = P.ORDER[step], info = P.PIECES[kind], {star, best, say, done} = task(), won = solved();
    boardFlipped = false;
    const view = boardHTML(board, {interactive:!won, chosen, last, points:!won && chosen ? options(board, chosen).map(move => move.slice(2)) : []})
      .replace(`data-square="${star}"`, `data-star data-square="${star}"`).replace(btn('⇅ Lật bàn', 'flip-board', '', 'quiet'), '');
    const now = won ? `<div class="step-card remember" role="status"><p class="step-count"><span>Quân</span> ${step + 1}/${LAST}</p><h3 aria-level="2">${count <= best ? 'Đúng rồi!' : 'Đến nơi rồi!'}</h3><p>${done}</p><div class="step-nav">${act('Đi lại', 'again', '', 'secondary')}${act(step === LAST - 1 ? 'Xong bảy quân →' : 'Quân tiếp theo →', 'piece', step + 1)}</div></div>`
      : `<div class="step-card"><p class="step-count"><span>Quân</span> ${step + 1}/${LAST}</p><h3 aria-level="2">${say}</h3><p class="subtle">Chấm xanh là chỗ đi được. Vòng đỏ là quân ăn được.</p>${count ? `<div class="step-nav">${act('Đi lại từ đầu', 'again', '', 'secondary')}</div>` : ''}</div>`;
    return `${top}<div class="learn-grid trainer"><div class="board-panel">${view}<p id="move-feedback" class="feedback" role="status"></p></div><section class="panel trainer-card">${now}<div class="meet">${faces(kind)}<h2>${info.name}</h2></div><p class="lead">${info.move}</p><p>${info.han}</p><details><summary>Khi nào quân này bị cản?</summary><p>${info.block}</p>${examples(kind)}</details><div class="button-row">${act('Bỏ qua, chơi luôn', 'play', '', 'quiet')}</div></section></div>${MADE}`;
  }
  function finishedHTML() {
    return `<section class="panel trainer-end"><div>${pet()}</div><div><h2>Bạn đã biết cách đi của cả bảy quân</h2><p class="lead">Còn một điều nữa là đủ để chơi: mục tiêu của ván cờ.</p><p>Ai làm Tướng đối phương không còn đường thoát là thắng. Đe dọa ăn Tướng gọi là chiếu. Bị chiếu thì phải gỡ ngay: dời Tướng, ăn quân đang chiếu, hoặc lấy quân khác che lại.</p>${styleChoice()}<div class="button-row">${act('Chơi ván đầu tiên với máy →', 'play')}${act('Thử nhận mặt chữ Hán', 'quiz', '', 'secondary')}</div><p class="subtle">Khi chơi, bấm vào quân nào thì bàn cờ hiện ngay chỗ quân đó đi được. Không cần nhớ hết ngay.</p></div></section>`;
  }
  // Names for the characters printed on a real set: seven questions, nothing is recorded.
  function question(index) { const kind = P.ORDER[(index * 3 + 1) % LAST], others = P.ORDER.filter(item => item !== kind), names = [0, 2, 4].map(n => others[(index + n) % others.length]); names.splice(index % 4, 0, kind); return {piece:index % 2 ? kind : kind.toUpperCase(), kind, names}; }
  function quizHTML() {
    if (quiz.index >= LAST) return `<section class="panel trainer-end"><div>${pet()}</div><div><h2>Bạn nhận ra ${quiz.right}/${LAST} quân ngay lần đầu</h2>${styleChoice()}<div class="button-row">${act('Chơi ván đầu tiên với máy →', 'play')}${act('Làm lại', 'quiz', '', 'secondary')}</div></div></section>`;
    const {piece, kind, names} = question(quiz.index);
    return `<section class="panel trainer-end quiz"><div>${picture(piece, 'han')}</div><div><p class="step-count"><span>Câu</span> ${quiz.index + 1}/${LAST}</p><h2>Đây là quân gì?</h2><div class="chips">${names.map(name => `<button type="button" data-guide="answer" data-value="${name}"${quiz.picked ? ` disabled class="${name === kind ? 'right' : name === quiz.picked ? 'wrong' : ''}"` : ''}><span>${P.PIECES[name].name}</span></button>`).join('')}</div>${quiz.picked ? `<div class="step-card remember" role="status"><h3>${quiz.picked === kind ? 'Đúng rồi!' : 'Chưa đúng'}</h3><p>${P.PIECES[kind].han}</p><div class="step-nav">${act('Tiếp →', 'next')}</div></div>` : ''}</div></section>`;
  }

  // ---- The rules with pictures: the page #rules, and a short list inside a game ----
  function pieceList() { return `<ul class="piece-list">${P.ORDER.map(kind => `<li>${picture(kind.toUpperCase(), 'han')}<p><b>${P.PIECES[kind].name}</b> <span>${P.PIECES[kind].short}</span></p></li>`).join('')}</ul>`; }
  function rules(repetition = '') {
    const cards = P.ORDER.map(kind => `<section class="panel rule-card" id="piece-${kind}" tabindex="-1"><div class="meet">${faces(kind)}<h3>${P.PIECES[kind].name}</h3></div><p>${P.PIECES[kind].move}</p><p>${P.PIECES[kind].block}</p>${examples(kind)}<p class="subtle">${P.PIECES[kind].han}</p></section>`).join('');
    return `${heading('Luật đi quân', 'Chấm xanh: chỗ đi được. Vòng đỏ: quân ăn được. Dấu chéo: chỗ không tới được.', 'howto')}<section class="panel rule-board"><div>${diagram({fen:XQ.START_FEN, note:'Bàn cờ lúc bắt đầu ván', named:true})}</div><div><h2>Bàn cờ và mục tiêu</h2><ul class="plain-list"><li><b>Quân đứng trên giao điểm</b> của các đường kẻ, không đứng trong ô vuông.</li><li><b>Sông</b> là dải ngang ở giữa. Tượng không qua được; Tốt qua rồi thì mạnh hơn.</li><li><b>Cung</b> là khung có hai đường chéo. Tướng và Sĩ chỉ ở trong đó.</li><li><b>Đỏ đi trước.</b> Mỗi lượt đi một quân.</li><li><b>Mục tiêu:</b> làm Tướng đối phương không còn đường thoát.</li></ul><div class="button-row"><a class="primary" href="#pieces">Đi thử từng quân →</a></div></div></section>${row(0, 'jump')}<div class="grid-2 rule-cards">${cards}<section class="panel rule-card"><h3>Chiếu và hết ván</h3><p>Đe dọa ăn Tướng gọi là chiếu. Không được đi nước khiến Tướng mình bị chiếu.</p><p>Bị chiếu thì có ba cách gỡ: dời Tướng, ăn quân đang chiếu, hoặc lấy quân khác che lại.</p><p>Chiếu hết hoặc hết nước hợp lệ đều là thua. Hết giờ và xin thua được ghi riêng; thỏa thuận hòa cần hai người cùng đồng ý.</p></section></div>${repetition}${MADE}`;
  }

  // ---- What this site is for, and where to start: the page #howto and the first visit to home ----
  const isNew = () => !prefs.onboarded && !state.games.length && !state.session && !state.lineSession && !Object.keys(state.records || {}).length;
  function choices() {
    const cards = [['new', 'P', 'Tôi chưa biết chơi', 'Làm quen từng quân cờ bằng hình và đi thử trên bàn. Xong là chơi được ván đầu tiên.', 'Bắt đầu từ đầu →'],
      ['beginner', 'H', 'Tôi biết luật, nhưng hay thua', 'Chơi một ván với máy. Sau ván, bạn thấy nước nào làm mình mất quân và tự tìm nước tốt hơn.', 'Chơi một ván →'],
      ['intermediate', 'R', 'Tôi chơi được rồi', 'Chọn thời gian và đối thủ, chơi với bạn bè, hoặc nhập ván cũ để xem lại.', 'Chọn ván →']];
    return `<div class="choice-cards">${cards.map(([level, piece, title, copy, go]) => `<button type="button" class="choice-card" data-guide="level" data-value="${level}">${picture(piece, 'han')}<strong>${title}</strong><span>${copy}</span><b>${go}</b></button>`).join('')}</div>`;
  }
  function welcome() {
    return isNew() ? `<div class="welcome"><div class="welcome-top">${pet()}<div><h1>Bạn chơi cờ tướng tới đâu rồi?</h1><p>Chọn một câu để Cờ Chill mở đúng chỗ cho bạn. Lúc nào cũng đổi lại được trong Cài đặt.</p></div></div>${choices()}<p class="welcome-skip">${act('Bỏ qua, xem trang chủ', 'skip', '', 'quiet')}</p></div>` : '';
  }
  function guide() {
    const uses = [['P', 'pieces', 'Chưa biết quân nào đi thế nào', 'Làm quen bảy quân cờ'], ['E', 'rules', 'Quên một luật', 'Luật bằng hình'], ['R', 'play', 'Có mười phút để chơi', 'Chơi với máy hoặc hai người một máy'],
      ['C', 'online', 'Muốn chơi với bạn ở xa', 'Phòng mời bạn qua mạng'], ['H', 'mistakes', 'Vừa thua mà không hiểu vì sao', 'Xem lại ván của bạn'], ['A', 'lessons', 'Muốn luyện theo chủ đề', 'Bài học có bàn cờ'], ['K', 'review', 'Sợ quên điều đã học', 'Lịch ôn của bạn'], ['c', 'tree', 'Không biết mở đầu ván thế nào', 'Cây khai cuộc']];
    return `${heading('Cờ Chill giúp bạn thế nào?', 'Học cờ tướng từ chính những nước bạn đã đi.')}<section class="panel tour"><div><h2>Một vòng học, khoảng 15 phút</h2><ol class="tour-steps"><li><b>Chơi một ván</b><span>Với máy, với bạn cùng máy, hoặc qua mạng.</span></li><li><b>Gặp lại nước đáng học nhất</b><span>Sau ván, máy xem lại các nước của bạn và chọn ra một nước.</span></li><li><b>Tự tìm nước tốt hơn</b><span>Trả lời ba câu ngắn, rồi đi thử. Lời giải chỉ mở sau khi bạn đã nghĩ.</span></li><li><b>Ôn lại đúng lúc</b><span>Nước đó quay lại sau một, hai ngày, rồi thưa dần, để bạn nhớ lâu.</span></li></ol></div><div class="demo" data-demo></div></section>`
      + `<h2 class="separation">Bạn đang ở đâu?</h2><p class="subtle">Đây là thông tin tự khai để chỉnh mức gợi mở, chưa phải bài kiểm tra xếp hạng.</p>${choices()}<h2 class="separation">Khi nào dùng phần nào?</h2><ul class="use-list">${uses.map(([piece, page, need, name]) => `<li><a href="#${page}">${picture(piece, 'han')}<span><small>${need}</small><b>${name}</b></span></a></li>`).join('')}</ul>`
      + `<section class="panel separation"><h3>Cách thao tác</h3><ol><li>Bấm một quân để thấy chỗ nó đi được, rồi bấm điểm muốn đến. Bấm lại quân đó để bỏ chọn.</li><li>Chưa quen chữ Hán? Bấm “Kèm tên quân” ngay dưới bàn cờ.</li><li>Nếu chưa tìm ra nước đi trong bài luyện, bấm “Gợi ý”: lần đầu bàn cờ chỉ chỗ nên nhìn, lần sau chỉ quân cần đi.</li></ol><div class="button-row">${btn('Thử một bài mẫu →', 'start', puzzleBank()[0]?.id, 'secondary')}</div><p class="subtle">Bài mẫu do AI (Codex) soạn, không phải ván của người dùng thật. Không cần nhập tuổi hoặc thông tin liên hệ để thử.</p></section>`;
  }

  // ---- What to do next, and what has changed so far ----
  const when = game => new Date(game.createdAt).getTime() || 0;
  const finished = () => state.games.filter(g => g.status?.over && g.moves?.length).sort((a, b) => when(b) - when(a));
  const record = p => state.records?.[p.id];
  // The next useful step from what is saved. Home asks only when no game is running, nothing is due and no exercise is open.
  function nextStep() {
    const games = finished();
    if (prefs.level === 'new' && prefs.pieceStep < LAST && !games.length) return {title:'Làm quen bảy quân cờ', copy:`Đã xong ${prefs.pieceStep}/${LAST} quân. Mỗi quân một bài đi thử ngắn.`, cta:`<a class="primary" href="#pieces">${prefs.pieceStep ? 'Học tiếp →' : 'Bắt đầu →'}</a>`};
    if (!games.length) return {title:'Chơi ván đầu tiên với máy', copy:'Không tính giờ. Thua cũng không sao: sau ván thường có một nước đáng học.', cta:act('Chơi ngay →', 'play')};
    if (!games[0].moments) return {title:'Nhìn lại ván vừa rồi', copy:'Máy xem lại các nước của bạn, rồi để bạn tự tìm nước tốt hơn.', cta:btn('Tìm nước đáng học nhất →', 'review-game', games[0].id)};
    const waiting = games.flatMap(g => (g.moments || []).filter(p => !record(p)?.completedAt && !record(p)?.pendingReview).sort((a, b) => momentWeight(b) - momentWeight(a)))[0];
    if (waiting) return {title:'Tự tìm nước tốt hơn', copy:'Trong ván của bạn còn một nước chưa luyện.', cta:btn('Thử ngay →', 'start', waiting.id)};
    const opening = prefs.level !== 'intermediate' && root.CCTree?.firstStep(); if (opening) return opening;
    return {title:'Chơi thêm một ván', copy:'Ván mới thường cho bạn thêm một nước để học.', cta:act('Chơi ngay →', 'play')};
  }
  // Moves the learner once got wrong in a game and later found a better one for, alone: the latest try counts.
  const found = p => { const latest = record(p)?.attempts?.at(-1); return !!latest && latest.success && !latest.assisted; };
  const ownMoments = () => finished().flatMap(g => (g.moments || []).map(p => ({p, g})));
  function loop() {
    const games = finished(), all = ownMoments().map(item => item.p), tried = all.filter(p => record(p)?.attempts?.length).length;
    const steps = [['play', 'R', 'Chơi', games.length, 'ván đã chơi'], ['mistakes', 'H', 'Nhìn lại', games.filter(g => g.moments).length, 'ván đã xem lại'], ['mistakes', 'C', 'Tự tìm', tried, 'nước đã luyện'], ['review', 'E', 'Ôn', dueRecords().length, 'bài đến hẹn']];
    return `<section class="panel loop" aria-labelledby="loop-title"><h2 id="loop-title">Vòng học của bạn</h2><ol>${steps.map(([page, piece, title, value, unit]) => `<li><a href="#${page}">${picture(piece, 'han')}<strong>${title}</strong><small><b>${value}</b> <span>${unit}</span></small></a></li>`).join('')}</ol><p>${all.length ? `<span>${`Trong ${all.length} nước từng đi chưa tốt, bạn đã tự tìm ra nước tốt hơn ở ${all.filter(found).length} nước.`}</span>${all.some(found) ? ' <a href="#profile">Xem những nước đó →</a>' : ''}` : '<span>Chơi một ván để có nước đầu tiên của riêng bạn.</span>'}</p></section>`;
  }
  // Before and after, from the learner's own games: the move played then, and the better move found since.
  function repaired() {
    const items = ownMoments().filter(({p}) => p.played && found(p)).slice(0, 6);
    return items.length ? `<section class="panel separation repaired"><h3>Nước từng đi chưa tốt, nay bạn đã tự tìm ra nước tốt hơn</h3><p class="subtle">Mũi tên cam là nước bạn đã đi trong ván. Mũi tên xanh là nước bạn tìm ra khi luyện lại.</p><div class="repaired-list">${items.map(({p, g}) => { const mine = record(p).attempts.at(-1).candidate || p.solution; return `<figure>${diagram({fen:p.fen, arrow:[p.played.move.slice(0, 2), p.played.move.slice(2)], better:[mine.slice(0, 2), mine.slice(2)], flip:XQ.Position.fromFen(p.fen).turn === 'b', note:'Nước đã đi và nước tốt hơn'})}<figcaption><b>${esc(p.title)}</b> <span>${date(g.createdAt)}</span></figcaption></figure>`; }).join('')}</div></section>` : '';
  }

  // ---- The example on the first screen: the whole loop in five pictures ----
  const DEMO_STEPS = (() => {
    const start = XQ.Position.fromFen(DEMO.fen), one = start.play(DEMO.played[0]), two = one.play(DEMO.played[1]), better = start.play(DEMO.better);
    return [{fen:start.fen(), title:'Bạn chơi một ván', text:'Đến lượt Đỏ. Pháo ăn được Tốt ở giữa.'}, {fen:one.fen(), last:DEMO.played[0], title:'Bạn chơi một ván', text:'Bạn dùng Pháo ăn Tốt. Trông có vẻ lời.'},
      {fen:two.fen(), last:DEMO.played[1], title:'Cờ Chill tìm nước đáng học', text:'Mã ăn lại Pháo. Bạn mất Pháo, đối thủ chỉ mất Tốt.'},
      {fen:start.fen(), title:'Bạn tự nghĩ lại', text:'Bàn cờ quay về trước nước đó. Bạn sẽ đi gì?'}, {fen:better.fen(), last:DEMO.better, title:'Bạn tìm ra nước tốt hơn', text:'Đưa Mã ra và giữ lại Pháo. Một, hai ngày sau, nước này quay lại để bạn ôn.'}];
  })();
  const DEMO_TIME = 4500;
  let demoStep = 0, demoTimer = null, demoPaused = false;
  const calm = () => demoPaused || !!root.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function demoHTML() {
    const item = DEMO_STEPS[demoStep], saved = prefs, flipped = boardFlipped; let view;
    prefs = {...prefs, pieces:'han'}; boardFlipped = false;
    try { view = boardHTML(XQ.Position.fromFen(item.fen), {last:item.last || null}); } finally { prefs = saved; boardFlipped = flipped; }
    return `<div class="demo-board" aria-hidden="true">${view}</div><div class="demo-text"><ol class="step-dots" aria-hidden="true">${DEMO_STEPS.map((_, i) => `<li class="${i < demoStep ? 'done' : i === demoStep ? 'now' : ''}"></li>`).join('')}</ol><p class="step-count">Ví dụ</p><h3 aria-level="2">${item.title}</h3><p>${item.text}</p><div class="demo-nav">${act(calm() ? 'Tự chạy' : 'Tạm dừng', 'demo-pause', '', 'quiet')}${act('Tiếp →', 'demo', '', 'quiet')}</div></div>`;
  }
  // Fills the place a page left for it ([data-demo]) and moves on by itself until the reader takes over.
  function demo() {
    const place = root.document?.querySelector('[data-demo]');
    if (!place || calm()) { root.clearInterval(demoTimer); demoTimer = null; }
    if (!place) return;
    if (!place.firstChild) place.innerHTML = demoHTML();
    if (!demoTimer && !calm()) demoTimer = root.setInterval(() => { if (!root.document.hidden) showDemo(demoStep + 1); }, DEMO_TIME);
  }
  function showDemo(index) { const place = root.document.querySelector('[data-demo]'), focus = place?.contains(root.document.activeElement) ? root.document.activeElement.dataset.guide : null; demoStep = index % DEMO_STEPS.length; if (place) place.innerHTML = ''; demo(); if (focus) place.querySelector(`[data-guide="${focus}"]`)?.focus({preventScroll:true}); }

  // The first game: Red, no clock, the bot on this device. Every other choice stays on the play page.
  function quickGame() {
    const running = activeGame(); if (running) return go('game/' + running.id);
    mode = 'bot'; prefs = CC.preferences({...prefs, onboarded:true});
    newGame({color:'w', seconds:0, increment:0, depth:1, engineChoice:'local'});
  }
  function onClick(event) {
    const square = event.target.closest?.('[data-square]'), button = event.target.closest?.('[data-guide]');
    if (square && route()[0] === 'pieces' && !activeGame()) { event.preventDefault(); event.stopImmediatePropagation(); return tap(square.dataset.square); }
    if (!button) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const {guide:action, value} = button.dataset;
    if (action === 'demo') { demoPaused = true; showDemo(demoStep + 1); }
    if (action === 'demo-pause') { demoPaused = !demoPaused; showDemo(demoStep); }
    if (action === 'level') {
      prefs = CC.preferences({...prefs, level:value, onboarded:true}); save();
      if (value === 'new') { step = null; go('pieces'); } else if (value === 'beginner') quickGame(); else go('play');
    }
    if (action === 'skip') { prefs = CC.preferences({...prefs, onboarded:true}); save(); render(); }
    if (action === 'play') quickGame();
    if (action === 'piece') { open(Math.max(0, Math.min(LAST, Number(value)))); if (step === LAST) reached(LAST); render(); showBoard(); }
    if (action === 'jump') { const card = root.document.getElementById('piece-' + P.ORDER[Number(value)]); card?.scrollIntoView({block:'start', behavior:calm() ? 'auto' : 'smooth'}); card?.focus({preventScroll:true}); }
    if (action === 'again') { open(step); render(); }
    if (action === 'quiz') { quiz = {index:0, right:0, picked:null}; reached(LAST + 1); render(); }
    if (action === 'answer' && quiz && !quiz.picked) { quiz.picked = value; if (value === question(quiz.index).kind) quiz.right++; render(); }
    if (action === 'next' && quiz) { quiz = {...quiz, index:quiz.index + 1, picked:null}; render(); }
  }
  let installed = false;
  function install() {
    if (installed) return; installed = true;
    // The section about repetition and rulings keeps its wording (app.js); it moves behind a summary below the pictures.
    const text = rulesPage;
    rulesPage = function rulesWithPictures() { const kept = text().match(/<h3>Lặp thế và phán quyết<\/h3>([\s\S]*?)<\/section>/)?.[1]; return rules(kept ? `<details class="panel separation"><summary>Lặp thế và phán quyết</summary>${kept}</details>` : ''); };
    howto = guide;
    document.addEventListener('click', onClick, true);
    render();
  }
  return {TASKS, DEMO, DEMO_STEPS, LAST, question, options, lift, trainer, pieceList, rules, guide, choices, welcome, nextStep, loop, repaired, demo, install};
});
