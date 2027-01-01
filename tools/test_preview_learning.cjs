'use strict';

const assert = require('node:assert/strict');
const CC = require('../web/learning.js');
const T0 = Date.parse('2026-10-15T10:00:00.000Z');
const puzzle = { id: 'rook-a', skill: 'material', title: 'Observe', fen: 'demo', solution: 'a2a7' };
const tests = [];
function test(name, action) { tests.push({ name, action }); }
function ready(now = T0, options = {}) {
  const session = CC.createSession(puzzle, { now, ...options });
  session.answers = ['I see a target.', 'Opponent can respond.', 'Check a capture.'];
  session.candidate = 'a2a7';
  return CC.reveal(session);
}
function completed(now = T0) {
  const session = ready(now);
  return CC.finishPuzzle(CC.markSeen(CC.fresh(), puzzle, { now }), session, puzzle, { now: now + 10000, success: true });
}

test('fresh creates independent state objects', () => {
  const first = CC.fresh(); first.profile.name = 'Changed';
  assert.equal(CC.fresh().profile.name, '');
  assert.deepEqual(CC.fresh().records, {});
});

test('all reflection answers and a candidate gate explanation', () => {
  const session = CC.createSession(puzzle, { now: T0 });
  assert.equal(CC.canReveal(session), false);
  assert.throws(() => CC.reveal(session), /Reflect/);
  session.answers = ['one', 'two', '   ']; session.candidate = 'a2a7';
  assert.equal(CC.canReveal(session), false);
  session.answers[2] = 'three'; session.candidate = null;
  assert.equal(CC.canReveal(session), false);
  session.candidate = 'a2a7';
  const revealed = CC.reveal(session);
  assert.equal(revealed.stage, 'explain');
  assert.equal(session.stage, 'reflect');
});

test('explicit unknown permits learning and marks assistance', () => {
  const session = CC.createSession(puzzle, { now: T0 });
  session.unknown = 'true'; assert.equal(CC.canReveal(session), false);
  session.unknown = true;
  assert.equal(CC.canReveal(session), true);
  const revealed = CC.reveal(session);
  assert.equal(revealed.assisted, true);
  const state = CC.finishPuzzle(CC.fresh(), revealed, puzzle, { now: T0 + 5000, success: false, assisted: false });
  assert.equal(state.records[puzzle.id].attempts[0].assisted, true);
});

test('session identity is stable for a specific start and distinct at another start', () => {
  assert.equal(CC.createSession(puzzle, { now: T0 }).id, CC.createSession(puzzle, { now: T0 }).id);
  assert.notEqual(CC.createSession(puzzle, { now: T0 }).id, CC.createSession(puzzle, { now: T0 + 1 }).id);
});

test('exposure and unfinished related exercises have no completion or due date', () => {
  let state = CC.markSeen(CC.fresh(), puzzle, { now: T0 });
  state.session = CC.createSession(puzzle, { now: T0, related: true });
  state.session.answers[0] = 'Saved draft';
  const restored = CC.sanitize(JSON.parse(JSON.stringify(state)), { now: T0 + CC.DAY });
  assert.equal(restored.session.related, true);
  assert.equal(restored.session.answers[0], 'Saved draft');
  assert.equal(restored.records[puzzle.id].completionCount, 0);
  assert.equal(restored.records[puzzle.id].dueAt, null);
});

test('completion anchors the due date at finish, even after an overnight pause', () => {
  const session = ready(T0);
  const finish = T0 + 2 * CC.DAY + 5000;
  const state = CC.finishPuzzle(CC.fresh(), session, puzzle, { now: finish, success: true });
  assert.equal(state.records[puzzle.id].completedAt, new Date(finish).toISOString());
  assert.equal(state.records[puzzle.id].dueAt, new Date(finish + CC.DAY).toISOString());
  assert.equal(state.records[puzzle.id].attempts[0].startedAt, new Date(T0).toISOString());
});

test('pending related stage resumes exactly without opening an answer or scheduling review', () => {
  const state = CC.fresh();
  state.session = CC.createSession(puzzle, { now: T0, related: true });
  state.session.stage = 'related_pending';
  const restored = CC.sanitize(state, { now: T0 + CC.DAY });
  assert.equal(restored.session.stage, 'related_pending');
  assert.equal(CC.canReveal(restored.session), false);
  assert.equal(restored.session.completedAt, null);
  assert.deepEqual(restored.records, {});
});

