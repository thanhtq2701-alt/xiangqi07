/* The daily sums as one browser sees them (web/usage.js): what is counted and when, the switch, and what is left out.
 * The server side is tests/test_daily_usage.py. Run: node tools/test_usage.cjs */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const XQ = require('../web/xiangqi.js'), CC = {...require('../web/learning.js'), ...require('../web/experience.js'), ...require('../web/game-tools.js')};
const source = name => fs.readFileSync(path.join(__dirname, '../web', name), 'utf8'), plain = value => JSON.parse(JSON.stringify(value));
const tests = [], test = (name, fn) => tests.push({name, fn});
const HOUR = 3600000, DAY = 24 * HOUR, NOW = Date.parse('2027-01-06T10:00:00+07:00'), KEY = 'co-chill-usage';

// usage.js alone with a page around it. `memory` is the storage of this browser, which outlives the page.
function open({memory = new Map(), now = NOW, navigator = {}, early = [], hash = 'home', storage = true, reply = async () => ({ok:true}), more = {}} = {}) {
  const sent = [], toasts = [], timers = [], listeners = {}, on = (name, fn) => (listeners[name] ??= []).push(fn); let drawn = 0;
  const box = {navigator, Date:class extends Date { static now() { return box.at; } }, at:now, setTimeout:(fn, delay) => timers.push({fn, delay}), clearTimeout() { timers.length = 0; },
    localStorage:{getItem(key) { if (!storage) throw new Error('blocked'); return memory.get(key) ?? null; }, setItem(key, value) { if (!storage) throw new Error('blocked'); memory.set(key, value); }},
    fetch:(url, options) => { sent.push({url, ...options}); return reply(); }, document:{visibilityState:'visible', addEventListener:on}, addEventListener:on, route:() => [hash], render() { drawn++; }, toast:text => toasts.push(text), used:Object.assign(() => {}, {early}), ...more};
  vm.createContext(box); vm.runInContext(source('usage.js'), box, {filename:'usage.js'});
  return {box, memory, sent, toasts, timers, drawn:() => drawn, used:name => box.used(name), fire:(name, event = {}) => { for (const fn of listeners[name] || []) fn(event); },
    names() { box.CCUsage.send(); return sent.map(item => JSON.parse(item.body).names); }, saved:() => JSON.parse(memory.get(KEY) || 'null')};
}

