/* An explanation as a walk over the board: one position, one short text at a time, instead of a page of text.
 * Every step is a position reached by moves that passed the rules, and every sentence says only what happens on the
 * board in that step. The moves come from the exercise or from the engine evidence saved with the game. */
(function (root, factory) {
  'use strict';
  const rules = typeof module !== 'undefined' && module.exports ? require('./xiangqi.js') : root.XQ;
  const api = factory(rules);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CCSteps = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (XQ) {
  'use strict';
  const NAMES = {k:'Tướng',a:'Sĩ',e:'Tượng',r:'Xe',h:'Mã',c:'Pháo',p:'Tốt'};
  const html = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const name = piece => NAMES[piece.toLowerCase()];
  function half(pos, move) {
    const [from, to] = XQ.parseMove(move), next = pos.play(move), taken = pos.board[to];
    return {piece:pos.board[from], taken:taken === '.' ? null : taken, check:next.inCheck(), mate:!next.legalMoves().length, next};
  }
  // "Bạn dùng Xe ăn Mã và chiếu Tướng." — what a reader sees on the board, without notation.
  function say(who, step) {
    return `${who} ${step.taken ? `dùng ${name(step.piece)} ăn ${name(step.taken)}` : `đi ${name(step.piece)}`}${step.mate ? ' và chiếu hết' : step.check ? ' và chiếu Tướng' : ''}.`;
  }
  const list = pieces => pieces.map(name).reduce((text, piece, i) => i === 0 ? piece : text + (i === pieces.length - 1 ? ' và ' : ', ') + piece, '');
  // What each side gave up along a line of moves.
  function losses(pos, pv, learner) {
    const lost = [], won = [];
    for (const move of pv) { const step = half(pos, move); if (step.taken) (XQ.side(step.taken) === learner ? lost : won).push(step.taken); pos = step.next; }
    return {lost, won};
  }
  const worth = pieces => pieces.reduce((total, piece) => total + XQ.VALUES[piece.toLowerCase()], 0);
  const balance = ({lost, won}) => worth(won) - worth(lost);
  // How much of a line is told: up to its last capture or mate within `most` half-moves. An exchange is told to its end,
  // so that a piece won back on the next move is not called lost.
  function told(pos, pv, most, telling = step => step.taken || step.mate) {
    let end = 1;
    for (let i = 0; i < pv.length && (i < most || end === i); i++) { const step = half(pos, pv[i]); if (i && (i < most ? telling(step) : step.taken)) end = i + 1; pos = step.next; }
    return pv.slice(0, end);
  }
  // The shortest story that shows what a mistake cost: an Advisor or more between the end of the line played and the
  // end of the better one. Null when three moves of each side are not enough to show it.
  function proof(start, played, best) {
    const after = pv => balance(losses(start, pv, start.turn));
    return [[4, 3], [6, 5]].map(([long, short]) => [told(start, played, long), told(start, best, short)]).find(([shown, answer]) => after(answer) - after(shown) >= XQ.VALUES.a) || null;
  }
  // Can the board show this mistake? A mate always can be shown.
  function shows(p) { return p.kind !== 'loss' || !!proof(XQ.Position.fromFen(p.fen), p.played.pv, p.pv); }
  const forcing = step => step.taken || step.mate || step.check;
  const lossLines = (start, played, best) => proof(start, played, best) || [told(start, played, 4), told(start, best, 3, forcing)];
  // Pieces given up, a chance to take missed, or neither. The explanation and the list of repeated mistakes both ask here.
  const lossKind = (cost, gain) => cost.lost.length && (balance(cost) < 0 || !gain.won.length) ? 'lost' : gain.won.length ? 'missed' : 'position';
  const bestLine = p => p.pv?.length ? p.pv : [p.solution];
  // As much of the better line as the explanation of a loss shows.
  const better = p => lossLines(XQ.Position.fromFen(p.fen), p.played.pv, bestLine(p))[1];
  // What kind of mistake a moment is: missed_mate, allowed_mate, lost, missed or position.
  function theme(p) {
    if (p.kind !== 'loss') return ['missed_mate', 'allowed_mate'].includes(p.kind) ? p.kind : null;
    const start = XQ.Position.fromFen(p.fen), [shown, answer] = lossLines(start, p.played.pv, bestLine(p));
    return lossKind(losses(start, shown, start.turn), losses(start, answer, start.turn));
  }
  function walk(pos, pv, learner, titles) {
    return pv.map((move, i) => {
      const step = half(pos, move), who = pos.turn === learner ? 'Bạn' : 'Đối thủ', fen = pos.fen();
      pos = step.next;
      return {fen:pos.fen(), last:move, title:titles[Math.min(i, titles.length - 1)], text:[say(who, step)], notation:{fen, move}, mate:step.mate};
    });
  }
  // A moment of the learner's own game: what was played, what it allowed, what the engine suggests instead.
  function moment(p) {
    const start = XQ.Position.fromFen(p.fen), learner = start.turn, played = p.played.pv, best = bestLine(p);
    const steps = [{fen:p.fen, title:'Thế cờ lúc đó', text:['Đến lượt bạn đi.']}];
    // Follow each line only while it proves the point, and a mate to its end. After a missed mate, one that the learner
    // still gave later does not count.
    const costly = step => step.taken || step.mate && step.next.turn === learner;
    const [shown, answer] = p.kind === 'missed_mate' ? [told(start, played, 4, costly), told(start, best, 5, () => true)]
      : p.kind === 'allowed_mate' ? [told(start, played, 6), told(start, best, 3, forcing)]
      : lossLines(start, played, best);
    const story = walk(start, shown, learner, ['Nước bạn đã đi', 'Đối thủ có thể đáp', 'Tiếp theo']), cost = losses(start, shown, learner), gain = losses(start, answer, learner), kind = p.kind === 'loss' ? lossKind(cost, gain) : p.kind;
    if (kind === 'lost') story.at(-1).text.push(`Bạn mất ${list(cost.lost)}${cost.won.length ? `, đối thủ mất ${list(cost.won)}` : ''}.`);
    else if (kind === 'missed') story.at(-1).text.push(`Nước này bỏ lỡ cơ hội ăn ${list(gain.won)}.`);
    else if (kind === 'position') story.at(-1).text.push('Theo máy, thế cờ sau nước này kém hơn rõ so với nước gợi ý.');
    if (p.kind === 'missed_mate') story.at(-1).text.push(p.mateIn > 1 ? `Lúc đó bạn có thể chiếu hết trong ${p.mateIn} nước.` : 'Lúc đó bạn có thể chiếu hết ngay.');
    steps.push(...story, {fen:p.fen, mark:p.solution, title:'Quay lại thế cờ đó', text:['Mũi tên là nước máy gợi ý.']});
    const better = walk(start, answer, learner, ['Nước máy gợi ý', 'Đối thủ có thể đáp', 'Tiếp theo']), others = (p.alternatives || []).filter(move => move !== p.solution).length;
    if (p.kind === 'loss' && gain.won.length) better.at(-1).text.push(`Bạn ăn được ${list(gain.won)}${gain.lost.length ? `, đổi lại mất ${list(gain.lost)}` : ' mà không mất quân nào'}.`);
    if (others) better.at(-1).text.push(p.kind === 'missed_mate' ? `Có ${others} nước khác cũng chiếu hết như vậy.` : `Máy thấy có ${others} nước khác cũng tốt như vậy.`);
    steps.push(...better, {fen:better[0].fen, last:p.solution, title:'Lần tới bạn kiểm tra điều này', text:[p.how], tone:'remember'});
    return steps;
  }
  // A basic exercise: its own texts, next to the position each one talks about.
  function puzzle(p, how) {
    const start = XQ.Position.fromFen(p.fen), after = walk(start, [p.solution], start.turn, ['Nước gợi ý'])[0];
    return [{fen:p.fen, mark:p.solution, focus:p.focus || [], title:'Thế cờ ban đầu', text:['Mũi tên là nước được gợi ý.']},
      {...after, text:[...after.text, p.what]}, {fen:after.fen, last:p.solution, title:'Vì sao', text:[p.why]},
      {fen:after.fen, last:p.solution, title:'Lần tới bạn kiểm tra điều này', text:[p.how || how], tone:'remember'}];
  }
  // One card: where we are, the text of this step, back and forward. `buttons` makes the two controls.
  function card(steps, index, {button, notate, translateText = html}) {
    const step = steps[index], total = steps.length;
    return `<div class="step-card${step.tone ? ' ' + step.tone : ''}" aria-live="polite"><ol class="step-dots" aria-hidden="true">${steps.map((_, i) => `<li class="${i < index ? 'done' : i === index ? 'now' : ''}"></li>`).join('')}</ol><p class="step-count"><span>Bước</span> ${index + 1}/${total}</p><h3>${html(step.title)}</h3>${step.text.filter(Boolean).map(text => `<p>${translateText(text)}</p>`).join('')}${step.notation ? `<p class="subtle step-notation"><span>Ghi trong biên bản:</span> <b>${html(notate(step.notation.fen, step.notation.move))}</b></p>` : ''}<div class="step-nav">${button('← Trước', 'prev', index === 0)}${button('Tiếp →', 'next', index === total - 1)}</div></div>`;
  }
  /* The questions before the answer, one on the screen at a time, then the move (open === questions.length). Every text
   * box stays in the form, so the form can read all of them. box(i): the attributes of a text box; chip(i, text): the
   * attributes of a quick answer; button(label, to): back and forward; `said` tells whether an answer has that text;
   * tool(i): one more way to answer, under the quick answers; help: what stands above the question (hints.js). */
  function ask({open, questions, box, chip, button, said, move, submit, tool = () => '', help = ''}) {
    const last = questions.length;
    return `<ol class="step-dots" aria-hidden="true">${[...questions, null].map((_, i) => `<li class="${i < open ? 'done' : i === open ? 'now' : ''}"></li>`).join('')}</ol>${help}${questions.map(({text, choices, answer, hint = ''}, i) => `<div class="ask-step"${i === open ? '' : ' hidden'}><p class="step-count"><span>Câu</span> ${i + 1}/${last}</p><label class="question-label" for="answer-${i}" tabindex="-1">${html(text)}</label><div class="chips">${choices.map(choice => `<button type="button" ${chip(i, choice)} aria-pressed="${said(choice, answer)}">${choice}</button>`).join('')}</div>${tool(i)}<textarea id="answer-${i}" ${box(i)} rows="2" maxlength="1500" aria-describedby="hint-${i}" placeholder="Hoặc viết suy nghĩ của bạn…">${html(answer)}</textarea><span id="hint-${i}" class="question-hint">${hint}</span></div>`).join('')}<div class="ask-step"${open === last ? '' : ' hidden'}><p class="step-count"><span>Bước cuối</span></p><h3 class="question-label" tabindex="-1">Đi thử nước của bạn trên bàn cờ</h3>${move}</div><div class="step-nav">${open ? button('← Câu trước', open - 1, 'secondary') : ''}${open < last ? button(open === last - 1 ? 'Chọn nước đi →' : 'Câu tiếp →', open + 1, 'primary') : submit}</div>`;
  }
  // One tap on a quick answer adds its text to what the learner wrote; a second tap takes it out again.
  function toggle(answer, text) { const said = String(answer || ''); return (said.includes(text) ? said.replace(text + '.', '').replace(text, '') : (said.trim() ? said.trim().replace(/([^.!?…])$/, '$1.') + ' ' : '') + text + '.').trim(); }
  return Object.freeze({half, say, losses, shows, theme, better, moment, puzzle, walk, card, ask, toggle});
});
