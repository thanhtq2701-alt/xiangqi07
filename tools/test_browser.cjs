/* Whole journeys in a real browser, against the real server on this computer: what a person sees, clicks and types.
 * The other tests check rules and data in detail; these check that the pieces work together, on a phone-sized screen.
 * Also a page that stays open for long, that is put in the background, and that loses its connection.
 * Needs Chrome, Chromium or Edge (or CO_CHILL_BROWSER=path). Nothing leaves this computer; the database is a temporary file.
 * Run: node tools/test_browser.cjs [--python PATH] [part of a test's name] */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const { Browser, findBrowser, sleep } = require('./browser.cjs');

const ROOT = path.resolve(__dirname, '..'), PASSWORD = 'browser-test-password', TEST_TOTP = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';   // test-only, as in tests/test_cloud.py
const PYTHON = process.argv.includes('--python') ? process.argv[process.argv.indexOf('--python') + 1] : process.env.PYTHON || 'python';
const ONLY = process.argv.slice(2).find((word, i, all) => word !== '--python' && all[i - 1] !== '--python');
const tests = [], test = (name, fn) => tests.push({name, fn});
let base = '', database = '', browser = null, names = 0;

/** One journey: the pages it opened, each on a phone or computer of its own. */
class Journey {
  constructor() { this.pages = []; }
  async open(options) { const page = await browser.page(base, {person:await browser.person(), ...options}); this.pages.push(page); return page; }
  /** A new visitor who has said that they want to go straight to the home page. */
  async visitor(options) { const page = await this.open(options); await skipQuestion(page, '.v6-entry [data-v6-action="guest"]'); return page; }
}
async function skipQuestion(page, first) {
  if (first) await page.click(first);
  await page.click('text=Bỏ qua, xem trang chủ'); await page.until("document.querySelector('.v7-home') && !document.querySelector('.welcome')", 'the home page');
}
const go = (page, hash) => page.run(`location.hash = ${JSON.stringify(hash)}`);
async function move(page, text, count) {
  await page.click(`[data-square="${text.slice(0, 2)}"]`); await page.click(`[data-square="${text.slice(2)}"]`);
  if (count) await page.until(`state.games[0].moves.length === ${count}`, `the computer's answer to ${text}`);
}
/** Creates an account by filling in the form, and notes the recovery code (page.code). */
async function register(page) {
  const username = 'browser_' + ++names, form = 'form[data-cloud-form="register"]';
  await go(page, '#account'); await page.type(`${form} [name="username"]`, username); await page.type(`${form} [name="password"]`, PASSWORD); await page.type(`${form} [name="displayName"]`, 'Lan ' + names);
  await page.click(`${form} input[type="checkbox"]`); await page.click(`${form} button[type="submit"],${form} button:not([type])`);
  await page.until("document.querySelector('#code-dialog[open]')", 'the recovery code'); page.code = await page.text('#code-dialog .recovery-code'); assert.match(page.code, /^\w{4}(-\w{4}){3}$/); await page.click('text=Tôi đã lưu mã');
  // The account starts with a page of its own, which asks the first question again.
  await page.until("CCCloudUI.sessionUser() && location.hash !== '#account'", 'the new account'); await skipQuestion(page); return username;
}
/** Makes the operator's account in the test database and signs in with the one-time code of this moment. */
async function operator(page) {
  const username = 'browser_operator_' + ++names;   // the journeys share one database
  const script = 'import sys, time\nfrom app.cloud_store import CloudStore, totp\nstore = CloudStore(sys.argv[1], sys.argv[2])\nwith store.connect(True) as db:\n    store.create_user(db, {"username": sys.argv[4], "password": sys.argv[3]}, "admin")\nprint(totp(sys.argv[2], int(time.time() / 30)))';
  const code = execFileSync(PYTHON, ['-c', script, database, TEST_TOTP, PASSWORD, username], {cwd:ROOT, encoding:'utf8', env:{...process.env, PYTHONDONTWRITEBYTECODE:'1'}}).trim(), form = 'form[data-cloud-form="login"]';
  await go(page, '#account'); await page.type(`${form} [name="username"]`, username); await page.type(`${form} [name="password"]`, PASSWORD); await page.click('text=Tôi là quản trị viên'); await page.type(`${form} [name="totpCode"]`, code);
  await page.click(`${form} button.primary`); await page.until("CCCloudUI.sessionUser()?.role === 'admin' && location.hash !== '#account'", 'the operator');
}
// Vietnamese that an English reader would see: every text on the page except names and other words of people.
const VIETNAMESE = `(() => { const left = [], walk = document.createTreeWalker(document.body, 4); while (walk.nextNode()) { const node = walk.currentNode, box = node.parentElement;
  if (/[ăâđêôơưàáạảãằắặẳẵầấậẩẫèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i.test(node.nodeValue.replace(/Cờ Chill/gi, '')) && !box.closest('[data-no-translate],script,noscript') && box.getClientRects().length) left.push(node.nodeValue.trim().slice(0, 80)); } return left; })()`;
const saved = (page, seconds) => page.until("(c => !c.pending && !c.sending && !c.conflict)(CCCloudUI.snapshot().client)", 'everything to be saved in the account', seconds);

