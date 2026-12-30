'use strict';
// Arrows drawn as an answer (web/answer-arrows.js) and several moves of the engine after the answer (web/engine-lines.js):
// what they may show, when, and that nothing is given away before the learner has thought about it.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const XQ = require('../web/xiangqi.js');
const Arrows = require('../web/answer-arrows.js');
const Lines = require('../web/engine-lines.js');
const Review = require('../web/local-review.js');
const Engine = require('../web/engine-client.js');
const Steps = require('../web/lesson-steps.js');
const Cloud = require('../web/cloud-client.js');
const english = require('../web/i18n-en-ui.js'), shell = require('../web/v6-ui.js');
const source = name => fs.readFileSync(path.join(__dirname, '../web', name), 'utf8');
const FIXTURES = new Function(source('fixtures.js') + ';return FIXTURES;')();
const CC = {...require('../web/learning.js'), ...require('../web/experience.js'), ...require('../web/game-tools.js')};
const inEnglish = text => english.translate(text, s => shell.t(s, 'en'));
const VIETNAMESE = /[ăâđêôơưàáạảãằắặẳẵầấậẩẫèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i;
const tests = []; const test = (name, fn) => tests.push({name, fn});
const plain = value => JSON.parse(JSON.stringify(value));
const start = XQ.Position.fromFen(XQ.START_FEN);
function* positions(games, plies) {
  let seed = 23; const random = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let game = 0; game < games; game++) { let pos = start; for (let i = 0; i < plies; i++) { const moves = pos.legalMoves(); if (!moves.length) break; pos = pos.play(moves[random(moves.length)]); if (i % 9 === 8) yield pos; } }
}
const every = pos => pos.board.flatMap((piece, i) => piece === '.' ? [] : Arrows.goals(pos, XQ.square(i)).map(to => XQ.square(i) + to));

// ---- Arrows ----
// The Black Chariot on a9 checks along the last rank of its own side; Red to move and in check.
const CHECKED = '4k4/9/9/9/9/9/9/9/4r4/3RK4 w';
test('an arrow goes where the rules let the piece go, for either side, and to a General that is attacked', () => {
  for (const pos of positions(4, 60)) {
    const other = new XQ.Position(pos.board, XQ.other(pos.turn)), general = to => pos.board[XQ.index(to)].toLowerCase() === 'k';
    const drawn = every(pos), attacks = drawn.filter(move => general(move.slice(2)));
    assert.deepEqual(drawn.filter(move => !general(move.slice(2))).sort(), [...pos.legalMoves(), ...other.legalMoves()].sort());
    for (const move of attacks) assert.ok(pos.targets(XQ.index(move.slice(0, 2))).includes(XQ.index(move.slice(2))));
    assert.equal(attacks.length > 0, pos.inCheck());
  }
  const pos = XQ.Position.fromFen(CHECKED);
  assert.deepEqual(Arrows.goals(pos, 'e1').filter(to => to === 'e0'), ['e0']);
  assert.equal(Arrows.words(pos, 'e1e0'), 'Xe Đen chiếu Tướng (X5.1)');
  assert.deepEqual(Arrows.goals(pos, 'a5'), [], 'an empty point has nowhere to go');
});
test('the sentence of an arrow leads back to that arrow alone, in Vietnamese and in English', () => {
  let count = 0;
  for (const pos of positions(3, 70)) {
    const moves = every(pos), texts = moves.map(move => Arrows.words(pos, move));
    assert.equal(new Set(texts).size, texts.length, pos.fen()); assert.equal(new Set(texts.map(inEnglish)).size, texts.length, pos.fen());
    for (const text of texts) assert.doesNotMatch(inEnglish(text), VIETNAMESE, text);
    for (const i of [0, 7, 19]) { if (!moves[i]) continue; assert.deepEqual(Arrows.read(pos, 'Tôi thấy ' + texts[i] + '. Vậy thôi.'), [moves[i]]); count++; }
  }
  assert.ok(count > 40);
  assert.equal(inEnglish('Pháo Đỏ ăn Mã (P2.7)'), 'Red Cannon takes a Horse (C2+7)');
  assert.equal(inEnglish('Mã Đen tới ô trống (M8.7)'), 'Black Horse goes to an empty point (H8+7)');
  assert.equal(inEnglish('Xe Đen chiếu Tướng (X5.1)'), 'Black Chariot checks the General (R5+1)');
});
test('drawing the same arrow twice takes it out, and the words around it stay', () => {
  const one = Arrows.change(start, 'Đối thủ có thể ra Mã', 'b9c7'), two = Arrows.change(start, one, 'h2e2');
  assert.equal(two, 'Đối thủ có thể ra Mã. Mã Đen tới ô trống (M2.3). Pháo Đỏ tới ô trống (P2-5).');
  assert.deepEqual(Arrows.read(start, two).sort(), ['b9c7', 'h2e2']);
  assert.equal(Arrows.change(start, Arrows.change(start, two, 'b9c7'), 'h2e2').replace(/\s+/g, ' '), 'Đối thủ có thể ra Mã.');
  assert.deepEqual(Arrows.read(start, two.replace('P2-5', 'P2-4')), ['b9c7', 'h2f2'], 'a changed sentence changes the arrow');
  assert.deepEqual(Arrows.read(start, 'Pháo (Đỏ) mạnh hơn, P2-5'), []); assert.deepEqual(Arrows.read(start, null), []);
  assert.equal(Arrows.change(start, 'a'.repeat(1490), 'h2e2'), null, 'no room left');
});
test('two taps draw; a tap that cannot be used says why and changes nothing', () => {
  Arrows.start('q'); assert.equal(Arrows.active('q'), true); assert.equal(Arrows.active('other'), false);
  assert.match(Arrows.tap(start, 'e4', '').message, /bấm một quân trước/);
  assert.deepEqual(Arrows.tap(start, 'b9', ''), {}); assert.deepEqual(Arrows.board('q', start, '').points.sort(), ['a7', 'c7']);
  assert.match(Arrows.tap(start, 'e4', '').message, /không tới được/);
  assert.deepEqual(Arrows.tap(start, 'h2', ''), {}, 'another piece is chosen instead'); assert.equal(Arrows.board('q', start, '').chosen, 'h2');
  assert.deepEqual(Arrows.board('q', start, '', {showTargets:false}).points, [], 'the setting that hides the points a piece can reach holds here too');
  assert.deepEqual(Arrows.tap(start, 'h9', 'Xong'), {answer:'Xong. Pháo Đỏ ăn Mã (P2.7).'});
  assert.deepEqual(Arrows.board('other', start, 'Pháo Đỏ ăn Mã (P2.7).'), {arrows:['h2h9']}, 'the arrows stay after the drawing');
  Arrows.start('q'); assert.equal(Arrows.active('q'), false);
});

