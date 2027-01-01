'use strict';
/* Progress import with preview: formats, validation, merge/replace, isolation. Run: node tools/test_progress_import.cjs */
const assert = require('node:assert/strict');
const XQ = require('../web/xiangqi.js');
const C = require('../web/curriculum.js');
const L = require('../web/line-practice.js');
const CC = require('../web/learning.js');
const E = require('../web/experience.js');
const I = require('../web/progress-import.js');
const T = Date.parse('2026-10-25T08:00:00.000Z'), NOW = T + 10 * L.DAY;
const responses = ['Tôi quan sát đường thoát.', 'Hai Xe và Tướng phối hợp.', 'Chiếu liên tục và kiểm tra phản ứng.'];
const puzzle = { id: 'loose-rook', skill: 'material', title: 'Quan sát', fen: 'demo', solution: 'a2a7' };
const clone = value => JSON.parse(JSON.stringify(value));
const tests = [], test = (name, run) => tests.push({ name, run });

function learner() {
  let state = CC.markSeen(CC.fresh(), puzzle, { now: T });
  const session = CC.createSession(puzzle, { now: T });
  session.answers = responses.slice(); session.candidate = 'a2a7';
  state = CC.finishPuzzle(state, CC.reveal(session), puzzle, { now: T + 10000, success: true });
  const e = C.exercises[0];
  let line = L.create(e, { now: T, firstExposure: true }), now = T + 1000;
  while (!line.solved) { line = L.submit(e, line, { move: e.nodes[line.nodeId].choices[0].move, answers: responses, now }).session; now += 1000; }
  const done = L.finish(e, line, { now: now + 1000 });
  state.lineAttempts = [done.attempt];
  state.lessonViews = [{ id: C.lessons[0].id, at: new Date(T).toISOString(), kind: 'viewed' }];
  state.summaries = [{ id: 'sum1', kind: 'self_report', sessionId: null, at: new Date(T).toISOString(), checks: ['a'], note: 'ghi chú' }];
  let pos = XQ.Position.fromFen(XQ.START_FEN); const moves = [];
  for (const move of ['h2e2', 'h9g7']) { const next = pos.play(move); moves.push({ move, before: pos.fen(), after: next.fen(), side: pos.turn }); pos = next; }
  state.games = [{ id: 'g1', title: 'Ván với máy', createdAt: T, mode: 'bot', player: 'w', initialFen: XQ.START_FEN, fen: pos.fen(), moves,
    status: { over: true, winner: 'b', reason: 'Bạn xin thua' }, notes: [{ ply: 1, text: 'Vào Pháo giữa trước.', at: new Date(T).toISOString() }] }];
  state.starred = [{ id: puzzle.id, at: new Date(T).toISOString() }];
  state.profile = { name: 'Lan' };
  return CC.sanitize(clone(state), { now: NOW });
}
const exported = state => JSON.stringify(E.safeExport(state));
const accountFile = state => JSON.stringify({ format: 'co-chill-account-export-v1', account: { username: 'lan', role: 'admin', id: 'u1' },
  revision: 7, state: clone(state), feedback: [{ id: 'f1', message: 'x' }], onlineGames: [{ id: 'room1' }],
  blockedPlayers: [{ id: 'b1', name: 'Quấy Rối' }], playerReports: [{ reason: 'name', shownName: 'Quấy Rối' }], answerKeysIncluded: false });
const sum = state => Object.values(state.records).reduce((n, r) => n + r.attempts.length, 0);

test('personal export round-trips into an empty learner without answer keys', () => {
  const source = learner(), imported = I.parse(exported(source), { now: NOW });
  assert.equal(imported.kind, 'personal');
  assert.deepEqual(imported.ignored, ['profile']);
  const result = I.apply(CC.fresh(), imported, 'merge', { now: NOW });
  assert.equal(sum(result), 1);
  assert.equal(result.records['loose-rook'].attempts[0].success, true);
  assert.deepEqual(result.records['loose-rook'].attempts[0].answers, responses);
  assert.equal(result.records['loose-rook'].dueAt, source.records['loose-rook'].dueAt);
  assert.equal(result.lineAttempts.length, 1);
  assert.equal(result.lineAttempts[0].finalNodeId, source.lineAttempts[0].finalNodeId);
  assert.equal(result.lessonViews.length, 1);
  assert.equal(result.summaries.length, 1);
  assert.equal(result.games.length, 1);
  assert.equal(result.games[0].moves.length, 2);
  assert.deepEqual([result.starred, result.games[0].notes], [source.starred, source.games[0].notes]);
  assert.equal(result.profile.name, '', 'profile name is not imported');
  const text = JSON.stringify(result);
  for (const field of ['"solution"', '"alternatives"', '"rejectedMoves"', '"choices"', '"role"']) assert.equal(text.includes(field), false, field);
});

