/* Vietnamese notation and conservative game adjudication for Cờ Chill.
 * Legal moves always come from XQ; notation cannot invent a legal move.
 * This is not a complete tournament arbiter. See docs/PROJECT.md (Luật và ký phổ).
 */
(function (root, factory) {
  'use strict';
  const rules = typeof module !== 'undefined' && module.exports ? require('./xiangqi.js') : root.XQ;
  const api = factory(rules);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CC = Object.assign(root.CC || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (XQ) {
  'use strict';
  const CODES = Object.freeze({ k: 'Tg', a: 'S', e: 'V', r: 'X', h: 'M', c: 'P', p: 'B' });
  const position = value => typeof value === 'string' ? XQ.Position.fromFen(value) : value;
  const file = (index, side) => side === 'w' ? 9 - index % 9 : index % 9 + 1;

  function parts(pos, move) {
    const [src, dst] = XQ.parseMove(move), piece = pos.board[src], kind = piece.toLowerCase(), side = XQ.side(piece);
    const sy = Math.floor(src / 9), dy = Math.floor(dst / 9), from = file(src, side), to = file(dst, side);
    const direction = sy === dy ? '-' : ((side === 'w' ? dy < sy : dy > sy) ? '.' : '/');
    const end = direction === '-' || 'aeh'.includes(kind) ? to : Math.abs(dy - sy);
    const peers = [];
    pos.board.forEach((p, i) => { if (p === piece && i % 9 === src % 9) peers.push(i); });
    peers.sort((a, b) => side === 'w' ? a - b : b - a);
    const ordinal = peers.indexOf(src), code = CODES[kind];
    if (!code) throw new Error('Ô xuất phát không có quân cờ.');
    let head = code + from;
    if (peers.length > 1) {
      const duplicateFiles = new Set();
      pos.board.forEach((p, i) => {
        if (p === piece && pos.board.some((q, j) => j !== i && q === p && j % 9 === i % 9)) duplicateFiles.add(i % 9);
      });
      // Owner's convention (2026-11-04): counted from the moving side. Two on a file are t/s,
      // three are t/g/s, four or five are numbered from the front. A file number goes first
      // when two files both have stacks.
      if (peers.length >= 4) {
        // A lone pawn on file 2 would also read B2.1, so a colliding stack keeps its file: B92.1.
        const collides = pos.board.some((p, i) => p === piece && i % 9 !== src % 9 && file(i, side) <= peers.length);
        head = code + (collides ? from : '') + (ordinal + 1);
      } else {
        const label = peers.length === 2 ? 'ts'[ordinal] : 'tgs'[ordinal];
        head = code + (duplicateFiles.size > 1 ? from : '') + label;
      }
    }
    return { src, dst, code, from, direction, end, head, peers, ordinal };
  }

  function notateMove(value, move) {
    const pos = position(value);
    if (!pos.legalMoves().includes(move)) throw new Error(illegalMoveReason(pos, move));
    const p = parts(pos, move);
    return p.head + p.direction + p.end;
  }

  // The same notation for a point a piece attacks, also when going there is no move of the game: the General is never
  // captured. It names what was drawn (answer-arrows.js) and proves nothing about the rules.
  function notateReach(value, move) {
    const p = parts(position(value), move);
    return p.head + p.direction + p.end;
  }

  function parseNotation(value, text) {
    const pos = position(value), input = String(text || '').trim().toLowerCase();
    let unclear = false;
    for (const move of pos.legalMoves()) {
      const p = parts(pos, move);
      if ((p.head + p.direction + p.end).toLowerCase() === input) return move;
      if (p.peers.length > 1 && (p.code + p.from + p.direction + p.end).toLowerCase() === input) unclear = true;
    }
    if (unclear) throw new Error('Ký pháp chưa rõ quân nào: hai quân cùng cột phải ghi t (trước) hoặc s (sau), ví dụ Xt.1.');
    throw new Error('Không có nước hợp lệ khớp ký pháp này. Ví dụ P2-5, M8.7, Xt.1. Tượng ghi là V.');
  }

  // Reviews saved before 2026-11-04 store moves as "Xe a2 → a7 ăn Pháo". Replay them from the
  // saved position so stored text never shows machine coordinates.
  const SAVED_MOVE = /(Tướng|Sĩ|Tượng|Xe|Pháo|Mã|Tốt) ([a-i]\d) → ([a-i]\d)(?: ăn (?:Tướng|Sĩ|Tượng|Xe|Pháo|Mã|Tốt))?/g;
  function notateSavedText(fen, text) {
    if (typeof text !== 'string' || !text.includes('→')) return text;
    let pos = null;
    try { pos = position(fen); } catch { pos = null; }
    return text.replace(SAVED_MOVE, (whole, name, from, to) => {
      try {
        const notation = notateMove(pos, from + to);
        pos = pos.play(from + to);
        return notation;
      } catch { pos = null; return name; }
    });
  }

  function parseGameNotation(initialFen, text, maxPlies = 200) {
    if (typeof text !== 'string' || text.length > 20000) throw new Error('Biên bản quá dài hoặc không hợp lệ.');
    const bound = Math.max(1, Math.min(2000, Number.isInteger(maxPlies) ? maxPlies : 200));
    // Strip only numbered-list prefixes. A dot inside a move is an advance.
    let remaining = text.toLowerCase().replace(/(^|[\s,;|])\d+\s*[.)](?:\.\.)?/g, '$1').trim();
    let pos = position(initialFen), moves = [], positions = [pos.fen()];
    // What was read before the mistake goes along with the message, so the learner can keep it.
    const fail = message => { throw Object.assign(new Error(message), { moves: moves.slice() }); };
    const token = /^(?:tg|[svxmpb])[1-9]{0,2}[tsg]?[.\/-][1-9](?=$|[\s,;|])/;
    while (remaining) {
      const match = remaining.match(token);
      if (!match) fail('Không đọc được biên bản ở nửa nước ' + (moves.length + 1) + '. Chỉ nhận ký pháp chuẩn, ví dụ P2-5, M8.7, Xt.1; Tượng ghi là V. Chưa hỗ trợ chú thích xen trong ván.');
      if (moves.length >= bound) fail('Biên bản nhập giới hạn ' + bound + ' nửa nước.');
      let move;
      try { move = parseNotation(pos, match[0]); } catch (error) { fail('Nửa nước ' + (moves.length + 1) + ': ' + error.message); }
      pos = pos.play(move); moves.push(move); positions.push(pos.fen());
      remaining = remaining.slice(match[0].length).replace(/^[\s,;|]+/, '');
    }
    return { moves, positions };
  }

  function pairMoveHistory(initialFen, history) {
    let pos = position(initialFen), rows = [], number = 1;
    for (let index = 0; index < history.length; index++) {
      const move = typeof history[index] === 'string' ? history[index] : history[index].move;
      if (!rows.length || pos.turn === 'w') rows.push({ number, red: null, black: null });
      const entry = { move, notation: notateMove(pos, move), ply: index, before: pos.fen(), side: pos.turn };
      rows[rows.length - 1][pos.turn === 'w' ? 'red' : 'black'] = entry;
      if (pos.turn === 'b') number++;
      pos = pos.play(move);
    }
    return rows;
  }

  function between(pos, src, dst) {
    const sx = src % 9, sy = Math.floor(src / 9), dx = dst % 9, dy = Math.floor(dst / 9);
    if (sx !== dx && sy !== dy) return null;
    const step = sx === dx ? (dy > sy ? 9 : -9) : (dx > sx ? 1 : -1);
    let count = 0;
    for (let i = src + step; i !== dst; i += step) if (pos.board[i] !== '.') count++;
    return count;
  }

  function illegalMoveReason(value, move) {
    const pos = position(value);
    let src, dst;
    try { [src, dst] = XQ.parseMove(move); } catch { return 'Nước đi không hợp lệ.'; }
    const piece = pos.board[src], target = pos.board[dst];
    if (piece === '.') return 'Ô xuất phát không có quân.';
    if (XQ.side(piece) !== pos.turn) return 'Chưa đến lượt bên có quân này.';
    if (src === dst) return 'Quân cờ cần đi sang một ô khác.';
    if (target !== '.' && XQ.side(piece) === XQ.side(target)) return 'Ô đích đang có quân cùng bên.';
    const sx = src % 9, sy = Math.floor(src / 9), tx = dst % 9, ty = Math.floor(dst / 9);
    const ax = Math.abs(tx - sx), ay = Math.abs(ty - sy), red = pos.turn === 'w', kind = piece.toLowerCase();
    if (kind === 'k' || kind === 'a') {
      if (tx < 3 || tx > 5 || (red ? ty < 7 : ty > 2)) return XQ.NAMES[kind] + ' phải ở trong cung.';
      if (kind === 'k' && ax + ay !== 1) return 'Tướng đi một ô ngang hoặc dọc.';
      if (kind === 'a' && (ax !== 1 || ay !== 1)) return 'Sĩ đi chéo một ô trong cung.';
    } else if (kind === 'e') {
      if (red ? ty < 5 : ty > 4) return 'Tượng không được qua sông.';
      if (ax !== 2 || ay !== 2) return 'Tượng đi chéo hai ô.';
      if (pos.board[(sy + ty) / 2 * 9 + (sx + tx) / 2] !== '.') return 'Tượng bị cản mắt ở giữa đường chéo.';
    } else if (kind === 'h') {
      if (!((ax === 2 && ay === 1) || (ax === 1 && ay === 2))) return 'Mã đi một ô theo một hướng và hai ô theo hướng vuông góc.';
      const leg = (sy + (ay === 2 ? (ty - sy) / 2 : 0)) * 9 + sx + (ax === 2 ? (tx - sx) / 2 : 0);
      if (pos.board[leg] !== '.') return 'Mã bị cản chân bởi một quân đứng sát ở hướng đi dài.';
    } else if (kind === 'r' || kind === 'c') {
      if (ax && ay) return XQ.NAMES[kind] + ' chỉ đi ngang hoặc dọc.';
      const count = between(pos, src, dst);
      if (kind === 'r' && count) return 'Xe không được nhảy qua quân cản.';
      if (kind === 'c' && target === '.' && count) return 'Pháo không ăn quân thì không được nhảy qua quân cản.';
      if (kind === 'c' && target !== '.' && count !== 1) return 'Pháo ăn quân cần đúng một quân ngòi; đường này có ' + count + ' quân ngòi.';
    } else if (kind === 'p') {
      if (red ? ty > sy : ty < sy) return 'Tốt không được đi lùi.';
      if (ax + ay !== 1) return 'Tốt đi đúng một ô mỗi lượt.';
      if (ax && (red ? sy > 4 : sy < 5)) return 'Tốt chưa qua sông chưa được đi ngang.';
    }
    if (target.toLowerCase() === 'k') return 'Không đi nước bắt Tướng trực tiếp; ván kết thúc khi chiếu hết hoặc hết nước hợp lệ.';
    if (!pos.targets(src).includes(dst)) return 'Nước đi không đúng quy tắc di chuyển của quân này.';
    const after = pos.afterUnchecked(move), w = after.board.indexOf('K'), b = after.board.indexOf('k');
    if (w % 9 === b % 9 && between(after, w, b) === 0) return 'Nước này làm hai Tướng đối mặt trên một lộ trống.';
    if (after.inCheck(pos.turn)) return 'Nước này để Tướng của bạn vẫn bị chiếu hoặc tự đưa Tướng vào đường chiếu.';
    return '';
  }

  function gameTimeline(initialFen, history) {
    let pos = position(initialFen), quietPlies = 0;
    const positions = [pos], moves = [];
    for (const entry of history) {
      const move = typeof entry === 'string' ? entry : entry.move;
      const [, dst] = XQ.parseMove(move), capture = pos.board[dst] !== '.';
      const after = pos.play(move);
      quietPlies = capture ? 0 : quietPlies + 1;
      moves.push({ move, side: pos.turn, check: after.inCheck(after.turn), capture });
      positions.push(after); pos = after;
    }
    return { positions, moves, quietPlies };
  }

  // Capture pairs "attacker>target" the side could make if it moved again now.
  function capturePairs(pos, side) {
    const turn = new XQ.Position(pos.board, side), pairs = new Set();
    for (const m of turn.legalMoves()) if (pos.board[XQ.index(m.slice(2))] !== '.') pairs.add(m.slice(0, 2) + '>' + m.slice(2));
    return pairs;
  }

  // Who gives check with every move of a cycle, and who threatens one and the same piece with every move. A move threatens a piece
  // when the moved piece can capture it now, or when another piece gains that capture. Broad on purpose: whether the piece is
  // protected, and the exceptions for Generals and Soldiers, are not looked at, so a perpetual chase is only ever suspected.
  function cycleOf(positions, cycle) {
    const pattern = { w: [], b: [] }, victims = {}, piece = positions[0].board.map((_, i) => i);   // nothing is captured in a cycle
    cycle.forEach(({ move, side, check }, i) => {
      const [src, dst] = XQ.parseMove(move); piece[dst] = piece[src];
      const old = check || capturePairs(positions[i], side), to = move.slice(2) + '>';
      const fresh = check ? [] : [...capturePairs(positions[i + 1], side)].filter(pair => pair.startsWith(to) || !old.has(pair)).map(pair => piece[XQ.index(pair.slice(3))]);
      pattern[side].push(check ? 'check' : fresh.length ? 'threat' : 'idle');
      victims[side] = fresh.filter(one => !victims[side] || victims[side].includes(one));
    });
    const sides = ['w', 'b'];
    return { pattern, checking: sides.filter(side => pattern[side].every(kind => kind === 'check')), chasing: sides.filter(side => victims[side].length),
      targets: { w: victims.w.map(i => positions[0].board[i]), b: victims.b.map(i => positions[0].board[i]) } };
  }

  // The same answers, word for word, as app/repetition.py, which the server uses in online rooms. The sources are in docs/PROJECT.md §3.
  function repetitionStatus(initialFen, history) {
    const { positions, moves, quietPlies } = gameTimeline(initialFen, history), current = positions[positions.length - 1], key = current.fen();
    const matching = positions.flatMap((p, i) => p.fen() === key ? [i] : []), times = matching.length;
    const base = { over: false, winner: null, reason: '', needsVerification: false, code: 'none', occurrences: times, quietPlies };
    const status = current.status();
    if (status.over) return { ...base, ...status, code: 'terminal-position' };
    if (times < 3) return quietPlies < 100 ? base : { ...base, needsVerification: true, code: 'natural-movecount-review',
      reason: 'Mỗi bên đã đi ít nhất 50 nước mà không bên nào bắt quân. Theo luật, một bên có thể xin hòa, nhưng nước chiếu được đếm riêng nên Cờ Chill không tự xử.' };
    const last = times > 3, start = matching[times - (last ? 4 : 3)], { checking, chasing, ...evidence } = cycleOf(positions.slice(start), moves.slice(start));
    const name = side => side === 'w' ? 'Đỏ' : 'Đen', seen = `thế cờ này đã xuất hiện ${times} lần`;
    const say = (code, reason, more) => ({ ...base, ...(last && more), code: last ? code : 'repetition-warning', reason });
    if (checking.length === 1) return say('perpetual-check', name(checking[0]) + (last ? ` thua: chiếu ở mọi nước và ${seen}.` : ` đang chiếu ở mọi nước và ${seen}. Thêm một lần như vậy nữa là thua.`),
      { over: true, winner: XQ.other(checking[0]) });
    if (checking.length || !chasing.length) return say('quiet-repetition', last ? `Hòa: ${seen}, ${checking.length ? 'hai bên cùng chiếu' : 'không bên nào chiếu hay đuổi cùng một quân'} ở mọi nước.`
      : `Thế cờ này đã xuất hiện ${times} lần. Thêm một lần như vậy nữa là hòa.`, { over: true });
    const both = chasing.length > 1;
    return say(both ? 'mutual-chase-review' : 'perpetual-chase-review', `${both ? 'Cả hai bên' : name(chasing[0])} đe dọa bắt cùng một quân ở mọi nước và ${seen}: có thể là đuổi dai. Theo luật, bên đuổi dai phải đổi nước. Luật này có nhiều ngoại lệ nên Cờ Chill không tự xử.`,
      { ...evidence, needsVerification: true, chaser: both ? null : chasing[0] });
  }

  // The position as other Xiangqi programs read it: N for the Horse, B for the Elephant, and the four fields they expect.
  function shareFen(fen) {
    const [board, turn] = XQ.Position.fromFen(fen).fen().split(' '), letters = { h: 'n', H: 'N', e: 'b', E: 'B' };
    return board.replace(/[he]/gi, letter => letters[letter]) + ' ' + turn + ' - - 0 1';
  }

  // A position inside a link, and back: '-' stands where a FEN has '/' or a space, so the link needs no escaping.
  function positionCode(fen) { return XQ.Position.fromFen(fen).fen().split(' ').slice(0, 2).join('/').replace(/\//g, '-'); }
  function positionFrom(code) {
    const parts = String(code || '').split('-');
    if (parts.length !== 11 || !/^[wb]$/.test(parts[10])) throw new Error('Link thế cờ bị thiếu hoặc sai.');
    return XQ.Position.fromFen(parts.slice(0, 10).join('/') + ' ' + parts[10]);
  }

  return Object.freeze({ shareFen, positionCode, positionFrom, notateMove, notateReach, parseNotation, notateSavedText, parseGameNotation, pairMoveHistory, illegalMoveReason, repetitionStatus });
});
