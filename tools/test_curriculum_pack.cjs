/* The 70 exercises imported from the owner's workbook (web/curriculum-pack.js):
 * data integrity, grading of the learner's moves, Black-to-move exercises and English coverage.
 * Run: node tools/test_curriculum_pack.cjs */
'use strict';
const assert = require('node:assert/strict');
const XQ = require('../web/xiangqi.js');
const GT = require('../web/game-tools.js');
const PACK = require('../web/curriculum-pack.js');
const C = require('../web/curriculum.js');
const L = require('../web/line-practice.js');
const CC = require('../web/learning.js');
const EN = require('../web/content-en.js');
const T = Date.parse('2026-11-20T08:00:00.000Z');
const answers = ['Tôi thấy quân bị bắt.', 'Giành quân hoặc chiếu hết.', 'Đối thủ sẽ chạy hoặc che.'];
const clone = value => JSON.parse(JSON.stringify(value));
const pack = PACK.exercises.map(e => C.findExercise(e.id));
// The owner's workbook exercises, and the batches written by Claude (tools/curriculum_claude/).
const owner = pack.filter(e => e.proof.author !== 'claude'), claude = pack.filter(e => e.proof.author === 'claude');
const byId = id => C.findExercise(id);
const VI_NOTATION = /(?<![\wÀ-ỹ])(Tg|X|P|M|B|S|V)([1-9][tsg]?|[tsg][1-9]?)[.\-\/][1-9](?![\wÀ-ỹ])/i;
let passed = 0;
const tests = [];
const test = (name, fn) => tests.push({ name, fn });

function play(e, moves, from = e.fen) { let p = XQ.Position.fromFen(from); for (const m of moves) p = p.play(m); return p; }
// Walk the main line through line-practice.js exactly as the app does.
function solve(e, pick = node => node.choices[0].move) {
  let session = L.create(e, { now: T, firstExposure: true }), now = T + 1000, outcome;
  for (let guard = 0; !session.solved; guard++) {
    assert.ok(guard < 20, e.id + ' does not finish');
    const result = L.submit(e, session, { move: pick(e.nodes[session.nodeId], session), answers, now });
    outcome = result.outcome;
    assert.ok(['advanced', 'solved'].includes(outcome), e.id + ': ' + outcome);
    session = result.session; now += 1000;
  }
  return { session, outcome, now };
}
function sessionAt(e, nodeId) {
  let session = L.create(e, { now: T, firstExposure: true }), now = T + 1000;
  while (session.nodeId !== nodeId) { session = L.submit(e, session, { move: e.nodes[session.nodeId].choices[0].move, answers, now }).session; now += 1000; }
  return { session, now };
}

test('the pack holds the 70 reviewed exercises in the owner\'s 8 topics', () => {
  assert.equal(PACK.format, 'cochill-curriculum-pack-v2');
  assert.equal(owner.length, 70);
  assert.ok(pack.every(Boolean), 'every pack exercise is in the curriculum');
  const count = key => owner.reduce((acc, e) => (acc[e[key]] = (acc[e[key]] || 0) + 1, acc), {});
  assert.deepEqual(count('chapterId'), { 'opening-foundation': 10, rook: 9, cannon: 9, horse: 9, pawn: 5, kingSafety: 10, coordination: 9, 'end-basic': 9 });
  assert.deepEqual(count('objective'), { material: 35, mate: 35 });
  assert.deepEqual(count('difficulty'), { intermediate: 50, advanced: 20 });
  // 8 Black-to-move exercises; mid-opening-03 got its "Đen đi trước." in the workbook fix of 2026-11-20.
  assert.deepEqual(count('learner'), { w: 62, b: 8 });
  const ids = C.exercises.map(e => e.id);
  assert.equal(new Set(ids).size, ids.length, 'no duplicate exercise id');
  assert.deepEqual(ids.slice(0, 2), ['v6-rooks-palace-a', 'v6-rooks-palace-b'], 'the authored exercises stay first');
  for (const e of pack) {
    // In its chapter exactly when it is open: always for the owner's, from its day for Claude's.
    assert.equal(C.findChapter(e.chapterId).exerciseIds.includes(e.id), C.isReleased(e), e.id);
    assert.equal(e.version >= 1, true);
    assert.equal(Object.isFrozen(e), true, 'curriculum content is frozen');
  }
  assert.deepEqual(C.courses[1].chapterIds, ['rook', 'cannon', 'horse', 'pawn', 'kingSafety', 'coordination']);
  assert.equal(C.findChapter('pawn').title, 'Tốt');
});