test('the number of hints goes out with a file and comes back in', () => {
  const source = learner(), e = C.exercises[0];
  let line = L.hint(e, L.create(e, { now: T + L.DAY }), { now: T + L.DAY + 500 }), now = T + L.DAY + 1000;
  while (!line.solved) { line = L.submit(e, line, { move: e.nodes[line.nodeId].choices[0].move, answers: responses, now }).session; now += 1000; }
  source.lineAttempts.push(L.finish(e, line, { now, previous: source.lineAttempts }).attempt);
  const session = CC.openHint(CC.openHint(CC.createSession(puzzle, { now: T + L.DAY }))); session.answers = responses.slice(); session.candidate = 'a2a7';
  const state = CC.finishPuzzle(source, CC.reveal(session), puzzle, { now: T + L.DAY + 9000, success: true });
  state.session = CC.openHint(CC.createSession({ ...puzzle, id: 'loose-cannon' }, { now: T + 2 * L.DAY })); state.lineSession = L.hint(e, L.create(e, { now: T + 2 * L.DAY }), { now: T + 2 * L.DAY + 1 });
  const file = JSON.parse(exported(state)); assert.deepEqual(file.lineAttempts.map(a => a.hints), [0, 1]); assert.deepEqual(file.records[0].attempts.map(a => a.hints), [0, 2]); assert.equal(file.draft.hints, 1); assert.equal(file.lineDraft.hints, 1);
  for (const text of [exported(state), accountFile(CC.sanitize(clone(state), { now: NOW }))]) {
    const result = I.apply(CC.fresh(), I.parse(text, { now: NOW }), 'merge', { now: NOW });
    assert.deepEqual(result.lineAttempts.map(a => a.hints), [undefined, 1]); assert.deepEqual(result.records['loose-rook'].attempts.map(a => a.hints), [undefined, 2]); assert.equal(result.records['loose-rook'].dueAt, state.records['loose-rook'].dueAt);
  }
});

test('importing the same file twice, or into the source learner, adds nothing', () => {
  const source = learner();
  for (const file of [exported(source), accountFile(source)]) {
    const imported = I.parse(file, { now: NOW });
    const once = I.apply(source, imported, 'merge', { now: NOW });
    assert.equal(sum(once), 1); assert.equal(once.lineAttempts.length, 1); assert.equal(once.games.length, 1);
    const twice = I.apply(once, imported, 'merge', { now: NOW });
    assert.deepEqual(twice, once);
  }
});

test('preview counts before, file and after; nothing is saved by preview', () => {
  const source = learner(), target = CC.fresh(), before = clone(target);
  const preview = I.preview(target, I.parse(exported(source), { now: NOW }), 'merge', { now: NOW });
  assert.deepEqual(preview.before, { games: 0, positions: 0, attempts: 0, lineAttempts: 0, lessonViews: 0, summaries: 0, starred: 0, notes: 0 });
  assert.deepEqual(preview.file, { games: 1, positions: 1, attempts: 1, lineAttempts: 1, lessonViews: 1, summaries: 1, starred: 1, notes: 1 });
  assert.deepEqual(preview.after, preview.file);
  assert.deepEqual(target, before);
});

test('merge keeps current data; replace swaps history but keeps drafts and profile', () => {
  const current = learner(), other = clone(current);
  other.records = {}; other.lineAttempts = []; other.lessonViews = []; other.summaries = [];
  other.games = [{ ...clone(current.games[0]), id: 'g2' }];
  const imported = I.parse(exported(other), { now: NOW });
  const merged = I.apply(current, imported, 'merge', { now: NOW });
  assert.deepEqual(merged.games.map(g => g.id), ['g1', 'g2']);
  assert.equal(sum(merged), 1);
  const draft = CC.createSession(puzzle, { now: NOW - 1000 });
  const replaced = I.apply({ ...current, session: draft }, imported, 'replace', { now: NOW });
  assert.deepEqual(replaced.games.map(g => g.id), ['g2']);
  assert.equal(sum(replaced), 0); assert.equal(replaced.lineAttempts.length, 0);
  assert.equal(replaced.session.id, draft.id);
  assert.equal(replaced.profile.name, 'Lan');
  assert.throws(() => I.apply(current, imported, 'overwrite'), /gộp hoặc thay thế/);
});

