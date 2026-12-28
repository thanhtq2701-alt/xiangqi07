'use strict';
// The on-device review of a guest's game (web/local-review.js), and the analysis page that uses it.
// Each position has an answer that can be checked by hand; every line shown must replay through the rules.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const XQ = require('../web/xiangqi.js');
const Engine = require('../web/engine-client.js');
const Review = require('../web/local-review.js');
const CC = {...require('../web/learning.js'), ...require('../web/experience.js'), ...require('../web/game-tools.js')};
const tests = []; const test = (name, fn) => tests.push({name, fn});
const line = (result, move) => result.ranked.find(x => x.move === move);
function replay(fen, pv) { let pos = XQ.Position.fromFen(fen); for (const move of pv) pos = pos.play(move); return pos; }

// Red to move in all of them. Two Chariots mate on the last ranks; the mirrored position threatens Red the same way.
const HANGING = 'r4k3/9/9/9/1R7/9/9/9/9/3K5 w';
const PROTECTED = '3k5/4r4/9/4p4/9/9/4R4/9/9/5K3 w';
const MATE_IN_ONE = '4k4/R8/1R7/9/9/9/9/9/9/3K5 w';
const MATE_THREAT = '3k5/9/9/4P4/7R1/9/9/1r7/r8/4K4 w';

test('a Chariot left to be taken is shown as lost, with the capture as evidence', () => {
  const result = Review.analyze(HANGING, {selected:'b5a5'});
  assert.equal(result.complete, true);
  assert.deepEqual(line(result, 'b5a5').pv, ['b5a5', 'a9a5']);
  assert.ok(result.ranked[0].score - line(result, 'b5a5').score >= XQ.VALUES.r);
});
test('taking a protected Soldier with a Chariot is never recommended, although a greedy search does', () => {
  assert.equal(XQ.analyze(XQ.Position.fromFen(PROTECTED), {depth:1}).bestMove, 'e3e6');
  const result = Review.analyze(PROTECTED, {selected:'e3e6'});
  assert.notEqual(result.bestMove, 'e3e6');
  assert.equal(line(result, 'e3e6').pv[1], 'e8e6');
});
test('a checkmate that was there is found, and it is checkmate by the rules', () => {
  const result = Review.analyze(MATE_IN_ONE, {selected:'d0d1'});
  assert.deepEqual([result.ranked[0].score_type, result.ranked[0].score], ['mate', 1]);
  const mates = result.ranked.filter(x => x.score_type === 'mate' && x.score === 1);
  assert.ok(mates.some(x => x.move === 'b7b9'));
  for (const {pv} of mates) { const status = replay(MATE_IN_ONE, pv).status(); assert.equal(status.over && status.winner, 'w'); }
});
test('a move that lets the opponent mate at once is marked, and never offered as an answer', () => {
  const result = Review.analyze(MATE_THREAT, {selected:'h5h6'});
  assert.deepEqual([line(result, 'h5h6').score_type, line(result, 'h5h6').score, line(result, 'h5h6').pv], ['mate', -1, ['h5h6', 'b2b0']]);
  const after = replay(MATE_THREAT, [result.bestMove]);
  for (const reply of after.legalMoves()) assert.equal(after.play(reply).status().over, false, `${result.bestMove} still allows ${reply}`);
});
test('every line replays through the rules, for the side to move', () => {
  for (const fen of [HANGING, PROTECTED, MATE_IN_ONE, MATE_THREAT, XQ.START_FEN]) {
    const result = Review.analyze(fen, {selected:XQ.Position.fromFen(fen).legalMoves()[0], maxMs:10000});
    assert.equal(result.ranked.length, XQ.Position.fromFen(fen).legalMoves().length);
    for (const item of result.ranked) replay(fen, item.pv);
  }
});
test('when time runs out nothing is ranked, so nothing half-checked can be taught', () => {
  const result = Review.analyze(XQ.START_FEN, {maxMs:0});
  assert.deepEqual([result.complete, result.ranked, result.bestMove], [false, [], null]);
});
test('evidence for the page keeps every equally good answer and the move played', () => {
  const pos = XQ.Position.fromFen(HANGING), checked = Engine.device(pos, 'b5a5', Review.analyze);
  assert.equal(checked.selected.move, 'b5a5');
  assert.ok(checked.candidates.length > 3);
  for (const item of checked.candidates) assert.ok(Engine.difference(checked.candidates[0], item) <= Review.SAME);
  const late = Engine.device(pos, 'b5a5', (p, options) => Review.analyze(p, {...options, maxMs:0}));
  assert.deepEqual([late.status, late.candidates, late.selected], ['incomplete', [], null]);
});
test('a mistake is a mate missed, a mate allowed or material lost; a decided game teaches nothing new', () => {
  const cp = (move, score) => ({move, score, score_type:'cp', bound:'exact'}), mate = (move, score) => ({move, score, score_type:'mate', bound:'exact'});
  assert.deepEqual(Engine.mistake(mate('a', 1), cp('b', 300)), {kind:'missed_mate', mateIn:1, loss:null});
  assert.deepEqual(Engine.mistake(cp('a', 20), mate('b', -2)), {kind:'allowed_mate', mateIn:2, loss:null});
  assert.deepEqual(Engine.mistake(cp('a', 20), cp('b', -430)), {kind:'loss', loss:450});
  assert.equal(Engine.mistake(cp('a', 20), cp('b', -20)), null);
  assert.equal(Engine.mistake(cp('a', 20), cp('a', 20)), null);
  assert.equal(Engine.mistake(mate('a', 2), mate('b', 4)), null);
  assert.equal(Engine.mistake(mate('a', -3), mate('b', -1)), null);
  assert.equal(Engine.mistake(mate('a', 9), cp('b', 300)), null);
  assert.equal(Engine.mistake({...cp('a', 20), bound:'lowerbound'}, cp('b', -430)), null);
  assert.equal(Engine.mistake({...mate('a', 1), bound:'lowerbound'}, cp('b', 0)), null);
  assert.equal(Engine.mistake(cp('a', -1200), cp('b', -1700), {decided:900}), null);
  assert.equal(Engine.mistake(cp('a', 1900), cp('b', 1000), {decided:900}), null);
  assert.equal(Engine.mistake(cp('a', -1200), mate('b', -1), {decided:900}), null);
});

