/* One account on several machines: the real server on this computer and every script of index.html.
 * Each machine has its own storage and cookies, and its tabs share them, as in a browser. The page
 * itself is a small stand-in, so layout is not checked here. Nothing leaves this computer; the
 * database is a temporary file.
 * Run: node tools/test_two_devices.cjs [--python PATH] */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..'), WEB = path.join(ROOT, 'web');
const PYTHON = process.argv.includes('--python') ? process.argv[process.argv.indexOf('--python') + 1] : process.env.PYTHON || 'python';
const GUEST = 'co-chill-v4-browser', PASSWORD = 'two-devices-test-password';
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const turn = () => new Promise(resolve => setImmediate(resolve));

// The page's own scripts, in the page's own order.
const SCRIPTS = [...fs.readFileSync(path.join(WEB, 'index.html'), 'utf8').matchAll(/<script src="([^"?]+)/g)]
  .map(([, file]) => new vm.Script(fs.readFileSync(path.join(WEB, file), 'utf8'), { filename: file }));

let base = '', open = 0, machines = 0;
// Until no request is open and the replies have been handled.
async function idle() { for (let quiet = 0; quiet < 5;) { await turn(); quiet = open ? 0 : quiet + 1; } }

/** A computer or phone: its own address, storage and cookies that its tabs share, and a network that can fail. */
class Machine {
  constructor(name) {
    // Any 127.x.x.x address belongs to this computer (Windows and Linux); the server counts sign-ins per address.
    const address = `127.0.${1 + Math.floor(machines / 250)}.${1 + machines++ % 250}`;
    Object.assign(this, { name, address, storage: new Map(), cookies: new Map(), tabs: new Set(), online: true, failing: null, loseReplies: false });
  }

  async open(hash = '#home') {
    const tab = new Tab(this, hash);
    this.tabs.add(tab);
    await idle();
    return tab;
  }

  // Like a browser: the other tabs hear about a changed value, the writing tab does not.
  write(from, key, value) {
    const before = this.storage.get(key) ?? null;
    if (value === null) this.storage.delete(key); else this.storage.set(key, String(value));
    const newValue = this.storage.get(key) ?? null;
    if (before === newValue) return;
    for (const tab of this.tabs) if (tab !== from) setImmediate(() => tab.fire(tab.windowListeners, 'storage', { key, newValue }));
  }

  // One HTTP request. `tab` is null when the test itself asks the server with this machine's cookies.
  request(tab, url, { method = 'GET', headers = {}, body, signal } = {}) {
    return new Promise((resolve, reject) => {
      if (!this.online || this.failing?.(url, method)) return reject(new TypeError('Failed to fetch'));
      if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
      open++;
      let done = false;
      const finish = settle => { if (done) return; done = true; open--; if (!tab?.dead) settle(); };
      const request = http.request(base + url, { method, agent: false, localAddress: this.address, headers: { ...headers, Origin: base,
        ...(this.cookies.size ? { Cookie: [...this.cookies].map(([k, v]) => k + '=' + v).join('; ') } : {}),
        ...(body === undefined ? {} : { 'Content-Length': Buffer.byteLength(body) }) } }, response => {
        const chunks = [];
        response.on('data', chunk => chunks.push(chunk)).on('end', () => {
          if (this.loseReplies) return finish(() => reject(new TypeError('Failed to fetch')));
          for (const cookie of response.headers['set-cookie'] || []) {
            const [, name, value] = cookie.match(/^([^=]+)=([^;]*)/);
            if (value && !/max-age=0/i.test(cookie)) this.cookies.set(name, value); else this.cookies.delete(name);
          }
          const text = Buffer.concat(chunks).toString('utf8');
          finish(() => resolve({ ok: response.statusCode < 400, status: response.statusCode, headers: { get: name => response.headers[name.toLowerCase()] ?? null }, json: async () => JSON.parse(text), text: async () => text }));
        });
      });
      request.on('error', error => finish(() => reject(new TypeError(error.message))));
      signal?.addEventListener('abort', () => finish(() => reject(new DOMException('Aborted', 'AbortError'))), { once: true });
      request.end(body);
    });
  }