test('merging attempts of the same position replays the schedule in time order', () => {
  const current = learner(), later = clone(current);
  const attempt = later.records['loose-rook'].attempts[0];
  later.records['loose-rook'].attempts = [{ ...attempt, id: 'later', startedAt: new Date(T + 3 * L.DAY).toISOString(), completedAt: new Date(T + 3 * L.DAY + 5000).toISOString() }];
  const merged = I.apply(current, I.parse(exported(later), { now: NOW }), 'merge', { now: NOW });
  const attempts = merged.records['loose-rook'].attempts;
  assert.equal(attempts.length, 2);
  assert(Date.parse(attempts[0].completedAt) < Date.parse(attempts[1].completedAt));
  assert(Date.parse(merged.records['loose-rook'].dueAt) > Date.parse(current.records['loose-rook'].dueAt));
});

test('account export: only learning data, account/role/feedback/online games/blocks and reports ignored', () => {
  const source = learner();
  const imported = I.parse(accountFile(source), { now: NOW });
  assert.equal(imported.kind, 'account');
  assert.equal(imported.account, 'lan');
  assert.deepEqual(imported.ignored.sort(), ['feedback', 'onlineGames', 'profile', 'safety']);
  const result = I.apply(CC.fresh(), imported, 'merge', { now: NOW });
  assert.equal(sum(result), 1); assert.equal(result.lineAttempts.length, 1);
  for (const field of ['"role"', '"username"', '"feedback"', '"room1"', '"revision"', 'Quấy Rối']) assert.equal(JSON.stringify(result).includes(field), false, field);
});

test('games are replayed by the rules: illegal, forged, unfinished and server games are refused', () => {
  const source = learner(), data = E.safeExport(source);
  const good = data.games[0];
  data.games = [
    { ...good, id: 'illegal', moves: ['h2e2', 'a0a9'] },
    { ...good, id: 'bad-fen', initialFen: 'not a fen' },
    { ...good, id: 'open', status: { over: false } },
    { ...good, id: 'online-abc' },
    { ...good, id: 'ok', moves: ['h2e2'] }
  ];
  const imported = I.parse(JSON.stringify(data), { now: NOW });
  assert.deepEqual(imported.raw.games.map(g => g.id), ['ok']);
  assert.deepEqual({ games: imported.rejected.games, unfinished: imported.rejected.unfinished }, { games: 3, unfinished: 1 });
  const game = imported.raw.games[0];
  assert.equal(game.fen, XQ.Position.fromFen(XQ.START_FEN).play('h2e2').fen());
  assert.equal(game.moves[0].before, XQ.Position.fromFen(XQ.START_FEN).fen());
  assert.equal(game.status.over, true);
});

test('a checkmate in the file is taken from the rules, not the stated result', () => {
  const data = E.safeExport(learner()), e = C.exercises[0];
  data.games = [{ id: 'mate', title: 'x', createdAt: T, initialFen: e.fen, player: 'w', mode: 'local', moves: e.exampleLine,
    status: { over: true, winner: 'b', reason: 'Bên Đỏ thua' } }];
  const game = I.parse(JSON.stringify(data), { now: NOW }).raw.games[0];
  assert.equal(game.status.winner, 'w');
  assert.equal(game.status.reason, 'Chiếu hết');
});

test('forged learning entries are dropped and counted, never trusted', () => {
  const source = learner(), data = E.safeExport(source);
  data.lineAttempts.push({ ...data.lineAttempts[0], startedAt: new Date(T + 2 * L.DAY).toISOString(), history: [{ move: 'a0a9', reply: '', at: data.lineAttempts[0].startedAt }] });
  data.lineAttempts.push({ ...data.lineAttempts[0], puzzleId: 'missing-exercise' });
  data.records[0].attempts.push({ ...data.records[0].attempts[0], startedAt: new Date(NOW + 30 * L.DAY).toISOString(), completedAt: new Date(NOW + 31 * L.DAY).toISOString() });
  data.lessonViews.push({ id: 'no-such-lesson', at: new Date(T).toISOString() });
  const imported = I.parse(JSON.stringify(data), { now: NOW });
  const preview = I.preview(CC.fresh(), imported, 'merge', { now: NOW });
  assert.equal(preview.file.lineAttempts, 1);
  assert.equal(preview.rejected.lineAttempts, 2);
  assert.equal(preview.file.attempts, 1);
  assert.equal(preview.rejected.attempts, 1);
  assert.equal(preview.file.lessonViews, 1);
});

