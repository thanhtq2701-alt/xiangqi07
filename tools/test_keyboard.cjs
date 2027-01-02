'use strict';
// The page is rebuilt on every change: the keyboard stays where it was, a board is one Tab stop, and what changed is said.
// Also the first screen of an English reader (language-start.js). Real browsers and screen readers are checked separately.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Keyboard = require('../web/keyboard.js');
const source = name => fs.readFileSync(path.join(__dirname, '../web', name), 'utf8');
const tests = []; const test = (name, fn) => tests.push({name, fn});

// A small page: only the selectors that keyboard.js uses.
class Item {
  constructor(tag, attributes = {}, ...inside) {
    Object.assign(this, {tagName:tag.toUpperCase(), attributes:{...attributes}, parent:null, offsetParent:{}, disabled:'disabled' in attributes}); this.inside = [];
    for (const child of inside) { this.inside.push(child); if (child instanceof Item) child.parent = this; }
    this.classList = {contains:name => (this.attributes.class || '').split(' ').includes(name)};
  }
  get children() { return this.inside.filter(child => child instanceof Item); }
  get textContent() { return this.inside.map(child => child instanceof Item ? child.textContent : child).join(''); }
  set textContent(text) { this.inside = [text]; }
  get dataset() { return Object.fromEntries(Object.entries(this.attributes).filter(([name]) => name.startsWith('data-')).map(([name, value]) => [name.slice(5), value])); }
  getAttribute(name) { return this.attributes[name] ?? null; } setAttribute(name, value) { this.attributes[name] = String(value); } hasAttribute(name) { return name in this.attributes; }
  getAttributeNames() { return Object.keys(this.attributes); }
  one(simple) {
    return (simple.match(/:not\([^)]*\)|:nth-child\(\d+\)|\[[^\]]+\]|[#.]?[\w-]+/g) || []).every(part => {
      if (part.startsWith(':not')) return part === ':not(:disabled)' ? !this.disabled : !this.one(part.slice(5, -1));
      if (part.startsWith(':nth')) return this.parent.children.indexOf(this) === +part.match(/\d+/)[0] - 1;
      if (part[0] === '[') { const [, name, value] = part.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/); return name in this.attributes && (value === undefined || this.attributes[name] === value); }
      return part[0] === '#' ? this.attributes.id === part.slice(1) : part[0] === '.' ? this.classList.contains(part.slice(1)) : this.tagName === part.toUpperCase();
    });
  }
  matches(selector) {
    return selector.split(',').some(choice => {
      const steps = choice.trim().split(/\s+/); let item = this; if (!item.one(steps.pop())) return false;
      while (steps.length) { const direct = steps.at(-1) === '>'; if (direct) steps.pop(); const want = steps.pop(); item = item.parent; if (!direct) while (item && !item.one(want)) item = item.parent; if (!item || !item.one(want)) return false; }
      return true;
    });
  }
  closest(selector) { let item = this; while (item && !item.matches(selector)) item = item.parent; return item; }
  querySelectorAll(selector) { return this.children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  focus() { this.top().focused(this); }
  top() { let item = this; while (item.parent) item = item.parent; return item; }
}
const el = (tag, attributes, ...inside) => new Item(tag, attributes, ...inside), chip = (value, more = {}) => el('button', {'data-action':'choose', 'data-value':value, ...more}, value);
const board = ({can = true, said = '', chosen = null, flip = 0} = {}) => el('div', {class:'board-shell'}, el('div', {class:'board', 'data-flip':String(flip)},
  ...['e9', 'a5', 'b2', 'e2', 'e0'].map(name => el('button', {class:'board-square' + (chosen === name ? ' selected' : ''), 'data-square':name, ...(can ? {} : {disabled:''})}))),
  el('div', {class:'board-caption'}, el('span', {}, 'Đỏ ở dưới'), ...(chosen ? [el('span', {}, el('b', {}, 'Pháo'), ' đi thẳng')] : said ? [el('span', {}, said)] : [])));

