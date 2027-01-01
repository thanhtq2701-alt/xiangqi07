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
const INDEX = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8'), FILES = [...INDEX.matchAll(/<script src="([^"?]+)/g)].map(([, file]) => file);
const compile = change => FILES.map(file => new vm.Script(change(file, fs.readFileSync(path.join(WEB, file), 'utf8')), { filename: file }));
// The same page as it was before the last deploy: its pack does not have the newest exercise yet.
let newest = '';
const older = (file, source) => {
  if (file !== 'curriculum-pack.js') return source;
  const [before, json, after] = source.split(/\/\*PACK-JSON-(?:START|END)\*\//), pack = JSON.parse(json);
  newest = pack.exercises.pop().id;
  return before + '/*PACK-JSON-START*/' + JSON.stringify(pack) + '/*PACK-JSON-END*/' + after;
};
const CURRENT = { index: INDEX, scripts: compile((file, source) => source) };
const OLD = { index: INDEX.replace(/curriculum-pack\.js\?v=[0-9a-f]{8}/, 'curriculum-pack.js?v=00000000'), scripts: compile(older) };
// The page as it was before exercises could be marked with ★: it writes the progress without that part.
const NO_STARS = { index: INDEX.replace(/"learning\.js\?v=[0-9a-f]{8}/, '"learning.js?v=00000000'), scripts: compile((file, source) => file !== 'learning.js' ? source :
  [', starred: []', '    result.starred = sanitizeStars(raw.starred);\n'].reduce((text, part) => { assert.ok(text.includes(part), part); return text.replace(part, ''); }, source)) };
// The page as it was before the opening tree: it keeps the record of a branch, but counts its days like those of an exercise.
const NO_TREE = { index: INDEX.replace(/.*"opening-tree[^\n]*\n/g, ''), scripts: compile((file, source) => {
  if (file.startsWith('opening-tree')) return '';
  const rule = /const early = [^;]+;/; assert.ok(file !== 'learning.js' || rule.test(source)); return file === 'learning.js' ? source.replace(rule, 'const early = false;') : source; }) };