test('the source state passed to apply is never mutated (account isolation)', () => {
  const target = learner(), snapshot = clone(target), file = I.parse(accountFile(learner()), { now: NOW });
  I.apply(target, file, 'merge', { now: NOW });
  I.apply(target, file, 'replace', { now: NOW });
  assert.deepEqual(target, snapshot);
});

// Two copies of one account, as two machines can hold them after working apart.
const other = { id: 'other-puzzle', skill: 'cannon', title: 'Khác', fen: 'demo', solution: 'b0c2' };
function solved(state, p, start) {
  const session = CC.createSession(p, { now: start });
  session.answers = responses.slice(); session.candidate = p.solution;
  return CC.finishPuzzle(CC.markSeen(state, p, { now: start }), CC.reveal(session), p, { now: start + 10000, success: true });
}
const game = (id, createdAt, moves, over = true) => {
  let pos = XQ.Position.fromFen(XQ.START_FEN); const played = [];
  for (const move of moves) { const next = pos.play(move); played.push({ move, before: pos.fen(), after: next.fen(), side: pos.turn }); pos = next; }
  return { id, title: id, createdAt, mode: 'bot', player: 'w', initialFen: XQ.START_FEN, fen: pos.fen(), moves: played, status: { over, winner: null, reason: over ? 'x' : '' } };
};

test('two copies of an account merge into everything either one holds, once', () => {
  const start = learner();
  const server = CC.sanitize({ ...solved(clone(start), puzzle, T + 2 * L.DAY), games: [...start.games, game('phone', T + 3 * L.DAY, ['h2e2'])],
    summaries: [...start.summaries, { id: 'sum-phone', kind: 'self_report', at: new Date(T + 3 * L.DAY).toISOString(), checks: [], note: 'phone' }] }, { now: NOW });
  const draft = CC.sanitize({ ...solved(solved(clone(start), puzzle, T + 4 * L.DAY), other, T + L.DAY), games: [...start.games, game('pc', T + L.DAY, ['b2e2'])] }, { now: NOW });
  const before = JSON.stringify([server, draft]), merged = I.mergeCopies(server, draft, { now: NOW });
  assert.deepEqual(merged.games.map(g => g.id), ['g1', 'pc', 'phone'], 'in the order they were started');
  assert.equal(merged.records['loose-rook'].attempts.length, 3);
  assert.equal(merged.records['other-puzzle'].attempts.length, 1);
  const inOrder = solved(solved(solved(CC.fresh(), puzzle, T), puzzle, T + 2 * L.DAY), puzzle, T + 4 * L.DAY).records['loose-rook'];
  assert.equal(merged.records['loose-rook'].dueAt, inOrder.dueAt, 'the review date comes from the attempts of both, in time order');
  assert.equal(merged.lineAttempts.length, 1);
  assert.deepEqual(merged.summaries.map(s => s.id), ['sum1', 'sum-phone']);
  assert.equal(JSON.stringify([server, draft]), before, 'the copies themselves are not changed');
  const same = value => JSON.stringify(CC.sanitize(value, { now: NOW }));
  assert.equal(same(I.mergeCopies(merged, draft, { now: NOW })), same(merged), 'merging again adds nothing');
  assert.equal(same(I.mergeCopies(server, server, { now: NOW })), same(server));
});

test('the same game in two copies: the finished one stays, otherwise the longer one', () => {
  const copy = (...games) => ({ ...CC.fresh(), games });
  const merge = (a, b) => I.mergeCopies(copy(a), copy(b), { now: NOW }).games.map(g => [g.moves.length, g.status.over]);
  const short = game('same', T, ['h2e2'], false), long = game('same', T, ['h2e2', 'h9g7'], false), resigned = game('same', T, ['h2e2'], true);
  for (const [a, b, kept] of [[short, long, [2, false]], [long, resigned, [1, true]]]) { assert.deepEqual(merge(a, b), [kept]); assert.deepEqual(merge(b, a), [kept]); }
  const merged = I.mergeCopies(copy({ ...resigned, favorite: true }), copy({ ...resigned, analysis: { mode: 'quick' } }), { now: NOW }).games[0];
  assert.deepEqual([merged.favorite, merged.analysis.mode], [true, 'quick'], 'a mark or an analysis made on one machine stays');
});