test('a guest plays, finds the move most worth learning, thinks first, and only then sees the explanation', async journey => {
  const page = await journey.visitor(); await page.click('text=Chơi ngay');
  // The Chariot takes an Advisor and is lost.
  await move(page, 'i0i1', 2); await move(page, 'i1d1', 4); await move(page, 'd1d9', 6);
  assert.doesNotMatch(await page.text(), /nước tốt hơn|lời giải|phương án/i, 'no coaching while the game is going on');
  await page.click('text=Đầu hàng'); assert.equal(page.dialogs.length, 1); await page.click('text=Tìm nước đáng học nhất'); await page.click('text=Tự tìm nước tốt hơn');
  await page.until("state.session?.stage === 'reflect' && document.querySelector('[data-action=\"unknown\"]')", 'the questions');
  const answer = await page.run('CC.notateMove(XQ.Position.fromFen(currentPuzzle().fen), currentPuzzle().solution)'), hidden = () => page.run(`!document.querySelector('main').innerHTML.includes(${JSON.stringify(answer)})`);
  assert.equal(await hidden(), true, 'the better move is not in the page before the learner has thought');
  for (let question = 0; question < 3; question++) { await page.click(`[data-action="choose"][data-value^="${question}"]`); assert.equal(await hidden(), true); await page.click('[data-action="ask"].primary'); }
  await move(page, await page.run('currentPuzzle().solution')); await page.click('text=Gửi suy nghĩ');
  await page.until("['explain','complete'].includes(state.session.stage)", 'the explanation'); assert.match(await page.text(), /ĐỐI CHIẾU SUY NGHĨ/); assert.equal(await hidden(), false);
  const kept = await page.run('JSON.stringify([state.games.length, Object.keys(state.records)])'); await page.reload(); assert.equal(await page.run('JSON.stringify([state.games.length, Object.keys(state.records)])'), kept, 'all of it is still there after a reload');
});
test('progress follows the account from a phone to a computer, and signing out leaves nothing behind there', async journey => {
  const phone = await journey.visitor(), username = await register(phone);
  await go(phone, '#lessons'); await phone.click('main [data-action="start"]'); await phone.until("state.session?.stage === 'reflect'", 'an exercise');
  await phone.click('[data-action="star"]'); const starred = await phone.run('JSON.stringify(state.starred)'); assert.notEqual(starred, '[]'); await saved(phone);
  const computer = await journey.open({width:1280, height:800}), form = 'form[data-cloud-form="login"]';
  await computer.click('text=Đăng nhập hoặc tạo tài khoản'); await computer.type(`${form} [name="username"]`, username); await computer.type(`${form} [name="password"]`, PASSWORD); await computer.click(`${form} button.primary`);
  await computer.until(`CCCloudUI.sessionUser() && JSON.stringify(state.starred) === ${JSON.stringify(starred)}`, 'the progress of the phone');
  await go(computer, '#account'); computer.expected = / 401 .*\/api\/rooms/;   // the regular look for open rooms may be under way just as the session ends
  await computer.click('text=Đăng xuất'); await computer.until("!CCCloudUI.sessionUser() && !state.starred.length", 'the guest state again');
});
test('a learner forgets the password and comes back with the code that was shown at the sign-up', async journey => {
  const page = await journey.visitor(), username = await register(page), form = 'form[data-cloud-form="recover"]', next = 'another-long-password', dialog = '#code-dialog';
  await go(page, '#lessons'); await page.click('main [data-action="start"]'); await page.until("state.session?.stage === 'reflect'", 'an exercise'); await page.click('[data-action="star"]'); const starred = await page.run('JSON.stringify(state.starred)'); await saved(page);
  await go(page, '#account'); await page.until("/Bạn đã lưu mã khôi phục ngày \\d\\d\\/\\d\\d\\/\\d{4}\\./.test(document.querySelector('main').textContent)", 'the day of the code'); page.expected = / 401 .*\/api\/(rooms|auth\/recover)/; await page.click('text=Đăng xuất'); await page.until("!CCCloudUI.sessionUser() && !state.starred.length", 'the guest state');
  // One wrong letter first. Then as somebody types it from paper: small letters, no dashes.
  await page.click('text=Quên mật khẩu?'); await page.type(`${form} [name="username"]`, username); await page.type(`${form} [name="code"]`, page.code.slice(0, -1) + (page.code.endsWith('2') ? '3' : '2')); await page.type(`${form} [name="password"]`, next);
  await page.click(`${form} button`); await page.until(`/Tên đăng nhập hoặc mã khôi phục chưa đúng/.test(document.querySelector('${form} .form-error').textContent)`, 'the refusal'); await page.run(`document.querySelector('${form} [name="code"]').value = ''`);
  await page.type(`${form} [name="code"]`, page.code.toLowerCase().replaceAll('-', '')); await page.click(`${form} button`); await page.until(`document.querySelector('${dialog}[open]')`, 'the next code'); const second = await page.text(`${dialog} .recovery-code`); assert.notEqual(second, page.code);
  // Closed with the keyboard, without saying that it is saved: signed in with everything, and the account page still asks for it.
  for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', {type, key:'Escape', code:'Escape', windowsVirtualKeyCode:27}); await page.until(`CCCloudUI.sessionUser() && JSON.stringify(state.starred) === ${JSON.stringify(starred)}`, 'the account with its progress');
  assert.equal(await page.run(`document.querySelector('${dialog}').innerHTML`), '', 'the code is not left in the page'); await go(page, '#account'); await page.until("/Bạn chưa lưu mã khôi phục nào/.test(document.querySelector('main').innerText)", 'the reminder');
  await page.click('#v6-header-language [data-value="en"]'); await page.until("document.documentElement.lang === 'en'", 'English'); await page.type('form[data-cloud-form="recovery-code"] [name="currentPassword"]', next); await page.click('form[data-cloud-form="recovery-code"] button'); await page.until(`document.querySelector('${dialog}[open]')`, 'a new code');
  await page.until(`/Your recovery code/.test(document.querySelector('${dialog}').innerText)`, 'the dialog in English'); assert.deepEqual(await page.run(VIETNAMESE), []); assert.notEqual(await page.text(`${dialog} .recovery-code`), second); await page.click('text=I saved the code');
  await page.until("/You saved a recovery code on/.test(document.querySelector('main').textContent)", 'the day of the new code'); assert.deepEqual(await page.run(VIETNAMESE), []);
});
test('two friends meet in a private room, see each other\'s names, play and finish', async journey => {
  const host = await journey.visitor(), guest = await journey.visitor({width:844, height:390});
  // A very slow connection: whatever the page asks from now on is answered when the test says so. The page has been drawn again by then.
  const hold = page => page.run("(() => { const ask = fetch, held = []; window.fetch = (...asked) => new Promise(done => held.push(done)).then(() => ask(...asked)); window.asked = () => held.length; window.answer = () => { window.fetch = ask; held.forEach(done => done()); }; })()");
  const answer = async page => { await page.until('asked()', 'the page to ask'); await page.run("document.querySelector('main').firstElementChild.old = true; answer()"); await page.until("!document.querySelector('main').firstElementChild.old", 'the page to be drawn again'); };
  const top = (page, what) => page.run(`document.querySelector(${JSON.stringify(what)}).getBoundingClientRect().top + scrollY`);
  const boardTop = async page => await top(page, '.learn-grid') + await top(page, '[data-square="a9"]') - await top(page, '.board-panel');   // the panel itself follows the screen where it stands beside the record
  // The page has been open for a while, so it asks again who is there, and the answer comes while a name is being typed. The name stays.
  await host.until('CCOnline.snapshot().session', 'the first answer'); await host.run("(() => { const now = Date.now; Date.now = () => now() + 11000; window.today = () => { Date.now = now; }; })()"); await hold(host);
  await go(host, '#online'); await host.type('main input[name="displayName"]', 'Bạn '); await answer(host); await host.run('today()'); await host.send('Input.insertText', {text:'Lan'});
  assert.equal(await host.run("document.activeElement.name + ' ' + document.activeElement.value"), 'displayName Bạn Lan'); await host.click('text=Vào bằng tên khách');
  host.expected = / 404 .*\/api\/rooms\//; await host.type('main input[name="code"]', '0123456789'); await host.click('text=Tự chọn đồng hồ'); await host.type('main input[name="minutes"]', '7'); await host.click('text=Vào chơi'); await host.until("document.querySelector('main [role=\"alert\"]') && !document.getElementById('toast').hidden", 'the refusal');
  assert.deepEqual(await host.run("[document.querySelector('main input[name=\"code\"]').value, document.querySelector('main input[name=\"minutes\"]').value, document.querySelector('main form details').open]"), ['0123456789', '7', true], 'a wrong code is there to be corrected');
  await host.click('text=Tạo phòng');
  const link = await host.until("location.hash.match(/^#online\\/[0-9A-F]{10}$/)?.[0]", 'a room'); guest.expected = / 403 .*\/api\/rooms\//; await go(guest, link);   // a private room is closed to those who have not joined
  await guest.type('main input[name="displayName"]', 'Bạn Minh'); await guest.click('text=Vào bằng tên khách');
  // Somebody who opens a link presses at once: the answer that comes then leaves the button under the finger.
  const button = 'main [data-online-form="join"] .primary'; await guest.until(`document.querySelector('${button}')`, 'the invitation'); await go(guest, '#online'); await guest.until("document.querySelector('[data-online-form=\"create\"]')", 'the lobby');
  await hold(guest); await go(guest, link); const place = await top(guest, button); await answer(guest); assert.equal(await top(guest, button), place); await guest.click('text=Vào chơi');
  await host.until("document.querySelector('main').innerText.includes('Bạn Minh')", 'the name of the friend'); await guest.until("document.querySelector('main').innerText.includes('Bạn Lan')", 'the name of the host');
  // The room is drawn again every few seconds. A click under way at that moment must still count.
  const upper = () => host.run("document.querySelector('main .board-meta').innerText"), before = await upper();
  await host.click('main [data-online-action="flip"]', () => host.run('CCOnline.refresh({quiet:true})')); await host.until(`document.querySelector('main .board-meta').innerText !== ${JSON.stringify(before)}`, 'the board to turn');
  for (const page of [host, guest]) await page.click('main [data-online-action="ready"]');
  // Whoever holds Red moves first. The other one sees it without doing anything.
  const red = await host.run("document.querySelector('main').innerText.includes('Bạn cầm Đỏ')") ? host : guest, black = red === host ? guest : host;
  await red.until("CCOnline.snapshot().room.status === 'playing'", 'the game'); const board = await boardTop(red); await hold(red);
  await move(red, 'h2e2'); await red.until("document.querySelector('.sending')", 'the move to be on its way'); assert.ok(Math.abs(await boardTop(red) - board) < 1, 'the board stays where it is'); await answer(red);
  await black.until("/P2-5/.test(document.querySelector('main').innerText)", 'the move of the other one'); await move(black, 'h9g7'); await red.until("/M8\\.7/.test(document.querySelector('main').innerText)", 'the answer');
  // One of them loses the connection for a moment: the move made meanwhile is there when it comes back.
  black.expected = new RegExp(black.expected ? `${black.expected.source}|ERR_INTERNET_DISCONNECTED` : 'ERR_INTERNET_DISCONNECTED'); await black.offline(true); await move(red, 'h0g2'); await red.until("/M2\\.3/.test(document.querySelector('main').innerText)", 'the move'); await sleep(2500);
  assert.doesNotMatch(await black.text(), /M2\.3/); await black.offline(false); await black.until("/M2\\.3/.test(document.querySelector('main').innerText)", 'the move that was missed');
  await black.click('text=Đầu hàng');
  await red.until("/Bạn thắng ván này/.test(document.querySelector('main').innerText)", 'the result'); await black.until("/Bạn thua ván này/.test(document.querySelector('main').innerText)", 'the result');
});
test('a position that keeps coming back in a room: a warning first, then a draw, or a loss for the side that only gives check', async journey => {
  const lan = await journey.visitor({width:360, height:560}), minh = await journey.visitor({width:1280, height:800}), both = [lan, minh], says = (page, words) => page.until(`document.querySelector('main').innerText.includes(${JSON.stringify(words)})`, words);
  await minh.click('#v6-header-language [data-value="en"]'); await minh.until("document.documentElement.lang === 'en'", 'English');
  for (const page of both) { await go(page, '#online'); await page.type('main input[name="displayName"]', page === lan ? 'Lan' : 'Minh'); await page.click('[data-online-form="guest"] button.primary'); await page.until("document.querySelector('[data-online-form=\"create\"]')", 'the lobby'); }
  await lan.click('text=Tạo phòng'); const link = await lan.until("location.hash.match(/^#online\\/[0-9A-F]{10}$/)?.[0]", 'a room'); minh.expected = / 403 .*\/api\/rooms\//; await go(minh, link); await minh.click('text=Join game'); await says(lan, 'Minh');
  // The usual moves go straight to the server, each from the player whose turn it is. The last ones are made on the board.
  const sides = {}, start = async () => {
    for (const page of both) await page.click('main [data-online-action="ready"]');
    for (const page of both) sides[await page.until("(room => room.status === 'playing' && room.side)(CCOnline.snapshot().room)", 'the game')] = page;
    // The button was below the board. Now all of the board is there.
    assert.equal(await lan.until("['a9', 'i0'].every(name => { const {top, bottom} = document.querySelector(`[data-square=\"${name}\"]`).getBoundingClientRect(); return top >= document.querySelector('.site-header').getBoundingClientRect().bottom && bottom <= innerHeight - document.querySelector('.mobile-nav').offsetHeight; })", 'the board', 3), true);
  };
  let count = 0; const play = async (moves, last) => {
    for (const text of moves.split(' ')) {
      const page = sides[count++ % 2 ? 'b' : 'w'];
      if (last) { await page.until(`CCOnline.refresh({quiet:true}).then(() => CCOnline.snapshot().room.moves.length === ${count - 1} && !CCOnline.snapshot().working)`, 'the move before'); await move(page, text); await page.until(`CCOnline.snapshot().room.moves.length === ${count}`, text); }
      else assert.equal(await page.run(`(async () => { const {session, room} = CCOnline.snapshot(), url = '/api/rooms/' + room.code, {revision} = await (await fetch(url)).json(); return (await fetch(url + '/move', {method:'POST', headers:{'Content-Type':'application/json', 'X-CSRF-Token':session.csrf}, body:JSON.stringify({move:'${text}', expectedRevision:revision, nonce:'journey_${text}_${count}'})})).status; })()`), 200, text);
    }
  };
  const told = (page, words) => page.until(`document.querySelector('.game-panel .notice')?.innerText === ${JSON.stringify(words)} && !document.getElementById('toast').hidden && document.getElementById('toast').innerText === ${JSON.stringify(words)}`, words);
  await start(); await play('b0a2 b9a7 a2b0 a7b9 b0a2 b9a7'); await play('a2b0 a7b9', true);
  await told(lan, 'Thế cờ này đã xuất hiện 3 lần. Thêm một lần như vậy nữa là hòa.'); await told(minh, 'This position has occurred 3 times. Once more like this and the game is a draw.'); assert.deepEqual(await minh.run(VIETNAMESE), []);
  await play('b0a2 b9a7'); await play('a2b0 a7b9', true); await says(lan, 'Hòa: thế cờ xuất hiện 4 lần'); await says(minh, 'Draw: the position occurred 4 times'); assert.deepEqual(await minh.run(VIETNAMESE), []);
  for (const page of both) await page.click('main [data-online-action="rematch"]'); await lan.until("CCOnline.refresh({quiet:true}).then(() => CCOnline.snapshot().room.status === 'waiting')", 'the next game'); count = 0;
  await start(); const check = 'f5e5 e1f1 e5f5 f1e1'; await play(`h2f2 b7b5 e0e1 b5f5 a0a1 ${check} f5e5 e1f1`); await play('e5f5 f1e1', true);
  await told(lan, 'Đen đang chiếu ở mọi nước và thế cờ này đã xuất hiện 3 lần. Thêm một lần như vậy nữa là thua.'); await told(minh, 'Black is giving check with every move, and this position has occurred 3 times. Once more like this and Black loses.');
  assert.equal(await lan.run("(() => { const last = [...document.querySelectorAll('.notation-table tr')].at(-1).getBoundingClientRect(), box = document.querySelector('.notation-scroll').getBoundingClientRect(); return last.top >= box.top && last.bottom <= box.bottom + 1; })()"), true, 'the newest move is in view in the record');
  await play('f5e5 e1f1'); await play('e5f5 f1e1', true); await says(lan, 'Bên thua chiếu liên tục, thế cờ xuất hiện 4 lần'); await says(minh, 'The losing side kept giving check, and the position occurred 4 times');
  for (const page of both) assert.match(await page.text(), (page === sides.w) === (page === lan) ? page === lan ? /Bạn thắng ván này/ : /You lost this game/ : page === lan ? /Bạn thua ván này/ : /You won this game/); assert.deepEqual(await minh.run(VIETNAMESE), []);
});
test('a player reports and blocks another one, the two no longer meet, and the operator hides the name', async journey => {
  const lan = await journey.visitor(), minh = await journey.visitor({width:1280, height:800}); await register(lan); const name = (await register(minh)).replace('browser_', 'Lan ');
  const open = async page => { await go(page, '#online'); await page.until("document.querySelector('[data-online-form=\"create\"]')", 'the lobby'); await page.click('text=Tạo phòng', () => page.run("document.querySelector('[data-online-form=\"create\"] [name=\"visibility\"]').value = 'public'")); return page.until("location.hash.match(/^#online\\/([0-9A-F]{10})$/)?.[1]", 'a room'); };
  const first = await open(lan), seat = code => `main [data-online-action="join"][data-value="${code}"]`; await go(minh, '#online'); await minh.click(seat(first)); await lan.until(`document.querySelector('main').innerText.includes(${JSON.stringify(name)})`, 'the other player');
  for (const page of [lan, minh]) await page.click('main [data-online-action="ready"]'); await lan.click('text=Đầu hàng'); for (const page of [lan, minh]) await page.until("document.querySelector('[data-online-action=\"rematch\"]')", 'the end of the game');
  // The room is drawn again every few seconds: what has been chosen in the dialog stays.
  const button = '.person-line [data-safety="open"]', dialog = '.safety-dialog'; await lan.click(button); await lan.click(`${dialog} .primary`); assert.match(await lan.text(dialog), /Chọn một lý do trước khi gửi/);
  await lan.click(`${dialog} [value="name"]`); await lan.click(`${dialog} [name="block"]`); await lan.run("document.querySelector('main').firstElementChild.old = true"); await lan.until("!document.querySelector('main').firstElementChild.old", 'the room to be drawn again');
  assert.deepEqual(await lan.run(`[...document.querySelectorAll('${dialog} input:checked')].map(item => item.value)`), ['name', 'on']); await lan.click(`${dialog} .primary`);
  await lan.until("!document.querySelector('dialog[open]') && document.querySelector('.person-line .pill')", 'the block'); assert.equal(await lan.run(`document.activeElement === document.querySelector('${button}')`), true, 'the keyboard is back where it was');
  await minh.click('main [data-online-action="rematch"]'); await minh.until("/Đã mời tái đấu; chờ đối thủ/.test(document.querySelector('main').innerText)", 'the invitation'); assert.match(await lan.text(), /Bạn đã chặn người này/); assert.equal(await lan.run("!!document.querySelector('[data-online-action=\"rematch\"]')"), false);
  // The next room of the one is not there for the other, and closed to them, until the block is taken back.
  await lan.click('text=Rời phòng'); await lan.until("document.getElementById('blocked-people')", 'the list of blocked people'); const second = await open(lan); await minh.click('text=Rời phòng'); await minh.click('text=Làm mới'); await sleep(300); assert.equal(await minh.run(`!!document.querySelector('${seat(second)}')`), false);
  minh.expected = / 403 .*\/api\/rooms\//; await go(minh, '#online/' + second); await minh.click('text=Vào chơi'); await minh.until("/Không vào được phòng này\\. Hãy chọn phòng khác\\./.test(document.querySelector('main').innerText)", 'the refusal');
  await go(lan, '#online'); await lan.click('#blocked-people button'); await lan.until("!document.getElementById('blocked-people')", 'the empty list'); await minh.click('text=Vào chơi'); await minh.until("/Bạn cầm (Đỏ|Đen)/.test(document.querySelector('main').innerText)", 'the seat');
  // The operator reads the report and hides the name. Its owner reads why.
  const boss = await journey.visitor({width:1280, height:800}); await operator(boss); await go(boss, '#admin'); await boss.until("document.querySelector('#player-reports article')", 'the report'); assert.ok((await boss.text('#player-reports')).includes(name)); await boss.click('#player-reports [data-action="admin-profile"]');
  await boss.until("/Hồ sơ đang ẩn/.test(document.querySelector('#player-reports').innerText)", 'the hidden profile'); assert.deepEqual(boss.dialogs, ['Lý do ẩn hồ sơ (người chơi đọc được trong Tài khoản):']); await boss.click('#player-reports [data-action="admin-reports-resolved"]'); await boss.until("/Không có báo cáo mới/.test(document.querySelector('#player-reports').innerText)", 'no new report');
  await minh.reload(); await go(minh, '#account'); await minh.until("/Người vận hành đang ẩn hồ sơ của bạn\\. Lý do: Tên không phù hợp hoặc xúc phạm/.test(document.querySelector('#public-profile-settings')?.innerText)", 'the reason');
  // All of it in English.
  for (const page of [boss, minh, lan]) { await page.click('#v6-header-language [data-value="en"]'); await page.until("document.documentElement.lang === 'en'", 'English'); }
  await boss.run("for (const item of document.querySelectorAll('#player-reports details')) item.open = true"); await go(lan, '#online/' + second); await lan.click(button); await sleep(150); for (const page of [boss, minh, lan]) assert.deepEqual(await page.run(VIETNAMESE), []);
});
test('a finished game goes to a friend by link, who replays it without an account until the link is turned off', async journey => {
  const owner = await journey.visitor(), name = (await register(owner)).replace('browser_', 'Lan '); await owner.click('text=Chơi ngay'); await move(owner, 'h2e2', 2); await move(owner, 'h0g2', 4); await owner.click('text=Đầu hàng'); await owner.click('text=Tìm nước đáng học nhất'); await owner.until("document.querySelector('main a[href^=\"#share/\"]')", 'the link to the page');
  // The review may end, and the page be drawn again, just while the link is pressed. The press still counts.
  await owner.click('text=Chia sẻ ván này', () => owner.run('render()')); await owner.until("/Không thấy tên bạn, chỉ thấy “Người chia sẻ”/.test(document.querySelector('main').innerText)", 'what people will see'); await owner.click('text=Tạo link'); const link = await owner.until("document.querySelector('.public-link code')?.innerText", 'the link'); assert.match(link, /\/\?van=[0-9a-f]{16}$/);
  // The first page that the friend ever sees here. No question comes before the game, and nothing of it has to be looked for.
  const friend = await browser.page(link, {person:await browser.person(), width:390, height:844}); journey.pages.push(friend); await friend.until("document.querySelector('.share-steps')", 'the game'); const text = await friend.text(); assert.match(text, /Đỏ\s*Người chia sẻ/); assert.match(text, /Đen thắng/); assert.ok(!text.includes(name), 'the profile is private'); assert.equal(await friend.run("location.search + ' ' + !!document.querySelector('.v6-entry')"), ' false');
  const inView = "(() => { const box = selector => document.querySelector(selector).getBoundingClientRect(), steps = box('.share-steps'); return box('.share-view .board-meta').top >= Math.max(0, box('.site-header').bottom) - 1 && steps.height < 60 && [...document.querySelectorAll('.share-steps button')].every(button => button.scrollWidth <= button.clientWidth) && steps.bottom <= innerHeight - document.querySelector('.mobile-nav').offsetHeight; })()";
  assert.equal(await friend.run(inView), true); const size = (width, height) => friend.send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor:1, mobile:false});
  for (const [width, height] of [[390, 664], [360, 560], [834, 1112], [900, 700], [1280, 720]]) {
    await size(width, height); await friend.run('scrollTo(0, 0);showBoard()'); assert.equal(await friend.run(inView), true, `both names, the board and one row of steps at ${width} × ${height}`);
    if (width === 834) { await friend.run('scrollTo(0, 500)'); assert.equal(await friend.run("document.querySelector('.share-steps').getBoundingClientRect().bottom <= document.querySelector('.share-view > .panel').getBoundingClientRect().top"), true, 'the board scrolls away, or it would cover the text below it'); }
  }
  await size(390, 844);
  await friend.click('.share-steps [data-action="replay-next"]'); await friend.until("/P2-5/.test(document.querySelector('.tiny-badge')?.innerText)", 'the first move'); await friend.click('text=Tự chạy'); await friend.until("replayIndex === 4 && /Tự chạy/.test(document.querySelector('main').innerText)", 'the end of the game');
  assert.equal(await friend.run("(() => { const now = document.querySelector('.notation-table [aria-current]').getBoundingClientRect(), box = document.querySelector('.notation-scroll').getBoundingClientRect(); return now.top >= box.top && now.bottom <= box.bottom + 1; })()"), true, 'the move on the board is in view in the record');
  await friend.click('#v6-header-language [data-value="en"]'); await friend.until("document.documentElement.lang === 'en' && /Shared this game/.test(document.querySelector('main').innerText)", 'English'); assert.deepEqual(await friend.run(VIETNAMESE), []);
  await owner.click('text=Tắt link'); await owner.until("[...document.querySelectorAll('main button')].some(button => button.innerText === 'Tạo link')", 'the page without a link'); assert.match(owner.dialogs.at(-1), /Người có link sẽ không mở được ván nữa/);
  friend.expected = / 404 .*\/api\/public\/games\//; await friend.reload(); await friend.until("/This game could not be opened/.test(document.querySelector('main').innerText)", 'the refusal');
});
test('an exercise of several moves works without a connection, and its explanation comes when the connection is back', async journey => {
  const page = await journey.visitor(); page.expected = /ERR_INTERNET_DISCONNECTED/; await page.offline(true); await go(page, '#line/mid-rook-01'); await page.click('text=Bắt đầu hình này');
  const {line, first} = await page.run("(e => ({line:e.exampleLine, first:CC.notateMove(XQ.Position.fromFen(e.fen), e.exampleLine[0])}))(CCCurriculum.findExercise('mid-rook-01'))");
  // The questions come once, before the first move. Later decisions ask for the move alone.
  for (let question = 0; question < 3; question++) {
    await page.click(`[data-line-action="choose"][data-value^="${question}"]`); assert.ok(!(await page.run("document.querySelector('main').innerHTML")).includes(first), 'the first move is not shown before the learner has thought');
    await page.click(`[data-line-action="question"][data-value="${question + 1}"]`);
  }
  for (let ply = 0; ply < line.length; ply += 2) {
    await page.until(`state.lineSession.history.length === ${ply / 2}`, `decision ${ply / 2 + 1}`); await move(page, line[ply]); await page.click(ply ? 'text=Thử nước đã chọn' : 'text=Gửi suy nghĩ');
  }
  await page.click('[data-line-action="load-texts"]');   // the explanation is a file of its own: asked for without a connection, and again with one
  await page.until("document.querySelector('[data-line-action=\"load-texts\"]')", 'the page to say that the explanation is missing'); await page.offline(false); await page.click('[data-line-action="load-texts"]');
  await page.until("CCCurriculum.textsReady(CCCurriculum.findExercise('mid-rook-01')) && document.querySelector('.learning-panel .step-card')", 'the explanation');
  assert.equal(await page.run("!!state.lineSession.solved"), true);
});
test('hints open one step at a time beside the board, with the keyboard too, and the finished exercise says how many', async journey => {
  const page = await journey.visitor(), size = (width, height) => page.send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor:1, mobile:width < 1000});
  const circled = () => page.run("[...document.querySelectorAll('.board-square.focus')].map(item => item.dataset.square).sort().join()"), same = step => [...step.focus].sort().join();
  // Nothing lies over the title and the first line of the box: neither the board that stays in view nor the bar at the lower edge.
  const readable = () => page.run(`['.hint-title', '.hint-box > p'].filter(what => { const box = document.querySelector(what).getBoundingClientRect(); return !document.elementFromPoint(box.left + 12, box.top + 11)?.closest('.hint-box'); }).join()`);
  const enter = async what => { await page.run(`document.querySelector(${JSON.stringify(what)}).focus()`); for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', {type, key:'Enter', code:'Enter', windowsVirtualKeyCode:13, ...(type === 'keyDown' ? {text:'\r'} : {})}); };
  await page.until('window.CCHints', 'the hints, which come after the page'); await go(page, '#line/mid-rook-01'); await page.click('text=Bắt đầu hình này');
  const {line, steps} = await page.run("(e => ({line:e.exampleLine, steps:Object.keys(e.nodes).map(id => CCHints.ofLine(e, id))}))(CCCurriculum.findExercise('mid-rook-01'))"), [where, which] = steps[0];
  await enter('[data-line-action="hint"]'); await page.until("document.querySelector('.hint-box')", 'the first hint'); assert.equal(await circled(), same(where)); assert.equal(await readable(), '');
  assert.ok((await page.run("document.getElementById('said').textContent")).includes(where.text[0]), 'a screen reader hears it'); assert.equal(await page.run("document.activeElement.className.split(' ')[0]"), 'step-card', 'the keyboard stays at the question');
  assert.ok(!(await page.run("document.querySelector('main').innerHTML")).includes(which.text[0]), 'the piece waits for the answers');
  await page.reload(); await page.until('window.CCHints && document.querySelector(".hint-box > p")', 'the hint after a reload'); assert.equal(await circled(), same(where));
  for (let question = 0; question < 3; question++) { await page.click(`[data-line-action="choose"][data-value^="${question}"]`); await page.click(`[data-line-action="question"][data-value="${question + 1}"]`); assert.equal(await page.run("!!document.querySelector('.hint-box')"), false, 'the next question has the card for itself'); assert.equal(await circled(), same(where)); }
  await page.click('text=Xem lại gợi ý'); await enter('.hint-box [data-line-action="hint"]'); await page.until("/Gợi ý 2/.test(document.querySelector('.hint-title').innerText)", 'the second hint'); assert.equal(await circled(), same(which)); assert.equal(await readable(), '');
  await page.click('#v6-header-language [data-value="en"]'); await page.until("document.documentElement.lang === 'en' && /Hint 2/.test(document.querySelector('.hint-title').innerText)", 'English'); assert.deepEqual(await page.run(VIETNAMESE), []); await page.click('#v6-header-language [data-value="vi"]');
  await move(page, line[0]); await page.click('text=Gửi suy nghĩ'); await page.until('state.lineSession.history.length === 1', 'the next decision'); assert.equal(await circled(), '', 'which has hints of its own');
  for (const [width, height] of [[320, 640], [844, 390], [768, 1024], [1280, 800], [390, 844]]) {
    await size(width, height); await page.run("state.lineSession = {...state.lineSession, hints:{n0:2}}; render(); scrollTo(0, 0)"); await page.click('.hint-ask'); await page.until("document.querySelector('.hint-box')", 'the hint'); assert.equal(await readable(), '', `${width} x ${height}`); assert.equal(await circled(), same(steps[1][0]));
  }
  for (let ply = 2; ply < line.length; ply += 2) { await page.until(`state.lineSession.history.length === ${ply / 2}`, `decision ${ply / 2 + 1}`); await move(page, line[ply]); await page.click('text=Thử nước đã chọn'); }
  await page.click('[data-line-action="finish"]'); await page.until("/Bạn đã mở 3 gợi ý\\./.test(document.querySelector('main').innerText)", 'the number of hints'); await go(page, '#find'); await page.until("/Lần gần nhất mở 3 gợi ý\\./.test(document.querySelector('main').textContent)", 'the number in the list');
  // A basic exercise: both hints without an answer, then the explanation.
  await page.run("beginPuzzle(FIXTURES[0], {force:true})"); await page.click('.hint-ask'); await page.click('text=Xem quân cần đi'); assert.equal(await readable(), ''); assert.equal(await circled(), await page.run('FIXTURES[0].solution.slice(0, 2)')); await page.click('text=Xem lời giải'); await page.until("state.session.stage === 'explain'", 'the explanation');
});
test('the operator reads how many browsers did what on a day, and a browser with the switch off is left out', async journey => {
  const page = await journey.visitor(), memory = who => who.run("JSON.parse(localStorage.getItem('co-chill-usage'))");
  await page.click('text=Chơi ngay'); await move(page, 'h2e2', 2); await page.click('text=Đầu hàng'); await page.click('text=Tìm nước đáng học nhất');
  await go(page, '#line/mid-rook-01'); await page.click('text=Bắt đầu hình này'); const line = await page.run("CCCurriculum.findExercise('mid-rook-01').exampleLine");
  for (let question = 0; question < 3; question++) { await page.click(`[data-line-action="choose"][data-value^="${question}"]`); await page.click(`[data-line-action="question"][data-value="${question + 1}"]`); }
  for (let ply = 0; ply < line.length; ply += 2) { await page.until(`state.lineSession.history.length === ${ply / 2}`, `decision ${ply / 2 + 1}`); await move(page, line[ply]); await page.click(ply ? 'text=Thử nước đã chọn' : 'text=Gửi suy nghĩ'); }
  await page.click('[data-line-action="finish"]'); assert.deepEqual((await memory(page)).sent.sort(), ['finish', 'open', 'practice', 'review', 'start', 'think']);
  // The next day, by the memory of this browser.
  await page.run("(kept => { const day = new Date(Date.now() + 7 * 3600000 - 86400000).toISOString().slice(0, 10); localStorage.setItem('co-chill-usage', JSON.stringify({first:day, day, sent:kept.sent})); })(JSON.parse(localStorage.getItem('co-chill-usage')))");
  await page.reload(); await page.until("JSON.parse(localStorage.getItem('co-chill-usage')).sent.includes('next-day')", 'the visit of the next day'); await sleep(1700);
  const other = await journey.visitor(); await go(other, '#settings'); await other.click('text=Đếm lượt dùng trên trình duyệt này'); assert.equal((await memory(other)).off, true); await other.reload(); await other.until("document.querySelector('[data-count-use]')?.checked === false", 'the switch to stay off');
  await other.run("(ask => { window.counts = 0; window.fetch = (url, ...more) => { if (url === '/api/usage') window.counts++; return ask(url, ...more); }; })(window.fetch)");
  await go(other, '#home'); await other.click('text=Chơi ngay'); await move(other, 'h2e2', 2); await other.click('text=Đầu hàng'); await sleep(1700); assert.equal(await other.run('window.counts'), 0); assert.ok(!(await memory(other)).sent?.includes('start'));
  await go(other, '#privacy'); assert.match(await other.text(), /Đếm lượt dùng/); await other.click('#v6-header-language [data-value="en"]'); await other.until("document.documentElement.lang === 'en' && /Counting visits/.test(document.querySelector('main').innerText)", 'English'); assert.deepEqual(await other.run(VIETNAMESE), []);
  const boss = await journey.visitor({width:1280, height:800}); await operator(boss); await go(boss, '#admin'); await boss.until("document.querySelector('[aria-label=\"Lượt dùng mỗi ngày\"] td')", 'the table');
  const row = await boss.run("[...document.querySelectorAll('[aria-label=\"Lượt dùng mỗi ngày\"] tbody tr:first-child td')].map(cell => Number(cell.innerText))");   // other journeys run at the same time and count too
  assert.equal(row.length, 10); assert.ok(row.slice(0, 8).every(count => count > 0), String(row)); assert.deepEqual(row.slice(8), [0, 0]);
});
test('a learner walks an opening branch, hears why a move is weak, and meets the branch again on its day', async journey => {
  const page = await journey.visitor(); await go(page, '#lessons'); await page.click('[data-action="phase"][data-value="opening"]'); await page.click('text=Mở cây khai cuộc'); await page.click('.next-up a.primary');
  const branch = await page.run("(b => ({id:b.id, asks:b.asks, steps:b.steps}))(CCTree.find(location.hash.slice(6)))"), said = () => page.run("document.querySelector('.learning-panel').innerText"), play = async text => { for (const point of [text.slice(0, 2), text.slice(2)]) await page.click(`[data-square="${point}"]`); };
  for (const [i, step] of branch.steps.entries()) {
    await page.until(`document.querySelector('.tree-ask')?.textContent === ${JSON.stringify(step.ask[0])}`, `question ${i + 1}`); assert.ok(!(await said()).includes(step.why[0]), 'the reason waits for the answer');
    // The second question gets a move that loses something, the third one a hint.
    if (i === 1) { await play(step.weak.slice(0, 4)); assert.match(await said(), /kém rõ/); await page.click('text=Thử lại'); }
    if (i === 2) { await page.click('text=Gợi ý'); await page.until("document.querySelector('.board-square.focus')", 'the circled piece'); }
    await play(step.move); await page.until(`document.querySelector('.learning-panel').innerText.includes(${JSON.stringify(step.why[0])})`, 'the reason'); await page.click('.step-nav .primary');
  }
  assert.match(await said(), new RegExp(`Bạn tự tìm được ${branch.steps.length - 2}/${branch.steps.length} nước ngay lần đầu`)); const id = 'opening:' + branch.id;
  await page.reload(); assert.equal(await page.run(`state.records[${JSON.stringify(id)}].attempts.length`), 1, 'it is saved');
  // Two days later the home page asks for it, and the review page leads back to the first question.
  await page.run("(real => { Date.now = () => real() + 2 * 86400000; })(Date.now)"); await go(page, '#home'); await page.until("/1 bài đã đến lúc ôn/.test(document.querySelector('.next-up').innerText)", 'the reminder');
  await page.click('text=Ôn hôm nay'); await page.click('a[href="#tree/' + branch.id + '"]'); await page.until(`document.querySelector('.tree-ask')?.textContent === ${JSON.stringify(branch.steps[0].ask[0])}`, 'the first question');
});
test('a link to a position opens at once for a new visitor, and the reminder to rest can be put away', async journey => {
  const page = await journey.open(); await page.open(base + '?the=4k4-9-9-9-9-9-9-R8-9-3K5-w'); await page.until("document.querySelector('.board')", 'the shared position'); assert.equal(await page.run('location.search + location.hash'), '#position/4k4-9-9-9-9-9-9-R8-9-3K5-w');
  // The picture for a chat is made without a browser; here a real one has to be able to show it.
  const picture = await page.run("(async () => { const image = new Image(); image.src = '/the/4k4-9-9-9-9-9-9-R8-9-3K5-w.png'; await image.decode(); return [image.naturalWidth, image.naturalHeight]; })()"); assert.deepEqual(picture, [1200, 630]);
  assert.equal(await page.run("!!document.querySelector('.v6-entry')"), false);
  assert.equal(await page.run("document.querySelectorAll('main [data-action=\"flip-board\"]').length"), 1, 'one button to turn the board');
  await page.click('text=Chơi từ thế này'); await page.click('.v6-entry [data-v6-action="guest"]'); await page.until("/Ván bắt đầu từ thế này/.test(document.querySelector('main').innerText)", 'the position to play from');
  await register(page); await page.run("sessionStorage.setItem('co-chill-stretch', JSON.stringify({since:Date.now() - 50 * 60000, last:Date.now()}))"); await page.reload(); await go(page, '#home'); await page.until("document.querySelector('.break-note')", 'the reminder');
  assert.ok(await page.run("(box => box.left >= 10 && box.right <= innerWidth - 10)(document.querySelector('.break-note').getBoundingClientRect())"), 'it keeps clear of the edges of the screen');
  // On the account page the name of the learner stays as it was typed, and the reminder is translated.
  await page.click('#v6-header-language [data-value="en"]'); await go(page, '#account'); await page.until("document.querySelector('div.next-up [data-no-translate]')", 'the name to be left as it is');
  await page.until("document.querySelector('.break-note strong').textContent === 'Time for a short break'", 'the reminder in English');
  await page.click('[data-action="break-done"]'); assert.equal(await page.run("!!document.querySelector('.break-note')"), false); await go(page, '#home'); await sleep(150); assert.equal(await page.run("!!document.querySelector('.break-note')"), false);
});
test('the model games come when they are opened, also after a try without a connection', async journey => {
  const page = await journey.visitor(); page.expected = /ERR_INTERNET_DISCONNECTED/; await page.until("document.querySelector('.week-game')", 'the game of the week on the home page'); assert.equal(await page.run('!!window.CCModelGames'), false, 'not with the home page');
  await page.offline(true); await page.click('text=Xem ván mẫu'); await page.until("document.querySelector('[data-model=\"load\"]')", 'the page to say that the games are missing'); await page.offline(false); await page.click('[data-model="load"]');
  await page.until("/Bạn cầm (Đỏ|Đen)/.test(document.querySelector('.step-card')?.innerText)", 'the game'); await page.click('[data-model="next"]'); await page.until("document.querySelector('.step-notation')", 'its first move');
});
test('English comes when it is asked for, on every page', async journey => {
  const page = await journey.visitor(); await page.click('#v6-header-language [data-value="en"]'); await page.until("document.documentElement.lang === 'en'", 'English');
  for (const name of ['home', 'play', 'lessons', 'find', 'model', 'checked', 'tree', 'tree/screen-trade', 'review', 'profile', 'mistakes', 'settings', 'rules', 'pieces', 'howto', 'help', 'about', 'terms', 'position/4k4-9-9-9-9-9-9-9-9-3K5-b', 'position/x', 'online', 'account']) { await go(page, '#' + name); await sleep(120); assert.deepEqual(await page.run(VIETNAMESE), [], '#' + name); }
  await page.reload(); assert.equal(await page.run('document.documentElement.lang'), 'en'); assert.deepEqual(await page.run(VIETNAMESE), []);
});

