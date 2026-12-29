'use strict';
// Today's exercise and the mistakes that come back (web/next-practice.js): the choice of the day must hold all day, and
// a mistake must be counted under the same name that its explanation gives it.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const XQ = require('../web/xiangqi.js');
const Steps = require('../web/lesson-steps.js');
const Engine = require('../web/engine-client.js');
const Review = require('../web/local-review.js');
const Practice = require('../web/next-practice.js');
const Beginner = require('../web/beginner-ui.js');
const C = require('../web/curriculum.js');
const basics = new Function(fs.readFileSync(path.join(__dirname, '../web/fixtures.js'), 'utf8') + ';return FIXTURES;')();
const lines = C.exercises.filter(e => C.isReleased(e));
const tests = []; const test = (name, fn) => tests.push({name, fn});
const at = text => Date.parse(text + '+07:00');   // a clock in Vietnam
const pick = (options = {}) => Practice.daily({now:at('2026-12-29T19:00:00'), basics, lines, ...options});

test('the exercise of the day stays the same from midnight to midnight in Vietnam, and changes over the days', () => {
  assert.equal(pick({now:at('2026-12-29T00:00:00')}).item.id, pick({now:at('2026-12-29T23:59:59')}).item.id);
  for (const level of ['new', 'beginner', 'intermediate']) {
    const seen = Array.from({length:12}, (_, i) => pick({level, now:at('2026-12-01T09:00:00') + i * 86400000}).item.id);
    assert.ok(new Set(seen).size >= 5, level + ' ' + seen);
  }
});
test('newcomers get basic exercises, players get multi-move ones, the hard ones come last', () => {
  assert.equal(pick({level:'new'}).type, 'basic'); assert.equal(pick({level:'beginner'}).type, 'basic');
  const strong = pick({level:'intermediate'}); assert.deepEqual([strong.type, strong.item.difficulty], ['line', 'intermediate']);
  const old = '2026-12-01T03:00:00.000Z', records = Object.fromEntries(basics.map(p => [p.id, {completedAt:old, attempts:[{completedAt:old}]}]));
  const next = pick({records}); assert.deepEqual([next.type, next.item.difficulty], ['line', 'intermediate']);
  const lineAttempts = lines.filter(e => e.difficulty === 'intermediate').map(e => ({puzzleId:e.id, success:true, completedAt:old}));
  assert.equal(pick({records, lineAttempts}).item.difficulty, 'advanced');
  assert.equal(pick({records, lineAttempts:lines.map(e => ({puzzleId:e.id, success:true, completedAt:old}))}), null, 'nothing new is left');
});
test('finishing it, or finishing or gaining other exercises today, does not change the choice', () => {
  const first = pick(), now = new Date(at('2026-12-29T18:00:00')).toISOString(), done = id => ({[id]:{completedAt:now, attempts:[{completedAt:now}]}});
  assert.equal(first.done, false);
  const after = pick({records:done(first.item.id)}); assert.deepEqual([after.item.id, after.done], [first.item.id, true]);
  const other = basics.find(p => p.id !== first.item.id), still = pick({records:done(other.id)}); assert.deepEqual([still.item.id, still.done], [first.item.id, false]);
  assert.equal(pick({basics:basics.filter(p => p.id !== other.id)}).item.id, first.item.id);
  // Practiced again today, but first finished last week: it is review now, so it is not the exercise of the day.
  const again = pick({records:{[first.item.id]:{completedAt:now, attempts:[{completedAt:'2026-12-20T03:00:00.000Z'}, {completedAt:now}]}}});
  assert.notEqual(again.item.id, first.item.id);
});
test('an attempt that failed or has no date never counts as done', () => {
  const first = pick({level:'intermediate'}), id = first.item.id;
  for (const attempt of [{puzzleId:id, success:false, completedAt:'2026-12-01T03:00:00.000Z'}, {puzzleId:id, success:true, completedAt:null}, null]) {
    const now = pick({level:'intermediate', lineAttempts:[attempt]}); assert.deepEqual([now.item.id, now.done], [id, false]);
  }
});

