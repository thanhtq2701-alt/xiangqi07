/* Drives an installed Chrome, Chromium or Edge through its own debugging port: no downloaded dependencies.
 * Used by tools/test_browser.cjs, which loads this file. Clicks are real mouse events at the middle of an element, so a button that is
 * covered or off the screen is found out. */
'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawn } = require('node:child_process');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const ANSWER = 90000;   // a browser that says nothing for so long is stuck; the waits of a test are much shorter

/** The browser to use: CO_CHILL_BROWSER, or the first one found in the usual places. Null when there is none. */
function findBrowser(env = process.env) {
  if (env.CO_CHILL_BROWSER) return env.CO_CHILL_BROWSER;
  const folders = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean);
  const places = process.platform === 'win32' ? ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe'].flatMap(name => folders.map(folder => path.join(folder, name)))
    : process.platform === 'darwin' ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
    : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'].flatMap(name => (env.PATH || '').split(':').map(folder => path.join(folder, name)));
  return places.find(place => fs.existsSync(place)) || null;
}

class Browser {
  /** A busy computer sometimes leaves a new browser hanging, so one more try is allowed. */
  static async start(file) { try { return await Browser.launch(file); } catch (error) { console.log(`${error.message.split('\n')[0]} Trying once more.`); return Browser.launch(file); } }
  static async launch(file) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'co-chill-browser-'));
    // Its own empty profile: the user's bookmarks, sign-ins and open windows are not touched.
    const flags = ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + folder, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--disable-component-update',
      '--disable-sync', '--mute-audio', '--lang=vi', ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : []), 'about:blank'];
    const child = spawn(file, flags, {stdio:['ignore', 'ignore', 'pipe']}), closed = new Promise(resolve => child.once('close', resolve));
    const clean = () => fs.rmSync(folder, {recursive:true, force:true, maxRetries:10, retryDelay:200}); process.once('exit', () => child.kill());
    let said = '';
    const address = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('The browser did not start. ' + said.slice(-500))), 30000);
      child.once('error', reject); child.once('exit', code => reject(new Error(`The browser stopped with code ${code}: ${said.slice(-500)}`)));
      child.stderr.on('data', chunk => { said += chunk; const found = said.match(/ws:\/\/\S+/); if (found) { clearTimeout(timer); resolve(found[0]); } });
    }).catch(async error => { child.kill(); if (child.pid) await closed; clean(); throw error; });
    const browser = new Browser(); Object.assign(browser, {clean, child, closed, next:0, waiting:new Map(), pages:new Map(), socket:new WebSocket(address)});
    await new Promise((resolve, reject) => { browser.socket.onopen = resolve; browser.socket.onerror = () => reject(new Error('No connection to the browser')); });
    browser.socket.onmessage = event => browser.hear(JSON.parse(event.data));
    browser.socket.onclose = ({code, reason}) => browser.leave(`the connection closed with code ${code}${reason ? ` (${reason})` : ''}`);
    return browser;
  }
  /** The browser is gone. Everything that waits for an answer hears so now, instead of waiting for ever. */
  leave(why) {
    if (this.lost || this.ending) return;
    this.lost = new Error('The browser went away: ' + why);
    for (const {reject} of this.waiting.values()) reject(this.lost); this.waiting.clear();
  }
  hear({id, result, error, method, params, sessionId}) {
    if (!id) return this.pages.get(sessionId)?.hear(method, params);
    const asked = this.waiting.get(id); if (!asked) return;   // its time was up
    const {resolve, reject, name} = asked; this.waiting.delete(id);
    if (error) reject(new Error(`${name}: ${error.message}`)); else resolve(result);
  }
  send(name, params = {}, sessionId) {
    if (this.lost) return Promise.reject(this.lost);
    const id = ++this.next; this.socket.send(JSON.stringify({id, method:name, params, sessionId}));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { if (this.waiting.has(id)) this.leave(`${name} got no answer in ${ANSWER / 1000} s`); }, ANSWER), over = end => value => { clearTimeout(timer); end(value); }; timer.unref();
      this.waiting.set(id, {resolve:over(resolve), reject:over(reject), name});
    });
  }
  /** Another computer or phone: storage and cookies of its own. */
  async person() { const {browserContextId} = await this.send('Target.createBrowserContext'); return browserContextId; }
  async page(url, {person, width = 390, height = 844} = {}) {
    const {targetId} = await this.send('Target.createTarget', {url:'about:blank', browserContextId:person}), {sessionId} = await this.send('Target.attachToTarget', {targetId, flatten:true});
    const page = new Page(this, sessionId, targetId); this.pages.set(sessionId, page);
    for (const domain of ['Page', 'Runtime', 'Log', 'Network']) await page.send(domain + '.enable');
    await page.send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor:1, mobile:false});
    await page.open(url); return page;
  }
  async stop() {
    this.ending = true; if (this.lost) this.child.kill(); else this.send('Browser.close').catch(() => {}); await Promise.race([this.closed, sleep(5000)]); this.child.kill(); await this.closed;
    this.clean();
  }
}