test('every tree is valid line-v1 and ends as its objective says', () => {
  for (const e of pack) {
    assert.equal(L.validate(e), true, e.id);
    assert.equal(Object.keys(e.nodes).length, e.decisions, e.id);
    assert.equal(e.exampleLine.length, 2 * e.decisions - 1, e.id);
    assert.equal(XQ.Position.fromFen(e.fen).turn, e.learner, e.id);
    const end = play(e, e.exampleLine), start = XQ.Position.fromFen(e.fen);
    if (e.objective === 'mate') {
      assert.equal(end.status().over && end.status().winner === e.learner && end.inCheck(), true, e.id + ' ends in checkmate');
    } else {
      assert.equal(end.status().over, false, e.id);
      assert.ok(L.material(end, e.learner) > L.material(start, e.learner), e.id + ' ends ahead in material');
      assert.equal(e.proof.materialGain, L.material(end, e.learner) - L.material(start, e.learner), e.id);
    }
    // Honest labels: the app checks rules; it does not claim Pikafish or expert proof.
    assert.equal(e.proof.method, 'author-tree');
    assert.equal(e.proof.pikafishVerified, false);
    assert.equal(e.proof.expertReviewed, false);
    assert.match(e.verification, e.proof.author === 'claude' ? /^Bài do Claude \(AI\) soạn từ ván tự đấu Pikafish.*chưa qua chuyên gia/
      : /^Thuộc bộ 70 bài của chủ dự án, phần lớn làm cùng công cụ AI\. Lời giải do tác giả duyệt.*Pikafish ngoài ứng dụng.*chưa qua chuyên gia/);
  }
});