  // What the server holds for the account signed in here, asked and changed without any page.
  async saved() { return (await this.request(null, '/api/state')).json(); }
  async progress() { return ((await this.saved()).state.games || []).map(g => g.id).join(','); }
  async replace(csrf, state) {
    const { revision } = await this.saved();
    const reply = await this.request(null, '/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ revision, state }) });
    assert.equal(reply.status, 200);
  }
  // Lets the timers of every open tab up to `ms` run, in the order a clock would run them.
  async wait(ms) {
    const due = [...this.tabs].flatMap(tab => [...tab.timers].map(([id, timer]) => ({ tab, id, timer }))).filter(({ timer }) => timer.delay <= ms);
    for (const { tab, id, timer } of due.sort((a, b) => a.timer.delay - b.timer.delay)) { if (tab.timers.delete(id)) timer.run(); await idle(); }
  }
  guestProgress() { return (JSON.parse(this.storage.get(GUEST) || '{"games":[]}').games || []).map(g => g.id).join(','); }
}

/** One page of the app. */
class Tab {
  constructor(machine, hash) {
    Object.assign(this, { machine, dead: false, listeners: {}, windowListeners: {}, timers: new Map(), intervals: [], elements: new Map(), questions: [], agrees: true });
    const tab = this, on = list => (type, listener) => (list[type] ??= []).push(listener);
    const element = () => new Proxy({ innerHTML: '', textContent: '', value: '', hidden: false, dataset: {}, style: {}, children: [], childNodes: [],
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false } }, {
      get: (target, key) => key in target ? target[key] : typeof key === 'symbol' ? undefined : /^(querySelectorAll|getElementsBy)/.test(key) ? () => [] :
        /^(parent|first|last|next|previous)/.test(key) ? null : () => null });
    this.document = { hidden: false, readyState: 'complete', title: '', documentElement: element(), body: element(), head: element(), querySelector: () => null, querySelectorAll: () => [],
      getElementById: id => { if (!tab.elements.has(id)) tab.elements.set(id, element()); return tab.elements.get(id); },
      createElement: element, createTextNode: element, createDocumentFragment: element, createTreeWalker: () => ({ nextNode: () => null }), addEventListener: on(this.listeners) };
    let current = hash;
    const location = { href: base + '/', origin: base, protocol: 'http:', pathname: '/', get hash() { return current; },
      set hash(value) { const next = value.startsWith('#') ? value : '#' + value; if (next !== current) { current = next; setImmediate(() => tab.fire(tab.windowListeners, 'hashchange', {})); } } };
    let ids = 0;
    this.page = vm.createContext({ console, Date, AbortController, DOMException, URL, Blob, TextEncoder, queueMicrotask, structuredClone, crypto: globalThis.crypto,
      document: this.document, location, navigator: { onLine: true, language: 'vi', userAgent: 'test' }, history: { replaceState() {} }, innerWidth: 1200,
      matchMedia: () => ({ matches: false, addEventListener() {} }), MutationObserver: class { observe() {} disconnect() {} }, Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 }, NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 },
      localStorage: { getItem: key => machine.storage.get(key) ?? null, setItem: (key, value) => machine.write(tab, key, value), removeItem: key => machine.write(tab, key, null) },
      sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, fetch: (url, options) => machine.request(tab, url, options),
      setTimeout: (run, delay = 0) => { tab.timers.set(++ids, { run, delay }); return ids; }, clearTimeout: id => tab.timers.delete(id),
      setInterval: (run, delay) => tab.intervals.push({ run, delay }), clearInterval() {}, requestAnimationFrame: () => 0, scrollTo() {}, alert() {}, prompt: () => null,
      confirm: question => { tab.questions.push(question); return tab.agrees; },
      FormData: class extends Map { constructor(form) { super(Object.entries(form.values)); } getAll(key) { return this.has(key) ? [this.get(key)] : []; } },
      addEventListener: on(this.windowListeners), removeEventListener() {}, dispatchEvent() {} });
    this.page.window = this.page.self = this.page;
    for (const script of SCRIPTS) script.runInContext(this.page);
  }

  run(source) { return vm.runInContext(source, this.page); }
  fire(listeners, type, event) { if (this.dead) return []; return (listeners[type] || []).map(listener => listener(event)); }
  // Lets the page's own timers up to `ms` run, such as the 0.7 s pause before a save.
  async wait(ms = 1000) {
    for (const [id, timer] of [...this.timers]) if (timer.delay <= ms && this.timers.delete(id)) timer.run();
    await idle();
  }
  // The page asks the server every 15 s whether its session is still the current one.
  async sessionCheck() { for (const { run, delay } of this.intervals) if (delay === 15000) run(); await idle(); }

  async hide() { this.document.hidden = true; this.fire(this.listeners, 'visibilitychange', {}); await idle(); }
  async show() { this.document.hidden = false; this.fire(this.listeners, 'visibilitychange', {}); await idle(); }
  // The system stops the page: no event, no timer, and no reply is read any more.
  async kill() { this.dead = true; this.timers.clear(); this.machine.tabs.delete(this); await idle(); }
  // The user closes the page: the browser says so first, then the page is gone at once.
  async close() {
    this.fire(this.windowListeners, 'beforeunload', { preventDefault() {} });
    this.document.hidden = true; this.fire(this.listeners, 'visibilitychange', {});
    await this.kill();
  }

  async submit(kind, values) {
    const error = { textContent: '' }, form = { id: '', dataset: { cloudForm: kind }, values, reset() {}, closest: () => null, querySelector: selector => selector === '.form-error' ? error : null };
    await Promise.all(this.fire(this.listeners, 'submit', { target: form, preventDefault() {}, stopImmediatePropagation() {} }));
    await idle();
    return error.textContent;
  }
  async click(action) {
    const button = { dataset: { action }, disabled: false, closest: () => null };
    await Promise.all(this.fire(this.listeners, 'click', { target: { dataset: {}, closest: selector => selector === '[data-action]' ? button : null }, preventDefault() {}, stopImmediatePropagation() {} }));
    await idle();
  }
  register(name) { return this.submit('register', { username: name, password: PASSWORD, displayName: name }); }
  login(name, password = PASSWORD) { return this.submit('login', { username: name, password }); }

  // A finished game kept by the app's own save(), then the time it needs to reach the server.
  play(...ids) { for (const id of ids) this.run(`state.games.push({id:'${id}',title:'${id}',createdAt:Date.now(),mode:'local',player:'w',initialFen:XQ.START_FEN,fen:XQ.START_FEN,moves:[],status:{over:true,winner:null,reason:'test'},clock:{enabled:false}});save();`); return this; }
  get games() { return this.run("state.games.map(g=>g.id).join(',')"); }
  get status() { return this.run('CCCloudUI.snapshot().status'); }
  get client() { return this.run('CCCloudUI.snapshot().client'); }
}

