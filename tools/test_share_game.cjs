/* The pages of a shared game (web/share-game.js) together with app.js, which loads that file on demand: what the owner
 * sends and sees, and what anybody with the link sees. What the server keeps, checks and answers is tested in
 * tests/test_shared_games.py. Run: node tools/test_share_game.cjs */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const source = name => fs.readFileSync(path.join(__dirname, '../web', name), 'utf8'), INDEX = source('index.html');
const XQ = require('../web/xiangqi.js'), CC = {...require('../web/learning.js'), ...require('../web/experience.js'), ...require('../web/game-tools.js')};
const CCPublic = require('../web/public-profile.js'), Share = require('../web/share-game.js'), english = require('../web/i18n-en-ui.js'), shell = require('../web/v6-ui.js');
const inEnglish = text => english.translate(text, s => shell.t(s, 'en')), VIETNAMESE = /[ăâđêôơưàáạảãằắặẳẵầấậẩẫèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i;
const tests = [], test = (name, fn) => tests.push({name, fn}), ID = '0123456789abcdef', OTHER = 'fedcba9876543210', BAD = '<img src=x onerror=alert(1)>';
const settle = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); }, count = (text, pattern) => (text.match(pattern) || []).length;
const plain = value => JSON.parse(JSON.stringify(value));

// ---- Games as this device keeps them ----
function game(moves, more = {}) {
  let pos = XQ.Position.fromFen(more.initialFen || XQ.START_FEN); const start = pos.fen();
  const history = moves.map(move => { const next = pos.play(move), step = {move, before:pos.fen(), after:next.fen(), side:pos.turn}; pos = next; return step; });
  return {id:'g1', title:'Ván với máy', createdAt:1767000000000, mode:'bot', player:'b', level:3, depth:1, initialFen:start, fen:pos.fen(), moves:history, status:{over:true, winner:'b', reason:'Xin thua'}, clock:{enabled:false}, invalidMoves:[], ...more};
}
const OPENING = ['h2e2', 'h9g7', 'h0g2', 'i9h9'], MATE = {initialFen:'3k5/8R/9/9/9/9/9/9/9/R3K4 w'};
// Both Chariots go up and down until the position has been there four times.
const REPEATED = ['a0a1', 'a9a8', 'a1a0', 'a8a9', 'a0a1', 'a9a8', 'a1a0', 'a8a9', 'a0a1', 'a9a8', 'a1a0', 'a8a9'];
const shared = (more = {}) => ({mode:'bot', side:'b', level:3, initialFen:XQ.START_FEN, moves:OPENING, winner:'b', reason:'resigned', players:{w:{name:'Máy cấp 3', kind:'bot', publicId:null}, b:{name:'Người chia sẻ', kind:'owner', publicId:null}}, ...more});