// ---- The engine on the device ----
const MATE_IN_ONE = '4k4/R8/1R7/9/9/9/9/9/9/3K5 w', HANGING = 'r4k3/9/9/9/1R7/9/9/9/9/3K5 w';
test('the device gives the best moves in order, each with an exact score and a line that replays', () => {
  for (const pos of [...positions(2, 40)]) {
    const own = pos.legalMoves().at(-1), raw = Review.lines(pos, {selected:own, maxMs:400}), answer = Engine.lines(pos, own, () => raw);
    assert.equal(raw.complete, true); assert.ok(raw.depth >= 1); assert.equal(answer.fallback, true); assert.equal(answer.engine_name, 'Máy trên thiết bị');
    assert.equal(answer.candidates.length, Math.min(3, pos.legalMoves().length)); assert.equal(answer.selected.move, own);
    const scores = raw.lines.map(line => line.score); if (raw.lines.every(line => line.score_type === 'heuristic_cp')) assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
    for (const line of [...answer.candidates, answer.selected]) { assert.equal(line.bound, 'exact'); let p = pos; for (const move of line.pv) p = p.play(move); }
  }
});
test('no move left out is better than the three shown', () => {
  const pos = XQ.Position.fromFen('r1eakae1r/9/1ch4c1/p1p1p1p1p/9/2P3h2/P3P1P1P/1C2C1H2/9/RHEAKAE1R w');
  const three = Review.lines(pos, {maxMs:20000}), all = Review.lines(pos, {count:99, maxMs:20000}); assert.deepEqual([three.depth, all.depth], [4, 4]);
  assert.equal(all.lines.length, pos.legalMoves().length); assert.deepEqual(three.lines.map(line => line.score), all.lines.slice(0, 3).map(line => line.score));
});
test('a mate, a hanging Chariot and an unfinished search are told as they are', () => {
  const mate = Review.lines(MATE_IN_ONE); assert.deepEqual([mate.lines[0].score_type, mate.lines[0].score], ['mate', 1]);
  const pos = XQ.Position.fromFen(HANGING), raw = Review.lines(pos, {selected:'b5a5'});
  assert.equal(raw.selected.pv[1], 'a9a5'); assert.ok(raw.lines[0].score - raw.selected.score >= XQ.VALUES.r);
  const none = Review.lines(pos, {maxMs:0}); assert.equal(none.complete, false); assert.deepEqual(Engine.lines(pos, null, () => none).candidates, []);
  assert.throws(() => Review.lines(pos, {selected:'a0a1'}), /không hợp lệ/);
});