// ---- Open for long, in the background, without a connection ----
test('without a connection a guest plays on, and an account catches up as soon as it is back', async journey => {
  const page = await journey.visitor(); await register(page); await saved(page); page.expected = /ERR_INTERNET_DISCONNECTED/;
  await page.offline(true); await go(page, '#home'); await page.click('text=Chơi ngay'); await move(page, 'h2e2', 2); await move(page, 'h0g2', 4); await sleep(1200);
  assert.equal(await page.run("!!CCCloudUI.snapshot().client.pending"), true, 'the unsent moves are remembered'); assert.match(await page.text('body'), /chưa gửi|ngoại tuyến|mất kết nối|chưa đồng bộ|trên máy/i, 'and the page says so');
  await page.offline(false); await page.run("window.dispatchEvent(new Event('online'))"); await saved(page, 13);   // at once, not with the next regular check after 15 s
  assert.equal(await page.run("fetch('/api/state').then(r => r.json()).then(d => d.state.games[0].moves.length)"), 4, 'the server has the whole game');
});
test('a clock runs on while the page sleeps in the background, and a lost game is over when the player returns', async journey => {
  const page = await journey.visitor(); await go(page, '#play'); await page.run("document.querySelector('[name=time]').value = '180+2'"); await page.click('text=Bắt đầu chơi'); await move(page, 'h2e2', 2);
  const left = () => page.run("(g => g.clock.w - (Date.now() - g.clock.last))(state.games[0])"), focus = enabled => page.send('Emulation.setFocusEmulationEnabled', {enabled});
  // The browser hides a page that it puts to sleep. It is on the screen again when the player returns; a hidden page may never answer a click.
  const sleepFor = async ms => { await focus(false); await page.send('Page.setWebLifecycleState', {state:'frozen'}); await sleep(ms); await page.send('Page.setWebLifecycleState', {state:'active'}); await focus(true); };
  const before = await left(); await sleepFor(1500); assert.ok(before - await left() >= 1450, 'time passed'); await move(page, 'h0g2', 4);
  await page.run('state.games[0].clock.w = 600; save()'); await sleepFor(1200); await page.until("state.games[0].status.over && /Hết thời gian/.test(document.querySelector('main').innerText)", 'the end on time'); assert.equal(await page.run('state.games[0].status.winner'), 'b');
});
test('a page that stays open for hours does not grow', async journey => {
  const page = await journey.visitor(); const pages = ['home', 'play', 'lessons', 'find', 'line/mid-rook-01', 'model/coming-back', 'tree', 'tree/screen-main', 'review', 'profile', 'settings', 'rules', 'pieces', 'chapter/rook'];
  const round = async times => { for (let i = 0; i < times; i++) for (const name of pages) await page.run(`location.hash = '#${name}'; new Promise(resolve => setTimeout(resolve, 15))`);
    await page.send('HeapProfiler.collectGarbage'); const {metrics} = await page.send('Performance.getMetrics'), value = name => metrics.find(m => m.name === name).value; return {nodes:value('Nodes'), listeners:value('JSEventListeners'), heap:value('JSHeapUsedSize') / 1e6}; };
  await page.send('Performance.enable'); await page.send('HeapProfiler.enable'); const early = await round(4), late = await round(16); if (process.env.SHOW) console.log(early, late);
  assert.ok(late.nodes < early.nodes * 1.2 + 200, `${early.nodes} -> ${late.nodes} elements`); assert.ok(late.listeners < early.listeners * 1.2 + 20, `${early.listeners} -> ${late.listeners} listeners`); assert.ok(late.heap < early.heap * 1.25 + 1, `${early.heap} -> ${late.heap} MB`);
});

