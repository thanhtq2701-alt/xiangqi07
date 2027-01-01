'use strict';
// What the reader sees on the board: pieces that slide, points a piece may reach, moves told in words, explanations
// one step at a time, the learner's own side at the bottom, and the way from a finished game to the move worth learning.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const XQ = require('../web/xiangqi.js');
const Motion = require('../web/board-motion.js');
const Steps = require('../web/lesson-steps.js');
const Pieces = require('../web/piece-guide.js');
const Curriculum = require('../web/curriculum.js');
const FIXTURES = new Function(fs.readFileSync(path.join(__dirname, '../web/fixtures.js'), 'utf8') + ';return FIXTURES;')();
const CC = {...require('../web/learning.js'), ...require('../web/experience.js'), ...require('../web/game-tools.js')};
const tests = []; const test = (name, fn) => tests.push({name, fn});
const start = XQ.Position.fromFen(XQ.START_FEN), at = XQ.index;
const play = (pos, ...moves) => moves.reduce((p, move) => p.play(move), pos);

// ---- Motion (web/board-motion.js) ----
test('the slide shown is the move that was played, in many random positions', () => {
  let seed = 11; const random = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  let pos = start, captures = 0;
  for (let i = 0; i < 400; i++) {
    const moves = pos.legalMoves(); if (!moves.length) { pos = start; continue; }
    const move = moves[random(moves.length)], next = pos.play(move), taken = pos.board[at(move.slice(2))], plan = Motion.plan(pos.fen(), next.fen());
    assert.deepEqual(plan.moves, [{piece:pos.board[at(move.slice(0, 2))], from:at(move.slice(0, 2)), to:at(move.slice(2))}], pos.fen() + ' ' + move);
    assert.deepEqual(plan.taken, taken === '.' ? [] : [{piece:taken, at:at(move.slice(2))}]);
    captures += taken !== '.'; pos = i % 80 === 79 ? start : next;
  }
  assert.ok(captures > 10, 'captures were part of the sample');
});
test('two half-moves at once slide both pieces; another position, or the same one, does not move', () => {
  const both = Motion.plan(start.fen(), play(start, 'h2e2', 'b9c7').fen());
  assert.deepEqual(both.moves.map(m => [m.piece, XQ.square(m.from), XQ.square(m.to)]).sort(), [['C', 'h2', 'e2'], ['h', 'b9', 'c7']]);
  // The Cannon takes the Horse and is taken back on the same point: the Chariot slides there, the other two fade.
  const again = Motion.plan(start.fen(), play(start, 'h2h9', 'i9h9').fen());
  assert.deepEqual(again.moves.map(m => [m.piece, XQ.square(m.from), XQ.square(m.to)]), [['r', 'i9', 'h9']]); assert.deepEqual(again.taken.map(t => [t.piece, XQ.square(t.at)]).sort(), [['C', 'h2'], ['h', 'h9']]);
  assert.equal(Motion.plan(start.fen(), start.fen()), null);
  assert.equal(Motion.plan(start.fen(), FIXTURES[0].fen), null, 'opening an exercise is not a move');
  assert.equal(Motion.plan(null, start.fen()), null);
  const back = Motion.plan(play(start, 'h2e2').fen(), start.fen());
  assert.deepEqual(back.moves.map(m => [XQ.square(m.from), XQ.square(m.to)]), [['e2', 'h2']], 'stepping back in a record slides back');
});
test('long slides take longer, and none is slow; the bot waits until the own move was seen', async () => {
  assert.ok(Motion.duration(at('a0'), at('a9')) > Motion.duration(at('a0'), at('a1')));
  for (const [from, to] of [['a0', 'a1'], ['a0', 'a9'], ['a0', 'i9']]) { const time = Motion.duration(at(from), at(to)); assert.ok(time >= 260 && time <= 560, String(time)); }
  const waits = [], real = globalThis.setTimeout; globalThis.setTimeout = (fn, ms) => { waits.push(ms); fn(); };
  try { await Motion.botTurn(Date.now()); await Motion.botTurn(Date.now() - 5000); } finally { globalThis.setTimeout = real; }
  assert.ok(waits[0] > Motion.BOT_PAUSE - 100 && waits[0] <= Motion.BOT_PAUSE); assert.equal(waits[1], 0, 'a bot that thought long enough does not wait again');
});

