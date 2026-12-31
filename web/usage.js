/* Counts for the operator: how many browsers did something on a day, never who. app/daily_usage.py keeps the sums. This
 * browser remembers its first day and what it has already counted today, so that nothing counts twice; that memory is never
 * sent. app.js loads this file after the page and calls used(name). The switch in the settings is for this browser. */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CCUsage = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const KEY = 'co-chill-usage', DAY = 86400000, WAIT = 1500;
  const COLUMNS = [['open', 'Mở trang'], ['new', 'Lần đầu'], ['start', 'Đã bắt đầu ván'], ['finish', 'Chơi xong ván'], ['review', 'Xem lại ván'], ['think', 'Tự nghĩ trước'], ['practice', 'Luyện xong bài'],
    ['next-day', 'Quay lại hôm sau'], ['first-week', 'Quay lại sau 2–7 ngày'], ['later', 'Quay lại sau hơn 7 ngày']];
  const vietnamDay = now => new Date(now + 7 * 3600000).toISOString().slice(0, 10);
  // What the names say about the day: the first visit has none of the three.
  function back(first, today) { const days = Math.round((Date.parse(today) - Date.parse(first)) / DAY); return days < 1 ? null : days === 1 ? 'next-day' : days <= 7 ? 'first-week' : 'later'; }
  // null: this browser keeps nothing, so a second count could not be avoided and nothing is counted.
  function read() { try { const saved = JSON.parse(root.localStorage.getItem(KEY)); return saved && typeof saved === 'object' ? saved : {}; } catch (error) { return error instanceof SyntaxError ? {} : null; } }
  function write(memory) { try { root.localStorage.setItem(KEY, JSON.stringify(memory)); return true; } catch { return false; } }
  function refused() { const {navigator = {}} = root; return navigator.globalPrivacyControl === true || [navigator.doNotTrack, root.doNotTrack].includes('1'); }
  let waiting = [], timer = 0;
  function send() {
    clearTimeout(timer); timer = 0; const names = waiting; waiting = []; if (!names.length) return;
    // Without cookies: the server cannot tell whose browser it is. A count that does not arrive is lost, not repeated.
    try { root.fetch('/api/usage', {method:'POST', credentials:'omit', keepalive:true, headers:{'Content-Type':'application/json'}, body:JSON.stringify({names})}).catch(() => {}); } catch {}
  }
  function used(name, now = Date.now()) {
    const memory = !refused() && read(); if (!memory || memory.off) return;
    const today = vietnamDay(now), sent = memory.day === today && Array.isArray(memory.sent) ? memory.sent : [], first = /^\d{4}-\d\d-\d\d$/.test(memory.first) && memory.first <= today ? memory.first : today;
    const names = [...sent.includes('open') ? [] : ['open', back(first, today)], name].filter((item, at, all) => item && !sent.includes(item) && all.indexOf(item) === at);
    if (!names.length || !write({first, day:today, sent:[...sent, ...names]})) return;
    waiting.push(...names); timer ||= setTimeout(send, WAIT);
  }
  function choose(on) {
    const memory = read(); if (!memory) return false; delete memory.off; if (!on) { memory.off = true; waiting = []; }
    return write(memory);
  }
  // After "delete everything" the first day is forgotten; what was counted today stays, or it would count twice.
  function forget() { const memory = read(); if (memory) { delete memory.first; write(memory); } }
  function setting() {
    const memory = read(), blocked = refused() ? 'Trình duyệt này đã bật "Không theo dõi" nên Cờ Chill không đếm.' : memory ? '' : 'Trình duyệt này không cho lưu dữ liệu nên Cờ Chill không đếm.';
    return `<label class="check-line"><input type="checkbox" data-count-use ${blocked || memory.off ? '' : 'checked'} ${blocked ? 'disabled' : ''}> <span>Đếm lượt dùng trên trình duyệt này</span></label><p class="subtle">${blocked || 'Máy chủ chỉ giữ tổng của từng ngày, không ghi ai đã làm.'}</p><p><a class="quiet" href="#privacy">Đọc cách đếm</a></p>`;
  }
  function policy() {
    return `<h2>Đếm lượt dùng</h2><p>Cờ Chill đếm mỗi ngày có bao nhiêu trình duyệt mở trang, bắt đầu một ván, chơi xong, xem lại ván, tự nghĩ trước khi xem lời giải, luyện bài và quay lại vào hôm khác. Mỗi việc được đếm nhiều nhất một lần một ngày cho mỗi trình duyệt.</p><p>Máy chủ chỉ lưu tổng của từng ngày, ví dụ "31/12: 12 trình duyệt chơi xong một ván". Không lưu ai đã làm, tài khoản nào, loại máy hay địa chỉ mạng kèm theo con số. Để chặn việc gửi ồ ạt, máy chủ giữ một mã băm từ địa chỉ mạng khoảng một ngày và không gắn mã đó với các con số.</p><p>Trình duyệt của bạn tự nhớ ngày đầu tiên mở Cờ Chill và những việc đã đếm trong ngày, để không đếm hai lần. Phần nhớ này ở trên máy bạn, không được gửi đi.</p><p>Bạn tắt được trong Cài đặt. Nếu trình duyệt đã bật "Không theo dõi" (Do Not Track hoặc Global Privacy Control) thì Cờ Chill không đếm.</p>`;
  }
  // For the administration page. rows: the days of app/daily_usage.py, newest first.
  function table(rows = []) {
    const day = value => value.split('-').reverse().join('/');
    return `<section class="panel separation"><h2>Lượt dùng mỗi ngày</h2>${rows.length ? `<div class="table-scroll" tabindex="0" role="region" aria-label="Lượt dùng mỗi ngày"><table><thead><tr><th>Ngày</th>${COLUMNS.map(([, title]) => `<th style="min-width:7em">${title}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr><th scope="row">${day(row.day)}</th>${COLUMNS.map(([name]) => `<td>${Number(row[name]) || 0}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p>Chưa có số đếm nào.</p>'}<p class="subtle separation">Mỗi số là số trình duyệt trong ngày đó, không phải số người. Bảng có 30 ngày gần nhất. Một người dùng hai máy được đếm hai lần, và máy của bạn cũng được đếm. "Lần đầu" gồm cả người đã xóa dữ liệu trình duyệt và người dùng từ trước khi có phần đếm này.</p></section>`;
  }
  function start() {
    const early = root.used?.early || []; root.used = used; for (const name of ['open', ...early]) used(name);
    root.document.addEventListener('change', event => {
      const box = event.target; if (!box.matches?.('[data-count-use]')) return;
      const kept = choose(box.checked); if (!kept) box.checked = !box.checked;
      root.toast(!kept ? 'Chưa lưu được lựa chọn này. Hãy thử lại.' : box.checked ? 'Đã bật đếm lượt dùng.' : 'Đã tắt đếm lượt dùng.');
    });
    // A tab that stays open overnight, and one that is closed before the short wait is over.
    root.document.addEventListener('visibilitychange', () => { if (root.document.visibilityState === 'hidden') send(); else used('open'); });
    root.addEventListener('pagehide', send);
    if (['settings', 'privacy', 'admin'].includes(root.route()[0])) root.render();
  }
  if (root.document?.addEventListener && root.route) start();
  return Object.freeze({COLUMNS, back, used, send, choose, forget, setting, policy, table});
});