test('completion is immutable and repeated submission cannot shift the schedule', () => {
  const state = completed();
  const previous = JSON.stringify(state);
  const repeated = CC.finishPuzzle(state, state.session, puzzle, { now: T0 + 10 * CC.DAY, success: false });
  assert.equal(JSON.stringify(repeated), previous);
  const initial = CC.fresh();
  CC.finishPuzzle(initial, ready(), puzzle, { now: T0 + 5000, success: true });
  assert.deepEqual(initial.records, {});
});

test('correct independent reviews follow explicit 1/2/7/14/30 day intervals', () => {
  let state = CC.fresh();
  [1, 2, 7, 14, 30, 30].forEach((interval, index) => {
    const now = T0 + index * 40 * CC.DAY;
    state = CC.finishPuzzle(state, ready(now), puzzle, { now: now + 10000, success: true });
    assert.equal(state.records[puzzle.id].intervalDays, interval);
  });
  assert.equal(state.records[puzzle.id].completionCount, 6);
});

test('incorrect and assisted attempts have honest independent schedules', () => {
  let state = completed();
  state = CC.finishPuzzle(state, ready(T0 + CC.DAY), puzzle, { now: T0 + CC.DAY + 10000, success: false });
  assert.equal(state.records[puzzle.id].intervalDays, 1);
  assert.equal(state.records[puzzle.id].successStreak, 0);
  state = CC.finishPuzzle(state, ready(T0 + 2 * CC.DAY), puzzle, { now: T0 + 2 * CC.DAY + 10000, success: true, assisted: true });
  assert.equal(state.records[puzzle.id].intervalDays, 2);
  assert.equal(state.records[puzzle.id].successStreak, 0);
});

test('cannot complete before reflection, with a mismatched puzzle, or with invalid times', () => {
  const blank = CC.createSession(puzzle, { now: T0 });
  assert.throws(() => CC.finishPuzzle(CC.fresh(), blank, puzzle, { now: T0, success: true }), /reflection/);
  assert.throws(() => CC.finishPuzzle(CC.fresh(), ready(), { ...puzzle, id: 'different' }, { now: T0, success: true }), /match/);
  assert.throws(() => CC.finishPuzzle(CC.fresh(), ready(), puzzle, { now: T0 - 1, success: true }), /precede/);
  assert.throws(() => CC.finishPuzzle(CC.fresh(), ready(), puzzle, { now: Infinity, success: true }), /valid/);
  assert.throws(() => CC.finishPuzzle(CC.fresh(), ready(), puzzle, { now: T0 }), /observed/);
});

test('recommendation prefers unseen same-skill positions and excludes current position', () => {
  const seen = { ...puzzle, id: 'seen' }, unseen = { ...puzzle, id: 'unseen' }, other = { ...puzzle, id: 'other', skill: 'horse' };
  const state = CC.markSeen(CC.fresh(), seen, { now: T0 });
  const choice = CC.recommend([seen, other, unseen, puzzle], state.records, 'material', puzzle.id);
  assert.equal(choice.puzzle.id, 'unseen');
  assert.equal(choice.unseen, true);
  assert.equal(CC.recommend([puzzle, other], state.records, 'material', puzzle.id), null);
});

test('all-seen recommendation picks the least recent and never falsely says unseen', () => {
  const old = { ...puzzle, id: 'old' }, newer = { ...puzzle, id: 'newer' };
  let state = CC.markSeen(CC.fresh(), old, { now: T0 });
  state = CC.markSeen(state, newer, { now: T0 + 5000 });
  const choice = CC.recommend([newer, old], state.records, 'material', puzzle.id);
  assert.equal(choice.puzzle.id, 'old');
  assert.equal(choice.unseen, false);
});