test('a machine with nothing new never asks which copy to keep after another one was used', async () => {
  const pc = new Machine('PC'), phone = new Machine('phone');
  let page = await pc.open('#account');
  assert.equal(await page.register('player_one'), '');
  await page.play('pc-1').wait();
  assert.equal(page.status, 'saved');
  await page.close();
  for (const [machine, id, all] of [[phone, 'phone-1', 'pc-1,phone-1'], [pc, 'pc-2', 'pc-1,phone-1,pc-2'], [phone, 'phone-2', 'pc-1,phone-1,pc-2,phone-2']]) {
    page = await machine.open('#account');
    assert.equal(await page.login('player_one'), '');
    assert.equal(page.status, 'saved', machine.name + ' asks a question it should not ask');
    assert.equal(page.games, all.replace(/,[^,]*$/, ''), machine.name + ' shows everything saved so far');
    await page.play(id).wait();
    assert.equal(await machine.progress(), all);
    await page.close();
  }
});

test('opening, choosing and closing send nothing when there is nothing new', async () => {
  const pc = new Machine('PC');
  let page = await pc.open('#account');
  await page.register('nothing_new');
  await page.close();
  assert.equal((await pc.saved()).revision, 0, 'a new account that was only looked at');
  page = await pc.open();
  await page.play('old').wait();
  const csrf = page.client.session.csrf, { state: { games } } = await pc.saved();
  await page.close();
  // A copy as an older version of the app could have left it. The page completes it, and that is not a change either.
  await pc.replace(csrf, { version: 2, games });
  page = await pc.open();
  assert.equal(page.games, 'old');
  await page.close();
  assert.equal((await pc.saved()).revision, 2);
  page = await pc.open();
  pc.online = false;
  await page.play('draft').wait();
  await page.kill();
  pc.online = true;
  await pc.replace(csrf, { version: 2, games });
  page = await pc.open('#account');
  assert.equal(page.status, 'conflict');
  await page.click('cloud-use-server');
  await page.close();
  assert.equal((await pc.saved()).revision, 3);
});

