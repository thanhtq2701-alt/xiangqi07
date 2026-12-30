/* A model game each week: a finished game with a few stops where the reader chooses a move first. The games are in
 * model-games-data.js, which comes when somebody opens the page. The move of the game and the words about it appear only after a choice, or when the reader asks
 * to see it. Nothing is saved and nothing is graded: a choice stays in this tab. */
(function (root, factory) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const api = factory(root, node ? require('./model-games-data.js') : root.CCModelGames, node ? require('./xiangqi.js') : root.XQ, node ? require('./lesson-steps.js') : root.CCSteps);
  if (node) module.exports = api;
  root.CCModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root, DATA, XQ, S) {
  'use strict';
  const DAY = 86400000, SIDE = {w:'Đỏ', b:'Đen'};
  const html = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fours = text => text.match(/.{4}/g) || [];
  // Every visit needs the names and the numbers of stops: [id, [Vietnamese, English], stops]. The games themselves follow.
  const LIST = [
    ['unguarded-pieces', ['Quân nào không có ai giữ?', 'Which piece has no defender?'], 5],
    ['soldier-across-the-river', ['Con Tốt qua sông', 'A Soldier across the river'], 5],
    ['both-sides-attack', ['Hai bên cùng tấn công', 'Both sides attack'], 5],
    ['winning-as-black', ['Cầm Đen mà thắng', 'Winning as Black'], 5],
    ['coming-back', ['Thua thế rồi gỡ lại', 'Coming back from behind'], 4],
    ['keep-a-small-lead', ['Lấy lợi nhỏ, giữ tới cuối', 'Win a little, keep it to the end'], 4]
  ];
  const GAMES = [];
  function store(data) { DATA = data; GAMES.push(...data.map(game => Object.freeze({...game, moves:Object.freeze(fours(game.moves))}))); }
  if (DATA) store(DATA);
  // index.html names the file with its version, in a script element that a browser does not run.
  let asked = '';
  function load() {
    const src = document.querySelector('script[data-model-games]')?.getAttribute('src'), script = document.createElement('script'), shown = () => { if (route()[0] === 'model') render(); };
    asked = 'yes'; script.src = src; script.onerror = () => { asked = 'failed'; shown(); };
    script.onload = () => { if (!root.CCModelGames) return script.onerror(); store(root.CCModelGames); root.CCI18nEN?.addEntries(pairs()); shown(); };
    document.head.append(script);
  }
  function waitHTML() {
    if (!asked) load();
    return `${heading('Ván mẫu', 'Xem một ván trọn vẹn và tự chọn nước ở những chỗ đáng nghĩ.', 'lessons')}<section class="panel">${asked === 'failed' ? `<p>Chưa tải được ván mẫu. Kiểm tra mạng rồi thử lại.</p>${act('Tải lại', 'load')}` : '<p class="notice"><span class="spinner"></span> <span>Đang tải ván mẫu…</span></p>'}</section>`;
  }
  const find = id => GAMES.find(game => game.id === id) || null;
  // The weeks run from Monday to Sunday in Vietnam time, like the week calendar; the games come back in the same order.
  const weekOf = (now = Date.now()) => Math.floor((Math.floor((now + 7 * 3600000) / DAY) + 3) / 7);
  const ofWeek = (now = Date.now()) => GAMES[weekOf(now) % LIST.length];
  // Vietnamese and English of every text; v6-ui.js gives them to the English interface once every file has loaded.
  function pairs() {
    return !DATA ? LIST.map(item => item[1]) : DATA.flatMap(game => [game.title, game.intro, ...Object.values(game.notes), ...Object.values(game.stops).flatMap(stop => [stop.ask, stop.why]), ...game.keep]);
  }
  // Every position of a game, played out once: the page asks for them again with every step.
  const played = new Map();
  function position(game, ply) {
    if (!played.has(game.id)) played.set(game.id, [XQ.Position.fromFen(XQ.START_FEN)]);
    const known = played.get(game.id); while (known.length <= ply) known.push(known.at(-1).play(game.moves[known.length - 1]));
    return known[ply];
  }
  const stopsOf = game => Object.keys(game.stops).map(Number);
  // What to say about a choice. Only moves the engine really scored close are called close; for the others the page
  // offers the comparison instead of a verdict.
  function reply(game, at, move) {
    if (!move) return 'Bạn chọn xem nước trong ván.';
    if (move === game.moves[at]) return 'Bạn chọn đúng nước trong ván.';
    if (!fours(game.stops[at].near).includes(move)) return 'Bạn chọn nước khác với ván. Mở “Các phương án của máy” ở dưới để so hai nước.';
    return position(game, at).play(move).legalMoves().length ? 'Bạn chọn nước khác với ván, nhưng Pikafish chấm gần bằng.' : 'Nước bạn chọn cũng chiếu hết.';
  }

  // ---- The page #model ----
  let now = null, installed = false;      // now: {id, ply, picks:{at: move or null}, pick}
  const act = (label, kind, value = '', cls = 'primary', off = false) => `<button type="button" class="${cls}" data-model="${kind}" data-value="${html(value)}" ${off ? 'disabled' : ''}>${label}</button>`;
  const waiting = () => now && find(now.id).stops[now.ply] && !(now.ply in now.picks);
  function start(id) { now = {id, ply:0, picks:{}, pick:null}; selected = null; }
  function card(level = 2) {
    const [id, title, stops] = LIST[weekOf() % LIST.length];
    return `<section class="panel week-game" aria-labelledby="week-game-title"><div><p class="eyebrow">Ván mẫu tuần này</p><h${level} id="week-game-title">${html(title[0])}</h${level}><p>${`${stops} chỗ dừng để bạn tự nghĩ, khoảng 5 phút.`}</p></div><a class="secondary" href="#model/${id}">Xem ván mẫu →</a></section>`;
  }
  const origin = () => `<details class="separation"><summary>Các ván này từ đâu ra?</summary><p>Đây là ván máy đấu máy, không phải ván của kỳ thủ. Pikafish cầm cả hai bên, mỗi bên ở một cấp máy của Cờ Chill.</p><p>Claude (AI) chọn chỗ dừng và viết lời giảng. Bộ luật chạy lại mọi nước; Pikafish chấm điểm các chỗ dừng. Chưa có người chơi giỏi duyệt.</p></details>`;
  function listHTML() {
    const week = ofWeek();
    return `${heading('Ván mẫu', 'Xem một ván trọn vẹn và tự chọn nước ở những chỗ đáng nghĩ.', 'lessons')}<section class="panel"><p>Mỗi tuần Cờ Chill giới thiệu một ván. Bạn xem lúc nào cũng được, kể cả ván của tuần khác.</p><div class="list">${[week, ...GAMES.filter(game => game !== week)].map(game => `<div class="list-row"><div><h3 aria-level="2">${html(game.title[0])}</h3><p>${game === week ? '<span class="tiny-badge">Tuần này</span> ' : ''}<span class="tiny-badge">${game.winner === 'w' ? 'Bạn cầm Đỏ' : 'Bạn cầm Đen'}</span> <span class="tiny-badge">${`${Math.ceil(game.moves.length / 2)} nước`}</span> <span class="tiny-badge">${`${stopsOf(game).length} chỗ dừng`}</span></p></div><a class="${game === week ? 'primary' : 'secondary'}" href="#model/${game.id}">Xem ván →</a></div>`).join('')}</div>${origin()}</section>`;
  }
  // Where the reader may compare several moves of the engine: only at a stop that is answered.
  const placeOf = (game, at) => ({pos:position(game, at), me:game.winner, selected:now.picks[at] || game.moves[at], back:'← Quay lại ván mẫu', request:{purpose:'lesson', fen:position(game, at).fen()},
    labels:[{move:game.moves[at], text:'Nước trong ván', lesson:true}, ...(now.picks[at] ? [{move:now.picks[at], text:'Nước bạn chọn'}] : [])]});
  const dots = game => `<ol class="step-dots" aria-hidden="true">${stopsOf(game).map(at => `<li class="${at in now.picks ? 'done' : at === now.ply ? 'now' : ''}"></li>`).join('')}</ol>`;
  const count = game => `<p class="step-count">${now.ply ? `<span>${`Nước ${now.ply}/${game.moves.length}`}</span>` : '<span>Thế cờ ban đầu</span>'}</p>`;
  function nav(game) {
    const next = stopsOf(game).find(at => at >= now.ply && !(at in now.picks)), end = now.ply === game.moves.length;
    return `<div class="step-nav">${act('← Trước', 'back', '', 'secondary', !now.ply)}${end ? act('Xem lại từ đầu', 'again', '', 'secondary') : act('Tiếp →', 'next')}</div>${end || next === now.ply ? '' : act(next === undefined ? 'Tới hết ván ⇥' : 'Tới chỗ dừng tiếp theo ⇥', 'jump', next ?? game.moves.length, 'quiet model-jump')}`;
  }
  function questionHTML(game) {
    const pos = position(game, now.ply), stop = game.stops[now.ply];
    return `<div class="step-card">${dots(game)}${count(game)}<h3 aria-level="2">Bạn đi nước nào?</h3><p>${html(stop.ask[0])}</p><p aria-live="polite">${now.pick ? `<span>Bạn chọn:</span> <b>${html(CC.notateMove(pos, now.pick))}</b>` : 'Bấm quân, rồi bấm chỗ đến.'}</p><div class="step-nav">${act('← Trước', 'back', '', 'secondary', !now.ply)}${act('Xem nước đi →', 'answer', '', 'primary', !now.pick)}</div></div>${now.pick ? '' : act('Tôi chưa nghĩ ra, cho xem', 'answer', '', 'quiet')}`;
  }
  function storyHTML(game, line) {
    if (line) return line.card;
    const at = now.ply - 1, end = now.ply === game.moves.length;
    if (at < 0) return `<div class="step-card">${dots(game)}${count(game)}<h3 aria-level="2">${game.winner === 'w' ? 'Bạn cầm Đỏ' : 'Bạn cầm Đen'}</h3><p>${html(game.intro[0])}</p>${nav(game)}</div>`;
    const pos = position(game, at), move = game.moves[at], stop = at in now.picks ? game.stops[at] : null, note = game.notes[at];
    const kept = end ? `<h3 aria-level="2">Ba điều mang về</h3><ul class="plain-list">${game.keep.map(text => `<li>${html(text[0])}</li>`).join('')}</ul>` : '';
    return `<div class="step-card${end ? ' remember' : ''}" aria-live="polite">${dots(game)}${count(game)}<h3 aria-level="2">${S.say(SIDE[pos.turn], S.half(pos, move))}</h3><p class="step-notation"><span>Ghi trong biên bản:</span> <b>${html(CC.notateMove(pos, move))}</b></p>${stop ? `<p class="model-reply">${reply(game, at, now.picks[at])}</p><p>${html(stop.why[0])}</p>` : note ? `<p>${html(note[0])}</p>` : ''}${kept}${nav(game)}</div>`;
  }
  function page(id) {
    if (!DATA) return waitHTML();
    if (!id) return listHTML();
    const game = find(id); if (!game) return empty('Không có ván mẫu này', 'Chọn lại từ danh sách ván mẫu.', 'model', 'Xem các ván mẫu');
    if (now?.id !== id) start(id);
    // app.js turns the board to the learner's side only for its own pages (ownSide).
    if (turned !== root.location?.hash) { turned = root.location?.hash; boardFlipped = game.winner === 'b'; }
    const asking = waiting(), at = now.ply - 1, place = !asking && at >= 0 && at in now.picks && root.CCLines ? placeOf(game, at) : null, line = place && root.CCLines.open(place), step = line?.steps[line.at];
    const pos = step ? XQ.Position.fromFen(step.fen) : position(game, now.ply), end = now.ply === game.moves.length;
    const board = boardHTML(pos, step ? {last:step.last || null, mark:step.mark || null} : {interactive:!!asking, chosen:selected, mark:asking ? now.pick : null, last:game.moves[at] || null});
    return `${heading(game.title[0], 'Ván mẫu', 'model')}<div class="learn-grid"><div class="board-panel">${board}<p id="move-feedback" class="feedback" role="status"></p></div><section class="panel learning-panel">${asking ? questionHTML(game) : storyHTML(game, line)}${place ? root.CCLines.panel(place) : ''}${asking || step ? '' : `<div class="button-row">${end ? act('Luyện bài cùng kỹ năng →', 'practice', game.skill, 'secondary') + '<a class="quiet" href="#model">Xem ván mẫu khác</a>' : copyFen(pos) + playFrom(pos, game.winner)}</div>`}<p class="subtle">${`Đỏ: máy cấp ${game.levels[0]}. Đen: máy cấp ${game.levels[1]}. Ván máy đấu máy, lời giảng do Claude (AI) viết.`}</p></section></div>`;
  }
  let turned = null;
  function tap(square) {
    if (!waiting()) return;
    const pos = position(find(now.id), now.ply), piece = pos.board[XQ.index(square)];
    if (piece !== '.' && XQ.side(piece) === pos.turn) { selected = selected === square ? null : square; return render(); }
    if (!selected) return tapHint(piece, pos.turn);
    const move = selected + square; if (!pos.legalMoves().includes(move)) return invalidMove(null, pos, move);
    selected = null; now.pick = move; playSound('move'); render();
  }
  function press(kind, value) {
    if (kind === 'load') { asked = ''; return render(); }
    if (!now) return;
    const game = find(now.id), from = now.ply; selected = null;
    if (kind === 'practice') { root.CCPractice?.choose(); root.CCPractice?.choose('skill', value); return go('find'); }
    if (kind === 'answer') { if (!waiting()) return; now.picks[now.ply] = now.pick; now.ply++; }
    else if (kind === 'again') now.ply = 0;
    else if (kind === 'back') now.ply = Math.max(0, now.ply - 1);
    else if (waiting()) return;                       // no way past a question without an answer
    else if (kind === 'next') now.ply = Math.min(game.moves.length, now.ply + 1);
    else if (kind === 'jump') now.ply = stopsOf(game).find(at => at >= now.ply && !(at in now.picks)) ?? game.moves.length;
    now.pick = null;
    if (now.ply === from + 1) { const step = S.half(position(game, from), game.moves[from]); playSound(step.check ? 'check' : step.taken ? 'capture' : 'move'); }
    render(); if (typeof showStep === 'function') showStep();
  }
  function install() {
    if (installed) return; installed = true;
    document.addEventListener('click', event => {
      const button = event.target.closest?.('[data-model]'); if (button) return press(button.dataset.model, button.dataset.value);
      const square = event.target.closest?.('[data-square]'); if (square && route()[0] === 'model' && !activeGame()) tap(square.dataset.square);
    });
  }
  if (typeof document !== 'undefined' && document.addEventListener) install();
  return Object.freeze({GAMES, find, weekOf, ofWeek, pairs, position, stopsOf, reply, card, page, press, tap});
});