test('self-assessment never changes objective performance, completion or review time', () => {
  const state = completed();
  const records = JSON.stringify(state.records);
  const summary = CC.summarizeSession(state, { checks: ['I understand'], note: 'Need more practice' }, { now: T0 + 20000 });
  assert.equal(JSON.stringify(summary.records), records);
  assert.equal(summary.summaries[0].kind, 'self_report');
  assert.equal(summary.session.stage, 'complete');
  assert.equal(state.summaries.length, 0);
  const twice = CC.summarizeSession(summary, { checks: ['Changed'], note: '' }, { now: T0 + 30000 });
  assert.equal(twice.summaries.length, 1);
});

test('roundtrip keeps draft stage, board selection and dynamic game snapshot', () => {
  const state = CC.fresh();
  state.session = CC.createSession({ ...puzzle, gameId: 'game-1', ply: 12, alternatives: ['a2a7', 'i2i7'], what: 'Verified explanation' }, { now: T0, source: 'game-review' });
  Object.assign(state.session, { answers: ['partial', '', ''], selected: 'a2', resumeSide: 'red', pendingPuzzleId: 'next' });
  state.games = [{ id: 'game-1', moves: ['a0a1'], fen: 'saved' }];
  const restored = CC.sanitize(JSON.parse(JSON.stringify(state)), { now: T0 + 10000 });
  assert.deepEqual(restored.session, state.session);
  assert.deepEqual(restored.games, state.games);
});

test('sanitization rejects corrupt input, prototype keys and oversized data', () => {
  assert.deepEqual(CC.sanitize(null), CC.fresh());
  assert.deepEqual(CC.sanitize({ version: 1, records: {} }), CC.fresh());
  const attack = JSON.parse('{"version":2,"records":{"__proto__":{"polluted":true},"constructor":{}},"games":[{"__proto__":{"polluted":true},"id":"good"}],"profile":{"name":"safe"}}');
  const restored = CC.sanitize(attack, { now: T0 });
  assert.equal({}.polluted, undefined);
  assert.deepEqual(restored.records, {});
  assert.equal(Object.prototype.hasOwnProperty.call(restored.games[0], '__proto__'), false);
  assert.equal(CC.sanitize({ version: 2, profile: { name: 'x'.repeat(1000) } }).profile.name.length, 80);
});

test('invalid imported dates cannot fabricate progress or bypass reflection', () => {
  const state = completed();
  state.records[puzzle.id].dueAt = '2099-01-01T00:00:00.000Z';
  state.records[puzzle.id].completionCount = 99999;
  state.records[puzzle.id].attempts.push({ ...state.records[puzzle.id].attempts[0], id: 'future', completedAt: '2099-01-01T00:00:00.000Z' });
  state.session.answers = ['', '', '']; state.session.unknown = false;
  const restored = CC.sanitize(state, { now: T0 + 10000 });
  assert.equal(restored.records[puzzle.id].completionCount, 1);
  assert.equal(restored.records[puzzle.id].dueAt, new Date(T0 + 10000 + CC.DAY).toISOString());
  assert.equal(restored.session.stage, 'reflect');
  const futureSession = CC.createSession(puzzle, { now: T0 + CC.DAY });
  assert.equal(CC.sanitize({ ...CC.fresh(), session: futureSession }, { now: T0 }).session, null);
});

test('duplicate imported completions do not count twice', () => {
  const state = completed();
  state.records[puzzle.id].attempts.push(state.records[puzzle.id].attempts[0]);
  const restored = CC.sanitize(state, { now: T0 + 10000 });
  assert.equal(restored.records[puzzle.id].completionCount, 1);
  assert.equal(restored.records[puzzle.id].intervalDays, 1);
});

test('out-of-order imported history cannot move the completion anchor backwards', () => {
  const state = completed();
  const original = state.records[puzzle.id].attempts[0];
  state.records[puzzle.id].attempts.push({ ...original, id: 'older-attempt', startedAt: new Date(T0 - 20000).toISOString(), completedAt: new Date(T0 - 10000).toISOString() });
  const restored = CC.sanitize(state, { now: T0 + 10000 });
  assert.equal(restored.records[puzzle.id].completionCount, 1);
  assert.equal(restored.records[puzzle.id].completedAt, original.completedAt);
  assert.throws(() => CC.finishPuzzle(restored, ready(T0 - 10000), puzzle, { now: T0, success: true }), /previous review/);
});