/** Shows pages one after another, as the app does: every draw throws the old elements away. */
function browser(first) {
  const main = el('main', {id:'main', tabindex:'-1'}), tabs = el('nav', {id:'page-tabs'}), said = el('div', {id:'said'}), body = el('body', {}, tabs, main, said), listeners = {};
  let next = first; const document = {body, activeElement:body, documentElement:{lang:'vi'}, getElementById:id => body.querySelector('#' + id), querySelector:selector => body.querySelector(selector),
    addEventListener:(type, listener) => { listeners[type] = listener; }};
  body.focused = item => { if (item.disabled) return; document.activeElement = item; listeners.focusin?.({target:item}); };
  // Like innerHTML: the old elements leave the page, and a focused one takes the focus with it.
  const clock = {now:1000, timers:[]}, sandbox = {document, location:{hash:'#game/1'}, Date:class extends Date { static now() { return clock.now; } },
    setTimeout:(run, wait) => clock.timers.push({run, at:clock.now + wait}), clearTimeout:id => { if (id) clock.timers[id - 1] = null; }, render() {
    for (const item of main.inside) item.parent = null;
    main.inside = next; for (const item of next) item.parent = main;
    if (document.activeElement.top() !== body) document.activeElement = body;
  }};
  vm.createContext(sandbox); vm.runInContext(source('keyboard.js'), sandbox); vm.runInContext('render()', sandbox);
  return {main, document, location:sandbox.location, said:() => said.textContent, stops:() => main.querySelectorAll('[data-square]').filter(item => item.getAttribute('tabindex') === '0').map(item => item.dataset.square),
    draw(...page) { next = page; vm.runInContext('render()', sandbox); return document.activeElement; }, focus:selector => main.querySelector(selector).focus(), at:() => document.activeElement,
    // The mouse or a finger on a control of the page, and time going by.
    down:selector => listeners.pointerdown({target:main.querySelector(selector)}), up:(type = 'pointerup') => listeners[type]({}),
    wait(ms) { clock.now += ms; for (const [i, timer] of clock.timers.entries()) if (timer && timer.at <= clock.now) { clock.timers[i] = null; timer.run(); } }};
}

