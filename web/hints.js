/* Help in steps while an exercise is still open: first where to look, then which piece, and only then the explanation.
 * Every sentence is worked out by the rules from the position and from the moves that the exercise already carries; nothing
 * here looks for a move of its own. The first step never points at the answer alone: it circles a General, a piece that
 * falls later, or several pieces at once. What was opened is saved by learning.js and line-practice.js. app.js loads this
 * file after the page. */
(function (root, factory) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const api = factory(node ? require('./xiangqi.js') : root.XQ, node ? require('./lesson-steps.js') : root.CCSteps, node ? require('./line-practice.js') : root.CCLine);
  if (node) module.exports = api;
  root.CCHints = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (XQ, Steps, Line) {
  'use strict';
  const NAMES = {k:'Tướng', a:'Sĩ', e:'Tượng', r:'Xe', h:'Mã', c:'Pháo', p:'Tốt'};
  const from = move => move.slice(0, 2), to = move => move.slice(2), once = list => [...new Set(list)];
  const at = (pos, square) => pos.board[XQ.index(square)], name = (pos, square) => NAMES[at(pos, square).toLowerCase()];
  const squares = pos => pos.board.flatMap((piece, i) => piece === '.' ? [] : [XQ.square(i)]), foes = pos => squares(pos).filter(square => XQ.side(at(pos, square)) !== pos.turn);
  const general = (pos, side) => XQ.square(pos.board.indexOf(side === 'w' ? 'K' : 'k')), turned = pos => new XQ.Position(pos.board, XQ.other(pos.turn));
  // The pieces that the side to move can take right now, and the ones that nobody could take back.
  const takes = pos => once(pos.legalMoves().map(to).filter(square => at(pos, square) !== '.'));
  function loose(pos, square) { const board = pos.board.slice(); board[XQ.index(square)] = pos.turn === 'w' ? 'P' : 'p'; return !new XQ.Position(board, XQ.other(pos.turn)).legalMoves().some(move => to(move) === square); }
  // One circle on the piece that has to move, or on the point it goes to, would be the answer.
  const apart = (list, move) => list.length === 1 && [from(move), to(move)].includes(list[0]) ? [] : list;

  const WEIGH = 'Với từng quân, hỏi: ăn xong có bị ăn lại không, và bên nào được hơn?', THREATS = 'Xem nước tới đối thủ có thể chiếu hoặc ăn quân nào của bạn.';
  function check(pos) {
    const own = general(pos, pos.turn), givers = foes(pos).filter(square => pos.targets(XQ.index(square)).includes(XQ.index(own)));
    return {text:[`Tướng của bạn đang bị ${givers.map(square => name(pos, square)).join(' và ')} chiếu.`, 'Xem đủ ba cách gỡ: ăn quân đang chiếu, chặn đường chiếu, hoặc đi Tướng.'], focus:[own, ...givers]};
  }
  function hunt(pos, move) {
    const king = general(pos, XQ.other(pos.turn)), free = turned(pos).legalMoves().filter(m => from(m) === king).map(to), focus = apart(free, move);
    return free.length ? {text:[`Tướng của đối thủ còn ${free.length} ô để chạy${focus.length ? ', đang khoanh tròn' : ''}.`, 'Muốn chiếu hết, đừng để nó chạy tới đó.'], focus}
      : {text:['Tướng của đối thủ không còn ô nào để chạy.', 'Muốn chiếu hết, xem đối thủ có ăn hoặc chặn được quân chiếu không.'], focus:[king]};
  }
  // The most valuable piece that the learner takes in the line, with the point where it stands now.
  function prize(pos, moves) {
    const now = new Map(squares(pos).map(square => [square, square])), won = [];
    moves.forEach((move, i) => {
      const taken = at(pos, to(move)); if (taken !== '.' && i % 2 === 0) won.push({square:now.get(to(move)), worth:XQ.VALUES[taken.toLowerCase()], later:i > 0});
      now.set(to(move), now.get(from(move))); now.delete(from(move)); pos = pos.play(move);
    });
    return won.sort((a, b) => b.worth - a.worth)[0];
  }
  function win(pos, moves, who) {
    const best = prize(pos, moves), choice = takes(pos), target = to(moves[0]);
    if (best?.later) return {text:[`${who} ăn được ${name(pos, best.square)} đang khoanh tròn, nhưng chưa phải ở nước này.`, 'Nghĩ xem nên đi nước nào trước.'], focus:[best.square]};
    if (choice.length > 1) return {text:[`Bạn đang ăn được ${choice.length} quân, đều đang khoanh tròn.`, WEIGH], focus:choice};
    const free = foes(pos).filter(square => at(pos, square).toLowerCase() !== 'k' && loose(pos, square)), back = pos.play(moves[0]).legalMoves().some(move => to(move) === target);
    return !back && free.includes(target) && free.length > 1 && free.length < 6 ? {text:[`${free.length} quân của đối thủ đang khoanh tròn không có ai bảo vệ.`, 'Xem quân nào của bạn ăn tới được.'], focus:free}
      : {text:['Xem từng quân của bạn: nó đang ăn được quân nào của đối thủ?', WEIGH], focus:[]};
  }
  // Nothing falls: what the opponent could take now, and whether the learner could always take back.
  function hold(pos, move) {
    const other = turned(pos), open = takes(other), focus = apart(open, move), back = take => other.play(take).legalMoves().some(reply => to(reply) === to(take));
    return focus.length ? {text:[`Đối thủ đang ăn được ${open.length} quân của bạn, đang khoanh tròn.`, other.legalMoves().filter(take => at(pos, to(take)) !== '.').every(back) ? 'Bị ăn thì bạn ăn lại được, nhưng đổi như vậy bên nào được hơn?' : 'Quân nào chưa có ai bảo vệ?'], focus}
      : {text:[THREATS], focus};
  }
  function where(pos, {moves, goal, ahead = false, who = 'Lời giải', said = ''}) {
    const move = moves[0], own = general(pos, pos.turn);
    const step = pos.inCheck() ? check(pos) : goal === 'mate' ? hunt(pos, move) : goal === 'win' && prize(pos, moves) ? win(pos, moves, who)
      : goal === 'guard' ? from(move) === own ? {text:[THREATS], focus:[]} : {text:['Nhìn Tướng của bạn, đang khoanh tròn: quân nào của đối thủ có thể chiếu nó?'], focus:[own]}
      : goal === 'look' ? {text:['Tìm nước chiếu và nước ăn quân của cả hai bên trước, rồi mới nghĩ nước khác.'], focus:[]} : hold(pos, move);
    return {text:[said, ahead && !pos.inCheck() && !prize(pos, moves) ? 'Bạn đã hơn quân so với đầu bài. Nước này để giữ phần hơn đó.' : '', ...step.text].filter(Boolean), focus:step.focus};
  }
  function which(pos, move) {
    const only = pos.legalMoves().filter(m => from(m) === from(move)).length === 1;
    return {text:[`Lời giải đi ${name(pos, from(move))} đang khoanh tròn.`, only ? 'Quân này chỉ có một nước đi được.' : 'Bấm vào nó, rồi nghĩ xem nên đi tới đâu.'], focus:[from(move)]};
  }
  const both = (fen, task) => { const pos = XQ.Position.fromFen(fen); return [where(pos, task), which(pos, task.moves[0])]; };

  // ---- Both steps of an exercise ----
  // A decision of a multi-move exercise: the sample line goes on from there.
  function ofLine(exercise, nodeId) {
    const moves = [], fen = exercise.nodes[nodeId].fen, material = at => Line.material(XQ.Position.fromFen(at), exercise.learner);
    for (let node = exercise.nodes[nodeId]; node;) { const {move, reply, next} = node.choices[0]; moves.push(move, ...(reply ? [reply] : [])); node = next ? exercise.nodes[next] : null; }
    return both(fen, exercise.objective === 'material' ? {moves, goal:'win', ahead:material(fen) > material(exercise.fen)} : {moves, goal:'mate'});
  }
  // A move of the learner's own game: what the review found there (lesson-steps.js tells it the same way). Where pieces were
  // lost although the better move takes one, the thing to look at is that capture.
  const OWN = {missed_mate:['mate', 'Theo máy, ở thế này bạn chiếu hết được.'], allowed_mate:['guard', 'Theo máy, nước trong ván để đối thủ chiếu hết.'], lost:['hold', 'Theo máy, nước trong ván làm bạn mất quân.'], missed:['win', 'Theo máy, nước trong ván bỏ lỡ cơ hội ăn quân.'], position:['look', '']};
  function ofPuzzle(p) {
    const moves = [p.solution], pos = XQ.Position.fromFen(p.fen);
    if (p.gameId || p.played) try {
      const kind = Steps.theme(p), [goal, said] = OWN[kind] || OWN.position, taking = goal === 'win' || goal === 'hold' && at(pos, to(p.solution)) !== '.';
      return both(p.fen, {moves:taking ? Steps.better(p) : moves, goal:taking ? 'win' : goal, said, who:'Theo máy, bạn'});
    } catch { return both(p.fen, {moves, goal:'look'}); }
    return both(p.fen, {moves, goal:!pos.play(p.solution).legalMoves().length ? 'mate' : at(pos, to(p.solution)) !== '.' ? 'win' : 'hold'});
  }

  /* The opened help, for the top of the question card: {html, focus}. level: how many steps are open. view: the step to read,
   * the latest one unless the reader went back to the first. next: the way to the second step. after: the way on from there,
   * to the explanation. button(label, action, value, kind): a control of the page that shows it. */
  function box(steps, {level, view = 0, next, after, button}) {
    const first = level < 2 || view === 1, {text, focus} = steps[first ? 0 : 1], way = level < 2 ? next : after;
    return {focus, html:`<div class="hint-box"><div class="hint-top"><p class="hint-title">${first ? 'Gợi ý 1/2: nhìn vào đâu' : 'Gợi ý 2/2: quân nào'}</p>${level < 2 ? '' : first ? button('Gợi ý 2 →', 'hint-view', '2', 'quiet') : button('← Gợi ý 1', 'hint-view', '1', 'quiet')}</div><p>${text.map(sentence => `<span>${sentence}</span>`).join(' ')}</p>${way ? `<div class="hint-nav">${way}</div>` : ''}${level < 2 ? '<p class="subtle">Tính là lượt có gợi ý, sẽ hẹn ôn lại sớm.</p>' : ''}</div>`};
  }

  // After a step was opened: its box comes out from behind the board that stays in view above it, or above the bar with the
  // next step at the lower edge. When there is no room for all of it, its first line wins.
  function show(page = globalThis.document) {
    const box = page?.querySelector('.hint-box')?.getBoundingClientRect(), panel = page?.querySelector('.board-panel'); if (!box || !panel) return;
    const board = panel.getBoundingClientRect(), {position, top} = getComputedStyle(panel), above = board.left < box.right && box.left < board.right;
    const edge = 8 + (above ? position === 'sticky' ? parseFloat(top) + board.height : 0 : Math.max(0, page.querySelector('.site-header')?.getBoundingClientRect().bottom || 0));
    const low = Math.min(innerHeight, page.querySelector('.step-card > .step-nav')?.getBoundingClientRect().top ?? innerHeight) - 8;
    const by = box.top < edge ? box.top - edge : Math.min(Math.max(0, box.bottom - low), box.top - edge);
    if (by) scrollBy(0, by);
  }

  return Object.freeze({ofLine, ofPuzzle, box, show});
});