test('work done on two machines is kept until the user chooses, even if the page is closed first', async () => {
  for (const [choice, kept] of [['cloud-merge', 'both,pc-offline,phone-1'], ['cloud-use-server', 'both,phone-1'], ['cloud-use-draft', 'both,pc-offline']]) {
    const name = choice.replace(/-/g, '_'), pc = new Machine('PC'), phone = new Machine('phone');
    let page = await pc.open('#account');
    await page.register(name);
    await page.play('both').wait();
    pc.online = false;
    await page.play('pc-offline').wait();
    assert.equal(page.status, 'offline');
    const other = await phone.open('#account');
    await other.login(name);
    await other.play('phone-1').wait();
    pc.online = true;
    await page.sessionCheck();
    assert.equal(page.status, 'expired');
    await page.login(name);
    assert.equal(page.status, 'conflict');
    assert.equal(page.run('location.hash'), '#account', 'the user sees the choice at once');
    for (let opened = 0; opened < 2; opened++) {
      await page.close();
      page = await pc.open('#account');
      assert.equal(page.status, 'conflict', 'closing the page is not a choice');
      assert.equal(page.games, 'both,pc-offline');
      assert.equal(await pc.progress(), 'both,phone-1', 'the server copy is untouched until the user chooses');
    }
    await page.click(choice);
    assert.equal(page.status, 'saved');
    assert.equal(page.games, kept);
    assert.equal(await pc.progress(), kept);
    await page.close();
    page = await pc.open();
    assert.equal(page.status, 'saved');
    assert.equal(page.games, kept);
    await page.close();
  }
});

test('merging is repeated, not forced, when yet another machine saves in between', async () => {
  const pc = new Machine('PC'), phone = new Machine('phone');
  let page = await pc.open('#account');
  await page.register('three_ways');
  await page.play('both').wait();
  pc.online = false;
  await page.play('pc-offline').wait();
  const other = await phone.open('#account');
  await other.login('three_ways');
  await other.play('phone-1').wait();
  pc.online = true;
  await page.sessionCheck();
  await page.login('three_ways');
  assert.equal(page.status, 'conflict');
  // The save of another machine arrives right after this page has read the copy it merges with.
  const csrf = page.client.session.csrf, request = pc.request.bind(pc);
  let interfered = false;
  pc.request = async (tab, url, options = {}) => {
    const reply = await request(tab, url, options);
    if (tab && url === '/api/state' && !interfered) {
      interfered = true;
      const { state } = await pc.saved();
      await pc.replace(csrf, { ...state, games: [...state.games, { ...state.games[0], id: 'late', createdAt: Date.now() }] });
    }
    return reply;
  };
  await page.click('cloud-merge');
  assert.equal(page.status, 'conflict');
  assert.equal(await pc.progress(), 'both,phone-1,late', 'nothing was overwritten');
  // The second time the network fails after the reading: merged here, sent later.
  pc.failing = (url, method) => url === '/api/state' && method === 'PUT';
  await page.click('cloud-merge');
  assert.deepEqual([page.status, page.games], ['offline', 'both,pc-offline,phone-1,late']);
  assert.match(page.document.getElementById('toast').textContent, /khi có mạng/);
  pc.failing = null;
  await page.sessionCheck();
  assert.equal(page.status, 'saved');
  assert.equal(await pc.progress(), 'both,pc-offline,phone-1,late');
  const { revision } = await pc.saved();
  await page.close();
  assert.equal((await pc.saved()).revision, revision, 'a merged copy is not a change of its own');
  page = await phone.open('#account');
  await page.login('three_ways');
  assert.deepEqual([page.status, page.games], ['saved', 'both,pc-offline,phone-1,late']);
});

test('a merge over the size limit changes nothing and says so', async () => {
  const pc = new Machine('PC'), phone = new Machine('phone');
  const many = (tab, prefix) => { tab.run(`for(let i=0;i<3600;i++)state.games.push({id:'${prefix}-'+i,title:'Ván thử số '+i,createdAt:Date.now(),mode:'local',player:'w',initialFen:XQ.START_FEN,fen:XQ.START_FEN,moves:[],status:{over:true,winner:null,reason:'test'},clock:{enabled:false}});save();`); return tab; };
  const page = await pc.open('#account');
  await page.register('very_long');
  pc.online = false;
  await many(page, 'pc').wait();
  const other = await phone.open('#account');
  await other.login('very_long');
  await many(other, 'phone').wait();
  assert.equal(other.status, 'saved', 'one copy alone fits');
  pc.online = true;
  await page.sessionCheck();
  await page.login('very_long');
  const before = (await pc.saved()).revision;
  await page.click('cloud-merge');
  assert.equal(page.status, 'conflict');
  assert.match(page.document.getElementById('toast').textContent, /2 MB/);
  assert.equal((await pc.saved()).revision, before);
  assert.equal(page.run('state.games.length'), 3600);
});