test('the keyboard stays on the pressed control when the page is built again', () => {
  const page = browser([chip('Đỏ'), chip('Đen')]); page.focus('[data-value="Đen"]');
  const old = page.at(), now = page.draw(chip('Đỏ'), chip('Đen', {'aria-pressed':'true'}));
  assert.notEqual(now, old); assert.equal(now.getAttribute('data-value'), 'Đen');
});
test('the second of two equal controls stays the second; a switch is found again after its value turned over', () => {
  const star = (id, on) => el('button', {'data-action':'star', 'data-id':id, 'data-value':on ? 'off' : 'on'}), more = () => el('button', {'data-action':'more'}, 'Xem');
  const page = browser([more(), more(), star('x', false), star('y', false)]); page.main.querySelectorAll('[data-action="more"]')[1].focus();
  page.draw(more(), more(), star('x', false), star('y', false)); assert.equal(page.at(), page.main.querySelectorAll('[data-action="more"]')[1]);
  page.focus('[data-id="y"]'); page.draw(more(), more(), star('x', false), star('y', true)); assert.equal(page.at().getAttribute('data-id'), 'y');
});
test('when the control is gone the keyboard goes to the new card, else to the page, never to nothing', () => {
  const page = browser([chip('Đỏ')]); page.focus('button');
  assert.equal(page.draw(el('div', {class:'step-card'}, el('h2', {}, 'Bước 2'))).getAttribute('class'), 'step-card');
  assert.equal(page.draw(el('div', {class:'step-card'}, el('h2', {}, 'Bước 3'))).getAttribute('class'), 'step-card', 'and stays with the card of the step after');
  assert.equal(page.draw(el('p', {}, 'Hết')).getAttribute('id'), 'main');
});
test('nobody is moved who was not on the page, who is typing, or who went to another page', () => {
  const page = browser([chip('Đỏ')]); assert.equal(page.draw(chip('Đỏ')), page.document.body);
  const field = () => el('input', {type:'text', name:'fen'}); page.draw(field()); page.focus('input'); assert.equal(page.draw(field()), page.document.body, 'a typed field is left to the page');
  page.draw(chip('Đỏ')); page.focus('button'); page.location.hash = '#home'; assert.equal(page.draw(chip('Đỏ')), page.document.body, 'guardedNavigation decides'); assert.equal(page.said(), '');
});
test('while the engine thinks the keyboard waits on the board, then returns to its square', () => {
  const page = browser([board()]); page.focus('[data-square="e2"]');
  assert.equal(page.draw(board({can:false})).getAttribute('class'), 'board'); assert.equal(page.draw(board({can:false})).getAttribute('class'), 'board');
  assert.equal(page.draw(board({said:'Máy đi Mã.'})).dataset.square, 'e2');
  page.draw(board({can:false})); page.draw(board({can:false}), chip('Đầu hàng')); page.focus('[data-action="choose"]');
  assert.equal(page.draw(board(), chip('Đầu hàng')).getAttribute('data-value'), 'Đầu hàng', 'someone who went on is not pulled back');
});
test('a press is never lost: a redraw in the middle of it waits for the release, and not for ever', () => {
  const link = more => el('a', {href:'#share/1', ...more}, el('span', {}, 'Chia sẻ')), page = browser([link()]), here = () => page.main.querySelector('a').getAttribute('class');
  page.down('span'); page.draw(link({class:'new'})); assert.equal(here(), null, 'the pressed link stays, so that the browser still knows the click');
  page.up(); assert.equal(here(), null, 'the click comes right after the release'); page.wait(40); assert.equal(here(), 'new', 'and then the page is drawn');
  // The click itself draws the page: nothing is left to do afterwards.
  page.down('a'); page.draw(link({class:'late'})); page.up(); page.draw(link({class:'own'})); page.draw(link({class:'after'})); assert.equal(here(), 'after'); page.main.inside[0].attributes.class = 'kept'; page.wait(5000); assert.equal(here(), 'kept');
  // A scroll that starts on a button, a release that nobody hears of, and a press beside every control.
  page.down('a'); page.draw(link({class:'scrolled'})); page.up('pointercancel'); page.wait(40); assert.equal(here(), 'scrolled');
  page.down('a'); page.draw(link({class:'forgotten'})); page.wait(2900); assert.equal(here(), 'scrolled'); page.wait(200); assert.equal(here(), 'forgotten', 'three seconds at most');
  page.draw(link(), el('p', {id:'text'}, 'Chữ')); page.down('#text'); page.draw(link({class:'free'})); assert.equal(here(), 'free', 'only controls can lose a click');
});
test('a board is one Tab stop: the General below, the chosen piece, or where the reader was', () => {
  const page = browser([board()]); assert.deepEqual(page.stops(), ['e0']);
  page.draw(board({flip:1})); assert.deepEqual(page.stops(), ['e9']); page.draw(board({chosen:'b2'})); assert.deepEqual(page.stops(), ['b2']);
  page.focus('[data-square="a5"]'); assert.deepEqual(page.stops(), ['a5'], 'walking with the arrow keys takes the stop along');
  page.document.activeElement = page.document.body; page.draw(board({chosen:'b2'})); assert.deepEqual(page.stops(), ['a5']);
  assert.equal(page.main.querySelector('.board').getAttribute('aria-describedby'), 'board-help');
});
test('the engine\'s move, the turn and the result are said once, in the words of the page', () => {
  const turn = text => el('div', {class:'game-panel'}, el('h2', {}, text)), page = browser([board(), turn('Đỏ đến lượt')]);
  assert.equal(page.said(), '', 'a new page says nothing by itself');
  page.draw(board({can:false, said:'Bạn đi Pháo.'}), turn('Đen đến lượt')); assert.equal(page.said(), 'Bạn đi Pháo. Đen đến lượt');
  page.draw(board({said:'Máy dùng Pháo ăn Mã.'}), turn('Đỏ đến lượt · bị chiếu')); assert.equal(page.said(), 'Máy dùng Pháo ăn Mã. Đỏ đến lượt · bị chiếu');
  const before = page.said(); page.draw(board({said:'Máy dùng Pháo ăn Mã.', chosen:'b2'}), turn('Đỏ đến lượt · bị chiếu')); page.draw(board({said:'Máy dùng Pháo ăn Mã.'}), turn('Đỏ đến lượt · bị chiếu'));
  assert.equal(page.said(), before, 'choosing a piece and letting it go is not news');
  page.draw(board({said:'Máy đi Xe.'}), turn('Đỏ đến lượt · bị chiếu')); page.draw(board({can:false, said:'Bạn đi Tướng.'}), turn('Đen đến lượt')); page.draw(el('section', {class:'game-result'}, el('h2', {}, 'Bạn thua ván này')), board({can:false, said:'Máy đi Xe và chiếu hết.'}));
  assert.equal(page.said(), 'Máy đi Xe và chiếu hết. Bạn thua ván này');
});
test('another language is not news, and equal words twice in a row still are', () => {
  assert.equal(Keyboard.changes({language:'vi', board:'Máy đi Mã.'}, {language:'en', board:'The engine moves a Horse.'}), ''); assert.equal(Keyboard.changes(null, {language:'vi', board:'x'}), '');
  assert.equal(Keyboard.changes({language:'vi'}, {language:'vi', turn:'Đến lượt bạn', status:'Đến lượt bạn'}), 'Đến lượt bạn', 'one sentence shown twice is said once');
  const status = text => el('p', {role:'status'}, text), page = browser([status('')]); page.draw(status('Chưa đúng.')); const first = page.said(); page.draw(status('')); page.draw(status('Chưa đúng.'));
  assert.notEqual(page.said(), first); assert.equal(page.said().trim(), first.trim());
});

