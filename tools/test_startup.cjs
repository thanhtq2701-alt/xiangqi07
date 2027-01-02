/* What opening Cờ Chill costs a slow phone: how much is downloaded, and what runs before the first page shows.
 * Run: node tools/test_startup.cjs */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), zlib = require('node:zlib');
const WEB = path.join(__dirname, '../web'), read = name => fs.readFileSync(path.join(WEB, name), 'utf8'), INDEX = read('index.html');
const tests = [], test = (name, fn) => tests.push({name, fn});
const LOADED = [...INDEX.matchAll(/<(?:script src|link rel="stylesheet" href)="([\w-]+\.(?:js|css))\?v=[0-9a-f]{8}"/g)].map(m => m[1]);
const LATER = [...INDEX.matchAll(/<script type="text\/plain" data-english src="([\w-]+\.js\?v=[0-9a-f]{8})"><\/script>/g)].map(m => m[1]);
const ENGLISH = ['content-en.js', 'i18n-en-ui.js'];

test('the English texts are named in the page with their versions, and a Vietnamese reader does not download them', () => {
  assert.deepEqual(LATER.map(file => file.split('?')[0]).sort(), ENGLISH); for (const file of ENGLISH) assert.ok(!LOADED.includes(file), file);
  assert.ok(INDEX.indexOf('data-english') < INDEX.indexOf('language-start.js'), 'language-start.js looks for them'); assert.ok(LOADED.length > 25);
});
test('the page names the newest release of the changelog', () => {
  const version = INDEX.match(/<meta name="version" content="([^"]+)">/)[1], log = fs.readFileSync(path.join(WEB, '../CHANGELOG.md'), 'utf8');
  assert.match(version, /^20\d\d\.([1-9]|1[0-2])\.[1-9]\d*$/); assert.equal(log.match(/^### (20\d\d\.\S+)/m)[1], version);
});
test('what every visit downloads stays small', () => {
  const size = LOADED.reduce((sum, name) => sum + zlib.gzipSync(read(name).replace(/\r\n/g, '\n'), {level:5}).length, 0);
  assert.ok(size < 335000, `${size} bytes compressed. Load what is new only when it is needed, or raise this limit knowingly.`);
  // Every visit gets these four as well, but only after the page has loaded.
  for (const name of ['usage.js', 'content-status.js', 'hints.js', 'guest-bot.js']) { const after = zlib.gzipSync(read(name).replace(/\r\n/g, '\n'), {level:5}).length; assert.ok(!LOADED.includes(name) && after < 5000, `${name}: ${after} bytes after the page`); }
});
test('no chess is calculated while the lessons and exercises load', () => {
  const box = {}; box.window = box; box.globalThis = box; const sandbox = vm.createContext(box); let moves = 0;
  vm.runInContext(read('xiangqi.js'), sandbox); const play = box.XQ.Position.prototype.play, legal = box.XQ.Position.prototype.legalMoves;
  box.XQ.Position.prototype.play = function (...args) { moves++; return play.apply(this, args); }; box.XQ.Position.prototype.legalMoves = function (...args) { moves++; return legal.apply(this, args); };
  for (const name of ['game-tools.js', 'piece-guide.js', 'fixtures.js', 'learning.js', 'experience.js', 'curriculum-pack.js', 'curriculum.js', 'line-practice.js', 'lesson-steps.js', 'next-practice.js', 'content-status.js', 'hints.js', 'model-games-data.js', 'model-games.js', 'opening-tree-data.js', 'opening-tree.js']) vm.runInContext(read(name), sandbox, {filename:name});
  assert.equal(moves, 0); assert.equal(box.CCCurriculum.validate(), true); assert.ok(moves > 0, 'the lessons are still checked, here');
});
test('the positions of the opening lessons are the ones that their moves reach', () => {
  const XQ = require('../web/xiangqi.js'), {lessons} = require('../web/curriculum.js');
  const line = ['h2e2','h9g7','h0g2','i9h9','i0h0','b9c7','c3c4','g6g5','h0h6','h7i7'], fens = [XQ.START_FEN]; let pos = XQ.Position.fromFen(XQ.START_FEN);
  for (const move of line) { pos = pos.play(move); fens.push(pos.fen()); }
  const at = id => lessons.find(lesson => lesson.id === id).sections.map(section => fens.indexOf(section.fen));
  assert.deepEqual(at('opening-central-cannon'), [0, 2, 1, 2, 4, 6, 8]); assert.deepEqual(at('opening-screen-horses'), [0, 2, 4, 6, 8]);
  for (const id of ['opening-central-cannon', 'opening-screen-horses']) for (const {fen, moves} of lessons.find(lesson => lesson.id === id).sections) if (moves[0] === line[fens.indexOf(fen)]) assert.deepEqual([...moves], line.slice(fens.indexOf(fen), fens.indexOf(fen) + 2));
});
test('a page that opens in English asks for the English texts at once, a Vietnamese one does not', () => {
  const open = search => {
    const asked = [], page = {lang:'vi', classList:{add() {}, remove() {}}};
    const document = {documentElement:page, querySelectorAll:selector => selector === 'script[data-english]' ? LATER.map(src => ({getAttribute:() => src})) : [], createElement:() => ({}), head:{appendChild:link => asked.push({...link})}};
    vm.runInNewContext(read('language-start.js'), {window:{document, location:{search}, setTimeout() {}, localStorage:{getItem:() => null}}, URLSearchParams}); return asked;
  };
  assert.deepEqual(open(''), []); assert.deepEqual(open('?lang=en'), LATER.map(href => ({rel:'preload', as:'script', fetchPriority:'low', href})));
});
test('a file that the page asked for early does not look like a new version of Cờ Chill', () => {
  const source = read('v5-ui.js').match(/const fileList=.*;/)[0], list = vm.runInNewContext(`${source} fileList`), head = INDEX.slice(0, INDEX.indexOf('</head>'));
  assert.equal(list(head + LATER.map(file => `<link rel="preload" as="script" href="${file}">`).join('')).join(), list(INDEX).join()); assert.equal(list(INDEX).length, LOADED.length + LATER.length + 6, 'every file of a visit, the English texts, the model games, the pages of shared games, the daily counts, how far exercises were checked, the hints and the opponent on this device: a new version of any of them counts');
});

let passed = 0;
for (const {name, fn} of tests) { try { fn(); passed++; } catch (error) { console.error('FAIL ' + name + '\n' + (error.stack || error)); process.exitCode = 1; } }
console.log(`${passed}/${tests.length} startup tests passed`);
