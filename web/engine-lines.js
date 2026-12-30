/* Several moves the engine considers in one position, with its score and how far it looked. Only where the answer is
 * open already: the explanation of an exercise, and a finished game that was reviewed (app.js decides, see linesHere).
 * Signed in, Pikafish on the server answers; a guest gets the search on the device. One never stands in for the other.
 * Every line was replayed through the rules (engine-client.js). Nothing is saved: the answers live in this tab. */
(function (root, factory) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const api = factory(root, node ? require('./xiangqi.js') : root.XQ, node ? require('./lesson-steps.js') : root.CCSteps);
  if (node) module.exports = api;
  root.CCLines = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root, XQ, Steps) {
  'use strict';
  const SHOWN = 5;                               // half-moves of a line that are shown
  const EVEN = 50, CLEAR = 200, WINNING = 500;   // where the page changes its words; hand-picked, told to the reader
  const html = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // me: the learner's colour, or null in a game of two people on one device.
  const who = (side, me) => !me ? side === 'w' ? 'Đỏ' : 'Đen' : side === me ? 'Bạn' : 'Đối thủ';

  // A score in words. The engine gives it for the side to move; the reader wants to know who is better, and by how much.
  function worth(line, turn, me = null) {
    const score = line.score, leader = who(score < 0 ? XQ.other(turn) : turn, me), size = Math.abs(score);
    // A bound says "this good or better" for the side to move: for the side that leads it is the least or the most.
    const bound = !line.bound || line.bound === 'exact' ? '' : (line.bound === 'lowerbound') === (score >= 0) ? 'ít nhất' : 'nhiều nhất';
    if (line.score_type === 'mate') return bound === 'nhiều nhất' || !size ? 'Máy chưa tính xong điểm của nước này' : `${leader} chiếu hết trong ${size} nước${bound ? ' hoặc nhanh hơn' : ''}`;
    if (!size) return 'Hai bên ngang nhau · 0 điểm';
    return `${leader} ${size < EVEN ? 'hơn rất ít' : size < CLEAR ? 'nhỉnh hơn' : size < WINNING ? 'có lợi rõ' : 'thắng thế'} · ${bound ? bound + ' ' : ''}${size} điểm`;
  }
  // The line as a walk on the board, told only by what happens there.
  function walk(pos, line, me = null) {
    const steps = [{fen:pos.fen(), mark:line.move, title:'Thế cờ lúc đó', text:['Mũi tên là nước đang xem.']}], pv = line.pv.slice(0, SHOWN);
    pv.forEach((move, i) => {
      const step = Steps.half(pos, move), fen = pos.fen();
      steps.push({fen:step.next.fen(), last:move, title:['Nước đang xem', 'Bên kia có thể đáp'][i] || 'Tiếp theo', text:[Steps.say(who(pos.turn, me), step)], notation:{fen, move}});
      pos = step.next;
    });
    if (line.pv.length > SHOWN) steps.at(-1).text.push(`Máy còn tính tiếp, trang chỉ hiện ${SHOWN} nước đầu của dòng này.`);
    return steps;
  }

  // ---- The panel ----
  const found = new Map();              // what the engine answered, for each position asked in this tab
  let here = null, waiting = null, failed = null, shown = null, installed = false;
  const signedIn = () => !!root.CCCloudUI?.snapshot?.().client?.session?.authenticated;
  const nameOf = place => [signedIn() ? 'server' : 'device', place.pos.fen(), place.selected || ''].join('|');
  const rows = answer => [...answer.candidates, ...(answer.selected && !answer.candidates.some(line => line.move === answer.selected.move) ? [answer.selected] : [])];
  function meaning(answer) {
    return `<details class="separation"><summary>Điểm và độ sâu nghĩa là gì?</summary><p>Máy tự chấm điểm: càng nhiều điểm thì bên đó càng có lợi. Điểm không phải Elo và không phải tỷ lệ thắng.</p>${answer.fallback ? '<p>Máy trên thiết bị cộng giá trị quân: Tốt 100, Sĩ và Tượng 200, Mã 400, Pháo 450, Xe 900. Quân đi được nhiều ô thì thêm một ít.</p>' : ''}<p>Độ sâu là số nước máy nhìn trước, đếm cả hai bên. Nhìn xa hơn thì điểm đáng tin hơn, nhưng vẫn có thể sai.</p><p>Trang gọi là "nhỉnh hơn" từ ${EVEN} điểm, "có lợi rõ" từ ${CLEAR} điểm và "thắng thế" từ ${WINNING} điểm. Các mốc này do trang tự đặt.</p></details>`;
  }
  function body() {
    const key = here.key, answer = found.get(key), ask = label => `<button type="button" class="secondary" data-lines="ask" ${waiting ? 'disabled' : ''}>${label}</button>`;
    if (waiting === key) return '<p class="notice"><span class="spinner"></span> <span>Máy đang tính các phương án…</span></p>';
    if (!answer) return `${failed?.key === key ? `<p class="notice">${html(failed.message)}</p>` : '<p class="subtle">Tối đa ba nước máy chấm cao nhất ở thế này, kèm điểm và độ sâu.</p>'}${ask(failed?.key === key ? 'Thử lại' : 'Xem các phương án của máy')}`;
    const turn = here.pos.turn, labels = move => here.labels.filter(label => label.move === move).map(label => `<span class="tiny-badge">${label.text}</span>`).join(' ');
    const missing = here.labels.find(label => label.lesson && !rows(answer).some(line => line.move === label.move));
    return `<p class="subtle"><span>${html(answer.engine_name)}</span> · <span>độ sâu ${answer.search?.depth || 0}</span></p><ol class="line-list">${rows(answer).map((line, i) => `<li${shown?.key === key && shown.index === i ? ' class="now"' : ''}>${i >= answer.candidates.length ? '<p class="subtle">Ngoài các phương án trên:</p>' : ''}<p><b>${html(root.CC.notateMove(here.pos, line.move))}</b> ${labels(line.move)}</p><p>${Steps.say(who(turn, here.me), Steps.half(here.pos, line.move))}</p><p class="line-score">${worth(line, turn, here.me)}</p><button type="button" class="quiet" data-lines="show" data-value="${i}" aria-pressed="${shown?.key === key && shown.index === i}">Xem trên bàn cờ</button></li>`).join('')}</ol>${missing ? '<p class="notice">Nước trong lời giải không nằm trong các nước máy chấm cao nhất ở lần tìm này. Lời giải chọn nước để học, máy chỉ xếp theo điểm.</p>' : ''}<p class="subtle">${answer.fallback ? 'Máy trên thiết bị chỉ nhìn trước vài nước. Đăng nhập để Pikafish trên máy chủ tính, mạnh hơn nhiều.' : 'Pikafish trên máy chủ, tìm kiếm có giới hạn; không phải chứng minh.'}</p>${meaning(answer)}`;
  }
  // place: {pos, me, selected, labels:[{move, text, lesson}], request, back, level: of the heading of a walk}. Remembers it for the buttons.
  function panel(place) {
    here = {...place, labels:place.labels || []}; here.key = nameOf(here);
    if (shown && shown.key !== here.key) shown = null;
    return `<section class="engine-lines separation" aria-labelledby="lines-title"><h3 id="lines-title" tabindex="-1">Các phương án của máy</h3><p id="lines-status" class="sr-only" role="status"></p><div id="lines-body">${body()}</div></section>`;
  }
  // The walk of the line that was opened, or null: then the page shows what it showed before.
  function open(place) {
    const key = nameOf(place), answer = shown?.key === key ? found.get(key) : null, line = answer && rows(answer)[shown.index]; if (!line) return null;
    const steps = walk(place.pos, line, place.me); shown.step = Math.max(0, Math.min(shown.step, steps.length - 1));
    return {steps, at:shown.step, card:Steps.card(steps, shown.step, {button:(label, to, off) => `<button type="button" class="${to === 'next' ? 'primary' : 'secondary'}" data-lines="${to}" ${off ? 'disabled' : ''}>${label}</button>`, notate:root.CC.notateMove}).replace('<h3>', `<h3 aria-level="${place.level || 3}">`).replace(/<\/div>$/, `<button type="button" class="quiet line-close" data-lines="close">${place.back}</button></div>`)};
  }
  // Only the panel changes when the answer comes: a note being typed next to it keeps its cursor.
  function refresh(key, news) {
    const box = document.getElementById('lines-body'); if (!here || !box) return;
    const inside = box.contains?.(document.activeElement);
    // The reader may have gone on to another position meanwhile: its button works again, and nothing is announced.
    box.innerHTML = body(); if (here.key === key) document.getElementById('lines-status').textContent = news;
    if (inside) document.getElementById('lines-title').focus({preventScroll:true});
  }
  async function ask() {
    const place = here, key = place?.key; if (!place || waiting || found.has(key)) return;
    waiting = key; failed = null; refresh(key, 'Máy đang tính các phương án…');
    try {
      let raw;
      if (signedIn()) {
        const client = root.CCCloudUI.snapshot().client;
        if (client.pending && !await client.flush()) throw new Error('Chưa đồng bộ được. Mở Tài khoản để xử lý, rồi thử lại.');
        raw = root.CoChillEngine.requireStrong(await client.request('/api/engine/analyze', {method:'POST', body:{...place.request, ...(place.selected ? {selectedMove:place.selected} : {}), mode:'quick', requireStrong:true}}));
      } else {
        await new Promise(done => setTimeout(done, 30));   // let the page say that it is working first
        raw = root.CoChillEngine.lines(place.pos, place.selected, root.CCLocalReview.lines);
      }
      const answer = root.CoChillEngine.validate(place.pos, raw);
      if (!answer.candidates.length) throw new Error('Máy chưa tính xong thế này. Hãy thử lại.');
      found.set(key, answer);
    } catch (error) { failed = {key, message:error.message || 'Máy chưa tính được. Hãy thử lại.'}; }
    waiting = null; refresh(key, found.has(key) ? 'Đã có các phương án của máy.' : failed.message);
  }
  function press(kind, value) {
    if (kind === 'ask') return ask();
    if (kind === 'show') shown = shown?.key === here?.key && shown.index === Number(value) ? null : {key:here.key, index:Number(value), step:0};
    else if (!shown) return;
    else if (kind === 'close') shown = null;
    else shown.step += kind === 'next' ? 1 : -1;
    render(); if (typeof showStep === 'function') showStep();
  }
  function install() {
    if (installed) return; installed = true;
    document.addEventListener('click', event => { const button = event.target.closest?.('[data-lines]'); if (button) press(button.dataset.lines, button.dataset.value); });
  }
  if (typeof document !== 'undefined' && document.addEventListener) install();
  return Object.freeze({SHOWN, worth, walk, panel, open, ask, press});
});