test('the English credit of the owner\'s 70 exercises names the AI tools and never says that the author built them', () => {
  assert.equal(owner.length, 70);
  for (const e of owner) assert.match(PACK.en[e.id].verification, /^From the project owner's set of 70 exercises, most of them made with AI tools\. Solution reviewed by the author/, e.id);
  assert.doesNotMatch(JSON.stringify(PACK.en), /Built by the author/);
});

test('nothing shown before reflection gives the solution away', () => {
  for (const e of pack) {
    const idea = C.exerciseTexts(e)?.idea;
    assert.ok(typeof idea === 'string' && idea.length > 10, e.id + ' has its idea in the chapter texts');
    for (const text of [e.title, e.goal, e.difficultyLabel, e.verification]) {
      assert.equal(VI_NOTATION.test(text), false, e.id + ': ' + text);
      for (const move of e.exampleLine) assert.equal(text.includes(move), false, e.id);
      assert.equal(text.includes(idea), false, e.id);
    }
    assert.equal(e.goal.startsWith(e.learner === 'b' ? 'Đen đi trước.' : 'Đỏ đi trước.'), true, e.id);
    assert.ok(e.goal.includes(`trong ${e.decisions} lượt`), e.id);
  }
});

test('the main line is accepted move by move and completes once', () => {
  for (const e of pack) {
    const { session, outcome, now } = solve(e);
    assert.equal(outcome, 'solved', e.id);
    assert.equal(session.history.length, e.decisions, e.id);
    assert.equal(session.failureCount, 0, e.id);
    const done = L.finish(e, session, { now });
    assert.equal(done.attempt.learnerDecisions, e.decisions);
    assert.equal(done.attempt.verification, 'author-tree');
    // A synced attempt replays against the tree and survives sanitizing.
    assert.ok(L.sanitizeAttempt(e, clone(done.attempt), { now: now + 1000 }), e.id);
    const state = { ...CC.fresh(), lineAttempts: [done.attempt] };
    assert.equal(CC.sanitize(clone(state), { now: now + 1000 }).lineAttempts.length, 1, e.id);
  }
});

test('the workbook\'s other accepted move and every immediate final mate are accepted', () => {
  const hard = byId('hard-pawn-03'), last = hard.nodes.n5;
  assert.deepEqual(last.choices.map(c => c.move), ['f7e7', 'f7f8']);
  const alternative = solve(hard, (node, s) => node.id === 'n5' ? 'f7f8' : node.choices[0].move);
  assert.equal(alternative.outcome, 'solved');
  assert.equal(alternative.session.history.at(-1).move, 'f7f8');
  assert.ok(L.sanitizeAttempt(hard, L.finish(hard, alternative.session, { now: alternative.now }).attempt, { now: alternative.now + 1 }));
  // hard-pawn-01: the rules find two more mates on the last move (owner decision 20/11/2026).
  const pawn = byId('hard-pawn-01'), final = pawn.nodes.n4;
  assert.deepEqual(final.choices.filter(c => c.auto === 'mate').map(c => c.move).sort(), ['e8e9', 'e8f8']);
  for (const move of final.choices.map(c => c.move)) {
    const { session, now } = sessionAt(pawn, 'n4');
    const out = L.submit(pawn, session, { move, now });
    assert.equal(out.outcome, 'solved', move);
  }
  // Every accepted final move of a checkmate exercise mates, and no immediate mate is left out.
  for (const e of pack.filter(x => x.objective === 'mate')) {
    for (const node of Object.values(e.nodes)) {
      if (node.choices[0].next !== null) continue;
      const p = XQ.Position.fromFen(node.fen);
      const mates = p.legalMoves().filter(m => { const q = p.play(m); return q.status().over && q.inCheck(); }).sort();
      assert.deepEqual(node.choices.map(c => c.move).sort(), mates, e.id);
    }
  }
});

test('a legal move outside the reviewed tree waits for verification and costs no attempt', () => {
  for (const e of pack) {
    for (const node of Object.values(e.nodes)) {
      assert.deepEqual(node.rejectedMoves, [], e.id);
    }
    const node = e.nodes[e.root], legal = XQ.Position.fromFen(node.fen).legalMoves(), other = legal.find(m => !node.choices.some(c => c.move === m));
    if (!other) continue;
    const out = L.submit(e, L.create(e, { now: T }), { move: other, answers, now: T + 1000 });
    assert.equal(out.outcome, 'pending_verification', e.id);
    assert.equal(out.session.failureCount, 0, e.id);
    assert.equal(out.session.attempts.length, 0, e.id);
    // a0a9 can be legal (a Chariot on an open file, as in ai-20261216-09); a0a9 and a9a0 never both are.
    const illegal = ['a0a9', 'a9a0'].find(m => !legal.includes(m));
    assert.equal(L.submit(e, L.create(e, { now: T }), { move: illegal, answers, now: T + 1000 }).outcome, 'illegal', e.id);
  }
});

test('Claude-written exercises carry their label, an opening day and, for checkmates, the rules proof', () => {
  assert.ok(claude.length > 0, 'the first batch is in the pack');
  for (const e of claude) {
    assert.match(e.id, /^ai-\d{8}-\d{2}$/, e.id);
    assert.match(e.releaseOn, /^\d{4}-\d{2}-\d{2}$/, e.id);
    assert.ok(e.verification.startsWith('Bài do Claude (AI) soạn'), e.id);
    assert.equal(e.proof.method, 'author-tree', e.id);
    if (e.objective === 'mate') assert.deepEqual([e.proof.rulesProof, e.proof.proofPositions > 0], ['exhaustive-checking-mate', true], e.id);
  }
  const days = claude.reduce((acc, e) => (acc[e.releaseOn] = (acc[e.releaseOn] || 0) + 1, acc), {});
  assert.ok(Object.values(days).every(n => n <= 5), 'at most 5 exercises open on one day: ' + JSON.stringify(days));
  assert.ok(owner.every(e => !e.releaseOn), "the owner's exercises have no opening day");
});

test('Claude-written exercises open on their day in Vietnam time and stay findable before it', () => {
  const vm = require('node:vm'), fs = require('node:fs');
  const source = fs.readFileSync(require.resolve('../web/curriculum.js'), 'utf8');
  const exercises = PACK.exercises.map(clone), [today, tomorrow] = exercises;
  today.releaseOn = '2026-12-07';
  tomorrow.releaseOn = '2026-12-08';
  const load = clock => {
    const now = Date.parse(clock);
    const FixedDate = class extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } };
    const sandbox = { XQ, CCCurriculumPack: { exercises }, Date: FixedDate };
    vm.createContext(sandbox);
    vm.runInContext(source, sandbox);
    return sandbox.CCCurriculum;
  };
  const morning = load('2026-12-06T23:30:00Z');   // 06:30 on 7/12 in Vietnam
  const ids = morning.findChapter(today.chapterId).exerciseIds;
  assert.ok(ids.includes(today.id), 'opens on its day');
  assert.ok(!morning.findChapter(tomorrow.chapterId).exerciseIds.includes(tomorrow.id), 'not before');
  assert.ok(morning.findExercise(tomorrow.id), 'still findable, so a synced draft is kept');
  assert.equal(morning.isReleased(tomorrow), false);
  assert.equal(morning.isReleased(tomorrow, '2026-12-08'), true);
  assert.equal(morning.chapterProgress(tomorrow.chapterId, []).total, ids.length, 'progress counts open exercises only');
  const evening = load('2026-12-06T16:59:00Z');   // 23:59 on 6/12 in Vietnam
  assert.ok(!evening.findChapter(today.chapterId).exerciseIds.includes(today.id));
  assert.equal(C.isReleased(PACK.exercises[0]), true, "the owner's exercises have no opening day");
});