// ---- app.js, the account and share-game.js in one page; `server` stands for the real one ----
function open({hash = '#home', search = '', user = null, games = [], links = [], game:view = shared(), fail = {}, language = 'vi', file = 'there', share = null} = {}) {
  const listeners = {}, rootListeners = {}, elements = new Map(), timers = [], sent = [], toasts = [], scripts = [], copied = [], asked = [], replaced = [], focused = [], server = {links, view, fail};
  const element = id => { if (!elements.has(id)) elements.set(id, {innerHTML:'', textContent:'', hidden:false, dataset:{}, classList:{toggle() {}}, setAttribute() {}, focus() {}, querySelector:() => null, getBoundingClientRect:() => ({})}); return elements.get(id); };
  // The answer is that of the moment of the question; server.hold keeps it on its way.
  const answer = async (url, options) => { const {hold} = server, reply = await now(url, options); await hold; return reply; };
  const now = async (url, options = {}) => {
    if (sent.push([options.method || 'GET', url, options.body && plain(options.body)]) > 200) return new Promise(() => {});   // a page that asks without end fails its test instead of holding it up
    const name = (options.method || 'GET') + ' ' + url.replace(/\/[0-9a-f]{16}$/, '/*');
    if (server.fail[name]) throw Object.assign(new Error(server.fail[name][0]), {code:server.fail[name][1]});
    if (url.startsWith('/api/public/games/')) return server.view;
    if (options.method === 'POST') { const own = server.links.find(link => link.gameId === options.body.gameId) || {id:OTHER, gameId:options.body.gameId, createdAt:'2026-12-30T18:00:00Z'}; server.links = [own, ...server.links.filter(link => link !== own)]; return {share:own}; }
    if (options.method === 'DELETE') server.links = url.endsWith('/shares') ? [] : server.links.filter(link => !url.endsWith(link.id));
    return {shares:[...server.links]};
  };
  const location = {origin:'https://cochill.test', pathname:'/', search, at:hash, get hash() { return this.at; }, set hash(to) { this.at = to && '#' + to.replace(/^#/, ''); }, get href() { return this.origin + this.pathname + this.search + this.hash; }};
  const document = {hidden:false, title:'', documentElement:{dataset:{}, lang:language}, body:{classList:{toggle() {}}}, head:{append:script => scripts.push(script)}, getElementById:element,
    createElement:() => ({}), querySelector:selector => selector === 'script[data-share-game]' ? {getAttribute:() => 'share-game.js?v=12345678'} : selector === '[data-share="copy"]' && element('main').innerHTML.includes('data-share="copy"') ? {focus() { focused.push(selector); }} : null, querySelectorAll:() => [], addEventListener:(name, fn) => (listeners[name] ||= []).push(fn)};
  const box = {CC, XQ, CCPublic, CCSteps:require('../web/lesson-steps.js'), FIXTURES:[], document, location, console, URL, AbortController, now:1767000000000,
    Date:class extends Date { static now() { return box.now; } }, history:{replaceState:(a, b, url) => { replaced.push(String(url)); location.hash = new URL(url).hash; location.search = new URL(url).search; }},
    navigator:{clipboard:{writeText:async text => { if (server.fail.clipboard) throw new Error('no'); copied.push(text); }}, ...(share ? {share} : {})},
    localStorage:{data:new Map(), getItem(key) { return this.data.get(key) ?? null; }, setItem(key, value) { this.data.set(key, value); }, removeItem(key) { this.data.delete(key); }},
    setInterval:(fn, delay) => { timers.push({fn, delay, id:timers.length + 1, on:true}); return timers.length; }, clearInterval:id => { const timer = timers.find(item => item.id === id); if (timer) timer.on = false; }, setTimeout:() => 1, clearTimeout() {},
    confirm:text => { asked.push(text); return !server.fail.confirm; }, FormData:class extends Map {}, addEventListener:(name, fn) => (rootListeners[name] ||= []).push(fn), scrollTo() {},
    CCV6UI:{language:() => language, mascot:() => '<img class="pet-chill" alt="">'}, toasts};
  box.window = box; vm.createContext(box); const run = code => vm.runInContext(code, box);
  box.localStorage.setItem('co-chill-v4-browser', JSON.stringify({...CC.fresh(), games})); vm.runInContext(source('app.js'), box, {filename:'app.js'});
  // As in index.html, the account part is there only after app.js.
  run('booting = false; toast = text => toasts.push(text)'); box.CCCloudUI = {sessionUser:() => user, snapshot:() => ({client:{request:answer}}), save() {}, refreshChrome() {}};
  const load = () => { vm.runInContext(source('share-game.js'), box, {filename:'share-game.js'}); };
  if (file === 'there') load();
  const main = () => element('main').innerHTML;
  const page = {box, run, sent, toasts, scripts, copied, asked, replaced, focused, server, main, load, timers:() => timers.filter(timer => timer.on && timer.delay === 1300),
    async fire(kind, event) { for (const fn of listeners[kind] || []) await fn(event); await settle(); },
    async visit(to) { location.hash = to; for (const fn of rootListeners.hashchange || []) fn({}); run('render()'); await settle(); },
    // Presses the button with these words, wherever its action is handled.
    async press(label) {
      const tag = [...main().matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].find(([, , words]) => words.replace(/<[^>]*>/g, '').trim() === label)?.[1]; assert.ok(tag, `no button “${label}”`); assert.doesNotMatch(tag, /\bdisabled\b/, label);
      const dataset = Object.fromEntries([...tag.matchAll(/data-([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value])), button = {dataset, disabled:false};
      button.closest = selector => selector === '[data-share]' && dataset.share || selector === '[data-action]' && dataset.action || selector === '[data-action^="replay-"]' && dataset.action?.startsWith('replay-') ? button : null;
      await this.fire('click', {target:button, preventDefault() {}}); return button;
    },
    at:() => Number(main().match(/<span class="pill">(\d+) \/ \d+<\/span>/)[1]), tick() { for (const timer of page.timers()) timer.fn(); }};
  return page;
}
const MEMBER = {id:'user_one', role:'user', profileVisibility:'private', publicId:'aaaaaaaaaaaa'};
const start = async options => { const page = open(options); await page.visit(options.hash); return page; };

// ---- What is sent ----
test('the owner sends the moves and how the game ended, and nothing that was written or learned', () => {
  const full = game(OPENING, {notes:[{ply:2, text:'ghi chú riêng'}], analysis:{positions:4}, puzzles:[{id:'g1-p1'}], title:'Ván buồn của tôi', evidence:['x']}), copy = Share.copyOf(full);
  assert.deepEqual(copy, {gameId:'g1', mode:'bot', player:'b', level:3, initialFen:XQ.START_FEN, moves:OPENING, winner:'b', reason:'resigned'});
  assert.deepEqual(Share.copyOf(game(OPENING, {id:'online-abc', mode:'online'})), {gameId:'online-abc'}, 'the server has its own record of a game from a room');
});
test('every way in which a game ends here becomes one that the server knows', () => {
  const python = fs.readFileSync(path.join(__dirname, '../app/shared_games.py'), 'utf8'), decided = [...python.match(/^DECIDED = \(([^)]*)\)/m)[1].matchAll(/'(\w+)'/g)].map(m => m[1]);
  const ends = [['Xin thua', 'w', 'resigned', 'w'], ['Hết thời gian', 'b', 'timeout', 'b'], ['Hai bên đồng ý hòa', null, 'draw_agreed', null], ['Chiếu hết', 'w', '', null], ['Hết nước đi', 'b', '', null], ['Lặp lại', 'w', '', null], ['Kết thúc do sự cố kỹ thuật', null, '', null], ['Đã nhập để học', null, '', null]];
  for (const [words, winner, code, sent] of ends) { const copy = Share.copyOf(game(OPENING, {status:{over:true, winner, reason:words}})); assert.deepEqual([copy.reason, copy.winner], [code, sent], words); assert.equal(copy.winner !== null, decided.includes(copy.reason), words); }
  // The words are those that app.js writes.
  for (const words of ['Xin thua', 'Hết thời gian', 'Hai bên đồng ý hòa']) assert.ok(source('app.js').includes(`reason:'${words}'`), words);
  assert.equal(Share.copyOf(game(OPENING, {mode:'local', level:undefined})).level, null); assert.equal(Share.copyOf(game(OPENING, {level:undefined})).level, null, 'the basic computer has no level');
  assert.ok(Number(python.match(/^MAX_MOVES = (\d+)$/m)[1]) >= 200, 'a game with the computer stops at 200 half-moves');
});

// ---- The owner ----
test('a guest reads why a link needs an account, and nothing is asked of the server', async () => {
  for (const hash of ['#share/g1', '#share']) { const a = await start({hash, games:[game(OPENING)]}); assert.match(a.main(), /Cần tài khoản để tạo link/); assert.match(a.main(), /Người xem thì không cần tài khoản\./); assert.match(a.main(), /href="#account"/); assert.deepEqual(a.sent, []); assert.doesNotMatch(a.main(), /data-share="create"/); }
});
test('only a finished game with a move in it can be shared', async () => {
  const page = async (id, games) => (await start({hash:'#share/' + id, user:MEMBER, games})).main();
  assert.match(await page('nothing', []), /Không tìm thấy ván/); assert.match(await page('g1', [game([])]), /Chưa chia sẻ được ván này/); assert.match(await page('g1', [game(OPENING, {status:{over:false, winner:null, reason:''}})]), /Chưa chia sẻ được ván này/);
  const a = open({games:[game([])]}); a.run('globalThis.link = shareLink'); assert.equal(a.box.link(game([]), 'quiet'), ''); assert.equal(a.box.link(game(OPENING, {id:'a"b'}), 'quiet'), '<a class="quiet" href="#share/a&quot;b">Chia sẻ ván này</a>');
});
test('before the link: what people will see depends on the kind of game and on the profile', async () => {
  const words = async (user, more = {}) => { const html = (await start({hash:'#share/g1', user, games:[game(OPENING, more)]})).main(); return html.slice(html.indexOf('<h2>Người có link'), html.indexOf('</ul>')); };
  const hidden = /Không thấy tên bạn, chỉ thấy “Người chia sẻ”/, open = /Tên hiển thị của bạn, vì hồ sơ của bạn đang công khai/, PUBLIC = {...MEMBER, profileVisibility:'public'};
  assert.match(await words(MEMBER), hidden); assert.match(await words(PUBLIC), open); assert.doesNotMatch(await words(PUBLIC), hidden);
  for (const user of [{...PUBLIC, profileHidden:{reason:'x'}}, {...PUBLIC, role:'admin'}, {...MEMBER, profileVisibility:'unset'}]) assert.match(await words(user), hidden, 'the server does not show this name either');
  assert.match(await words(PUBLIC, {id:'g1', mode:'online'}), /Tên đối thủ chỉ hiện khi hồ sơ của họ đang công khai/); assert.doesNotMatch(await words(PUBLIC), /Tên đối thủ/);
  for (const mode of ['local', 'import']) { const text = await words(PUBLIC, {mode}); assert.match(text, /Không thấy tên ai\./); assert.doesNotMatch(text, open); }
  assert.match(await words(MEMBER), /Không thấy ghi chú, câu trả lời hay phần học của bạn/);
});
test('making a link, copying it, and switching it off', async () => {
  const a = await start({hash:'#share/g1', user:MEMBER, games:[game(OPENING)]}); assert.deepEqual(a.sent, [['GET', '/api/account/shares', undefined]]); assert.doesNotMatch(a.main(), /\?van=/);
  await a.press('Tạo link'); assert.deepEqual(a.sent.at(-1), ['POST', '/api/account/shares', plain(Share.copyOf(game(OPENING)))]); assert.ok(a.main().includes(`<code data-no-translate>https://cochill.test/?van=${OTHER}</code>`)); assert.deepEqual(a.toasts, ['Đã tạo link.']); assert.deepEqual(a.focused, ['[data-share="copy"]'], 'the next thing to do with it');
  assert.match(a.main(), new RegExp(`href="#van/${OTHER}">Xem như người nhận`)); assert.doesNotMatch(a.main(), /Gửi qua ứng dụng khác/, 'only where the phone can do it');
  await a.press('Sao chép link'); assert.deepEqual(a.copied, ['https://cochill.test/?van=' + OTHER]); a.server.fail.clipboard = true; await a.press('Sao chép link'); assert.match(a.toasts.at(-1), /Hãy tự chép: https:\/\/cochill\.test\/\?van=/);
  a.server.fail.confirm = true; await a.press('Tắt link'); assert.equal(a.sent.length, 2, 'not without a yes'); assert.match(a.asked[0], /không mở được ván nữa\. Nếu bạn chia sẻ lại, link sẽ khác/);
  a.server.fail.confirm = false; await a.press('Tắt link'); assert.deepEqual(a.sent.at(-1), ['DELETE', '/api/account/shares/' + OTHER, {}]); assert.doesNotMatch(a.main(), /\?van=/); assert.match(a.main(), />Tạo link</);
});
test('the owner looks at the page of the link, switches it off, and then finds it switched off there too', async () => {
  const a = await start({hash:'#share/g1', user:MEMBER, games:[game(OPENING)], links:[{id:ID, gameId:'g1', createdAt:'2026-12-30T10:00:00Z'}]}); await a.visit('#van/' + ID); assert.equal(a.at(), 0); await a.visit('#share/g1'); await a.press('Tắt link');
  a.server.fail['GET /api/public/games/*'] = ['Link này đã tắt hoặc không đúng.', 'share_not_found']; await a.visit('#van/' + ID); assert.match(a.main(), /Không mở được ván này/);
});
test('the phone\'s own way to send a link gets the address; closing it is not an error', async () => {
  const given = [], a = await start({hash:'#share/g1', user:MEMBER, games:[game(OPENING)], links:[{id:ID, gameId:'g1', createdAt:'2026-12-30T10:00:00Z'}], share:async data => { given.push(plain(data)); throw new Error('AbortError'); }});
  await a.press('Gửi qua ứng dụng khác'); assert.deepEqual(given, [{title:'Cờ Chill', url:'https://cochill.test/?van=' + ID}]); assert.deepEqual(a.toasts, []);
});
test('a refusal is shown, the button works again, and the page can be asked again after an error', async () => {
  const a = await start({hash:'#share/g1', user:MEMBER, games:[game(OPENING)], fail:{'POST /api/account/shares':['Bạn đang chia sẻ 100 ván. Hãy tắt bớt link rồi thử lại.', 'share_limit']}});
  const button = await a.press('Tạo link'); assert.equal(button.disabled, false); assert.match(a.toasts[0], /100 ván/); assert.match(a.main(), />Tạo link</);
  const b = await start({hash:'#share/g1', user:MEMBER, games:[game(OPENING)], fail:{'GET /api/account/shares':['Không kết nối được máy chủ.', 'network']}}); assert.match(b.main(), /role="alert">Không kết nối được máy chủ\./); assert.doesNotMatch(b.main(), />Tạo link</, 'there may be one already');
  b.server.fail = {}; await b.press('Tải lại'); assert.match(b.main(), />Tạo link</);
});
test('the list asks once a visit, names the games, and switches off one link or all of them', async () => {
  const links = [{id:ID, gameId:'g1', createdAt:'2026-12-30T18:00:00Z'}, {id:OTHER, gameId:'gone', createdAt:'2026-12-30T10:00:00Z'}], a = await start({hash:'#share', user:MEMBER, games:[game(OPENING, {title:BAD})], links});
  a.run('render();render()'); await settle(); assert.equal(a.sent.length, 1, 'not at every redraw'); assert.doesNotMatch(a.main(), /<img src/); assert.match(a.main(), /&lt;img src=x/); assert.match(a.main(), /31\/12\/2026/, 'Vietnam time');
  assert.match(a.main(), /href="#share\/g1">Xem link/); assert.match(a.main(), new RegExp(`<h3 aria-level="2">Ván đã chia sẻ</h3>[\\s\\S]*href="#van/${OTHER}">Xem ván`), 'a game that is not on this device');
  await a.press('Tắt tất cả link'); assert.deepEqual(a.sent.at(-1).slice(0, 2), ['DELETE', '/api/account/shares']); assert.match(a.main(), /Bạn chưa chia sẻ ván nào/);
  const one = await start({hash:'#share', user:MEMBER, games:[game(OPENING)], links:[links[0]]}); assert.doesNotMatch(one.main(), /Tắt tất cả link/); await one.visit('#home'); await one.visit('#share'); assert.equal(one.sent.length, 2, 'the next visit asks again: another device may have changed the list');
});
test('after another person has signed in, the list of the one before is not shown', async () => {
  const user = {...MEMBER}, a = await start({hash:'#share', user, games:[game(OPENING)], links:[{id:ID, gameId:'g1', createdAt:'2026-12-30T10:00:00Z'}]}); assert.match(a.main(), /Xem link/);
  user.id = 'user_two'; a.server.links = []; a.run('render()'); assert.doesNotMatch(a.main(), /Xem link/); await settle(); assert.match(a.main(), /Bạn chưa chia sẻ ván nào/);
});
test('an answer that comes late changes neither the list of another account nor the page that is open by then', async () => {
  let arrive; const late = a => { a.server.hold = new Promise(done => { arrive = done; }); }, main = a => a.box.document.getElementById('main');
  const user = {...MEMBER}, a = open({user, games:[game(OPENING)], links:[{id:ID, gameId:'g1', createdAt:'2026-12-30T10:00:00Z'}]}); late(a); await a.visit('#share'); assert.match(a.main(), /Đang tải…/);
  Object.assign(user, {id:'user_two'}); Object.assign(a.server, {links:[], hold:null}); a.run('render()'); await settle(); assert.match(a.main(), /Bạn chưa chia sẻ ván nào/); arrive(); await settle(); assert.match(a.main(), /Bạn chưa chia sẻ ván nào/, 'not the list of the person before'); assert.equal(a.sent.length, 2, 'and no reason to ask again');
  Object.assign(a.server, {hold:null}); await a.visit('#share/g1'); late(a); const made = a.press('Tạo link'); await settle(); Object.assign(user, {id:'user_three'}); Object.assign(a.server, {links:[], hold:null}); await a.visit('#share'); arrive(); await made; await settle(); assert.match(a.main(), /Bạn chưa chia sẻ ván nào/, 'nor the link that the person before has just made');
  const d = open({user:MEMBER}); late(d); await d.visit('#share'); await d.visit('#home'); main(d).innerHTML = 'half a word'; arrive(); await settle(); assert.equal(d.main(), 'half a word');
  const b = await start({hash:'#share/g1', user:MEMBER, games:[game(OPENING)]}); late(b); let pressed = b.press('Tạo link'); await settle(); await b.visit('#home'); main(b).innerHTML = 'half a word'; arrive(); await pressed; assert.equal(b.main(), 'half a word'); assert.deepEqual(b.toasts, ['Đã tạo link.']);
  b.server.hold = null; await b.visit('#share/g1'); assert.match(b.main(), /\?van=/); late(b); pressed = b.press('Tắt link'); await settle(); await b.visit('#home'); main(b).innerHTML = 'half a word'; arrive(); await pressed; assert.equal(b.main(), 'half a word');
  const c = open(); late(c); await c.visit('#van/' + ID); await c.visit('#home'); main(c).innerHTML = 'half a word'; arrive(); await settle(); assert.equal(c.main(), 'half a word');
});

// ---- Anybody with the link ----
test('the link opens on the first position, from the side of the person who shared it, with both names', async () => {
  const a = await start({hash:'#van/' + ID}); assert.deepEqual(a.sent, [['GET', '/api/public/games/' + ID, undefined]]); const html = a.main();
  assert.equal(a.at(), 0); assert.equal(a.run('boardFlipped'), true, 'Black shared it'); assert.match(html, /Thế cờ ban đầu/); assert.match(html, /<h2>Đen thắng<\/h2><p><span>Xin thua<\/span> · <span>2 nước<\/span>/);
  assert.ok(html.indexOf('Máy cấp 3') < html.indexOf('data-square') && html.indexOf('data-square') < html.indexOf('Người chia sẻ'), 'each name on its own side of the board'); assert.equal(count(html, /<span class="pill">Thắng<\/span>/g), 1); assert.match(html, /Người chia sẻ<\/b><\/span><span class="pill">Thắng/);
  assert.match(html, /Chơi thử một ván của bạn/); assert.doesNotMatch((await start({hash:'#van/' + ID, user:MEMBER})).main(), /Chơi thử một ván của bạn/, 'not for somebody who has an account');
  const red = await start({hash:'#van/' + ID, game:shared({side:'w'})}); assert.equal(red.run('boardFlipped'), false); assert.doesNotMatch(html + red.main(), /phương án|nước tốt hơn|lời giải|phân tích/i, 'the game, not what somebody thinks of it');
});
test('a public name leads to the profile, and a name can never become part of the page', async () => {
  const players = {w:{name:BAD, kind:'public', publicId:'0123456789ab'}, b:{name:'Người chơi ẩn', kind:'private', publicId:null}}, a = await start({hash:'#van/' + ID, game:shared({mode:'online', level:null, side:'w', players})});
  assert.match(a.main(), /<a data-no-translate href="#u\/0123456789ab">&lt;img src=x onerror=alert\(1\)&gt;<\/a>/); assert.doesNotMatch(a.main(), /<img src=x/); assert.match(a.main(), /<b>Người chơi ẩn<\/b>/); assert.match(a.main(), /do máy chủ Cờ Chill ghi lại/);
  const nobody = await start({hash:'#van/' + ID, game:shared({mode:'local', side:null, level:null, players:{}})}); assert.doesNotMatch(nobody.main(), /<b><\/b>|undefined|null/); assert.match(nobody.main(), /Máy chủ chỉ kiểm tra rằng mọi nước đều đúng luật/);
});
test('stepping through the game: the board, the words and the marked move go together, and it stops at both ends', async () => {
  const a = await start({hash:'#van/' + ID, game:shared({side:'w'})}), marked = () => a.main().match(/<button aria-current="true"[^>]*>([^<]*)</)?.[1]; assert.equal(marked(), undefined); assert.match(a.main(), /<button[^>]*data-action="replay-prev"[^>]* disabled/);
  await a.press('Sau →'); assert.equal(a.at(), 1); assert.equal(marked(), 'P2-5'); assert.match(a.main(), /<span>Đỏ đi Pháo\.<\/span> <span class="tiny-badge">P2-5</); for (let i = 0; i < 3; i++) await a.press('Sau →');
  assert.equal(a.at(), 4); assert.match(a.main(), /<button[^>]*data-action="replay-next"[^>]* disabled/); await a.press('← Trước'); assert.equal(a.at(), 3); await a.press('P2-5'); assert.equal(a.at(), 1);
  for (const label of ['Nước trước', 'Nước tiếp']) assert.ok(a.main().includes(`aria-label="${label}"`), 'a phone shows only the arrow');
});
test('the game plays by itself, waits for a finger that is down, stops at the end and starts again', async () => {
  const a = await start({hash:'#van/' + ID}); await a.press('Tự chạy'); assert.equal(a.at(), 1, 'the first move at once'); assert.equal(a.timers().length, 1); assert.match(a.main(), />Dừng</);
  a.tick(); assert.equal(a.at(), 2); await a.fire('pointerdown', {target:{closest:() => null}}); a.tick(); assert.equal(a.at(), 2, 'a page drawn again would swallow the click'); await a.fire('pointerup', {}); a.tick(); assert.equal(a.at(), 3);
  a.box.document.hidden = true; a.tick(); assert.equal(a.at(), 3, 'nobody is looking'); a.box.document.hidden = false; a.tick(); assert.equal(a.at(), 4); assert.equal(a.timers().length, 0); assert.match(a.main(), />Tự chạy</); await a.press('Tự chạy'); assert.equal(a.at(), 1, 'from the beginning');
});
test('whoever steps by hand has taken over, and a page that is left does not go on playing', async () => {
  for (const label of ['Sau →', '← Trước', 'Dừng']) { const a = await start({hash:'#van/' + ID}); await a.press('Tự chạy'); a.tick(); await a.press(label); assert.equal(a.timers().length, 0, label); assert.match(a.main(), />Tự chạy</); }
  const a = await start({hash:'#van/' + ID}); await a.press('Tự chạy'); await a.visit('#home'); assert.equal(a.timers().length, 0); await a.visit('#van/' + ID); assert.equal(a.at(), 0, 'a new visit begins at the beginning'); assert.equal(a.sent.length, 1, 'the game is still here');
  const b = await start({hash:'#van/' + ID}); await b.press('Tự chạy'); b.run('replayIndex = 99'); b.tick(); assert.equal(b.timers().length, 0, 'no move left');
});
test('a link that was switched off, and one that could not be loaded, are told apart', async () => {
  const gone = await start({hash:'#van/' + ID, fail:{'GET /api/public/games/*':['Link này đã tắt hoặc không đúng.', 'share_not_found']}}); assert.match(gone.main(), /Không mở được ván này/); assert.match(gone.main(), /Hãy hỏi lại người gửi/); assert.doesNotMatch(gone.main(), /Tải lại|Xem lại từng nước/);
  const lost = await start({hash:'#van/' + ID, fail:{'GET /api/public/games/*':['Không kết nối được máy chủ.', 'network']}}); assert.match(lost.main(), /role="alert">Không kết nối được máy chủ\./); lost.server.fail = {}; await lost.press('Tải lại'); assert.equal(lost.at(), 0);
  assert.throws(() => Share.played(shared({moves:['a0a5']})), /./, 'moves that cannot be played are never shown as a game');
});
test('how a game ended: from its moves, from the server, or honestly unknown', () => {
  const ending = more => Share.ending(Share.played(shared(more)));
  assert.deepEqual(ending({winner:'w', reason:'Chiếu hết', ...MATE, moves:['a0a9']}), ['Đỏ thắng', 'Chiếu hết']); assert.deepEqual(ending({winner:null, reason:'draw_agreed'}), ['Hòa', 'Hòa thỏa thuận']); assert.deepEqual(ending({winner:'w', reason:'timeout'}), ['Đỏ thắng', 'Hết giờ']);
  assert.deepEqual(ending({winner:null, reason:''}), ['Ván không ghi kết quả', '']); assert.deepEqual(ending({mode:'online', winner:null, reason:'room_closed'}), ['Ván không ghi kết quả', 'Phòng đã đóng']);
  assert.deepEqual(ending({mode:'online', winner:null, reason:'repetition'}), ['Hòa', 'Hòa: thế cờ xuất hiện 4 lần']); assert.deepEqual(ending({mode:'online', winner:'w', reason:'perpetual_check'}), ['Đỏ thắng', 'Bên thua chiếu liên tục, thế cờ xuất hiện 4 lần']);
  // The same words that ended the game on the device where it was played.
  for (const [moves, title] of [[REPEATED, 'Hòa'], [Array(3).fill(['b2b3', 'h7d7', 'b3b2', 'd7h7']).flat(), 'Cần kiểm chứng phán quyết']]) {
    const told = CC.repetitionStatus(XQ.START_FEN, moves); assert.match(told.reason, /4 lần/); assert.deepEqual(ending({winner:null, reason:'', moves}), [title, told.reason]);
  }
  assert.deepEqual(ending({mode:'import', winner:null, reason:'', moves:REPEATED}), ['Ván không ghi kết quả', ''], 'nobody played a record by these rules');
});
test('a visitor keeps the game in their own library, as an imported one', async () => {
  const a = await start({hash:'#van/' + ID}); await a.press('Lưu vào Ván của tôi'); const [kept] = a.run('state.games'); assert.deepEqual([kept.mode, kept.player, plain(kept.moves).map(m => m.move).join(), kept.status.over], ['import', 'b', OPENING.join(), true]); assert.equal(a.box.location.hash, '#moments/' + kept.id); assert.equal(kept.title, 'Ván / thế cờ đã nhập');
});
test('during a game of one\'s own the link waits', async () => {
  const a = await start({hash:'#van/' + ID, games:[game(OPENING, {status:{over:false, winner:null, reason:''}})]}); assert.match(a.main(), /Ván đang diễn ra/); assert.deepEqual(a.sent, []);
});

// ---- The address and the file that comes later ----
test('the address of a link becomes a page of the app; other addresses stay as they are', () => {
  const to = (search, hash = '') => { const a = open({search, hash}); return [a.box.location.hash, a.box.location.search]; };
  assert.deepEqual(to('?van=' + ID), ['#van/' + ID, '']); assert.deepEqual(to(`?van=${ID}&lang=en`), ['#van/' + ID, '?lang=en']); assert.deepEqual(to('?van=' + ID, '#home'), ['#home', ''], 'a page that was opened later wins'); assert.deepEqual(to('?lang=en', '#lessons'), ['#lessons', '?lang=en']);
  const code = CC.positionCode(XQ.START_FEN); assert.deepEqual(to('?the=' + code), ['#position/' + code, '']); assert.deepEqual(to(`?the=${code}&lang=en`), ['#position/' + code, '?lang=en']); assert.deepEqual(to('?the=' + code, '#home'), ['#home', '']);
  assert.equal(open({search:'?lang=en'}).replaced.length, 0); assert.equal(open({hash:'#van/' + ID}).box.location.hash, '#van/' + ID);
  const odd = open({hash:'', search:'?van=' + encodeURIComponent('"><img src=x>')}); odd.run('render()'); assert.doesNotMatch(odd.main(), /<img src=x>/);
  const wrong = open({hash:'', search:'?the=' + encodeURIComponent('"><img src=x>')}); wrong.run('render()'); assert.match(wrong.main(), /thiếu hoặc sai/); assert.doesNotMatch(wrong.main(), /<img src=x>/);
});
test('an English reader sends an English address', () => {
  const a = open({language:'en'}); assert.equal(a.box.CCShare.address(ID), `https://cochill.test/?van=${ID}&lang=en`); assert.equal(open().box.CCShare.address(ID), 'https://cochill.test/?van=' + ID);
});
test('the file is asked for once, on the first of these pages, with its version; a failure can be tried again', async () => {
  const a = open({file:'later', user:MEMBER, games:[game(OPENING)]}); await a.visit('#home'); assert.deepEqual(a.scripts, []); await a.visit('#share/g1'); a.run('render()'); assert.equal(a.scripts.length, 1); assert.equal(a.scripts[0].src, 'share-game.js?v=12345678'); assert.match(a.main(), /Đang tải…/); assert.match(a.main(), /<h1>Chia sẻ ván này<\/h1>/);
  a.scripts[0].onerror(); assert.match(a.main(), /role="alert">Chưa tải được trang này\. Kiểm tra mạng rồi thử lại\./); assert.equal(a.scripts.length, 1); await a.press('Tải lại'); assert.equal(a.scripts.length, 2); a.load(); a.scripts[1].onload(); await settle(); assert.match(a.main(), />Tạo link</);
  const b = open({file:'later'}); await b.visit('#van/' + ID); await b.visit('#home'); b.box.document.getElementById('main').innerHTML = 'half a word'; b.load(); b.scripts[0].onload(); assert.equal(b.main(), 'half a word', 'the reader is somewhere else by now');
  assert.match(INDEX, /<script type="text\/plain" data-share-game src="share-game\.js\?v=[0-9a-f]{8}"><\/script>/);
});

test('every page of it reads in English, and no page shows a machine coordinate', async () => {
  const PUBLIC = {...MEMBER, profileVisibility:'public'}, links = [{id:ID, gameId:'g1', createdAt:'2026-12-30T18:00:00Z'}, {id:OTHER, gameId:'gone', createdAt:'2026-12-30T10:00:00Z'}], games = [game(OPENING, {title:'Ván với máy'})], NOT = {'GET /api/public/games/*':['Link này đã tắt hoặc không đúng.', 'share_not_found']};
  const setups = [{hash:'#share'}, {hash:'#share/g1', games}, {hash:'#share', user:MEMBER}, {hash:'#share', user:MEMBER, games, links}, {hash:'#share/g1', user:MEMBER, games}, {hash:'#share/g1', user:PUBLIC, games:[game(OPENING, {mode:'online'})], links, share:async () => {}}, {hash:'#share/g1', user:PUBLIC, games:[game(OPENING, {mode:'local'})]}, {hash:'#share/none', user:MEMBER}, {hash:'#share/g1', user:MEMBER, games:[game([])]},
    {hash:'#van/' + ID}, {hash:'#van/' + ID, user:MEMBER, game:shared({mode:'online', winner:null, reason:'draw_agreed', players:{w:{name:'Khách', kind:'guest'}, b:{name:'Người chơi đã xóa', kind:'deleted'}}})}, {hash:'#van/' + ID, game:shared({mode:'import', level:null, winner:null, reason:'', players:{}})}, {hash:'#van/' + ID, game:shared({mode:'local', side:null, level:null, players:{}})}, {hash:'#van/' + ID, fail:NOT}, {hash:'#share/g1', file:'later'}, {hash:'#van/' + ID, file:'later'}];
  for (const setup of setups) {
    const a = await start(setup); if (a.main().includes('replay-next')) { await a.press('Sau →'); await a.press('Tự chạy'); } const html = a.main().replace(/<(\w+)[^>]*data-no-translate[^>]*>[\s\S]*?<\/\1>/g, '');
    for (const text of [...html.matchAll(/>([^<]+)</g), ...html.matchAll(/(?:aria-label|title|placeholder)="([^"]+)"/g)].map(m => m[1].replace(/&quot;/g, '"').trim()).filter(Boolean)) { const said = inEnglish(text); assert.doesNotMatch(said.replace(/Cờ Chill/g, ''), VIETNAMESE, `${setup.hash}: “${text}” → “${said}”`); }
    assert.doesNotMatch(html.replace(/<[^>]*>/g, ' '), /\b[a-i]\d[a-i]\d\b/);
  }
});

(async () => {
  let passed = 0; process.exitCode = 1;   // also when a test waits for something that never comes: node then ends without a word
  for (const {name, fn} of tests) { try { await fn(); passed++; } catch (error) { console.error('FAIL ' + name + '\n' + (error.stack || error)); } }
  console.log(`${passed}/${tests.length} shared game tests passed`); if (passed === tests.length) process.exitCode = 0;
})();
