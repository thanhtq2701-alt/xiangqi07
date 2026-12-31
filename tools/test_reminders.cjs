'use strict';
// A break after a long stretch, the review days as a calendar file (web/reminders.js), a position as a link
// (positionCode and positionFrom in web/game-tools.js, the page #position in web/app.js), and the terms page.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const XQ = require('../web/xiangqi.js'), Cloud = require('../web/cloud-client.js');
const CC = {...require('../web/learning.js'), ...require('../web/experience.js'), ...require('../web/game-tools.js')};
const R = require('../web/reminders.js'), Shell = require('../web/v6-ui.js');
const tests = []; const test = (name, fn) => tests.push({name, fn});
const MINUTE = 60000, HOUR = 60 * MINUTE, NOW = Date.parse('2027-01-06T10:00:00+07:00');   // a Wednesday morning
const due = (...dates) => ({records:Object.fromEntries(dates.map((dueAt, i) => ['p' + i, {puzzleId:'p' + i, attempts:[], dueAt}])), lineAttempts:[]});
const lines = text => text.replace(/\r\n /g, '').split('\r\n');
// The real pages with a page that remembers what was asked of it.
function app(hash, saved = null) {
  const elements = new Map(), listeners = {}, said = [], session = new Map(saved ? [['co-chill-stretch', JSON.stringify(saved)]] : []), element = id => { if (!elements.has(id)) elements.set(id, {innerHTML:'', textContent:'', dataset:{}, classList:{toggle() {}}, setAttribute() {}, focus() {}}); return elements.get(id); };
  const box = {CC, XQ, CCSteps:require('../web/lesson-steps.js'), FIXTURES:[], console, Date, AbortController, CoChillCloud:{...Cloud, Client:class extends Cloud.Client { constructor(options) { super({...options, fetcher:async () => { throw new Error('offline'); }}); } }}, URLSearchParams, TextEncoder, location:{hash, origin:'https://example.test', pathname:'/'}, navigator:{clipboard:{writeText:async text => { said.push(text); }}},
    document:{getElementById:element, documentElement:{dataset:{}}, body:{classList:{toggle() {}}}, querySelector:() => null, querySelectorAll:() => [], addEventListener:(name, fn) => (listeners[name] ??= []).push(fn)},
    localStorage:{getItem:() => null, setItem() {}, removeItem() {}}, sessionStorage:{getItem:key => session.get(key) ?? null, setItem:(key, value) => session.set(key, value)}, setInterval() {}, setTimeout() {}, clearTimeout() {}, confirm:() => true, addEventListener() {}, scrollTo() {}};
  box.window = box; vm.createContext(box); for (const file of ['reminders.js', 'app.js', 'v5-ui.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../web', file), 'utf8'), box, {filename:file});
  const run = code => vm.runInContext(code, box); run('booting=false');
  return {run, said, session, press:(action, value = '') => { const el = {dataset:{action, value}, closest:selector => selector === '[data-action]' ? el : null}; for (const listener of listeners.click) listener({target:el, preventDefault() {}}); }, page:() => { run('render()'); return element('main').innerHTML; }};
}

