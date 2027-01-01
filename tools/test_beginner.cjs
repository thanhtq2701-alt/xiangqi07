'use strict';
// First steps for newcomers (web/piece-guide.js, web/beginner-ui.js): the pictures and small tasks must agree with the
// rules, the example on the first screen must be a real mistake, and what a newcomer is told to do next must exist.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const XQ = require('../web/xiangqi.js');
const Pieces = require('../web/piece-guide.js');
const Steps = require('../web/lesson-steps.js');
const Engine = require('../web/engine-client.js');
const Review = require('../web/local-review.js');
const Beginner = require('../web/beginner-ui.js');
const Cloud = require('../web/cloud-client.js');
const CC = {...require('../web/learning.js'), ...require('../web/experience.js'), ...require('../web/game-tools.js')};
const tests = []; const test = (name, fn) => tests.push({name, fn});
const board = fen => XQ.Position.fromFen(fen).board;
const at = (fen, square) => board(fen)[XQ.index(square)];
// The same position, Red to move, with other pieces on some points.
function change(fen, points) {
  const cells = board(fen).slice(); for (const [square, piece] of Object.entries(points)) cells[XQ.index(square)] = piece;
  return new XQ.Position(cells, 'w').fen();
}
const allExamples = Pieces.ORDER.flatMap(kind => Pieces.EXAMPLES[kind].map(example => ({kind, ...example})));

test('each of the seven pieces has a name, its rules, two characters and its own picture', () => {
  assert.deepEqual([...Pieces.ORDER].sort(), ['a', 'c', 'e', 'h', 'k', 'p', 'r']);
  const pictures = new Set(), names = new Set();
  for (const kind of Pieces.ORDER) {
    const info = Pieces.PIECES[kind];
    for (const field of ['name', 'short', 'move', 'block', 'han']) assert.ok(info[field]?.length > 1, kind + ' ' + field);
    assert.notEqual(Pieces.HAN[kind], Pieces.HAN[kind.toUpperCase()], 'Red and Black use different characters');
    names.add(info.name); pictures.add(Pieces.picture(kind, 'han'));
    assert.equal(Pieces.face(kind, 'han'), Pieces.HAN[kind]); assert.match(Pieces.face(kind, 'vi'), new RegExp(`^${Pieces.HAN[kind]}<.*>${info.name}<`)); assert.match(Pieces.face(kind, 'vi', true), new RegExp(`>${Pieces.LETTERS[kind]}<`));
    assert.match(Pieces.picture(kind.toUpperCase(), 'han'), new RegExp(`aria-label="${info.name} Đỏ"`));
  }
  assert.deepEqual([names.size, pictures.size], [7, 7]);
});
test('every example picture agrees with the rules: the number of points, and what blocks the piece', () => {
  // How many points each picture shows, counted by hand from the text under it.
  const expected = {k:[4, 1], r:[13], c:[12], h:[8, 6], p:[1, 3], a:[4], e:[4, 3]};
  for (const kind of Pieces.ORDER) assert.deepEqual(Pieces.EXAMPLES[kind].map(({fen, from}) => Pieces.reach(fen, from).length), expected[kind], kind);
  for (const {kind, fen, from, blocked = [], cause = [], view, note} of allExamples) {
    assert.equal(at(fen, from), kind.toUpperCase(), note);
    const reach = Pieces.reach(fen, from);
    for (const square of blocked) assert.ok(!reach.includes(square), `${note} ${square}`);
    for (const square of cause) assert.notEqual(at(fen, square), '.', `${note} ${square}`);
    for (const square of [from, ...blocked, ...cause, ...reach]) {
      const i = XQ.index(square), x = i % 9, y = Math.floor(i / 9);
      assert.ok(x >= view[0] && x < view[0] + view[2] && y >= view[1] && y < view[1] + view[3], `${note}: ${square} is outside the picture`);
    }
  }
  // Take away what stands in the way, and the crossed points open up.
  for (const [kind, i] of [['h', 1], ['e', 1]]) {
    const {fen, from, blocked, cause} = Pieces.EXAMPLES[kind][i], open = Pieces.reach(change(fen, {[cause[0]]:'.'}), from);
    for (const square of blocked) assert.ok(open.includes(square), `${kind} ${square}`);
  }
  // Without the Black General on that file the Red one may step onto it.
  const facing = Pieces.EXAMPLES.k[1];
  assert.ok(Pieces.reach(change(facing.fen, {[facing.cause[0]]:'.', f8:'k'}), facing.from).includes(facing.blocked[0]));
  assert.ok(XQ.Position.fromFen(facing.fen).targets(XQ.index(facing.from)).includes(XQ.index(facing.blocked[0])), 'only the two Generals facing each other forbids this step');
  // The Cannon: one piece in between takes, none or two do not.
  const cannon = Pieces.EXAMPLES.c[0];
  assert.ok(Pieces.reach(cannon.fen, cannon.from).includes('e7'), 'the Horse behind one screen can be taken');
  assert.ok(Pieces.reach(change(cannon.fen, {c2:'H'}), cannon.from).includes(cannon.blocked[0]), 'a screen makes the Chariot a target');
  assert.ok(!Pieces.reach(change(cannon.fen, {e6:'h'}), cannon.from).includes('e7'), 'two pieces in between protect the Horse');
});
test('a picture has a dot or a ring at every point the rules allow, and nowhere else', () => {
  for (const example of allExamples) {
    const reach = Pieces.reach(example.fen, example.from), svg = Pieces.diagram(example, 'han');
    const place = (name, square) => { const i = XQ.index(square); return svg.includes(`<circle class="${name}" cx="${i % 9 * 50 + 25}" cy="${Math.floor(i / 9) * 50 + 25}"`); };
    for (const square of reach) assert.ok(place(at(example.fen, square) === '.' ? 'go' : 'take', square), `${example.note} ${square}`);
    assert.equal((svg.match(/class="(?:go|take)"/g) || []).length, reach.length);
    assert.equal((svg.match(/class="stop"/g) || []).length, (example.blocked || []).length);
  }
});