test('a page that stays open past midnight opens the exercises of the new day', () => {
  const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path'); let now = Date.parse('2026-12-07T16:59:00Z');   // 23:59 on 7/12 in Vietnam
  const MovingDate = class extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } };
  const [today, tomorrow] = structuredClone(PACK.exercises.slice(0, 2)); today.releaseOn = '2026-12-07'; tomorrow.releaseOn = '2026-12-08'; tomorrow.chapterId = today.chapterId;
  const sandbox = { XQ, CCCurriculumPack: { exercises: [today, tomorrow] }, Date: MovingDate }; vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'curriculum.js'), 'utf8'), sandbox);
  const { CCCurriculum: page } = sandbox, open = () => page.findChapter(today.chapterId).exerciseIds, before = [...open()];
  assert.ok(before.includes(today.id) && !before.includes(tomorrow.id)); assert.equal(page.isReleased(tomorrow), false); assert.equal(open(), open(), 'counted once a day');
  now += 2 * 60000; assert.deepEqual([...open()], [...before, tomorrow.id]); assert.equal(page.isReleased(tomorrow), true); assert.equal(page.chapterProgress(today.chapterId, []).total, before.length + 1);
  assert.throws(() => { 'use strict'; open().push('x'); }, 'the list cannot be changed from outside');
});

