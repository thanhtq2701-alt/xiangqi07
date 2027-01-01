'use strict';
// Help in steps (web/hints.js): every sentence of the first step is true on the board and never points at the answer alone;
// the second step points at the piece that the explanation moves. All exercises are checked here, decision by decision.
// Run: node tools/test_hints.cjs
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const Hints = require('../web/hints.js'), XQ = require('../web/xiangqi.js'), C = require('../web/curriculum.js'), L = require('../web/line-practice.js'), Steps = require('../web/lesson-steps.js'), {notateMove} = require('../web/game-tools.js');
const english = require('../web/i18n-en-ui.js'), FIXTURES = new Function(fs.readFileSync(path.join(__dirname, '../web/fixtures.js'), 'utf8') + ';return FIXTURES;')();
const tests = [], test = (name, fn) => tests.push({name, fn});
const NAMES = {k:'Tướng', a:'Sĩ', e:'Tượng', r:'Xe', h:'Mã', c:'Pháo', p:'Tốt'}, at = (pos, square) => pos.board[XQ.index(square)], count = (text, pattern) => Number(text.match(pattern)?.[1]);

// Every decision of every exercise: [name, position, the moves from there to the end of the sample line, both steps].
const decisions = [];
for (const e of C.exercises) for (const node of Object.values(e.nodes)) {
  const moves = []; for (let n = node; n;) { const {move, reply, next} = n.choices[0]; moves.push(move, ...(reply ? [reply] : [])); n = next ? e.nodes[next] : null; }
  decisions.push({id:`${e.id}/${node.id}`, pos:XQ.Position.fromFen(node.fen), moves, goal:e.objective === 'material' ? 'material' : 'mate', exercise:e, steps:Hints.ofLine(e, node.id)});
}
for (const p of FIXTURES) { const pos = XQ.Position.fromFen(p.fen); decisions.push({id:p.id, pos, moves:[p.solution], goal:pos.play(p.solution).legalMoves().length ? 'basic' : 'mate', steps:Hints.ofPuzzle(p)}); }

