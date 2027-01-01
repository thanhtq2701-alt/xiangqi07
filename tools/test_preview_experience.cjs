'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const XQ = require('../web/xiangqi.js');
const learning = require('../web/learning.js');
const experience = require('../web/experience.js');
const gameTools = require('../web/game-tools.js');
const CC = { ...learning, ...experience, ...gameTools };
const T0 = Date.parse('2026-10-16T08:00:00Z');
const puzzle = { id: 'sample', skill: 'cannon', fen: XQ.START_FEN, solution: 'h2e2', alternatives: ['b2e2'], what: 'ANSWER_SPOILER_what', why: 'ANSWER_SPOILER_why', how: 'ANSWER_SPOILER_how' };
const tests = [], test = (name, fn) => tests.push({ name, fn });
function session() {
  const value = CC.createSession(puzzle, { now: T0 });
  value.answers = ['Tôi thấy vị trí các quân.', 'Tôi kiểm tra đường Pháo.', 'Tôi xem phản ứng của đối phương.'];
  value.candidate = 'h2e2';
  return value;
}

test('the 10-game rule moves the bot level one step and counts only finished games at that level', () => {
  const game = (i, result, extra = {}) => ({ id: 'g' + i, mode: 'bot', engineChoice: 'server', level: 3, player: 'w', createdAt: 1000 + i,
    status: { over: true, winner: result === 'win' ? 'w' : result === 'loss' ? 'b' : null }, ...extra });
  const prefs = CC.preferences({ botLevel: 3 });
  const tenWith = (wins, losses) => [...Array(10)].map((_, i) => game(i, i < wins ? 'win' : i < wins + losses ? 'loss' : 'draw'));
  assert.deepEqual(CC.botLevelStep(tenWith(7, 3), prefs), { from: 3, level: 4, wins: 7, losses: 3 });
  assert.deepEqual(CC.botLevelStep(tenWith(2, 6), prefs), { from: 3, level: 2, wins: 2, losses: 6 });
  assert.equal(CC.botLevelStep(tenWith(6, 4), prefs), null, '6 wins and 4 losses: no change');
  assert.equal(CC.botLevelStep(tenWith(7, 3).slice(1), prefs), null, 'fewer than 10 games');
  const noise = [game(20, 'win', { level: 4 }), game(21, 'win', { engineChoice: 'local' }), game(22, 'win', { status: { over: false } }),
    game(23, 'win', { status: { over: true, winner: 'w', needsVerification: true } }), game(24, 'win', { mode: 'local' })];
  assert.equal(CC.botLevelStep([...tenWith(6, 4), ...noise], prefs), null, 'other levels, local engine, unfinished and unverified games do not count');
  assert.equal(CC.botLevelStep(tenWith(7, 3), { ...prefs, botLevelSince: 1005 }), null, 'only games since the level was set');
  assert.equal(CC.botLevelStep(tenWith(10, 0).map(g => ({ ...g, level: 7 })), CC.preferences({ botLevel: 7 })), null, 'no level 8');
  assert.equal(CC.botLevelStep(tenWith(0, 10).map(g => ({ ...g, level: 1 })), CC.preferences({ botLevel: 1 })), null, 'no level 0');
  const black = tenWith(7, 3).map(g => ({ ...g, player: 'b', status: { over: true, winner: g.status.winner === 'w' ? 'b' : g.status.winner === 'b' ? 'w' : null } }));
  assert.equal(CC.botLevelStep(black, prefs).level, 4, 'wins are counted for the side the learner played');
});
test('preferences accept only supported options and exact booleans', () => {
  assert.deepEqual(CC.preferences(null), CC.DEFAULT_PREFS);
  assert.deepEqual(CC.preferences({ theme: 'purple', pieces: 'secret', font: 44, level: 'master', sound: 'true', sidebar: 1, injected: true }), CC.DEFAULT_PREFS);
  const result = CC.preferences({ theme: 'dark', pieces: 'vi', font: 'large', sound: true, sidebar: true, level: 'beginner', tone: 'friendly' });
  assert.deepEqual(result, { theme: 'dark', board: 'wood', avatar: 'name', pieces: 'vi', font: 'large', sound: true, sidebar: true, autoFlip: true, showTargets: true, level: 'beginner', tone: 'friendly', botLevel: 2, botAutoLevel: true, botLevelSince: 0, onboarded: false, pieceStep: 0, breakAfter: '45', volume: 'normal' });
  for (const board of ['wood', 'dark', 'paper', 'jade']) assert.equal(CC.preferences({ board }).board, board); assert.equal(CC.preferences({ board: 'gold' }).board, 'wood');
  for (const id of [...require('../web/curriculum.js').chapters.map(c => c.id), 'own']) assert.equal(CC.preferences({ avatar: id }).avatar, id); assert.equal(CC.preferences({ avatar: 'admin' }).avatar, 'name');
  for (const [given, kept] of [['low', 'low'], ['high', 'high'], ['loud', 'normal'], [9, 'normal']]) assert.equal(CC.preferences({ volume: given }).volume, kept);
  // Bot level: 1-7 integers only, new players start at 2, automatic change on unless exactly false.
  for (const bad of [0, 8, '3', 2.5, true, null]) assert.equal(CC.preferences({ botLevel: bad }).botLevel, 2);
  assert.equal(CC.preferences({ botLevel: 6 }).botLevel, 6);
  assert.equal(CC.preferences({ botAutoLevel: false }).botAutoLevel, false);
  assert.equal(CC.preferences({ botAutoLevel: 'false' }).botAutoLevel, true);
  assert.equal(CC.preferences({ botLevelSince: -5 }).botLevelSince, 0);
  // Auto-flip defaults on for old saved preferences; only an exact false turns it off.
  assert.equal(CC.DEFAULT_PREFS.autoFlip, true);
  assert.equal(CC.preferences({ autoFlip: false }).autoFlip, false);
  for (const value of [undefined, 'false', 0, null, true]) assert.equal(CC.preferences({ autoFlip: value }).autoFlip, true);
  result.theme = 'cool'; assert.equal(CC.preferences().theme, 'warm');
});