test('on the last move of a checkmate exercise, a move that does not mate fails by the rules alone', () => {
  let checked = 0;
  for (const e of pack.filter(x => x.objective === 'mate')) {
    let session = L.create(e, { now: T }), now = T;
    while (e.nodes[session.nodeId].remaining > 1) session = L.submit(e, session, { move: e.nodes[session.nodeId].choices[0].move, answers, now: now += 1000 }).session;
    const node = e.nodes[session.nodeId], other = XQ.Position.fromFen(node.fen).legalMoves().find(m => !node.choices.some(c => c.move === m));
    if (!other) continue;
    const out = L.submit(e, session, { move: other, now: now += 1000 });
    assert.equal(out.outcome, 'retry', e.id);
    assert.equal(out.reason, 'not_mate', e.id);
    assert.equal(out.session.failureCount, 1, e.id);
    assert.deepEqual(out.session.attempts.at(-1), { nodeId: node.id, move: other, at: new Date(now).toISOString(), accepted: false }, e.id);
    checked++;
  }
  assert.ok(checked >= 30, 'only ' + checked + ' checkmate exercises checked');
});

test('Pikafish evidence turns a waiting move into good, bad or still waiting, without the best move', () => {
  function waiting(e) {
    const node = e.nodes[e.root], pos = XQ.Position.fromFen(node.fen), move = pos.legalMoves().find(m => !node.choices.some(c => c.move === m));
    const out = L.submit(e, L.create(e, { now: T }), { move, answers, now: T + 1000 });
    assert.equal(out.outcome, 'pending_verification', e.id);
    return { session: out.session, node, move, reply: pos.play(move).legalMoves()[0], author: node.choices[0].move };
  }
  const line = (move, score, extra = {}) => ({ move, score, score_type: 'cp', pv: [move], depth: 20, bound: 'exact', ...extra });
  const check = (e, w, best, selected, extra = {}) => L.judge(e, w.session, { fallback: false, status: 'ready', candidates: [best], selected, ...extra });
  const mateEx = pack.find(e => e.objective === 'mate' && e.nodes[e.root].remaining >= 3), m = waiting(mateEx), R = m.node.remaining;
  const bestMate = line(m.author, R, { score_type: 'mate' });
  const mine = (score, extra = {}) => line(m.move, score, { pv: [m.move, m.reply], ...extra });
  assert.deepEqual(check(mateEx, m, bestMate, mine(R, { score_type: 'mate' })), { verdict: 'good', reason: 'mate', move: m.move, reply: null });
  assert.deepEqual(check(mateEx, m, bestMate, mine(R + 1, { score_type: 'mate' })), { verdict: 'unsure', reason: 'slower_mate', move: m.move, reply: null });
  assert.deepEqual(check(mateEx, m, bestMate, mine(-2, { score_type: 'mate' })), { verdict: 'bad', reason: 'mated', move: m.move, reply: m.reply });
  assert.deepEqual(check(mateEx, m, bestMate, mine(150, { depth: 2 * R + 2 })), { verdict: 'bad', reason: 'escaped', move: m.move, reply: m.reply });
  assert.equal(check(mateEx, m, bestMate, mine(150, { depth: 2 * R + 1 })).verdict, 'unsure', 'too shallow to rule out a mate');
  assert.equal(check(mateEx, m, line(m.author, 900), mine(150)).verdict, 'unsure', 'the engine did not find the exercise mate itself');
  assert.equal(check(mateEx, m, bestMate, mine(150), { fallback: true }).verdict, 'unsure', 'never judged by the basic engine');
  assert.equal(check(mateEx, m, bestMate, mine(150, { bound: 'upperbound' })).verdict, 'bad', 'at most 150: still no mate');
  assert.equal(check(mateEx, m, bestMate, mine(150, { bound: 'lowerbound' })).verdict, 'unsure', 'at least 150 could still be a mate');
  assert.equal(check(mateEx, m, bestMate, mine(-2, { score_type: 'mate', bound: 'lowerbound' })).verdict, 'unsure');
  assert.equal(check(mateEx, m, line(m.author, R, { score_type: 'mate', bound: 'upperbound' }), mine(150)).verdict, 'unsure', 'a mate bound from above is no mate');
  assert.equal(check(mateEx, m, bestMate, line(m.author, 150)).verdict, 'unsure', 'evidence about another move');

  const matEx = pack.find(e => e.objective === 'material'), w = waiting(matEx);
  const best = line(w.author, 400), ours = (score, extra = {}) => line(w.move, score, { pv: [w.move, w.reply], ...extra });
  assert.deepEqual(check(matEx, w, best, ours(350)), { verdict: 'good', reason: 'close', move: w.move, reply: null });
  assert.deepEqual(check(matEx, w, best, ours(150)), { verdict: 'bad', reason: 'worse', move: w.move, reply: w.reply });
  assert.equal(check(matEx, w, best, ours(250)).verdict, 'unsure', 'between 80 and 200 points stays waiting');
  assert.equal(check(matEx, w, best, ours(150, { depth: 5 })).verdict, 'unsure', 'too shallow');
  assert.deepEqual(check(matEx, w, line(w.author, 3, { score_type: 'mate' }), ours(200)), { verdict: 'bad', reason: 'worse', move: w.move, reply: w.reply });
  assert.equal(check(matEx, w, line(w.author, 3, { score_type: 'mate' }), ours(500)).verdict, 'unsure');
  assert.deepEqual(check(matEx, w, best, ours(2, { score_type: 'mate' })), { verdict: 'good', reason: 'mate', move: w.move, reply: null });
  assert.equal(check(matEx, w, line(w.author, 400, { bound: 'lowerbound' }), ours(350)).verdict, 'unsure', 'the best move may be even better');
  assert.equal(check(matEx, w, line(w.author, 400, { bound: 'lowerbound' }), ours(150, { bound: 'upperbound' })).verdict, 'bad');
  assert.equal(check(matEx, w, best, ours(150, { bound: 'lowerbound' })).verdict, 'unsure', 'this move may be better than 150');
  assert.deepEqual(check(matEx, w, line(w.move, 400, { bound: 'lowerbound' }), ours(380, { bound: 'upperbound' })), { verdict: 'good', reason: 'close', move: w.move, reply: null }, "the engine's own first choice");

  // settle: good costs nothing, bad costs one attempt, unsure keeps waiting; the third miss parks.
  const good = L.settle(matEx, w.session, check(matEx, w, best, ours(350)), { now: T + 2000 });
  assert.equal(good.outcome, 'engine_good');
  assert.deepEqual([good.session.stage, good.session.candidate, good.session.pendingVerification, good.session.failureCount, good.session.attempts.length], ['reflect', null, null, 0, 0]);
  const unsure = L.settle(matEx, w.session, check(matEx, w, best, ours(250)), { now: T + 2000 });
  assert.deepEqual([unsure.outcome, unsure.session.stage], ['pending_verification', 'awaiting_verification']);
  assert.throws(() => L.settle(matEx, w.session, { verdict: 'bad', move: w.author }, { now: T + 2000 }), /chờ kiểm chứng/);
  let session = w.session, now = T + 2000, out;
  for (let miss = 1; miss <= 3; miss++) {
    out = L.settle(matEx, session, L.judge(matEx, session, { fallback: false, candidates: [best], selected: ours(150) }), { now: now += 1000 });
    assert.equal(out.session.failureCount, miss);
    assert.ok(L.restore(matEx, clone(out.session), { now }), 'a judged draft still syncs');
    if (miss < 3) {
      assert.deepEqual([out.outcome, out.session.stage, out.session.attempts.at(-1).accepted], ['engine_bad', 'reflect', false]);
      session = L.submit(matEx, out.session, { move: w.move, now: now += 1000 }).session;
      assert.equal(session.stage, 'awaiting_verification');
    }
  }
  assert.deepEqual([out.outcome, out.session.stage, out.session.nodeId], ['parked', 'parked', matEx.root]);
});