test('the first visit counts one open page, and what happened before the file came is not lost', () => {
  const page = open({early:['start', 'start', 'finish']}); assert.equal(page.sent.length, 0, 'the page does not wait for it'); assert.equal(page.timers.length, 1);
  assert.deepEqual(page.names(), [['open', 'start', 'finish']]); assert.deepEqual(page.saved(), {first:'2027-01-06', day:'2027-01-06', sent:['open', 'start', 'finish']});
});
test('the request has the names and nothing else, and no cookies', () => {
  const page = open(); page.names(); const [{url, method, credentials, headers, body}] = page.sent;
  assert.equal(url, '/api/usage'); assert.equal(method, 'POST'); assert.equal(credentials, 'omit'); assert.deepEqual(plain(headers), {'Content-Type':'application/json'}); assert.deepEqual(JSON.parse(body), {names:['open']});
});
test('everything counts at most once a day, also in another tab and after the page is loaded again', () => {
  const page = open(); page.used('start'); page.used('start'); page.names(); page.used('start'); assert.deepEqual(page.names(), [['open', 'start']]);
  const tab = open({memory:page.memory}); tab.used('start'); tab.used('finish'); assert.deepEqual(tab.names(), [['finish']]); page.used('finish'); assert.deepEqual(page.names(), [['open', 'start']]);
});
test('a later day says how long ago the first day was, by the days in Vietnam', () => {
  const after = days => { const {memory} = open(); return open({memory, now:NOW + days * DAY}).names()[0]; };
  assert.deepEqual([1, 2, 7, 8, 400].map(after), [['open', 'next-day'], ['open', 'first-week'], ['open', 'first-week'], ['open', 'later'], ['open', 'later']]);
  const late = open({now:NOW + 13.9 * HOUR}); assert.deepEqual(open({memory:late.memory, now:NOW + 14.1 * HOUR}).names(), [['open', 'next-day']], 'midnight in Vietnam');
  assert.deepEqual(open({memory:open().memory, now:NOW - 2 * DAY}).names(), [['open']], 'a clock that was set back starts again');
});
test('a tab that stays open overnight counts the new day when the reader is back, or acts', () => {
  const page = open(); page.names(); page.box.at = NOW + DAY; page.box.document.visibilityState = 'visible'; page.fire('visibilitychange'); assert.deepEqual(page.names()[1], ['open', 'next-day']);
  const other = open(); other.names(); other.box.at = NOW + DAY; other.used('finish'); assert.deepEqual(other.names()[1], ['open', 'next-day', 'finish']);
});
test('what waits is sent when the page is hidden or closed, once', () => {
  for (const close of [page => { page.box.document.visibilityState = 'hidden'; page.fire('visibilitychange'); }, page => page.fire('pagehide')]) { const page = open(); close(page); close(page); assert.equal(page.sent.length, 1); assert.equal(page.sent[0].keepalive, true); }
});
test('a count that does not arrive is lost and never repeated', async () => {
  for (const reply of [async () => { throw new Error('offline'); }, () => { throw new Error('blocked'); }]) { const page = open({reply}); page.names(); await new Promise(setImmediate); page.used('open'); page.names(); assert.equal(page.sent.length, 1); }
});
test('a browser that asks not to be tracked is not counted, and nothing is kept in it', () => {
  for (const options of [{navigator:{globalPrivacyControl:true}}, {navigator:{doNotTrack:'1'}}, {more:{doNotTrack:'1'}}]) {
    const page = open({...options, early:['start']}); page.used('finish'); assert.deepEqual(page.names(), []); assert.equal(page.memory.size, 0);
    assert.match(page.box.CCUsage.setting(), /disabled/); assert.doesNotMatch(page.box.CCUsage.setting(), /checked/); assert.match(page.box.CCUsage.setting(), /Không theo dõi/);
  }
  for (const navigator of [{doNotTrack:'0'}, {doNotTrack:null}, {doNotTrack:'unspecified'}, {globalPrivacyControl:false}]) assert.equal(open({navigator}).names().length, 1);
});
test('a browser that keeps nothing is not counted, because it would count again and again', () => {
  const page = open({storage:false}); page.used('start'); assert.deepEqual(page.names(), []); assert.match(page.box.CCUsage.setting(), /disabled/); assert.match(page.box.CCUsage.setting(), /không cho lưu dữ liệu/);
  const full = open({early:[]}); full.names(); full.box.localStorage.setItem = () => { throw new Error('full'); }; full.used('start'); assert.deepEqual(full.names(), [['open']], 'what cannot be remembered is not counted');
  assert.deepEqual(open({memory:new Map([[KEY, 'not json']])}).names(), [['open']]); assert.deepEqual(open({memory:new Map([[KEY, '{"first":5,"day":"2027-01-06","sent":"open"}']])}).names(), [['open']], 'a broken memory starts again');
});
test('the switch stops the counting at once and for later visits, and back on it does not count the same day twice', () => {
  const page = open(), box = checked => ({checked, matches:selector => selector === '[data-count-use]'}); assert.match(page.box.CCUsage.setting(), /checked/);
  page.fire('change', {target:box(false)}); assert.deepEqual(page.names(), [], 'also what was still waiting'); page.used('start'); assert.deepEqual(page.names(), []); assert.doesNotMatch(page.box.CCUsage.setting(), /checked|disabled/);
  assert.deepEqual(open({memory:page.memory, now:NOW + DAY}).names(), []); page.fire('change', {target:box(true)}); page.used('start'); page.used('open'); assert.deepEqual(page.names(), [['start']]);
  assert.deepEqual(page.toasts, ['Đã tắt đếm lượt dùng.', 'Đã bật đếm lượt dùng.']); page.fire('change', {target:{checked:true, matches:() => false}}); assert.equal(page.toasts.length, 2);
  page.box.localStorage.setItem = () => { throw new Error('full'); }; const refusedBox = box(false); page.fire('change', {target:refusedBox}); assert.equal(refusedBox.checked, true); assert.match(page.toasts[2], /Chưa lưu được/);
});
test('"delete everything" forgets the first day and keeps the switch', () => {
  const page = open(); page.names(); page.box.CCUsage.forget(); assert.deepEqual(page.saved(), {day:'2027-01-06', sent:['open']}); assert.deepEqual(open({memory:page.memory, now:NOW + 3 * DAY}).names(), [['open']]);
  page.box.CCUsage.choose(false); page.box.CCUsage.forget(); assert.equal(page.saved().off, true);
});
test('the three pages that show a part of this file are drawn again when it comes', () => {
  for (const hash of ['settings', 'privacy', 'admin']) assert.equal(open({hash}).drawn(), 1, hash); assert.equal(open({hash:'game'}).drawn(), 0);
});
test('the operator reads whole days with a title for every number', () => {
  const {CCUsage} = open().box, html = CCUsage.table([{day:'2027-01-06', open:12, new:9, start:'<b>', later:3}]);
  assert.match(html, /06\/01\/2027<\/th><td>12<\/td><td>9<\/td><td>0<\/td>/); assert.equal((html.match(/<td>/g) || []).length, CCUsage.COLUMNS.length); assert.equal((html.match(/<th[ >]/g) || []).length, CCUsage.COLUMNS.length + 2); assert.doesNotMatch(html, /<b>/); assert.match(CCUsage.table(), /Chưa có số đếm nào/);
});