test('incomplete reflection never consumes attempts or exposes a solution', () => {
  const value = session(); value.answers[1] = '   ';
  const result = CC.reflectionCheck(value, puzzle);
  assert.equal(result.ready, false); assert.deepEqual(result.missing, [1]);
  assert.equal(result.attempts, undefined); assert.equal(result.reveal, undefined);
  value.answers[1] = 'Tôi nhìn đường quân'; value.candidate = null;
  assert.equal(CC.reflectionCheck(value, puzzle).needsMove, true);
  assert.equal(value.submissionCount, 0);
});

test('a matching first move and a legal alternative reveal without claiming to grade prose', () => {
  for (const move of ['h2e2', 'b2e2']) {
    const value = session(); value.candidate = move;
    const result = CC.reflectionCheck(value, puzzle);
    assert.equal(result.ready, true); assert.equal(result.matches, true);
    assert.equal(result.attempts, 1); assert.equal(result.reveal, true); assert.equal(result.assisted, false);
    assert.equal(result.reasoningCorrect, undefined);
  }
});

test('wrong candidates get at most three submissions and never become independent success', () => {
  const value = session(); value.candidate = 'a3a4';
  for (let attempt = 1; attempt <= 3; attempt++) {
    const result = CC.reflectionCheck(value, puzzle);
    assert.equal(result.attempts, attempt); assert.equal(result.reveal, false);
    assert.equal(result.park, attempt === 3);
    assert.equal(result.assisted, true); value.submissionCount = result.attempts;
  }
  assert.equal(CC.reflectionCheck(value, puzzle).attempts, 3);
  value.submissionCount = 99; assert.equal(CC.reflectionCheck(value, puzzle).attempts, 3);
  value.submissionCount = 1; value.candidate = puzzle.solution;
  assert.equal(CC.reflectionCheck(value, puzzle).assisted, true);
  value.submissionCount = 0; value.assisted = true;
  assert.equal(CC.reflectionCheck(value, puzzle).assisted, true);
});

test('new sessions round-trip through migration without losing defaults', () => {
  const state = CC.fresh(); state.session = CC.createSession(puzzle, { now: T0 });
  const restored = CC.sanitize(JSON.parse(JSON.stringify(state)), { now: T0 + 1000 });
  assert.deepEqual(restored, state);
});

test('migration retains assistance, drafts, first submission and summary drafts', () => {
  const state = CC.fresh(); state.session = session();
  Object.assign(state.session, { candidate: 'a3a4', firstCandidate: 'b2e2', firstAnswers: ['Đầu 1', 'Đầu 2', 'Đầu 3'], helpLevel: 2, helpReadyAt: 0, assisted: true, submissionCount: 1, retryCount: 2, coachFeedback: 'Hãy xem lại đường quân', selected: 'h2', summaryNote: 'Nhớ kiểm tra', summaryChecks: ['0', '3'] });
  const restored = CC.sanitize(JSON.parse(JSON.stringify(state)), { now: T0 + 2000 });
  assert.deepEqual(restored.session, state.session);
  assert.equal(restored.session.seenExplanation, false);
  assert.equal(restored.session.stage, 'reflect');
  assert.equal(restored.records.sample, undefined);
});

test('finishing and reloading retain first answers separately from corrected answers', () => {
  const value = session(); value.firstAnswers = ['Ban đầu 1', 'Ban đầu 2', 'Ban đầu 3'];
  value.firstCandidate = 'a3a4'; value.submissionCount = 2; value.assisted = true;
  const finished = CC.finishPuzzle(CC.fresh(), CC.reveal(value), puzzle, { now: T0 + 20000, success: true });
  const recorded = finished.records.sample.attempts[0];
  assert.deepEqual(recorded.firstAnswers, value.firstAnswers); assert.equal(recorded.firstCandidate, 'a3a4');
  assert.deepEqual(recorded.answers, value.answers); assert.equal(recorded.candidate, 'h2e2');
  assert.equal(recorded.assisted, true);
  const restored = CC.sanitize(JSON.parse(JSON.stringify(finished)), { now: T0 + 30000 });
  assert.deepEqual(restored.records.sample.attempts[0], recorded);
  assert.equal(CC.evidence(restored.records).firstCorrect, 0);
});

test('legacy records migrate without inventing initial response history', () => {
  const value = session();
  const state = CC.finishPuzzle(CC.fresh(), CC.reveal(value), puzzle, { now: T0 + 20000, success: true });
  delete state.records.sample.attempts[0].firstAnswers;
  delete state.records.sample.attempts[0].firstCandidate;
  const restored = CC.sanitize(state, { now: T0 + 30000 });
  assert.equal(restored.records.sample.attempts[0].firstAnswers, null);
  assert.equal(restored.records.sample.attempts[0].firstCandidate, null);
  assert.equal(restored.records.sample.attempts[0].candidate, 'h2e2');
});