test('the material objective is checked by the rules, not assumed', () => {
  const e = clone(byId('mid-opening-01'));
  e.nodes.n0.choices[0] = { ...e.nodes.n0.choices[0], reply: null, next: null };
  delete e.nodes.n1; delete e.nodes.n2;
  assert.throws(() => L.validate(e), /chưa hơn quân/);
  const mate = clone(byId('mid-pawn-01'));
  mate.objective = 'material';
  assert.equal(L.validate(mate), true, 'a checkmate also satisfies the material objective');
  const unknown = clone(byId('mid-pawn-01'));
  unknown.objective = 'advantage';
  assert.throws(() => L.validate(unknown), /Mục tiêu/);
  const pilot = clone(C.exercises[0]);
  delete pilot.objective;
  assert.equal(L.validate(pilot), true, 'exercises without an objective stay checkmate exercises');
  const notes = clone(byId('mid-opening-01'));
  notes.nodes.n0.watchOut = 'x'.repeat(2001);
  assert.throws(() => L.validate(notes), /Ghi chú/);
});

test('Black-to-move exercises start with Black and use Black\'s file numbers', () => {
  const black = owner.filter(e => e.learner === 'b');
  assert.deepEqual(black.map(e => e.id), ['mid-opening-03', 'mid-opening-06', 'mid-opening-07', 'mid-rook-05', 'mid-cannon-04', 'mid-horse-05', 'mid-coordination-04', 'mid-endgame-07']);
  // Notation is counted from the side that moves, as the workbook writes it (Cay_nuoc_di).
  const expected = { 'mid-opening-03': ['X8.9', 'M3/2', 'P5.4'], 'mid-opening-06': ['M7.5', 'X2.9', 'M5/7'], 'mid-rook-05': ['X7.3', 'S6.5', 'X7/5'], 'mid-endgame-07': ['X2.4', 'V5/7', 'X2-3'] };
  for (const [id, notes] of Object.entries(expected)) {
    const e = byId(id);
    let p = XQ.Position.fromFen(e.fen);
    const written = e.exampleLine.slice(0, 3).map(m => { const n = GT.notateMove(p, m); p = p.play(m); return n; });
    assert.deepEqual(written, notes, id);
  }
  for (const e of black) {
    const { session } = solve(e);
    assert.equal(session.solved, true, e.id);
    assert.equal(L.currentPosition(e, session).turn, 'w', e.id + ': after Black\'s last move Red is to move');
  }
});