test('deleting says whether it clears this browser or the account, and cancelling keeps everything', async () => {
  const pc = new Machine('PC'), page = await pc.open('#settings');
  const main = () => page.document.getElementById('main').innerHTML;
  await page.play('guest-1').wait();
  assert.doesNotMatch(main(), /trong tài khoản, trên mọi máy/);
  page.agrees = false;
  for (const action of ['delete-learning', 'delete']) { await page.click(action); assert.match(page.questions.pop(), /trên trình duyệt này/); }
  assert.equal(page.games, 'guest-1');
  await page.register('says_where');
  await page.play('account-1').wait();
  page.run("location.hash='#settings'");
  await idle();
  assert.match(main(), /các nút xóa ở đây xóa trong tài khoản, trên mọi máy/);
  for (const action of ['delete-learning', 'delete']) { await page.click(action); assert.match(page.questions.pop(), /trong tài khoản, trên mọi máy/); }
  await page.wait();
  assert.equal(await pc.progress(), 'account-1');
  page.agrees = true;
  // Learning history includes the multi-move exercises; games stay.
  page.run(`(()=>{const e=CCCurriculum.exercises[0],answers=['Tôi thấy quân bị bắt.','Giành quân.','Đối thủ che.'];let s=CCLine.create(e),now=Date.now()+1000;
    while(!s.solved){s=CCLine.submit(e,s,{move:e.nodes[s.nodeId].choices[0].move,answers,now}).session;now+=1000;}
    const done=CCLine.finish(e,s,{now});Object.assign(state,{lineSession:done.session,lineAttempts:[done.attempt],lessonViews:[{id:CCCurriculum.lessons[0].id,at:new Date().toISOString(),kind:'viewed'}]});save();})()`);
  await page.wait();
  assert.equal((await pc.saved()).state.lineAttempts.length, 1);
  await page.click('delete-learning');
  await page.wait();
  const left = (await pc.saved()).state;
  assert.deepEqual([left.lineAttempts, left.lineSession, left.lessonViews, left.records, left.games.length], [[], null, [], {}, 1]);
  await page.click('delete');
  await page.wait();
  assert.equal(await pc.progress(), '');
  assert.equal(pc.guestProgress(), 'guest-1', 'the account was cleared, not this browser\'s guest progress');
});

test('a draft noted by an older version of the app is never sent without asking', async () => {
  const pc = new Machine('PC');
  let page = await pc.open('#account');
  await page.register('older_version');
  await page.play('on-the-server').wait();
  await page.close();
  // Older versions noted a refused draft under the server's newer revision, so it looked ready to send.
  const key = [...pc.storage.keys()].find(name => /^co-chill-account-[0-9a-f]+$/.test(name)), copy = JSON.parse(pc.storage.get(key));
  pc.storage.set(key, JSON.stringify({ ...copy, games: [{ ...copy.games[0], id: 'old-draft' }] }));
  pc.storage.set(key + '-sync', JSON.stringify({ revision: JSON.parse(pc.storage.get(key + '-sync')).revision, dirty: true }));
  for (const network of ['good', 'bad', 'good again']) {
    pc.failing = network === 'bad' ? url => url === '/api/state' : null;
    page = await pc.open('#account');
    assert.equal(page.status, network === 'bad' ? 'offline' : 'conflict');
    assert.equal(page.games, 'old-draft');
    await page.close();
    pc.failing = null;
    assert.equal(await pc.progress(), 'on-the-server');
  }
  page = await pc.open('#account');
  await page.click('cloud-use-server');
  assert.equal(page.games, 'on-the-server');
});