// A page with nothing but a result and a board, to watch what the module does when the page is drawn again.
function motionPage(hash) {
  const main = {result:null, boards:[], animate(){}, querySelector:() => main.result, querySelectorAll:() => main.boards}, timers = []; let draw;
  const sandbox = {XQ, performance, location:{hash}, innerHeight:600, matchMedia:() => ({matches:false}), setTimeout:(run, wait) => timers.push({run, wait}), MutationObserver:class { constructor(changed) { draw = changed; } observe(){} },
    document:{getElementById:() => main, querySelector:() => ({offsetHeight:70})}};
  vm.createContext(sandbox); vm.runInContext(fs.readFileSync(path.join(__dirname, '../web/board-motion.js'), 'utf8'), sandbox);
  return {main, timers, location:sandbox.location, draw:() => draw()};
}
const resultAt = (top, bottom) => ({shown:0, getBoundingClientRect:() => ({top, bottom}), scrollIntoView(){ this.shown++; }});
const boardOf = fen => ({dataset:{fen, flip:'0'}, clientWidth:360, clientHeight:400, querySelector:() => null});
test('when a game ends its result comes into view, once', () => {
  const page = motionPage('#game/g1'), result = resultAt(-900, -700);
  page.main.result = result; page.draw(); assert.equal(page.timers.length, 1); page.timers[0].run(); assert.equal(result.shown, 1, 'the learner gave up far below the board');
  page.draw(); assert.equal(page.timers.length, 1, 'drawing the page again does not move it again');
  const seen = motionPage('#online/ABC'), card = resultAt(90, 300); seen.main.result = card; seen.draw(); seen.timers[0].run(); assert.equal(card.shown, 0, 'a result on the screen stays where it is');
});
test('the last move is seen before its result, and another page is left alone', () => {
  const page = motionPage('#game/g1'); page.main.boards = [boardOf(start.fen())]; page.draw();
  page.main.boards = [boardOf(play(start, 'h2h9').fen())]; page.main.result = resultAt(-300, -90); page.draw();
  assert.ok(page.timers[0].wait >= 900, 'the piece lands first: ' + page.timers[0].wait);
  page.location.hash = '#home'; page.timers[0].run(); assert.equal(page.main.result.shown, 0, 'the learner has already gone on');
  const old = motionPage('#games'); old.location.hash = '#game/g1'; old.main.result = resultAt(-300, -90); old.draw(); assert.equal(old.timers.length, 0, 'opening a finished game');
});