test('three failed full submissions park incomplete without showing the answer or creating completion', () => {
  const value = CC.createSession(puzzle, { now: T0, firstExposure: true });
  Object.assign(value, { answers: ['Observation', 'Threat', 'Plan'], candidate: 'a2a3', submissionCount: 3, assisted: true,
    firstAnswers: ['First observation', 'First threat', 'First plan'], firstCandidate: 'a2a3' });
  const state = CC.parkPuzzle(CC.fresh(), value, puzzle, { now: T0 + 10000 });
  const record = state.records[puzzle.id];
  assert.equal(state.session.stage, 'parked'); assert.equal(CC.canReveal(state.session), false);
  assert.equal(state.session.seenExplanation, false); assert.equal(state.session.completedAt, null);
  assert.equal(record.completedAt, null); assert.equal(record.dueAt, null);
  assert.equal(record.completionCount, 0); assert.equal(record.attempts.length, 0);
  assert.equal(record.pendingReview.dueAt, new Date(T0 + 10000 + CC.DAY).toISOString());
  assert.equal(CC.reviewDueAt(record), record.pendingReview.dueAt);
  assert.equal(CC.parkPuzzle(state, value, puzzle, { now: T0 + 50000 }), state);
  const restored = CC.sanitize(JSON.parse(JSON.stringify(state)), { now: T0 + 20000 });
  assert.deepEqual(restored.records[puzzle.id].pendingReview, record.pendingReview);
  assert.equal(restored.records[puzzle.id].completionCount, 0);
  assert.throws(() => CC.finishPuzzle(state, state.session, puzzle, { now: T0 + 20000, success: false }), /reflection/);
  assert.throws(() => CC.reveal(state.session), /Reflect/);
});

test('parking rejects partial responses, early attempts and matching candidate', () => {
  const value = CC.createSession(puzzle, { now: T0 });
  Object.assign(value, { answers: ['One', 'Two', 'Three'], candidate: 'a2a3', submissionCount: 2 });
  assert.throws(() => CC.parkPuzzle(CC.fresh(), value, puzzle, { now: T0 + 1000 }), /Three/);
  value.submissionCount = 3; value.answers[1] = '';
  assert.throws(() => CC.parkPuzzle(CC.fresh(), value, puzzle, { now: T0 + 1000 }), /Three/);
  value.answers[1] = 'Two'; value.candidate = puzzle.solution;
  assert.throws(() => CC.parkPuzzle(CC.fresh(), value, puzzle, { now: T0 + 1000 }), /accepted/);
});

test('parked draft survives another activity and resumes as assisted with fresh submission budget', () => {
  const value = CC.createSession(puzzle, { now: T0 });
  Object.assign(value, { answers: ['One', 'Two', 'Three'], candidate: 'a2a3', submissionCount: 3 });
  let state = CC.parkPuzzle(CC.fresh(), value, puzzle, { now: T0 + 1000 });
  state.session = CC.createSession({ ...puzzle, id: 'another' }, { now: T0 + 2000 });
  state = CC.sanitize(state, { now: T0 + CC.DAY });
  const resumed = CC.resumeParked(state, puzzle.id, { now: T0 + CC.DAY });
  assert.deepEqual(resumed.session.answers, value.answers);
  assert.equal(resumed.session.stage, 'reflect'); assert.equal(resumed.session.submissionCount, 0);
  assert.equal(resumed.session.assisted, true); assert.equal(resumed.session.firstExposure, false);
  assert.notEqual(resumed.session.id, value.id); assert.equal(resumed.session.seenExplanation, false);
  assert.equal(resumed.records[puzzle.id].pendingReview.status, 'in_progress');
  assert.equal(resumed.records[puzzle.id].completionCount, 0);
  assert.throws(() => CC.resumeParked(state, puzzle.id, { now: T0 }), /precede/);
});