test('every Vietnamese text of the pack has an English entry, and English mode has no Vietnamese left', () => {
  const VI = /[ăâđêôơưàáạảãằắặẳẵầấậẩẫèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i;
  for (const e of pack) {
    const t = C.exerciseTexts(e);
    for (const field of ['title', 'goal', 'difficultyLabel', 'verification', 'assessment', 'idea', 'urgency', 'source']) {
      const entry = EN[`exercises#${e.id}.${field}`];
      assert.ok(entry, e.id + '.' + field);
      assert.equal(entry.vi, ['assessment', 'idea', 'urgency'].includes(field) ? t[field] : e[field]);
      assert.equal(VI.test(entry.en), false, e.id + '.' + field);
    }
    let reasons = 0;
    for (const [id, node] of Object.entries(t.nodes || {})) {
      (node.choices || []).forEach((c, i) => { if (c.reason) { reasons++; assert.equal(EN[`exercises#${e.id}.nodes.${id}.choices[${i}].reason`]?.vi, c.reason); } });
      if (node.watchOut) assert.equal(EN[`exercises#${e.id}.nodes.${id}.watchOut`]?.vi, node.watchOut);
    }
    assert.equal(reasons, e.decisions, e.id + ': every decision has its reason in English');
  }
  assert.equal(EN['exercises#hard-pawn-03.title'].en, 'Soldier · Checkmate 5');
  assert.equal(EN['chapters#pawn.title'].en, 'Soldier');
});

test('the core keeps every tree, and each chapter file holds the explanation texts at the same paths', () => {
  for (const e of pack) {
    for (const field of ['assessment', 'idea', 'urgency']) assert.equal(field in e, false, e.id + ' core has no ' + field);
    const t = C.exerciseTexts(e);
    assert.ok(t && ['assessment', 'idea', 'urgency'].every(k => typeof t[k] === 'string' && t[k].trim()), e.id);
    for (const node of Object.values(e.nodes)) {
      assert.equal('watchOut' in node, false, e.id);
      for (const c of node.choices) assert.equal('reason' in c || 'note' in c, false, e.id);
    }
    for (const [id, node] of Object.entries(t.nodes || {})) {
      assert.ok(e.nodes[id], e.id + ': texts for an unknown node ' + id);
      if (node.choices) assert.equal(node.choices.length, e.nodes[id].choices.length, e.id + ': choices line up by index');
    }
  }
});

test('the pack names every chapter text file with its content version', () => {
  const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
  // Same rule as app/static_version.py: sha256 of the bytes with CRLF read as LF, first 8 hex digits.
  const version = raw => crypto.createHash('sha256').update(Buffer.from(raw.toString('binary').replace(/\r\n/g, '\n'), 'binary')).digest('hex').slice(0, 8);
  assert.deepEqual(Object.keys(PACK.texts).sort(), [...new Set(PACK.exercises.map(e => e.chapterId))].sort());
  for (const [chapterId, meta] of Object.entries(PACK.texts)) {
    assert.equal(meta.file, `curriculum-text-${chapterId}.js`);
    const raw = fs.readFileSync(path.join(__dirname, '..', 'web', meta.file));
    assert.equal(meta.version, version(raw), meta.file);
    const data = require('../web/' + meta.file);
    assert.deepEqual([data.format, data.chapterId], ['cochill-curriculum-text-v1', chapterId]);
  }
});

test('in the browser a chapter\'s texts load once, when asked, and a failed load can be tried again', async () => {
  const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
  const scripts = [], document = { head: { appendChild: script => scripts.push(script) }, createElement: () => ({}) };
  const sandbox = { XQ, CCCurriculumPack: PACK, document, Date };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(require.resolve('../web/curriculum.js'), 'utf8'), sandbox);
  const B = sandbox.CCCurriculum, e = B.findExercise('mid-pawn-01'), rook = B.findExercise('mid-rook-01');
  assert.deepEqual([B.hasTexts(e), B.textsReady(e), B.exerciseTexts(e), B.textPairs('pawn').length], [true, false, null, 0]);
  assert.equal(B.textsReady(B.exercises[0]), true, 'a pilot exercise carries its own explanation');
  const first = B.loadTexts('pawn');
  assert.equal(B.loadTexts('pawn'), first, 'one request per chapter');
  assert.deepEqual(scripts.map(s => [s.src, s.async]), [[`curriculum-text-pawn.js?v=${PACK.texts.pawn.version}`, true]]);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'curriculum-text-pawn.js'), 'utf8'), sandbox);
  scripts[0].onload();
  assert.equal(await first, true);
  assert.equal(B.textsReady(e), true);
  assert.equal(B.exerciseTexts(e).idea, C.exerciseTexts(C.findExercise(e.id)).idea);
  const idea = EN[`exercises#${e.id}.idea`];
  assert.ok(B.textPairs('pawn').some(([vi, en]) => vi === idea.vi && en === idea.en), 'the English of the loaded chapter');
  await B.loadTexts('pawn');
  assert.equal(scripts.length, 1, 'a loaded chapter is not asked for again');
  const failing = B.loadTexts('rook');
  scripts[1].onerror();
  await assert.rejects(failing);
  assert.equal(B.textsReady(rook), false);
  B.loadTexts('rook');
  assert.equal(scripts.length, 3, 'after a failure the chapter can be asked for again');
});

(async () => {
  for (const { name, fn } of tests) {
    try { await fn(); passed++; console.log('PASS ' + name); } catch (error) { console.error('FAIL ' + name + '\n' + error.stack); process.exitCode = 1; }
  }
  console.log(`${passed}/${tests.length} curriculum pack tests passed`);
})();