// ---- The trainer ----
// The fewest moves to the star, trying everything the page allows.
function fewest({fen, from, star}) {
  let list = [{board:XQ.Position.fromFen(fen), from}];
  for (let count = 1; count <= 4; count++) {
    const next = [];
    for (const state of list) for (const move of Beginner.options(state.board, state.from)) {
      if (move.slice(2) === star) return count;
      next.push({board:Beginner.lift(state.board.play(move)), from:move.slice(2)});
    }
    list = next;
  }
  return null;
}
test('every small task can be solved, in exactly the number of moves it is checked against', () => {
  assert.deepEqual(Object.keys(Beginner.TASKS).sort(), [...Pieces.ORDER].sort());
  for (const kind of Pieces.ORDER) {
    const task = Beginner.TASKS[kind];
    assert.equal(at(task.fen, task.from), kind.toUpperCase(), kind);
    assert.equal(fewest(task), task.best, kind);
  }
});
test('the quiz asks for all seven characters, in both colours, with the right name among four', () => {
  const asked = Array.from({length:Beginner.LAST}, (_, i) => Beginner.question(i));
  assert.deepEqual(asked.map(q => q.kind).sort(), [...Pieces.ORDER].sort());
  for (const {piece, kind, names} of asked) { assert.equal(piece.toLowerCase(), kind); assert.equal(new Set(names).size, 4); assert.ok(names.includes(kind)); }
  assert.ok(asked.some(q => q.piece === q.kind) && asked.some(q => q.piece !== q.kind));
});