test('a machine that could not read the account never sends its empty start over it', async () => {
  const pc = new Machine('PC'), phone = new Machine('phone');
  let page = await pc.open('#account');
  await page.register('not_read_yet');
  await page.play('pc-1').wait();
  for (const first of [true, false]) {
    // The second time the phone has lost its own copy, but not the note about it.
    if (!first) for (const key of phone.storage.keys()) if (/^co-chill-account-[0-9a-f]+$/.test(key)) phone.storage.delete(key);
    phone.failing = url => url === '/api/state';
    page = await phone.open('#account');
    if (first) await page.login('not_read_yet');
    assert.equal(page.status, 'offline');
    assert.equal(page.games, '');
    await page.play('without-the-rest').wait();
    await page.close();
    phone.failing = null;
    page = await phone.open('#account');
    assert.equal(page.status, 'conflict');
    assert.equal(await phone.progress(), 'pc-1');
    await page.click('cloud-use-server');
    assert.equal(page.status, 'saved');
    await page.close();
  }
});

test('guest progress of a machine survives when its account signs in elsewhere', async () => {
  const pc = new Machine('PC'), phone = new Machine('phone');
  let page = await pc.open();
  await page.play('guest-1', 'guest-2').wait();
  await page.register('was_a_guest');
  await page.play('account-1').wait();
  const other = await phone.open('#account');
  await other.login('was_a_guest');
  assert.equal(other.games, 'account-1', 'guest progress is not sent without the user asking');
  await page.sessionCheck();
  assert.equal(page.status, 'expired');
  assert.equal(page.games, 'guest-1,guest-2', 'the machine is back to its own guest progress');
  await page.close();
  assert.equal(pc.guestProgress(), 'guest-1,guest-2');
  page = await pc.open();
  assert.equal(page.games, 'guest-1,guest-2');
});

test('hiding the page sends the last change, and coming back notices the other sign-in at once', async () => {
  const pc = new Machine('PC'), phone = new Machine('phone');
  const page = await phone.open('#account');
  await page.register('on_the_move');
  await page.play('first').wait();
  page.play('last-second');
  await page.hide();                        // No timer runs any more: the phone may have frozen the page.
  assert.equal(await phone.progress(), 'first,last-second');
  page.play('while-hidden');                // Such as the bot's answer, arriving after the user looked away.
  await idle();
  const other = await pc.open('#account');
  await other.login('on_the_move');
  assert.equal(other.games, 'first,last-second,while-hidden');
  await other.play('pc-1').wait();
  await page.show();
  assert.equal(page.status, 'expired', 'told before any work is done on the old copy');
  await page.login('on_the_move');
  assert.equal(page.status, 'saved');
  assert.equal(page.games, 'first,last-second,while-hidden,pc-1');
});

test('a save whose reply was lost is not taken for a second copy', async () => {
  const phone = new Machine('phone');
  let page = await phone.open('#account');
  await page.register('lost_reply');
  phone.loseReplies = true;
  await page.play('taken').wait();
  assert.equal(page.status, 'offline');
  phone.loseReplies = false;
  assert.equal(await phone.progress(), 'taken', 'the server has it, only the reply is missing');
  await page.play('next').wait();
  assert.equal(page.status, 'saved', 'the page goes on from its own earlier save');
  assert.equal(await phone.progress(), 'taken,next');
  // The same, but the page is closed before it can hear anything.
  page.play('at-closing-time');
  await page.close();
  assert.equal(await phone.progress(), 'taken,next,at-closing-time');
  page = await phone.open();
  assert.equal(page.status, 'saved');
  assert.equal(page.games, 'taken,next,at-closing-time');
});

test('another machine saving in between is still a conflict after a lost reply', async () => {
  const phone = new Machine('phone');
  const page = await phone.open('#account');
  await page.register('lost_and_changed');
  phone.loseReplies = true;
  await page.play('taken').wait();
  phone.loseReplies = false;
  const { state } = await phone.saved();
  await phone.replace(page.client.session.csrf, { ...state, games: [...state.games, { ...state.games[0], id: 'elsewhere' }] });
  await page.play('next').wait();
  assert.equal(page.status, 'conflict');
  assert.equal(await phone.progress(), 'taken,elsewhere');
});

