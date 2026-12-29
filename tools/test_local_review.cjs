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
const Steps = require('../web/lesson-steps.js');
const CC = {...require('../web/learning.js'), ...require('../web/experience.js'), ...require('../web/game-tools.js')};
const tests = []; const test = (name, fn) => tests.push({name, fn});
const line = (result, move) => result.ranked.find(x => x.move === move);
function replay(fen, pv) { let pos = XQ.Position.fromFen(fen); for (const move of pv) pos = pos.play(move); return pos; }

// Red to move in all of them. Two Chariots mate on the last ranks; the mirrored position threatens Red the same way.
const HANGING = 'r4k3/9/9/9/1R7/9/9/9/9/3K5 w';
const PROTECTED = '3k5/4r4/9/4p4/9/9/4R4/9/9/5K3 w';
const MATE_IN_ONE = '4k4/R8/1R7/9/9/9/9/9/9/3K5 w';
const MATE_THREAT = '3k5/9/9/4P4/7R1/9/9/1r7/r8/4K4 w';
// The Horse on e5 shields its General: once a Chariot stands on that file it may not move. Attacked from the side it walks away.
const PIN = '1c2k4/9/9/9/4h4/9/8R/9/9/3K5 w';
// The Elephant on c0 blocks the last rank. Without it two checks in a row win the Chariot that stands behind the General.
const SKEWER = '5k3/9/9/9/9/1r7/9/9/8R/2EK5 w';
// Red is far ahead: two Chariots and a Horse against one Horse.
const WON = '4k4/9/4h4/9/9/9/2H6/9/R8/R2K5 w';
// The Horse on b3 can be taken, but when it runs to c5 the Chariot goes to c1 and wins the Cannon instead.
const STILL_THERE = '4k4/9/9/9/9/2c6/1h7/3K5/1R7/9 w';
// Taking the Chariot on g9 mates in three. The other good moves keep the lead and do not mate.
const TAKE_AND_MATE = '4k1rR1/4a4/9/5R3/9/9/9/5K3/9/9 w';