// ---- The example on the first screen ----
test('the example is a real mistake: the on-device review finds it, and accepts the better move', () => {
  const {fen, played, better} = Beginner.DEMO, start = XQ.Position.fromFen(fen), checked = Engine.device(start, played[0], (p, options) => Review.analyze(p, {...options, maxMs:10000}));
  const mistake = Engine.mistake(checked.candidates[0], checked.selected, {flag:Review.FLAG, decided:900});
  assert.equal(mistake?.kind, 'loss');
  assert.deepEqual(checked.selected.pv.slice(0, 2), played, 'the reply shown is the one the review found');
  assert.ok(checked.candidates.some(x => x.move === better), 'the better move is one of the accepted answers');
  assert.deepEqual(Steps.losses(start, played, 'w'), {lost:['C'], won:['p']}, 'a Cannon for a Soldier, as the text says');
});
test('every picture of the example is the position after those moves, and the words match it', () => {
  const {fen, played, better} = Beginner.DEMO, start = XQ.Position.fromFen(fen), one = start.play(played[0]);
  assert.deepEqual(Beginner.DEMO_STEPS.map(step => step.fen), [start, one, one.play(played[1]), start, start.play(better)].map(p => p.fen()));
  // Found 28/12/2026 by this test: the text said that taking the Soldier gives check; no piece stands in between, so it does not.
  assert.ok(Beginner.DEMO_STEPS[1].text.startsWith(Steps.say('Bạn', Steps.half(start, played[0]))), Beginner.DEMO_STEPS[1].text);
  assert.equal(/chiếu/.test(Beginner.DEMO_STEPS.map(step => step.text).join(' ')), Steps.half(start, played[0]).check || Steps.half(one, played[1]).check);
  const reply = Steps.half(one, played[1]);
  assert.deepEqual([reply.piece, reply.taken, reply.check], ['h', 'C', false]); assert.match(Beginner.DEMO_STEPS[2].text, /^Mã ăn lại Pháo\. Bạn mất Pháo, đối thủ chỉ mất Tốt\.$/);
  assert.equal(at(start.fen(), better.slice(0, 2)), 'H');
});