async function startServer() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'co-chill-browser-test-')); database = path.join(folder, 'test.sqlite3');
  // The owner's own settings (public address, database, engine) must not reach this server.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(CO_CHILL_|PIKAFISH_)/.test(key)));
  const child = spawn(PYTHON, ['co_chill_server.py', 'serve', '--port', '0', '--db', database], {cwd:ROOT, env:{...env, CO_CHILL_ADMIN_TOTP_SECRET:TEST_TOTP, PYTHONIOENCODING:'utf-8', PYTHONDONTWRITEBYTECODE:'1'}, stdio:['ignore', 'pipe', 'pipe']});
  const stopped = new Promise(resolve => child.once('close', resolve)); process.once('exit', () => child.kill());
  let said = '';
  const address = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The test server did not start: ' + said)), 60000);
    const read = chunk => { said += chunk; const found = said.match(/http:\/\/127\.0\.0\.1:\d+/); if (found) { clearTimeout(timer); resolve(found[0]); } };
    child.stdout.on('data', read); child.stderr.on('data', read); child.once('error', reject); child.once('exit', () => reject(new Error('The test server stopped: ' + said)));
  });
  return {address, stop:async () => { child.kill(); await stopped; fs.rmSync(folder, {recursive:true, force:true, maxRetries:10, retryDelay:200}); }};
}

