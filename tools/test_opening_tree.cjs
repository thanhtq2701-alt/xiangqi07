'use strict';
// The opening tree (web/opening-tree-data.js), its page (web/opening-tree.js) and what is saved about a branch
// (finishBranch in web/learning.js). The words make claims about the board: what protects a Soldier, which point is
// free, who takes back. Every such claim is replayed here with the rules.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const XQ = require('../web/xiangqi.js');
const Tree = require('../web/opening-tree.js');
const Steps = require('../web/lesson-steps.js');
const Learning = require('../web/learning.js');
const Curriculum = require('../web/curriculum.js');
const source = name => fs.readFileSync(path.join(__dirname, '../web', name), 'utf8');
const VIETNAMESE = /[ăâđêôơưàáạảãằắặẳẵầấậẩẫèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i;
const tests = []; const test = (name, fn) => tests.push({name, fn});
const branch = id => Tree.find(id), fours = text => text.match(/.{4}/g) || [], eights = text => text.match(/.{8}/g) || [];
// Question i of a branch, counted from 0: the position in front of the learner, and the one after the move of the branch.
const asked = (id, i) => Tree.position(branch(id), branch(id).asks[i]), after = (id, i) => Tree.position(branch(id), branch(id).asks[i] + 1);
const at = (pos, square) => pos.board[XQ.index(square)], turned = (pos, side) => new XQ.Position(pos.board, side);
const can = (pos, side, move) => turned(pos, side).legalMoves().includes(move);
const onto = (pos, side, square) => turned(pos, side).legalMoves().filter(move => move.slice(2) === square).map(move => move.slice(0, 2)).sort();
const reach = (pos, side, from) => turned(pos, side).legalMoves().filter(move => move.startsWith(from)).map(move => move.slice(2)).sort();
// Which pieces of `side` could take back on a point of their own: an enemy Soldier stands there for a moment.
const guards = (pos, side, square) => { const board = pos.board.slice(); board[XQ.index(square)] = side === 'w' ? 'p' : 'P'; return onto({board}, side, square); };
const gained = (id, i, from) => reach(after(id, i), branch(id).side, from).filter(square => !reach(asked(id, i), branch(id).side, from).includes(square));
const lost = (id, i, from) => reach(asked(id, i), branch(id).side, from).filter(square => !reach(after(id, i), branch(id).side, from).includes(square));

// ---- The branches and their grades ----
test('every branch is legal from the first move, and the learner answers at the right moment', () => {
  assert.deepEqual(Tree.TREES.map(tree => [tree.side, tree.branches.length]), [['w', 4], ['b', 4]]); assert.equal(new Set(Tree.BRANCHES.map(b => b.id)).size, 8);
  for (const b of Tree.BRANCHES) {
    assert.match(b.id, /^[a-z]+(-[a-z]+)+$/); let pos = XQ.Position.fromFen(XQ.START_FEN);
    b.moves.forEach((move, i) => { assert.ok(pos.legalMoves().includes(move), `${b.id} ${i}`); pos = pos.play(move); assert.equal(Tree.position(b, i + 1).fen(), pos.fen()); });
    assert.ok(b.steps.length >= 3 && b.steps.length <= 5); assert.equal(b.asks.at(-1), b.moves.length - 1, 'the last move is the learner\'s');
    for (const ply of b.asks) assert.equal(Tree.position(b, ply).turn, b.side);
    assert.ok(!b.steps.slice(1).some(step => !step.reply)); assert.equal(!!b.before, !!b.about, 'moves before the branch are told in words');
  }
});
test('at every question each legal move has one grade, and Pikafish\'s answer to a weak move is legal', () => {
  let questions = 0, moves = 0;
  for (const b of Tree.BRANCHES) b.steps.forEach((step, i) => {
    const pos = Tree.position(b, b.asks[i]), legal = pos.legalMoves(), near = fours(step.near), weak = eights(step.weak).map(pair => [pair.slice(0, 4), pair.slice(4)]);
    assert.equal(near.length * 4, step.near.length); assert.equal(weak.length * 8, step.weak.length); questions++; moves += legal.length;
    const graded = [step.move, ...near, ...weak.map(([move]) => move)]; assert.equal(new Set(graded).size, graded.length, `${b.id} ${i}: a move has two grades`);
    for (const move of graded) assert.ok(legal.includes(move), `${b.id} ${i} ${move}`);
    for (const [move, reply] of weak) assert.ok(pos.play(move).legalMoves().includes(reply), `${b.id} ${i} ${move} ${reply}`);
    for (const move of legal) { const said = Tree.judge(b, i, move), kind = move === step.move ? 'right' : near.includes(move) ? 'near' : weak.some(([w]) => w === move) ? 'weak' : 'fair'; assert.equal(said.kind, kind); assert.equal(!!said.reply, kind === 'weak'); }
    for (const move of Object.keys(step.other || {})) assert.ok(near.includes(move), `${b.id} ${i}: words for ${move}`);
  });
  assert.deepEqual([questions, moves], [30, 1126]);
});
test('a branch without moves before it starts at the beginning, and the others start where a longer branch has been', () => {
  const main = {w:branch('cannon-main'), b:branch('screen-main')};
  for (const b of Tree.BRANCHES) {
    const before = fours(b.before || ''); if (b === main[b.side]) { assert.equal(before.length, 0); continue; }
    assert.ok(before.length); assert.deepEqual(before, main[b.side].moves.slice(0, before.length), `${b.id}: moves that the learner has walked already`);
  }
  // The two main branches repeat the lessons they belong to.
  for (const b of Object.values(main)) { const lesson = Curriculum.findLesson(b.lesson), last = lesson.sections.at(-1); assert.equal(lesson.play, b.side); let pos = XQ.Position.fromFen(last.fen); for (const move of last.moves) { if (pos.fen() === Tree.position(b, b.moves.length).fen()) break; pos = pos.play(move); } assert.equal(pos.fen(), Tree.position(b, b.moves.length).fen()); }
  assert.deepEqual(Tree.BRANCHES.filter(b => b.lesson).map(b => b.id), ['cannon-main', 'screen-main']);
});

// ---- What the words say about the board ----
// "The Horse protects the middle Soldier and leaves file 2, so that the Chariot can go there."
const horseOut = (id, i) => { assert.deepEqual(guards(asked(id, i), 'w', 'e3'), []); assert.deepEqual(guards(after(id, i), 'w', 'e3'), ['g2']); assert.ok(!can(asked(id, i), 'w', 'i0h0') && can(after(id, i), 'w', 'i0h0')); };
// "The Chariot has a clear way forward and looks at the black Cannon."
const chariotOut = (id, i) => { assert.ok(can(after(id, i), 'w', 'h0h6') && can(after(id, i), 'w', 'h0h7')); assert.equal(at(after(id, i), 'h7'), 'c'); };
// "One step forward, and the Horse gains two points to go to."
const horseFreed = (id, i, from, points) => { assert.deepEqual(gained(id, i, from), points); assert.deepEqual(lost(id, i, from), []); };

test('the words of the branches with a Central Cannon are true', () => {
  let pos = after('cannon-main', 0); assert.equal(at(pos, 'e3'), 'P'); assert.ok(can(pos, 'w', 'e2e6')); assert.equal(at(pos, 'e6'), 'p'); assert.deepEqual(['e4', 'e5'].map(square => at(pos, square)), ['.', '.'], 'the middle Soldier is the only screen');
  const mirror = pos => pos.board.map((_, i) => pos.board[Math.floor(i / 9) * 9 + 8 - i % 9]).join(''); assert.equal(mirror(asked('cannon-main', 0).play('b2e2')), after('cannon-main', 0).board.join(''));
  pos = asked('cannon-main', 1); assert.deepEqual(guards(pos, 'b', 'e6'), ['g7']); horseOut('cannon-main', 1);
  pos = asked('cannon-main', 2); assert.ok(['h0', 'h1', 'h2', 'h3', 'h4'].every(square => at(pos, square) === '.')); chariotOut('cannon-main', 2);
  // "Your other Horse will come out soon, but a Soldier will block its leg."
  const out = pos => turned(pos.play('b0c2'), 'w'); assert.ok(!reach(out(turned(asked('cannon-main', 3), 'w')), 'w', 'c2').includes('b4')); assert.deepEqual(['b4', 'd4'].filter(square => reach(out(turned(after('cannon-main', 3), 'w')), 'w', 'c2').includes(square)), ['b4', 'd4']); assert.equal(at(asked('cannon-main', 3), 'b0'), 'H');
  // "Where does it look at two black Soldiers at once?" Only there.
  pos = asked('cannon-main', 4); const soldiers = to => { const next = pos.play('h0' + to); return reach(next, 'w', to).filter(square => at(next, square) === 'p').sort(); };
  assert.deepEqual(reach(pos, 'w', 'h0').filter(to => soldiers(to).length >= 2), ['h6']); assert.deepEqual(soldiers('h6'), ['e6', 'i6']);

  pos = asked('cannon-free', 0); assert.deepEqual(guards(pos, 'b', 'e6'), []); assert.equal(at(pos, 'e6'), 'p'); assert.deepEqual(onto(after('cannon-free', 0), 'b', 'e6'), []);
  // "Move the Cannon back to your side of the river, still facing the General." One point only; nothing may step in between.
  pos = asked('cannon-free', 1); assert.ok(can(pos, 'b', 'c7e6')); assert.deepEqual(reach(pos, 'w', 'e6').filter(square => square[0] === 'e' && Number(square[1]) <= 4), ['e4']);
  pos = after('cannon-free', 1); assert.ok(['e5', 'e6', 'e7', 'e8'].every(square => at(pos, square) === '.')); assert.equal(at(pos, 'e9'), 'k');
  const between = moves => moves.filter(move => /^e[5-8]$/.test(move.slice(2)) && move.slice(0, 2) !== 'e9'), free = pos.board.slice(); free[XQ.index('e4')] = '.';
  assert.deepEqual(between(pos.legalMoves()), []); assert.ok(between(new XQ.Position(free, 'b').legalMoves()).length >= 5, 'without the Cannon they could');
  // "Where must it stand so that it gives check as soon as the front Cannon leaves?" Only on the middle file.
  pos = asked('cannon-free', 2); const opens = to => { const next = turned(pos.play('b2' + to), 'w'); return reach(next, 'w', 'e4').filter(square => square[0] !== 'e').every(square => next.play('e4' + square).inCheck()); };
  assert.deepEqual(reach(pos, 'w', 'b2').filter(opens), ['e2']);

  pos = asked('cannon-same', 0); assert.equal(at(pos, 'e7'), 'c'); assert.ok(can(pos, 'b', 'e7e3')); horseOut('cannon-same', 0);
  pos = asked('cannon-same', 1); assert.ok(Array.from({length:10}, (_, y) => 'h' + y).every(square => at(pos, square) === '.')); assert.ok(can(after('cannon-same', 1), 'w', 'h0h9'));
  pos = after('cannon-same', 2); assert.ok(can(asked('cannon-same', 2), 'b', 'e7e3')); assert.deepEqual(guards(asked('cannon-same', 2), 'w', 'e3'), ['g2']); assert.deepEqual(guards(pos, 'w', 'e3'), ['c2', 'g2']); assert.deepEqual(onto(turned(pos, 'b').play('e7e3'), 'w', 'e3'), ['c2', 'g2']);
  horseFreed('cannon-same', 3, 'g2', ['f4', 'h4']);

  pos = asked('cannon-opposite', 0); assert.equal(at(pos, 'b7'), '.'); assert.ok(can(pos, 'b', 'e7e3')); horseOut('cannon-opposite', 0); chariotOut('cannon-opposite', 1);
  assert.deepEqual(guards(asked('cannon-opposite', 2), 'w', 'e3'), ['g2']); assert.deepEqual(guards(after('cannon-opposite', 2), 'w', 'e3'), ['c2', 'g2']); horseFreed('cannon-opposite', 3, 'c2', ['b4', 'd4']);
});
test('the words of the branches with a Screen Horse Defense are true', () => {
  let pos = asked('screen-main', 0); assert.ok(can(pos, 'w', 'e2e6')); assert.deepEqual(guards(pos, 'b', 'e6'), []); assert.deepEqual(guards(after('screen-main', 0), 'b', 'e6'), ['g7']); assert.deepEqual(guards(pos.play('b9c7'), 'b', 'e6'), ['c7']);
  assert.deepEqual(onto(turned(after('screen-main', 0), 'w').play('e2e6'), 'b', 'e6'), ['g7']); assert.ok(XQ.VALUES.c > XQ.VALUES.p);
  // "Your left Horse has made room." The Chariot stands behind the Cannon, which gets one more defender.
  pos = asked('screen-main', 1); assert.equal(at(pos, 'h9'), '.'); assert.equal(at(pos, 'i9'), 'r'); assert.deepEqual(guards(pos, 'b', 'h7'), ['b7']); assert.deepEqual(guards(after('screen-main', 1), 'b', 'h7'), ['b7', 'h9']);
  assert.deepEqual(guards(asked('screen-main', 2), 'b', 'e6'), ['g7']); assert.deepEqual(guards(after('screen-main', 2), 'b', 'e6'), ['c7', 'g7']);
  // "A red Soldier would take your right Soldier, so you move the left one."
  pos = asked('screen-main', 3); assert.deepEqual(onto(pos.play('c6c5'), 'w', 'c5'), ['c4']); assert.deepEqual(onto(after('screen-main', 3), 'w', 'g5'), []); horseFreed('screen-main', 3, 'g7', ['f5', 'h5']);
  // "Which move lets your Chariot face it?" Only the step of the Cannon to the edge.
  pos = asked('screen-main', 4); assert.equal(at(pos, 'h6'), 'R'); assert.deepEqual(pos.legalMoves().filter(move => can(pos.play(move), 'b', 'h9h6')), ['h7i7']); assert.deepEqual(onto(turned(after('screen-main', 4), 'w').play('h6h9'), 'b', 'h9'), ['g7']);

  pos = asked('screen-early', 0); assert.equal(at(pos, 'e6'), 'C'); assert.deepEqual(onto(pos, 'b', 'e6'), ['g7']);
  pos = asked('screen-early', 1); assert.equal(at(pos, 'e6'), 'h'); assert.ok(can(pos, 'w', 'e2e6')); assert.deepEqual(guards(pos, 'b', 'e6'), []); assert.deepEqual(guards(after('screen-early', 1), 'b', 'e6'), ['c7']); assert.deepEqual(onto(turned(after('screen-early', 1), 'w').play('e2e6'), 'b', 'e6'), ['c7']);
  // "Which Cannon can aim at Red's middle Soldier?" Only one can get behind the Horse.
  pos = asked('screen-early', 2); assert.equal(at(pos, 'e3'), 'P'); assert.deepEqual(pos.legalMoves().filter(move => at(pos, move.slice(0, 2)) === 'c' && move[2] === 'e'), ['h7e7'], 'the other Cannon stands behind its own Horse'); assert.ok(can(after('screen-early', 2), 'b', 'e7e3'));

  pos = asked('screen-soldier', 0); assert.deepEqual(onto(pos.play('g6g5'), 'w', 'g5'), ['g4']); assert.deepEqual(onto(after('screen-soldier', 0), 'w', 'c5'), []); horseFreed('screen-soldier', 0, 'c7', ['b5', 'd5']); assert.equal(at(pos, 'c7') + at(pos, 'g7'), 'hh');
  pos = asked('screen-soldier', 1); assert.equal(at(pos, 'c5'), 'p'); assert.deepEqual(guards(pos, 'b', 'c5'), []); assert.deepEqual(guards(after('screen-soldier', 1), 'b', 'c5'), ['e7']); assert.deepEqual(guards(pos.play('g9e7'), 'b', 'c5'), ['e7']);
  pos = asked('screen-soldier', 2); assert.ok(!can(pos, 'b', 'a9d9')); assert.ok(can(after('screen-soldier', 2), 'b', 'a9d9')); assert.ok(!can(pos.play('f9e8'), 'b', 'a9d9')); assert.equal(at(after('screen-soldier', 2), 'e7') + at(after('screen-soldier', 2), 'e8') + at(pos, 'e9'), 'eak');

  assert.equal(at(Tree.position(branch('screen-trade'), 10), 'h9'), 'r'); pos = asked('screen-trade', 0); assert.equal(at(pos, 'h9'), 'R'); assert.deepEqual(onto(pos, 'b', 'h9'), ['g7']);
  pos = after('screen-trade', 0); assert.equal(pos.board.filter(piece => piece === 'R').length + pos.board.filter(piece => piece === 'r').length, 2); assert.ok(pos.board.slice(0, 45).every(piece => piece === '.' || XQ.side(piece) === 'b'), 'no red piece on Black\'s side of the river');
  assert.deepEqual(guards(asked('screen-trade', 1), 'b', 'e6'), ['c7']); assert.deepEqual(guards(after('screen-trade', 1), 'b', 'e6'), ['c7', 'g7']);
  pos = asked('screen-trade', 2); assert.deepEqual(gained('screen-trade', 2, 'a9'), ['c9']); assert.deepEqual(reach(pos.play('g9e7'), 'b', 'a9'), reach(pos, 'b', 'a9')); assert.deepEqual(guards(after('screen-trade', 2), 'b', 'g5').includes('e7'), true); assert.equal(at(pos, 'g5'), 'p');
});
test('a question asks for the idea and does not name the move', () => {
  for (const b of Tree.BRANCHES) b.steps.forEach((step, i) => {
    const pos = Tree.position(b, b.asks[i]), note = require('../web/game-tools.js').notateMove(pos, step.move);
    for (const text of [...step.ask, ...step.why, ...b.title, ...b.keep]) { assert.doesNotMatch(text, /[a-i]\d[a-i]\d/); assert.ok(!text.includes(note), `${b.id} ${i}`); }
  });
});
test('every text has its own English', () => {
  const pairs = Tree.pairs(); assert.ok(pairs.length > 80);
  for (const [vi, en, ...rest] of pairs) { assert.equal(rest.length, 0); assert.ok(vi && en); assert.doesNotMatch(en, VIETNAMESE); assert.doesNotMatch(vi + en, /[—<>]/); assert.doesNotMatch(en, /\b(square|squares|Rook|Knight|King|Bishop|centre|colour|practis)/); }
  assert.equal(new Map(pairs).size, new Set(pairs.map(([, en]) => en)).size, 'two texts share a translation');
});
test('in the browser the English is added too, whatever the order in which the files load', () => {
  const order = [...source('index.html').matchAll(/<script (?:type="text\/plain" data-english )?src="([\w-]+\.js)/g)].map(m => m[1]), box = {}; box.window = box; box.globalThis = box; const sandbox = vm.createContext(box);
  for (const file of order.filter(name => ['xiangqi.js', 'lesson-steps.js', 'opening-tree-data.js', 'opening-tree.js', 'content-en.js', 'i18n-en-ui.js'].includes(name))) vm.runInContext(source(file), sandbox, {filename:file});
  const added = source('v6-ui.js').match(/^\s*if\(root\.CCI18nEN&&root\.CCContentEN\)root.*$/m)[0]; vm.runInContext('(root => {' + added + '})(window)', sandbox);
  for (const [vi, en] of Tree.pairs()) assert.equal(box.CCI18nEN.translate(vi, text => text), en);
});

// ---- What is saved, and when a branch comes back ----
const DAY = 86400000, noon = Date.parse('2026-12-31T12:00:00+07:00'), ID = 'opening:cannon-main';
const walk = (state, day, how = 'own', {id = ID, minutes = 2, clock = noon} = {}) => Learning.finishBranch(state, id, {startedAt:clock + day * DAY - minutes * 60000, now:clock + day * DAY, success:how !== 'shown', assisted:how !== 'own'});
const dueDay = record => (Date.parse(record.dueAt) - noon) / DAY;
const reload = (state, now) => Learning.sanitize(JSON.parse(JSON.stringify(state)), {now});

test('a branch walked right comes back after 1, 2, 7, 14 and 30 days; help brings it back sooner', () => {
  let state = Learning.fresh(), day = 0; const gaps = [];
  for (let i = 0; i < 6; i++) { state = walk(state, day); gaps.push(dueDay(state.records[ID]) - day); day = dueDay(state.records[ID]); }
  assert.deepEqual(gaps, [1, 2, 7, 14, 30, 30]);
  state = walk(state, day, 'helped'); assert.equal(dueDay(state.records[ID]) - day, 2); assert.equal(state.records[ID].successStreak, 0);
  state = walk(state, day, 'shown', {minutes:1}); assert.equal(dueDay(state.records[ID]) - day, 1); assert.equal(state.records[ID].learningStatus, 'assisted');
  const {attempts, skill, puzzleId, seenCount, completionCount} = state.records[ID]; assert.deepEqual([skill, puzzleId, seenCount, completionCount, attempts.length], ['opening', ID, 1, 8, 8]);
  assert.ok(attempts.every(attempt => attempt.firstExposure === false && attempt.candidate === null)); assert.equal(state.session, null);
});
test('walking a branch again before its day counts as practice, and leaves the day and the steps as they are', () => {
  let state = walk(walk(Learning.fresh(), 0), 1); assert.equal(dueDay(state.records[ID]), 3);
  const early = walk(state, 2), record = early.records[ID]; assert.equal(dueDay(record), 3); assert.equal(record.successStreak, 2); assert.equal(record.attempts.length, 3); assert.equal(Date.parse(record.completedAt), noon + 2 * DAY);
  assert.equal(dueDay(walk(early, 3).records[ID]) - 3, 7, 'on its day it moves on as if nothing had happened between');
  // Right after a walk with help: the second one is not a proof yet.
  const again = walk(walk(Learning.fresh(), 0, 'helped'), 0, 'own', {minutes:1, clock:noon + 600000}).records[ID]; assert.equal(again.attempts.length, 2); assert.equal(Date.parse(again.dueAt), noon + 2 * DAY); assert.equal(again.successStreak, 0);
  assert.equal(dueDay(walk(state, 2, 'helped').records[ID]), 4, 'help before the day brings the usual two days');
});
test('the day changes at midnight in Vietnam, not 24 hours after the last walk', () => {
  const evening = Date.parse('2026-12-31T22:00:00+07:00'), first = Learning.finishBranch(Learning.fresh(), ID, {startedAt:evening - 60000, now:evening, success:true, assisted:false});
  const at = text => { const now = Date.parse(text); return Learning.finishBranch(first, ID, {startedAt:now - 60000, now, success:true, assisted:false}).records[ID]; };
  assert.equal(at('2026-12-31T23:59:00+07:00').dueAt, first.records[ID].dueAt); assert.equal(at('2027-01-01T00:10:00+07:00').dueAt, new Date(Date.parse('2027-01-03T00:10:00+07:00')).toISOString());
  assert.deepEqual([first.records[ID], at('2026-12-31T23:59:00+07:00'), at('2027-01-01T00:10:00+07:00')].map(record => record.attempts.at(-1).source), ['lesson', 'lesson', 'review']);
});
test('exercises keep their own rule: solving one again before its day still moves the day', () => {
  const attempt = (id, day) => ({id, startedAt:new Date(noon + day * DAY - 60000).toISOString(), completedAt:new Date(noon + day * DAY).toISOString(), success:true});
  const state = {...Learning.fresh(), records:{'cannon-01':{skill:'cannon', attempts:[attempt('a', 0), attempt('b', 0.1)]}, [ID]:{skill:'opening', attempts:[attempt('a', 0), attempt('b', 0.1)]}}}, saved = Learning.sanitize(state, {now:noon + DAY});
  assert.equal(saved.records['cannon-01'].successStreak, 2); assert.equal(saved.records[ID].successStreak, 1); assert.equal(dueDay(saved.records[ID]), 1);
});
test('the record survives a reload, an export and an import, and two machines agree about the day', () => {
  let state = walk(walk(walk(Learning.fresh(), 0), 0.2), 1, 'helped'); assert.deepEqual(reload(state, noon + 2 * DAY).records, state.records);
  const Import = require('../web/progress-import.js'), Tools = require('../web/game-tools.js');
  const file = JSON.stringify((Tools.safeExport || Learning.safeExport || require('../web/experience.js').safeExport)(state)), read = Import.apply(Learning.fresh(), Import.parse(file, {now:noon + 2 * DAY}), 'merge', {now:noon + 2 * DAY});
  assert.equal(read.records[ID].attempts.length, 3); assert.equal(read.records[ID].dueAt, state.records[ID].dueAt);
  // Two machines walk the same branch on the same day; whatever comes first, both see one history and one day.
  const one = walk(state, 3), two = walk(state, 3.1, 'own', {minutes:3}), merged = [[one, two], [two, one]].map(([a, b]) => Import.apply(a, Import.parse(JSON.stringify(Tools.safeExport ? Tools.safeExport(b) : require('../web/experience.js').safeExport(b)), {now:noon + 4 * DAY}), 'merge', {now:noon + 4 * DAY}).records[ID]);
  assert.equal(merged[0].attempts.length, 5); assert.equal(merged[0].dueAt, merged[1].dueAt); assert.equal(dueDay(merged[0]), 4, 'the second walk of the day changes nothing');
});
test('the same walk is saved once, and a wrong clock never costs what was there', () => {
  const state = walk(Learning.fresh(), 0), again = walk(state, 0); assert.equal(again, state);
  assert.throws(() => walk(state, -1), RangeError); assert.throws(() => Learning.finishBranch(state, ID, {startedAt:noon + 1, now:noon, success:true}), RangeError);
  for (const id of ['cannon-main', 'opening:', 'opening:a b', '__proto__']) assert.throws(() => Learning.finishBranch(state, id, {startedAt:noon, now:noon, success:true}), TypeError);
  assert.throws(() => Learning.finishBranch(state, ID, {startedAt:noon, now:noon}), TypeError); assert.deepEqual(Object.keys(state.records), [ID]); assert.equal(state.records[ID].attempts.length, 1);
});

// ---- The page in the app ----
function page(hash = '#tree/cannon-main', {active = false, state = Learning.fresh(), now = noon} = {}) {
  const main = {innerHTML:''}, handlers = {}, calls = [], clock = {now};
  const doc = {addEventListener:(type, fn) => (handlers[type] ||= []).push(fn), documentElement:{lang:'vi'}, getElementById:() => null, querySelector:() => null, querySelectorAll:() => []};
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : [clock.now])); } static now() { return clock.now; } }
  const box = {console, document:doc, location:{hash}, addEventListener:(type, fn) => (handlers[type] ||= []).push(fn), Date:Clock, XQ, CCSteps:Steps, KEY:'guest', state, selected:null, boardFlipped:false, sounds:[], saves:0, calls, prefs:{pieces:'han'}, CC:{...Learning, ...require('../web/game-tools.js')}};
  Object.assign(box, {window:box, route:() => box.location.hash.slice(1).split('/'), activeGame:() => active ? {id:'g'} : null, render:() => { main.innerHTML = box.CCTree.page(box.route()[1]); }, save:() => { box.saves++; }, playSound:kind => box.sounds.push(kind), tapHint:() => calls.push('hint'), invalidMove:() => calls.push('invalid'), date:value => new Date(value).toISOString().slice(0, 10),
    heading:(title, sub, back) => `<h1>${title}</h1><p>${sub}</p><a href="#${back}">back</a>`, empty:title => `<p>${title}</p>`, playFrom:(pos, side) => `[play ${side} ${pos.fen()}]`,
    boardHTML:(pos, options = {}) => `<board data-fen="${pos.fen()}" data-interactive="${!!options.interactive}" data-mark="${options.mark || ''}" data-last="${options.last || ''}" data-focus="${(options.focus || []).join()}"></board>`,
    CCPieces:{nameOf:require('../web/piece-guide.js').nameOf, diagram:({fen, flip, arrow}) => `[board ${flip} ${arrow.join('')} ${fen}]`}, CCPractice:{mark:id => `[mark ${id}]`}});
  const sandbox = vm.createContext(box); for (const file of ['opening-tree-data.js', 'opening-tree.js']) vm.runInContext(source(file), sandbox, {filename:file});
  const click = (kind, value) => { const target = {dataset:kind === 'square' ? {square:value} : {tree:kind}, closest:selector => (selector === '[data-square]') === (kind === 'square') ? target : null}; for (const fn of handlers.click) fn({target}); };
  const a = {box, clock, html:() => main.innerHTML, press:kind => click(kind), go:to => { box.location.hash = to; for (const fn of handlers.hashchange) fn({}); box.render(); }, play:move => { click('square', move.slice(0, 2)); click('square', move.slice(2)); }};
  // Answers the open question with the move of the branch and goes on to the next one.
  a.answer = (steps = 1) => { for (let k = 0; k < steps; k++) { const b = Tree.find(box.route()[1]), i = b.steps.findIndex(step => a.html().includes(`class="tree-ask">${step.ask[0]}<`)); a.play(b.steps[i].move); a.press(i + 1 === b.steps.length ? 'end' : 'next'); } };
  box.render(); return a;
}
const fenAt = (id, ply) => `data-fen="${Tree.position(branch(id), ply).fen()}"`;
test('the move and its reason stay hidden until the learner has answered, and a question cannot be skipped', () => {
  const a = page(), b = branch('cannon-main'), hidden = i => assert.ok(!a.html().includes(b.steps[i].why[0]) && !/\[play|đi Pháo\.|P2-5/.test(a.html()));
  assert.match(a.html(), /Nước 1\/5 của bạn/); assert.ok(a.html().includes(b.steps[0].ask[0]) && a.html().includes(fenAt(b.id, 0)) && a.html().includes('data-interactive="true"')); hidden(0);
  for (const kind of ['next', 'jump', 'end', 'show']) { a.press(kind); assert.ok(a.html().includes(fenAt(b.id, 0)), kind); hidden(0); }
  a.play('h2e2'); assert.match(a.html(), /Đúng rồi!/); assert.ok(a.html().includes(b.steps[0].why[0])); assert.match(a.html(), /<b>Bạn đi Pháo\.<\/b> <span class="tiny-badge">P2-5/); assert.deepEqual(a.box.sounds, ['success']); assert.match(a.html(), /data-interactive="false"/);
  a.press('next'); assert.match(a.html(), /<b>Đen đi Mã\.<\/b>/); assert.match(a.html(), /data-last="h9g7"/); assert.ok(a.html().includes(b.steps[1].ask[0])); assert.ok(!a.html().includes(b.steps[1].why[0]));
});
test('a wrong move is answered on the board and tried again; a good other move is no mistake', () => {
  const a = page(), b = branch('cannon-main'); a.answer();
  a.play('e2e6'); assert.match(a.html(), /Nước này kém rõ/); assert.ok(a.html().includes(`data-fen="${asked(b.id, 1).play('e2e6').fen()}"`)); assert.match(a.html(), /data-mark="g7e6"/); assert.match(a.html(), /Đối thủ dùng Mã ăn Pháo\./); assert.ok(!a.html().includes(b.steps[1].why[0]));
  const fen = a.html(); a.play('h0g2'); assert.equal(a.html(), fen, 'the board waits for "try again"'); a.press('retry'); assert.ok(a.html().includes(fenAt(b.id, 2)) && a.html().includes(`class="tree-ask">${b.steps[1].ask[0]}</h3>`));
  a.play('c3c4'); assert.match(a.html(), /Nước này cũng tốt/); assert.match(a.html(), /data-mark="c3c4"/); assert.ok(a.html().includes(fenAt(b.id, 2))); a.play('h0g2');
  assert.deepEqual(a.box.sounds, ['success', 'move', 'error', 'move', 'success']); a.press('next'); a.answer(3);
  assert.match(a.html(), /Bạn tự tìm được 4\/5 nước ngay lần đầu/); assert.match(a.html(), /Nước cần nhớ thêm:<\/p><ul class="plain-list"><li><b>Bạn đi Mã\.<\/b> <span class="tiny-badge">M2\.3</); assert.match(a.html(), /hai ngày nữa ôn lại/); assert.match(a.html(), /<b>2027-01-02<\/b>/);
  const other = page(); other.play('b2e2'); assert.ok(other.html().includes(b.steps[0].other.b2e2[0])); other.answer(5); assert.match(other.html(), /5\/5 nước ngay lần đầu/); assert.doesNotMatch(other.html(), /Nước cần nhớ thêm/);
  // A move that loses a little is no answer of the page's own words either: it is said, and it counts as a try.
  const third = page(), fair = asked(b.id, 0).legalMoves().find(move => Tree.judge(b, 0, move).kind === 'fair'); third.play(fair); assert.match(third.html(), /Nước này đi được, nhưng Pikafish chấm thấp hơn/); assert.ok(third.html().includes(`data-mark="${fair}"`)); third.answer(5); assert.match(third.html(), /4\/5 nước ngay lần đầu/);
});
test('help comes in two steps: the piece first, then the move', () => {
  const a = page('#tree/screen-main'), b = branch('screen-main'); a.press('show'); assert.ok(a.html().includes(fenAt(b.id, 1))); assert.match(a.html(), /data-focus=""/);
  a.press('hint'); assert.match(a.html(), /data-focus="h9"/); assert.match(a.html(), /Gợi ý: quân Mã đang được khoanh tròn/); assert.ok(a.html().includes(fenAt(b.id, 1)) && !a.html().includes(b.steps[0].why[0])); a.press('show'); assert.match(a.html(), /Nước của nhánh này/); assert.ok(a.html().includes(b.steps[0].why[0])); assert.doesNotMatch(a.html(), /Đúng rồi/);
  a.press('next'); assert.match(a.html(), /data-focus=""/); a.answer(4); assert.match(a.html(), /4\/5/); assert.match(a.html(), /ngày mai ôn lại/); const [attempt] = a.box.state.records['opening:screen-main'].attempts; assert.deepEqual([attempt.success, attempt.assisted], [false, true]);
});
test('a finished branch is saved once with its next day, also when the learner leaves before the last card', () => {
  const a = page(), b = branch('cannon-main'); a.answer(4); assert.equal(a.box.saves, 0); assert.deepEqual(a.box.state.records, {}); a.clock.now += 120000; a.play(b.steps[4].move); assert.equal(a.box.saves, 1); assert.match(a.html(), /Xem kết quả/);
  a.press('end'); assert.equal(a.box.saves, 1); assert.match(a.html(), /Hẹn ôn lại:<\/span> <b>2027-01-01<\/b>/); assert.ok(a.html().includes(b.keep[0])); assert.ok(a.html().includes(`[play w ${Tree.position(b, 9).fen()}]`)); assert.match(a.html(), /href="#tree\/cannon-free">Nhánh tiếp →/);
  assert.equal(Math.round((Date.parse(a.box.state.records[ID].completedAt) - Date.parse(a.box.state.records[ID].attempts[0].startedAt)) / 1000), 120);
  a.press('back'); assert.match(a.html(), /Xem kết quả/); a.press('end'); a.press('again'); assert.match(a.html(), /Nước 1\/5/); a.clock.now += 60000; a.answer(5); assert.match(a.html(), /lịch ôn giữ nguyên/); assert.equal(a.box.state.records[ID].attempts.length, 2); assert.match(a.html(), /<b>2027-01-01<\/b>/);
  a.go('#tree'); assert.match(a.html(), /Luyện lại →/); a.go('#tree/cannon-main'); assert.match(a.html(), /Nước 1\/5/, 'coming back starts the branch again');
});
test('an unfinished branch waits in this tab, and starts again for another account', () => {
  const a = page(); a.answer(2); a.go('#lessons'); a.go('#tree/cannon-main'); assert.match(a.html(), /Nước 3\/5/);
  a.box.KEY = 'someone'; a.box.render(); assert.match(a.html(), /Nước 1\/5/); a.answer(1); a.go('#tree/cannon-free'); assert.match(a.html(), /Nước 1\/3/); assert.ok(a.html().includes('Bạn đã đưa Pháo vào giữa.'));
});
test('a branch that is being walked keeps an updated page from reloading by itself; nothing else does', () => {
  const a = page(), waits = () => a.box.CCTree.walking(); assert.equal(waits(), false); a.play('h2e2'); assert.equal(waits(), true); a.go('#lessons'); assert.equal(waits(), false); a.go('#tree/cannon-main'); assert.equal(waits(), true);
  a.press('next'); a.answer(4); assert.match(a.html(), /Bạn đã đi hết nhánh này/); assert.equal(waits(), false, 'it is saved'); const other = page('#tree/screen-main'); other.press('hint'); assert.equal(other.box.CCTree.walking(), true);
  assert.match(source('v5-ui.js'), /function occupied\(\)\{return [^}]*window\.CCTree\?\.walking\(\)/);
});
test('the moves before a question can be read back and forth without giving anything away', () => {
  const a = page('#tree/screen-trade'), b = branch('screen-trade'), first = b.asks[0]; assert.match(a.html(), /Đỏ dùng Xe ăn Xe/); a.press('back'); assert.match(a.html(), /Các nước trước/); assert.match(a.html(), /Bạn đi Pháo/);
  for (let i = 0; i < 20; i++) a.press('back'); assert.match(a.html(), /Thế cờ ban đầu/); assert.ok(a.html().includes(fenAt(b.id, 0))); assert.match(a.html(), /Bạn cầm Đen/); a.press('next'); assert.match(a.html(), /Đỏ đi Pháo/); a.press('jump'); assert.ok(a.html().includes(fenAt(b.id, first))); assert.match(a.html(), /Nước 1\/3/);
  a.answer(1); a.press('back'); assert.ok(a.html().includes(b.steps[0].why[0]), 'an answered move keeps its reason'); a.press('next'); assert.match(a.html(), /Nước 2\/3/); assert.ok(!a.html().includes(b.steps[1].why[0]));
});
test('a tap elsewhere is explained, and the board shows the learner\'s side until it is turned by hand', () => {
  const a = page('#tree/screen-main'); assert.equal(a.box.boardFlipped, true); a.box.boardFlipped = false; a.box.render(); assert.equal(a.box.boardFlipped, false);
  a.play('e5e4'); assert.deepEqual(a.box.calls, ['hint', 'hint']); a.play('h9h8'); assert.deepEqual(a.box.calls, ['hint', 'hint', 'invalid']); assert.equal(page().box.boardFlipped, false);
  // app.js turns the board for its own pages: back on this branch the learner's side is at the bottom again.
  a.go('#tree'); a.box.boardFlipped = false; a.go('#tree/screen-main'); assert.equal(a.box.boardFlipped, true);
});
test('a wrong clock is told, and nothing is lost', () => {
  const state = walk(Learning.fresh(), 5), a = page('#tree/cannon-main', {state}); a.answer(5); assert.match(a.html(), /Chưa ghi được kết quả/); assert.equal(a.box.state, state); assert.equal(a.box.saves, 0);
});
test('the tree shows every branch with the answer it is about, and one main button: due first, then new', () => {
  const list = page('#tree'); for (const b of Tree.BRANCHES) { assert.ok(list.html().includes(`#tree/${b.id}"`)); assert.ok(list.html().includes(b.title[0])); assert.ok(list.html().includes(`[mark opening:${b.id}]`)); }
  assert.equal((list.html().match(/class="primary"/g) || []).length, 1); assert.match(list.html(), /class="primary" href="#tree\/cannon-main"/); assert.match(list.html(), /chưa phải cả lý thuyết khai cuộc/); assert.match(list.html(), /chưa có người chơi giỏi duyệt/);
  // The answers in the pictures differ, so the pictures tell the branches apart.
  const arrows = list.html().match(/\[board (?:true|false) \w{4}/g); assert.equal(arrows.length, 8); assert.equal(new Set(arrows).size, 8);
  let state = walk(walk(Learning.fresh(), 0), 0, 'own', {id:'opening:cannon-free'}); const primary = (state, now) => page('#tree', {state, now}).html().match(/class="primary" href="#([\w/-]+)"/)[1];
  assert.equal(primary(state, noon + 1), 'tree/cannon-same'); assert.equal(primary(state, noon + DAY + 1), 'tree/cannon-main'); for (const b of Tree.BRANCHES) state = walk(state, 0, 'own', {id:'opening:' + b.id}); assert.equal(primary(state, noon + 1), 'play');
});
test('the ways in say what is waiting, and nothing opens for an unknown name', () => {
  const fresh = page('#tree').box.CCTree; assert.equal(fresh.queue(), ''); assert.match(fresh.firstStep().cta, /href="#tree"/); assert.doesNotMatch(fresh.card(), /Bạn đã đi/); assert.match(fresh.lessonLink('opening-central-cannon'), /#tree\/cannon-main/); assert.match(fresh.lessonLink('opening-screen-horses'), /#tree\/screen-main/); assert.equal(fresh.lessonLink('opening-development'), '');
  const state = walk(walk(Learning.fresh(), 0), -3, 'own', {id:'opening:screen-main'}), some = page('#tree', {state}).box.CCTree; assert.equal(some.firstStep(), null); assert.match(some.card(), /Bạn đã đi 2\/8 nhánh/);
  const rows = some.queue(); assert.ok(rows.indexOf('#tree/screen-main') < rows.indexOf('#tree/cannon-main')); assert.match(rows, /class="due-now">Ôn nhánh khai cuộc · Đến hạn/); assert.match(rows, /Ôn nhánh khai cuộc · Hẹn 2027-01-01/); assert.match(page('#tree/nope').html(), /Không có nhánh này/);
});
test('the page is closed while a game is going on, also an online one', () => {
  assert.match(source('app.js'), /activeGame\(\)&&\[[^\]]*'tree'[^\]]*\]\.includes\(page\)/); assert.match(source('online-play.js'), /PROTECTED=new Set\(\[[^\]]*'tree'/);
  const a = page(undefined, {active:true}); a.play('h2e2'); assert.equal(a.box.selected, null); assert.match(a.html(), /Nước 1\/5/);
});

let passed = 0;
for (const {name, fn} of tests) { try { fn(); passed++; } catch (error) { console.error('FAIL ' + name + '\n' + (error.stack || error)); process.exitCode = 1; } }
console.log(`${passed}/${tests.length} opening tree tests passed`);
