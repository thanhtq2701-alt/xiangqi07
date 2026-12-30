/* Reporting and blocking on the page: the dialog, the list of blocked people and the operator's list of reports.
 * What the server allows and keeps is tested in tests/test_player_safety.py. Run: node tools/test_player_safety.cjs */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const source = name => fs.readFileSync(path.join(__dirname, '../web', name), 'utf8'), INDEX = source('index.html');
require('../web/public-profile.js');   // the dates
const Safety = require('../web/player-safety.js'), english = require('../web/i18n-en-ui.js'), shell = require('../web/v6-ui.js');
const inEnglish = text => english.translate(text, s => shell.t(s, 'en'));
const tests = [], test = (name, fn) => tests.push({name, fn});
const BAD = '<img src=x onerror=alert(1)>"\'&', count = (text, pattern) => (text.match(pattern) || []).length;
const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

test('the page offers the reasons that the server accepts, in the same order', () => {
  const python = fs.readFileSync(path.join(__dirname, '../app/player_safety.py'), 'utf8');
  assert.deepEqual(Object.keys(Safety.REASONS), [...python.match(/^REASONS = \(([^)]*)\)/m)[1].matchAll(/'(\w+)'/g)].map(m => m[1]));
  const codes = place => [...Safety.dialogHTML('Bình', place).matchAll(/type="radio" name="reason" value="(\w+)"/g)].map(m => m[1]);
  assert.deepEqual(codes('room'), Object.keys(Safety.REASONS));
  const shown = Number(python.match(/^PROFILE_REASONS = REASONS\[:(\d)\]/m)[1]); assert.deepEqual(codes('profile'), codes('room').slice(0, shown));
});
test('a name can never become part of the page', () => {
  const person = {id:'user_two', displayName:BAD}, report = {id:'r1', reason:BAD, place:'room', status:'new', createdAt:'2026-12-30T10:00:00Z', shownName:BAD, by:{kind:'account', username:BAD, name:BAD}};
  for (const html of [Safety.entry(person), Safety.dialogHTML(BAD, 'room'), Safety.listHTML([{id:'b1', name:BAD, createdAt:'2026-12-30T10:00:00Z', guest:false}]), Safety.profileLine({publicId:'0123456789ab', displayName:BAD}, {publicId:'x'}),
    Safety.reportsHTML({people:[{id:'u1', kind:'account', name:BAD, username:BAD, role:'user', new:1, reporters:1, reports:[report]}]})]) { assert.doesNotMatch(html, /<img|"'&/); assert.match(html, /&lt;img src=x/); }
});
test('the dialog says who reads the report, that the person is not told, and what a block does', () => {
  const html = Safety.dialogHTML('Bình', 'room'); assert.match(html, /<h2 id="safety-title">/);
  assert.match(html, /Báo cáo gửi tới người vận hành\. Người này không biết ai đã báo cáo\./); assert.match(html, /không bị ghép với nhau và không vào được phòng của nhau\. Ván đang chơi vẫn tiếp tục\./);
  assert.match(html, /hãy kể cho cha mẹ hoặc người lớn bạn tin/); assert.match(source('style.css'), /\.safety-dialog form:has\(\[value="contact"\]:checked\) \.advice \{ display:block; \}/);
  assert.doesNotMatch(html, /checked/, 'nothing is chosen for the reader');
});
test('a blocked person is marked, and a button carries the person and the place', () => {
  const person = {id:'user_two', displayName:'Bình'}; assert.doesNotMatch(Safety.entry(person, ['user_three']), /Đã chặn/); assert.match(Safety.entry(person, ['user_two']), /<span class="pill">Đã chặn<\/span>/);
  assert.match(Safety.entry(person), /data-safety="open" data-value="user_two" data-who="Bình" data-place="room"/);
});
test('a public profile: nothing on one\'s own, a way in for a visitor, the button for everybody else', () => {
  const profile = {publicId:'0123456789ab', displayName:'Bình'}; assert.equal(Safety.profileLine(profile, {publicId:'0123456789ab'}), '');
  assert.match(Safety.profileLine(profile, null), /<a class="quiet" href="#account">Đăng nhập để báo cáo hoặc chặn<\/a>/); assert.doesNotMatch(Safety.profileLine(profile, null), /<button/);
  assert.match(Safety.profileLine(profile, {publicId:'ba9876543210'}), /data-value="0123456789ab" data-who="Bình" data-place="profile"/);
});
test('the list of blocked people is not there when it is empty, and says that a guest is gone after a day', () => {
  assert.equal(Safety.listHTML([]), ''); assert.equal(Safety.listHTML(null), '');
  const html = Safety.listHTML([{id:'b1', name:'Bình', createdAt:'2026-12-30T18:00:00Z', guest:false}, {id:'b2', name:'Khách Lan', createdAt:'2026-12-30T10:00:00Z', guest:true}]);
  assert.match(html, /Chặn ngày<\/span> 31\/12\/2026/, 'Vietnam time'); assert.equal(count(html, /tự hết sau 24 giờ/g), 1); assert.match(html, /data-safety="unblock" data-value="b1"/);
  assert.match(html, /Hồ sơ công khai của bạn thì ai có link vẫn xem được/, 'a block does not hide a profile');
});

// ---- The operator ----
const reportOf = (id, reason, more = {}) => ({id, reason, place:'room', status:'new', createdAt:'2026-12-30T10:00:00Z', shownName:'Tên lúc đó', by:{kind:'account', username:'binh', name:'Bình'}, ...more});
const PEOPLE = [
  {id:'u1', kind:'account', name:'Tên xấu', username:'ten_xau', role:'user', locked:false, profileHidden:null, new:3, reporters:2, reports:[reportOf('r1', 'cheat'), reportOf('r2', 'name'), reportOf('r3', 'name', {place:'profile', by:{kind:'guest', username:null, name:'Khách'}})]},
  {id:'guest_1', kind:'guest', name:'Khách Lan', username:null, role:null, locked:false, profileHidden:null, new:1, reporters:1, reports:[reportOf('r4', 'stall')]},
  {id:'u2', kind:'account', name:'Đã xem', username:'da_xem', role:'user', locked:true, profileHidden:{since:'2026-12-29T10:00:00Z', reason:'x'}, new:0, reporters:1, reports:[reportOf('r5', 'harass', {status:'declined'})]}];
test('the operator sees new reports first, what they are about, and only what can be done with that person', () => {
  const html = Safety.reportsHTML({people:PEOPLE, new:4}), [open, closed] = html.split('Người đã xem xét'), cards = open.split('<article').slice(1);
  assert.equal(cards.length, 2); assert.match(cards[0], /3 báo cáo mới · 2 người đã báo trong 90 ngày/); assert.match(cards[0], /<p><span>Tên không phù hợp hoặc xúc phạm<\/span> ×&nbsp;2 · <span>Nghi dùng máy tính cờ<\/span><\/p>/, 'the most frequent reason first');
  for (const action of ['admin-profile', 'admin-lock', 'admin-reports-resolved', 'admin-reports-declined']) assert.equal(count(cards[0], new RegExp(`data-action="${action}" data-value="u1"`, 'g')), 1, action);
  assert.match(cards[0], /trên hồ sơ/); assert.match(cards[0], /Người báo:<\/span> <span data-no-translate>@binh/); assert.match(cards[0], /Người báo:<\/span> <span data-no-translate>Khách/);
  assert.match(cards[1], /<span class="pill">Khách<\/span>/); assert.doesNotMatch(cards[1], /admin-profile|admin-lock/, 'a guest has no account'); assert.match(cards[1], /admin-reports-resolved/);
  assert.match(closed, /Hồ sơ đang ẩn/); assert.match(closed, />Hiện lại hồ sơ</); assert.match(closed, />Mở khóa</); assert.doesNotMatch(closed, /admin-reports-/, 'already decided');
  assert.match(html, /Báo cáo là ý kiến của người báo, chưa được kiểm chứng/);
});
test('without reports the section says so', () => { const html = Safety.reportsHTML({people:[], new:0}); assert.match(html, /Không có báo cáo mới/); assert.doesNotMatch(html, /<article|<details|chưa được kiểm chứng/); });
test('hiding a profile starts from the reason that was reported most, if it is about the name', () => {
  assert.equal(Safety.hideReason(PEOPLE[0]), 'Tên không phù hợp hoặc xúc phạm'); assert.equal(Safety.hideReason(PEOPLE[1]), ''); assert.equal(Safety.hideReason(undefined), '');
});
test('numbers in the list of reports are right in English too', () => {
  assert.equal(inEnglish('1 báo cáo mới · 1 người đã báo trong 90 ngày'), '1 new report · reported by 1 person in the last 90 days'); assert.equal(inEnglish('4 báo cáo mới · 2 người đã báo trong 90 ngày'), '4 new reports · reported by 2 people in the last 90 days');
});

// ---- The page at work ----
function page({hash = '#online/0123456789', user = {id:'user_one', publicId:'aaaaaaaaaaaa'}, blocks = [], fail = null} = {}) {
  const handlers = {}, sent = [], toasts = [], main = {innerHTML:'', insertAdjacentHTML(where, html) { this.innerHTML += html; }};
  const dialog = {id:'safety-dialog', open:false, innerHTML:'', listeners:{}, addEventListener(type, fn) { this.listeners[type] = fn; }, showModal() { this.open = true; }, close() { if (this.open) { this.open = false; this.listeners.close(); } }};
  const list = () => ({remove:() => { main.innerHTML = main.innerHTML.replace(/<section class="panel separation" id="blocked-people">[\s\S]*?<\/section>/, ''); }});
  const doc = {getElementById:id => id === 'main' ? main : id === 'safety-dialog' ? dialog : id === 'blocked-people' && main.innerHTML.includes('id="blocked-people"') ? list() : null, querySelector:() => null, querySelectorAll:() => [], addEventListener:(type, fn) => (handlers[type] ||= []).push(fn)};
  const answer = async (name, ...data) => { sent.push([name, ...data]); if (fail) throw new Error(fail); return {blocks:[...blocks]}; };
  const box = {console, document:doc, location:{hash}, booting:false, FormData:class extends Map { constructor(form) { super(Object.entries(form.values)); } }, toast:text => toasts.push(text), drawn:0,
    route:() => box.location.hash.slice(1).split('/'), render:() => { box.drawn++; main.innerHTML = '<form>the page</form>'; },
    CCPublic:globalThis.CCPublic, CCCloudUI:{sessionUser:() => user, snapshot:() => ({client:{request:(url, options) => answer('request', url, options)}})},
    CCOnline:{snapshot:() => ({session:{user:{id:'user_one'}}, room:{code:'0123456789'}}), report:(...data) => answer('report', ...data), block:(...data) => answer('block', ...data), unblock:id => answer('unblock', id), blocked:() => answer('blocked')}};
  box.window = box; box.globalThis = box; vm.runInContext(source('player-safety.js'), vm.createContext(box), {filename:'player-safety.js'});
  const button = {disabled:false}, error = {textContent:''}, fire = async (type, event) => { for (const fn of handlers[type]) fn(event); await settle(); };
  return {box, main, dialog, sent, toasts, error, button, visit:async to => { box.location.hash = to; box.render(); await settle(); },
    press:async (kind, data = {}) => { const target = {dataset:{safety:kind, ...data}, disabled:false, closest:() => target}; await fire('click', {target}); return target; }, beside:() => fire('click', {target:dialog}),
    submit:async (values, only = false) => { const form = {values, closest:() => form, querySelector:() => error, querySelectorAll:() => [button]}; await fire('submit', {target:form, submitter:only ? {value:'block'} : {value:''}, preventDefault() {}}); }};
}
const inRoom = {value:'user_two', who:'Bình', place:'room'}, onProfile = {value:'0123456789ab', who:'Bình', place:'profile'};
test('a report needs a reason, and nothing is sent without one', async () => {
  const a = page(); await a.press('open', inRoom); assert.equal(a.dialog.open, true); assert.match(a.dialog.innerHTML, /Bình/);
  await a.submit({}); assert.match(a.error.textContent, /Chọn một lý do/); assert.deepEqual(a.sent, []); assert.equal(a.dialog.open, true);
  await a.submit({reason:'stall'}); assert.deepEqual(a.sent, [['report', '0123456789', 'user_two', 'stall']]); assert.equal(a.dialog.open, false); assert.deepEqual(a.toasts, ['Đã gửi báo cáo cho người vận hành.']);
});
test('a report can block as well, and a block needs no reason', async () => {
  const a = page(); await a.press('open', inRoom); await a.submit({reason:'name', block:'on'}); assert.deepEqual(a.sent.map(([name]) => name), ['report', 'block']); assert.match(a.toasts[0], /và chặn/);
  const b = page(); await b.press('open', inRoom); await b.submit({}, true); assert.deepEqual(b.sent, [['block', '0123456789', 'user_two']]); assert.match(b.toasts[0], /bỏ chặn/);
});
test('it is sent to the room in which the dialog was opened', async () => {
  const a = page(); await a.press('open', inRoom); a.box.CCOnline.snapshot = () => ({session:{user:{id:'user_one'}}, room:null}); await a.submit({reason:'stall'}); assert.equal(a.sent[0][1], '0123456789');
});
test('from a public profile it goes to the profile\'s own address', async () => {
  const a = page({hash:'#u/0123456789ab'}); await a.press('open', onProfile); await a.submit({reason:'name', block:'on'});
  assert.deepEqual(JSON.parse(JSON.stringify(a.sent)), [['request', '/api/public/0123456789ab/report', {method:'POST', body:{reason:'name'}}], ['request', '/api/public/0123456789ab/block', {method:'POST', body:{}}]]);
});
test('a refusal stays in the dialog with the words of the server, and the buttons work again', async () => {
  const a = page({fail:'Có nhiều yêu cầu liên tiếp. Hãy chờ rồi thử lại.'}); await a.press('open', inRoom); await a.submit({reason:'name', block:'on'});
  assert.equal(a.sent.length, 1, 'no block after a report that failed'); assert.equal(a.dialog.open, true); assert.equal(a.error.textContent, 'Có nhiều yêu cầu liên tiếp. Hãy chờ rồi thử lại.'); assert.equal(a.button.disabled, false); assert.deepEqual(a.toasts, []);
});
test('the dialog goes away with its button, with a press beside it, and with the page', async () => {
  for (const leave of [a => a.press('close'), a => a.beside(), a => a.visit('#home')]) { const a = page(); await a.press('open', inRoom); await leave(a); assert.equal(a.dialog.open, false); }
  const a = page(); await a.press('open', inRoom); a.box.render(); assert.equal(a.dialog.open, true, 'a room that is drawn again does not close it');
});
test('the list is asked for once a visit and put into the page without drawing it again', async () => {
  const blocks = [{id:'b1', name:'Bình', createdAt:'2026-12-30T10:00:00Z', guest:false}];
  for (const hash of ['#online', '#account']) {
    const a = page({hash, blocks}); await settle(); const drawn = a.box.drawn; assert.match(a.main.innerHTML, /the page.*blocked-people/s); assert.equal(a.sent.length, 1);
    a.box.render(); a.box.render(); await settle(); assert.equal(a.sent.length, 1, 'not at every redraw'); assert.equal(count(a.main.innerHTML, /id="blocked-people"/g), 1); assert.equal(a.box.drawn, drawn + 2);
    await a.visit('#home'); assert.doesNotMatch(a.main.innerHTML, /blocked-people/); await a.visit(hash); assert.equal(a.sent.length, 2, 'the next visit asks again'); assert.match(a.main.innerHTML, /blocked-people/);
  }
  for (const [hash, user] of [['#online/0123456789', undefined], ['#home', undefined], ['#account', null]]) { const a = page({hash, blocks, ...(user === null ? {user} : {})}); await settle(); assert.deepEqual(a.sent, [], hash); assert.doesNotMatch(a.main.innerHTML, /blocked-people/); }
});
test('unblocking takes the person off the list at once', async () => {
  const blocks = [{id:'b1', name:'Bình', createdAt:'2026-12-30T10:00:00Z', guest:false}], a = page({hash:'#online', blocks}); await settle(); assert.match(a.main.innerHTML, /blocked-people/);
  blocks.length = 0; await a.press('unblock', {value:'b1'}); assert.deepEqual(a.sent.at(-1), ['unblock', 'b1']); assert.doesNotMatch(a.main.innerHTML, /blocked-people/); assert.match(a.main.innerHTML, /the page/); assert.deepEqual(a.toasts, ['Đã bỏ chặn.']);
});
test('index.html has the dialog outside <main>, translated like the page, and loads the file in its place', () => {
  assert.match(INDEX, /<dialog id="safety-dialog" class="safety-dialog" aria-labelledby="safety-title"><\/dialog>/); assert.ok(INDEX.indexOf('id="safety-dialog"') > INDEX.indexOf('</main>'));
  const at = name => INDEX.indexOf(`src="${name}`); for (const [first, second] of [['online-play.js', 'player-safety.js'], ['public-profile.js', 'player-safety.js'], ['player-safety.js', 'keyboard.js']]) assert.ok(at(first) > 0 && at(first) < at(second), first + ' before ' + second);
  assert.match(source('v6-ui.js'), /function decorationRoots\(\) \{\s*return \[[^\]]*'#safety-dialog'/);
});

(async () => {
  let passed = 0;
  for (const {name, fn} of tests) { try { await fn(); passed++; } catch (error) { console.error('FAIL ' + name + '\n' + (error.stack || error)); process.exitCode = 1; } }
  console.log(`${passed}/${tests.length} player safety tests passed`);
})();