test('stars and notes of both sides stay, once each: from a file and from two copies of an account', () => {
  const when = now => new Date(now).toISOString(), mine = learner(), theirs = clone(mine), written = g => g.notes.map(n => [n.ply, n.text]);
  theirs.starred = [{ id: 'other-puzzle', at: when(T + 1) }];
  theirs.games[0].notes = [{ ply: 1, text: 'Viết trên máy khác.', at: when(T + 5) }, { ply: 2, text: 'Mã lên chậm.', at: when(T) }];
  const file = I.parse(exported(theirs), { now: NOW }), before = JSON.stringify([mine, theirs]);
  for (const result of [I.apply(mine, file, 'merge', { now: NOW }), I.mergeCopies(mine, theirs, { now: NOW }), I.mergeCopies(theirs, mine, { now: NOW })]) {
    assert.deepEqual(result.starred.map(s => s.id), ['loose-rook', 'other-puzzle']);
    assert.deepEqual(written(result.games[0]), [[1, 'Vào Pháo giữa trước.\nViết trên máy khác.'], [2, 'Mã lên chậm.']]);
    assert.equal(result.records['loose-rook'].dueAt, mine.records['loose-rook'].dueAt);
  }
  assert.equal(JSON.stringify([mine, theirs]), before);
  const replaced = I.apply(mine, file, 'replace', { now: NOW });
  assert.deepEqual([replaced.starred.map(s => s.id), written(replaced.games[0])], [['other-puzzle'], written(theirs.games[0])]);
});

test('a note on an online game in a file goes to that game if it is here, and is counted if it is not', () => {
  const online = { ...clone(learner().games[0]), id: 'online-abc', mode: 'online' }, { notes, ...here } = online;
  const file = I.parse(exported({ ...CC.fresh(), games: [{ ...online, title: 'Tên khác' }] }), { now: NOW }), target = CC.sanitize({ ...CC.fresh(), games: [here] }, { now: NOW });
  assert.deepEqual(I.apply(target, file, 'merge', { now: NOW }).games, [{ ...target.games[0], notes }], 'nothing else of the game comes from the file');
  const count = state => { const p = I.preview(state, file, 'merge', { now: NOW }); return [p.file.notes, p.after.notes, p.after.games, p.rejected.notes]; };
  assert.deepEqual([count(target), count(CC.fresh())], [[1, 1, 1, 0], [1, 0, 0, 1]]);
});

test('merging keeps unfinished work and never reopens what the other machine finished', () => {
  const e = C.exercises[0], f = C.exercises[1];
  const begin = (exercise, now) => L.create(exercise, { now, firstExposure: true });
  const unfinished = { ...CC.fresh(), lineSession: begin(e, T) }, later = { ...CC.fresh(), lineSession: begin(f, T + L.DAY) };
  assert.equal(I.mergeCopies(unfinished, later, { now: NOW }).lineSession.exerciseId, f.id, 'the one worked on last');
  assert.equal(I.mergeCopies(later, unfinished, { now: NOW }).lineSession.exerciseId, f.id);
  let line = begin(e, T), now = T + 1000;
  while (!line.solved) { line = L.submit(e, line, { move: e.nodes[line.nodeId].choices[0].move, answers: responses, now }).session; now += 1000; }
  const done = L.finish(e, line, { now: now + 1000 }), finished = { ...CC.fresh(), lineSession: done.session, lineAttempts: [done.attempt] };
  const stale = { ...CC.fresh(), lineSession: { ...begin(e, T), id: done.session.id } };
  for (const merged of [I.mergeCopies(finished, stale, { now: NOW }), I.mergeCopies(stale, finished, { now: NOW })]) {
    assert.equal(merged.lineSession.stage, 'finished');
    assert.equal(merged.lineAttempts.length, 1);
  }
  const older = { ...CC.fresh(), lineSession: begin(f, T - L.DAY) };
  assert.equal(I.mergeCopies(finished, older, { now: NOW }).lineSession.exerciseId, f.id, 'unfinished work comes before a finished exercise, which is in the history anyway');
  const basic = p => ({ ...CC.fresh(), session: { ...CC.createSession(p, { now: T }), answers: responses.slice() } });
  assert.deepEqual(I.mergeCopies(CC.fresh(), basic(puzzle), { now: NOW }).session.answers, responses);
});