// ---- The first English screen (language-start.js) ----
function start({search = '', stored = {}, broken = false, first = false, hash = ''}) {
  const marks = new Set(), timers = [], root = {lang:'vi', classList:{add:name => marks.add(name), remove:name => marks.delete(name)}};
  const window = {document:{documentElement:root}, location:{search, hash}, setTimeout:(run, wait) => timers.push({run, wait}), get localStorage() { if (broken) throw new Error('blocked'); if (first) return {length:0, getItem:() => null}; return Object.defineProperty({...Object.fromEntries(Object.entries(stored).map(([name, value]) => ['co-chill-interface-language-v6:' + name, value])), other:'x', length:1}, 'getItem', {value(key) { return this[key] ?? null; }}); }};
  vm.runInNewContext(source('language-start.js'), {window, URLSearchParams}); return {lang:root.lang, waiting:() => marks.has('opening-en'), bare:() => marks.has('v6-entry-active'), timers};
}
test('an English reader gets no Vietnamese first screen: from the link, the guest\'s choice, or the accounts used here', () => {
  for (const [name, setup, english] of [['nothing known', {}, false], ['link', {search:'?lang=en'}, true], ['link wins', {search:'?lang=vi', stored:{guest:'en'}}, false], ['guest', {stored:{guest:'en', 'account:a':'vi'}}, true], ['guest reads Vietnamese', {stored:{guest:'vi', 'account:a':'en'}}, false], ['the only account', {stored:{'account:a':'en'}}, true], ['two accounts, two languages', {stored:{'account:a':'en', 'account:b':'vi'}}, false], ['unknown link', {search:'?lang=fr', stored:{guest:'en'}}, true], ['storage blocked', {broken:true}, false], ['storage blocked, link', {broken:true, search:'?lang=en'}, true]]) {
    const page = start(setup); assert.equal(page.waiting(), english, name); assert.equal(page.lang, english ? 'en' : 'vi', name);
  }
  const page = start({search:'?lang=en'}); assert.ok(page.timers[0].wait <= 10000); page.timers[0].run(); assert.equal(page.waiting(), false, 'the page appears even when a script never arrives');
});
test('a first visit opens without menus, and gets them back when a script never arrives', () => {
  const page = start({first:true}); assert.equal(page.bare(), true); assert.equal(page.timers.length, 1); assert.ok(page.timers[0].wait <= 10000); page.timers[0].run(); assert.equal(page.bare(), false);
  for (const setup of [{}, {first:true, hash:'#van/abc'}, {broken:true}]) assert.equal(start(setup).bare(), false, JSON.stringify(setup));
  const english = start({first:true, search:'?lang=en'}); english.timers[0].run(); assert.deepEqual([english.bare(), english.waiting()], [false, false]);
});
test('index.html runs it before the page is drawn, and keyboard.js after every other layer', () => {
  const html = source('index.html'), scripts = [...html.matchAll(/<script src="([\w-]+\.js)[^"]*"( defer)?/g)];
  assert.equal(scripts[0][1], 'language-start.js'); assert.equal(scripts[0][2], undefined, 'it does not wait'); assert.equal(scripts.at(-1)[1], 'keyboard.js');
  assert.match(html, /<div id="said" class="sr-only" aria-live="polite"><\/div>/); assert.ok(html.indexOf('id="said"') > html.indexOf('</main>'), 'outside the part that is rebuilt');
});

let passed = 0;
for (const {name, fn} of tests) { try { fn(); passed++; console.log('PASS ' + name); } catch (error) { console.error('FAIL ' + name); console.error(error); process.exitCode = 1; } }
console.log(`${passed}/${tests.length} keyboard tests passed`);