test('pending reminders cannot overwrite a prior completed SRS anchor or forge a distant due date', () => {
  let state = completed(); const prior = state.records[puzzle.id].completedAt;
  const value = CC.createSession(puzzle, { now: T0 + CC.DAY });
  Object.assign(value, { answers: ['One', 'Two', 'Three'], candidate: 'a2a3', submissionCount: 3 });
  state = CC.parkPuzzle(state, value, puzzle, { now: T0 + CC.DAY + 1000 });
  assert.equal(state.records[puzzle.id].completedAt, prior);
  assert.equal(state.records[puzzle.id].completionCount, 1);
  state.records[puzzle.id].pendingReview.dueAt = '2099-01-01T00:00:00.000Z';
  const restored = CC.sanitize(state, { now: T0 + 2 * CC.DAY });
  assert.equal(restored.records[puzzle.id].pendingReview.dueAt, new Date(T0 + 2 * CC.DAY + 1000).toISOString());
  assert.equal(CC.reviewDueAt(restored.records[puzzle.id]), state.records[puzzle.id].dueAt);
});

test('display limit never deletes a 201st or older game in sanitization', () => {
  const state = CC.fresh(); state.games = Array.from({ length: 350 }, (_, i) => ({ id: 'game-' + i, moves: ['a0a1'] }));
  const restored = CC.sanitize(state, { now: T0 });
  assert.deepEqual(restored.games, state.games);
  assert.equal(restored.games[0].id, 'game-0'); assert.equal(restored.games.length, 350);
});

test('first-exposure evidence requires an explicit new unassisted encounter, never legacy guessing', () => {
  for (const flag of [undefined, false, true]) {
    const value = ready(T0, { firstExposure: flag });
    const state = CC.finishPuzzle(CC.markSeen(CC.fresh(), puzzle, { now: T0 }), value, puzzle, { now: T0 + 1000, success: true });
    assert.equal(state.records[puzzle.id].attempts[0].firstExposure, flag === true);
    delete state.records[puzzle.id].attempts[0].firstExposure;
    assert.equal(CC.sanitize(state, { now: T0 + 2000 }).records[puzzle.id].attempts[0].firstExposure, false);
  }
  const value = ready(T0, { firstExposure: true }); value.assisted = true;
  const state = CC.finishPuzzle(CC.fresh(), value, puzzle, { now: T0 + 1000, success: true });
  assert.equal(state.records[puzzle.id].attempts[0].firstExposure, false);
  assert.equal(state.records[puzzle.id].learningStatus, 'assisted');
});

test('tomorrow reminder is fixed UTC+7 elapsed day, not host-local midnight or completed SRS', () => {
  assert.equal(CC.nextVietnamDay('2026-10-23T23:30:00+07:00'), '2026-10-24T16:30:00.000Z');
  assert.equal(CC.reviewDueAt({ dueAt: null }), null);
  assert.equal(CC.reviewDueAt({ pendingReview: { dueAt: 'garbage' } }), null);
  assert.equal(CC.summarizeSession(completed(), {}, { now: T0 + 30000 }).records[puzzle.id].completionCount, 1);
});