// ---- Where the page counts: app.js with a list in place of usage.js ----
function app(hash = '#home') {
  const elements = new Map(), listeners = {}, root = {}, element = id => { if (!elements.has(id)) elements.set(id, {innerHTML:'', textContent:'', dataset:{}, classList:{toggle() {}}, setAttribute() {}, focus() {}}); return elements.get(id); }, scripts = [];
  const box = {CC, XQ, CCSteps:require('../web/lesson-steps.js'), console, Date, location:{at:hash, get hash() { return this.at; }, set hash(to) { this.at = '#' + to.replace(/^#/, ''); }, origin:'https://example.test', pathname:'/', search:''}, history:{replaceState() {}}, URL, AbortController,
    document:{getElementById:element, documentElement:{dataset:{}}, body:{classList:{toggle() {}}}, head:{append:script => scripts.push(script.src)}, createElement:() => ({}), querySelector:selector => selector === 'script[data-usage]' ? {getAttribute:() => 'usage.js?v=1'} : null, querySelectorAll:() => [], addEventListener:(name, fn) => (listeners[name] ??= []).push(fn)},
    localStorage:{getItem:() => null, setItem() {}, removeItem() {}}, setInterval() {}, setTimeout() {}, clearTimeout() {}, confirm:() => true, addEventListener:(name, fn) => (root[name] ??= []).push(fn), scrollTo() {}, FormData:class extends Map { constructor() { super(); } }};
  box.window = box; vm.createContext(box); vm.runInContext(source('fixtures.js'), box); vm.runInContext(source('app.js'), box, {filename:'app.js'}); const run = code => vm.runInContext(code, box); run('booting=false;maybeBot=()=>{}');
  const early = () => plain(run('used.early||[]')), clear = () => run('used.early=[]');
  return {run, early, clear, scripts, submit() { for (const fn of listeners.submit) fn({target:{id:'reflection-form'}, preventDefault() {}}); }, load() { for (const fn of root.load || []) fn(); }, press:(action, value = '') => { const el = {dataset:{action, value}, closest:selector => selector === '[data-action]' ? el : null}; for (const fn of listeners.click) fn({target:el, preventDefault() {}}); }};
}
test('app.js asks for the file only after the page has loaded', () => { const page = app(); assert.deepEqual(page.scripts, []); page.load(); assert.deepEqual(page.scripts, ['usage.js?v=1']); });
test('a game counts when it starts and when it ends: resigned, agreed, on time, by a mate', () => {
  const ends = {resign:page => page.press('resign', page.run('state.games[0].id')), agreed:page => { page.run("state.games[0].drawOffer={from:'w',expiresAt:Date.now()+9000}"); page.press('draw-accept', page.run('state.games[0].id')); },
    time:page => page.run('(g=>{g.clock.w=1;g.clock.last=Date.now()-5000;tickGame(g)})(state.games[0])'), mate:page => page.run("moveGame(state.games[0],'a0a9')")};
  for (const [name, end] of Object.entries(ends)) {
    const page = app(); page.run(name === 'mate' ? "mode='local';newGame({fen:'3k5/8R/9/9/9/9/9/9/9/R3K4 w'})" : "mode='local';newGame({seconds:60})"); assert.deepEqual(page.early(), ['start'], name); page.clear();
    if (name !== 'mate') { page.run("moveGame(state.games[0],'h2e2');moveGame(state.games[0],'h9g7')"); assert.deepEqual(page.early(), [], 'a move is not counted'); }
    end(page); assert.equal(page.run('state.games[0].status.over'), true, name); assert.deepEqual(page.early(), ['finish'], name);
  }
});
test('a game that was typed in is a review, and one that a fault ended is no finished game', () => {
  const page = app(); page.run("newGame({moves:['h2e2','h9g7'],imported:true})"); assert.ok(!page.early().includes('start')); page.run('render()'); assert.deepEqual([...new Set(page.early())], ['review']);
  const fault = app(); fault.run("mode='bot';newGame({})"); fault.clear(); fault.press('technical-end', fault.run('state.games[0].id')); assert.deepEqual(fault.early(), []);
});
test('an exercise counts when the learner sends their own thinking, and again when it is finished; an unfinished answer does not', () => {
  const page = app(); page.press('start', page.run('FIXTURES[0].id')); page.submit(); assert.deepEqual(page.early(), [], 'nothing was answered yet');
  page.run("state.session.answers=['a','b','c'];state.session.candidate=currentPuzzle().solution"); page.submit(); assert.deepEqual(page.early(), ['think']); page.clear(); page.press('finish'); assert.deepEqual(page.early(), ['practice']);
});
test('"delete everything" reaches the memory of the counts', () => { const page = app(); page.run("window.CCUsage={setting:()=>'',forget(){window.forgot=true;}}"); page.press('delete'); assert.equal(page.run('window.forgot'), true); });
test('looking at a finished game counts as a review; a running game does not', () => {
  for (const name of ['moments', 'replay']) { const page = app(); page.run("mode='local';newGame({})"); page.clear(); page.run(`location.hash='#${name}/'+state.games[0].id;render()`); assert.deepEqual(page.early(), [], name + ' during the game');
    page.press('resign', page.run('state.games[0].id')); page.clear(); page.run('render()'); assert.deepEqual([...new Set(page.early())], ['review'], name); }
});

(async () => { let failed = 0; for (const {name, fn} of tests) { try { await fn(); console.log('PASS ' + name); } catch (error) { failed++; console.error('FAIL ' + name + '\n' + error.stack); } } console.log(`${tests.length - failed}/${tests.length} usage tests passed`); process.exitCode = failed ? 1 : 0; })();
