/* Cờ Chill V6 multi-decision practice. Rules validate every transition.
 * This is a deterministic learning workflow, not an engine or text grader.
 * Browser: CCLine. Node: require('./line-practice.js'). All state functions
 * return new values; callers persist the session in the current account.
 */
(function (root, factory) {
  'use strict';
  const api = factory(typeof module !== 'undefined' && module.exports ? require('./xiangqi.js') : root.XQ);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CCLine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (XQ) {
  'use strict';
  const DAY = 86400000;
  // Same review rule as basic exercises (learning.js schedule): each independent
  // completion in a row moves the next review to 1, 2, 7, 14, then 30 days; an
  // assisted completion resets the streak and comes back after 2 days.
  // A transparent trial rule, not a validated memory model.
  const INTERVALS = [1, 2, 7, 14, 30];
  const copy = value => JSON.parse(JSON.stringify(value));
  const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const id = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,159}$/.test(value) && !['constructor', 'prototype', '__proto__'].includes(value);
  function time(value) {
    const result = value === undefined ? Date.now() : typeof value === 'string' ? Date.parse(value) : value;
    if (!Number.isFinite(result) || result < Date.UTC(2000, 0, 1) || result > Date.UTC(2100, 0, 1)) throw new Error('Thời điểm lưu không hợp lệ.');
    return result;
  }
  const iso = value => new Date(time(value)).toISOString();
  const answers = value => [0, 1, 2].map(i => typeof value?.[i] === 'string' ? value[i].slice(0, 1500) : '');
  const reflected = value => answers(value).every(a => a.trim().length > 0);
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  // Rough piece values for the "win material" objective (same table as tools/import_curriculum_xlsx.py).
  // They only check that the learner ends the line with more material than at the start; not an evaluation.
  const VALUES = Object.freeze({ r: 9, c: 4.5, h: 4, a: 2, e: 2, p: 1, k: 0 });
  function material(pos, side) {
    let total = 0;
    for (const piece of pos.board) if (piece !== '.') total += (XQ.side(piece) === side ? 1 : -1) * VALUES[piece.toLowerCase()];
    return total;
  }
  const mated = (pos, learner) => pos.status().over && pos.status().winner === learner && pos.inCheck();
  const objectiveOf = exercise => exercise.objective === undefined ? 'mate' : exercise.objective;
  const textField = value => value === undefined || (typeof value === 'string' && value.length <= 2000);
  // A frozen exercise (the curriculum is deep-frozen) cannot change after it passed once, so syncing
  // many saved attempts does not replay the same tree again and again.
  const validated = typeof WeakSet === 'function' ? new WeakSet() : null;
  function validate(exercise) {
    if (validated && plain(exercise) && validated.has(exercise)) return true;
    assert(plain(exercise) && exercise.format === 'line-v1' && id(exercise.id) && Number.isInteger(exercise.version) && exercise.version > 0, 'Định dạng bài nhiều lượt chưa hợp lệ.');
    // Exercises without an objective are the original checkmate exercises.
    const objective = exercise.objective === undefined ? 'mate' : exercise.objective;
    assert(objective === 'mate' || objective === 'material', 'Mục tiêu bài nhiều lượt chưa hợp lệ.');
    assert(plain(exercise.nodes) && id(exercise.root) && Object.prototype.hasOwnProperty.call(exercise.nodes, exercise.root), 'Thiếu vị trí bắt đầu.');
    const nodeIds = Object.keys(exercise.nodes);
    assert(nodeIds.length > 0 && nodeIds.length <= 256 && nodeIds.every(id), 'Số vị trí hoặc mã vị trí không hợp lệ.');
    const rootPos = XQ.Position.fromFen(exercise.fen);
    assert(['w', 'b'].includes(exercise.learner) && rootPos.turn === exercise.learner, 'Sai bên đi của người học.');
    const visited = new Set(), visiting = new Set();
    function walk(nodeId, expectedFen, depth) {
      assert(depth <= 20 && !visiting.has(nodeId), 'Bài có vòng lặp hoặc vượt giới hạn bước.');
      const node = exercise.nodes[nodeId];
      assert(plain(node) && node.id === nodeId, 'Thiếu vị trí trong bài.');
      const pos = XQ.Position.fromFen(node.fen);
      assert(pos.fen() === expectedFen && pos.turn === exercise.learner, 'Nhánh không khớp thế cờ.');
      if (visited.has(nodeId)) return;
      visiting.add(nodeId);
      assert(Array.isArray(node.choices) && node.choices.length > 0 && node.choices.length <= 90, 'Vị trí cần ít nhất một phương án đã duyệt.');
      const legal = pos.legalMoves(), seenMoves = new Set();
      assert(Array.isArray(node.rejectedMoves || []), 'Danh sách nước chưa đạt không hợp lệ.');
      assert(textField(node.watchOut), 'Ghi chú của vị trí không hợp lệ.');
      for (const edge of node.choices) {
        assert(plain(edge) && legal.includes(edge.move) && !seenMoves.has(edge.move), 'Phương án trùng hoặc sai luật.');
        assert(textField(edge.reason) && textField(edge.note), 'Ghi chú của vị trí không hợp lệ.');
        seenMoves.add(edge.move);
        let next = pos.play(edge.move);
        if (exercise.proof?.method === 'exhaustive-checking-mate') assert(next.inCheck(), 'Bài chiếu liên tục có nước không chiếu.');
        if (edge.next === null) {
          assert(edge.reply === null, 'Điểm kết thúc chưa phải chiếu hết.');
          if (objective === 'mate') assert(mated(next, exercise.learner), 'Điểm kết thúc chưa phải chiếu hết.');
          else assert(mated(next, exercise.learner) || (!next.status().over && material(next, exercise.learner) > material(rootPos, exercise.learner)), 'Điểm kết thúc chưa hơn quân so với thế đầu.');
        } else {
          assert(id(edge.next) && next.legalMoves().includes(edge.reply), 'Nước đáp hoặc nhánh tiếp theo không hợp lệ.');
          next = next.play(edge.reply);
          walk(edge.next, next.fen(), depth + 1);
        }
      }
      for (const rejected of node.rejectedMoves || []) assert(legal.includes(rejected) && !seenMoves.has(rejected), 'Nước chưa đạt phải hợp lệ và không trùng đáp án.');
      visiting.delete(nodeId); visited.add(nodeId);
    }
    walk(exercise.root, rootPos.fen(), 0);
    assert(visited.size === nodeIds.length, 'Bài có vị trí rời không sử dụng.');
    if (validated && Object.isFrozen(exercise) && Object.isFrozen(exercise.nodes)) validated.add(exercise);
    return true;
  }
  function create(exercise, options = {}) {
    validate(exercise);
    const now = time(options.now);
    return { kind: 'line-v1', id: 'line:' + exercise.id + ':' + now, exerciseId: exercise.id, version: exercise.version,
      stage: 'reflect', nodeId: exercise.root, answers: ['', '', ''], firstAnswers: null, firstCandidate: null,
      candidate: null, history: [], attempts: [], failureCount: 0, assisted: false, solved: false,
      seenExplanation: false, startedAt: iso(now), updatedAt: iso(now), completedAt: null, dueAt: null,
      pendingReviewAt: null, pendingVerification: null, related: options.related === true,
      firstExposure: options.firstExposure === true, source: 'authored-line-practice' };
  }
  // Help at the decision on the board has two steps (hints.js has their words): where to look, then which piece. The piece
  // is half an answer, so it waits for the three questions. `hints` keeps how far each decision was opened; it is there only
  // when help was used, and then the attempt counts as assisted.
  const HINT_STEPS = 2;
  const hintsIn = (value, most = HINT_STEPS) => Number.isInteger(value) && value > 0 ? Math.min(most, value) : 0;
  const hintLevel = session => hintsIn(session.hints?.[session.nodeId]);
  const hintsOpened = session => Object.values(session.hints || {}).reduce((sum, level) => sum + hintsIn(level), 0);
  function hint(exercise, session, options = {}) {
    checkSession(exercise, session);
    const level = hintLevel(session) + 1;
    assert(['reflect', 'practice', 'awaiting_verification'].includes(session.stage) && level <= HINT_STEPS, 'Gợi ý chỉ mở khi đang làm bài.');
    assert(level === 1 || reflected(session.firstAnswers || session.answers), 'Trả lời đủ ba câu để mở gợi ý 2.');
    const next = copy(session);
    next.hints = { ...next.hints, [next.nodeId]: level }; next.assisted = true; next.updatedAt = iso(options.now);
    return next;
  }
  function checkSession(exercise, session) {
    assert(plain(session) && session.kind === 'line-v1' && session.exerciseId === exercise.id && session.version === exercise.version, 'Bài đã đổi phiên bản hoặc nháp không khớp.');
    assert(plain(exercise.nodes[session.nodeId]) && Array.isArray(session.history), 'Vị trí đang học không hợp lệ.');
  }
  function currentPosition(exercise, session) {
    checkSession(exercise, session);
    if (session.solved && session.history.length) {
      let pos = XQ.Position.fromFen(exercise.fen);
      for (const entry of session.history) { pos = pos.play(entry.move); if (entry.reply) pos = pos.play(entry.reply); }
      return pos;
    }
    return XQ.Position.fromFen(exercise.nodes[session.nodeId].fen);
  }
  // A move that misses the goal: one more failure; the third returns to the start and parks the
  // exercise until the next day. Mutates next and returns the outcome.
  function fail(exercise, next, now) {
    next.failureCount += 1; next.assisted = true;
    if (next.failureCount >= 3) {
      next.stage = 'parked'; next.lastAttemptHistory = next.history.slice();
      next.history = []; next.nodeId = exercise.root; next.candidate = null;
      next.pendingReviewAt = iso(now + DAY); next.solved = false;
      return 'parked';
    }
    next.stage = next.history.length ? 'practice' : 'reflect';
    return 'retry';
  }
  function submit(exercise, session, options = {}) {
    checkSession(exercise, session);
    assert(['reflect', 'practice', 'awaiting_verification'].includes(session.stage), 'Hãy tiếp tục bài trước khi gửi nước.');
    const now = time(options.now);
    assert(now >= time(session.updatedAt), 'Không thể gửi nước trước thời điểm lưu gần nhất.');
    const next = copy(session), node = exercise.nodes[next.nodeId], move = options.move || next.candidate;
    if (!next.history.length && !next.firstAnswers && options.answers) next.answers = answers(options.answers);
    if (!reflected(next.firstAnswers || next.answers) || typeof move !== 'string') return { session: next, outcome: 'incomplete' };
    const pos = XQ.Position.fromFen(node.fen);
    if (!pos.legalMoves().includes(move)) return { session: next, outcome: 'illegal' };
    if (!next.firstAnswers) { next.firstAnswers = answers(next.answers); next.firstCandidate = move; }
    next.candidate = move; next.updatedAt = iso(now); next.pendingVerification = null;
    const edge = node.choices.find(choice => choice.move === move);
    // Last decision of a checkmate exercise: a move that does not mate at once cannot reach the goal
    // in the moves left. The rules prove it, so it counts like a rejected move (owner decision
    // 05/12/2026). Any other move outside the tree waits for verification.
    const notMate = !edge && objectiveOf(exercise) === 'mate' && node.remaining === 1 && !mated(pos.play(move), exercise.learner);
    if (!edge && !notMate && !(node.rejectedMoves || []).includes(move)) {
      next.stage = 'awaiting_verification';
      next.pendingVerification = { nodeId: node.id, move, at: iso(now) };
      return { session: next, outcome: 'pending_verification' };
    }
    next.attempts.push({ nodeId: node.id, move, at: iso(now), accepted: !!edge });
    next.attempts = next.attempts.slice(-200);
    if (!edge) return { session: next, outcome: fail(exercise, next, now), ...(notMate ? { reason: 'not_mate' } : {}) };
    next.history.push({ nodeId: node.id, move, reply: edge.reply, at: iso(now) });
    next.candidate = null;
    if (edge.next === null) {
      next.solved = true; next.stage = 'explain'; next.seenExplanation = true;
    } else { next.nodeId = edge.next; next.stage = 'practice'; }
    return { session: next, outcome: next.solved ? 'solved' : 'advanced', playerMove: move, opponentMove: edge.reply };
  }
  // Pikafish evidence for the move waiting for verification (owner decision 05/12/2026,
  // docs/PROJECT.md §2). analysis: the server engine's result for this node with selected = the
  // waiting move, already checked by CoChillEngine.validate. Scores are from the learner's side;
  // a mate score counts the learner's moves. A learning rule, not a proof: whatever is unclear
  // stays 'unsure' and is never marked wrong. Pikafish's own best move is not returned.
  const GOOD_LOSS = 80, BAD_LOSS = 200, CLEAR_EDGE = 300, MIN_DEPTH = 8;
  function judge(exercise, session, analysis) {
    checkSession(exercise, session);
    const pending = session.pendingVerification, node = exercise.nodes[session.nodeId];
    assert(session.stage === 'awaiting_verification' && plain(pending) && pending.nodeId === node.id, 'Không có nước nào đang chờ kiểm chứng.');
    const move = pending.move, verdict = (kind, reason, reply = null) => ({ verdict: kind, reason, move, reply });
    const best = analysis?.candidates?.[0], selected = analysis?.selected;
    if (!plain(analysis) || analysis.fallback !== false || !plain(best) || !plain(selected) || selected.move !== move) return verdict('unsure', 'no_evidence');
    // A search stopped by its time limit often reports a bound: the true score is at least (lowerbound)
    // or at most (upperbound) the number. A bound is used only in the direction that keeps the verdict true.
    const atLeast = line => !line.bound || line.bound === 'exact' || line.bound === 'lowerbound';
    const atMost = line => !line.bound || line.bound === 'exact' || line.bound === 'upperbound';
    const deep = line => Number.isInteger(line.depth) && line.depth >= MIN_DEPTH;
    const reply = Array.isArray(selected.pv) && typeof selected.pv[1] === 'string' ? selected.pv[1] : null;
    const mateIn = line => line.score_type === 'mate' ? line.score : null;
    if (mateIn(selected) !== null && mateIn(selected) <= 0) return atMost(selected) ? verdict('bad', 'mated', reply) : verdict('unsure', 'no_evidence');
    if (objectiveOf(exercise) === 'mate') {
      if (mateIn(selected) !== null) return mateIn(selected) <= node.remaining && atLeast(selected) ? verdict('good', 'mate') : verdict('unsure', 'slower_mate');
      // No mate after this move: conclusive only when the engine finds this exercise's mate from the
      // same position and searched deep enough to have seen a mate in the moves left.
      const found = mateIn(best) !== null && mateIn(best) > 0 && mateIn(best) <= node.remaining && atLeast(best);
      return found && selected.score_type === 'cp' && atMost(selected) && selected.depth >= 2 * node.remaining + 2 ? verdict('bad', 'escaped', reply) : verdict('unsure', 'no_evidence');
    }
    if (mateIn(selected) !== null) return atLeast(selected) ? verdict('good', 'mate') : verdict('unsure', 'no_evidence');
    if (best.move === move) return verdict('good', 'close');  // the engine's own first choice
    if (!deep(best) || !deep(selected) || selected.score_type !== 'cp') return verdict('unsure', 'no_evidence');
    if (mateIn(best) !== null) return mateIn(best) > 0 && atLeast(best) && atMost(selected) && selected.score < CLEAR_EDGE ? verdict('bad', 'worse', reply) : verdict('unsure', 'no_evidence');
    const loss = best.score - selected.score;
    if (loss <= GOOD_LOSS && atMost(best) && atLeast(selected)) return verdict('good', 'close');
    return loss > BAD_LOSS && atLeast(best) && atMost(selected) ? verdict('bad', 'worse', reply) : verdict('unsure', 'no_evidence');
  }
  // Applies a judge() verdict to the waiting move: good = no failure, choose again (the explanation
  // follows the author's line); bad = one failure, like a rejected move; unsure = still waiting.
  function settle(exercise, session, result, options = {}) {
    checkSession(exercise, session);
    const pending = session.pendingVerification;
    assert(session.stage === 'awaiting_verification' && plain(pending) && pending.nodeId === session.nodeId && plain(result) && result.move === pending.move, 'Không có nước nào đang chờ kiểm chứng.');
    const now = time(options.now);
    assert(now >= time(session.updatedAt), 'Không thể gửi nước trước thời điểm lưu gần nhất.');
    const next = copy(session);
    if (result.verdict !== 'good' && result.verdict !== 'bad') return { session: next, outcome: 'pending_verification' };
    next.updatedAt = iso(now); next.pendingVerification = null;
    if (result.verdict === 'good') {
      next.stage = next.history.length ? 'practice' : 'reflect'; next.candidate = null;
      return { session: next, outcome: 'engine_good' };
    }
    next.attempts.push({ nodeId: next.nodeId, move: result.move, at: iso(now), accepted: false });
    next.attempts = next.attempts.slice(-200);
    return { session: next, outcome: fail(exercise, next, now) === 'parked' ? 'parked' : 'engine_bad' };
  }
  function restore(exercise, raw, options = {}) {
    try {
      validate(exercise); checkSession(exercise, raw);
      assert(id(raw.id) && ['reflect', 'practice', 'awaiting_verification', 'explain', 'parked', 'finished'].includes(raw.stage), 'Trạng thái nháp không hợp lệ.');
      const now = time(options.now), started = time(raw.startedAt), updated = time(raw.updatedAt);
      assert(started <= updated && updated <= now + 300000, 'Thời điểm nháp không hợp lệ.');
      const result = create(exercise, { now: started, related: raw.related, firstExposure: raw.firstExposure });
      result.id = raw.id; result.answers = answers(raw.answers);
      result.firstAnswers = reflected(raw.firstAnswers) ? answers(raw.firstAnswers) : null;
      result.firstCandidate = typeof raw.firstCandidate === 'string' && XQ.Position.fromFen(exercise.fen).legalMoves().includes(raw.firstCandidate) ? raw.firstCandidate : null;
      result.assisted = raw.assisted === true;
      result.failureCount = Math.min(3, Math.max(0, Number.isInteger(raw.failureCount) ? raw.failureCount : 0));
      let nid = exercise.root, previousTime = started, terminal = false;
      assert(raw.history.length <= 20, 'Nháp quá dài.');
      for (const entry of raw.history) {
        assert(!terminal && plain(entry) && entry.nodeId === nid && reflected(result.firstAnswers), 'Lịch sử nhánh không hợp lệ.');
        const node = exercise.nodes[nid], edge = node.choices.find(x => x.move === entry.move);
        const at = time(entry.at);
        assert(edge && edge.reply === entry.reply && at >= previousTime && at <= updated, 'Nước hoặc thời điểm lưu không hợp lệ.');
        result.history.push({ nodeId: nid, move: edge.move, reply: edge.reply, at: iso(at) });
        previousTime = at; terminal = edge.next === null;
        if (!terminal) nid = edge.next;
      }
      assert(raw.nodeId === nid, 'Checkpoint không khớp lịch sử.');
      result.nodeId = nid; result.solved = terminal; result.updatedAt = iso(updated);
      result.stage = terminal ? 'explain' : result.history.length ? 'practice' : 'reflect';
      result.seenExplanation = raw.seenExplanation === true || terminal;
      if (result.seenExplanation && !terminal) result.assisted = true;
      result.candidate = XQ.Position.fromFen(exercise.nodes[nid].fen).legalMoves().includes(raw.candidate) ? raw.candidate : null;
      result.attempts = (Array.isArray(raw.attempts) ? raw.attempts : []).slice(-200).filter(a => plain(a) && exercise.nodes[a.nodeId] && typeof a.move === 'string' && typeof a.accepted === 'boolean').map(a => ({ nodeId: a.nodeId, move: a.move, accepted: a.accepted, at: iso(time(a.at)) }));
      const hints = Object.entries(plain(raw.hints) ? raw.hints : {}).filter(([node, level]) => Object.prototype.hasOwnProperty.call(exercise.nodes, node) && hintsIn(level)).map(([node, level]) => [node, hintsIn(level)]);
      if (hints.length) result.hints = Object.fromEntries(hints);
      if (hints.length || result.failureCount || result.attempts.some(a => !a.accepted)) result.assisted = true;
      if (raw.stage === 'parked') {
        assert(!terminal && !result.history.length && nid === exercise.root && result.failureCount === 3, 'Nháp học tiếp không hợp lệ.');
        result.stage = 'parked'; result.pendingReviewAt = iso(time(raw.pendingReviewAt));
        assert(time(result.pendingReviewAt) >= updated, 'Lịch học tiếp không hợp lệ.');
      } else if (raw.stage === 'awaiting_verification') {
        assert(!terminal && raw.pendingVerification?.nodeId === nid && result.candidate && raw.pendingVerification.move === result.candidate, 'Yêu cầu kiểm chứng không hợp lệ.');
        result.stage = 'awaiting_verification'; result.pendingVerification = { nodeId: nid, move: result.candidate, at: iso(updated) };
      } else if (raw.stage === 'explain' && result.seenExplanation) result.stage = 'explain';
      if (raw.stage === 'finished') {
        assert(terminal && reflected(result.firstAnswers) && time(raw.completedAt) >= previousTime && time(raw.completedAt) <= now + 300000, 'Lượt hoàn thành không hợp lệ.');
        result.completedAt = iso(raw.completedAt); result.dueAt = iso(time(result.completedAt) + (result.assisted ? 2 : 1) * DAY); result.stage = 'finished';
      }
      return result;
    } catch { return null; }
  }
  function reveal(exercise, session, options = {}) {
    checkSession(exercise, session);
    assert(session.stage !== 'parked' && session.stage !== 'finished', 'Hãy mở lại lượt học trước.');
    assert(reflected(session.firstAnswers || session.answers) || options.assisted === true, 'Hãy tự quan sát trước lời giải.');
    const next = copy(session); next.stage = 'explain'; next.seenExplanation = true;
    if (!next.solved) next.assisted = true;
    return next;
  }
  function retry(exercise, session, options = {}) {
    checkSession(exercise, session);
    assert(['explain', 'finished'].includes(session.stage), 'Thử lại mở sau lời giải.');
    const next = create(exercise, { now: options.now, related: session.related });
    next.answers = answers(session.firstAnswers || session.answers); next.firstAnswers = reflected(next.answers) ? next.answers.slice() : null;
    next.firstCandidate = session.firstCandidate; next.assisted = true; next.seenExplanation = true;
    next.stage = next.firstAnswers ? 'practice' : 'reflect';
    return next;
  }
  function resumeParked(exercise, session, options = {}) {
    checkSession(exercise, session); assert(session.stage === 'parked', 'Không có hình chờ học tiếp.');
    const next = create(exercise, { now: options.now, related: session.related });
    next.answers = answers(session.firstAnswers || session.answers); next.firstAnswers = reflected(next.answers) ? next.answers.slice() : null;
    next.firstCandidate = session.firstCandidate; next.assisted = true;
    return next;
  }
  // previous: earlier completed attempts (any exercise); only this exercise's,
  // finished before now, count toward the streak.
  function schedule(exercise, previous, assisted, now) {
    let streak = 0;
    (Array.isArray(previous) ? previous : [])
      .filter(a => plain(a) && a.puzzleId === exercise.id && a.version === exercise.version && a.success === true && Date.parse(a.completedAt) < now)
      .sort((a, b) => Date.parse(a.completedAt) - Date.parse(b.completedAt))
      .forEach(a => { streak = a.assisted ? 0 : Math.min(INTERVALS.length, streak + 1); });
    const successStreak = assisted ? 0 : Math.min(INTERVALS.length, streak + 1);
    return { successStreak, intervalDays: assisted ? 2 : INTERVALS[successStreak - 1] };
  }
  function finish(exercise, session, options = {}) {
    checkSession(exercise, session);
    if (session.stage === 'finished') return { session, attempt: null };
    assert(session.stage === 'explain' && session.solved && reflected(session.firstAnswers), 'Cần hoàn thành chuỗi nước và xem giải thích trước.');
    const now = time(options.now); assert(now >= time(session.updatedAt), 'Thời điểm hoàn thành quá sớm.');
    const next = copy(session); next.stage = 'finished'; next.completedAt = iso(now); next.updatedAt = iso(now);
    const plan = schedule(exercise, options.previous, next.assisted, now);
    next.dueAt = iso(now + plan.intervalDays * DAY);
    const hints = hintsOpened(next);
    return { session: next, attempt: { id: next.id, puzzleId: exercise.id, version: exercise.version, skill: exercise.skill,
      familyId: exercise.familyId, startedAt: next.startedAt, completedAt: next.completedAt, dueAt: next.dueAt,
      answers: answers(next.firstAnswers), candidate: next.firstCandidate, success: true, assisted: next.assisted, ...(hints ? { hints } : {}),
      firstExposure: next.firstExposure && !next.assisted, learnerDecisions: next.history.length, source: next.source,
      intervalDays: plan.intervalDays, successStreak: plan.successStreak,
      finalNodeId: next.nodeId, history: copy(next.history),
      verification: exercise.proof?.method || 'authored-line', reasoningGraded: false } };
  }
  function sanitizeAttempt(exercise, raw, options = {}) {
    if (!plain(raw) || raw.puzzleId !== exercise.id || raw.version !== exercise.version || raw.success !== true || !Array.isArray(raw.history)) return null;
    const hints = hintsIn(raw.hints, HINT_STEPS * raw.history.length), assisted = raw.assisted === true || hints > 0;
    const restored = restore(exercise, {kind:'line-v1',id:raw.id,exerciseId:raw.puzzleId,version:raw.version,stage:'finished',nodeId:raw.finalNodeId,
      history:raw.history,answers:raw.answers,firstAnswers:raw.answers,firstCandidate:raw.candidate,assisted,firstExposure:raw.firstExposure,
      startedAt:raw.startedAt,updatedAt:raw.completedAt,completedAt:raw.completedAt,seenExplanation:true,failureCount:assisted?1:0,attempts:[]},options);
    if (!restored) return null;
    const pending = {...restored,stage:'explain',completedAt:null,dueAt:null};
    return {...finish(exercise,pending,{now:restored.completedAt,previous:options.previous}).attempt,...(hints?{hints}:{})};
  }
  return Object.freeze({ DAY, INTERVALS: INTERVALS.slice(), VALUES, material, validate, create, currentPosition, hint, hintLevel, hintsOpened, submit, judge, settle, restore, reveal, retry, resumeParked, finish, sanitizeAttempt });
});