test('all exercises have both steps, in short sentences without notation or machine coordinates', () => {
  assert.ok(decisions.length > 1000, String(decisions.length));
  for (const {id, pos, moves, steps} of decisions) {
    assert.equal(steps.length, 2, id);
    for (const {text, focus} of steps) {
      assert.ok(text.length >= 1 && text.length <= 3, id); for (const sentence of text) { assert.match(sentence, /^[A-ZĐÁ-Ỹ\d].*[.?]$/, `${id}: ${sentence}`); assert.doesNotMatch(sentence, /[a-i]\d|\d[.\-\/]\d|undefined|null|NaN/, `${id}: ${sentence}`); assert.ok(!sentence.includes(notateMove(pos, moves[0])), id); }
      assert.equal(new Set(focus).size, focus.length, id); for (const square of focus) XQ.index(square);
      assert.equal(focus.length > 0, /khoanh tròn/.test(text.join(' ')) || /^Tướng của bạn đang bị|không còn ô nào/.test(text.join(' ')), `${id}: circles and words belong together: ${text.join(' ')}`);
    }
  }
});
test('the first step never points at the answer alone, and never names the piece that has to move', () => {
  for (const {id, pos, moves, steps:[first]} of decisions) {
    const [from, to] = [moves[0].slice(0, 2), moves[0].slice(2)];
    if (pos.inCheck()) { assert.ok(first.focus.length >= 2, id); continue; }   // both ends of the check: the rules show them anyway
    if (first.focus.includes(from) || first.focus.includes(to)) assert.ok(first.focus.length >= 2, `${id}: ${first.text.join(' ')}`);
    assert.doesNotMatch(first.text.join(' '), /quân cần đi|Lời giải đi/, id);
  }
});
test('in check: the pieces that give it are named and circled, with the General', () => {
  let seen = 0;
  for (const {id, pos, steps:[first]} of decisions) {
    if (!pos.inCheck()) { assert.doesNotMatch(first.text.join(' '), /Tướng của bạn đang bị/, id); continue; }
    seen++; const own = XQ.square(pos.board.indexOf(pos.turn === 'w' ? 'K' : 'k')), others = first.focus.filter(square => square !== own);
    assert.ok(first.focus.includes(own) && others.length, id);
    // With a piece of your own in their places there is no check; with any one of them back there is.
    const board = pos.board.slice(); for (const square of others) board[XQ.index(square)] = pos.turn === 'w' ? 'P' : 'p'; assert.equal(new XQ.Position(board, pos.turn).inCheck(), false, id);
    for (const square of others) { const one = board.slice(); one[XQ.index(square)] = at(pos, square); assert.equal(new XQ.Position(one, pos.turn).inCheck(), true, id); assert.ok(first.text[0].includes(NAMES[at(pos, square).toLowerCase()]), id); }
  }
  assert.ok(seen >= 20, String(seen));
});
test('a mate: the points that the enemy General can still reach are counted and circled', () => {
  const seen = new Set();
  for (const {id, pos, moves, goal, steps:[first]} of decisions.filter(d => d.goal === 'mate' && !d.pos.inCheck())) {
    const enemy = pos.turn === 'w' ? 'b' : 'w', king = pos.board.indexOf(enemy === 'w' ? 'K' : 'k'), free = [];
    for (const target of pos.targets(king)) { const board = pos.board.slice(); if (board[target].toLowerCase() === 'k') continue; board[target] = board[king]; board[king] = '.'; if (!new XQ.Position(board, enemy).inCheck(enemy)) free.push(XQ.square(target)); }
    const said = first.text.join(' '); seen.add(free.length); assert.match(said, /^Tướng của đối thủ (còn|không còn) /, `${id} ${goal}`);
    if (!free.length) { assert.match(said, /không còn ô nào để chạy\./, id); assert.deepEqual(first.focus, [XQ.square(king)], id); continue; }
    assert.equal(count(said, /đối thủ còn (\d+) ô để chạy/), free.length, id);
    if (first.focus.length) assert.deepEqual([...first.focus].sort(), free.sort(), id); else assert.deepEqual(free, [moves[0].slice(0, 2)], `${id}: one circle would have been the answer`);
  }
  assert.deepEqual([...seen].sort(), [0, 1, 2, 3, 4]);
});
test('winning pieces: a prize that falls later is the piece that the sample line takes, where it stands now', () => {
  let later = 0;
  for (const {id, pos, moves, steps:[first]} of decisions) {
    const said = first.text.join(' '); if (!/chưa phải ở nước này/.test(said)) continue; later++;
    assert.equal(first.focus.length, 1, id); const square = first.focus[0], piece = at(pos, square); assert.notEqual(XQ.side(piece), pos.turn, id); assert.ok(said.includes(`ăn được ${NAMES[piece.toLowerCase()]} đang khoanh tròn, nhưng chưa phải ở nước này.`), id);
    // Follow that one piece through the line: it is still there after this move, and a move of the learner takes it.
    let here = square, taken = null; moves.forEach((move, i) => { if (taken !== null) return; if (move.slice(0, 2) === here) here = move.slice(2); else if (move.slice(2) === here) taken = i; });
    assert.ok(taken !== null && taken > 0 && taken % 2 === 0, `${id}: taken by half-move ${taken}`);
  }
  assert.ok(later > 150, String(later));
});
test('winning pieces: what can be taken, and what nobody protects, is counted by the rules', () => {
  const seen = {take:0, loose:0, words:0};
  for (const {id, pos, moves, steps:[first]} of decisions) {
    const said = first.text.join(' '), to = moves[0].slice(2), after = pos.play(moves[0]), captures = [...new Set(pos.legalMoves().map(move => move.slice(2)).filter(square => at(pos, square) !== '.'))];
    if (/^Bạn đang ăn được/.test(said)) { seen.take++; assert.ok(captures.length > 1 && captures.includes(to), id); assert.equal(count(said, /^Bạn đang ăn được (\d+) quân/), captures.length, id); assert.deepEqual([...first.focus].sort(), captures.sort(), id); }
    else if (/không có ai bảo vệ\./.test(said)) {
      seen.loose++; assert.equal(count(said, /^(\d+) quân của đối thủ đang khoanh tròn/), first.focus.length, id); assert.ok(first.focus.length > 1 && first.focus.includes(to), id);
      assert.ok(!after.legalMoves().some(move => move.slice(2) === to), `${id}: nobody takes back after the answer`);
      for (const square of first.focus) { const board = pos.board.slice(); assert.notEqual(XQ.side(board[XQ.index(square)]), pos.turn, id); board[XQ.index(square)] = pos.turn === 'w' ? 'P' : 'p'; const other = new XQ.Position(board, pos.turn === 'w' ? 'b' : 'w'); assert.ok(!other.legalMoves().some(move => move.slice(2) === square), `${id}: ${square} is protected`); }
    } else if (/^Xem từng quân của bạn/.test(said)) { seen.words++; assert.ok(captures.includes(to), id); assert.deepEqual(first.focus, [], id); }
  }
  assert.ok(seen.take > 50 && seen.loose > 10 && seen.words >= 1, JSON.stringify(seen));
});
test('no capture left: the learner is told to be ahead only when that is so', () => {
  let ahead = 0;
  for (const {id, pos, moves, exercise, steps:[first]} of decisions) {
    const said = first.text.join(' '), open = /Đối thủ đang ăn được (\d+) quân của bạn/.exec(said);
    if (/^Bạn đã hơn quân/.test(said)) { ahead++; assert.ok(L.material(pos, pos.turn) > L.material(XQ.Position.fromFen(exercise.fen), pos.turn), id); let p = pos; moves.forEach((move, i) => { if (i % 2 === 0) assert.equal(at(p, move.slice(2)), '.', id); p = p.play(move); }); }
    if (open) { const enemy = new XQ.Position(pos.board, pos.turn === 'w' ? 'b' : 'w'), lost = [...new Set(enemy.legalMoves().map(move => move.slice(2)).filter(square => at(pos, square) !== '.'))]; assert.equal(Number(open[1]), lost.length, id); assert.deepEqual([...first.focus].sort(), lost.sort(), id); }
  }
  assert.ok(ahead >= 4, String(ahead));
});
test('the second step names and circles the piece that the explanation moves', () => {
  let only = 0;
  for (const {id, pos, moves, steps:[, second]} of decisions) {
    const from = moves[0].slice(0, 2), ways = pos.legalMoves().filter(move => move.startsWith(from)).length;
    assert.deepEqual(second.focus, [from], id); assert.equal(second.text[0], `Lời giải đi ${NAMES[at(pos, from).toLowerCase()]} đang khoanh tròn.`, id);
    assert.equal(/chỉ có một nước đi được/.test(second.text.join(' ')), ways === 1, `${id}: ${ways}`); only += ways === 1;
  }
  assert.ok(only > 10, String(only));
});