// ---- The real pages with a minimal DOM ----
const DONE = {over:true, winner:'b', reason:'Xin thua'};
const HANG = {fen:'r4k3/9/9/9/1R7/9/9/9/9/3K5 w', played:'b5a5', reply:'a9a5', better:'b5b9'};
function moment(id = 'g1-p0') { return {id, title:'Nước 1 của bạn', fen:HANG.fen, solution:HANG.better, alternatives:[HANG.better], skill:'cannon', source:'game-local', gameId:'g1', ply:0, kind:'loss', loss:900, what:'a', why:'b', how:'c', engine:{name:'Máy trên thiết bị', fallback:true}, played:{move:HANG.played, pv:[HANG.played, HANG.reply]}, pv:[HANG.better]}; }
function game(extra = {}) { return {id:'g1', title:'Ván với máy', createdAt:1000, mode:'bot', player:'w', depth:1, engineChoice:'local', initialFen:HANG.fen, fen:HANG.fen, moves:[{move:HANG.played, before:HANG.fen, after:XQ.Position.fromFen(HANG.fen).play(HANG.played).fen(), side:'w'}], status:DONE, clock:{w:0, b:0, last:0, enabled:false, increment:0}, invalidMoves:[], ...extra}; }
const attempt = (success, assisted = false) => ({success, assisted});
// Practised a moment through the real learning functions; the last review date is far away, so nothing is due.
function record(puzzle, attempts) {
  let state = CC.fresh(), now = Date.now() - attempts.length * 1000;
  for (const {success, assisted} of attempts) state = CC.finishPuzzle(state, {...CC.createSession(puzzle, {now}), answers:['a', 'b', 'c'], candidate:success ? puzzle.solution : 'b5b6', assisted, stage:'explain'}, puzzle, {success, assisted, now:now += 1000});
  return state.records;
}
async function open({hash = '#home', prefs = {}, games = [], records = {}} = {}) {
  const elements = new Map(), listeners = {}, storage = new Map([['co-chill-entry-v6', 'guest'], ['co-chill-preferences-v1', JSON.stringify(CC.preferences(prefs))], ['co-chill-v4-browser', JSON.stringify({...CC.fresh(), games, records})]]), scrolled = [];
  const element = id => { if (!elements.has(id)) elements.set(id, {innerHTML:'', textContent:'', hidden:true, dataset:{}, classList:{toggle(){}}, setAttribute(){}, focus(){}, scrollIntoView(){ scrolled.push(id); }, getBoundingClientRect:() => ({left:100, right:300, top:600, bottom:650})}); return elements.get(id); };
  const document = {getElementById:element, documentElement:{dataset:{}, lang:'vi'}, body:{classList:{toggle(){}}}, querySelector:() => null, querySelectorAll:() => [], addEventListener:(kind, fn) => (listeners[kind] ??= []).push(fn), hidden:false};
  const sandbox = {CC, XQ, CCSteps:Steps, CCPieces:Pieces, CCLocalReview:Review, CoChillEngine:Engine, FIXTURES:[{id:'sample', title:'Bài mẫu', skill:'cannon', fen:XQ.START_FEN, solution:'h2e2', what:'a', why:'b'}], document,
    // A site without account service, as when the static files are opened on their own.
    CoChillCloud:{...Cloud, Client:class extends Cloud.Client { constructor(options) { super({...options, fetcher:async () => ({ok:false, status:404, headers:{get:() => 'text/html'}, text:async () => ''})}); } }},
    location:{get hash() { return hash; }, set hash(value) { hash = value.startsWith('#') ? value : '#' + value; }, search:'', href:'https://example.test/'}, history:{state:null, replaceState(){}}, URL, URLSearchParams, console, Date, AbortController, performance,
    localStorage:{getItem:key => storage.get(key) ?? null, setItem:(key, value) => storage.set(key, value), removeItem:key => storage.delete(key)},
    FormData:class extends Map { constructor(form) { super(form.data || []); } }, setInterval(){ return 1; }, clearInterval(){}, setTimeout(){ return 1; }, clearTimeout(){}, confirm:() => true, addEventListener(){}, scrollTo(){}};
  sandbox.window = sandbox; vm.createContext(sandbox);
  const load = file => vm.runInContext(fs.readFileSync(path.join(__dirname, '../web', file), 'utf8'), sandbox, {filename:file});
  const run = source => vm.runInContext(source, sandbox);
  for (const file of ['app.js', 'v5-ui.js', 'beginner-ui.js', 'v6-ui.js']) load(file);
  for (let i = 0; i < 40; i++) await Promise.resolve();
  // A click runs the listeners in order until one of them stops it, as a browser does.
  const click = found => { let stopped = false; const event = {target:{closest:selector => found[selector] ?? null}, preventDefault(){}, stopImmediatePropagation(){ stopped = true; }}; for (const listener of listeners.click || []) { if (stopped) break; listener(event); } };
  const press = (x, y, target = {closest:() => null}) => { for (const listener of listeners.pointerdown || []) listener({clientX:x, clientY:y, target}); }, square = {closest:selector => selector === '[data-square]' ? {} : null};
  return {run, storage, press, square, element, html:() => element('main').innerHTML, toast:() => element('toast').textContent, message:() => !element('toast').hidden,
    guide:(guide, value = '') => click({'[data-guide]':{dataset:{guide, value}}}), tap:square => click({'[data-square]':{dataset:{square}}})};
}

