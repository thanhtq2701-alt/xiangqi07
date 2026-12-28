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
  function walk(pos, pv, learner, titles) {
    return pv.map((move, i) => {
      const step = half(pos, move), who = pos.turn === learner ? 'Bạn' : 'Đối thủ', fen = pos.fen();
      pos = step.next;
      return {fen:pos.fen(), last:move, title:titles[Math.min(i, titles.length - 1)], text:[say(who, step)], notation:{fen, move}, mate:step.mate};
    });
  }
  // A moment of the learner's own game: what was played, what it allowed, what the engine suggests instead.
  function moment(p) {
    const start = XQ.Position.fromFen(p.fen), learner = start.turn, played = p.played.pv, best = p.pv?.length ? p.pv : [p.solution];
    const steps = [{fen:p.fen, title:'Thế cờ lúc đó', text:['Đến lượt bạn đi.']}];
    // Follow the reply only while it proves the point: up to the last capture or the mate, at most three half-moves.
    let end = 1, pos = start.play(played[0]);
    for (let i = 1; i < Math.min(played.length, 4); i++) { const step = half(pos, played[i]); if (step.taken || step.mate) end = i + 1; pos = step.next; }
    const story = walk(start, played.slice(0, end), learner, ['Nước bạn đã đi', 'Đối thủ có thể đáp', 'Tiếp theo']), {lost, won} = losses(start, played.slice(0, end), learner);
    const gain = losses(start, best, learner);
    if (p.kind === 'loss' && lost.length) story.at(-1).text.push(`Bạn mất ${list(lost)}${won.length ? `, đối thủ mất ${list(won)}` : ''}.`);
    else if (p.kind === 'loss' && gain.won.length) story.at(-1).text.push(`Nước này bỏ qua ${list(gain.won)} đang ăn được.`);
    else if (p.kind === 'loss') story.at(-1).text.push('Theo máy, thế cờ sau nước này kém hơn rõ so với nước gợi ý.');
    if (p.kind === 'missed_mate') story.at(-1).text.push(p.mateIn > 1 ? `Lúc đó bạn có thể chiếu hết trong ${p.mateIn} nước.` : 'Lúc đó bạn có thể chiếu hết ngay.');
    steps.push(...story, {fen:p.fen, mark:p.solution, title:'Quay lại thế cờ đó', text:['Mũi tên là nước máy gợi ý.']});
    end = 1; pos = start.play(best[0]);
    for (let i = 1; i < Math.min(best.length, p.kind === 'missed_mate' ? 5 : 3); i++) { const step = half(pos, best[i]); if (step.taken || step.mate || step.check || p.kind === 'missed_mate') end = i + 1; pos = step.next; }
    const better = walk(start, best.slice(0, end), learner, ['Nước máy gợi ý', 'Đối thủ có thể đáp', 'Tiếp theo']), others = (p.alternatives || []).filter(move => move !== p.solution).length;
    if (p.kind === 'loss' && gain.won.length) better.at(-1).text.push(`Bạn ăn được ${list(gain.won)}${gain.lost.length ? `, đổi lại mất ${list(gain.lost)}` : ' mà không mất quân nào'}.`);
    if (others) better.at(-1).text.push(p.kind === 'missed_mate' ? `Có ${others} nước khác cũng chiếu hết như vậy.` : `Có ${others} nước khác cũng tốt như vậy.`);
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
   * attributes of a quick answer; button(label, to): back and forward; `said` tells whether an answer has that text. */
  function ask({open, questions, box, chip, button, said, move, submit}) {
    const last = questions.length;
    return `<ol class="step-dots" aria-hidden="true">${[...questions, null].map((_, i) => `<li class="${i < open ? 'done' : i === open ? 'now' : ''}"></li>`).join('')}</ol>${questions.map(({text, choices, answer, hint = ''}, i) => `<div class="ask-step"${i === open ? '' : ' hidden'}><p class="step-count"><span>Câu</span> ${i + 1}/${last}</p><label class="question-label" for="answer-${i}" tabindex="-1">${html(text)}</label><div class="chips">${choices.map(choice => `<button type="button" ${chip(i, choice)} aria-pressed="${said(choice, answer)}">${choice}</button>`).join('')}</div><textarea id="answer-${i}" ${box(i)} rows="2" maxlength="1500" aria-describedby="hint-${i}" placeholder="Hoặc viết suy nghĩ của bạn…">${html(answer)}</textarea><span id="hint-${i}" class="question-hint">${hint}</span></div>`).join('')}<div class="ask-step"${open === last ? '' : ' hidden'}><p class="step-count"><span>Bước cuối</span></p><h3 class="question-label" tabindex="-1">Đi thử nước của bạn trên bàn cờ</h3>${move}</div><div class="step-nav">${open ? button('← Câu trước', open - 1, 'secondary') : ''}${open < last ? button(open === last - 1 ? 'Chọn nước đi →' : 'Câu tiếp →', open + 1, 'primary') : submit}</div>`;
  }
  // One tap on a quick answer adds its text to what the learner wrote; a second tap takes it out again.
  function toggle(answer, text) { const said = String(answer || ''); return (said.includes(text) ? said.replace(text + '.', '').replace(text, '') : (said.trim() ? said.trim().replace(/([^.!?…])$/, '$1.') + ' ' : '') + text + '.').trim(); }
  return Object.freeze({half, say, losses, moment, puzzle, walk, card, ask, toggle});
});