// ---- A move of the learner's own game: the evidence that was saved with the review ----
const moment = (fen, kind, played, pv, extra = {}) => ({id:'g1-p0', gameId:'g1', fen, kind, solution:pv[0], alternatives:[pv[0]], played:{move:played[0], pv:played}, pv, how:'Nhìn lại.', ...extra});
test('own games: a missed mate looks at the enemy General, an allowed one at your own', () => {
  const [missed] = Hints.ofPuzzle(moment('4k4/R8/1R7/9/9/9/9/9/9/3K5 w', 'missed_mate', ['d0d1', 'e9f9'], ['b7b9'], {mateIn:1}));
  assert.equal(missed.text[0], 'Theo máy, ở thế này bạn chiếu hết được.'); assert.match(missed.text[1], /^Tướng của đối thủ còn 1 ô để chạy, đang khoanh tròn\./); assert.deepEqual(missed.focus, ['f9'], 'd9 would face the other General');
  const allowed = moment('3k5/9/9/4P4/7R1/9/9/1r7/r8/4K4 w', 'allowed_mate', ['h5h6', 'b2b0'], ['h5h1'], {mateIn:1});
  assert.deepEqual(Hints.ofPuzzle(allowed)[0], {text:['Theo máy, nước trong ván để đối thủ chiếu hết.', 'Nhìn Tướng của bạn, đang khoanh tròn: quân nào của đối thủ có thể chiếu nó?'], focus:['e0']});
  // The General itself has to move: its circle would be the answer.
  assert.deepEqual(Hints.ofPuzzle(moment('7r1/3k5/9/6p1p/9/8P/h5P2/8E/2C1K4/9 w', 'allowed_mate', ['c1c5', 'a3c2', 'e1e0', 'h9h0', 'i2g0', 'h0g0'], ['e1e0'], {mateIn:3}))[0].focus, []);
});
test('own games: lost pieces, a missed capture and a worse position are told apart as in the explanation', () => {
  const lost = moment('r4k3/9/9/9/1R7/9/9/9/9/3K5 w', 'loss', ['b5a5', 'a9a5'], ['b5b9', 'a9b9']); assert.equal(Steps.theme(lost), 'lost'); assert.equal(Hints.ofPuzzle(lost)[0].text[0], 'Theo máy, nước trong ván làm bạn mất quân.');
  const missed = moment('4k4/9/9/1R2p2h1/9/9/9/9/9/5K3 w', 'loss', ['f0f1', 'h6g4'], ['b6e6', 'e9d9', 'e6h6', 'd9d8']), line = Steps.better(missed);
  assert.equal(Steps.theme(missed), 'missed'); assert.equal(Hints.ofPuzzle(missed)[0].text[0], 'Theo máy, nước trong ván bỏ lỡ cơ hội ăn quân.'); assert.deepEqual([...line], ['b6e6', 'e9d9', 'e6h6'], 'as far as the explanation shows it');
  assert.match(Hints.ofPuzzle(missed)[0].text[1], /^Theo máy, bạn ăn được Mã đang khoanh tròn, nhưng chưa phải ở nước này\.$/); assert.deepEqual(Hints.ofPuzzle(missed)[0].focus, ['h6']);
  const other = moment('3k5/9/4h4/9/4P4/9/9/r3C4/9/5K3 w', 'loss', ['e2d2'], ['e2f2']); assert.equal(Steps.theme(other), 'position'); assert.deepEqual(Hints.ofPuzzle(other)[0].focus, []);
  for (const p of [lost, missed, other]) { const [first, second] = Hints.ofPuzzle(p); assert.deepEqual(second.focus, [p.solution.slice(0, 2)]); assert.ok(!(first.focus.length === 1 && first.focus[0] === p.solution.slice(0, 2))); }
});
test('own games: when the better move takes a piece, the first step looks at what you can take, not at your own pieces', () => {
  // Black took both Horses with the Cannons. Red took an Advisor and lost the Chariot for it, where a Cannon was there to take.
  const fen = 'rheakaehr/9/9/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/3R5/RcEAKAEc1 w', taken = moment(fen, 'loss', ['d1d9', 'e9d9'], ['a0b0']); assert.equal(Steps.theme(taken), 'lost');
  const [first, second] = Hints.ofPuzzle(taken), said = first.text.join(' '); assert.equal(first.text[0], 'Theo máy, nước trong ván làm bạn mất quân.'); assert.match(said, /ăn được|không có ai bảo vệ/); assert.doesNotMatch(said, /Đối thủ đang ăn được|Xem nước tới đối thủ/);
  assert.ok(!(first.focus.length === 1 && ['a0', 'b0'].includes(first.focus[0])), 'not the answer alone'); assert.deepEqual(second.focus, ['a0']);
  // A quiet better move still looks at what the opponent takes.
  assert.match(Hints.ofPuzzle(moment(fen, 'loss', ['d1d9', 'e9d9'], ['d1d4']))[0].text.join(' '), /Đối thủ đang ăn được/);
});
test('own games: "which one is unprotected" is only asked when there is such a piece', () => {
  const open = /Quân nào chưa có ai bảo vệ\?$/, even = /Bị ăn thì bạn ăn lại được, nhưng đổi như vậy bên nào được hơn\?$/;
  for (const [fen, played, taking, better, back, words] of [
    ['r2k5/9/9/9/9/9/H8/9/R8/4K4 w', 'e0e1', 'a9a3', 'e0f0', ['a1a3'], even], ['r2k5/9/9/9/9/9/H8/9/1R7/4K4 w', 'e0e1', 'a9a3', 'e0f0', [], open],
    // The Cannon protects the Horse over the Chariot that takes it: with the Chariot gone from there, nobody takes back.
    ['5k3/9/9/H3r3C/9/9/9/9/9/3K5 w', 'i6i7', 'e6a6', 'd0d1', [], open]]) {
    const pos = XQ.Position.fromFen(fen), after = new XQ.Position(pos.board, 'b').play(taking).legalMoves().filter(move => move.endsWith(taking.slice(2))), lost = moment(fen, 'loss', [played, taking], [better]);
    assert.deepEqual(after, back, fen); assert.equal(Steps.theme(lost), 'lost', fen); assert.match(Hints.ofPuzzle(lost)[0].text.join(' '), words, fen);
  }
});
test('a moment without the evidence of today, and an exercise of the owner, still get two steps', () => {
  const old = {id:'g1-p0', gameId:'g1', fen:'r4k3/9/9/9/1R7/9/9/9/9/3K5 w', solution:'b5b9', kind:'loss', played:{move:'b5a5'}};
  assert.equal(Hints.ofPuzzle(old).length, 2); assert.deepEqual(Hints.ofPuzzle(old)[1].focus, ['b5']);
  assert.equal(Hints.ofPuzzle({id:'custom-1', fen:XQ.START_FEN, solution:'h2e2', alternatives:[]}).length, 2);
});