class Page {
  /** expected: errors that belong to what a test does, such as a lost connection. */
  constructor(browser, sessionId, targetId) { Object.assign(this, {browser, sessionId, targetId, errors:[], dialogs:[], expected:null}); }
  send(name, params) { return this.browser.send(name, params, this.sessionId); }
  hear(method, params) {
    if (method === 'Runtime.exceptionThrown') this.errors.push(params.exceptionDetails.exception?.description || params.exceptionDetails.text);
    if (method === 'Log.entryAdded' && params.entry.level === 'error' && !this.expected?.test(params.entry.text + ' ' + params.entry.url)) this.errors.push(params.entry.text + ' ' + (params.entry.url || ''));
    if (method === 'Page.javascriptDialogOpening') { this.dialogs.push(params.message); this.send('Page.handleJavaScriptDialog', {accept:true, promptText:params.defaultPrompt}).catch(() => {}); }
  }
  async open(url) { await this.send('Page.navigate', {url}); await this.until("document.readyState === 'complete' && !document.querySelector('main')?.textContent.includes('Đang mở Cờ Chill')", 'the page to open'); }
  async reload() { await this.run('window.__old = true'); await this.send('Page.reload'); await this.until("!window.__old && document.readyState === 'complete' && !document.querySelector('main')?.textContent.includes('Đang mở Cờ Chill')", 'the page to open again'); }
  async run(expression) {
    const {result, exceptionDetails} = await this.send('Runtime.evaluate', {expression, returnByValue:true, awaitPromise:true});
    if (exceptionDetails) throw new Error((exceptionDetails.exception?.description || exceptionDetails.text) + '\n  in ' + expression.slice(0, 200));
    return result.value;
  }
  /** Waits for something to become true; never a fixed pause. */
  async until(expression, what = expression, seconds = 30) {
    const end = Date.now() + seconds * 1000;
    for (;;) {
      const value = await this.run(expression).catch(error => { if (!this.browser.lost && /context|navigat/i.test(error.message)) return null; throw error; });   // the page is just changing
      if (value) return value;
      if (Date.now() > end) throw new Error(`Waited ${seconds} s for ${what}.`);
      await sleep(40);
    }
  }
  /** Finds what a person would: a CSS selector, or the words on a button or link. */
  static find(target) {
    return target.startsWith('text=') ? `[...document.querySelectorAll('button,a,summary,label')].find(e => e.getClientRects().length && e.innerText.replace(/\\s+/g, ' ').trim().includes(${JSON.stringify(target.slice(5))}))`
      : `[...document.querySelectorAll(${JSON.stringify(target)})].find(e => e.getClientRects().length)`;
  }
  /** `held` runs between press and release. */
  async click(target, held) {
    // Pressed only when it has stayed in one place for a moment: a line that appears above it would move it away from under the mouse.
    const spot = await this.until(`(async () => { const find = () => ${Page.find(target)}, place = e => { const r = e.getBoundingClientRect(); return {x:r.left + r.width / 2, y:r.top + r.height / 2}; };
      const e = find(); if (!e || e.disabled) return null; e.scrollIntoView({block:'center', behavior:'instant'}); const before = place(e); await new Promise(resolve => setTimeout(resolve, 60));
      const {x, y} = place(e); if (find() !== e || e.disabled || x !== before.x || y !== before.y) return null; const top = document.elementFromPoint(x, y);
      return {x, y, over:top === e || e.contains(top) || top?.closest('label,button,a') === e ? null : (top?.outerHTML || 'nothing').slice(0, 160)}; })()`, `“${target}” to be there`);
    if (spot.over) throw new Error(`“${target}” is covered by ${spot.over}`);
    const mouse = type => this.send('Input.dispatchMouseEvent', {type, x:spot.x, y:spot.y, button:'left', clickCount:1});
    await mouse('mousePressed'); if (held) await held(); await mouse('mouseReleased');
  }
  async type(target, text) { await this.click(target); await this.send('Input.insertText', {text}); }
  text(selector = 'main') { return this.run(`document.querySelector(${JSON.stringify(selector)})?.innerText || ''`); }
  /** Cuts or restores the connection. The browser answers before the change has taken effect, so a real request has to agree first. */
  async offline(offline) {
    await this.send('Network.emulateNetworkConditions', {offline, latency:0, downloadThroughput:-1, uploadThroughput:-1});
    await this.until(`fetch('/index.html', {method:'HEAD', cache:'no-store'}).then(() => ${!offline}, () => ${offline})`, offline ? 'the connection to be cut' : 'the connection to be back');
  }
  close() { this.browser.pages.delete(this.sessionId); return this.browser.send('Target.closeTarget', {targetId:this.targetId}); }
}

module.exports = {Browser, findBrowser, sleep};