test('export omits answer keys at every exported nested boundary', () => {
  const secret = { solution: 'SECRET_KEY', alternatives: ['SECRET_KEY'], what: 'SECRET_KEY', why: 'SECRET_KEY' };
  const state = { ...CC.fresh(), profile: { name: 'Thanh', ...secret },
    games: [{ id: 'g1', createdAt: T0, initialFen: XQ.START_FEN, status: { over: true, winner: null, reason: 'Đã nhập', ...secret }, moments: [secret], moves: [{ move: 'h2e2', ...secret }], notes: [{ ply: 1, text: 'Pháo vào giữa', at: '2026-10-16T08:00:00Z', ...secret }], ...secret }],
    starred: [{ id: 'sample', at: '2026-10-16T08:00:00Z', ...secret }],
    records: { sample: { puzzleId: 'sample', skill: 'cannon', attempts: [{ answers: ['Tự trả lời', '', ''], candidate: 'a3a4', success: false, assisted: true, ...secret }], ...secret } },
    session: { ...session(), puzzle: secret, ...secret },
    summaries: [{ id: 's1', at: '2026-10-16T08:00:00Z', checks: ['0'], note: 'Ghi chú cá nhân', ...secret }] };
  const output = CC.safeExport(state), json = JSON.stringify(output);
  assert.equal(json.includes('SECRET_KEY'), false);
  for (const field of ['solution', 'alternatives', 'moments', 'puzzle']) assert.equal(json.includes('"' + field + '"'), false);
  assert.equal(output.profile.name, 'Thanh'); assert.equal(output.games[0].moves[0], 'h2e2');
  assert.deepEqual([output.games[0].notes, output.starred], [[{ ply: 1, text: 'Pháo vào giữa', at: '2026-10-16T08:00:00Z' }], [{ id: 'sample', at: '2026-10-16T08:00:00Z' }]]);
  assert.equal(output.summaries[0].note, 'Ghi chú cá nhân'); assert.equal(output.records[0].attempts[0].answers[0], 'Tự trả lời');
  assert.equal(output.draft.answers.length, 3);
  output.games[0].status.reason = 'changed'; output.summaries[0].note = 'changed'; output.draft.answers[0] = 'changed';
  assert.equal(state.games[0].status.reason, 'Đã nhập'); assert.equal(state.summaries[0].note, 'Ghi chú cá nhân');
  assert.notEqual(state.session.answers[0], 'changed');
});

test('export preserves personal initial-answer and self-assessment drafts without key snapshots', () => {
  const state = CC.fresh(); state.session = session();
  Object.assign(state.session, { firstAnswers: ['Cũ 1', 'Cũ 2', 'Cũ 3'], firstCandidate: 'a3a4', summaryNote: 'Lần sau chú ý', summaryChecks: ['1'] });
  const result = CC.safeExport(state);
  assert.deepEqual(result.draft.firstAnswers, state.session.firstAnswers);
  assert.equal(result.draft.firstCandidate, 'a3a4'); assert.equal(result.draft.summaryNote, 'Lần sau chú ý');
  assert.deepEqual(result.draft.summaryChecks, ['1']);
  assert.equal(result.draft.puzzle, undefined); assert.equal(CC.safeExport(CC.fresh()).draft, null);
});

test('evidence threshold is six attempts but unseen accuracy requires six separate positions', () => {
  const attempts = Array.from({ length: 6 }, (_, i) => ({ success: true, assisted: false, firstExposure: i === 0 }));
  const five = CC.evidence({ one: { skill: 'cannon', attempts: attempts.slice(0, 5) } });
  assert.equal(five.eligible, false); assert.equal(five.firstEligible, false);
  const sixRepeated = CC.evidence({ one: { skill: 'cannon', attempts } });
  assert.equal(sixRepeated.eligible, true); assert.equal(sixRepeated.firstCount, 1); assert.equal(sixRepeated.firstEligible, false);
  const records = Object.fromEntries(attempts.map((a, i) => ['p' + i, { skill: i < 3 ? 'cannon' : 'horse', attempts: [{ ...a, firstExposure: true, success: i !== 0 }, { success: false, assisted: true }] }]));
  const all = CC.evidence(records);
  assert.equal(all.firstEligible, true); assert.equal(all.firstCount, 6); assert.equal(all.firstCorrect, 5);
  assert.equal(all.count, 12); assert.equal(all.assisted, 6);
  assert.equal(CC.evidence(records, 'horse').count, 6);
  assert.equal(CC.evidence(records, 'horse').firstEligible, false);
  assert.equal(CC.evidence(records, 'material').count, 0);
});

test('a later correct review cannot rewrite a failed first encounter', () => {
  const result = CC.evidence({ sample: { skill: 'cannon', attempts: [{ success: false, assisted: false, firstExposure: true }, ...Array.from({ length: 8 }, () => ({ success: true, assisted: false }))] } });
  assert.equal(result.firstCorrect, 0); assert.equal(result.firstCount, 1); assert.equal(result.independent, 8);
});

test('legacy and previously assisted records cannot fabricate unseen-performance evidence', () => {
  const records = { legacy: { attempts: [{ success: true, assisted: false }] }, helped: { attempts: [{ success: true, assisted: true, firstExposure: true }] } };
  assert.equal(CC.evidence(records).firstCount, 0);
  assert.equal(CC.evidence(records).firstEligible, false);
});

test('old artificial observation timer is removed while draft assistance survives', () => {
  const state = CC.fresh(); state.session = session();
  Object.assign(state.session, { helpReadyAt: T0 + 10000, helpLevel: 1, assisted: true });
  const restored = CC.sanitize(state, { now: T0 });
  assert.equal(restored.session.helpReadyAt, 0); assert.equal(restored.session.helpLevel, 1);
  assert.deepEqual(restored.session.answers, state.session.answers);
});

test('clock subtracts elapsed wall time then adds increment only after a timely move', () => {
  const clock = { enabled: true, w: 600000, b: 600000, last: T0, increment: 5000 };
  const result = CC.applyClockMove(clock, 'w', T0 + 12000);
  assert.equal(result.expired, false); assert.equal(result.clock.w, 593000);
  assert.equal(result.clock.b, 600000); assert.equal(result.clock.last, T0 + 12000);
  assert.equal(clock.w, 600000); assert.equal(clock.last, T0);
  const next = CC.applyClockMove(result.clock, 'b', T0 + 15000);
  assert.equal(next.clock.b, 602000); assert.equal(next.clock.w, 593000);
});

