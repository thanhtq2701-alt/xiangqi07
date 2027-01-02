'use strict';
// How far each exercise has been checked (web/content-status.js): the page may only claim what was really checked.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const XQ = require('../web/xiangqi.js');
const Status = require('../web/content-status.js');
const Course = require('../web/curriculum.js');
const FIXTURES = new Function(fs.readFileSync(path.join(__dirname, '../web/fixtures.js'), 'utf8') + ';return FIXTURES;')();
const tests = []; const test = (name, fn) => tests.push({name, fn});
const check = (item, key, reviews) => Status.of(item, reviews).checks.find(c => c.key === key);
const lines = Course.exercises;

// A legal move made without asking the rules again whether it is legal: play() looks through all moves every time.
const go = (pos, move) => { const board = pos.board.slice(), [from, to] = XQ.parseMove(move); board[to] = board[from]; board[from] = '.'; return new XQ.Position(board, XQ.other(pos.turn)); };
// The same rules as tools/mine_exercises.py: the learner may only give check, every reply of the other side is tried.
// first: the only move to try in the first position, the one of the exercise.
function forced(pos, left, first, seen = new Map()) {
  const key = pos.fen() + '|' + left; if (seen.has(key)) return seen.get(key);
  seen.set(key, false);
  const checks = (first ? [first] : pos.legalMoves()).map(move => [move, go(pos, move)]).filter(([, next]) => next.inCheck()).map(([move, next]) => [move, next, next.legalMoves()]);
  if (checks.some(([, , replies]) => !replies.length)) { seen.set(key, true); return true; }
  if (left > 1) for (const [, next, replies] of checks.sort((a, b) => a[2].length - b[2].length)) if (replies.every(reply => forced(go(next, reply), left - 1, null, seen))) { seen.set(key, true); return true; }
  return false;
}
test('where the page says that every defense was tried, the rules really prove the checkmate', () => {
  const claimed = lines.filter(e => /mọi cách đỡ/.test(check(e, 'rules').text)); assert.ok(claimed.length > 150);
  const failed = claimed.filter(e => !forced(XQ.Position.fromFen(e.fen), e.decisions, e.exampleLine[0])).map(e => e.id);
  assert.deepEqual(failed, []);
});
test('a checkmate with a quiet move, and a capture exercise, claim less', () => {
  for (const e of lines) {
    let pos = XQ.Position.fromFen(e.fen); const quiet = e.exampleLine.filter((move, i) => { pos = pos.play(move); return i % 2 === 0 && !pos.inCheck(); }).length > 0, said = check(e, 'rules').text;
    if (e.objective === 'material') assert.match(said, /đếm quân/); else assert.equal(/mọi cách đỡ/.test(said), !quiet, e.id);
  }
  assert.match(check(lines.find(e => e.id === 'mid-endgame-01'), 'rules').text, /xác nhận thế cuối là chiếu hết/);
});
test('Pikafish is named only where the exercise records it', () => {
  for (const e of lines) {
    const engine = check(e, 'engine'); assert.equal(engine.done, !!e.proof.authorEngineCheck, e.id);
    if (engine.done) assert.equal(/800 nghìn nút/.test(engine.text), e.proof.authorEngineCheck.includes('800k'), e.id);
  }
  for (const p of FIXTURES) assert.equal(check(p, 'engine').done, p.verification.startsWith('Pikafish'), p.id);
  assert.equal(FIXTURES.filter(p => check(p, 'rules').text === 'Bộ luật xác nhận chỉ có một nước chiếu hết.').every(p => XQ.Position.fromFen(p.fen).legalMoves().filter(move => !XQ.Position.fromFen(p.fen).play(move).legalMoves().length).length === 1), true);
});
test('the author is named as the exercise says', () => {
  for (const e of lines) assert.equal(/Claude/.test(Status.of(e).author), /^Bài do Claude/.test(e.verification), e.id);
  for (const p of FIXTURES) assert.equal(Status.of(p).author, p.source === 'synthetic-claude-v1' ? 'Claude (AI)' : 'Codex (AI)');
  assert.equal(Status.of({id:'custom-1', status:'published'}).author, 'Chủ website');
});
test('the owner is named only for the exercises that the owner has gone through', () => {
  const pack = lines.filter(e => e.proof?.method === 'author-tree'), waiting = pack.filter(e => Status.OWNER_PENDING.some(prefix => e.id.startsWith(prefix)));
  for (const prefix of Status.OWNER_PENDING) assert.ok(waiting.some(e => e.id.startsWith(prefix)), `no exercise starts with ${prefix}`);
  for (const e of lines) assert.equal(check(e, 'owner').done, pack.includes(e) && !waiting.includes(e), e.id);
  for (const e of waiting) assert.match(check(e, 'owner').text, /Chưa ghi nhận chủ dự án duyệt/, e.id);
  assert.equal(Status.count(lines).owner, pack.length - waiting.length);
});
test('nobody is called a reviewer without a record for this very version', () => {
  assert.equal(Status.REVIEWS.length, 0, 'a new record needs a real review: check the name, the date and the consent, then change this number');
  const e = lines[2], records = [{id:e.id, version:e.version || 1, by:'A <b>', on:'2027-02-01'}];
  assert.equal(check(e, 'expert').done, false); assert.match(check(e, 'expert').text, /Chưa có người chơi giỏi duyệt/);
  assert.equal(check(e, 'expert', records).done, true); assert.equal(check({...e, version:(e.version || 1) + 1}, 'expert', records).done, false);
  assert.equal(Status.count(lines).expert, 0); assert.equal(Status.count(lines, records).expert, 1);
});
test('the counts on the page are counts, and the card opens closed', () => {
  global.heading = title => `<h1>${title}</h1>`;
  const sum = Status.count(FIXTURES); assert.deepEqual([sum.all, sum.rules, sum.expert], [FIXTURES.length, FIXTURES.length, 0]); assert.ok(sum.engine > 12 && sum.engine < FIXTURES.length);
  const page = Status.page(FIXTURES, lines); assert.ok(page.includes(`0/${lines.length}`) && page.includes(`${sum.engine}/${FIXTURES.length}`));
  const card = Status.card(lines[2]); assert.match(card, /^<details class="separation check-card"><summary>/); assert.equal((card.match(/<li/g) || []).length, 4);
});
test('a basic exercise shows its checks only next to the explanation', () => {
  const app = fs.readFileSync(path.join(__dirname, '../web/app.js'), 'utf8'), card = app.indexOf('CCStatus?.card(p)');
  assert.ok(card > app.indexOf('Ý tưởng cần giữ lại') && card === app.lastIndexOf('CCStatus?.card('));
});
test('the file comes after the page: an open page of checks is drawn again, or the lessons when it does not come', () => {
  const app = fs.readFileSync(path.join(__dirname, '../web/app.js'), 'utf8'), index = fs.readFileSync(path.join(__dirname, '../web/index.html'), 'utf8');
  assert.match(index, /<script type="text\/plain" data-status src="content-status\.js\?v=[0-9a-f]{8}"><\/script>/); assert.doesNotMatch(index, /<script src="content-status/);
  const loader = app.slice(app.indexOf('let statusFailed=false;'), app.indexOf('// The pages of a shared game')), view = app.match(/case'checked':content=(.*?);break;case/)[1];
  const open = page => { const scripts = [], box = {loads:[], drawn:0, page}; Object.assign(box, {window:box, addEventListener:(name, fn) => box.loads.push(fn), route:() => [box.page], render() { box.drawn++; }, puzzleBank:() => [], lessons:() => 'LESSONS',
    document:{querySelector:selector => ({getAttribute:() => selector.slice(12, -1) + '.js'}), createElement:() => ({}), head:{append:script => scripts.push(script)}}});
    require('node:vm').createContext(box); require('node:vm').runInContext(loader, box); const show = () => require('node:vm').runInContext(view, box); return {box, scripts, show, load() { for (const fn of box.loads) fn(); return scripts.find(script => script.src === 'status.js'); }}; };
  const good = open('checked'); assert.match(good.show(), /Đang tải…/); assert.equal(good.scripts.length, 0); const script = good.load(); assert.deepEqual(good.scripts.map(x => x.src), ['usage.js', 'status.js', 'hints.js', 'guest-bot.js']); good.box.CCStatus = {page:() => 'CHECKS'}; script.onload(); assert.deepEqual([good.box.drawn, good.show()], [1, 'CHECKS']);
  const bad = open('checked'); bad.load().onerror(); assert.deepEqual([bad.box.drawn, bad.show()], [1, 'LESSONS']);
  const other = open('line'); const late = other.load(); other.box.CCStatus = {}; late.onload(); assert.equal(other.box.drawn, 0, 'a page where somebody may be writing is left alone');
});
test('before a line is tried, the card does not say whether its moves are all checks', () => {
  for (const line of lines.filter(x => x.proof)) assert.ok(!/chuỗi chiếu|cách đỡ/.test(Status.card(line, true)), line.id);
  assert.ok(lines.some(line => /cách đỡ/.test(Status.card(line))));
  const ui = fs.readFileSync(path.join(__dirname, '../web/v6-learning-ui.js'), 'utf8');
  assert.ok(ui.indexOf('CCStatus?.card(e,true)') > ui.indexOf('Quan sát trước khi xem lời giải')); assert.equal(ui.split('CCStatus?.card(e,true)').length, 2);
});

let passed = 0;
for (const {name, fn} of tests) { try { fn(); passed++; } catch (error) { console.error('FAIL ' + name + '\n' + (error.stack || error)); process.exitCode = 1; } }
console.log(`${passed}/${tests.length} content status tests passed`);