// The real app with a minimal page. Timers run, because the review gives the page a turn between positions.
function app({level = 'intermediate', moves = [], fen = XQ.START_FEN, player = 'w'} = {}) {
  const elements = new Map(), listeners = {}, storage = new Map(), toasts = [];
  const element = id => { if (!elements.has(id)) elements.set(id, {innerHTML:'', textContent:'', hidden:true, dataset:{}, classList:{toggle(){}}, setAttribute(){}, focus(){}}); return elements.get(id); };
  const document = {getElementById:element, documentElement:{dataset:{}}, body:{classList:{toggle(){}}}, querySelector:() => null, querySelectorAll:() => [], addEventListener:(name, fn) => (listeners[name] ??= []).push(fn), hidden:false};
  const sandbox = {CC, XQ, FIXTURES:[], document, location:{hash:'#home'}, console, Date, AbortController, performance, CoChillEngine:Engine, CCLocalReview:Review,
    localStorage:{getItem:key => storage.get(key) || null, setItem:(key, value) => storage.set(key, value), removeItem:key => storage.delete(key)},
    setInterval(){}, setTimeout:(fn, ms) => ms ? 1 : setImmediate(fn), clearTimeout(){}, confirm:() => true, addEventListener(){}, scrollTo(){}};
  sandbox.window = sandbox; vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../web/app.js'), 'utf8'), sandbox, {filename:'app.js'});
  const run = source => vm.runInContext(source, sandbox);
  let pos = XQ.Position.fromFen(fen); const history = [];
  for (const move of moves) { const next = pos.play(move); history.push({move, before:pos.fen(), after:next.fen(), side:pos.turn}); pos = next; }
  sandbox.testGame = {id:'g1', title:'Ván với máy', createdAt:Date.now(), mode:'bot', player, depth:1, engineChoice:'local', initialFen:XQ.Position.fromFen(fen).fen(), fen:pos.fen(), moves:history,
    status:{over:true, winner:'b', reason:'Xin thua'}, clock:{w:0, b:0, last:0, enabled:false, increment:0}, invalidMoves:[]};
  run(`prefs=CC.preferences({...prefs,level:'${level}'});state.games.push(testGame);location.hash='#moments/g1';toast=text=>{testToasts.push(text)};`.replace('testToasts', 'window.testToasts=window.testToasts||[];testToasts'));
  return {run, element, toasts:() => sandbox.testToasts || [], game:() => run('state.games[0]')};
}
const HANG_GAME = {fen:'r4k3/9/9/9/1R7/9/9/9/9/3K5 w', moves:['b5a5', 'a9a5', 'd0d1']};