// ---- Moves in words and explanations in steps (web/lesson-steps.js) ----
test('a move is told in words that match the board', () => {
  const said = (fen, move) => Steps.say('Bạn', Steps.half(XQ.Position.fromFen(fen), move));
  assert.equal(said(XQ.START_FEN, 'h2e2'), 'Bạn đi Pháo.');
  assert.equal(said(XQ.START_FEN, 'h2h9'), 'Bạn dùng Pháo ăn Mã.');
  assert.equal(said('4k4/9/9/9/9/9/9/9/R8/3K5 w', 'a1a9'), 'Bạn đi Xe và chiếu Tướng.');
  assert.equal(said('4k4/R8/1R7/9/9/9/9/9/9/3K5 w', 'b7b9'), 'Bạn đi Xe và chiếu hết.');
});
// Every step of a story must be a position of the saved lines, reached by legal moves.
function checkStory(p) {
  const known = new Set([XQ.Position.fromFen(p.fen).fen()]);
  for (const pv of [p.played.pv, p.pv]) { let pos = XQ.Position.fromFen(p.fen); for (const move of pv) { pos = pos.play(move); known.add(pos.fen()); } }
  const steps = Steps.moment(p);
  for (const step of steps) { assert.ok(known.has(XQ.Position.fromFen(step.fen).fen()), step.title); assert.ok(step.title && step.text.filter(Boolean).length, 'every step says something'); }
  assert.equal(steps[0].text[0], 'Đến lượt bạn đi.'); assert.equal(steps.at(-1).text[0], p.how);
  return steps.map(step => [step.title, ...step.text].join(' | '));
}
test('a lost piece: what was played, what it cost, then the suggested move', () => {
  const p = {fen:'r4k3/9/9/9/1R7/9/9/9/9/3K5 w', kind:'loss', loss:900, solution:'b5b9', alternatives:['b5b9', 'b5b8'], played:{move:'b5a5', pv:['b5a5', 'a9a5']}, pv:['b5b9', 'a9b9'], how:'Nhìn lại.'};
  const told = checkStory({...p, pv:['b5b9']});
  assert.deepEqual(told.slice(0, 4), ['Thế cờ lúc đó | Đến lượt bạn đi.', 'Nước bạn đã đi | Bạn đi Xe.', 'Đối thủ có thể đáp | Đối thủ dùng Xe ăn Xe. | Bạn mất Xe.', 'Quay lại thế cờ đó | Mũi tên là nước máy gợi ý.']);
  assert.match(told[4], /^Nước máy gợi ý \| Bạn đi Xe và chiếu Tướng\. \| Máy thấy có 1 nước khác cũng tốt như vậy\.$/);
});
test('a mate that was missed and a mate that was allowed say so', () => {
  const missed = checkStory({fen:'4k4/R8/1R7/9/9/9/9/9/9/3K5 w', kind:'missed_mate', mateIn:1, solution:'b7b9', alternatives:['b7b9'], played:{move:'d0d1', pv:['d0d1', 'e9f9']}, pv:['b7b9'], how:'Nhìn lại.'});
  assert.ok(missed.some(text => text.includes('Lúc đó bạn có thể chiếu hết ngay.'))); assert.ok(missed.some(text => text.includes('Bạn đi Xe và chiếu hết.')));
  // Mating later all the same is not the point of this story.
  const later = checkStory({fen:'4k4/R8/1R7/9/9/9/9/9/9/3K5 w', kind:'missed_mate', mateIn:1, solution:'b7b9', alternatives:['b7b9'], played:{move:'d0d1', pv:['d0d1', 'e9f9', 'b7b9']}, pv:['b7b9'], how:'Nhìn lại.'});
  assert.deepEqual(later, missed); assert.equal(later[1], 'Nước bạn đã đi | Bạn đi Tướng. | Lúc đó bạn có thể chiếu hết ngay.');
  const allowed = checkStory({fen:'3k5/9/9/4P4/7R1/9/9/1r7/r8/4K4 w', kind:'allowed_mate', mateIn:1, solution:'h5h1', alternatives:['h5h1'], played:{move:'h5h6', pv:['h5h6', 'b2b0']}, pv:['h5h1'], how:'Nhìn lại.'});
  assert.ok(allowed.some(text => text.includes('Đối thủ đi Xe và chiếu hết.')));
});
test('an exchange is told to its end, and a loss that needs two checks up to the piece that is lost', () => {
  // Until 29/12/2026 the story stopped after three replies: a Chariot won back on the next move was called lost, and this Chariot was never seen to fall.
  const exchange = checkStory({fen:'5k3/2c6/9/2p6/9/9/2R6/9/9/2RK5 w', kind:'loss', solution:'c3i3', alternatives:['c3i3'], played:{move:'d0d1', pv:['d0d1', 'f9f8', 'd1d0', 'c8c3', 'c0c3']}, pv:['c3i3'], how:'Nhìn lại.'});
  assert.ok(exchange.includes('Tiếp theo | Bạn dùng Xe ăn Pháo. | Bạn mất Xe, đối thủ mất Pháo.'), exchange.join(' / '));
  const skewer = checkStory({fen:'5k3/9/9/9/9/1r7/9/9/8R/2EK5 w', kind:'loss', solution:'i1i3', alternatives:['i1i3'], played:{move:'c0a2', pv:['c0a2', 'b4b0', 'd0d1', 'b0b1', 'd1d2', 'b1i1']}, pv:['i1i3'], how:'Nhìn lại.'});
  assert.ok(skewer.includes('Tiếp theo | Đối thủ dùng Xe ăn Xe. | Bạn mất Xe.'), skewer.join(' / '));
});
test('a mate allowed in three moves is told up to the mate', () => {
  const told = checkStory({fen:'7r1/3k5/9/6p1p/9/8P/h5P2/8E/2C1K4/9 w', kind:'allowed_mate', mateIn:3, solution:'e1e0', alternatives:['e1e0'], played:{move:'c1c5', pv:['c1c5', 'a3c2', 'e1e0', 'h9h0', 'i2g0', 'h0g0']}, pv:['e1e0'], how:'Nhìn lại.'});
  assert.ok(told.includes('Tiếp theo | Đối thủ dùng Xe ăn Tượng và chiếu hết.'), told.join(' / '));
});
test('the board can show a mistake when it costs or misses an Advisor or more, and the story stays as short as it can', () => {
  const fen = '1c2k4/9/9/9/4h4/9/8R/9/9/3K5 w', missed = {fen, kind:'loss', played:{pv:['i3i5', 'e5d7', 'i5d5', 'd7f6', 'd5f5', 'f6h7']}, pv:['i3e3', 'b9b8', 'e3e5', 'b8e8', 'e5e7']};
  assert.equal(Steps.shows(missed), true);
  assert.equal(Steps.shows({...missed, pv:['i3e3', 'b9b8']}), false, 'nothing is taken');
  assert.equal(Steps.shows({...missed, kind:'missed_mate', pv:['i3e3']}), true, 'a mate always can be shown');
  const told = checkStory({...missed, solution:'i3e3', alternatives:['i3e3'], played:{move:'i3i5', pv:missed.played.pv}, how:'Nhìn lại.'});
  assert.deepEqual(told.slice(1), ['Nước bạn đã đi | Bạn đi Xe. | Nước này bỏ lỡ cơ hội ăn Mã.', 'Quay lại thế cờ đó | Mũi tên là nước máy gợi ý.', 'Nước máy gợi ý | Bạn đi Xe.', 'Đối thủ có thể đáp | Đối thủ đi Pháo.',
    'Tiếp theo | Bạn dùng Xe ăn Mã và chiếu Tướng. | Bạn ăn được Mã mà không mất quân nào.', 'Lần tới bạn kiểm tra điều này | Nhìn lại.']);
});
test('every basic exercise can be told in four steps, with its own texts next to the right position', () => {
  assert.ok(FIXTURES.length > 5);
  for (const p of FIXTURES) {
    const steps = Steps.puzzle(p, 'Cách nghĩ.'), before = XQ.Position.fromFen(p.fen).fen(), after = XQ.Position.fromFen(p.fen).play(p.solution).fen();
    assert.deepEqual(steps.map(step => XQ.Position.fromFen(step.fen).fen()), [before, after, after, after], p.id);
    assert.ok(steps[1].text.includes(p.what) && steps[2].text.includes(p.why), p.id);
  }
});
test('the sample line of every multi-move exercise can be told in words, and a mating line ends in mate', () => {
  let told = 0;
  for (const exercise of Curriculum.exercises) {
    let pos = XQ.Position.fromFen(exercise.fen), last;
    for (const move of exercise.exampleLine) { last = Steps.half(pos, move); assert.match(Steps.say('Đỏ', last), /^Đỏ (dùng .+ ăn .+|đi .+)\.$/); pos = last.next; told++; }
    if (exercise.objective === 'mate') assert.equal(last.mate, true, exercise.id);
  }
  assert.ok(told > 500, String(told));
});
test('a quick answer is written into the text, and a second tap takes only that answer out again', () => {
  const once = Steps.toggle('', 'Ăn một quân'), own = Steps.toggle('Tôi muốn đổi Xe', 'Ăn một quân');
  assert.equal(once, 'Ăn một quân.'); assert.equal(Steps.toggle(once, 'Ăn một quân'), '');
  assert.equal(own, 'Tôi muốn đổi Xe. Ăn một quân.'); assert.equal(Steps.toggle(own, 'Ăn một quân'), 'Tôi muốn đổi Xe.');
});
test('one question is on the screen at a time, and the form still holds all answers', () => {
  for (let open = 0; open <= 3; open++) {
    const html = Steps.ask({open, questions:[0, 1, 2].map(i => ({text:'Câu hỏi ' + i, choices:['Có'], answer:'trả lời ' + i})), box:i => `data-answer="${i}"`, chip:() => '', button:label => label, said:() => false, move:'', submit:'GỬI'});
    assert.equal((html.match(/<div class="ask-step">/g) || []).length, 1); assert.equal((html.match(/<textarea/g) || []).length, 3);
    for (let i = 0; i < 3; i++) assert.match(html, new RegExp('trả lời ' + i));
    assert.equal(html.includes('GỬI'), open === 3, 'sending comes after the last question');
  }
});