// ---- A score in words ----
test('a score says who is better, for the learner or for Red and Black, and never more than the engine knows', () => {
  const cp = (score, bound) => ({score, bound, score_type:'cp'}), mate = (score, bound) => ({score, bound, score_type:'mate'});
  for (const [line, turn, me, text, en] of [
    [cp(0), 'w', 'w', 'Hai bên ngang nhau · 0 điểm', 'The sides are equal · 0 points'],
    [cp(1), 'w', 'w', 'Bạn hơn rất ít · 1 điểm', 'You are barely ahead · 1 point'],
    [cp(120), 'w', 'w', 'Bạn nhỉnh hơn · 120 điểm', 'You are slightly better · 120 points'],
    [cp(-120), 'w', 'w', 'Đối thủ nhỉnh hơn · 120 điểm', 'Your opponent is slightly better · 120 points'],
    [cp(120), 'b', 'w', 'Đối thủ nhỉnh hơn · 120 điểm', 'Your opponent is slightly better · 120 points'],
    [cp(-300), 'b', null, 'Đỏ có lợi rõ · 300 điểm', 'Red is clearly better · 300 points'],
    [cp(500), 'b', null, 'Đen thắng thế · 500 điểm', 'Black is winning · 500 points'],
    [cp(300, 'lowerbound'), 'w', 'w', 'Bạn có lợi rõ · ít nhất 300 điểm', 'You are clearly better · at least 300 points'],
    [cp(300, 'upperbound'), 'w', 'w', 'Bạn có lợi rõ · nhiều nhất 300 điểm', 'You are clearly better · at most 300 points'],
    [cp(-300, 'lowerbound'), 'w', 'w', 'Đối thủ có lợi rõ · nhiều nhất 300 điểm', 'Your opponent is clearly better · at most 300 points'],
    [cp(-300, 'upperbound'), 'w', 'w', 'Đối thủ có lợi rõ · ít nhất 300 điểm', 'Your opponent is clearly better · at least 300 points'],
    [mate(2), 'w', 'w', 'Bạn chiếu hết trong 2 nước', 'You mate in 2'],
    [mate(-3), 'w', 'w', 'Đối thủ chiếu hết trong 3 nước', 'Your opponent mates in 3'],
    [mate(3, 'lowerbound'), 'w', null, 'Đỏ chiếu hết trong 3 nước hoặc nhanh hơn', 'Red mates in 3 or faster'],
    [mate(3, 'upperbound'), 'w', 'w', 'Máy chưa tính xong điểm của nước này', 'The engine has not finished scoring this move'],
  ]) { assert.equal(Lines.worth(line, turn, me), text); assert.equal(inEnglish(text), en); }
});
test('a line is walked on the board move by move, stops after five and says so', () => {
  const pv = ['h2e2', 'h9g7', 'h0g2', 'i9h9', 'i0h0', 'b9c7', 'h0h6'], steps = Lines.walk(start, {move:'h2e2', pv}, 'w');
  assert.equal(steps.length, 6); assert.equal(steps[0].mark, 'h2e2'); assert.equal(steps[0].fen, start.fen());
  let pos = start; pv.slice(0, 5).forEach((move, i) => { pos = pos.play(move); assert.equal(steps[i + 1].fen, pos.fen()); assert.equal(steps[i + 1].last, move); });
  assert.deepEqual(steps[1].text, ['Bạn đi Pháo.']); assert.deepEqual(steps[2].text, ['Đối thủ đi Mã.']); assert.match(steps[5].text[1], /chỉ hiện 5 nước đầu/);
  assert.deepEqual(Lines.walk(start, {move:'h2e2', pv:pv.slice(0, 2)}, null).map(step => step.text[0]).slice(1), ['Đỏ đi Pháo.', 'Đen đi Mã.']);
});