test('a page opened on a bad network keeps its unsent work, and adds none of its own', async () => {
  const phone = new Machine('phone'), pc = new Machine('PC');
  let page = await phone.open('#account');
  await page.register('bad_network');
  await page.play('sent').wait();
  phone.online = false;
  await page.play('unsent').wait();
  await page.kill();
  phone.online = true;
  phone.failing = url => url === '/api/state';
  page = await phone.open();
  assert.equal(page.status, 'offline');
  assert.equal(page.games, 'sent,unsent');
  await page.kill();
  phone.failing = null;
  page = await phone.open();
  assert.equal(page.status, 'saved', 'no other machine saved, so there is nothing to ask');
  assert.equal(await phone.progress(), 'sent,unsent');
  await page.close();
  // Nothing unsent this time: opening and closing the page on a bad network must not invent a change.
  phone.failing = url => url === '/api/state';
  await (await phone.open()).close();
  phone.failing = null;
  const other = await pc.open('#account');
  await other.login('bad_network');
  await other.play('pc-1').wait();
  page = await phone.open('#account');
  await page.login('bad_network');
  assert.equal(page.status, 'saved');
  assert.equal(page.games, 'sent,unsent,pc-1');
});

test('two tabs of one account share saves and settings', async () => {
  const pc = new Machine('PC'), first = await pc.open('#account');
  await first.register('two_tabs');
  await first.play('one').wait();
  const second = await pc.open();
  assert.equal(second.games, 'one');
  first.run("prefs=CC.preferences({...prefs,theme:'dark'})");
  await first.play('two').wait();
  assert.equal(second.games, 'one,two');
  assert.equal(second.run('prefs.theme'), 'dark');
  await second.play('three').wait();
  assert.equal(second.status, 'saved', 'the second tab already has the first tab\'s change');
  await first.play('four').wait();
  assert.equal(first.status, 'saved');
  assert.equal(await pc.progress(), 'one,two,three,four');
  assert.equal(first.run('prefs.theme'), 'dark', 'the second tab did not put the old setting back');
  await second.close();
  await first.play('five').wait();
  assert.equal(first.status, 'saved', 'a tab that only followed leaves nothing behind when it closes');
  assert.equal(await pc.progress(), 'one,two,three,four,five');
});

test('signing out in one tab never lets another tab erase the account', async () => {
  for (const leave of ['closed unseen', 'used at once', 'left open']) {
    const name = leave.replace(/ /g, '_'), pc = new Machine('PC'), first = await pc.open('#account');
    await first.register(name);
    await first.play('one', 'two').wait();
    const second = await pc.open();
    await second.hide();
    await first.click('cloud-logout');
    assert.equal(first.status, 'guest');
    if (leave === 'used at once') second.play('too-early');
    if (leave === 'left open') { await second.wait(1500); assert.equal(second.status, 'expired'); }
    await second.close();
    assert.deepEqual([...pc.storage.keys()].filter(key => key.startsWith('co-chill-account-')), [], 'signing out leaves no copy of the account behind');
    await first.login(name);
    await first.wait();
    assert.equal(first.status, 'saved');
    assert.equal(first.games, 'one,two');
    assert.equal(await pc.progress(), 'one,two');
  }
});

test('clearing all data in one tab keeps the other tab signed in, with the same empty progress', async () => {
  const pc = new Machine('PC'), first = await pc.open('#account');
  await first.register('clears_data');
  await first.play('one').wait();
  const second = await pc.open();
  await first.click('delete');
  await pc.wait(1500);
  assert.equal(await pc.progress(), '');
  assert.deepEqual([first.status, second.status, second.games], ['saved', 'saved', '']);
  await second.play('new-start').wait();
  assert.equal(second.status, 'saved');
  await first.play('goes-on').wait();
  assert.equal(first.status, 'saved');
  assert.equal(await pc.progress(), 'new-start,goes-on');
});

test('two accounts never mix, on two machines or one after the other on the same one', async () => {
  const pc = new Machine('PC'), phone = new Machine('phone');
  const page = await pc.open('#account'), other = await phone.open('#account');
  await page.register('account_a');
  await page.play('a-1').wait();
  await other.register('account_b');
  await other.play('b-1').wait();
  await page.sessionCheck();
  assert.deepEqual([page.status, page.games, other.status, other.games], ['saved', 'a-1', 'saved', 'b-1'], 'one account does not end the other\'s session');
  await page.click('cloud-logout');
  assert.equal(page.games, '');
  await page.login('account_b');
  assert.equal(page.games, 'b-1');
  await page.play('b-2').wait();
  await page.click('cloud-logout');
  await page.login('account_a');
  assert.equal(page.games, 'a-1');
  assert.equal(await pc.progress(), 'a-1');
});

