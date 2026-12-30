'use strict';
// The model games (web/model-games-data.js) and their page (web/model-games.js). The comments make claims about the
// board: who takes back, how many replies are left, what is checkmate. Every such claim is replayed here with the rules.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const XQ = require('../web/xiangqi.js');
const Model = require('../web/model-games.js');
const Steps = require('../web/lesson-steps.js');
const source = name => fs.readFileSync(path.join(__dirname, '../web', name), 'utf8');
const VIETNAMESE = /[ăâđêôơưàáạảãằắặẳẵầấậẩẫèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i;
const tests = []; const test = (name, fn) => tests.push({name, fn});
const game = id => Model.find(id);
const at = (id, ply) => Model.position(game(id), ply);
const taken = (pos, move) => pos.board[XQ.index(move.slice(2))];
const onto = (pos, square) => pos.legalMoves().filter(move => move.slice(2) === square);
const legal = (pos, move) => pos.legalMoves().includes(move);
const mate = pos => pos.legalMoves().length === 0;
const matesNow = pos => pos.legalMoves().filter(move => mate(go(pos, move)));
// A legal move made without asking the rules again whether it is legal: play() looks through all moves every time.
const go = (pos, move) => { const board = pos.board.slice(), [from, to] = XQ.parseMove(move); board[to] = board[from]; board[from] = '.'; return new XQ.Position(board, XQ.other(pos.turn)); };
// Checkmate within n moves using only checks, whatever the other side does.
const forced = (pos, n, seen = new Map()) => {
  const key = pos.fen() + n; if (seen.has(key)) return seen.get(key);
  const found = pos.legalMoves().some(move => { const next = go(pos, move); if (!next.inCheck()) return false; const replies = next.legalMoves(); return !replies.length || n > 1 && replies.every(reply => forced(go(next, reply), n - 1, seen)); });
  seen.set(key, found); return found;
};

test('every game is legal to its end and ends in checkmate by the side the learner holds', () => {
  assert.ok(Model.GAMES.length >= 4); assert.equal(new Set(Model.GAMES.map(g => g.id)).size, Model.GAMES.length);
  for (const g of Model.GAMES) {
    let pos = Model.position(g, 0); g.moves.forEach((move, i) => { assert.ok(legal(pos, move), `${g.id} ${i}`); pos = pos.play(move); });
    assert.ok(mate(pos) && pos.inCheck(), g.id); assert.equal(XQ.other(pos.turn), g.winner);
    assert.equal(g.levels.length, 2); assert.ok(['material', 'cannon', 'horse', 'safety'].includes(g.skill)); assert.equal(g.keep.length, 3);
  }
});
test('a stop is always the learner\'s own move, and a move called close is another legal one', () => {
  for (const g of Model.GAMES) {
    const stops = Model.stopsOf(g); assert.ok(stops.length >= 4 && stops.length <= 5); assert.equal(stops.at(-1), g.moves.length - 1, 'the last question is the checkmate');
    for (const ply of stops) {
      const pos = Model.position(g, ply), near = g.stops[ply].near.match(/.{4}/g) || []; assert.equal(pos.turn, g.winner);
      for (const move of near) { assert.ok(legal(pos, move)); assert.notEqual(move, g.moves[ply]); }
      if (mate(pos.play(g.moves[ply]))) assert.deepEqual([...near, g.moves[ply]].sort(), matesNow(pos).sort(), `${g.id} ${ply}: every checkmate counts`);
      assert.ok(!(ply in g.notes), 'the words about a stop are its answer');
    }
    for (const ply of Object.keys(g.notes)) assert.ok(Number(ply) < g.moves.length);
  }
});
test('a question names neither the move nor the piece that makes it, when that would give it away', () => {
  for (const g of Model.GAMES) for (const ply of Model.stopsOf(g)) {
    const pos = Model.position(g, ply), step = Steps.half(pos, g.moves[ply]), ask = g.stops[ply].ask[0];
    assert.doesNotMatch(ask, /[XPMTSV]\w?[.\-/]\d/); assert.ok(!ask.includes(Steps.say('Đỏ', step)) && !ask.includes(Steps.say('Đen', step)));
  }
});
test('what the comments of the first two games say is true on the board', () => {
  const A = 'unguarded-pieces', B = 'soldier-across-the-river';
  // 12: Chariot takes Chariot; a Horse could take back; otherwise Black takes first.
  let pos = at(A, 12), next = pos.play('b8i8'); assert.equal(taken(pos, 'b8i8'), 'r'); assert.deepEqual(onto(next, 'i8'), ['g7i8']);
  assert.ok(new XQ.Position(pos.board, 'b').legalMoves().includes('i8b8'));
  assert.notEqual(game(A).moves[13], 'g7i8'); assert.equal(at(A, 13).board[XQ.index(game(A).moves[13].slice(0, 2))], 'h');
  // 14: the Horse attacks the Chariot; on the new file it attacks that Horse and an Elephant.
  pos = at(A, 14); assert.ok(new XQ.Position(pos.board, 'b').legalMoves().includes('g7i8'));
  next = new XQ.Position(at(A, 15).board, 'w'); assert.equal(taken(next, 'g8g7'), 'h'); assert.equal(taken(next, 'g8g9'), 'e'); assert.ok(legal(next, 'g8g7') && legal(next, 'g8g9'));
  assert.equal(taken(at(A, 16), game(A).moves[16]), 'e'); assert.deepEqual(onto(at(A, 17), 'g9'), []);
  pos = at(A, 18); assert.equal(taken(pos, 'e2e6'), 'p'); assert.ok(at(A, 19).inCheck()); assert.equal(pos.board[XQ.index('e8')], 'a');
  // 39-42: the center file is open; after the first Cannon every reply is answered by checkmate.
  pos = at(A, 40); for (const square of ['e8', 'e7', 'e6', 'e5', 'e4']) assert.equal(pos.board[XQ.index(square)], '.', square);
  for (const reply of at(A, 41).legalMoves()) assert.ok(matesNow(go(at(A, 41), reply)).length, reply);
  pos = at(A, 43); assert.equal(pos.board[XQ.index('d9')] + pos.board[XQ.index('f9')], 'aa'); assert.equal(pos.board[XQ.index('e6')] + pos.board[XQ.index('e4')], 'CC');

  pos = at(B, 20); assert.equal(taken(pos, 'c4c5'), 'p'); assert.deepEqual(onto(at(B, 21), 'c5').map(move => at(B, 21).board[XQ.index(move.slice(0, 2))]), ['r']); assert.ok(new XQ.Position(pos.board, 'b').legalMoves().includes('c5c4'));
  assert.deepEqual([28, 29, 30].map(i => taken(at(B, i), game(B).moves[i])), ['e', 'C', 'p']); assert.equal(game(B).moves[30].slice(2), 'g5');
  // 34: the Horse is the screen for the Cannon that attacks the Chariot; without it the Chariot attacks the Cannon.
  pos = at(B, 34); assert.ok(new XQ.Position(pos.board, 'b').legalMoves().includes('d7d0')); assert.ok(!at(B, 35).legalMoves().includes('d7d0'));
  assert.ok(new XQ.Position(at(B, 35).board, 'w').legalMoves().includes('d0d7')); assert.ok(!new XQ.Position(at(B, 35).board, 'b').legalMoves().includes('d9d7'));
  assert.equal(onto(at(B, 36).play('d0d7'), 'd7').map(move => at(B, 36).board[XQ.index(move.slice(0, 2))]).sort().join(), 'a,c', 'the Advisor protects the Cannon too');
  pos = at(B, 38); assert.equal(pos.legalMoves().filter(move => taken(pos, move) !== '.').length, 4); assert.equal(taken(pos, 'g6g7'), 'h'); assert.deepEqual(onto(at(B, 39), 'g7'), []);
  assert.ok(legal(at(B, 39), 'h9h6')); assert.ok(legal(at(B, 39).play('h9h6'), 'h0h6'));
  pos = at(B, 42); assert.equal(game(B).moves[40].slice(0, 1), 'h'); assert.equal(taken(pos, 'h0h9'), 'r'); assert.deepEqual(onto(at(B, 43), 'h9'), []); assert.ok(!legal(new XQ.Position(at(B, 40).board, 'w'), 'h0h9'));
  // 58: why nothing helps against the Horse.
  const end = at(B, 59), other = new XQ.Position(end.board, 'b'); assert.ok(other.targets(XQ.index('d7')).includes(XQ.index('e7')), 'the Cannon could step on the leg');
  const blocked = end.board.slice(); blocked[XQ.index('e7')] = 'c'; blocked[XQ.index('d7')] = '.'; assert.ok(new XQ.Position(blocked, 'b').inCheck(), 'then the Chariot gives check');
  const back = end.board.slice(); back[XQ.index('d9')] = 'k'; back[XQ.index('d8')] = '.'; const red = new XQ.Position(back, 'w'); assert.ok(red.targets(XQ.index('g9')).includes(XQ.index('d9')), 'the last rank belongs to the Cannon');
});
test('what the comments of the third and fourth game say is true on the board', () => {
  const C = 'both-sides-attack', D = 'winning-as-black';
  let pos = at(C, 22); assert.ok(new XQ.Position(pos.board, 'b').legalMoves().includes('d4f4')); assert.equal(taken(pos, 'f4e6'), 'p');
  assert.ok(legal(at(C, 23), 'g7e6')); assert.equal(taken(at(C, 24), 'e2e6'), 'h'); assert.ok(at(C, 25).inCheck()); assert.equal(at(C, 24).board[XQ.index('e7')], 'e');
  assert.deepEqual([29, 34, 35, 46, 52, 53].map(i => taken(at(C, i), game(C).moves[i]).toLowerCase()), ['e', 'a', 'c', 'c', 'e', 'c']);
  assert.ok(at(C, 50).inCheck()); assert.equal(at(C, 50).board[XQ.index(game(C).moves[50].slice(0, 2))], 'E');
  // 48: the General may take the Chariot before the step of the Red General, and may not after it.
  pos = at(C, 48); assert.equal(taken(pos, 'd6d9'), 'a'); assert.ok(legal(pos.play('d6d9'), 'e9d9'));
  const later = new XQ.Position(at(C, 49).board, 'w'); assert.ok(legal(later, 'd6d9')); assert.ok(!legal(later.play('d6d9'), 'e9d9'));
  assert.ok(forced(at(C, 54), 4)); assert.ok(!forced(at(C, 54), 3)); assert.equal(taken(at(C, 54), 'e7e8'), 'a');
  pos = at(C, 59); const near = pos.board.slice(); near[XQ.index('d7')] = 'k'; near[XQ.index('e7')] = '.'; assert.ok(new XQ.Position(near, 'b').inCheck(), 'the Generals would face each other');

  assert.equal(taken(at(D, 17), game(D).moves[17]), 'R'); assert.equal(taken(at(D, 18), game(D).moves[18]), 'r');
  assert.equal(taken(at(D, 37), 'g3i2'), 'E'); assert.deepEqual(onto(at(D, 38), 'i2'), []);
  assert.equal(taken(at(D, 43), 'd1c1'), 'C'); assert.deepEqual(onto(at(D, 44), 'c1'), []);
  assert.equal(taken(at(D, 51), 'f5f2'), 'A'); assert.deepEqual(onto(at(D, 52), 'f2'), []); pos = new XQ.Position(at(D, 52).board, 'b'); assert.equal(taken(pos, 'f2g2') + taken(pos, 'f2f1'), 'HC'); assert.ok(legal(pos, 'f2g2') && legal(pos, 'f2f1'));
  pos = at(D, 63); assert.ok(pos.inCheck()); assert.equal(pos.legalMoves().length, 3); assert.equal(taken(pos, 'e7c9'), 'R'); assert.deepEqual(pos.legalMoves().filter(move => taken(pos, move) !== '.'), ['e7c9']);
  pos = at(D, 72); assert.deepEqual(['d9', 'd7', 'd0'].map(square => pos.board[XQ.index(square)]).join(''), 'ccK'); assert.equal(pos.board[XQ.index('e2')], 'r');
});
test('what the comments of the last two games say is true on the board', () => {
  const E = 'coming-back', F = 'keep-a-small-lead';
  assert.deepEqual(game(E).levels, [4, 4]); assert.deepEqual([28, 29].map(i => taken(at(E, i), game(E).moves[i])), ['r', 'R']);
  let pos = new XQ.Position(at(E, 45).board, 'w'); assert.equal(taken(pos, 'h7g9'), 'e'); assert.ok(legal(pos, 'h7g9')); assert.equal(taken(at(E, 44), 'c5c6'), 'p');
  assert.ok(at(E, 49).inCheck()); assert.deepEqual(at(E, 49).legalMoves(), ['e9d9']); assert.equal(at(E, 48).legalMoves().filter(move => { const next = at(E, 48).play(move); return next.inCheck() && next.legalMoves().length === 1; }).length, 1, 'only one such check');
  assert.equal(game(E).moves[50].slice(2, 3), 'd'); assert.ok(forced(at(E, 52), 3)); assert.ok(!forced(at(E, 52), 2)); assert.equal(at(E, 53).board[XQ.index('d2')], 'C');
  pos = at(E, 57); assert.equal(taken(at(E, 56), 'd5d7'), 'a'); const ahead = pos.board.slice(); ahead[XQ.index('d8')] = 'k'; ahead[XQ.index('d9')] = '.'; assert.ok(new XQ.Position(ahead, 'b').inCheck());
  const aside = pos.board.slice(); aside[XQ.index('e9')] = 'k'; aside[XQ.index('d9')] = '.'; assert.ok(new XQ.Position(aside, 'w').targets(XQ.index('g8')).includes(XQ.index('e9')));

  assert.equal(taken(at(F, 13), game(F).moves[13]), 'R'); pos = at(F, 14); assert.equal(taken(pos, 'c2b0'), 'r'); const greedy = pos.play('e2e6'); assert.equal(taken(pos, 'e2e6'), 'p'); assert.ok(greedy.inCheck()); assert.ok(legal(greedy, 'c7e6'));
  pos = at(F, 22); assert.equal(taken(pos, 'd7g7'), 'h'); assert.equal(pos.board[XQ.index('e7')], 'c'); assert.ok(legal(at(F, 23), 'e8g7')); assert.equal(at(F, 23).play('e8g7').board[XQ.index('g7')], 'h'); assert.ok(legal(at(F, 23).play('e8g7'), 'g6g7')); assert.notEqual(game(F).moves[23], 'e8g7');
  assert.ok(at(F, 61).inCheck()); assert.deepEqual(at(F, 61).legalMoves(), ['f4f8']); assert.equal(taken(at(F, 62), 'c8f8'), 'r');
  pos = at(F, 64); assert.equal(pos.board[XQ.index('f8')], 'C'); assert.ok(matesNow(pos).length > 3 && matesNow(pos).every(move => move.startsWith('f8')));
});
test('one game a week, from Monday to Sunday in Vietnam, and every game gets its turn', () => {
  const monday = Date.parse('2026-12-28T00:00:00+07:00'), day = 86400000;
  for (const time of [0, 1, 3 * day, 7 * day - 1]) assert.equal(Model.ofWeek(monday + time), Model.ofWeek(monday));
  assert.notEqual(Model.ofWeek(monday - 1), Model.ofWeek(monday)); assert.notEqual(Model.ofWeek(monday + 7 * day), Model.ofWeek(monday));
  assert.equal(new Set(Model.GAMES.map((_, i) => Model.ofWeek(monday + i * 7 * day))).size, Model.GAMES.length);
});
test('every text has its own English', () => {
  for (const [vi, en, ...rest] of Model.pairs()) { assert.equal(rest.length, 0); assert.ok(vi && en); assert.doesNotMatch(en, VIETNAMESE); assert.doesNotMatch(vi + en, /[—<>]/); }
  assert.equal(new Map(Model.pairs()).size, new Set(Model.pairs().map(([, en]) => en)).size, 'two texts share a translation');
});
test('in the browser the English is added too, whatever the order in which the files load', () => {
  // The scripts of index.html in their order; the English texts come last, when a reader asks for them.
  const order = [...source('index.html').matchAll(/<script (?:type="text\/plain" data-(?:english|model-games) )?src="([\w-]+\.js)/g)].map(m => m[1]), box = {}; box.window = box; box.globalThis = box; const sandbox = vm.createContext(box);
  for (const file of order.filter(name => ['xiangqi.js', 'lesson-steps.js', 'model-games-data.js', 'model-games.js', 'content-en.js', 'i18n-en-ui.js'].includes(name))) vm.runInContext(source(file), sandbox, {filename:file});
  const added = source('v6-ui.js').match(/^\s*if\(root\.CCI18nEN&&root\.CCContentEN\)root.*$/m)[0]; vm.runInContext('(root => {' + added + '})(window)', sandbox);
  for (const [vi, en] of Model.pairs()) assert.equal(box.CCI18nEN.translate(vi, text => text), en);
});
test('the answer to a choice says what is known and no more', () => {
  const g = game('unguarded-pieces');
  assert.match(Model.reply(g, 12, 'b8i8'), /đúng nước trong ván/); assert.match(Model.reply(g, 12, 'b8b4'), /chấm gần bằng/); assert.match(Model.reply(g, 12, 'a0a1'), /Các phương án của máy/); assert.match(Model.reply(g, 12, null), /chọn xem/);
  assert.match(Model.reply(game('keep-a-small-lead'), 64, 'f8f5'), /cũng chiếu hết/); assert.doesNotMatch(Model.reply(g, 12, 'a0a1'), /sai|kém/);
});

// ---- The page in the app ----
function page(hash = '#model/unguarded-pieces', {active = false, away = false} = {}) {
  const main = {innerHTML:''}, handlers = {}, said = {textContent:''};
  const doc = {addEventListener:(type, fn) => (handlers[type] ||= []).push(fn), documentElement:{lang:'vi'}, getElementById:() => null, querySelectorAll:() => [],
    querySelector:selector => selector === 'script[data-model-games]' ? {getAttribute:() => 'model-games-data.js?v=1'} : null, createElement:() => ({}), head:{append:script => asked.push(script)}}, asked = [];
  const box = {console, document:doc, location:{hash}, setTimeout, Date, XQ, CCSteps:Steps, selected:null, boardFlipped:false, sounds:[], calls:[], prefs:{pieces:'han'}, CC:require('../web/game-tools.js')};
  Object.assign(box, {window:box, route:() => box.location.hash.slice(1).split('/'), activeGame:() => active ? {id:'g'} : null, render:() => { main.innerHTML = box.CCModel.page(box.route()[1]); }, go:to => box.calls.push(to), playSound:kind => box.sounds.push(kind), tapHint:() => box.calls.push('hint'), invalidMove:() => box.calls.push('invalid'),
    heading:(title, sub, back) => `<h1>${title}</h1><p>${sub}</p><a href="#${back}">back</a>`, empty:title => `<p>${title}</p>`, copyFen:() => '[copy]', playFrom:(pos, side) => `[play ${side}]`,
    boardHTML:(pos, options = {}) => `<board data-fen="${pos.fen()}" data-interactive="${!!options.interactive}" data-mark="${options.mark || ''}" data-last="${options.last || ''}"></board>`,
    CCLines:{panel:place => { box.place = place; return `[lines ${place.labels.map(label => label.text).join('|')}]`; }, open:() => null}, CCPractice:{choose:(...args) => box.calls.push('choose ' + args.join(' '))}});
  const sandbox = vm.createContext(box), run = file => vm.runInContext(source(file), sandbox, {filename:file}); if (!away) run('model-games-data.js'); run('model-games.js');
  const click = (kind, value) => { const target = {dataset:kind === 'square' ? {square:value} : {model:kind, value}, closest:selector => (selector === '[data-square]') === (kind === 'square') ? target : null}; for (const fn of handlers.click) fn({target}); };
  box.render(); return {box, asked, arrive:() => { run('model-games-data.js'); asked.at(-1).onload(); }, html:() => main.innerHTML, press:(kind, value) => click(kind, value), square:name => click('square', name)};
}
test('the move of the game stays hidden until the learner chooses or asks, and a question cannot be skipped', () => {
  const a = page(), g = game('unguarded-pieces'), why = g.stops[12].why[0], fen = at(g.id, 12).fen();
  a.press('jump'); assert.match(a.html(), /Bạn đi nước nào/); assert.ok(a.html().includes(fen) && a.html().includes('data-interactive="true"')); assert.ok(!a.html().includes(why) && !/X8-1|\[lines|\[copy\]/.test(a.html()));
  a.press('next'); a.press('jump'); assert.ok(a.html().includes(fen), 'still at the question');
  a.square('b8'); a.square('b7'); assert.match(a.html(), /Bạn chọn:<\/span> <b>X8\/1/); assert.match(a.html(), /data-mark="b8b7"/); assert.ok(!a.html().includes(why));
  a.square('a9'); assert.deepEqual(a.box.calls, ['hint']); a.square('b8'); a.square('c7'); assert.deepEqual(a.box.calls, ['hint', 'invalid']);
  a.press('answer'); assert.ok(a.html().includes(why)); assert.match(a.html(), /Bạn chọn nước khác với ván\./); assert.match(a.html(), /\[lines Nước trong ván\|Nước bạn chọn\]/); assert.match(a.html(), /data-last="b8i8"/);
  a.press('back'); a.press('next'); assert.ok(a.html().includes(why), 'an answered question is not asked again');
});
test('signed in, the engine is asked in a way that needs no open exercise', () => {
  const a = page(); a.press('jump'); a.press('answer'); const {purpose, fen} = a.box.place.request, server = fs.readFileSync(path.join(__dirname, '../co_chill_server.py'), 'utf8');
  assert.equal(fen, at('unguarded-pieces', 12).fen()); assert.equal(purpose, 'lesson', 'the server answers "practice" only while that exercise is open'); assert.ok(server.match(/purpose not in \(([^)]*)\)/)[1].includes(`'${purpose}'`));
});
test('without an idea the learner may ask, and the page says so', () => {
  const a = page(); a.press('jump'); a.press('answer'); assert.match(a.html(), /Bạn chọn xem nước trong ván/); assert.doesNotMatch(a.html(), /Nước bạn chọn/);
});
test('the whole game can be read to its end, from the learner\'s own side', () => {
  const g = game('winning-as-black'), a = page('#model/' + g.id); assert.equal(a.box.boardFlipped, true);
  a.box.boardFlipped = false; a.press('next'); assert.equal(a.box.boardFlipped, false, 'a board turned by hand stays turned');
  for (let i = 0; i < 200 && !/Ba điều mang về/.test(a.html()); i++) { a.press('next'); a.press('answer'); }
  for (const [vi] of g.keep) assert.ok(a.html().includes(vi)); assert.match(a.html(), /Luyện bài cùng kỹ năng/); assert.doesNotMatch(a.html(), /\[play/);
  a.press('practice', g.skill); assert.deepEqual(a.box.calls, ['choose ', 'choose skill material', 'find']);
  const red = page(); assert.equal(red.box.boardFlipped, false);
});
test('the list and the card say where the games come from, and nothing opens for an unknown name', () => {
  const list = page('#model').html(); for (const g of Model.GAMES) assert.ok(list.includes('#model/' + g.id)); assert.match(list, /không phải ván của kỳ thủ/); assert.match(list, /Chưa có người chơi giỏi duyệt/); assert.equal((list.match(/Tuần này/g) || []).length, 1);
  assert.match(page('#model/nope').html(), /Không có ván mẫu này/); assert.match(page().box.CCModel.card(), /Ván mẫu tuần này/);
});
test('the games are downloaded when somebody opens the page, not with every visit', () => {
  assert.doesNotMatch(source('index.html'), /<script src="model-games-data\.js/); assert.match(source('index.html'), /<script type="text\/plain" data-model-games src="model-games-data\.js\?v=[0-9a-f]{8}">/);
  // What the home page says about the game of the week is the same before and after.
  const monday = Date.parse('2026-12-28T00:00:00+07:00'), now = Date.now; try { for (let week = 0; week < Model.GAMES.length; week++) { Date.now = () => monday + week * 7 * 86400000; const a = page('#model/nope', {away:true}); assert.equal(a.box.CCModel.card(), Model.card()); assert.deepEqual([...a.box.CCModel.pairs()].map(pair => [...pair]), Model.GAMES.map(g => g.title)); } } finally { Date.now = now; }
  const a = page('#model/unguarded-pieces', {away:true}); assert.match(a.html(), /Đang tải ván mẫu/); a.box.render(); assert.equal(a.asked.length, 1, 'asked for once'); assert.equal(a.asked[0].src, 'model-games-data.js?v=1');
  const added = []; a.box.CCI18nEN = {addEntries:pairs => added.push(...pairs)}; a.arrive(); assert.match(a.html(), /Bạn cầm Đỏ/); assert.equal(added.length, Model.pairs().length, 'with its English');
  // Without a connection the page says so, and one tap tries again.
  const b = page('#model', {away:true}); b.asked[0].onerror(); assert.match(b.html(), /Chưa tải được ván mẫu/); b.box.render(); assert.equal(b.asked.length, 1, 'not again by itself'); b.press('load'); assert.equal(b.asked.length, 2); b.arrive(); assert.match(b.html(), /Tuần này/);
});
test('the page is closed while a game is going on, also an online one', () => {
  const app = source('app.js'); assert.match(app, /activeGame\(\)&&\[[^\]]*'model'[^\]]*\]\.includes\(page\)/); assert.match(source('online-play.js'), /PROTECTED=new Set\(\[[^\]]*'model'/);
  const a = page(undefined, {active:true}); a.box.CCModel.press('jump'); a.square('b8'); assert.equal(a.box.selected, null);
});

let passed = 0;
for (const {name, fn} of tests) { try { fn(); passed++; } catch (error) { console.error('FAIL ' + name + '\n' + (error.stack || error)); process.exitCode = 1; } }
console.log(`${passed}/${tests.length} model game tests passed`);