// ---- The board and the pages around a game (web/app.js) ----
function app({hash = '#home', prefs = {}, games = [], extra = {}} = {}) {
  const elements = new Map(), listeners = {}, storage = new Map([['co-chill-preferences-v1', JSON.stringify(CC.preferences(prefs))], ['co-chill-v4-browser', JSON.stringify({...CC.fresh(), games})]]);
  const element = id => { if (!elements.has(id)) elements.set(id, {innerHTML:'', textContent:'', hidden:true, dataset:{}, classList:{toggle(){}}, setAttribute(){}, focus(){}}); return elements.get(id); };
  const document = {getElementById:element, documentElement:{dataset:{}}, body:{classList:{toggle(){}}}, querySelector:() => null, querySelectorAll:() => [], addEventListener:(name, fn) => (listeners[name] ??= []).push(fn), hidden:false};
  const sandbox = {CC, XQ, CCSteps:Steps, CCPieces:Pieces, FIXTURES, document, location:{hash}, console, Date, AbortController, performance, ...extra,
    localStorage:{getItem:key => storage.get(key) ?? null, setItem:(key, value) => storage.set(key, value), removeItem:key => storage.delete(key)},
    setInterval(){}, setTimeout(){ return 1; }, clearTimeout(){}, confirm:() => true, addEventListener(){}, scrollTo(){}};
  sandbox.window = sandbox; vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../web/app.js'), 'utf8'), sandbox, {filename:'app.js'});
  return {run:source => vm.runInContext(source, sandbox), html:() => element('main').innerHTML, storage,
    async action(action, value = '') { for (const listener of listeners.click || []) await listener({target:{closest:selector => selector === '[data-action]' ? {dataset:{action, value}} : null}}); }};
}
const RUNNING = {over:false, winner:null, reason:''};
function saved({id = 'g1', mode = 'bot', player = 'w', moves = [], status = RUNNING, ...extra} = {}) {
  let pos = start; const history = moves.map(move => { const next = pos.play(move), item = {move, before:pos.fen(), after:next.fen(), side:pos.turn}; pos = next; return item; });
  return {id, title:'Ván', createdAt:1000, mode, player, depth:1, engineChoice:'local', initialFen:start.fen(), fen:pos.fen(), moves:history, status, clock:{w:0, b:0, last:0, enabled:false, increment:0}, invalidMoves:[], ...extra};
}
const marks = html => [...html.matchAll(/class="board-square[^"]* (can-move|can-capture)"[^>]*data-square="(..)"/g)].map(m => m[1] + ' ' + m[2]).sort();

test('choosing a piece shows every point it may legally reach, and nothing else', () => {
  const page = app(), board = options => page.run(`boardHTML(XQ.Position.fromFen(XQ.START_FEN),${JSON.stringify(options)})`);
  const expected = start.legalMoves().filter(move => move.startsWith('h2')).map(move => (start.board[at(move.slice(2))] === '.' ? 'can-move ' : 'can-capture ') + move.slice(2)).sort();
  assert.ok(expected.includes('can-capture h9')); assert.deepEqual(marks(board({interactive:true, chosen:'h2'})), expected);
  assert.deepEqual(marks(board({interactive:true})), []); assert.deepEqual(marks(board({chosen:'h2'})), [], 'a board that is only shown gives nothing away');
  assert.match(board({interactive:true, chosen:'h2'}), /<b>Pháo<\/b> <span>đi như Xe; ăn quân phải nhảy qua đúng một quân<\/span>/);
  assert.deepEqual(marks(app({prefs:{showTargets:false}}).run(`boardHTML(XQ.Position.fromFen(XQ.START_FEN),{interactive:true,chosen:'h2'})`)), [], 'the setting turns the points off');
});
test('a square says in words what its colours show, and the last move stays on the page while the engine thinks', () => {
  const page = app(), board = (fen, options) => page.run(`boardHTML(XQ.Position.fromFen(${JSON.stringify(fen)}),${JSON.stringify(options)})`), label = (html, square) => html.match(new RegExp(`data-square="${square}" aria-label="([^"]*)"`))[1];
  const chosen = board(start.fen(), {interactive:true, chosen:'h2'}); assert.deepEqual(['h2', 'h3', 'h9', 'a0'].map(square => label(chosen, square)), ['h2 · Pháo Đỏ · đang chọn', 'h3 · Ô trống · đi được', 'h9 · Mã Đen · ăn được', 'a0 · Xe Đỏ']);
  const check = '4k4/9/9/9/9/9/9/9/4R4/3K5 b'; assert.equal(label(board(check, {interactive:true}), 'e9'), 'e9 · Tướng Đen · đang bị chiếu'); assert.equal(label(board(check, {interactive:true}), 'd0'), 'd0 · Tướng Đỏ');
  assert.match(board(start.fen(), {said:'Bạn đi Pháo.'}), /board-caption"><span>[^<]*<\/span><span>Bạn đi Pháo\.<\/span>/); assert.doesNotMatch(board(start.fen(), {}), /Bấm một quân/);
});
test('pieces carry Chinese characters, with their names on request; the choice is one tap away and is kept', async () => {
  const page = app({hash:'#game/g1', games:[saved()]});
  for (const [style, sign] of [['vi', /炮<span class="piece-name"[^>]*>Pháo</], ['han', /炮<\/span>/]]) {
    await page.action('pieces', style);
    assert.match(page.html(), sign); assert.match(page.html(), new RegExp(`data-value="${style}" aria-pressed="true"`)); assert.equal(JSON.parse(page.storage.get('co-chill-preferences-v1')).pieces, style);
  }
});
test("the learner's own side is at the bottom when a page opens, also after a reload", async () => {
  // Before 28/12/2026 a player with Black saw the board from Red's side after a reload, in the middle of a game.
  for (const [game, flipped] of [[saved({player:'b', moves:['h2e2']}), true], [saved({player:'w'}), false], [saved({mode:'local', player:'w'}), false]]) assert.equal(app({hash:'#game/g1', games:[game]}).run('boardFlipped'), flipped, game.mode + game.player);
  const page = app({hash:'#game/g1', games:[saved({player:'b', moves:['h2e2']})]});
  await page.action('flip-board'); assert.equal(page.run('boardFlipped'), false, 'the button still turns the board'); page.run('render()'); assert.equal(page.run('boardFlipped'), false, 'and it stays that way');
  const over = {over:true, winner:null, reason:'Hai bên đồng ý hòa'}, two = app({hash:'#game/g1', games:[saved({mode:'local', moves:['h2e2'], status:over})]});
  two.run(`boardFlipped=true;location.hash='#replay/g1';render()`); assert.equal(two.run('boardFlipped'), false, 'a two-player game does not leave the next page upside down');
});
test('the result of a game says who won and leads to the move worth learning', () => {
  const page = app(), result = (game, winner) => page.run(`resultHTML(${JSON.stringify(saved({...game, status:{over:true, winner, reason:'Xin thua'}}))})`);
  assert.match(result({player:'b'}, 'b'), /game-result won.*<h2>Bạn thắng ván này<\/h2>/s); assert.match(result({player:'w'}, 'b'), /game-result lost.*<h2>Bạn thua ván này<\/h2>.*Đen thắng/s);
  assert.match(result({mode:'local'}, 'w'), /<h2>Đỏ thắng<\/h2>/); assert.doesNotMatch(result({mode:'local'}, 'w'), / won| lost/);
  assert.match(result({}, null), /<h2>Ván đã kết thúc<\/h2>/); assert.match(result({}, 'b'), /data-action="review-game" data-value="g1"/);
  assert.match(result({moments:[]}, 'b'), /href="#moments\/g1"/);
  assert.doesNotMatch(app({hash:'#game/g1', games:[saved()]}).html(), /game-result|review-game/, 'nothing about learning while the game runs');
});
test('the move most worth learning comes first: a missed mate, a mate allowed, then the largest loss; practised ones last', () => {
  const page = app(), order = items => page.run(`${JSON.stringify(items)}.sort((a,b)=>momentWeight(b)-momentWeight(a)).map(p=>p.id).join()`);
  page.run(`state.records.done={completedAt:'2026-12-01T00:00:00Z'}`);
  assert.equal(order([{id:'small', kind:'loss', loss:200}, {id:'done', kind:'missed_mate', mateIn:1}, {id:'big', kind:'loss', loss:900}, {id:'allowed', kind:'allowed_mate', mateIn:1}, {id:'missed', kind:'missed_mate', mateIn:2}]), 'missed,allowed,big,small,done');
});
test('the review says how many moves it looked at, and that only the latest ones of a long game were checked', () => {
  // Pikafish on the server looks at 20 moves of the learner, the device at the 60 latest. A mistake elsewhere is not seen.
  let pos = start, seed = 5; const moves = [];
  while (moves.length < 50) { const legal = pos.legalMoves(); seed = (seed * 1103515245 + 12345) % 2147483648; const move = legal[seed % legal.length]; moves.push(move); pos = pos.play(move); assert.ok(pos.legalMoves().length); }
  const over = {over:true, winner:'b', reason:'Xin thua'}, long = saved({moves, status:over}), short = saved({moves:moves.slice(0, 10), status:over});
  const page = app(), shown = (game, signedIn, extra = {}) => page.run(`inAccount=()=>${signedIn};moments(${JSON.stringify({...game, ...extra})})`);
  assert.match(shown(long, true), /máy quét nhanh cả ván rồi Pikafish xem kỹ 20 nước đáng xem nhất/); for (const html of [shown(long, false), shown(short, true)]) assert.doesNotMatch(html, /gần nhất|đáng xem nhất/);
  const server = {moments:[], analysis:{engineName:'Pikafish', positions:20, fallback:false, mode:'quick'}}, device = {moments:[], analysis:{engineName:'Máy trên thiết bị', positions:25, fallback:true, mode:'quick'}};
  assert.match(shown(long, true, server), /Pikafish · đã xem lại 20\/25 nước · chỉ những nước gần nhất/, 'a review made before the moves were picked');
  assert.match(shown(long, true, {...server, analysis:{...server.analysis, picked:true}}), /đã xem lại 20\/25 nước · chỉ những nước máy thấy đáng xem nhất/);
  assert.match(shown(long, false, device), /Máy trên thiết bị · đã xem lại 25\/25 nước</); assert.doesNotMatch(shown(long, true, device), /gần nhất/, 'the note follows the review that was done, not who is signed in now');
});
test('the next step starts under the header, or at the top edge when the header has scrolled away', () => {
  // A phone held sideways: the board beside the text, the header above the screen. The step stands 20 px down: readable without a header, behind it with one.
  for (const [headerBottom, scrolled] of [[88, -78], [-60, null]]) {
    const page = app(), calls = [], box = {'.step-card':{top:20, bottom:200, width:350}, '.board-panel':{top:4, bottom:370, width:320}, '.site-header':{top:headerBottom - 88, bottom:headerBottom, width:844}};
    page.run('window').innerWidth = 844; page.run('window').scrollBy = (x, y) => calls.push(y);
    page.run('document').querySelector = name => box[name] ? {getBoundingClientRect:() => box[name], offsetHeight:88, closest:() => null} : null;
    page.run('showStep()'); assert.deepEqual(calls, scrolled === null ? [] : [scrolled], 'header ends at ' + headerBottom);
  }
});
test('the next exercise opens at its board, and the message after an exercise comes into view', () => {
  const page = app({hash:'#learn'}), calls = []; page.run('window').scrollTo = (x, y) => calls.push([x, y]); page.run('window').boardShown = () => calls.push('board'); page.run('showBoard=()=>window.boardShown()');
  page.run('beginPuzzle(FIXTURES[0])'); assert.deepEqual(calls, [[0, 0], 'board'], 'the page is the same one, so nothing else scrolls it');
  // The message: behind the header, far below the board, and already in view (also beside the board on a wide screen).
  for (const [top, scrolled] of [[20, -64], [700, 616], [200, null]]) {
    const box = {'.learning-panel':{top, bottom:top + 400}, '.site-header':{top:0, bottom:74}}, moved = [], other = app(); other.run('window').innerHeight = 844; other.run('window').scrollBy = (x, y) => moved.push(y);
    other.run('document').querySelector = name => box[name] ? {getBoundingClientRect:() => box[name]} : null; other.run('showNews()'); assert.deepEqual(moved, scrolled === null ? [] : [scrolled], 'message at ' + top);
  }
});
test('another try after the explanation keeps its instruction, and the tries that are left, in the card below the board', () => {
  const page = app({hash:'#learn'}); page.run("beginPuzzle(FIXTURES[0]);state.session.stage='retry';state.session.retryCount=1;render()");
  const card = /<div class="step-card">([\s\S]*?)<\/div><\/div>/.exec(page.html())?.[1] || '';
  assert.match(card, /Chọn quân và ô đến\. Bạn còn 2 lượt thử trong phiên này\./); assert.match(card, /class="step-nav"><button[^>]*data-action="explain"[^>]*>Quay về giải thích</);
});
test('the last move is told in words, for the learner, the computer and two players', () => {
  const page = app(), said = game => page.run(`lastSaid(${JSON.stringify(game)})`);
  assert.equal(said(saved({moves:['h2h9']})), 'Bạn dùng Pháo ăn Mã.'); assert.equal(said(saved({moves:['h2h9', 'i9h9']})), 'Máy dùng Xe ăn Pháo.');
  assert.equal(said(saved({mode:'local', moves:['h2e2', 'b9c7']})), 'Đen đi Mã.'); assert.equal(said(saved()), '');
});

(async () => {
  let failed = 0;
  for (const {name, fn} of tests) { try { await fn(); console.log('PASS', name); } catch (error) { failed++; console.error('FAIL', name); console.error(error.stack || error); } }
  console.log(`${tests.length - failed}/${tests.length} board and step tests passed`); if (failed) process.exitCode = 1;
})();