test('clock exact expiry and time away cannot be rescued by increment', () => {
  for (const elapsed of [5000, 6000, 600000]) {
    const result = CC.applyClockMove({ enabled: true, w: 5000, b: 6000, last: T0, increment: 10000 }, 'w', T0 + elapsed);
    assert.equal(result.expired, true); assert.equal(result.clock.w, 0); assert.equal(result.clock.b, 6000);
  }
  const disabled = { enabled: false, w: 0, b: 0, last: T0, increment: 0 };
  assert.deepEqual(CC.applyClockMove(disabled, 'w', T0 + 500000), { clock: disabled, expired: false });
  const backward = CC.applyClockMove({ enabled: true, w: 5000, b: 5000, last: T0, increment: -1 }, 'w', T0 - 2000);
  assert.equal(backward.clock.w, 5000);
});

// Minimal DOM/event harness: tests real app handlers and rendered HTML; visual QA
// remains a separate browser check. No source-text assertions mirror the app.
function appHarness(initialState, initialHash = '#learn', page = {}) {
  const listeners = {}, typing = [], elements = new Map(), storage = new Map(); let now = T0;
  function element(id) {
    if (!elements.has(id)) elements.set(id, { innerHTML: '', textContent: '', hidden: false, dataset: {}, classList: { toggle() {} }, setAttribute() {}, focus() {} });
    return elements.get(id);
  }
  storage.set('co-chill-v4-browser', JSON.stringify(initialState));
  const document = { getElementById: element, documentElement: { dataset: {} }, body: { classList: { toggle() {} } }, querySelector: () => null, querySelectorAll: () => [], addEventListener: (kind, fn) => { listeners[kind] = fn; if (kind === 'input') typing.push(fn); } };
  // Modules loaded in the host share the same simulated clock as the app VM.
  const sandbox = { CC: { ...CC, sanitize: (raw, options) => CC.sanitize(raw, options || { now }),
    parkPuzzle: (state, session, puzzle, options) => CC.parkPuzzle(state, session, puzzle, options || { now }),
    resumeParked: (state, puzzleId, options) => CC.resumeParked(state, puzzleId, options || { now }) }, XQ, CCSteps: require('../web/lesson-steps.js'), FIXTURES: [puzzle], ...page, document, location: { hash: initialHash }, console, Date: class extends Date { static now() { return now; } },
    localStorage: { getItem: k => storage.get(k) || null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) },
    setInterval() {}, setTimeout() {}, clearTimeout() {}, confirm: () => true, FormData: class { constructor(form) { this.fields = form?.fields || {}; } get(name) { return this.fields[name] ?? null; } has(name) { return name in this.fields; } } };
  sandbox.window = { addEventListener() {}, scrollTo() {} };
  vm.createContext(sandbox); vm.runInContext(fs.readFileSync(path.join(__dirname, '../web/app.js'), 'utf8'), sandbox);
  return { run: text => vm.runInContext(text, sandbox), advance: delta => { now += delta; }, html: () => element('main').innerHTML,
    click(action, value = '') { const target = { dataset: { action, value }, setAttribute(name, on) { this[name] = on; } }; listeners.click({ target: { closest: selector => selector === '[data-action]' ? target : null } }); return target; },
    type(dataset, value) { for (const fn of typing) fn({ target: { dataset, value, closest: () => null } }); },
    tap(square) { listeners.click({ target: { closest: selector => selector === '[data-square]' ? { dataset: { square } } : null } }); },
    send(id, fields) { listeners.submit({ target: { id, fields }, preventDefault() {} }); }, text: id => element(id).textContent, part: id => element(id).innerHTML,
    submit() { listeners.submit({ target: { id: 'reflection-form' }, preventDefault() {} }); }, stored: () => JSON.parse(storage.get('co-chill-v4-browser')) };
}

test('actual app opens observation help immediately and reveals only after explicit guided request', () => {
  const state = CC.fresh(); state.session = CC.createSession(puzzle, { now: T0 });
  const app = appHarness(state);
  assert.equal(app.html().includes('ANSWER_SPOILER'), false);
  app.click('guided-reveal'); assert.equal(app.run('state.session.stage'), 'reflect');
  app.click('unknown'); assert.equal(app.run('state.session.assisted'), true); assert.match(app.html(), /Nhìn lần lượt hai Tướng/);
  assert.equal(app.html().includes('ANSWER_SPOILER'), false);
  // The explanation is the third step: where to look, then which piece, then this.
  assert.doesNotMatch(app.html(), /guided-reveal/); app.click('guided-reveal'); assert.equal(app.run('state.session.stage'), 'reflect');
  app.click('unknown'); assert.equal(app.run('state.session.hints'), 2); assert.equal(app.html().includes('ANSWER_SPOILER'), false); assert.match(app.html(), /data-action="guided-reveal"/);
  app.click('guided-reveal'); assert.equal(app.run('state.session.stage'), 'explain');
  assert.equal(app.html().includes('ANSWER_SPOILER'), true);
  assert.equal(app.run('state.session.unknown'), true);
});