test('merging and exporting include work that only a newer page can check', () => {
  const source = learner(), unknown = (id, at) => ({ ...clone(source.lineAttempts[0]), id, puzzleId: 'not-here-yet', completedAt: new Date(at).toISOString() });
  const copy = (...attempts) => CC.sanitize({ ...clone(source), lineAttempts: [...clone(source.lineAttempts), ...attempts] }, { now: NOW });
  const both = unknown('line:new:1', T + 60000), server = copy(both, unknown('line:new:2', T + 120000)), draft = copy(both, unknown('line:new:3', T + 90000));
  draft.carried.lineSession = { ...L.create(C.exercises[0], { now: T }), id: 'line:new:4', exerciseId: 'not-here-yet' };
  draft.carried.lessonViews = [{ id: 'lesson-not-here-yet', at: new Date(T).toISOString(), kind: 'viewed' }];
  const merged = I.mergeCopies(server, draft, { now: NOW });
  assert.deepEqual(merged.carried.lineAttempts.map(a => a.id), ['line:new:1', 'line:new:3', 'line:new:2']);
  assert.equal(merged.carried.lineSession.id, 'line:new:4');
  assert.equal(merged.lineAttempts.length, 1);
  const file = E.safeExport(merged);
  assert.deepEqual(file.lineAttempts.map(a => a.puzzleId), [C.exercises[0].id, 'not-here-yet', 'not-here-yet', 'not-here-yet']);
  assert.equal(file.lineDraft.exerciseId, 'not-here-yet');
  assert.deepEqual(file.lessonViews.map(v => v.id), [C.lessons[0].id, 'lesson-not-here-yet']);
  assert.equal(I.apply(merged, I.parse(exported(source), { now: NOW }), 'merge', { now: NOW }).carried.lineAttempts.length, 3, 'an import keeps it');
});

test('an exercise kept for tomorrow on one machine stays kept after merging', () => {
  const session = { ...CC.createSession(puzzle, { now: T }), answers: responses.slice(), candidate: 'a2a3', submissionCount: 3 };
  session.puzzle = { ...session.puzzle, alternatives: [] };
  const parked = CC.parkPuzzle(CC.markSeen(CC.fresh(), puzzle, { now: T }), session, puzzle, { now: T + 5000 });
  assert.ok(parked.records['loose-rook'].pendingReview, 'the test parks an exercise');
  // The other machine knows the exercise too, from an attempt before it was kept for later.
  const server = solved(solved(CC.fresh(), other, T), puzzle, T - L.DAY);
  for (const merged of [I.mergeCopies(server, parked, { now: NOW }), I.mergeCopies(parked, server, { now: NOW })]) {
    assert.ok(merged.records['loose-rook'].pendingReview);
    assert.equal(merged.records['loose-rook'].attempts.length, 1);
    assert.equal(merged.records['other-puzzle'].attempts.length, 1);
  }
});

test('unreadable, foreign or unsupported files are refused with a clear message', () => {
  const cases = [['', /trống/], ['{oops', /JSON/], ['[]', /Không nhận ra/], ['{"format":"other"}', /Không nhận ra/],
    ['{"format":"co-chill-personal-export","version":2}', /Phiên bản/], ['{"format":"co-chill-account-export-v1"}', /thiếu phần tiến độ/],
    ['x'.repeat(5 * 1024 * 1024 + 1), /5 MB/]];
  for (const [text, message] of cases) assert.throws(() => I.parse(text), message);
  const withBom = '﻿' + exported(learner());
  assert.equal(I.parse(withBom, { now: NOW }).kind, 'personal');
});

test('drafts in the file are reported as not imported', () => {
  const source = learner();
  source.session = CC.createSession(puzzle, { now: NOW - 1000 });
  assert(I.parse(exported(source), { now: NOW }).ignored.includes('drafts'));
  assert.equal(I.apply(CC.fresh(), I.parse(exported(source), { now: NOW }), 'merge', { now: NOW }).session, null);
});

let failed = 0;
for (const item of tests) {
  try { item.run(); console.log('PASS ' + item.name); } catch (error) { failed++; console.error('FAIL ' + item.name + '\n' + error.stack); }
}
console.log(`${tests.length - failed}/${tests.length} progress import tests passed`);
if (failed) process.exitCode = 1;