// ---- The page ----
const response = data => ({ok:true, status:200, headers:{get:() => 'application/json'}, json:async () => data});
async function settle() { for (let i = 0; i < 60; i++) await Promise.resolve(); await new Promise(done => setImmediate(done)); for (let i = 0; i < 60; i++) await Promise.resolve(); }
async function page({state = CC.fresh(), hash = '#learn', account = false, analyze = null} = {}) {
  const listeners = {}, elements = new Map(), storage = new Map([['co-chill-v4-browser', JSON.stringify(state)]]), asked = [], searched = [];
  const element = id => { if (!elements.has(id)) elements.set(id, {innerHTML:'', textContent:'', hidden:false, dataset:{}, classList:{toggle(){}}, setAttribute(){}, focus(){}}); return elements.get(id); };
  let revision = 0, remote = state;
  const fetcher = async (url, options = {}) => {
    if (url === '/api/session') return response(account ? {authenticated:true, user:{id:'u1', username:'u1', role:'user'}, csrfToken:'t'} : {authenticated:false});
    if (url === '/api/content') return response({puzzles:[]});
    if (url === '/api/state' && options.method === 'PUT') { remote = JSON.parse(options.body).state; return response({revision:++revision}); }
    if (url === '/api/state') return response({revision, state:remote});
    if (url === '/api/engine/analyze') { asked.push({...JSON.parse(options.body), synced:plain(remote.session || null)}); return response(analyze(JSON.parse(options.body))); }
    throw new Error('Unexpected request ' + url);
  };
  const document = {getElementById:element, documentElement:{dataset:{}, lang:'vi'}, body:{classList:{toggle(){}}}, querySelector:() => null, querySelectorAll:() => [], addEventListener:(name, fn) => (listeners[name] ??= []).push(fn), hidden:false};
  const sandbox = {CC, XQ, CCSteps:Steps, FIXTURES, document, location:{hash}, console, Date, AbortController, CoChillCloud:{...Cloud, Client:class extends Cloud.Client { constructor(options) { super({...options, fetcher}); } }},
    localStorage:{getItem:key => storage.get(key) || null, setItem:(key, value) => storage.set(key, value), removeItem:key => storage.delete(key)}, setInterval(){}, setTimeout:(run, ms) => { if (ms === 30) setImmediate(run); return 1; }, clearTimeout(){}, confirm:() => true,
    CoChillEngine:Engine, CCLocalReview:{...Review, lines:(pos, options) => { searched.push(pos.fen()); return Review.lines(pos, {...options, maxMs:60}); }}, FormData:class extends Map { getAll(){ return []; } }, addEventListener(){}, scrollTo(){}};
  sandbox.window = sandbox; vm.createContext(sandbox);
  for (const file of ['answer-arrows.js', 'engine-lines.js', 'app.js', 'v5-ui.js']) vm.runInContext(source(file), sandbox, {filename:file});
  await settle();
  const click = async (selector, dataset) => { const button = {dataset, textContent:'', setAttribute(){}, closest:wanted => wanted === selector ? button : null}; for (const listener of listeners.click || []) await listener({target:button, preventDefault(){}}); await settle(); };
  const run = code => vm.runInContext(code, sandbox);
  return {run, asked, searched, element, html:() => element('main').innerHTML, state:() => plain(run('state')), square:name => click('[data-square]', {square:name}), action:(action, value = '') => click('[data-action]', {action, value}), lines:(lines, value) => click('[data-lines]', {lines, value})};
}
const puzzle = FIXTURES.find(p => p.id && XQ.Position.fromFen(p.fen).legalMoves().length > 6), own = XQ.Position.fromFen(puzzle.fen).legalMoves().find(move => move !== puzzle.solution);
function learning(stage, more = {}) {
  const state = CC.fresh(); state.session = {...CC.createSession(puzzle, {source:'lesson', firstExposure:true}), stage};
  if (stage !== 'reflect') Object.assign(state.session, {answers:['a', 'b', 'c'], firstAnswers:['a', 'b', 'c'], candidate:own, firstCandidate:own});
  Object.assign(state.session, more); return state;
}
test('in an exercise an arrow becomes the answer to the open question, and the move is still to be chosen', async () => {
  const app = await page({state:learning('reflect')}), move = own;
  assert.match(app.html(), /data-action="draw"[^>]*aria-pressed="false"/); assert.equal((app.html().match(/data-action="draw"/g) || []).length, 1, 'only the open question has the button');
  await app.action('draw'); assert.match(app.html(), /aria-pressed="true"[^>]*>.*Vẽ xong/);
  await app.square(move.slice(0, 2)); await app.square(move.slice(2));
  const text = Arrows.words(XQ.Position.fromFen(puzzle.fen), move); assert.deepEqual(app.state().session.answers, [text + '.', '', '']);
  assert.equal(app.state().session.candidate || null, null, 'an arrow is not the move'); assert.match(app.html(), /class="board-overlay drawn"/);
  await app.action('ask', '1'); assert.doesNotMatch(app.html(), /board-overlay drawn/, 'each question shows its own arrows');
  await app.square(move.slice(0, 2)); await app.square(move.slice(2)); assert.equal(app.state().session.candidate, move, 'without the button a tap chooses the move, as before');
  await app.action('ask', '0'); await app.action('erase', move); assert.equal(app.state().session.answers[0], '');
  assert.deepEqual(plain(CC.sanitize(app.state()).session.answers), ['', '', '']);
});
test('the engine\'s moves are offered only in the explanation', async () => {
  for (const [stage, shown] of [['reflect', false], ['retry', false], ['parked', false], ['explain', true]]) {
    const app = await page({state:learning(stage)}); assert.equal(/engine-lines/.test(app.html()), shown, stage); assert.equal(app.searched.length + app.asked.length, 0, 'nothing is searched before it is asked for');
  }
});
test('a guest gets the device, no request leaves, and the learner\'s own move is judged too', async () => {
  const app = await page({state:learning('explain')}); const before = JSON.stringify(app.state());
  await app.lines('ask'); assert.deepEqual(app.searched, [XQ.Position.fromFen(puzzle.fen).fen()]); assert.equal(app.asked.length, 0);
  const box = app.element('lines-body').innerHTML; assert.match(box, /Máy trên thiết bị/); assert.match(box, /Nước bạn chọn/); assert.match(box, /độ sâu \d/); assert.match(box, /không phải Elo/);
  assert.equal(JSON.stringify(app.state()), before, 'nothing is saved');
  await app.lines('show', '1'); assert.match(app.html(), /← Quay lại lời giải/); assert.match(app.html(), /Thế cờ lúc đó/);
  await app.lines('next'); assert.match(app.html(), /Nước đang xem/); await app.lines('close'); assert.doesNotMatch(app.html(), /← Quay lại lời giải/);
  await app.lines('ask'); assert.equal(app.searched.length, 1, 'the answer is kept for this tab');
});
const strong = body => { const pos = (body.moves || []).reduce((p, move) => p.play(move), XQ.Position.fromFen(body.fen)), line = (move, score) => ({move, pv:[move], score, score_type:'cp', bound:'exact', depth:14, perspective:pos.turn});
  return {status:'ready', fallback:false, engine_name:'Pikafish test', turn:pos.turn, best_move:pos.legalMoves()[0], candidates:pos.legalMoves().slice(0, 3).map((move, i) => line(move, 90 - i * 40)), selected:body.selectedMove ? line(body.selectedMove, -30) : null, search:{depth:14}}; };
