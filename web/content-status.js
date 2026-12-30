/* How far each exercise has been checked: by the rules, by Pikafish, by the project owner, by a strong player. It reads
 * what the exercise already carries (proof, source, verification) and claims nothing more. Nobody outside the project
 * has reviewed an exercise yet, so REVIEWS is empty and every page says so.
 *
 * When a strong player has gone through an exercise, add a record here, with a name that person agreed to show:
 *   {id:'mid-rook-01', version:1, by:'Name', on:'2027-02-01'}
 * It counts only for that version of the exercise: a changed exercise has to be reviewed again. */
(function (root, factory) {
  'use strict';
  const api = factory(root, typeof module !== 'undefined' && module.exports ? require('./xiangqi.js') : root.XQ);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CCStatus = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root, XQ) {
  'use strict';
  const REVIEWS = Object.freeze([]);
  // Batches that the project owner has not gone through yet: how their ids start. Take one out once the owner has.
  const OWNER_PENDING = Object.freeze(['ai-20270125-']);
  const html = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // Every move of the learner in the sample line gives check. Then the rules can try every defense and find the end of
  // it (tools/test_content_status.cjs does so); a line with a quiet move cannot be proved that way.
  function onlyChecks(item) {
    let pos = XQ.Position.fromFen(item.fen);
    return item.exampleLine.every((move, i) => {
      // Only the board changes here: the importer and its test have checked that every move of the line is legal.
      const board = pos.board.slice(), [from, to] = XQ.parseMove(move); board[to] = board[from]; board[from] = '.'; pos = new XQ.Position(board, XQ.other(pos.turn));
      return i % 2 === 1 || pos.inCheck();
    });
  }
  const proved = item => item.objective !== 'material' && !!item.exampleLine && onlyChecks(item);
  const reviewOf = (item, reviews = REVIEWS) => reviews.find(r => r.id === item.id && r.version === (item.version || 1)) || null;
  // One exercise: who made it, and for each kind of check whether it was done and what exactly was checked.
  function of(item, reviews = REVIEWS) {
    const proof = item.proof, said = String(item.verification || ''), pack = proof?.method === 'author-tree';
    const claude = proof ? proof.author === 'claude' : item.source === 'synthetic-claude-v1', review = reviewOf(item, reviews);
    const site = item.status === 'published';            // written and approved by the site owner in the editor
    const owner = site || pack && !OWNER_PENDING.some(start => item.id.startsWith(start));
    const rules = proof && proved(item) ? 'Bộ luật đã thử mọi cách đỡ: chuỗi chiếu này luôn dẫn tới chiếu hết.'
      : pack ? item.objective === 'mate' ? 'Bộ luật chạy lại mọi nước và xác nhận thế cuối là chiếu hết.' : 'Bộ luật chạy lại mọi nước và đếm quân ở cuối bài.'
      : /nước chiếu hết duy nhất/.test(said) ? 'Bộ luật xác nhận chỉ có một nước chiếu hết.'
      : /mọi thế một Tốt/.test(said) ? 'Bộ luật đã xét hết mọi thế một Tốt.' : 'Bộ luật kiểm tra nước trong lời giải.';
    const engine = pack ? claude ? 'Pikafish kiểm từng nước, 800 nghìn nút mỗi nước.' : 'Tác giả đối chiếu với Pikafish ở ngoài ứng dụng.'
      : /^Pikafish/.test(said) ? 'Pikafish xếp nước trong lời giải ở đầu, 700 nghìn nút.' : null;
    return {author:site ? 'Chủ website' : pack && !claude ? 'Chủ dự án, phần lớn cùng công cụ AI' : claude ? 'Claude (AI)' : proof ? 'Cờ Chill, có công cụ AI' : 'Codex (AI)',
      checks:[{key:'rules', done:true, text:rules}, {key:'engine', done:!!engine, text:engine || 'Chưa kiểm bằng Pikafish.'},
        {key:'owner', done:owner, text:owner ? 'Chủ dự án đã tự xem và duyệt.' : 'Chưa ghi nhận chủ dự án duyệt riêng bài này.'},
        {key:'expert', done:!!review, text:review ? 'Người chơi giỏi đã duyệt:' : 'Chưa có người chơi giỏi duyệt.', review}]};
  }
  const count = (items, reviews = REVIEWS) => items.reduce((sum, item) => { for (const check of of(item, reviews).checks) if (check.done) sum[check.key]++; return sum; }, {all:items.length, rules:0, engine:0, owner:0, expert:0});
  const day = on => on.split('-').reverse().join('/');
  const row = check => `<li class="${check.done ? 'yes' : 'no'}"><b class="sr-only">${check.done ? 'Đã kiểm.' : 'Chưa kiểm.'}</b> <span>${html(check.text)}</span>${check.review ? ` <span data-no-translate>${html(check.review.by)} · ${html(day(check.review.on))}</span>` : ''}</li>`;
  // Under an exercise. The details of a check can hint at the answer (a mate, a capture), so the page of a basic
  // exercise shows this only next to the explanation. A line shows it before the first try too: `before` then leaves
  // out that every move gives check.
  function card(item, before = false) {
    const {author, checks} = of(item);
    if (before && item.proof && proved(item)) checks[0].text = 'Bộ luật chạy lại mọi nước và xác nhận thế cuối là chiếu hết.';
    return `<details class="separation check-card"><summary>Bài này đã được kiểm tới đâu?</summary><p><span>Người soạn:</span> <b>${author}</b></p><ul class="check-list">${checks.map(row).join('')}</ul><a class="quiet" href="#checked">Các bài được kiểm thế nào? →</a></details>`;
  }
  // The page #checked: the exercises that are open today, counted.
  function page(basics, lines) {
    const all = [['Bài cơ bản', count(basics)], ['Bài nhiều nước', count(lines)]];
    const kinds = [['rules', 'Bộ luật chạy lại', 'Mọi nước trong bài phải hợp lệ. Nếu bài chiếu hết chỉ gồm nước chiếu, bộ luật còn thử mọi cách đỡ.'], ['engine', 'Có Pikafish kiểm', 'Pikafish là máy tính cờ mạnh. Nó tìm trong giới hạn, nên đây là đánh giá, không phải chứng minh.'], ['owner', 'Chủ dự án đã duyệt', 'Chủ dự án tự xem và duyệt. Đây chưa phải ý kiến chuyên gia.'], ['expert', 'Người chơi giỏi đã duyệt', 'Khi có người duyệt, tên và ngày duyệt sẽ hiện ngay ở bài đó.']];
    return `${heading('Các bài được kiểm thế nào?', 'Mỗi bài đang mở được kiểm tới đâu, đếm từ chính kho bài.', 'lessons')}<section class="panel"><div class="check-table">${kinds.map(([key, name, copy]) => `<div class="check-kind"><h2>${name}</h2><p>${copy}</p><dl>${all.map(([label, sum]) => `<div><dt>${label}</dt><dd>${sum[key]}/${sum.all}</dd></div>`).join('')}</dl></div>`).join('')}</div><p class="notice">Thấy một bài sai? Mở bài đó và bấm “Báo vấn đề về hình này”.</p><a class="primary" href="#lessons">Trở lại bài học →</a></section>`;
  }
  return Object.freeze({REVIEWS, OWNER_PENDING, proved, of, count, card, page});
});