// The page as it was before the hints: it keeps the mark that help was used, and knows no number of hints.
const NO_HINTS = { index: INDEX.replace(/"line-practice\.js\?v=[0-9a-f]{8}/, '"line-practice.js?v=00000000').replace(/"learning\.js\?v=[0-9a-f]{8}/, '"learning.js?v=00000000'), scripts: compile((file, source) => (({
  'learning.js': ['    if (hintsIn(raw.hints)) { result.hints = hintsIn(raw.hints); result.assisted = true; }\n', 'const hints = hintsIn(rawAttempt.hints), '],
  'line-practice.js': ['if (hints.length) result.hints = Object.fromEntries(hints);', 'const hints = hintsIn(raw.hints, HINT_STEPS * raw.history.length), '] })[file] || []).reduce((text, part) => {
  assert.ok(text.includes(part), part); return text.replace(part, part.startsWith('const') ? 'const hints = 0, ' : ''); }, source)) };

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

  async open(hash = '#home', version = CURRENT) {
    const tab = new Tab(this, hash, version);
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
      const request = http.request(new URL(url, base), { method, agent: false, localAddress: this.address, headers: { ...headers, Origin: base,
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
          finish(() => resolve({ ok: response.statusCode < 400, status: response.statusCode, headers: { get: name => response.headers[name.toLowerCase()] ?? null }, json: async () => JSON.parse(text), text: async () => text, arrayBuffer: async () => Buffer.concat(chunks) }));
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
  constructor(machine, hash, version) {
    Object.assign(this, { machine, dead: false, listeners: {}, windowListeners: {}, timers: new Map(), intervals: [], elements: new Map(), questions: [], agrees: true,
      fields: [], session: new Map(), reloads: 0, asked: false, code: '', savesCode: true });
    const tab = this, on = list => (type, listener) => (list[type] ??= []).push(listener);
    const element = () => new Proxy({ innerHTML: '', textContent: '', value: '', hidden: false, dataset: {}, style: {}, children: [], childNodes: [],
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false } }, {
      get: (target, key) => key in target ? target[key] : typeof key === 'symbol' ? undefined : /^(querySelectorAll|getElementsBy)/.test(key) ? () => [] :
        /^(parent|first|last|next|previous)/.test(key) ? null : () => null });
    this.document = { hidden: false, readyState: 'complete', title: '', documentElement: element(), body: element(), head: Object.assign(element(), { innerHTML: version.index }), querySelector: selector => selector === 'dialog[open]' && tab.dialog.open ? tab.dialog : null, querySelectorAll: selector => selector.includes('textarea') ? tab.fields : [],
      getElementById: id => { if (!tab.elements.has(id)) tab.elements.set(id, element()); return tab.elements.get(id); },
      createElement: element, createTextNode: element, createDocumentFragment: element, createTreeWalker: () => ({ nextNode: () => null }), addEventListener: on(this.listeners) };
    let current = hash;
    this.document.getElementById('page-update').hidden = true;   // As in index.html.
    // The dialog with the recovery code. Its reader notes the code and says so at once, unless savesCode is off: then it stays open.
    this.dialog = Object.assign(this.document.getElementById('code-dialog'), { open: false, close() { this.open = false; this.onclose(); }, showModal() {
      this.open = true; tab.code = this.innerHTML.match(/recovery-code"[^>]*>([^<]*)</)[1]; if (tab.savesCode) setImmediate(() => tab.click('cloud-code-saved')); } });
    // A reload is counted; the test opens the new page itself. `asked`: the browser would ask before leaving.
    const location = { reload: () => { tab.reloads++; tab.fire(tab.windowListeners, 'beforeunload', { preventDefault() { tab.asked = true; } }); }, href: base + '/', origin: base, protocol: 'http:', pathname: '/', get hash() { return current; },
      set hash(value) { const next = value.startsWith('#') ? value : '#' + value; if (next !== current) { current = next; setImmediate(() => tab.fire(tab.windowListeners, 'hashchange', {})); } } };
    let ids = 0;
    this.page = vm.createContext({ console, Date, AbortController, DOMException, URL, Blob, TextEncoder, queueMicrotask, structuredClone, crypto: globalThis.crypto,
      document: this.document, location, navigator: { onLine: true, language: 'vi', userAgent: 'test' }, history: { replaceState() {} }, innerWidth: 1200,
      matchMedia: () => ({ matches: false, addEventListener() {} }), MutationObserver: class { observe() {} disconnect() {} }, Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 }, NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 },
      localStorage: { getItem: key => machine.storage.get(key) ?? null, setItem: (key, value) => machine.write(tab, key, value), removeItem: key => machine.write(tab, key, null) },
      sessionStorage: { getItem: key => tab.session.get(key) ?? null, setItem: (key, value) => tab.session.set(key, value), removeItem: key => tab.session.delete(key) }, fetch: (url, options) => machine.request(tab, url, options),
      setTimeout: (run, delay = 0) => { tab.timers.set(++ids, { run, delay }); return ids; }, clearTimeout: id => tab.timers.delete(id),
      setInterval: (run, delay) => tab.intervals.push({ run, delay }), clearInterval() {}, requestAnimationFrame: () => 0, scrollTo() {}, alert() {}, prompt: () => null,
      confirm: question => { tab.questions.push(question); return tab.agrees; },
      FormData: class extends Map { constructor(form) { super(Object.entries(form.values)); } getAll(key) { return this.has(key) ? [this.get(key)] : []; } },
      addEventListener: on(this.windowListeners), removeEventListener() {}, dispatchEvent() {} });
    this.page.window = this.page.self = this.page;
    for (const script of version.scripts) script.runInContext(this.page);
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
  async comeBack() { await this.hide(); await this.show(); }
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
  async click(action, value) {
    const button = { dataset: { action, value }, disabled: false, closest: () => null, setAttribute() {} };
    await Promise.all(this.fire(this.listeners, 'click', { target: { dataset: {}, closest: selector => selector === '[data-action]' ? button : null }, preventDefault() {}, stopImmediatePropagation() {} }));
    await idle();
  }
  register(name) { return this.submit('register', { username: name, password: PASSWORD, displayName: name }); }
  login(name, password = PASSWORD) { return this.submit('login', { username: name, password }); }
  recover(name, code, password) { return this.submit('recover', { username: name, code, password }); }

  // A finished game kept by the app's own save(), then the time it needs to reach the server.
  play(...ids) { for (const id of ids) this.run(`state.games.push({id:'${id}',title:'${id}',createdAt:Date.now(),mode:'local',player:'w',initialFen:XQ.START_FEN,fen:XQ.START_FEN,moves:[],status:{over:true,winner:null,reason:'test'},clock:{enabled:false}});save();`); return this; }
  // Words in the note on a whole game, typed into its field.
  type(game, value) { this.fire(this.listeners, 'input', { target: { dataset: { note: '0', game }, value, closest: () => null } }); return this; }
  // What the learner added: the marked exercises, then the notes.
  get added() { return this.run("[(state.starred||[]).map(s=>s.id).join(),state.games.flatMap(CC.notesOf).map(n=>n.text).join(' | ')].join(' / ')"); }
  // The newest exercise, solved and finished.
  solveNewest() { this.run(`(()=>{const e=CCCurriculum.findExercise('${newest}'),answers=['Quân bị bắt.','Giành quân.','Đối thủ che.'];let now=Date.now()-600000,s=CCLine.create(e,{now});
    while(!s.solved){s=CCLine.submit(e,s,{move:e.nodes[s.nodeId].choices[0].move,answers,now}).session;now+=1000;}
    const done=CCLine.finish(e,s,{now,previous:state.lineAttempts});state.lineSession=done.session;state.lineAttempts.push(done.attempt);save();})()`); return this; }
  // Help in an exercise of many moves and in a basic one: a hint opened, and both of them worked through to the end.
  hint() { this.run(`if(!state.lineSession)state.lineSession=CCLine.create(CCCurriculum.exercises[0]);state.lineSession=CCLine.hint(CCCurriculum.exercises[0],state.lineSession);
    if(!state.session)state.session=CC.createSession(FIXTURES[0]);state.session=CC.openHint(state.session);save()`); return this; }
  answer() { this.run("state.lineSession.answers=['a','b','c'];state.session.answers=['a','b','c'];save()"); return this; }
  finish() { this.run(`(()=>{const e=CCCurriculum.exercises[0];let s=state.lineSession,p=FIXTURES[0];while(!s.solved)s=CCLine.submit(e,s,{move:e.nodes[s.nodeId].choices[0].move,answers:s.answers}).session;
    const done=CCLine.finish(e,s,{previous:state.lineAttempts});state.lineSession=done.session;state.lineAttempts.push(done.attempt);state.session.candidate=p.solution;state.session=CC.reveal(state.session);state=CC.finishPuzzle(state,state.session,p,{success:true});save();})()`); return this; }
  // The help of the two drafts, and of every finished try with the days until its next review.
  get draftHelp() { return this.run("JSON.stringify([state.lineSession.hints,state.lineSession.assisted,state.session.hints,state.session.assisted])"); }
  get help() { return this.run("JSON.stringify([...state.lineAttempts,...Object.values(state.records).flatMap(r=>r.attempts.map(a=>({...a,intervalDays:r.intervalDays})))].map(a=>[a.hints,a.assisted,a.intervalDays]))"); }
  // A branch of the opening tree walked to its end, `ago` days before today at `hour` o'clock in Vietnam.
  walk(branch, ago, hour, how = 'own') { const today = Math.floor((Date.now() + 25200000) / 86400000), now = (today - ago) * 86400000 + (hour - 7) * 3600000;
    this.run(`state=CC.finishBranch(state,'opening:${branch}',{startedAt:${now - 60000},now:${now},success:true,assisted:${how !== 'own'}});save()`); return this; }
  // Every branch with its attempts and the day of its next review, counted from today.
  get branches() { return this.run("Object.entries(state.records).filter(([id])=>id.startsWith('opening:')).map(([id,r])=>`${id.slice(8)} ${r.attempts.length} ${Math.floor((Date.parse(r.dueAt)+25200000)/86400000)-Math.floor((Date.now()+25200000)/86400000)}`).sort().join()"); }
  get exercises() { return this.run("state.lineAttempts.map(a=>a.puzzleId).join(',')"); }
  get notice() { return !this.document.getElementById('page-update').hidden; }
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
  await page.click('star', 'marked');
  await page.type('account-1', 'Vẫn còn.').wait();
  assert.equal((await pc.saved()).state.lineAttempts.length, 1);
  await page.click('delete-learning');
  await page.wait();
  const left = (await pc.saved()).state;
  assert.deepEqual([left.lineAttempts, left.lineSession, left.lessonViews, left.records, left.starred, left.games.map(g => g.notes[0].text)], [[], null, [], {}, [], ['Vẫn còn.']]);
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

test('a forgotten password: the saved code opens the account on another machine, with everything in it', async () => {
  const pc = new Machine('PC'), phone = new Machine('phone'), NEXT = PASSWORD + '-2';
  const page = await pc.open('#account'), other = await phone.open('#account');
  await page.register('forgot_it');
  await page.play('one').wait();
  const saved = page.code;
  assert.match(saved, /^\w{4}(-\w{4}){3}$/);
  assert.match(await other.recover('forgot_it', '2222-2222-2222-2222', NEXT), /mã khôi phục chưa đúng/);
  assert.equal(await other.recover('Forgot_It', saved.toLowerCase().replaceAll('-', ' '), NEXT), '');
  assert.deepEqual([other.status, other.games], ['saved', 'one']);
  assert.notEqual(other.code, saved, 'and shows the next code');
  await page.play('not-sent-yet');
  await page.sessionCheck();
  assert.equal(page.status, 'expired', 'the machine that knew the old password is signed out');
  assert.match(await page.login('forgot_it'), /chưa đúng/);
  assert.equal(await page.login('forgot_it', NEXT), '');
  assert.deepEqual([page.status, page.games], ['saved', 'one,not-sent-yet'], 'what it had not sent is not lost');
  assert.equal(page.code, saved, 'no new code: the next one was saved on the phone');
});

test('an answer that never arrives leaves nobody without a code or a way in', async () => {
  const phone = new Machine('phone'), NEXT = PASSWORD + '-2';
  let page = await phone.open('#account');
  phone.loseReplies = true;
  assert.match(await page.register('lost_code'), /Máy chủ chưa trả lời/);
  phone.loseReplies = false;
  assert.equal(page.code, '');
  assert.equal(await page.login('lost_code'), '', 'the account is there');
  const first = page.code;
  assert.match(first, /^\w{4}-/, 'and its code comes with the next sign-in');
  await page.click('cloud-logout');
  phone.loseReplies = true;
  assert.match(await page.recover('lost_code', first, NEXT), /Mật khẩu mới có thể đã được đặt: hãy thử đăng nhập bằng mật khẩu đó trước/);
  phone.loseReplies = false;
  assert.equal(await page.login('lost_code', NEXT), '');
  assert.notEqual(page.code, first);
  const last = page.code;
  await page.click('cloud-logout');
  await page.login('lost_code', NEXT);
  assert.equal(page.code, last, 'saved now: it stays as it is');
});

test('the code stays on the screen: no reload takes it away, also when the page is out of date or signed out elsewhere', async () => {
  const pc = new Machine('PC'), phone = new Machine('phone');
  const page = await pc.open('#account', OLD);
  page.savesCode = false;
  let done = page.register('code_first');
  await idle();
  await page.comeBack();   // The reader went to another app to write the code down.
  assert.deepEqual([page.reloads, page.notice, page.dialog.open], [0, true, true]);
  await page.click('cloud-code-saved');
  await done;
  assert.deepEqual([page.reloads, page.dialog.open], [1, false], 'the newer page comes right after it');
  await page.close();
  const next = await pc.open('#account'), other = await phone.open('#account');
  assert.equal(next.status, 'saved');
  await next.click('cloud-logout');
  next.savesCode = false;
  done = next.register('two_places');
  await idle();
  const shown = next.code;
  await other.login('two_places');
  assert.notEqual(other.code, shown, 'nobody had said that the first one is saved');
  await next.sessionCheck();
  assert.deepEqual([next.status, next.dialog.open], ['expired', true]);
  await next.click('cloud-code-saved');
  await done;
  assert.deepEqual([next.status, next.games, next.run('KEY')], ['expired', '', GUEST], 'the page stays with the guest');
  assert.equal(await next.login('two_places'), '');
  assert.equal(next.code, shown, 'the code that the other machine saved is not replaced');
});

test('a page opened before a deploy keeps work on exercises it does not know', async () => {
  // One account: the PC's old page learns of the phone's sign-in by its 15 s check, so it has not looked for a newer page yet.
  const pc = new Machine('PC'), phone = new Machine('phone');
  let page = await pc.open('#account', OLD);
  await page.register('old_page');
  const other = await phone.open('#account');
  await other.login('old_page');
  await other.solveNewest().wait();
  await page.sessionCheck();
  await page.login('old_page');
  const { revision } = await pc.saved();
  await page.close();
  assert.equal((await pc.saved()).revision, revision, 'carrying it along is not a change');
  page = await pc.open('#home', OLD);
  await page.play('a-game').wait();
  assert.deepEqual([page.status, page.exercises], ['saved', ''], 'what cannot be checked is not counted');
  await page.close();
  page = await pc.open();
  assert.deepEqual([page.status, page.games, page.exercises], ['saved', 'a-game', newest]);
  // Two tabs of one browser, for an account and for a guest.
  for (const name of ['old_tab', null]) {
    const machine = new Machine('PC'), old = await machine.open('#account', OLD);
    if (name) await old.register(name);
    const fresh = await machine.open();
    await fresh.solveNewest().wait();
    await old.play('a-game').wait();
    assert.equal(fresh.exercises, newest, 'the new tab still shows it after taking the old tab\'s copy');
    fresh.run(`state.lineSession=CCLine.create(CCCurriculum.findExercise('${newest}'));save();`);
    await idle();
    await old.play('another').wait();
    await old.close(); await fresh.close();
    page = await machine.open();
    assert.deepEqual([page.games, page.exercises, page.run('state.lineSession?.stage')], ['a-game,another', newest, 'reflect']);
  }
});

test('clearing the learning history on an old page clears what it carries too', async () => {
  const pc = new Machine('PC'), old = await pc.open('#home', OLD), fresh = await pc.open();
  await fresh.solveNewest().wait();
  await old.play('kept').wait();
  await old.click('delete-learning');
  await old.wait();
  const page = await pc.open();
  assert.deepEqual([page.games, page.exercises, fresh.exercises], ['kept', '', '']);
});

test('guest progress never replaces account work that an old page only carries', async () => {
  const pc = new Machine('PC'), phone = new Machine('phone'), page = await pc.open('#account', OLD);
  await page.play('guest').wait();
  await page.register('only_carried');
  const other = await phone.open('#account');
  await other.login('only_carried');
  await other.solveNewest().wait();
  await page.sessionCheck();
  await page.login('only_carried');
  await page.click('cloud-import-guest');
  assert.match(page.document.getElementById('toast').textContent, /Tài khoản đã có tiến độ/);
  assert.equal(page.games, '');
});

test('stars and notes reach the other machine, and merging keeps those of both', async () => {
  const pc = new Machine('PC'), phone = new Machine('phone');
  let page = await pc.open('#account');
  await page.register('stars_notes');
  await page.play('game').click('star', 'first');
  await page.type('game', 'Cả hai máy.').wait();
  pc.online = false;
  await page.click('star', 'on-the-pc');
  await page.type('game', 'Cả hai máy. Thêm ở máy tính.').wait();
  assert.equal(page.status, 'offline');
  const other = await phone.open('#account');
  await other.login('stars_notes');
  assert.equal(other.added, 'first / Cả hai máy.');
  await other.click('star', 'on-the-phone');
  await other.type('game', 'Viết lại ở điện thoại.').wait();
  pc.online = true;
  await page.sessionCheck();
  await page.login('stars_notes');
  assert.equal(page.status, 'conflict');
  await page.click('cloud-merge');
  const both = 'first,on-the-pc,on-the-phone / Cả hai máy. Thêm ở máy tính.\nViết lại ở điện thoại.';
  assert.deepEqual([page.status, page.added], ['saved', both]);
  await page.close();
  page = await phone.open('#account');
  await page.login('stars_notes');
  assert.deepEqual([page.status, page.added], ['saved', both]);
});

test('a page from before the stars, open beside a new one, erases neither stars nor notes', async () => {
  for (const name of ['before_stars', null]) {
    const machine = new Machine('PC'), old = await machine.open('#account', NO_STARS);
    if (name) await old.register(name);
    const fresh = await machine.open();
    await fresh.play('game').click('star', 'kept');
    await fresh.type('game', 'Giữ lại nhé.').wait();
    await old.play('another').wait();
    assert.deepEqual([fresh.status, fresh.games, fresh.added], [name ? 'saved' : 'guest', 'game,another', 'kept / Giữ lại nhé.']);
    // An account has another copy on the server. A guest has not, so the new tab writes the whole progress back at once.
    if (!name) assert.deepEqual(JSON.parse(machine.storage.get(GUEST)).starred.map(s => s.id), ['kept']);
    await old.close(); await fresh.close();
    let page = await machine.open();
    assert.deepEqual([page.games, page.added], ['game,another', 'kept / Giữ lại nhé.']);
    await page.play('next').wait();
    if (name) assert.deepEqual((await machine.saved()).state.starred.map(s => s.id), ['kept'], 'the account has it again after the next change');
    await page.click('star', 'kept');
    await page.close();
    page = await machine.open();
    assert.equal(page.added, ' / Giữ lại nhé.', 'a star that was taken off does not come back');
  }
  // The old page is on another machine, and saves last.
  const pc = new Machine('PC'), phone = new Machine('phone'), page = await pc.open('#account'), old = await phone.open('#account', NO_STARS);
  await page.register('old_elsewhere');
  await page.play('game').click('star', 'kept');
  await page.wait();
  await old.login('old_elsewhere');
  await old.play('phone').wait();
  assert.equal('starred' in (await phone.saved()).state, false);
  await page.sessionCheck();
  await page.login('old_elsewhere');
  assert.deepEqual([page.status, page.games, page.added], ['saved', 'game,phone', 'kept / ']);
});

test('a link to a game ends when any machine deletes the game, not because a machine has not seen the game yet', async () => {
  const pc = new Machine('PC'), phone = new Machine('phone'), visitor = new Machine('visitor'), file = fs.readFileSync(path.join(WEB, 'share-game.js'), 'utf8');
  const page = await pc.open('#account'), opens = async (...ids) => (await Promise.all(ids.map(id => visitor.request(null, '/api/public/games/' + id)))).map(reply => reply.status).join();
  const play = id => page.run(`{const next=XQ.Position.fromFen(XQ.START_FEN).play('h2e2').fen();state.games.push({id:'${id}',title:'${id}',createdAt:Date.now(),mode:'local',player:'w',initialFen:XQ.START_FEN,fen:next,moves:[{move:'h2e2',before:XQ.START_FEN,after:next,side:'w'}],status:{over:true,winner:'w',reason:'Xin thua'},clock:{enabled:false}});save();}`);
  const share = async id => { page.run(`location.hash='#share/${id}'`); await idle(); await page.run(`CCShare.press('create','${id}',{})`); await idle(); return page.document.getElementById('main').innerHTML.match(/\?van=([0-9a-f]{16})</)[1]; };
  await page.register('shares_games'); page.run(file); play('first'); await page.wait(); const first = await share('first'); assert.equal(await opens(first), '200');
  // Shared at once, before the game itself has reached the account; meanwhile the phone saves what it knows.
  play('second'); const second = await share('second'); const other = await phone.open('#account'); await other.login('shares_games'); assert.equal(other.games, 'first');
  await other.type('first', 'Ghi ở điện thoại.').wait(); assert.equal(await phone.progress(), 'first'); assert.equal(await opens(first, second), '200,200', 'the account did not have the second game yet: that is not a deletion');
  // Only the machine that signed in last is signed in. The other one comes back with its game and joins both.
  await page.login('shares_games'); assert.equal(page.status, 'conflict'); await page.click('cloud-merge'); assert.equal(await pc.progress(), 'first,second'); assert.equal(await opens(first, second), '200,200');
  await other.close(); const again = await phone.open('#account'); await again.login('shares_games'); assert.equal(again.games, 'first,second'); await again.click('delete-game', 'first'); assert.match(again.questions.at(-1), /Link chia sẻ ván này, nếu có, cũng tắt/); await again.wait(); assert.equal(await opens(first, second), '404,200');
  await page.login('shares_games'); page.run("location.hash='#share'"); await idle(); const list = page.document.getElementById('main').innerHTML; assert.ok(list.includes(second)); assert.ok(!list.includes(first), 'the other machine reads the list of the server');
  await page.click('delete'); assert.match(page.questions.at(-1), /link chia sẻ ván/); await page.wait(); assert.equal(await opens(second), '404');
});
test('branches of the opening tree walked on two machines become one history with one day', async () => {
  const pc = new Machine('PC'), phone = new Machine('phone');
  let page = await pc.open('#account');
  await page.register('two_trees');
  await page.walk('cannon-main', 3, 9).wait();
  const other = await phone.open('#account');
  await other.login('two_trees');
  assert.equal(other.branches, 'cannon-main 1 -2');
  // On the day of the review both machines walk it, the PC without a connection; each also walks a branch of its own.
  pc.online = false;
  await page.walk('cannon-main', 2, 20).walk('cannon-free', 2, 21).wait();
  await other.walk('cannon-main', 2, 8).walk('screen-main', 1, 8, 'helped').wait();
  assert.deepEqual([page.branches, other.branches], ['cannon-free 1 -1,cannon-main 2 0', 'cannon-main 2 0,screen-main 1 1']);
  pc.online = true;
  await page.sessionCheck();
  await page.login('two_trees');
  assert.equal(page.status, 'conflict');
  await page.click('cloud-merge');
  // The second walk of that day came before the new day of the first: it counts as practice and moves nothing.
  const both = 'cannon-free 1 -1,cannon-main 3 0,screen-main 1 1';
  assert.deepEqual([page.status, page.branches], ['saved', both]);
  await page.close();
  page = await phone.open('#account');
  await page.login('two_trees');
  assert.deepEqual([page.status, page.branches], ['saved', both]);
});

test('a page from before the opening tree keeps the branches, and their days are right again on a new page', async () => {
  for (const name of ['before_tree', null]) {
    const machine = new Machine('PC'), old = await machine.open('#account', NO_TREE);
    if (name) await old.register(name);
    const fresh = await machine.open();
    // Walked twice on one day: the old page would move the day after the second time.
    await fresh.walk('cannon-main', 1, 9).walk('cannon-main', 1, 10).wait();
    assert.equal(fresh.branches, 'cannon-main 2 0');
    await old.play('game').wait();
    assert.equal(old.branches, 'cannon-main 2 1');
    assert.deepEqual([fresh.games, fresh.branches], ['game', 'cannon-main 2 0']);
    await old.close(); await fresh.close();
    const page = await machine.open();
    assert.deepEqual([page.status, page.games, page.branches], [name ? 'saved' : 'guest', 'game', 'cannon-main 2 0']);
  }
});

test('hints opened on one machine go on and are counted on the other, and a page from before them keeps the mark of help', async () => {
  const pc = new Machine('PC'), phone = new Machine('phone'), page = await pc.open('#account');
  await page.register('hints');
  await page.hint().wait();
  const other = await phone.open('#account');
  await other.login('hints');
  assert.equal(other.draftHelp, '[{"n0":1},true,1,true]');
  await other.answer().hint().finish().wait();
  assert.equal(other.help, '[[2,true,2],[2,true,2]]');
  await page.sessionCheck();
  await page.login('hints');
  assert.deepEqual([page.status, page.help], ['saved', other.help]);
  for (const name of ['before_hints', null]) {
    const machine = new Machine('PC'), old = await machine.open('#account', NO_HINTS);
    if (name) await old.register(name);
    const fresh = await machine.open();
    await fresh.hint().wait();
    await old.play('game').wait();
    assert.equal(fresh.draftHelp, '[null,true,null,true]', 'the number is gone, the help is not');
    await fresh.answer().hint().finish().wait();
    await old.play('another').wait();
    await old.close(); await fresh.close();
    const last = await machine.open();
    assert.deepEqual([last.status, last.games, last.help], [name ? 'saved' : 'guest', 'game,another', '[[null,true,2],[null,true,2]]']);
  }
});

test('an old page reloads when the user comes back, after fetching everything; a current page never does', async () => {
  for (const name of [null, 'comes_back']) for (const version of [OLD, CURRENT]) {
    const pc = new Machine('PC'), page = await pc.open('#account', version), request = pc.request.bind(pc), asked = [];
    if (name) await page.register(name + (version === OLD ? '_old' : ''));
    await page.play('one').wait();
    pc.request = (tab, url, options) => { asked.push(url); return request(tab, url, options); };
    await page.comeBack();
    const files = asked.filter(url => !url.startsWith('/'));
    assert.deepEqual([page.reloads, page.notice], version === OLD ? [1, true] : [0, false]);
    assert.deepEqual(files, version === OLD ? [...INDEX.matchAll(/"([\w-]+\.(?:js|css)\?v=[0-9a-f]{8})"/g)].map(([, file]) => file) : []);
    await page.comeBack();
    assert.equal(page.reloads, version === OLD ? 1 : 0, 'given the same old page again, it does not reload at every return');
  }
});

test('an old page never reloads in the middle of something, and then offers a button', async () => {
  const live = "state.games.push({id:'live',title:'live',createdAt:Date.now(),mode:'local',player:'w',initialFen:XQ.START_FEN,fen:XQ.START_FEN,moves:[],status:{over:false},clock:{enabled:false}});save();";
  for (const [what, begin, end] of [['a game', live, 'state.games=[];save()'], ['an online game', 'window.CCOnline={...CCOnline,isLive:()=>true}', 'window.CCOnline={...CCOnline,isLive:()=>false}'],
    ['an analysis', 'analysisTask={route:location.hash,controller:new AbortController()}', 'analysisTask=null'], ['the bot thinking', 'busy=true', 'busy=false'],
    ['a file to import', 'importDraft={}', 'importDraft=null'], ['an opening branch', "location.hash='#tree/cannon-main';CCTree.page('cannon-main');CCTree.press('hint')", "CCTree.press('again')"], ['typed text']]) {
    const page = await new Machine('PC').open('#home', OLD);
    if (begin) page.run(begin); else page.fields = [{ value: 'typed', defaultValue: '' }];
    await page.comeBack();
    assert.deepEqual([page.reloads, page.notice], [0, true], what);
    if (end) page.run(end); else page.fields = [];
    await page.comeBack();
    assert.equal(page.reloads, 1, what + ' is over');
  }
  // A page that is never left asks every ten minutes, and only shows the button.
  const page = await new Machine('PC').open('#home', OLD);
  for (const { run, delay } of page.intervals) if (delay === 600000) run();
  await idle();
  assert.deepEqual([page.reloads, page.notice], [0, true]);
  page.run(live);
  await page.click('cloud-reload');
  assert.deepEqual([page.reloads, page.asked], [1, false], 'the user chose it: no second question, even during a game');
});

test('unsent work goes out before an old page reloads', async () => {
  const pc = new Machine('PC'), page = await pc.open('#account', OLD);
  await page.register('sends_first');
  page.play('just-now');                    // Its 0.7 s pause is still running.
  await page.click('cloud-reload');
  assert.equal(page.reloads, 1);
  assert.equal(await pc.progress(), 'just-now');
});

test('when the session ended elsewhere, an old page says so first and reloads at the sign-in', async () => {
  const pc = new Machine('PC'), phone = new Machine('phone'), page = await pc.open('#account', OLD);
  await page.register('told_first');
  await page.play('one').wait();
  await (await phone.open('#account')).login('told_first');
  await page.comeBack();
  assert.deepEqual([page.status, page.reloads, page.notice], ['expired', 0, true]);
  assert.match(page.document.getElementById('toast').textContent, /Phiên đã kết thúc/);
  assert.equal(await page.login('told_first'), '');
  assert.equal(page.reloads, 1);
  await page.close();
  const next = await pc.open('#account');
  assert.deepEqual([next.status, next.games], ['saved', 'one']);
});

test('an old page goes on as it is when the new one cannot be fetched whole', async () => {
  const pc = new Machine('PC'), page = await pc.open('#home', OLD), request = pc.request.bind(pc);
  const answer = (url, status, text) => (tab, asked, options) => asked.startsWith(url) && !(url === '/' && asked !== '/') ?
    Promise.resolve({ ok: status < 400, status, text: async () => text, arrayBuffer: async () => Buffer.from(text) }) : request(tab, asked, options);
  for (const [what, reply] of [['no network', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['the network fails halfway', (tab, url, options) => url.startsWith('v6-ui.js') ? Promise.reject(new TypeError('Failed to fetch')) : request(tab, url, options)],
    ['the page is refused', answer('/', 502, INDEX)], ['one file is refused', answer('app.js', 502, '')], ['another page answers', answer('/', 200, '<h1>Bảo trì</h1>')]]) {
    pc.request = reply;
    await page.comeBack();
    assert.deepEqual([page.reloads, page.notice], [0, false], what);
  }
  pc.request = request;
  await page.comeBack();
  assert.equal(page.reloads, 1, 'it asks again the next time');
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