test('the file comes after the page: an open hint is drawn again, but never under the hands of somebody who writes', () => {
  const app = fs.readFileSync(path.join(__dirname, '../web/app.js'), 'utf8'), index = fs.readFileSync(path.join(__dirname, '../web/index.html'), 'utf8'), vm = require('node:vm');
  assert.match(index, /<script type="text\/plain" data-hints src="hints\.js\?v=[0-9a-f]{8}"><\/script>/); assert.doesNotMatch(index, /<script src="hints/);
  const loader = app.slice(app.indexOf('let statusFailed=false;'), app.indexOf('// The pages of a shared game'));
  // `box`: a hint that was opened before, and says that its words have not come yet. `at`: where the keyboard is.
  const arrive = ({box, at}) => {
    const scripts = [], page = {drawn:0, loads:[], render() { page.drawn++; }, route:() => ['learn'], $:() => ({querySelector:what => what === '.hint-box' && box ? {} : null}), addEventListener:(name, fn) => page.loads.push(fn),
      document:{activeElement:at && {tagName:at}, querySelector:what => ({getAttribute:() => what.slice(12, -1) + '.js'}), createElement:() => ({}), head:{append:script => scripts.push(script)}}};
    page.window = page; vm.createContext(page); vm.runInContext(loader, page); assert.equal(scripts.length, 0, 'nothing is asked for before the page is there'); for (const load of page.loads) load();
    scripts.find(script => script.src === 'hints.js').onload(); return page.drawn;
  };
  assert.equal(arrive({box:true, at:'BODY'}), 1); assert.equal(arrive({box:true, at:null}), 1); assert.equal(arrive({box:true, at:'TEXTAREA'}), 0, 'a half-written answer keeps its place'); assert.equal(arrive({box:false, at:'BODY'}), 0, 'without an open hint there is nothing to draw');
});

test('every sentence is in English too, with the words of the glossary', () => {
  const said = new Set(['Bạn đã mở 1 gợi ý.', 'Bạn đã mở 3 gợi ý.', 'Lần gần nhất mở 2 gợi ý.', 'Bị ăn thì bạn ăn lại được, nhưng đổi như vậy bên nào được hơn?']);
  for (const {steps} of decisions) for (const {text} of steps) for (const sentence of text) said.add(sentence);
  for (const kind of ['missed_mate', 'allowed_mate', 'loss']) for (const pv of [['b7b9'], ['d0d1']]) for (const {text} of Hints.ofPuzzle(moment('4k4/R8/1R7/9/9/9/9/9/9/3K5 w', kind, ['a8b8', 'e9f9'], pv, {mateIn:1}))) for (const sentence of text) said.add(sentence);
  for (const sentence of said) { const text = english.translate(sentence, x => x); assert.notEqual(text, sentence, sentence); assert.doesNotMatch(text, /[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹ]|\b(square|rook|knight|king|bishop|practis|centre|colour)/i, text); assert.doesNotMatch(text, /\b1 (points|pieces|hints)\b/, text); }
  assert.ok(said.size > 30, String(said.size));
});

let passed = 0;
for (const {name, fn} of tests) { try { fn(); passed++; } catch (error) { console.error('FAIL ' + name + '\n' + (error.stack || error)); process.exitCode = 1; } }
console.log(`${passed}/${tests.length} hint tests passed`);