(async () => {
  const file = findBrowser(); if (!file) { console.log('SKIPPED: no Chrome, Chromium or Edge here. Set CO_CHILL_BROWSER to run the browser journeys.'); return; }
  const server = await startServer(); base = server.address; let failed = 0, ran = 0, opening = null;
  // Now and then the browser itself goes away on a busy computer. Then a new one opens, and the journeys that it took along run once more.
  const replace = async gone => { if (browser === gone) await (opening ??= (async () => { await gone.stop().catch(() => {}); browser = await Browser.start(file); })().finally(() => { opening = null; })); };
  try {
    browser = await Browser.start(file);
    const waiting = tests.filter(({name}) => !ONLY || name.includes(ONLY)), work = async () => {
      for (let next; (next = waiting.shift());) {
        const started = Date.now(), mine = browser, journey = new Journey(); ran++;
        try { await next.fn(journey); assert.deepEqual(journey.pages.flatMap(page => page.errors), [], 'errors in the page'); console.log(`PASS ${next.name} (${((Date.now() - started) / 1000).toFixed(1)} s)`); }
        catch (error) {
          if (mine.lost && !next.again) { console.log(`AGAIN ${next.name}: ${mine.lost.message}`); ran--; await replace(mine); waiting.push({...next, again:true}); continue; }
          failed++; console.error('FAIL ' + next.name + '\n' + error.stack);
          for (const [i, page] of journey.pages.entries()) console.error(`  page ${i + 1}:`, await page.run("location.hash + ' ' + document.body.innerText.replace(/\\s+/g, ' ').slice(0, 900)").catch(problem => problem.message));
        }
        for (const page of journey.pages) await page.close().catch(() => {});
      }
    };
    await Promise.all([work(), work(), work()]);   // the journeys share nothing, so three run side by side
  } finally { await browser?.stop(); await server.stop(); }
  console.log(`${ran - failed}/${ran} browser journeys passed`); process.exitCode = failed ? 1 : 0;
})().catch(error => { console.error(error); process.exitCode = 1; });
