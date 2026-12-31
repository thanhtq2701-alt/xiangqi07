/* A finished game for other people. Its owner makes a link on #share/<game>; anybody who has the link replays the game on
 * #van/<id>, without an account. app/shared_games.py decides who may share what and whose name is shown. This file comes
 * only when one of these pages is opened (sharePages in app.js). It shows the moves and the result: no analysis, no notes. */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CCShare = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const ROUTE = '/api/account/shares', SIDE = {w:'Đỏ', b:'Đen'}, PAUSE = 1300;   // one move of a game that plays by itself
  const html = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const act = (label, kind, value = '', cls = 'secondary', off = false) => `<button type="button" class="${cls}" data-share="${kind}" data-value="${html(value)}"${off ? ' disabled' : ''}>${label}</button>`;
  const user = () => root.CCCloudUI?.sessionUser?.() || null, ask = (path, options) => root.CCCloudUI.snapshot().client.request(path, options);
  const address = id => `${root.location.origin}/?van=${id}${root.CCV6UI?.language?.() === 'en' ? '&lang=en' : ''}`;
  const waiting = '<section class="panel"><p class="notice"><span class="spinner"></span> <span>Đang tải…</span></p></section>';
  const failed = message => `<section class="panel"><p class="notice" role="alert">${html(message)}</p>${act('Tải lại', 'reload')}</section>`;

  // ---- What the owner sends ----
  // On this device the end of a game is kept in words, the server takes a code. A mate or a repetition is in the moves.
  const ENDS = {'Xin thua':'resigned', 'Hết thời gian':'timeout', 'Hai bên đồng ý hòa':'draw_agreed'};
  function copyOf(game) {
    if (game.mode === 'online') return {gameId:game.id};   // the server has its own record
    const reason = ENDS[game.status.reason] || '', winner = reason && reason !== 'draw_agreed' ? game.status.winner : null;
    return {gameId:game.id, mode:game.mode, player:game.player, level:game.mode === 'bot' && game.level || null, initialFen:game.initialFen, moves:game.moves.map(({move}) => move), winner, reason};
  }

  // ---- #share: the owner's links ----
  let mine = {}, visit = null;   // mine: {who, list, error} of the account that is signed in
  async function load() {
    const who = user()?.id; mine = {who};
    try { const {shares} = await ask(ROUTE); if (mine.who === who) mine = {who, list:shares}; } catch (error) { if (mine.who === who) mine = {who, error:error.message}; }
    if (route()[0] === 'share') render();
  }
  function ownerPage(id) {
    const game = id && state.games.find(item => item.id === id);
    if (id && !game) return empty('Không tìm thấy ván', 'Mở lại từ danh sách ván.', 'mistakes', 'Mở ván của tôi');
    if (game && (!game.status?.over || !game.moves.length)) return empty('Chưa chia sẻ được ván này', 'Chỉ chia sẻ được ván đã kết thúc và có ít nhất một nước đi.', 'mistakes', 'Mở ván của tôi');
    const top = game ? heading('Chia sẻ ván này', 'Gửi một link để người khác xem lại ván đã xong.', 'replay/' + game.id) : heading('Ván bạn đang chia sẻ', 'Ai có link đều xem được những ván này.', 'account');
    if (!user()) return `${top}<section class="panel"><h2>Cần tài khoản để tạo link</h2><p>Ván sẽ nằm trên máy chủ để người khác mở được, và chỉ bạn tắt được link. Người xem thì không cần tài khoản.</p><a class="primary" href="#account">Đăng nhập hoặc tạo tài khoản</a></section>`;
    // Another device may have changed the list, so every visit asks again.
    if (visit !== root.location.hash || mine.who !== user().id) { visit = root.location.hash; load(); }
    return top + (mine.error ? failed(mine.error) : !mine.list ? waiting : game ? gameHTML(game, mine.list.find(item => item.gameId === id)) : listHTML(mine.list));
  }
  function seenHTML(game) {
    const open = user().profileVisibility === 'public' && !user().profileHidden && user().role === 'user', named = ['bot', 'online'].includes(game.mode);
    return `<h2>Người có link thấy gì?</h2><ul class="plain-list"><li>Mọi nước đi và kết quả của ván.</li>${!named ? '<li>Không thấy tên ai.</li>' : open ? '<li>Tên hiển thị của bạn, vì hồ sơ của bạn đang công khai.</li>' : '<li>Không thấy tên bạn, chỉ thấy “Người chia sẻ”, vì hồ sơ của bạn đang riêng tư.</li>'}${game.mode === 'online' ? '<li>Tên đối thủ chỉ hiện khi hồ sơ của họ đang công khai.</li>' : ''}<li>Không thấy ghi chú, câu trả lời hay phần học của bạn.</li></ul>${named ? '<p><a class="quiet" href="#account">Đổi hồ sơ công khai hay riêng tư</a></p>' : ''}`;
  }
  function gameHTML(game, link) {
    const picture = root.CCPieces?.diagram({fen:game.fen, flip:game.mode !== 'local' && game.player === 'b', note:'Thế cờ cuối ván'}, prefs.pieces, root.CCV6UI?.language?.() === 'en') || '';
    const ready = link && `<p class="public-link"><code data-no-translate>${html(address(link.id))}</code></p><div class="button-row position-actions">${act('Sao chép link', 'copy', link.id, 'primary')}${root.navigator?.share ? act('Gửi qua ứng dụng khác', 'send', link.id) : ''}<a class="secondary" href="#van/${html(link.id)}">Xem như người nhận</a>${act('Tắt link', 'end', link.id, 'quiet')}</div>`;
    return `<section class="panel moment-top"><div class="moment-board">${picture}</div><div>${seenHTML(game)}${ready || `<div class="button-row">${act('Tạo link', 'create', game.id, 'primary')}</div>`}<p class="subtle">Tắt link hoặc xóa ván thì không ai mở được link nữa.</p></div></section><p class="separation"><a class="quiet" href="#share">Mọi ván bạn đang chia sẻ →</a></p>`;
  }
  function listHTML(list) {
    if (!list.length) return empty('Bạn chưa chia sẻ ván nào', 'Mở một ván đã xong, rồi bấm “Chia sẻ ván này”.', 'mistakes', 'Mở ván của tôi');
    const row = item => { const game = state.games.find(({id}) => id === item.gameId); return `<div class="list-row"><div class="row-main"><div><h3 aria-level="2">${html(game?.title || 'Ván đã chia sẻ')}</h3><p><span>Chia sẻ ngày</span> ${root.CCPublic.dayText(item.createdAt)}</p></div></div><div class="button-row"><a class="secondary" href="#${game ? 'share/' + html(game.id) : 'van/' + html(item.id)}">${game ? 'Xem link' : 'Xem ván'}</a>${act('Tắt link', 'end', item.id, 'quiet')}</div></div>`; };
    return `<div class="list">${list.map(row).join('')}</div>${list.length > 1 ? `<div class="button-row">${act('Tắt tất cả link', 'end-all', '', 'danger')}</div>` : ''}`;
  }

  // ---- #van: what anybody with the link sees ----
  let seen = {}, turned = null, timer = null, pressedAt = 0;   // seen: {id, game, error, gone}; pressedAt: a finger or the mouse is down
  async function look(id) {
    stop(); seen = {id};
    try { const game = await ask('/api/public/games/' + id); if (seen.id === id) seen = {id, game:played(game)}; } catch (error) { if (seen.id === id) seen = {id, error:error.message, gone:error.code === 'share_not_found'}; }
    if (route()[0] === 'van') { render(); showBoard(); }
  }
  // The rules of this page play every move again, so a game is shown only when it can really be played.
  function played(data) {
    let pos = root.XQ.Position.fromFen(data.initialFen);
    return {...data, moves:data.moves.map(move => { const next = pos.play(move), step = {move, before:pos.fen(), after:next.fen(), side:pos.turn}; pos = next; return step; })};
  }
  function ending(game) {
    const words = root.CCPublic.reasonText(game.reason);
    if (game.winner) return [SIDE[game.winner] + ' thắng', words];
    if (['draw_agreed', 'repetition'].includes(game.reason)) return ['Hòa', words];
    // In a game from a device a repetition is worked out from the moves, by the rules that ended the game there.
    const told = ['bot', 'local'].includes(game.mode) ? root.CC.repetitionStatus(game.initialFen, game.moves) : {};
    return told.over ? [told.winner ? SIDE[told.winner] + ' thắng' : 'Hòa', told.reason] : told.needsVerification ? ['Cần kiểm chứng phán quyết', told.reason] : ['Ván không ghi kết quả', words];
  }
  const ORIGIN = {online:'Ván online giao hữu, do máy chủ Cờ Chill ghi lại khi hai người chơi.', bot:'Ván với máy, do người chia sẻ gửi lên. Máy chủ chỉ kiểm tra rằng mọi nước đều đúng luật.',
    local:'Ván hai người trên một máy, do người chia sẻ gửi lên. Máy chủ chỉ kiểm tra rằng mọi nước đều đúng luật.', import:'Biên bản do người chia sẻ nhập vào. Máy chủ chỉ kiểm tra rằng mọi nước đều đúng luật.'};
  function viewer(id) {
    if (seen.id !== id) look(id);
    const top = heading('Ván cờ được chia sẻ', seen.gone ? '' : 'Xem lại từng nước trên bàn cờ.', 'home');
    if (seen.gone) return `${top}<section class="panel empty nothing-yet">${root.CCV6UI?.mascot?.() || ''}<h2>Không mở được ván này</h2><p>Link này đã tắt hoặc không đúng. Hãy hỏi lại người gửi.</p><a class="primary" href="#home">Về trang chủ</a></section>`;
    if (!seen.game) return top + (seen.error ? failed(seen.error) : waiting);
    const {game} = seen, all = game.moves.length;
    if (turned !== root.location.hash) { turned = root.location.hash; replayIndex = 0; boardFlipped = game.side === 'b'; }
    replayIndex = Math.max(0, Math.min(replayIndex, all));
    const last = game.moves[replayIndex - 1], pos = root.XQ.Position.fromFen(last?.after || game.initialFen), [result, how] = ending(game);
    const said = last ? lastSaid({mode:'local', moves:[last]}) : 'Thế cờ ban đầu', above = boardFlipped ? 'w' : 'b';
    const who = side => { const {name, kind, publicId} = game.players[side] || {}; return `<div class="board-meta"><span class="player-pill"><i class="player-dot${side === 'b' ? ' black' : ''}"></i><span>${SIDE[side]}</span>${name ? `<b>${kind === 'public' ? `<a data-no-translate href="#u/${html(publicId)}">${html(name)}</a>` : html(name)}</b>` : ''}</span>${game.winner === side ? '<span class="pill">Thắng</span>' : ''}</div>`; };
    const board = boardHTML(pos, {last:last?.move || null, said}), cut = board.indexOf('<div class="board-tools">'), step = (words, label, name, off) => `<button type="button" class="secondary" data-action="${name}" aria-label="${label}"${off ? ' disabled' : ''}>${words}</button>`;
    return `${top}<div class="learn-grid share-view"><div class="board-panel">${who(above)}${board.slice(0, cut)}${who(above === 'w' ? 'b' : 'w')}<div class="button-row share-steps">${step('← <span>Trước</span>', 'Nước trước', 'replay-prev', !replayIndex)}<span class="pill">${replayIndex} / ${all}</span>${step('<span>Sau</span> →', 'Nước tiếp', 'replay-next', replayIndex === all)}${act(timer ? 'Dừng' : 'Tự chạy', 'run', '', 'primary')}</div>${board.slice(cut)}</div>`
      + `<section class="panel"><h2>${result}</h2><p>${how ? `<span>${html(how)}</span> · ` : ''}<span>${Math.ceil(all / 2)} nước</span></p><p><span>${said}</span>${last ? ` <span class="tiny-badge">${html(root.CC.notateMove(last.before, last.move))}</span>` : ''}</p>${notationTable(game, true, replayIndex)}<div class="button-row">${playFrom(pos, game.side || pos.turn)}${act('Lưu vào Ván của tôi', 'save', '', 'quiet')}</div><div class="copy-row">${copyFen(pos)}</div><p class="subtle">${ORIGIN[game.mode] || ''}</p></section></div>`
      + (user() ? '' : '<section class="panel separation"><h2>Chơi thử một ván của bạn</h2><p>Trên Cờ Chill, bạn chơi với máy hoặc bạn bè, rồi học từ chính nước mình đi sai. Miễn phí, không cần tài khoản.</p><a class="primary" href="#play">Chơi một ván →</a></section>');
  }
  function stop() { clearInterval(timer); timer = null; }
  function next() {
    const {game} = seen, move = game.moves[replayIndex]; if (!move) { stop(); return render(); }
    const step = root.CCSteps.half(root.XQ.Position.fromFen(move.before), move.move); replayIndex++; if (replayIndex === game.moves.length) stop();
    playSound(step.check ? 'check' : step.taken ? 'capture' : 'move'); render();
  }
  function run() {
    if (timer) { stop(); return render(); }
    if (replayIndex === seen.game.moves.length) replayIndex = 0;
    timer = setInterval(() => document.hidden || Date.now() - pressedAt < 3000 || next(), PAUSE); next();
  }

  // ---- Both pages ----
  function page(name, id) { return name === 'van' ? viewer(id) : ownerPage(id); }
  // task answers with the new list. It counts for the account that asked, and by then the person may be on another page.
  async function change(button, done, task) {
    const who = user()?.id; button.disabled = true;
    try { const list = await task(); if (mine.who === who) mine = {who, list}; seen = {}; if (route()[0] === 'share') render(); toast(done); } catch (error) { toast(error.message); } finally { button.disabled = false; }
  }
  async function press(kind, value, button) {
    if (kind === 'reload') { seen = {}; visit = null; return render(); }
    if (kind === 'run') return run();
    if (kind === 'save') { const {game} = seen; return newGame({fen:game.initialFen, moves:game.moves.map(({move}) => move), imported:true, color:game.side || 'w'}); }
    if (kind === 'copy') return navigator.clipboard.writeText(address(value)).then(() => toast('Đã sao chép link. Bạn có thể gửi cho người khác.'), () => toast('Không chép tự động được. Hãy tự chép: ' + address(value)));
    if (kind === 'send') return navigator.share({title:'Cờ Chill', url:address(value)}).catch(() => {});   // closed without sending
    if (kind === 'create') return change(button, 'Đã tạo link.', async () => {
      const {share} = await ask(ROUTE, {method:'POST', body:copyOf(state.games.find(game => game.id === value))});
      return [share, ...(mine.list || []).filter(item => item.id !== share.id)];
    }).then(() => document.querySelector('[data-share="copy"]')?.focus());
    if (!confirm(kind === 'end' ? 'Tắt link này? Người có link sẽ không mở được ván nữa. Nếu bạn chia sẻ lại, link sẽ khác.' : 'Tắt tất cả link? Người có link sẽ không mở được ván nào nữa.')) return;
    return change(button, kind === 'end' ? 'Đã tắt link.' : 'Đã tắt tất cả link.', async () => (await ask(ROUTE + (kind === 'end' ? '/' + value : ''), {method:'DELETE', body:{}})).shares);
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('click', event => {
      const button = event.target.closest?.('[data-share]'); if (button) return press(button.dataset.share, button.dataset.value, button);
      // Whoever steps through the game by hand has taken over.
      if (timer && event.target.closest?.('[data-action^="replay-"]')) { stop(); render(); }
    });
    // The page is drawn again with every move. Between press and release that would swallow the click, so the next move waits.
    document.addEventListener('pointerdown', () => { pressedAt = Date.now(); }, true);
    for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, () => { pressedAt = 0; }, true);
    root.addEventListener('hashchange', () => { if (route()[0] !== 'van') { stop(); turned = null; } if (route()[0] !== 'share') visit = null; });
  }
  return Object.freeze({page, copyOf, played, ending, press, address});
});