test('a new password ends the session on the other machine and refuses the old password', async () => {
  const pc = new Machine('PC'), phone = new Machine('phone');
  const page = await pc.open('#account');
  await page.register('new_password');
  await page.play('one').wait();
  const other = await phone.open('#account');
  await other.login('new_password');
  assert.equal(await other.submit('account', { displayName: 'new_password', username: 'new_password', currentPassword: PASSWORD, newPassword: PASSWORD + '-2' }), '');
  await other.play('two').wait();
  assert.equal(other.status, 'saved', 'the machine that changed the password goes on');
  await page.sessionCheck();
  assert.equal(page.status, 'expired');
  assert.match(await page.login('new_password'), /chưa đúng/);
  assert.equal(await page.login('new_password', PASSWORD + '-2'), '');
  assert.equal(page.games, 'one,two');
});

test('an online game goes on from the machine that signed in last', async () => {
  const pc = new Machine('PC'), phone = new Machine('phone'), rival = new Machine('rival');
  const api = async (tab, url, body) => {
    const reply = await tab.machine.request(null, '/api/rooms' + url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': tab.client.session.csrf }, body: JSON.stringify(body) } : {});
    return { ...await reply.json(), http: reply.status };
  };
  const page = await pc.open('#account'), opponent = await rival.open('#account');
  await page.register('online_player');
  await opponent.register('online_rival');
  const { code } = await api(page, '', { preset: 'untimed', visibility: 'private' });
  await api(opponent, `/${code}/join`, {});
  await api(page, `/${code}/ready`, {});
  assert.equal((await api(opponent, `/${code}/ready`, {})).status, 'playing');
  const other = await phone.open('#account');
  await other.login('online_player');
  assert.equal((await api(page, '/' + code)).http, 401, 'the first machine no longer plays for the account');
  assert.equal((await api(other, '')).mine[0].code, code, 'the new machine finds its game');
  let room = await api(other, '/' + code);
  const red = room.side === 'w' ? other : opponent, black = room.side === 'w' ? opponent : other;
  for (const [player, move] of [[red, 'a3a4'], [black, 'a6a5']]) {
    room = await api(player, `/${code}/move`, { move, expectedRevision: room.revision, nonce: 'move_' + move });
    assert.equal(room.status, 'playing');
  }
  assert.equal(room.moves.length, 2);
});

async function startServer() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'co-chill-two-devices-'));
  // The owner's own settings (public address, database, engine) must not reach this server.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(CO_CHILL_|PIKAFISH_)/.test(key)));
  const child = spawn(PYTHON, ['co_chill_server.py', 'serve', '--port', '0', '--db', path.join(folder, 'test.sqlite3')],
    { cwd: ROOT, env: { ...env, PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  const stopped = new Promise(resolve => child.once('close', resolve));
  process.once('exit', () => child.kill());
  const stop = async () => { child.kill(); await stopped; fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); };
  let output = '';
  const address = await new Promise(resolve => {
    const timer = setTimeout(() => resolve(null), 60000);
    const read = chunk => { output += chunk; const found = output.match(/http:\/\/127\.0\.0\.1:\d+/); if (found) { clearTimeout(timer); resolve(found[0]); } };
    child.stdout.on('data', read); child.stderr.on('data', read);
    child.once('error', error => { output += error.message; clearTimeout(timer); resolve(null); });
    child.once('exit', () => { clearTimeout(timer); resolve(null); });
  });
  if (!address) { await Promise.race([stop(), new Promise(resolve => setTimeout(resolve, 5000))]); throw new Error('The test server did not start: ' + output); }
  return { address, stop };
}

(async () => {
  const server = await startServer();
  base = server.address;
  let failed = 0;
  // An error inside a page's own event or timer belongs to the test that is running.
  const crash = error => { failed++; console.error('FAIL uncaught error in a page\n' + error.stack); };
  process.on('uncaughtException', crash).on('unhandledRejection', crash);
  for (const { name, fn } of tests) {
    try { await fn(); console.log('PASS ' + name); } catch (error) { failed++; console.error('FAIL ' + name + '\n' + error.stack); }
    await idle();
  }
  await server.stop();
  console.log(`${tests.length - failed}/${tests.length} two-device tests passed`);
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(1); });
