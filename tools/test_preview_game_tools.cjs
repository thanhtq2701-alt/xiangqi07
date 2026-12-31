'use strict';
const assert = require('node:assert/strict');
const XQ = require('../web/xiangqi.js');
const CC = require('../web/game-tools.js');
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
function pos(pieces, turn = 'w') {
  const board = Array(90).fill('.');
  for (const [square, piece] of Object.entries(pieces)) board[XQ.index(square)] = piece;
  return XQ.Position.fromFen(new XQ.Position(board, turn).fen());
}
function rotate(p) {
  return new XQ.Position(p.board.slice().reverse().map(piece => piece === '.' ? '.' : XQ.side(piece) === 'w' ? piece.toLowerCase() : piece.toUpperCase()), XQ.other(p.turn));
}
const mirroredMove = move => XQ.square(89 - XQ.index(move.slice(0, 2))) + XQ.square(89 - XQ.index(move.slice(2)));
const start = XQ.Position.fromFen(XQ.START_FEN);

test('a copied position uses the letters and fields of other programs, and this app reads it back unchanged', () => {
  assert.equal(CC.shareFen(XQ.START_FEN), 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1');
  const black = start.play('h2e2').fen(); assert.match(CC.shareFen(black), / b - - 0 1$/); assert.equal(XQ.Position.fromFen(CC.shareFen(black)).fen(), black);
});
test('Vietnamese notation uses moving-side files and movement directions for all seven pieces', () => {
  const samples = [
    [pos({ d0: 'K', f9: 'k' }), 'd0d1', 'Tg6.1'],
    [pos({ e0: 'K', f9: 'k', d0: 'A' }), 'd0e1', 'S6.5'],
    [pos({ d0: 'K', f9: 'k', c0: 'E' }), 'c0e2', 'V7.5'],
    [pos({ d0: 'K', f9: 'k', a2: 'R' }), 'a2a7', 'X9.5'],
    [pos({ d0: 'K', f9: 'k', b0: 'H' }), 'b0c2', 'M8.7'],
    [start, 'h2e2', 'P2-5'],
    [start, 'a3a4', 'B9.1']
  ];
  for (const [p, move, expected] of samples) {
    assert.equal(CC.notateMove(p, move), expected);
    assert.equal(CC.parseNotation(p, expected), move);
    assert.equal(CC.notateMove(rotate(p), mirroredMove(move)), expected);
    assert.equal(CC.parseNotation(rotate(p), expected), mirroredMove(move));
  }
  const p = start.play('h2e2');
  assert.equal(CC.notateMove(p, 'b9c7'), 'M2.3');
  assert.equal(CC.notateMove(start.play('h2e2').play('b9c7'), 'e2h2'), 'P5-2');
  assert.equal(CC.notateMove(pos({ d0: 'K', f9: 'k', b2: 'H' }), 'b2a0'), 'M8/9');
});

test('every legal move round-trips across deterministic real game positions, both sides and every piece', () => {
  let p = start, random = 1729, count = 0;
  const covered = new Set();
  for (let i = 0; i < 100; i++) {
    const moves = p.legalMoves();
    if (!moves.length) { p = start; continue; }
    const texts = moves.map(move => CC.notateMove(p, move));
    assert.equal(new Set(texts).size, texts.length, 'canonical notation must identify a unique legal move');
    for (let j = 0; j < moves.length; j++) {
      assert.equal(CC.parseNotation(p, texts[j]), moves[j]);
      assert.equal(CC.illegalMoveReason(p, moves[j]), '');
      covered.add(p.board[XQ.index(moves[j].slice(0, 2))]); count++;
    }
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    p = p.play(moves[random % moves.length]);
  }
  assert.equal(covered.size, 14, [...covered].join(''));
  console.log('  round-trip validated ' + count + ' legal moves, all 14 side/piece combinations');
});

test('two pieces on one file use t/s from the moving side, parsing rejects ambiguous source file', () => {
  const p = pos({ d0: 'K', f9: 'k', a2: 'R', a5: 'R' });
  assert.equal(CC.notateMove(p, 'a5b5'), 'Xt-8');
  assert.equal(CC.notateMove(p, 'a2b2'), 'Xs-8');
  assert.equal(CC.notateMove(p, 'a5a6'), 'Xt.1');
  assert.equal(CC.notateMove(p, 'a2a1'), 'Xs/1');
  assert.equal(CC.parseNotation(p, 'Xt-8'), 'a5b5');
  assert.equal(CC.parseNotation(p, 'xs-8'), 'a2b2');
  assert.throws(() => CC.parseNotation(p, 'X9-8'), /chưa rõ/);
  // X9/1 could only be the rear Chariot here, but standard notation still requires t/s.
  assert.throws(() => CC.parseNotation(p, 'X9/1'), /chưa rõ/);
  assert.equal(CC.notateMove(rotate(p), mirroredMove('a5b5')), 'Xt-8');
});

function roundTrips(p) {
  const moves = p.legalMoves(), texts = moves.map(move => CC.notateMove(p, move));
  assert.equal(new Set(texts).size, texts.length, texts.join(' '));
  moves.forEach((move, i) => assert.equal(CC.parseNotation(p, texts[i]), move));
}

test('three pawns on one file are t/g/s; stacks on two files add the file number', () => {
  const three = pos({ d0: 'K', f9: 'k', c5: 'P', c6: 'P', c7: 'P' });
  assert.equal(CC.notateMove(three, 'c7c8'), 'Bt.1');
  assert.equal(CC.notateMove(three, 'c6b6'), 'Bg-8');
  assert.equal(CC.notateMove(three, 'c5b5'), 'Bs-8');
  assert.equal(CC.notateMove(rotate(three), mirroredMove('c7c8')), 'Bt.1');
  const twoFiles = pos({ d0: 'K', f9: 'k', a5: 'P', a6: 'P', c5: 'P', c6: 'P', c7: 'P' });
  assert.equal(CC.notateMove(twoFiles, 'a6b6'), 'B9t-8');
  assert.equal(CC.notateMove(twoFiles, 'a5b5'), 'B9s-8');
  assert.equal(CC.notateMove(twoFiles, 'c6b6'), 'B7g-8');
  assert.equal(CC.parseNotation(twoFiles, 'b7g-8'), 'c6b6');
  for (const p of [three, twoFiles, rotate(three), rotate(twoFiles)]) roundTrips(p);
});

test('four or five pawns on one file are numbered from the front and never collide with a lone pawn', () => {
  const four = pos({ d0: 'K', f9: 'k', c5: 'P', c6: 'P', c7: 'P', c8: 'P', a5: 'P' });
  assert.equal(CC.notateMove(four, 'c8b8'), 'B1-8');
  assert.equal(CC.notateMove(four, 'c6b6'), 'B3-8');
  assert.equal(CC.notateMove(four, 'a5a6'), 'B9.1');
  const five = pos({ d0: 'K', f9: 'k', c5: 'P', c6: 'P', c7: 'P', c8: 'P', c9: 'P' });
  assert.equal(CC.notateMove(five, 'c9b9'), 'B1-8');
  assert.equal(CC.notateMove(five, 'c5b5'), 'B5-8');
  // A lone pawn on file 2 reads B2-3, so the stack keeps its file number instead of B2-8.
  const collision = pos({ d0: 'K', f9: 'k', c5: 'P', c6: 'P', c7: 'P', c8: 'P', h5: 'P' });
  assert.equal(CC.notateMove(collision, 'c7b7'), 'B72-8');
  assert.equal(CC.notateMove(collision, 'h5g5'), 'B2-3');
  assert.deepEqual(CC.parseGameNotation(collision, 'B72-8').moves, ['c7b7']);
  for (const p of [four, five, collision, rotate(four), rotate(collision)]) roundTrips(p);
});

test('only standard notation is accepted: no machine coordinates, words or T for the Elephant', () => {
  const elephant = pos({ d0: 'K', f9: 'k', c0: 'E' });
  assert.equal(CC.parseNotation(elephant, 'v7.5'), 'c0e2');
  assert.equal(CC.parseNotation(start, 'x9.1'), 'a0a1');
  assert.equal(CC.parseNotation(start, 'TG5.1'), 'e0e1');
  for (const text of ['T7.5', 't7.5']) assert.throws(() => CC.parseNotation(elephant, text), /Tượng ghi là V/);
  for (const text of ['a3a4', 'A3A4', 'P2 bình 5', 'b9 tiến 1', 'P2+5', 'X trước.1', '']) {
    assert.throws(() => CC.parseNotation(start, text), /Không có nước/, text);
  }
  assert.throws(() => CC.notateMove(start, 'a3a5'), /đúng một ô/);
});

test('game import parses numbered standard notation atomically', () => {
  const result = CC.parseGameNotation(XQ.START_FEN, '1. P2-5 M2.3\n2) M8.7 b3.1');
  assert.deepEqual(result.moves, ['h2e2', 'b9c7', 'b0c2', 'c6c5']);
  assert.equal(result.positions.length, 5);
  assert.deepEqual(CC.parseGameNotation(XQ.START_FEN, '').moves, []);
  assert.throws(() => CC.parseGameNotation(XQ.START_FEN, 'P2-5 M2.3 B9.5'), /Nửa nước 3/);
  assert.throws(() => CC.parseGameNotation(XQ.START_FEN, 'P2-5 M2.3', 1), /giới hạn 1/);
  assert.throws(() => CC.parseGameNotation(XQ.START_FEN, 'P2-5 garbage'), /Không đọc được/);
  // The moves before the mistake come with the message: an unreadable word, an illegal move, a record that is too long.
  for (const [text, limit] of [['P2-5 M8.7 garbage', 200], ['P2-5 M8.7 B9.5', 200], ['P2-5 M8.7 M2.3', 2]]) {
    assert.throws(() => CC.parseGameNotation(XQ.START_FEN, text, limit), error => { assert.deepEqual(error.moves, ['h2e2', 'h9g7'], text); return true; });
  }
  assert.throws(() => CC.parseGameNotation(XQ.START_FEN, 'P2-5 h9g7'), /Không đọc được biên bản ở nửa nước 2/);
  assert.throws(() => CC.parseGameNotation(XQ.START_FEN, 'P2-5 M2 tiến 3'), /Không đọc được/);
  // The owner's sample record used V for the Elephant and lower-case letters.
  assert.deepEqual(CC.parseGameNotation(XQ.START_FEN, 'v3.5').moves, ['g0e2']);
  assert.equal(start.fen(), XQ.START_FEN);
});

test('review text saved with machine coordinates is shown in standard notation', () => {
  const saved = text => CC.notateSavedText(XQ.START_FEN, text);
  assert.equal(saved('Trong ván bạn đi Pháo h2 → e2. Xem lại.'), 'Trong ván bạn đi P2-5. Xem lại.');
  assert.equal(saved('Pháo h2 → e2; sau đó Mã b9 → c7'), 'P2-5; sau đó M2.3');
  assert.equal(saved('Pháo b2 → b9 ăn Mã'), 'P8.7');
  assert.equal(saved('Xe a0 → a9'), 'Xe');
  assert.equal(saved('Không có nước nào'), 'Không có nước nào');
  assert.equal(CC.notateSavedText('hỏng', 'Xe a0 → a1'), 'Xe');
  assert.equal(CC.notateSavedText(XQ.START_FEN, undefined), undefined);
});

test('paired move history keeps red left, black right even for black-to-move imports', () => {
  const rows = CC.pairMoveHistory(XQ.START_FEN, ['h2e2', { move: 'b9c7' }, 'h0g2']);
  assert.equal(rows.length, 2); assert.equal(rows[0].red.notation, 'P2-5');
  assert.equal(rows[0].black.notation, 'M2.3'); assert.equal(rows[1].black, null);
  assert.equal(rows[1].number, 2); assert.equal(rows[1].red.ply, 2);
  const blackStart = start.play('h2e2');
  const blackRows = CC.pairMoveHistory(blackStart, ['b9c7', 'h0g2']);
  assert.equal(blackRows[0].red, null); assert.equal(blackRows[0].black.notation, 'M2.3');
  assert.equal(blackRows[1].number, 2); assert.equal(blackRows[1].red.notation, 'M2.3');
});

test('illegal reasons describe only rule violations, including blockers and movement', () => {
  assert.match(CC.illegalMoveReason(start, 'a4a5'), /không có quân/);
  assert.match(CC.illegalMoveReason(start, 'a6a5'), /Chưa đến lượt/);
  assert.match(CC.illegalMoveReason(start, 'a0b0'), /cùng bên/);
  assert.match(CC.illegalMoveReason(start, 'b0d1'), /cản chân/);
  assert.match(CC.illegalMoveReason(start, 'a0a4'), /quân cản/);
  assert.match(CC.illegalMoveReason(start, 'b2b7'), /0 quân ngòi/);
  assert.match(CC.illegalMoveReason(start, 'b2b8'), /không được nhảy/);
  assert.match(CC.illegalMoveReason(start, 'a3a2'), /đi lùi/);
  assert.match(CC.illegalMoveReason(start, 'a3b3'), /chưa qua sông/);
  assert.match(CC.illegalMoveReason(start, 'z0z1'), /không hợp lệ/);
  assert.equal(CC.illegalMoveReason(start, 'b2b9'), '');
  const eye = pos({ d0: 'K', f9: 'k', c0: 'E', d1: 'R' });
  assert.match(CC.illegalMoveReason(eye, 'c0e2'), /cản mắt/);
  const river = pos({ d0: 'K', f9: 'k', c4: 'E' });
  assert.match(CC.illegalMoveReason(river, 'c4e6'), /qua sông/);
  assert.match(CC.illegalMoveReason(pos({ d0: 'K', f9: 'k' }), 'd0c0'), /trong cung/);
  assert.match(CC.illegalMoveReason(pos({ e0: 'K', f9: 'k', d0: 'A' }), 'd0d1'), /chéo một ô/);
});

test('moving a blocker cannot expose either facing generals or self-check', () => {
  const facing = pos({ e0: 'K', e9: 'k', e4: 'H' });
  assert.match(CC.illegalMoveReason(facing, 'e4f6'), /hai Tướng đối mặt/);
  const pin = pos({ e0: 'K', d9: 'k', e9: 'r', e4: 'R' });
  assert.match(CC.illegalMoveReason(pin, 'e4f4'), /bị chiếu/);
  assert.equal(CC.illegalMoveReason(pin, 'e4e9'), '');
});

// ---- A position that keeps coming back ----
// The server decides online rooms by the same rules; tools/check_browser_rules.py compares the two.
const seenTimes = (times, [p, cycle]) => CC.repetitionStatus(p, Array(times - 1).fill(cycle.split(' ')).flat());
const turned = ([p, cycle]) => [rotate(p), cycle.split(' ').map(mirroredMove).join(' ')];
const both = (example, expected) => { const other = {w:'b', b:'w'}; return [[example, expected], [turned(example), other[expected] || expected]]; };
const fen = text => XQ.Position.fromFen(text);
const KINGS = [pos({ d0: 'K', f9: 'k' }), 'd0d1 f9f8 d1d0 f8f9'], CHECKS = [pos({ f0: 'K', e9: 'k', d8: 'R' }), 'd8e8 e9d9 e8d8 d9e9'], HORSES = [start, 'b0a2 b9a7 a2b0 a7b9'];
const BOTH_CHECK = [fen('6H2/5P3/4kc3/9/9/4h4/6C2/4C4/5K3/4R1R2 b'), 'e4f6 e2f2 f6e4 f2e2'];
// Black steps between two files with the Cannon; the Red Chariot follows and attacks it each time.
const CHASE = [pos({ d0: 'K', f9: 'k', a1: 'R', a5: 'c' }, 'b'), 'a5b5 a1b1 b5a5 b1a1'], BOTH_CHASE = [fen('2ck5/9/9/9/3H3r1/9/9/7R1/9/4K4 w'), 'h2h0 h5h3 h0h2 h3h5'];

test('nothing is decided before the fourth time; the third time is announced', () => {
  for (const [example, next] of [[KINGS, /là hòa\.$/], [HORSES, /là hòa\.$/], [BOTH_CHECK, /là hòa\.$/], [CHECKS, /^Đỏ đang chiếu ở mọi nước .* là thua\.$/], [CHASE, /^Đỏ đe dọa .*Cờ Chill không tự xử\.$/], [BOTH_CHASE, /^Cả hai bên đe dọa /]]) {
    for (const times of [2, 3, 4, 5]) {
      const told = seenTimes(times, example); assert.equal(told.occurrences, times);
      if (times < 4) { assert.deepEqual([told.over, told.winner, told.needsVerification, told.code, told.pattern], [false, null, false, times < 3 ? 'none' : 'repetition-warning', undefined]); }
      else assert.notEqual(told.code, 'repetition-warning');
      if (times < 3) assert.equal(told.reason, ''); else assert.ok(told.reason.includes(`đã xuất hiện ${times} lần`), told.reason);
      if (times === 3) assert.match(told.reason, next);
    }
  }
});
test('the side that gives check with every move loses, whatever the other side does', () => {
  const second = [fen('3k5/4P4/8C/9/3r5/1p7/3c5/C8/5p3/3K5 b'), 'd3e3 a2d2 e3d3 d2a2'], threat = [fen('9/3k5/9/5CR1r/8r/4h4/9/9/5K3/9 b'), 'e4d2 f1f2 d2e4 f2f1'];   // the other side checks every second move; it threatens a piece
  for (const [example, winner] of [...both(CHECKS, 'b'), ...both(second, 'w'), ...both(threat, 'w')]) {
    const told = seenTimes(4, example), loser = winner === 'w' ? 'Đen' : 'Đỏ';
    assert.deepEqual([told.over, told.winner, told.needsVerification, told.code, told.reason], [true, winner, false, 'perpetual-check', `${loser} thua: chiếu ở mọi nước và thế cờ này đã xuất hiện 4 lần.`]);
  }
});
test('it is a draw when both sides check, or when nobody keeps checking or chasing one piece', () => {
  const pause = [CHECKS[0], CHECKS[1] + ' d8d7 e9e8 d7d8 e8e9'];                                  // one move without a check
  const mixed = [fen('9/5k3/9/9/7h1/9/6R2/9/4K4/9 w'), 'e1e2 h5f4 e2e1 f4h5'];                    // check and threat in turn
  const victims = [start, 'h2g2 f9e8 g2h2 e8f9'];                                                 // each threat is against another piece
  for (const [example] of [KINGS, HORSES, BOTH_CHECK, pause, mixed, victims].flatMap(one => both(one))) {
    const told = seenTimes(4, example), how = [BOTH_CHECK[1], turned(BOTH_CHECK)[1]].includes(example[1]) ? 'hai bên cùng chiếu ở mọi nước.' : 'không bên nào chiếu hay đuổi cùng một quân ở mọi nước.';
    assert.deepEqual([told.over, told.winner, told.needsVerification, told.code], [true, null, false, 'quiet-repetition'], example[1]); assert.ok(told.reason.startsWith('Hòa: thế cờ này đã xuất hiện ') && told.reason.endsWith(how), told.reason);
  }
});
test('a side that threatens one and the same piece with every move is only suspected of a perpetual chase', () => {
  for (const [example, chaser] of [...both(CHASE, 'w'), ...both(BOTH_CHASE, null)]) {
    const told = seenTimes(4, example); assert.deepEqual([told.over, told.winner, told.needsVerification, told.code, told.chaser], [false, null, true, chaser ? 'perpetual-chase-review' : 'mutual-chase-review', chaser]);
    assert.match(told.reason, chaser === 'w' ? /^Đỏ đe dọa bắt cùng một quân/ : chaser ? /^Đen đe dọa bắt cùng một quân/ : /^Cả hai bên đe dọa bắt cùng một quân/); assert.doesNotMatch(told.reason, /thua|thắng|hòa/);
  }
  const told = seenTimes(4, CHASE); assert.deepEqual(told.pattern, { w: Array(6).fill('threat'), b: Array(6).fill('idle') }); assert.deepEqual(told.targets, { w: ['c'], b: [] });
});
test('a position is the board and the side to move, and only the moves between its occurrences count', () => {
  const p = pos({ d0: 'K', f9: 'k', a4: 'R', i5: 'r' }), red = 'a4b4 i5h5 b4c4 h5i5 c4a4'.split(' '), black = 'i5h5 a4b4 h5g5 b4a4 g5i5'.split(' ');   // each round ends on the same board with the other side to move
  const told = CC.repetitionStatus(p, [...red, ...black, ...red]); assert.deepEqual([told.occurrences, told.code], [2, 'none'], 'the board was there four times');
  const late = pos({ f0: 'K', e9: 'k', a8: 'R', i5: 'p' }), after = CC.repetitionStatus(late, ['a8d8', 'i5i4', ...Array(3).fill(CHECKS[1].split(' ')).flat()]);
  assert.deepEqual([after.code, after.winner], ['perpetual-check', 'b'], 'the first move of Red gave no check, but it is not part of what is repeated');
});

test('capture resets the natural move count; a pawn advance does not', () => {
  assert.equal(CC.repetitionStatus(start, ['a3a4', 'a6a5']).quietPlies, 2);
  assert.equal(CC.repetitionStatus(start, ['a3a4', 'a6a5', 'a4a5']).quietPlies, 0);
  assert.throws(() => CC.repetitionStatus(start, ['a3a5']), /không hợp lệ/);
});

test('100 quiet plies require verification, without fabricating an automatic draw', () => {
  let p = start, random = 9842;
  const history = [], occurrences = new Map([[p.fen(), 1]]);
  for (let i = 0; i < 100; i++) {
    const options = p.legalMoves().filter(move => {
      if (p.board[XQ.index(move.slice(2))] !== '.') return false;
      const after = p.afterUnchecked(move);
      return !after.inCheck() && (occurrences.get(after.fen()) || 0) < 2;
    });
    assert.ok(options.length, 'deterministic quiet fixture must have a legal continuation');
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    const move = options[random % options.length];
    history.push(move); p = p.play(move); occurrences.set(p.fen(), (occurrences.get(p.fen()) || 0) + 1);
  }
  const before = CC.repetitionStatus(start, history.slice(0, 99));
  assert.equal(before.quietPlies, 99); assert.equal(before.needsVerification, false);
  const result = CC.repetitionStatus(start, history);
  assert.equal(result.quietPlies, 100); assert.equal(result.code, 'natural-movecount-review');
  assert.equal(result.over, false); assert.equal(result.winner, null); assert.equal(result.needsVerification, true);
  // A position that comes back a third time is told first.
  const quiet = q => q.legalMoves().filter(move => q.board[XQ.index(move.slice(2))] === '.'), back = move => move.slice(2) + move.slice(0, 2);
  const cycle = quiet(p).flatMap(a => quiet(p.play(a)).map(b => [a, b, back(a), back(b)])).find(moves => { try { return CC.repetitionStatus(p, moves).occurrences === 2; } catch { return false; } });
  const twice = CC.repetitionStatus(start, [...history, ...cycle, ...cycle]); assert.equal(twice.quietPlies, 108); assert.equal(twice.code, 'repetition-warning'); assert.match(twice.reason, /đã xuất hiện 3 lần/);
});

let failures = 0;
for (const { name, fn } of tests) {
  try { fn(); console.log('PASS ' + name); } catch (error) { failures++; console.error('FAIL ' + name + '\n' + error.stack); }
}
console.log((tests.length - failures) + '/' + tests.length + ' game-tools tests passed');
process.exitCode = failures ? 1 : 0;