test('signed in, Pikafish is asked about this exercise after the answers were synced; its place is never taken by the device', async () => {
  // The learner has just answered: the account does not have the answers yet, and the server would refuse to open anything.
  const app = await page({state:learning('reflect'), account:true, analyze:strong}); app.run(`Object.assign(state.session, ${JSON.stringify({...learning('explain').session, id:undefined})}); save(); render()`); await app.lines('ask');
  assert.equal(app.asked.length, 1); const {synced, ...body} = app.asked[0];
  assert.deepEqual(body, {purpose:'practice', fen:XQ.Position.fromFen(puzzle.fen).fen(), selectedMove:own, mode:'quick', requireStrong:true}); assert.equal(synced.stage, 'explain');
  assert.match(app.element('lines-body').innerHTML, /Pikafish test[\s\S]*độ sâu 14[\s\S]*Bạn nhỉnh hơn · 90 điểm/); assert.equal(app.searched.length, 0);
  const weak = await page({state:learning('explain'), account:true, analyze:body => ({...strong(body), fallback:true, status:'fallback'})}); await weak.lines('ask');
  assert.match(weak.element('lines-body').innerHTML, /Pikafish chưa sẵn sàng/); assert.doesNotMatch(weak.element('lines-body').innerHTML, /điểm<\/p>/); assert.equal(weak.searched.length, 0);
});
const PLAYED = ['h2e2', 'h9g7', 'h0g2', 'i9h9', 'i0h0', 'b9c7', 'b0c2', 'c6c5', 'a0a1', 'a9a8', 'g3g4', 'g6g5'];
function finished({moments, done = false, over = true} = {}) {
  let pos = start; const moves = PLAYED.map(move => { const before = pos.fen(), side = pos.turn; pos = pos.play(move); return {move, before, after:pos.fen(), side}; }), state = CC.fresh();
  const moment = {id:'g1-p6', title:'Nước 4 của bạn', fen:moves[6].before, solution:'h0h6', alternatives:[], skill:'material', source:'game-local', gameId:'g1', ply:6, kind:'loss', loss:200, what:'x', why:'y', how:'z', played:{move:'b0c2', pv:['b0c2']}, pv:['h0h6']};
  state.games = [{id:'g1', title:'Ván thử', mode:'bot', player:'w', depth:1, initialFen:XQ.START_FEN, fen:pos.fen(), moves, status:{over, winner:over ? 'w' : null, reason:over ? 'Xin thua' : ''}, clock:{enabled:false}, createdAt:'2026-12-27T00:00:00Z', ...(moments ? {moments:[moment], analysis:{at:1, positions:6, fallback:true, engineName:'Máy trên thiết bị'}} : {})}];
  if (done) state.records['g1-p6'] = {puzzleId:'g1-p6', seenCount:1, attempts:[{id:'try-1', startedAt:'2026-12-28T01:00:00Z', completedAt:'2026-12-28T01:05:00Z', success:true, assisted:false, answers:['a', 'b', 'c'], candidate:'h0h6'}]};
  return state;
}
test('in a finished game the moves open away from what the learner has yet to think about', async () => {
  const at = async (app, ply) => { await app.action('replay-jump', String(ply)); return app.html(); };
  const fresh = await page({state:finished(), hash:'#replay/g1'}); assert.match(await at(fresh, 3), /Hãy để máy xem lại ván này trước/); assert.doesNotMatch(fresh.html(), /data-lines="ask"/);
  const app = await page({state:finished({moments:true}), hash:'#replay/g1'});
  const open = []; for (let ply = 0; ply <= PLAYED.length; ply++) { const html = await at(app, ply); open.push(/data-lines="ask"/.test(html)); if (!open.at(-1)) assert.match(html, /bạn chưa luyện/); }
  // The move to think about is number 6. A line shows five half-moves, so one from 2 or later could contain it; 7 shows what the mistake allowed.
  assert.deepEqual(open, [true, true, false, false, false, false, false, false, true, true, true, true, true]);
  const learned = await page({state:finished({moments:true, done:true}), hash:'#replay/g1'}); assert.match(await at(learned, 6), /data-lines="ask"/);
});
test('a finished game asks Pikafish with the record up to this position; a branch and a live game get nothing', async () => {
  const app = await page({state:finished({moments:true, done:true}), hash:'#replay/g1', account:true, analyze:strong}); await app.action('replay-jump', '2'); await app.lines('ask');
  const {synced, ...body} = app.asked[0]; assert.deepEqual(body, {purpose:'review', gameId:'g1', fen:XQ.START_FEN, moves:PLAYED.slice(0, 2), selectedMove:'h0g2', mode:'quick', requireStrong:true});
  assert.match(app.element('lines-body').innerHTML, /Nước trong ván/); await app.lines('show', '0'); assert.match(app.html(), /← Quay lại ván/); assert.doesNotMatch(app.html(), /board-square[^>]*data-square="a0"[^>]*aria-label="[^"]*" >/, 'the board only shows');
  await app.action('replay-jump', '1'); assert.doesNotMatch(app.html(), /← Quay lại ván/, 'another position closes the line');
  await app.square('b9'); await app.square('c7'); assert.match(app.html(), /Bạn đang thử một nhánh khác/); assert.doesNotMatch(app.html(), /engine-lines/);
  const live = finished({moments:true, done:true}); live.games.push({...finished({over:false}).games[0], id:'g2'}); const playing = await page({state:live, hash:'#replay/g1'}); assert.doesNotMatch(playing.html(), /engine-lines/);
});

(async () => { for (const {name, fn} of tests) { try { await fn(); console.log('PASS ' + name); } catch (error) { console.error('FAIL ' + name); throw error; } } console.log(tests.length + ' arrow and engine-line checks passed.'); })().catch(error => { console.error(error); process.exitCode = 1; });