test('week calendar: Monday-first Vietnam week, practice done by day, reviews due from today', () => {
  const vn = text => Date.parse(text + '+07:00');
  const now = vn('2026-11-19T10:00:00'); // Thursday
  const state = {
    records: {
      a: { attempts: [{ completedAt: new Date(vn('2026-11-16T23:30:00')).toISOString() },   // Monday, late evening in Vietnam
                      { completedAt: new Date(vn('2026-11-19T00:00:00')).toISOString() }],  // Thursday 00:00 in Vietnam
           dueAt: new Date(vn('2026-11-18T09:00:00')).toISOString() },                     // overdue: rolls into today
      b: { attempts: [{ completedAt: new Date(vn('2026-11-15T20:00:00')).toISOString() }],  // last week
           dueAt: new Date(vn('2026-11-21T08:00:00')).toISOString() },                     // Saturday
      c: { attempts: [], dueAt: new Date(vn('2026-11-24T08:00:00')).toISOString() },       // next week
      d: { attempts: [{ completedAt: 'garbage' }], pendingReview: { dueAt: new Date(vn('2026-11-22T07:00:00')).toISOString() } }
    },
    lineAttempts: [
      { puzzleId: 'x', success: true, completedAt: new Date(vn('2026-11-17T10:00:00')).toISOString(), dueAt: new Date(vn('2026-11-20T10:00:00')).toISOString() },
      { puzzleId: 'x', success: true, completedAt: new Date(vn('2026-11-18T10:00:00')).toISOString(), dueAt: new Date(vn('2026-11-22T10:00:00')).toISOString() },
      { puzzleId: 'y', success: false, completedAt: new Date(vn('2026-11-18T11:00:00')).toISOString(), dueAt: new Date(vn('2026-11-19T11:00:00')).toISOString() }
    ]
  };
  const week = CC.weekCalendar(state, { now });
  assert.deepEqual(week.days.map(d => d.date), ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22']);
  assert.deepEqual(week.days.map(d => d.done), [1, 1, 1, 1, 0, 0, 0]);
  assert.deepEqual(week.days.map(d => d.due), [0, 0, 0, 1, 0, 1, 2], 'only the latest multi-move completion schedules a review');
  assert.deepEqual(week.days.map(d => d.isToday), [false, false, false, true, false, false, false]);
  assert.deepEqual(week.days.map(d => d.isPast), [true, true, true, false, false, false, false]);
  assert.deepEqual([week.done, week.due], [4, 4]);
  const sunday = CC.weekCalendar(state, { now: vn('2026-11-22T23:59:00') });
  assert.equal(sunday.days[0].date, '2026-11-16'); assert.equal(sunday.days[6].isToday, true);
  const nextMonday = CC.weekCalendar(state, { now: vn('2026-11-23T00:01:00') });
  assert.equal(nextMonday.days[0].date, '2026-11-23'); assert.equal(nextMonday.days[0].isToday, true);
  const before = CC.weekCalendar(state, { now, back: 1 });
  assert.deepEqual([before.days[0].date, before.days[6].date, before.done, before.due], ['2026-11-09', '2026-11-15', 1, 0], 'an earlier week keeps its practice and has no reviews due');
  assert.ok(before.days.every(d => d.isPast && !d.isToday));
  assert.deepEqual(CC.weekCalendar(CC.fresh(), { now }).days.map(d => d.done + d.due), [0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(CC.weekCalendar(null, { now }).due, 0);
});

// What the learner adds: stars on exercises to meet again, and private notes on the moves of a game.
const at = now => new Date(now).toISOString(), star = (id, now = T0) => ({ id, at: at(now) }), note = (ply, text, now = T0) => ({ ply, text, at: at(now) });
const played = (notes, id = 'g1') => ({ id, title: id, createdAt: T0, moves: [{ move: 'h2e2' }, { move: 'h9g7' }, { move: 'h0g2' }], status: { over: true }, ...(notes === undefined ? {} : { notes }) });

test('a star is kept once for each exercise and never touches attempts or review dates', () => {
  const before = completed(), records = JSON.stringify(before.records), on = CC.toggleStar(before, 'rook-a', { now: T0 + 1000 });
  assert.deepEqual(on.starred, [star('rook-a', T0 + 1000)]);
  assert.deepEqual([CC.isStarred(on, 'rook-a'), CC.isStarred(on, 'other'), CC.isStarred(before, 'rook-a')], [true, false, false], 'the state before stays as it was');
  assert.equal(JSON.stringify(on.records), records);
  assert.deepEqual(CC.sanitize(JSON.parse(JSON.stringify(on)), { now: T0 + CC.DAY }).starred, on.starred);
  const off = CC.toggleStar(on, 'rook-a', { now: T0 + 2000 });
  assert.deepEqual([off.starred, JSON.stringify(off.records)], [[], records]);
  // From a file or another machine: the latest star of each exercise, oldest first, and nothing that is not a star.
  const raw = [star('b', T0 + 5), star('a'), star('a', T0 + 9), star('b'), { id: 'no-date' }, { id: 'bad-date', at: 'x' }, star('<b>'), star('__proto__'), null, 'text'];
  assert.deepEqual(CC.sanitize({ ...CC.fresh(), starred: raw }).starred, [star('b', T0 + 5), star('a', T0 + 9)]);
  for (const nothing of [undefined, null, 'a', {}]) assert.deepEqual(CC.sanitize({ ...CC.fresh(), starred: nothing }).starred, []);
});

test('a game keeps one note for each position; writing again replaces it and empty words delete it', () => {
  const g = played();
  g.notes = CC.writeNote(g, 2, '  Quên nhìn Pháo.  ', { now: T0 });
  g.notes = CC.writeNote(g, 0, 'Cả ván đi vội.', { now: T0 + 1 });
  assert.deepEqual(g.notes, [note(0, 'Cả ván đi vội.', T0 + 1), note(2, 'Quên nhìn Pháo.')]);
  g.notes = CC.writeNote(g, 2, 'Pháo ở lộ 5.', { now: T0 + 2 });
  assert.deepEqual(g.notes.map(n => n.text), ['Cả ván đi vội.', 'Pháo ở lộ 5.']);
  assert.deepEqual(CC.sanitize({ ...CC.fresh(), games: [g] }).games[0].notes, g.notes);
  assert.deepEqual(CC.writeNote(g, 0, ' \n ', { now: T0 + 3 }).map(n => n.ply), [2]);
  // A note that belongs to no position of the game, or says nothing, never comes in; a game without notes has no such field.
  const broken = [note(-1, 'x'), note(1.5, 'x'), note('1', 'x'), note(4, 'x'), note(1, '   '), note(1, 7), { ply: 1, text: 'x' }, { ply: 1, text: 'x', at: 'never' }, null, 'x'];
  const games = CC.sanitize({ ...CC.fresh(), games: [played(broken), played('text', 'g2'), played(undefined, 'g3'), played([note(3, 'Nước cuối.')], 'g4')] }).games;
  assert.deepEqual(games.slice(0, 3).map(item => 'notes' in item), [false, false, false]);
  assert.deepEqual(games[3].notes, [note(3, 'Nước cuối.')]);
});

test('the notes of two copies of a game: no word is dropped, and merging again changes nothing', () => {
  const pc = played([note(1, 'Quên nhìn Pháo.'), note(3, 'Chỉ có trên máy tính.')]), phone = played([note(0, 'Chỉ có trên điện thoại.'), note(1, 'Nên lên Mã trước.', T0 + 5)]);
  const both = [note(0, 'Chỉ có trên điện thoại.'), note(1, 'Quên nhìn Pháo.\nNên lên Mã trước.', T0 + 5), note(3, 'Chỉ có trên máy tính.')];
  assert.deepEqual([CC.mergeNotes(pc, phone), CC.mergeNotes(phone, pc)], [both, both], 'the older words first, whichever copy is asked first');
  for (const copy of [pc, phone, played(both)]) assert.deepEqual([CC.mergeNotes(played(both), copy), CC.mergeNotes(copy, played(both))], [both, both]);
  const longer = [note(1, 'Quên nhìn Pháo. Lần sau xem lộ 5.', T0 + 9)];
  assert.deepEqual(CC.mergeNotes(played([note(1, 'Quên nhìn Pháo.')]), played(longer)), longer, 'the same note, continued later');
  assert.deepEqual(CC.mergeNotes(played(), played()), []);
});

test('a part of the progress that another page did not know stays; one that it knows is taken from it', () => {
  const mine = { ...CC.fresh(), starred: [star('rook-a')], games: [played([note(1, 'x')])] }, older = { ...CC.fresh(), records: { kept: 1 } };
  delete older.starred;   // as a page from before the stars writes it
  const whole = CC.keepParts(older, mine);
  assert.deepEqual([whole.starred, whole.games, whole.records, 'starred' in older], [mine.starred, [], { kept: 1 }, false]);
  const emptied = { ...older, starred: [] };
  assert.equal(CC.keepParts(emptied, mine), emptied, 'removing the last star is a change like any other');
  assert.equal(CC.keepParts(older, CC.fresh()), older, 'there is nothing to keep');
  for (const unreadable of [null, undefined, 'x', { version: 1 }]) assert.equal(CC.keepParts(unreadable, mine), unreadable);
});

test('hints open one step at a time before the answer, and the way to the explanation opens after both', () => {
  const session = CC.createSession(puzzle, { now: T0 });
  assert.equal(CC.canGuide(session), false); assert.equal('hints' in session, false);
  const one = CC.openHint(session); assert.equal(one.hints, 1); assert.equal(one.assisted, true); assert.equal(one.helpLevel, 1); assert.equal(CC.canGuide(one), false); assert.equal(session.assisted, false);
  const two = CC.openHint(one); assert.equal(two.hints, 2); assert.equal(CC.canGuide(two), true); assert.equal(CC.openHint(two).hints, 2);
  // A move of the learner's own that did not fit, today or before the exercise was put off, opens it too.
  assert.equal(CC.canGuide({ ...session, firstCandidate: 'a2a3' }), true);
  for (const stage of ['explain', 'retry', 'complete', 'summary', 'parked', 'related_pending']) { assert.throws(() => CC.openHint({ ...two, stage })); assert.equal(CC.canGuide({ ...two, stage }), false, stage); }
  assert.throws(() => CC.openHint(null)); assert.equal(CC.canGuide(null), false);
});

test('the number of hints is saved with the draft and the attempt, and always counts as help', () => {
  const state = CC.markSeen(CC.fresh(), puzzle, { now: T0 }), start = CC.createSession(puzzle, { now: T0, firstExposure: true });
  state.session = CC.openHint(CC.openHint(start));
  const restored = CC.sanitize(JSON.parse(JSON.stringify(state)), { now: T0 + 1000 }); assert.deepEqual(restored.session, state.session);
  for (const bad of [0, -1, 1.5, '2', null, {}, true]) { const back = CC.sanitize({ ...JSON.parse(JSON.stringify(state)), session: { ...start, hints: bad } }, { now: T0 + 1000 }).session; assert.equal('hints' in back, false, String(bad)); assert.equal(back.assisted, false); }
  assert.equal(CC.sanitize({ ...state, session: { ...start, hints: 1 } }, { now: T0 + 1000 }).session.assisted, true); assert.equal(CC.sanitize({ ...state, session: { ...start, hints: 9 } }, { now: T0 + 1000 }).session.hints, 2);
  Object.assign(state.session, { answers: ['a', 'b', 'c'], candidate: 'a2a7' });
  const done = CC.finishPuzzle(state, CC.reveal(state.session), puzzle, { now: T0 + 10000, success: true }), record = done.records[puzzle.id], attempt = record.attempts[0];
  assert.equal(attempt.hints, 2); assert.equal(attempt.assisted, true); assert.equal(attempt.firstExposure, false); assert.equal(record.intervalDays, 2); assert.equal(record.successStreak, 0);
  const again = CC.sanitize(JSON.parse(JSON.stringify(done)), { now: T0 + 20000 }).records[puzzle.id]; assert.deepEqual(again.attempts, record.attempts); assert.equal(again.dueAt, record.dueAt);
  const claimed = JSON.parse(JSON.stringify(completed())), saved = claimed.records[puzzle.id].attempts[0]; assert.equal('hints' in saved, false, 'an attempt without hints is saved as before');
  saved.hints = 1; const cleaned = CC.sanitize(claimed, { now: T0 + 20000 }).records[puzzle.id]; assert.equal(cleaned.attempts[0].assisted, true); assert.equal(cleaned.intervalDays, 2);
  saved.hints = 99; assert.equal(CC.sanitize(claimed, { now: T0 + 20000 }).records[puzzle.id].attempts[0].hints, 2);
});

test('an exercise that was put off starts again with closed hints', () => {
  const session = { ...CC.openHint(CC.createSession(puzzle, { now: T0 })), answers: ['a', 'b', 'c'], candidate: 'a2a3', firstCandidate: 'a2a3', submissionCount: 3 };
  const parked = CC.parkPuzzle(CC.fresh(), session, puzzle, { now: T0 + 1000 }), again = CC.resumeParked(parked, puzzle.id, { now: T0 + CC.DAY }).session;
  assert.equal(parked.session.hints, 1); assert.equal('hints' in again, false); assert.equal(again.assisted, true); assert.equal(CC.canGuide(again), true, 'three tries of yesterday are thinking enough');
});

let failures = 0;
tests.forEach(({ name, action }) => {
  try { action(); console.log('PASS ' + name); }
  catch (error) { failures += 1; console.error('FAIL ' + name); console.error(error); }
});
console.log(`${tests.length - failures}/${tests.length} learning-state tests passed`);
if (failures) process.exitCode = 1;