test('the two hints of a basic exercise say what the rules see, one at a time, and circle it', () => {
  const Hints = require('../web/hints.js'), p = { ...puzzle, fen: '4k4/9/9/1R2p2h1/9/9/9/9/9/5K3 w', solution: 'b6e6', alternatives: [] }, [where, which] = Hints.ofPuzzle(p);
  const state = CC.fresh(); state.session = CC.createSession(p, { now: T0 }); const app = appHarness(state, '#learn', { FIXTURES: [p], CCHints: Hints }); app.run('window.CCHints=CCHints;render()');
  const circled = () => [...app.html().matchAll(/class="board-square[^"]* focus[^"]*"[^>]*data-square="(..)" aria-label="([^"]*)"/g)].map(m => { assert.match(m[2], / · được khoanh tròn/); return m[1]; }).sort().join(), shown = step => step.text.every(text => app.html().includes(text));
  assert.equal(circled(), ''); assert.match(app.html(), /data-action="unknown"[^>]*>Gợi ý</); assert.ok(!shown(where) && !shown(which));
  app.click('unknown'); assert.ok(shown(where) && !app.html().includes(which.text[0])); assert.equal(circled(), [...where.focus].sort().join()); assert.equal(app.stored().session.hints, 1, 'saved at once'); assert.match(app.html(), /Gợi ý 1\/2: nhìn vào đâu/);
  app.click('unknown'); assert.ok(shown(which)); assert.equal(circled(), 'b6'); assert.match(app.html(), /Gợi ý 2\/2: quân nào/); assert.match(app.html(), /data-action="guided-reveal"[^>]*>Xem lời giải</);
  app.click('hint-view', '1'); assert.ok(shown(where)); assert.equal(circled(), [...where.focus].sort().join()); app.click('hint-view', '2'); assert.equal(circled(), 'b6'); assert.equal(app.run('state.session.hints'), 2);
  // The next question folds the box away; the circles and the way to the explanation stay.
  app.click('ask', '1'); assert.doesNotMatch(app.html(), /hint-box/); assert.equal(circled(), 'b6'); assert.match(app.html(), /data-action="hint-view" data-value="2"[^>]*>Xem lại gợi ý</); assert.equal(app.html().match(/data-action="guided-reveal"/g).length, 1);
  app.click('hint-view', '2'); assert.ok(shown(which)); assert.equal(app.html().match(/data-action="guided-reveal"/g).length, 1);
  for (const answer of [0, 1, 2]) app.run(`state.session.answers[${answer}]='x'`); app.run("state.session.candidate='b6e6'"); app.submit(); assert.equal(app.run('state.session.stage'), 'explain'); assert.doesNotMatch(app.html(), /hint-box/);
});

test('a move that did not fit opens the way to the explanation without a hint', () => {
  const state = CC.fresh(); state.session = session(); state.session.candidate = 'a3a4'; const app = appHarness(state); assert.doesNotMatch(app.html(), /guided-reveal/);
  app.submit(); assert.equal(app.run('state.session.stage'), 'reflect'); assert.equal(app.run('state.session.hints'), undefined); assert.equal(app.html().match(/data-action="guided-reveal"/g).length, 1); assert.match(app.html(), /data-action="unknown"/);
  // It stays open when the learner goes on with the hints, and is offered in one place only.
  for (const hints of [1, 2]) { app.click('unknown'); assert.equal(app.run('state.session.hints'), hints); assert.equal(app.html().match(/data-action="guided-reveal"/g).length, 1); }
  app.click('guided-reveal'); assert.equal(app.run('state.session.stage'), 'explain');
});

test('actual app third unmatched submission parks next-day work without revealing or completing it', () => {
  const state = CC.fresh(); state.session = session(); state.session.candidate = 'a3a4';
  const app = appHarness(state); app.submit();
  assert.equal(app.run('state.session.submissionCount'), 1); assert.equal(app.run('state.session.stage'), 'reflect');
  assert.equal(app.run('state.session.firstCandidate'), 'a3a4'); assert.equal(app.html().includes('ANSWER_SPOILER'), false);
  app.run('state.session.answers[0] = "Đã sửa suy nghĩ"'); app.submit();
  assert.equal(app.run('state.session.submissionCount'), 2); assert.equal(app.run('state.session.stage'), 'reflect');
  app.submit(); assert.equal(app.run('state.session.submissionCount'), 3); assert.equal(app.run('state.session.stage'), 'parked');
  assert.notEqual(app.run('state.session.firstAnswers[0]'), 'Đã sửa suy nghĩ');
  assert.equal(app.stored().session.firstCandidate, 'a3a4'); assert.equal(app.stored().session.assisted, true);
  assert.equal(app.html().includes('ANSWER_SPOILER'), false);
  assert.equal(app.stored().records.sample.completionCount, 0);
  assert.equal(app.stored().records.sample.dueAt, null);
  assert.equal(app.stored().records.sample.pendingReview.dueAt, new Date(T0 + CC.DAY).toISOString());
});

test('actual app blocks training answers and opening guidance during a live game', () => {
  const state = CC.fresh(); state.session = CC.reveal(session());
  state.games = [{ id: 'live', initialFen: XQ.START_FEN, fen: XQ.START_FEN, status: { over: false }, mode: 'local', player: 'w', moves: [], clock: { enabled: false } }];
  const app = appHarness(state);
  assert.equal(app.html().includes('ANSWER_SPOILER'), false); assert.ok(app.html().includes('Ván đang diễn ra'));
  for (const route of ['lessons', 'opening/0', 'rules', 'replay/live', 'moments/live']) {
    app.run('location.hash=' + JSON.stringify('#' + route) + ';render()');
    assert.ok(app.html().includes('Ván đang diễn ra'), route);
  }
});

// A finished game of the learner with one move to work on, as the review saves it.
function reviewedGame() {
  let pos = XQ.Position.fromFen(XQ.START_FEN); const moves = [];
  for (const move of ['h2e2', 'h9g7', 'h0g2']) { const next = pos.play(move); moves.push({ move, before: pos.fen(), after: next.fen(), side: pos.turn }); pos = next; }
  const moment = { ...puzzle, id: 'g1-p2', gameId: 'g1', ply: 2, fen: moves[2].before, solution: 'b0c2', alternatives: [], title: 'Nước 2 của bạn', source: 'game-local', kind: 'loss', loss: 300,
    engine: { name: 'Máy trên thiết bị', depth: 4 }, played: { move: 'h0g2', pv: ['h0g2'] }, pv: ['b0c2'] };
  return { id: 'g1', title: 'Ván một', createdAt: T0, initialFen: XQ.START_FEN, fen: pos.fen(), status: { over: true, winner: 'b', reason: 'Xin thua' }, mode: 'local', player: 'w', moves, moments: [moment], clock: { enabled: false } };
}