// A moment as app.js saves it, from the on-device review of one move.
function moment(fen, move) {
  const raw = Engine.device(XQ.Position.fromFen(fen), move, Review.analyze), best = raw.candidates[0], mistake = Engine.mistake(best, raw.selected, {flag:1});
  return mistake && {fen, solution:best.move, alternatives:[], how:'…', ...mistake, played:{move, pv:raw.selected.pv}, pv:best.pv};
}
test('a mistake is counted under the name its explanation gives it', () => {
  const said = p => { const text = Steps.moment(p).flatMap(step => step.text).join(' '); return p.kind !== 'loss' ? p.kind : text.includes('Bạn mất') ? 'lost' : text.includes('bỏ lỡ cơ hội ăn') ? 'missed' : 'position'; };
  const seen = new Set(), check = p => { assert.equal(Steps.theme(p), said(p), p.fen + ' ' + p.played.move); seen.add(Steps.theme(p)); };
  check(moment(Beginner.DEMO.fen, Beginner.DEMO.played[0]));
  // Every legal move of a few positions with something to win, to lose or to miss.
  for (const fen of ['3k5/4r4/9/9/4P4/9/9/1C7/9/5K3 w', '3k5/9/4h4/9/4P4/9/9/r3C4/9/5K3 w', '3aka3/5R3/5R3/9/9/9/9/9/9/3K5 w', basics[0].fen, basics[5].fen]) {
    for (const move of XQ.Position.fromFen(fen).legalMoves()) { const p = moment(fen, move); if (p) check(p); }
  }
  for (const theme of ['lost', 'missed', 'missed_mate']) assert.ok(seen.has(theme), theme + ' is among the examples');
  assert.equal(Steps.theme({kind:'loss', fen:'3k5/9/4h4/9/4P4/9/9/r3C4/9/5K3 w', solution:'e2e7', played:{move:'e2d2', pv:['e2d2']}, pv:['e2d2']}), 'position');
});
const game = (day, themes, extra = {}) => ({id:'g' + day, mode:'bot', createdAt:`2026-12-${String(day).padStart(2, '0')}T10:00:00.000Z`, status:{over:true}, moments:themes.map(theme => ({theme})), analysis:{fallback:true}, ...extra});
const count = games => Practice.patterns(games, p => p.theme);
test('one column per reviewed game, oldest first, the most frequent mistake on top', () => {
  const found = count([game(9, ['lost', 'lost']), game(7, ['missed']), game(8, ['lost', 'allowed_mate'])]);
  assert.deepEqual(found.games.map(g => g.id), ['g7', 'g8', 'g9']);
  assert.deepEqual(found.rows.map(row => [row.key, row.count, row.games]), [['lost', 2, [false, true, true]], ['allowed_mate', 1, [false, true, false]], ['missed', 1, [true, false, false]]]);
  assert.equal(found.top.key, 'lost'); assert.equal(found.mixed, false);
});
test('a mistake comes back only from the second game on, and a vague one is never the thing to practice', () => {
  assert.equal(count([game(1, ['lost', 'lost', 'lost']), game(2, [])]).top, null);
  assert.equal(count([game(1, ['position']), game(2, ['position'])]).top, null);
  assert.equal(count([game(1, ['position', 'missed']), game(2, ['position', 'missed']), game(3, ['position'])]).top.key, 'missed');
});
test('left out: running games, games without a review, two people on one device, and all but the latest ten', () => {
  const found = count([game(1, ['lost'], {status:{over:false}}), game(2, ['lost'], {moments:null}), game(3, ['lost'], {mode:'local'}), ...Array.from({length:12}, (_, i) => game(i + 5, ['lost']))]);
  assert.deepEqual([found.games.length, found.games[0].id, found.rows[0].count], [10, 'g7', 10]);
  assert.equal(count([game(1, []), game(2, [], {analysis:{fallback:false}})]).mixed, true);
  assert.doesNotThrow(() => Practice.patterns([game(1, []), {...game(2, []), moments:[{kind:'loss', fen:'broken'}, {}]}]));
});

test('games on this device save their date as a number and online games as a text: both are put in order', () => {
  const number = (day, themes) => game(day, themes, {createdAt:Date.parse(game(day, []).createdAt)});
  assert.deepEqual(count([game(4, ['lost'], {mode:'online'}), number(6, []), number(5, ['lost']), game(3, [])]).games.map(g => g.id), ['g3', 'g4', 'g5', 'g6']);
});