test('a Chariot left to be taken is shown as lost, with the capture as evidence', () => {
  const result = Review.analyze(HANGING, {selected:'b5a5'});
  assert.equal(result.complete, true);
  assert.deepEqual(line(result, 'b5a5').pv.slice(0, 2), ['b5a5', 'a9a5']);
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
test('a quiet move that wins a piece is found, and not only captures and checks', () => {
  // Until 29/12/2026 the review followed captures and checks only and called every move here equally good.
  const result = Review.analyze(PIN, {selected:'i3i5'}), after = replay(PIN, ['i3e3']);
  assert.equal(result.bestMove, 'i3e3');
  assert.equal(after.inCheck(), false);
  assert.deepEqual(after.legalMoves().filter(move => move.startsWith('e5')), [], 'the Horse is pinned');
  assert.equal(result.ranked[0].pv[2], 'e3e5');
  assert.ok(result.ranked[0].score - line(result, 'i3i5').score >= XQ.VALUES.h);
});
test('a piece lost only after two checks is seen as lost', () => {
  const result = Review.analyze(SKEWER, {selected:'c0a2'}), {pv, score} = line(result, 'c0a2');
  assert.deepEqual([pv[1], pv[3], pv[5]], ['b4b0', 'b0b1', 'b1i1']);
  assert.ok(result.ranked[0].score - score >= XQ.VALUES.r);
});
test('before a move is called a mistake it gets a second, deeper look', () => {
  // The first look sees only the Horse run away.
  assert.equal(Review.analyze(STILL_THERE, {selected:'d2d1'}).bestMove, 'd2d1');
  assert.equal(replay(STILL_THERE, ['d2d1', 'b3c5', 'b1c1', 'c5e4', 'c1c4']).board.includes('c'), false);
});
test('when the best move mates, only moves that mate as fast are answers', () => {
  const result = Review.analyze(TAKE_AND_MATE, {selected:'f2f1'}), answers = result.ranked.filter(x => x.answer);
  assert.deepEqual([result.bestMove, answers[0].score_type, answers[0].score], ['h9g9', 'mate', 3]);
  for (const {score_type, score} of answers) assert.deepEqual([score_type, score], ['mate', 3]);
  assert.equal(replay(TAKE_AND_MATE, answers[0].pv).status().winner, 'w');
});
test('every answer is clearly better than the move played, and as good as the best one, when it is looked at on its own', () => {
  for (const [fen, selected] of [[HANGING, 'b5a5'], [PROTECTED, 'e3e6'], [PIN, 'i3i5'], [SKEWER, 'c0a2']]) {
    const result = Review.analyze(fen, {selected}), played = Review.chance(line(result, selected).score), answers = result.ranked.filter(x => x.answer);
    assert.ok(answers.length && !answers.some(x => x.move === selected));
    for (const {move} of answers) {
      const own = Review.chance(line(Review.analyze(fen, {selected:move}), move).score);
      assert.ok(own - played >= Review.BETTER, `${fen} ${move} is no better than ${selected}`);
      assert.ok(Review.chance(result.ranked[0].score) - own <= Review.SAME + .02, `${fen} ${move} is worse than ${result.bestMove}`);
    }
  }
});
test('when nothing is clearly better the move played stays the answer, also when the game is already won', () => {
  for (const [fen, selected] of [[XQ.START_FEN, 'h2e2'], [WON, 'c3d5']]) {
    const result = Review.analyze(fen, {selected});
    assert.equal(result.bestMove, selected, fen);
    assert.deepEqual(result.ranked.filter(x => x.answer).map(x => x.move), [selected]);
  }
});
test('one position stays cheap enough for a phone', () => {
  // Counted in positions visited, which is the same on every device. A review looks at up to 60 of them.
  for (const [fen, selected] of [[XQ.START_FEN, 'b2b9'], [HANGING, 'b5a5'], [PIN, 'i3i5'], ['r1ea1aehr/4k2C1/h8/2p1p1p1p/p8/1C7/P1P1P1P1P/R3E4/9/1cEAKA1R1 b', 'a9b9']]) {
    const {nodes} = Review.analyze(fen, {selected, maxMs:20000});
    assert.ok(nodes < 20000, `${fen}: ${nodes}`);
  }
});
test('every line replays through the rules, for the side to move', () => {
  for (const fen of [HANGING, PROTECTED, MATE_IN_ONE, MATE_THREAT, PIN, SKEWER, WON, XQ.START_FEN]) {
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
  assert.ok(checked.candidates.every(item => Review.chance(checked.candidates[0].score) - Review.chance(item.score) <= Review.SAME));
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
  assert.deepEqual(Engine.mistake(mate('a', 1), mate('b', 2)), {kind:'missed_mate', mateIn:1, loss:null}, 'a mate in one is always worth seeing');
  assert.equal(Engine.mistake(mate('a', 1), mate('b', 1)), null);
  assert.equal(Engine.mistake(mate('a', -3), mate('b', -1)), null);
  assert.equal(Engine.mistake(mate('a', 9), cp('b', 300)), null);
  assert.equal(Engine.mistake({...cp('a', 20), bound:'lowerbound'}, cp('b', -430)), null);
  assert.equal(Engine.mistake({...mate('a', 1), bound:'lowerbound'}, cp('b', 0)), null);
  assert.equal(Engine.mistake(cp('a', -1200), cp('b', -1700), {decided:900}), null);
  assert.equal(Engine.mistake(cp('a', 1900), cp('b', 1000), {decided:900}), null);
  assert.equal(Engine.mistake(cp('a', -1200), mate('b', -1), {decided:900}), null);
});

// The real app with a minimal page. Timers run, because the review gives the page a turn between positions.
function app({level = 'intermediate', moves = [], fen = XQ.START_FEN, player = 'w', review = Review, cloud = null} = {}) {
  const elements = new Map(), listeners = {}, storage = new Map(), toasts = [];
  const element = id => { if (!elements.has(id)) elements.set(id, {innerHTML:'', textContent:'', hidden:true, dataset:{}, classList:{toggle(){}}, setAttribute(){}, focus(){}}); return elements.get(id); };
  const document = {getElementById:element, documentElement:{dataset:{}}, body:{classList:{toggle(){}}}, querySelector:() => null, querySelectorAll:() => [], addEventListener:(name, fn) => (listeners[name] ??= []).push(fn), hidden:false};
  const sandbox = {CC, XQ, FIXTURES:[], document, location:{hash:'#home'}, console, Date, AbortController, performance, CoChillEngine:Engine, CCLocalReview:review, CCSteps:Steps,
    localStorage:{getItem:key => storage.get(key) || null, setItem:(key, value) => storage.set(key, value), removeItem:key => storage.delete(key)},
    setInterval(){}, setTimeout:(fn, ms) => ms ? 1 : setImmediate(fn), clearTimeout(){}, confirm:() => true, addEventListener(){}, scrollTo(){}};
  if (cloud) sandbox.CCCloudUI = {snapshot:() => ({client:cloud}), refreshChrome(){}, save(){}};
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
  assert.deepEqual([moment.ply, moment.kind, moment.played.move, moment.played.pv.slice(0, 2)], [0, 'loss', 'b5a5', ['b5a5', 'a9a5']]);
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
test('a guest gets a quiet winning move back as an exercise, with the pinned piece as its reason', async () => {
  const page = app({fen:PIN, moves:['i3i5', 'e5d7']});
  await page.run('analyzeGame(state.games[0])');
  const moment = page.game().moments[0], told = Steps.moment(moment).map(step => step.text.join(' '));
  assert.deepEqual([moment.kind, moment.solution], ['loss', 'i3e3']);
  assert.ok(told.some(text => text.includes('Nước này bỏ lỡ cơ hội ăn Mã.')) && told.some(text => text.includes('Bạn ăn được Mã mà không mất quân nào.')), told.join(' / '));
});
test('a difference that the board cannot show is not reported to a guest', async () => {
  const quiet = {...Review, analyze:(pos, {selected}) => ({bestMove:'b5b6', depth:4, complete:true, ranked:[{move:'b5b6', score:300, score_type:'heuristic_cp', bound:'exact', answer:true, pv:['b5b6', 'f9f8']}, {move:selected, score:0, score_type:'heuristic_cp', bound:'exact', answer:false, pv:[selected]}]})};
  const page = app({fen:HANGING, moves:['d0d1', 'f9f8'], review:quiet});
  await page.run('analyzeGame(state.games[0])');
  assert.equal(page.game().analysis.positions, 1); assert.equal(page.game().moments.length, 0);
});
test('a game without a clear loss says so instead of inventing a mistake', async () => {
  const page = app({moves:['h2e2', 'h9g7', 'h0g2', 'b9c7']});
  await page.run('analyzeGame(state.games[0])');
  assert.equal(page.game().moments.length, 0);
  assert.match(page.element('main').innerHTML, /Chưa thấy nước nào làm mất quân rõ ràng/);
});
// A signed-in learner. This Pikafish writes down which moves it was asked about and finds every move fine, except where
// `scores` gives [best, played] for a ply: a number, or 'mate n'.
function pikafish(scores = {}) {
  const asked = [], client = {session:{authenticated:true}, pending:false, request:async (path, {body}) => {
    const line = {move:body.selectedMove, score:0, score_type:'cp', bound:'exact', pv:[body.selectedMove]};
    asked.push(body.moves.length);
    const pair = scores[body.moves.length];
    if (pair) {
      const pos = body.moves.reduce((p, move) => p.play(move), XQ.Position.fromFen(body.fen)), other = pos.legalMoves().find(move => move !== line.move);
      const [best, played] = [other, line.move].map((move, i) => ({move, pv:[move], bound:'exact', ...(typeof pair[i] === 'number' ? {score:pair[i], score_type:'cp'} : {score:Number(pair[i].slice(5)), score_type:'mate'})}));
      return {engine:'pikafish', engine_name:'Pikafish', fallback:false, status:'ready', best_move:other, candidates:[best], selected:played, search:{depth:12}};
    }
    return {engine:'pikafish', engine_name:'Pikafish', fallback:false, status:'ready', best_move:line.move, candidates:[line], selected:line, search:{depth:12}};
  }};
  return {asked, client};
}
// The Chariot is lost on the first move; the Generals then walk up and down.
const LONG_GAME = turns => ({fen:HANGING, moves:['b5a5', 'a9a5', ...Array.from({length:turns - 1}, (_, i) => i % 2 ? ['d1d0', 'f8f9'] : ['d0d1', 'f9f8']).flat()]});
test('in a long game Pikafish looks at the moves this device suspects, then at the latest ones, in the order they were played', async () => {
  // Until 29/12/2026 it got the 20 latest moves, so a Chariot lost early was never seen.
  const {asked, client} = pikafish(), page = app({...LONG_GAME(30), cloud:client});
  await page.run('analyzeGame(state.games[0])');
  assert.deepEqual(page.toasts(), []);
  assert.deepEqual(asked, [0, ...Array.from({length:19}, (_, i) => 22 + i * 2)]);
  const {analysis, moments} = page.game();
  assert.deepEqual([analysis.positions, analysis.picked, analysis.fallback], [20, true, false]);
  assert.equal(moments.length, 0, 'only Pikafish decides what was a mistake');
  assert.match(page.element('main').innerHTML, /Pikafish · đã xem lại 20\/30 nước · chỉ những nước máy thấy đáng xem nhất</);
});
test('a game that fits is sent whole, without a look by the device first', async () => {
  const {asked, client} = pikafish(), never = {...Review, analyze:() => { throw new Error('not needed'); }}, page = app({...LONG_GAME(20), cloud:client, review:never});
  await page.run('analyzeGame(state.games[0])');
  assert.deepEqual(page.toasts(), []);
  assert.deepEqual([asked.length, asked[0], !!page.game().analysis.picked], [20, 0, false]);
});
test('with more suspects than places the largest go first, and a move the device had no time for is no suspect', async () => {
  const size = ply => ply === 0 ? 900 : ply < 50 ? 300 + ply : 0;
  let turn = 0; const review = {...Review, analyze:(pos, {selected}) => {
    const ply = 2 * turn++, exact = {score_type:'heuristic_cp', bound:'exact'}, other = pos.legalMoves().find(move => move !== selected);
    if (ply === 48) return {bestMove:null, depth:0, complete:false, ranked:[]};
    const played = {move:selected, score:0, answer:!size(ply), pv:[selected], ...exact};
    return {bestMove:size(ply) ? other : selected, depth:3, complete:true, ranked:size(ply) ? [{move:other, score:size(ply), answer:true, pv:[other], ...exact}, played] : [played]};
  }};
  const {asked, client} = pikafish(), page = app({...LONG_GAME(30), cloud:client, review});
  await page.run('analyzeGame(state.games[0])');
  assert.deepEqual(asked, [0, ...Array.from({length:19}, (_, i) => 10 + i * 2)]);
});
test('Pikafish reports nothing from a decided position, except a checkmate the learner missed', async () => {
  // Before, a move from +1488 to +1117 came first although a level position was thrown away in the same game.
  const {client} = pikafish({0:[337, -23], 2:[1488, 1117], 4:[-600, -1400], 6:[900, -100], 8:['mate 1', 1200], 10:[-499, -800], 12:[-500, -800], 14:[620, 499], 16:[620, 500], 18:[-700, 'mate -2'], 20:[40, 'mate -2']});
  const page = app({...LONG_GAME(14), cloud:client});
  await page.run('analyzeGame(state.games[0])');
  assert.deepEqual(page.toasts(), []);
  assert.deepEqual(Array.from(page.game().moments, m => m.ply + ' ' + m.kind), ['0 loss', '6 loss', '8 missed_mate', '10 loss', '14 loss', '20 allowed_mate']);
  assert.match(page.element('main').innerHTML, /Khi ván đã nghiêng hẳn về một bên, trang chỉ nhắc lúc bạn bỏ lỡ chiếu hết trong ba nước\./);
});
test('a game with only decided positions does not claim that no piece was lost; a guest and an older review keep their text', async () => {
  const {client} = pikafish({2:[1488, 1117]}), page = app({...LONG_GAME(14), cloud:client}), html = () => page.element('main').innerHTML;
  await page.run('analyzeGame(state.games[0])');
  assert.equal(page.game().moments.length, 0);
  assert.match(html(), /Chưa thấy nước nào đáng học trong ván này/); assert.doesNotMatch(html(), /làm mất quân rõ ràng/);
  page.run('delete state.games[0].analysis.decided;render()');
  assert.match(html(), /làm mất quân rõ ràng/); assert.doesNotMatch(html(), /nghiêng hẳn/);
  const guest = app(HANG_GAME); await guest.run('analyzeGame(state.games[0])');
  assert.doesNotMatch(guest.element('main').innerHTML, /nghiêng hẳn/);
});
test('the look at the whole game can be cancelled before anything is sent', async () => {
  const {asked, client} = pikafish(), page = app({...LONG_GAME(30), cloud:client}), work = page.run('analyzeGame(state.games[0])');
  await new Promise(setImmediate);
  page.run('analysisTask.controller.abort();analysisTask=null;busy=false'); await work;
  assert.deepEqual([asked.length, page.game().analysis], [0, undefined]);
});
(async () => { let failed = 0; for (const {name, fn} of tests) try { await fn(); console.log('ok - ' + name); } catch (error) { failed++; console.error('not ok - ' + name + '\n' + error.stack); } console.log(`${tests.length - failed}/${tests.length} on-device review checks passed`); if (failed) process.exitCode = 1; })();