test('a note is saved at every letter without building the page again, and can be deleted', () => {
  const state = CC.fresh(); state.games = [reviewedGame()];
  const app = appHarness(state, '#replay/g1'), saved = () => app.stored().games[0].notes;
  assert.match(app.html(), /<summary>Viết ghi chú về cả ván<\/summary>/);
  app.click('replay-next'); assert.match(app.html(), /<summary>Viết ghi chú cho nước này<\/summary>/); assert.match(app.html(), /data-note="1" data-game="g1"/);
  const page = app.html();
  for (const text of ['Q', 'Qu', 'Quên <Pháo>']) { app.type({ note: '1', game: 'g1' }, text); assert.deepEqual(saved().map(n => [n.ply, n.text]), [[1, text]]); }
  assert.equal(app.html(), page, 'the field with the cursor is still the same one');
  assert.match(app.run("$('note-list').innerHTML"), /data-action="replay-jump" data-value="1">Nước 1 · Đỏ · P2-5<\/button><p data-no-translate>Quên &lt;Pháo&gt;<\/p>/);
  app.click('replay-next'); assert.match(app.html(), /<details class="note-box"><summary>Viết ghi chú cho nước này/); assert.match(app.html(), /Quên &lt;Pháo&gt;/, 'the list stays on the page');
  app.click('replay-prev'); assert.match(app.html(), /<details class="note-box" open><summary>Ghi chú của bạn ở nước này<\/summary><textarea[^>]*>Quên &lt;Pháo&gt;<\/textarea>/);
  app.type({ note: '1', game: 'g1' }, '  '); assert.equal(saved(), undefined);
  // Typing in any other field of the app has nothing to do with notes.
  app.type({}, 'Tìm phòng'); app.type({ note: '1', game: 'gone' }, 'x'); assert.equal(saved(), undefined);
  app.run("state.games[0].status={over:false}"); app.type({ note: '1', game: 'g1' }, 'x'); assert.equal(saved(), undefined, 'no notes while a game is running');
});

test('a note on the learner\'s own move waits for the explanation, because it may give the better move away', () => {
  const state = CC.fresh(), game = reviewedGame(); state.games = [{ ...game, notes: [{ ply: 3, text: 'NOTE_SPOILER', at: new Date(T0).toISOString() }] }];
  state.session = { ...CC.createSession(game.moments[0], { now: T0 }), answers: session().answers, candidate: 'b0c2' };
  const app = appHarness(state);
  assert.match(app.html(), /id="reflection-form"/); assert.doesNotMatch(app.html(), /NOTE_SPOILER|data-note/);
  app.run("location.hash='#moments/g1';render()"); assert.match(app.html(), /<h2>Nước 2 của bạn<\/h2>/); assert.doesNotMatch(app.html(), /NOTE_SPOILER/);
  app.run("location.hash='#learn';state.session=CC.reveal(state.session);render()");
  assert.match(app.html(), /data-note="3" data-game="g1"[^>]*>NOTE_SPOILER</);
  // An exercise that is not from a game has no move to write about.
  app.run('state.session=null'); const basic = CC.fresh(); basic.session = CC.reveal(session()); const page = appHarness(basic).html(); assert.match(page, /ANSWER_SPOILER/); assert.doesNotMatch(page, /data-note/);
});

test('a star changes only its button, and is refused at the limit', () => {
  const app = appHarness(CC.fresh(), '#home'), page = app.html(), button = app.click('star', 'sample');
  assert.deepEqual([button['aria-pressed'], app.stored().starred.map(s => s.id), app.html() === page], ['true', ['sample'], true]);
  assert.equal(app.click('star', 'sample')['aria-pressed'], 'false'); assert.deepEqual(app.stored().starred, []);
  app.run("state.starred=Array.from({length:CC.MAX_STARS},(_,i)=>({id:'x'+i,at:new Date().toISOString()}))");
  assert.equal(app.click('star', 'sample')['aria-pressed'], undefined); assert.equal(app.run('state.starred.length'), CC.MAX_STARS);
  app.click('star', 'x5'); assert.equal(app.run('state.starred.length'), CC.MAX_STARS - 1, 'one can always be removed');
});

test('deleting a game takes its notes and the stars on its moves along, and no others', () => {
  const state = CC.fresh(), at = new Date(T0).toISOString(); state.games = [{ ...reviewedGame(), notes: [{ ply: 0, text: 'x', at }] }]; state.starred = [{ id: 'g1-p2', at }, { id: 'g10-p2', at }, { id: 'sample', at }];
  const app = appHarness(state, '#mistakes');
  assert.match(app.html(), /<span>1 ghi chú<\/span>/);
  app.click('delete-game', 'g1');
  assert.deepEqual([app.stored().games, app.stored().starred.map(s => s.id)], [[], ['g10-p2', 'sample']]);
});

