/* A break after a long stretch, measured in this tab only and never sent; and the review days as an iCalendar file. */
(function (root, factory) {
  'use strict';
  const api = factory(root, typeof module !== 'undefined' && module.exports ? {...require('./learning.js')} : root.CC);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CCReminders = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root, CC) {
  'use strict';
  const MINUTE = 60000, DAY = 24 * 60 * MINUTE, REST = 10 * MINUTE, KEY = 'co-chill-stretch';
  // When it began, and the last tap or key.
  function stretch(before, now) { return before && now >= before.last && now - before.last < REST ? {since:before.since, last:now} : {since:now, last:now}; }
  const due = (now, limit) => !!now && limit !== 'off' && now.last - now.since >= Number(limit) * MINUTE;
  let current = null;
  function read() { try { const saved = JSON.parse(root.sessionStorage.getItem(KEY)); if (Number.isFinite(saved?.since) && Number.isFinite(saved?.last)) current = saved; } catch {} }
  function write() { try { root.sessionStorage.setItem(KEY, JSON.stringify(current)); } catch {} }
  function active(now = Date.now()) { const saved = !current || now - current.last > 15000; current = stretch(current, now); if (saved) write(); }
  function rested() { current = {since:Date.now(), last:Date.now()}; write(); }
  // Pages with a question or a board open.
  const BUSY = new Set(['learn', 'line', 'opening', 'model', 'tree', 'setup', 'position', 'van']);
  function note(page) {
    if (BUSY.has(page) || page === 'game' && activeGame() || page === 'online' && root.CCOnline?.isLive() || !due(current, prefs.breakAfter)) return '';
    return `<aside class="next-up break-note" aria-label="Nhắc nghỉ"><div><strong>Nghỉ một chút nhé</strong><p>Bạn đã học và chơi liền một lúc lâu. Hãy đứng dậy và nhìn ra xa vài phút.</p></div><div class="button-row">${btn('Đã hiểu', 'break-done', '', 'secondary')}<a class="quiet" href="#settings">Đổi giờ nhắc</a></div></aside>`;
  }
  const HOUR = 19, vietnamDay = value => new Date(value + 7 * 60 * MINUTE).toISOString().slice(0, 10);
  // As in the week calendar. The longest interval is 30 days: six weeks hold every review.
  function reviewDays(state, now = Date.now()) {
    const days = [], late = Math.floor((now + 7 * 60 * MINUTE) % DAY / (60 * MINUTE)) >= HOUR, today = vietnamDay(now);
    for (let ahead = 0; ahead < 6; ahead++) for (const day of CC.weekCalendar(state, {now, back:-ahead}).days) if (day.due) {
      // Too late for today's reminder: tomorrow.
      const date = late && day.date === today ? vietnamDay(now + DAY) : day.date, last = days.at(-1);
      if (last?.date === date) last.count += day.due; else days.push({date, count:day.due});
    }
    return days;
  }
  // RFC 5545: at most 75 bytes in a line.
  function fold(line) {
    let out = '', size = 0;
    for (const letter of line) { const bytes = new TextEncoder().encode(letter).length; if (size + bytes > 74) { out += '\r\n '; size = 1; } out += letter; size += bytes; }
    return out;
  }
  const plain = text => text.replace(/[\\;,]/g, mark => '\\' + mark).replace(/\n/g, '\\n');
  function calendar(state, {now = Date.now(), link = '', t = text => text} = {}) {
    const days = reviewDays(state, now), stamp = value => new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, '');
    if (!days.length) return '';
    const title = plain(t('Ôn cờ tướng trên Cờ Chill')), events = days.flatMap(({date, count}) => ['BEGIN:VEVENT', `UID:review-${date}@cochill.vn`, `DTSTAMP:${stamp(now)}`, `SEQUENCE:${Math.floor(now / 1000)}`,
      `DTSTART:${stamp(Date.parse(`${date}T${HOUR}:00:00+07:00`))}`, 'DURATION:PT15M', `SUMMARY:${title}`, `DESCRIPTION:${plain(`${t('Số bài đến hạn ôn:')} ${count}\n${link}`)}`, ...(link ? [`URL:${link}`] : []),
      'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0S', `DESCRIPTION:${title}`, 'END:VALARM', 'END:VEVENT']);
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Co Chill//Review days//VI', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...events, 'END:VCALENDAR', ''].map(fold).join('\r\n');
  }
  function panel() {
    if (!reviewDays(state).length) return '';
    return `<section class="panel separation"><h2>Nhắc tôi ôn bài</h2><p>Tải lịch ôn rồi mở bằng ứng dụng lịch. Máy của bạn sẽ nhắc lúc 19:00 (giờ Việt Nam) vào những ngày có bài đến hạn.</p>${btn('Tải lịch ôn', 'review-calendar', '', 'secondary')}<p class="subtle">Lịch không tự đổi khi bạn học thêm. Muốn lịch mới, hãy xóa các lịch nhắc cũ rồi tải lại.</p></section>`;
  }
  function save() {
    const {origin, pathname} = root.location, language = root.CCV6UI, text = calendar(state, {link:origin + pathname + '#review', t:text => language?.t?.(text, language.language()) || text});
    if (text) { download('co-chill-lich-on.ics', text, 'text/calendar;charset=utf-8'); toast('Đã tạo lịch ôn. Hãy mở file bằng ứng dụng lịch.'); }
  }
  if (root.document?.addEventListener) { read(); active(); for (const kind of ['pointerdown', 'keydown']) root.document.addEventListener(kind, () => active(), {capture:true, passive:true}); }
  return Object.freeze({stretch, due, note, rested, reviewDays, calendar, panel, save});
});