for (const level of ['new', 'beginner', 'intermediate']) test(`a guest at level "${level}" gets a review of the finished game on this device`, async () => {
  // Before 28/12/2026 a guest at the default level only got a message that an account was needed.
  const page = app({level, ...HANG_GAME});
  await page.run('analyzeGame(state.games[0])');
  const game = page.game();
  assert.deepEqual(page.toasts(), []);
  assert.equal(game.moments?.length, 1);
  const moment = game.moments[0];
  assert.deepEqual([moment.ply, moment.kind, moment.played.move, moment.played.pv], [0, 'loss', 'b5a5', ['b5a5', 'a9a5']]);
  assert.ok(moment.alternatives.includes(moment.solution) && moment.alternatives.length > 3);
  assert.equal(moment.source, 'game-local');
  assert.equal(game.analysis.fallback, true);
});
test('the review page names the engine honestly and shows no answer before reflection', async () => {
  const page = app(HANG_GAME);
  await page.run('analyzeGame(state.games[0])');
  const html = page.element('main').innerHTML, moment = page.game().moments[0];
  assert.match(html, /Máy trên thiết bị/);
  assert.match(html, new RegExp(`data-action="start" data-value="${moment.id}"`));
  const secret = CC.notateMove(XQ.Position.fromFen(moment.fen), moment.solution);
  assert.ok(!html.includes(secret), 'the suggested move must stay hidden on the list');
  assert.doesNotMatch(html, new RegExp(moment.solution));
});
test('a mate the learner missed comes back as an exercise that accepts any mate in one', async () => {
  const page = app({fen:MATE_IN_ONE, moves:['d0d1', 'e9f9']});
  await page.run('analyzeGame(state.games[0])');
  const moment = page.game().moments[0];
  assert.deepEqual([moment.kind, moment.mateIn], ['missed_mate', 1]);
  assert.ok(moment.alternatives.includes('b7b9'));
  for (const move of moment.alternatives) assert.equal(XQ.Position.fromFen(MATE_IN_ONE).play(move).status().over, true);
});
test('a game without a clear loss says so instead of inventing a mistake', async () => {
  const page = app({moves:['h2e2', 'h9g7', 'h0g2', 'b9c7']});
  await page.run('analyzeGame(state.games[0])');
  assert.equal(page.game().moments.length, 0);
  assert.match(page.element('main').innerHTML, /Chưa thấy nước nào làm mất quân rõ ràng/);
});
(async () => { let failed = 0; for (const {name, fn} of tests) try { await fn(); console.log('ok - ' + name); } catch (error) { failed++; console.error('not ok - ' + name + '\n' + error.stack); } console.log(`${tests.length - failed}/${tests.length} on-device review checks passed`); if (failed) process.exitCode = 1; })();