test('other moves can be tried on a finished game, and the saved game never changes', () => {
  const state = CC.fresh(); state.games = [reviewedGame()];
  const app = appHarness(state, '#replay/g1'), before = JSON.stringify(app.run('state.games')), fen = () => app.html().match(/data-fen="([^"]+)"/)[1];
  app.tap('h2'); app.tap('e2');
  assert.match(app.html(), />1 \/ 3</, 'the move of the game itself just goes one step on'); assert.doesNotMatch(app.html(), /Bạn đang thử/);
  app.tap('e2'); assert.match(app.run("$('toast').textContent"), /Hãy bấm một quân Đen trước/, 'only the side to move');
  app.tap('b9'); app.tap('c7'); assert.match(app.html(), /Bạn đang thử một nhánh khác/); assert.match(app.html(), /<span class="tiny-badge">M2\.3<\/span>/);
  assert.doesNotMatch(app.html(), /data-note=|replay-next/, 'a note belongs to a move that was played');
  app.tap('a3'); app.tap('a5'); assert.equal(app.run('branch.moves.length'), 1, 'an illegal move is refused');
  app.tap('a4'); assert.equal(app.run('branch.moves.length'), 2);
  app.click('try-back'); app.click('try-back'); assert.doesNotMatch(app.html(), /Bạn đang thử/); assert.match(app.html(), />1 \/ 3</);
  app.tap('b9'); app.tap('c7'); const there = fen(); app.click('try-end'); assert.notEqual(fen(), there);
  app.tap('b9'); app.tap('c7'); app.click('replay-next'); app.click('replay-prev'); assert.doesNotMatch(app.html(), /Bạn đang thử/, 'moving through the game leaves the line');
  assert.equal(JSON.stringify(app.run('state.games')), before); assert.equal(app.stored().games[0].moves.length, 3);
});

test('a mate at the end of a tried line is named and cannot be played on', () => {
  const state = CC.fresh(), mate = '4k4/R8/9/9/9/9/9/9/9/3K4R w'; state.games = [{ ...reviewedGame(), initialFen: mate, fen: mate, moves: [], moments: [] }];
  const app = appHarness(state, '#replay/g1'); app.tap('i0'); app.tap('i9');
  assert.match(app.html(), /Đỏ thắng<\/span> · <span>Chiếu hết/); assert.doesNotMatch(app.html(), /data-action="play-from"/); assert.match(app.html(), /data-square="i9"[^>]*disabled/);
});

test('a game can start from a chosen position, on the side of the learner, and be played again', () => {
  const state = CC.fresh(); state.games = [reviewedGame()];
  const app = appHarness(state, '#replay/g1'); app.click('replay-next'); app.run("mode='local'");
  const [, value] = app.html().match(/data-action="play-from" data-value="([^"]+)"/); assert.match(value, /^b\|.* b$/);
  app.click('play-from', value); app.run("location.hash='#play';render()");
  assert.match(app.html(), /Ván bắt đầu từ thế này/); assert.match(app.html(), /Đỏ · đi sau/); assert.match(app.html(), /<option value="b" selected>Đen · đi trước/);
  app.send('new-game-form', { color: 'w', time: '0+0', engine: 'local' });
  const game = app.stored().games.at(-1); assert.equal(game.initialFen, value.slice(2)); assert.deepEqual([game.title, game.mode, game.player, game.status.over], ['Ván với máy từ một thế cờ', 'bot', 'w', false]);
  assert.equal(app.run('startFrom'), null, 'the next game starts from the usual position');
  app.run("busy=false;state.games.at(-1).status={over:true,winner:'b',reason:'Xin thua'};location.hash='#game/'+state.games.at(-1).id;render()"); assert.match(app.html(), />Chơi lại từ thế này</);
  app.advance(1000); app.click('rematch', game.id); const again = app.stored().games.at(-1);
  assert.notEqual(again.id, game.id); assert.deepEqual([again.initialFen, again.player], [game.initialFen, 'w']);
});

test('pieces are put, moved and taken away freely, and the rules say whether the position can be played', () => {
  const app = appHarness(CC.fresh(), '#setup'), board = () => app.run('setup.board'), play = () => (app.html().match(/data-action="play-from" data-value="([^"]+)"/) || [])[1];
  assert.equal(play(), 'w|' + XQ.START_FEN);
  app.click('setup-open', '4k4/9/9/9/9/9/9/9/9/3K5 w'); assert.equal(board().filter(p => p !== '.').length, 2);
  app.click('setup-tool', 'R'); app.tap('a5'); app.tap('b5'); assert.equal(app.run('setup.tool'), null, 'both Chariots are on the board');
  assert.match(app.html(), /data-value="R" aria-pressed="false" disabled/); assert.equal(play(), 'w|4k4/9/9/9/RR7/9/9/9/9/3K5 w');
  app.tap('b5'); app.tap('e5'); assert.equal(play(), undefined, 'Red to move, but Black is in check already'); assert.match(app.html(), /Bên không đến lượt đang bị chiếu/);
  app.click('setup-turn', 'b'); assert.equal(play(), 'b|4k4/9/9/9/R3R4/9/9/9/9/3K5 b');
  app.click('setup-tool', 'x'); app.tap('d0'); assert.match(app.html(), /mỗi bên cần một Tướng/); assert.equal(play(), undefined);
  app.click('setup-tool', 'K'); app.tap('a9'); assert.match(app.html(), /Tướng và Sĩ phải ở trong cung/);
  app.tap('a9'); app.tap('d0'); assert.ok(play());
  // A finished position is refused too, and nothing of this was saved as a game.
  app.click('setup-open', '4k3R/R8/9/9/9/9/9/9/9/3K5 b'); assert.match(app.html(), /ván đã kết thúc/); assert.equal(play(), undefined);
  assert.equal(app.run('state.games.length'), 0);
  app.click('setup-open', '4k4/9/9/9/9/9/9/9/9/3K4R b'); app.click('play-from', play()); app.run("location.hash='#play';render()"); assert.match(app.html(), /Ván bắt đầu từ thế này/);
  app.send('new-game-form', { color: 'b', time: '0+0', engine: 'local' }); assert.equal(app.stored().games[0].initialFen, '4k4/9/9/9/9/9/9/9/9/3K4R b');
  app.run("location.hash='#setup';render()"); assert.match(app.html(), /Ván đang diễn ra/); const before = JSON.stringify(board()); app.tap('e9'); app.tap('e8'); assert.equal(JSON.stringify(board()), before);
});