test('a stretch goes on while the learner is there, and ten quiet minutes end it', () => {
  let now = R.stretch(null, 0); for (let at = 0; at <= 45 * MINUTE; at += 5 * MINUTE) now = R.stretch(now, at);
  assert.deepEqual(now, {since:0, last:45 * MINUTE}); assert.equal(R.due(now, '45'), true); assert.equal(R.due(now, '60'), false); assert.equal(R.due(now, 'off'), false); assert.equal(R.due(null, '30'), false);
  assert.deepEqual(R.stretch(now, 55 * MINUTE), {since:55 * MINUTE, last:55 * MINUTE}); assert.deepEqual(R.stretch(now, 0), {since:0, last:0}, 'a clock that was set back starts again');
});
test('the reminder never covers a question or a running game, and one tap ends it', () => {
  assert.doesNotMatch(app('#home').page(), /break-note/);
  const again = app('#home', {since:Date.now() - 46 * MINUTE, last:Date.now()});   // the page was loaded again: the stretch goes on
  assert.match(again.page(), /break-note/); assert.match(again.page(), /Nghỉ một chút nhé/);
  for (const page of ['learn', 'line', 'opening', 'model', 'tree', 'setup', 'position', 'van']) assert.equal(again.run(`CCReminders.note('${page}')`), '', page);
  assert.notEqual(again.run("CCReminders.note('game')"), '', 'after a game'); again.run("newGame({color:'w'})"); assert.ok(again.run('!!activeGame()')); assert.equal(again.run("CCReminders.note('game')"), '', 'during a game');
  again.run('window.CCOnline={isLive:()=>true}'); assert.equal(again.run("CCReminders.note('online')"), ''); again.run('window.CCOnline={isLive:()=>false}'); assert.notEqual(again.run("CCReminders.note('online')"), '');
  again.run("prefs=CC.preferences({breakAfter:'off'})"); assert.equal(again.run("CCReminders.note('home')"), ''); again.run('prefs=CC.preferences({})');
  assert.notEqual(again.run("CCReminders.note('home')"), ''); again.press('break-done'); assert.equal(again.run("CCReminders.note('home')"), '');
});
test('the break setting has four choices and starts at 45 minutes', () => {
  assert.equal(CC.preferences({}).breakAfter, '45'); assert.equal(CC.preferences({breakAfter:'off'}).breakAfter, 'off'); assert.equal(CC.preferences({breakAfter:'1'}).breakAfter, '45');
  assert.match(app('#settings').page(), /name="breakAfter"[\s\S]*value="45" selected/);
});
test('the calendar has the days and numbers of the week calendar, and what is late is due today', () => {
  const state = due('2027-01-02T10:00:00Z', '2027-01-06T03:00:00Z', '2027-01-08T18:00:00Z', '2027-02-05T03:00:00Z');   // 18:00 UTC on the 8th is already the 9th in Vietnam
  assert.deepEqual(R.reviewDays(state, NOW), [{date:'2027-01-06', count:2}, {date:'2027-01-09', count:1}, {date:'2027-02-05', count:1}]);
  assert.deepEqual(R.reviewDays({...state, lineAttempts:[{puzzleId:'x', success:true, completedAt:'2027-01-05T03:00:00Z', dueAt:'2027-01-09T03:00:00Z'}]}, NOW)[1], {date:'2027-01-09', count:2}, 'exercises of several moves count too');
  const evening = NOW + 10 * HOUR; assert.deepEqual(R.reviewDays(state, evening)[0], {date:'2027-01-07', count:2}, 'at eight in the evening the reminder of seven has passed');
  assert.deepEqual(R.reviewDays(due('2027-01-06T03:00:00Z', '2027-01-07T03:00:00Z'), evening), [{date:'2027-01-07', count:2}]); assert.deepEqual(R.reviewDays(CC.fresh(), NOW), []);
  // The longest interval of the review schedule fits, whatever day of the week it is.
  for (let day = 0; day < 7; day++) { const at = NOW + day * 24 * HOUR; assert.equal(R.reviewDays(due(new Date(at + Math.max(...CC.INTERVALS) * 24 * HOUR).toISOString()), at).length, 1); }
});
test('the calendar file follows the format, in both languages', () => {
  const state = due('2027-01-06T03:00:00Z', '2027-01-09T03:00:00Z'), text = R.calendar(state, {now:NOW, link:'https://example.test/#review'}), all = lines(text), count = line => all.filter(item => item === line).length;
  assert.ok(text.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n') && text.endsWith('END:VCALENDAR\r\n')); assert.doesNotMatch(text.replace(/\r\n/g, ''), /[\r\n]/);
  for (const line of text.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
  for (const kind of ['VEVENT', 'VALARM']) { assert.equal(count('BEGIN:' + kind), 2); assert.equal(count('END:' + kind), 2); }
  assert.ok(all.includes('DTSTART:20270106T120000Z') && all.includes('DTSTART:20270109T120000Z'), '19:00 in Vietnam'); assert.equal(count('DTSTAMP:20270106T030000Z'), 2);
  assert.ok(all.includes('UID:review-2027-01-06@cochill.vn')); assert.ok(all.includes('SUMMARY:Ôn cờ tướng trên Cờ Chill')); assert.ok(all.includes('DESCRIPTION:Số bài đến hạn ôn: 1\\nhttps://example.test/#review'));
  assert.equal(R.calendar(CC.fresh(), {now:NOW}), ''); const mark = R.calendar(state, {now:NOW, t:text => text === 'Ôn cờ tướng trên Cờ Chill' ? 'a, b; c' : text}); assert.ok(lines(mark).includes('SUMMARY:a\\, b\\; c'));
});
test('the review page offers the calendar only when something is due', () => {
  const box = app('#review'); assert.doesNotMatch(box.page(), /review-calendar/); box.run(`state.records.x={puzzleId:'x',attempts:[],dueAt:new Date().toISOString()}`); assert.match(box.page(), /data-action="review-calendar"/);
});
test('a position survives the way into a link and back, and a broken link is refused', () => {
  for (const fen of [XQ.START_FEN, '2ea1kc2/5r3/h3e4/2p5p/pcP1pRp2/P2r5/4P1P1P/1C4H2/9/R1EAKAE2 w', '4k4/9/9/9/9/9/9/9/9/3K5 b']) {
    const code = CC.positionCode(fen); assert.match(code, /^[A-Za-z0-9-]+$/); assert.equal(CC.positionFrom(code).fen(), XQ.Position.fromFen(fen).fen());
  }
  for (const code of [undefined, '', 'x', '4k4-9-9-9-9-9-9-9-9-3K5', '4k4-9-9-9-9-9-9-9-9-4K4-w', '4k4-9-9-9-9-9-9-9-9-3K5-x', '<b>-9-9-9-9-9-9-9-9-3K5-w', CC.positionCode(XQ.START_FEN) + '-w']) assert.throws(() => CC.positionFrom(code), Error, String(code));
});
test('the page of a shared position shows the board and lets the learner play on, a wrong link says so', async () => {
  const fen = '2ea1kc2/5r3/h3e4/2p5p/pcP1pRp2/P2r5/4P1P1P/1C4H2/9/R1EAKAE2 w', code = CC.positionCode(fen), box = app('#position/' + code), html = box.page();
  assert.ok(html.includes(`data-fen="${XQ.Position.fromFen(fen).fen()}"`)); assert.match(html, /Đỏ đi trước\./); assert.match(html, /data-action="play-from"/); assert.doesNotMatch(html, /data-square="[a-i]\d"(?![^>]*disabled)/, 'the board is only shown');
  box.press('copy-position', code); await Promise.resolve(); await Promise.resolve(); assert.deepEqual(box.said, ['https://example.test/#position/' + code]);
  const wrong = app('#position/%3Cb%3E').page(); assert.match(wrong, /thiếu hoặc sai/); assert.match(wrong, /href="#setup"/); assert.doesNotMatch(wrong, /<b>-|data-fen/);
  const over = app('#position/' + CC.positionCode('R3k4/R8/9/9/9/9/9/9/9/3K5 b')).page(); assert.match(over, /ván đã kết thúc/); assert.doesNotMatch(over, /data-action="play-from"/);
});
test('a shared position and the terms open without the start screen; a running game comes first', () => {
  for (const page of ['position', 'terms']) assert.equal(Shell.shouldShowEntry({page}), false); assert.equal(Shell.shouldShowEntry({page:'play'}), true);
  const box = app('#position/' + CC.positionCode(XQ.START_FEN)); box.run("newGame({color:'w'});location.hash='#position/x'"); assert.match(box.page(), /Ván đang diễn ra/);
});
test('the terms say what the privacy page says about age, and are linked where an account is made', () => {
  const box = app('#terms'), terms = box.page(), privacy = box.run('CCCloudUI.privacy()'), source = fs.readFileSync(path.join(__dirname, '../web/v5-ui.js'), 'utf8');
  for (const text of ['Cờ Chill dành cho người từ 8 tuổi.', 'Người dưới 16 tuổi cần cha mẹ hoặc người giám hộ đồng ý trước khi tạo tài khoản']) { assert.ok(terms.includes(text)); assert.ok(privacy.includes(text)); }
  assert.match(source, /Khi tạo tài khoản, bạn đồng ý với <a href="#terms">[^\n]{0,60}<button class="primary" type="submit">Tạo tài khoản/); assert.match(fs.readFileSync(path.join(__dirname, '../web/index.html'), 'utf8'), /<a href="#terms">/);
  // The sentence about lost passwords follows what the server can do (see the capabilities in co_chill_server.py).
  assert.equal(/Quên mật khẩu mà không có mã thì bạn không tự vào lại được/.test(terms), /'passwordRecovery': True/.test(fs.readFileSync(path.join(__dirname, '../co_chill_server.py'), 'utf8')));
});

(async () => { let passed = 0; for (const {name, fn} of tests) { try { await fn(); passed++; } catch (error) { console.error('FAIL ' + name + '\n' + (error.stack || error)); process.exitCode = 1; } } console.log(`${passed}/${tests.length} reminder and link tests passed`); })();