test('the trainer shows where a piece can go, says which rule stops a wrong move, and remembers what is done', async () => {
  const page = await open({hash:'#pieces', prefs:{onboarded:true}});
  assert.match(page.html(), /Đưa Tướng tới ngôi sao/); assert.match(page.html(), /data-star data-square="d1"/);
  assert.equal((page.html().match(/ can-move"/g) || []).length, 3, 'from the middle of the back rank the General has three points');
  page.tap('g0'); assert.match(page.toast(), /cung/, 'the reason names the palace');
  page.tap('e1'); page.tap('d1');
  assert.match(page.html(), /Đúng rồi!/); assert.equal(page.run('prefs.pieceStep'), 1);
  assert.equal(JSON.parse(page.storage.get('co-chill-v4-browser')).preferences.pieceStep, 1, 'saved with the profile');
  page.guide('piece', '1'); assert.match(page.html(), /Dùng Xe ăn Mã Đen/);
  // More moves than needed still count as done, in other words.
  page.guide('piece', '0'); for (const square of ['e1', 'e0', 'e1', 'd1']) page.tap(square);
  assert.match(page.html(), /Đến nơi rồi!/); assert.equal(page.run('prefs.pieceStep'), 1, 'going back never takes progress away');
});
test('taps that choose nothing are explained, and the pieces of the other side stay where they are', async () => {
  const page = await open({hash:'#pieces', prefs:{onboarded:true}});
  page.tap('e0');  // puts the General down
  page.tap('e9'); assert.match(page.toast(), /Đó là Tướng Đen\. Hãy bấm một quân Đỏ trước\./);
  page.tap('a5'); assert.match(page.toast(), /Hãy bấm một quân Đỏ trước\./);
});
test('a message never stands in the way: a press goes through it, and the next tap on the board takes it away', async () => {
  const page = await open({hash:'#pieces', prefs:{onboarded:true}});
  page.tap('e0'); page.tap('e9'); assert.equal(page.message(), true);
  page.press(20, 20); assert.equal(page.message(), true, 'a press somewhere else leaves it to be read');
  page.press(200, 620); assert.equal(page.message(), false, 'a press on what is under the message');
  page.tap('e9'); page.press(20, 20, page.square); assert.equal(page.message(), false, 'a press on the board');
  // Where no board is played on, the text can still be selected: one message carries an invite link to copy.
  page.tap('e9'); page.press(200, 620, page.element('toast')); assert.equal(page.message(), true, 'a press on the message itself');
  assert.match(fs.readFileSync(path.join(__dirname, '../web/style.css'), 'utf8'), /\nbody:has\(\.board-square:enabled\) \.toast \{ pointer-events:none; \}/);
});
test('after the seven pieces: the goal of the game, the characters, then a first game', async () => {
  const page = await open({hash:'#pieces', prefs:{onboarded:true, pieceStep:7}});
  assert.match(page.html(), /Bạn đã biết cách đi của cả bảy quân/);
  page.guide('quiz'); assert.equal(page.run('prefs.pieceStep'), 8);
  for (let i = 0; i < 7; i++) { const {kind, names} = Beginner.question(i); assert.match(page.html(), /Đây là quân gì\?/); page.guide('answer', i ? kind : names.find(name => name !== kind)); page.guide('next'); }
  assert.match(page.html(), /Bạn nhận ra 6\/7 quân ngay lần đầu/);
  page.guide('play'); assert.match(page.run('location.hash'), /^#game\//);
});
test('no lesson, picture or trainer opens while a game is running', async () => {
  for (const hash of ['#pieces', '#rules']) {
    const page = await open({hash, prefs:{onboarded:true}, games:[game({status:{over:false, winner:null, reason:''}})]});
    assert.match(page.html(), /Ván đang diễn ra/, hash); assert.doesNotMatch(page.html(), /data-star|rule-card/, hash);
  }
});
test('the rules page shows all seven pieces with pictures and keeps the section about repetition', async () => {
  const html = (await open({hash:'#rules', prefs:{onboarded:true}})).html();
  for (const kind of Pieces.ORDER) assert.match(html, new RegExp(`id="piece-${kind}"`));
  assert.equal((html.match(/class="guide-board"/g) || []).length, 1 + allExamples.length);
  assert.match(html, /<summary>Lặp thế và phán quyết<\/summary>/); assert.match(html, /href="#pieces"/);
});
test('the pictures, tasks and texts say that AI made them, and that the points come from the rules', async () => {
  for (const hash of ['#pieces', '#rules']) assert.match((await open({hash, prefs:{onboarded:true}})).html(), /do AI \(Claude\) soạn\. Chỗ quân đi được do bộ luật của ứng dụng tính\./, hash);
});
test('the start page says who made the sample exercise, and the button it names is in that exercise', async () => {
  const page = await open({hash:'#howto', prefs:{onboarded:true}}), html = page.html(), basic = new Function(fs.readFileSync(path.join(__dirname, '../web/fixtures.js'), 'utf8') + ';return FIXTURES;')();
  assert.match(html, /Bài mẫu do AI \(Codex\) soạn, không phải ván của người dùng thật\./); assert.equal(basic[0].source, 'synthetic-codex-v1');
  assert.match(html, /Nếu chưa tìm ra nước đi trong bài luyện, bấm “Gợi ý”/); assert.match(html, /data-action="start" data-value="sample"/);
  page.run('beginPuzzle(FIXTURES[0], {source:"lesson"});render()'); assert.match(page.html(), />Gợi ý<\/button>/);
});

test('the first visit asks where the reader stands; the answer opens the right place', async () => {
  const first = await open();
  assert.match(first.html(), /Bạn chơi cờ tướng tới đâu rồi\?/); assert.doesNotMatch(first.html(), /Vòng học của bạn/);
  first.guide('level', 'new');
  assert.equal(first.run('location.hash'), '#pieces'); assert.deepEqual(JSON.parse(first.run('JSON.stringify([prefs.level,prefs.pieces,prefs.onboarded])')), ['new', 'han', true], 'Chinese characters from the first board on');
  const second = await open(); second.guide('level', 'beginner');
  assert.match(second.run('location.hash'), /^#game\//);
  assert.deepEqual(JSON.parse(second.run('(g=>JSON.stringify([g.mode,g.player,g.clock.enabled,g.engineChoice]))(activeGame())')), ['bot', 'w', false, 'local'], 'Red, no clock, the bot on this device');
  const third = await open(); third.guide('level', 'intermediate'); assert.equal(third.run('location.hash'), '#play');
  const skipped = await open(); skipped.guide('skip');
  assert.match(skipped.html(), /Vòng học của bạn/); assert.equal(skipped.run('prefs.onboarded'), true);
});
test('nobody with games, records or an earlier answer is asked again', async () => {
  for (const saved of [{games:[game()]}, {records:record({...moment('sample'), gameId:null}, [attempt(true)])}, {prefs:{onboarded:true}}]) assert.doesNotMatch((await open(saved)).html(), /Bạn chơi cờ tướng tới đâu rồi\?/);
});
test('first steps are kept with the preferences: no new storage key, nothing shared between accounts', async () => {
  const page = await open(); page.run('save()'); const before = [...page.storage.keys()].sort();
  page.guide('level', 'new'); page.tap('e1'); page.tap('d1');
  assert.deepEqual([...page.storage.keys()].sort(), before);
});

test('home names the next useful step for every situation', async () => {
  const step = async saved => JSON.parse((await open({...saved, prefs:{onboarded:true, ...saved.prefs}})).run('JSON.stringify(CCBeginner.nextStep())'));
  assert.match((await step({prefs:{level:'new', pieceStep:3}})).copy, /Đã xong 3\/7 quân/);
  assert.match((await step({prefs:{level:'new', pieceStep:7}})).title, /Chơi ván đầu tiên với máy/);
  assert.match((await step({prefs:{level:'beginner'}})).title, /Chơi ván đầu tiên với máy/);
  assert.match((await step({games:[game()]})).cta, /data-action="review-game" data-value="g1"/);
  assert.match((await step({games:[game({moments:[moment()]})]})).cta, /data-action="start" data-value="g1-p0"/);
  assert.match((await step({games:[game({moments:[moment()]})], records:record(moment(), [attempt(true)])})).title, /Chơi thêm một ván/);
  assert.match((await step({games:[game({moments:[]})]})).title, /Chơi thêm một ván/);
  // The mate that was missed comes before the lost piece, and the last game before the older one.
  const mate = {...moment('g1-p2'), kind:'missed_mate', mateIn:1, loss:null};
  assert.match((await step({games:[game({moments:[moment(), mate]})]})).cta, /data-value="g1-p2"/);
  assert.match((await step({games:[game({moments:[moment()]}), game({id:'g2', createdAt:2000})]})).cta, /data-value="g2"/);
  // With the opening tree: its first branch comes before one more game, except for those who can play already.
  const opening = async (level, tree) => { const page = await open({prefs:{onboarded:true, level, pieceStep:7}, games:[game({moments:[]})]}); page.run(`window.CCTree = {firstStep:() => ${tree}}`); return page.run('CCBeginner.nextStep().title'); };
  assert.equal(await opening('beginner', "({title:'tree'})"), 'tree'); assert.equal(await opening('new', "({title:'tree'})"), 'tree'); assert.equal(await opening('beginner', 'null'), 'Chơi thêm một ván'); assert.equal(await opening('intermediate', "({title:'tree'})"), 'Chơi thêm một ván');
});
test('a move counts as repaired only when the latest try was right and without help', async () => {
  const loop = async attempts => (await open({prefs:{onboarded:true}, games:[game({moments:[moment()]})], records:record(moment(), attempts)})).run('CCBeginner.loop()+CCBeginner.repaired()');
  for (const [attempts, found] of [[[], 0], [[attempt(true)], 1], [[attempt(true, true)], 0], [[attempt(false)], 0], [[attempt(false), attempt(true)], 1], [[attempt(true), attempt(false)], 0]]) {
    const html = await loop(attempts);
    assert.match(html, new RegExp(`Trong 1 nước từng đi chưa tốt, bạn đã tự tìm ra nước tốt hơn ở ${found} nước\\.`), JSON.stringify(attempts));
    assert.equal(/class="panel separation repaired"/.test(html), found === 1); assert.equal(/href="#profile"/.test(html), found === 1);
  }
  const html = await loop([attempt(true)]);
  assert.match(html, /<path class="arrow" /); assert.match(html, /<path class="arrow better" /);
});
test('without games the page promises nothing and asks for a first game', async () => {
  const html = (await open({prefs:{onboarded:true}})).run('CCBeginner.loop()+CCBeginner.repaired()');
  assert.match(html, /Chơi một ván để có nước đầu tiên của riêng bạn\./); assert.doesNotMatch(html, /repaired/);
});

test('pages without anything to show say what they are for and offer one next step', async () => {
  const pages = async saved => { const page = await open({prefs:{onboarded:true}, ...saved}); return [page.run('reviews()'), page.run('profile()')]; };
  for (const html of await pages({})) {
    assert.match(html, /nothing-yet/); assert.equal(html.match(/class="primary"/g).length, 1);
    assert.doesNotMatch(html, /class="stat"|Chưa đủ dữ liệu|<h2>Từ (ván của bạn|bài học)/);
  }
  // As soon as there is something, the lists and numbers are back.
  const [review, progress] = await pages({games:[game({moments:[moment()]})], records:record(moment(), [attempt(true)])});
  assert.doesNotMatch(review + progress, /nothing-yet/);
  assert.match(review, /<h2>Từ ván của bạn<\/h2>/); assert.match(progress, /class="stat"/);
  // A finished game that was not reviewed yet already counts for the progress page, not for the review page.
  const [none, some] = await pages({games:[game()]}); assert.match(none, /nothing-yet/); assert.match(none, /data-action="review-game"/); assert.doesNotMatch(some, /nothing-yet/);
});

(async () => {
  let failed = 0;
  for (const {name, fn} of tests) { try { await fn(); console.log('PASS', name); } catch (error) { failed++; console.error('FAIL', name); console.error(error.stack || error); } }
  console.log(`${tests.length - failed}/${tests.length} beginner tests passed`); if (failed) process.exitCode = 1;
})();