test('a game uses the clock the learner typed, within limits, or else the one from the list', () => {
  for (const [fields, clock] of [[{}, [300000, 3000]], [{ minutes: '', increment: '9' }, [300000, 3000]], [{ minutes: '7', increment: '4' }, [420000, 4000]], [{ minutes: '0', increment: '5' }, [0, 5000]], [{ minutes: '999', increment: '-3' }, [3600000, 0]]]) {
    const app = appHarness(CC.fresh(), '#play'); app.send('new-game-form', { color: 'w', time: '300+3', engine: 'local', ...fields });
    const g = app.stored().games[0]; assert.deepEqual([g.clock.initial, g.clock.increment, g.clock.enabled], [...clock, clock[0] > 0]);
  }
});

test('the volume changes how loud a sound is, and no sound is made when sounds are off', () => {
  const app = appHarness(CC.fresh(), '#home'); app.run("var peaks=[];window.AudioContext=class{constructor(){this.currentTime=0;this.state='running'}createOscillator(){return{frequency:{setValueAtTime(){}},connect(){},start(){},stop(){}}}createGain(){return{gain:{setValueAtTime(){},exponentialRampToValueAtTime(v){peaks.push(v)}},connect(){}}}}");
  const peak = volume => { app.run(`peaks=[];prefs=CC.preferences({sound:true,volume:'${volume}'});playSound('move')`); return app.run('Math.max(...peaks)'); };
  assert.ok(peak('low') < peak('normal') && peak('normal') < peak('high')); assert.equal(peak('normal'), .06);
  app.run("peaks=[];prefs=CC.preferences({sound:false,volume:'high'});playSound('move')"); assert.equal(app.run('peaks.length'), 0);
});

test('a pasted position is checked first, and never helps in an online game', () => {
  const app = appHarness(CC.fresh(), '#play');
  app.send('position-form', { fen: 'abc' }); assert.match(app.text('position-feedback'), /FEN/); assert.equal(app.run('startFrom'), null);
  app.send('position-form', { fen: '4k3R/R8/9/9/9/9/9/9/9/3K5 b' }); assert.match(app.text('position-feedback'), /ván đã kết thúc/); assert.equal(app.run('startFrom'), null);
  app.send('position-form', { fen: CC.shareFen(reviewedGame().fen) }); assert.match(app.html(), /Ván bắt đầu từ thế này/);
  app.run('window.CCOnline={isLive:()=>true}'); app.send('new-game-form', { color: 'b', time: '0+0', engine: 'local' }); assert.equal(app.stored()?.games?.length ?? 0, 0);
  app.run('window.CCOnline={isLive:()=>false}'); app.send('new-game-form', { color: 'b', time: '0+0', engine: 'local' }); assert.equal(app.stored().games.length, 1);
});

test('games from a chosen position do not move the bot level', () => {
  const won = (i, fen) => ({ id: 'g' + i, mode: 'bot', engineChoice: 'server', level: 2, player: 'w', createdAt: 1000 + i, initialFen: fen, fen, moves: [], clock: { enabled: false }, status: { over: true, winner: 'w', reason: 'Chiếu hết' } });
  for (const [fen, level] of [[XQ.START_FEN, 3], ['4k4/9/9/9/9/9/9/9/9/3K4R w', 2]]) {
    const state = CC.fresh(); state.games = [...Array(10)].map((_, i) => won(i, fen)); const app = appHarness(state, '#play'); assert.equal(app.run('prefs.botLevel'), level, fen);
  }
});

test('a record with one wrong move can be opened up to that move', () => {
  const app = appHarness(CC.fresh(), '#play'), form = { fen: '', moves: '1. P2-5 M8.7 2. M2.3 B9.5', reviewSide: 'b', completeRecord: 'on' };
  app.send('import-form', form); assert.match(app.text('import-feedback'), /Nửa nước 4/); assert.match(app.part('import-part'), /Chỉ mở 3 nửa nước đầu/); assert.equal(app.run('state.games.length'), 0);
  app.send('import-form', { ...form, moves: 'xyz' }); assert.equal(app.part('import-part'), '', 'nothing could be read');
  const { completeRecord, ...running } = form; app.send('import-form', running); assert.equal(app.part('import-part'), '', 'a game that may still be running is not opened');
  app.send('import-form', form); app.click('import-keep'); const game = app.stored().games[0];
  assert.deepEqual([game.moves.map(m => m.move), game.player, game.mode, game.status.reason], [['h2e2', 'h9g7', 'h0g2'], 'b', 'import', 'Đã nhập phần đọc được để học']);
});

test('moves are numbered as in the record when Black starts', () => {
  const app = appHarness(CC.fresh(), '#home');
  assert.deepEqual(app.run(`[XQ.START_FEN,XQ.START_FEN.replace(' w',' b')].map(initialFen=>[0,1,2,3].map(ply=>moveNumber({initialFen},ply)).join())`).join(' '), '1,1,2,2 1,2,2,3');
});

test('a fresh direct learn route displays an empty state without dereferencing a missing session', () => {
  const app = appHarness(CC.fresh());
  assert.ok(app.html().includes('Chọn một hình cờ để bắt đầu'));
  assert.equal(app.html().includes('ANSWER_SPOILER'), false);
});

let failed = 0;
for (const { name, fn } of tests) {
  try { fn(); console.log('PASS ' + name); } catch (error) { failed++; console.error('FAIL ' + name + '\n' + error.stack); }
}
console.log((tests.length - failed) + '/' + tests.length + ' experience tests passed');
process.exitCode = failed ? 1 : 0;