const iso = text => new Date(at(text)).toISOString(), tried = (text, extra) => ({completedAt:iso(text), success:true, assisted:false, ...extra});
const now = at('2026-12-31T20:00:00');   // a Thursday; its week is 28/12 to 03/01
const inWeek = (saved, back = 0, clock = now) => Practice.week(saved, {now:clock, back, theme:p => p.theme});
test('a week runs from Monday to Sunday in Vietnam and counts what was finished', () => {
  const saved = {
    records:{a:{attempts:[tried('2026-12-27T23:59:00'), tried('2026-12-28T00:00:00'), tried('2026-12-28T09:00:00', {success:false})]}, b:{attempts:[tried('2026-12-30T09:00:00', {assisted:true}), {completedAt:'broken'}, null]}, c:null},
    lineAttempts:[{puzzleId:'x', ...tried('2026-12-30T10:00:00')}, {puzzleId:'y', ...tried('2026-12-30T11:00:00', {success:false})}, null],
    games:[game(20, ['lost'], {analysis:{at:at('2026-12-29T21:00:00')}}), game(29, [], {moments:null}), game(30, [], {mode:'import', analysis:undefined}), game(30, ['lost'], {id:'running', status:{over:false}})]
  };
  const w = inWeek(saved), {practiced, alone, played, reviewed, days, goal, oldest} = w;
  assert.deepEqual({practiced, alone, played, reviewed, days, goal, oldest}, {practiced:4, alone:2, played:1, reviewed:2, days:3, goal:{practice:3, review:2, met:true}, oldest:2});
  assert.deepEqual([w.top.key, w.top.count], ['lost', 1]);
  const last = inWeek(saved, 1); assert.deepEqual([last.practiced, last.played, last.reviewed, last.goal.met, last.from], [1, 0, 0, false, w.from - 7]);
  assert.equal(inWeek(saved, 2).played, 1, 'the game was played a week before it was reviewed');
  assert.equal(inWeek(saved, 0, at('2027-01-03T23:59:00')).from, w.from); assert.equal(inWeek(saved, 0, at('2027-01-04T00:00:00')).from, w.from + 7);
});
test('three exercises or one reviewed game reach the goal; the same exercise again on one day does not count twice', () => {
  const goal = (attempts, games = []) => inWeek({records:{a:{attempts}}, games}).goal;
  assert.deepEqual(goal([tried('2026-12-29T09:00:00'), tried('2026-12-29T10:00:00'), tried('2026-12-30T09:00:00')]), {practice:2, review:0, met:false});
  assert.equal(goal([28, 29, 30].map(day => tried(`2026-12-${day}T09:00:00`))).met, true);
  assert.equal(goal([], [game(29, [])]).met, true); assert.equal(goal([], [game(29, [], {moments:null})]).met, false);
});
test('days in a row: today may still be empty, a day without learning ends it, playing alone is not learning', () => {
  const run = (...days) => Practice.streak({records:{a:{attempts:days.map(day => tried(`2026-12-${day}T23:30:00`))}}}, at('2026-12-31T08:00:00'));
  assert.equal(run('28', '29', '30'), 3); assert.equal(run('27', '29', '30'), 2); assert.equal(run('28', '29'), 0); assert.equal(run('30', '30'), 1); assert.equal(run('29', '30', '31'), 3);
  assert.equal(Practice.streak({records:{a:{attempts:[tried('2027-01-01T09:00:00')]}}}, now), 0, 'a date after today is left out');
  assert.equal(Practice.streak({games:[game(30, [], {moments:null})]}, now), 0); assert.equal(Practice.streak({games:[game(30, [])]}, now), 1);
  for (const nothing of [null, {}, {records:{}, games:[], lineAttempts:[]}]) { assert.equal(Practice.streak(nothing, now), 0); assert.deepEqual([inWeek(nothing).days, inWeek(nothing).oldest], [0, 0]); }
});

let failed = 0;
for (const {name, fn} of tests) { try { fn(); console.log('PASS ' + name); } catch (error) { failed++; console.error('FAIL ' + name + '\n' + error.stack); } }
console.log(`${tests.length - failed}/${tests.length} next-practice tests passed`);
process.exitCode = failed ? 1 : 0;
