/* English translation coverage for Cờ Chill.
 * 1. Every Vietnamese string in curriculum.js / fixtures.js has an entry in content-en.js, and no entry is stale.
 * 2. Every Vietnamese text fragment in the frontend and in server messages translates to English.
 * 3. WXF notation conversion and glossary terms. Run: node tools/test_i18n_en.cjs */
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const ROOT = path.resolve(__dirname, '..');
const WEB = f => path.join(ROOT, 'web', f);
const VI = /[ăâđêôơưàáạảãằắặẳẵầấậẩẫèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i;
const BRAND = /Cờ Chill|CỜ CHILL/g;
const curriculum = require(WEB('curriculum.js'));
const fixtures = new Function(fs.readFileSync(WEB('fixtures.js'), 'utf8') + ';return FIXTURES;')();
const content = require(WEB('content-en.js'));
const english = require(WEB('i18n-en-ui.js'));
const legacy = require(WEB('v6-ui.js'));
english.addEntries(Object.values(content).map(e => [e.vi, e.en]));
const model = require(WEB('model-games.js')).pairs();   // the texts of the model games, added by that module in the browser
english.addEntries(model);
english.addEntries(require(WEB('opening-tree.js')).pairs());   // the same for the opening tree
const translate = text => english.translate(text, s => legacy.t(s, 'en'));
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('PASS ' + name); }

test('every lesson string has a current English entry', () => {
  const found = new Map();
  const walk = (key, value) => {
    if (typeof value === 'string') { if (VI.test(value) || /^(Xe)$/.test(value)) found.set(key, value); return; }
    if (Array.isArray(value)) value.forEach((v, i) => walk(`${key}[${i}]`, v));
    else if (value && typeof value === 'object') for (const k of Object.keys(value)) walk(`${key}.${k}`, value[k]);
  };
  for (const kind of ['courses', 'chapters', 'lessons', 'exercises']) for (const item of curriculum[kind]) walk(`${kind}#${item.id}`, item);
  // The explanation texts of the imported exercises come from the chapter files, at the same field paths.
  for (const item of curriculum.exercises) { const texts = curriculum.exerciseTexts(item); if (texts) walk(`exercises#${item.id}`, texts); }
  for (const item of fixtures) walk(`fixtures#${item.id}`, item);
  const missing = [...found].filter(([k]) => !content[k]).map(([k]) => k);
  const stale = [...found].filter(([k, v]) => content[k] && content[k].vi !== v).map(([k]) => k);
  const orphan = Object.keys(content).filter(k => !found.has(k));
  assert.deepStrictEqual(missing, [], 'Missing English for: ' + missing.join(', '));
  assert.deepStrictEqual(stale, [], 'Vietnamese source changed; update English for: ' + stale.join(', '));
  assert.deepStrictEqual(orphan, [], 'English entries with no source: ' + orphan.join(', '));
});

function fragments(text) {
  const out = [];
  for (let p of text.replace(/\$\{[^}]*\}/g, '\u0000').split(/<[^>]*>|\u0000/)) {
    p = p.replace(/&nbsp;/g, ' ').replace(/\\n/g, ' ').replace(/\s+/g, ' ').trim();
    if (p && VI.test(p)) out.push(p);
  }
  for (const m of text.matchAll(/(?:placeholder|title|aria-label|alt)="([^"$]*)"/g)) if (VI.test(m[1])) out.push(m[1].trim());
  return out;
}
// Every string literal in a JavaScript source: '...', "..." and template literals, including templates
// nested inside ${...} of another template. In a template, each ${...} becomes \u0000 so the text splits there;
// strings inside the expression are returned as literals of their own. A regex scan cannot pair nested backticks.
function literals(src) {
  const out = [], templates = [];
  let i = 0, prev = '';
  while (i < src.length) {
    const c = src[i], top = templates[templates.length - 1];
    if (top && top.inText) {
      if (c === '\\') { top.text += src.slice(i, i + 2); i += 2; }
      else if (c === '`') { out.push(top.text); templates.pop(); i++; prev = '`'; }
      else if (c === '$' && src[i + 1] === '{') { top.text += '\u0000'; top.inText = false; top.depth = 0; i += 2; prev = '{'; }
      else { top.text += c; i++; }
      continue;
    }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const end = src.indexOf('*/', i + 2); i = end < 0 ? src.length : end + 2; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1, text = '';
      while (j < src.length && src[j] !== c && src[j] !== '\n') { if (src[j] === '\\') { text += src.slice(j, j + 2); j += 2; } else text += src[j++]; }
      out.push(text); i = j + 1; prev = 'a'; continue;
    }
    if (c === '`') { templates.push({ text: '', inText: true, depth: 0 }); i++; continue; }
    if (c === '/' && (prev === '' || '(,=:[!&|?{};+-*%<>~^'.includes(prev))) {
      let j = i + 1, inClass = false;
      while (j < src.length && src[j] !== '\n') {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === '[') inClass = true; else if (src[j] === ']') inClass = false; else if (src[j] === '/' && !inClass) break;
        j++;
      }
      i = j + 1; while (/[a-z]/i.test(src[i] || '')) i++; prev = 'a'; continue;
    }
    if (top) {
      if (c === '{') top.depth++;
      else if (c === '}') { if (top.depth === 0) { top.inText = true; i++; continue; } top.depth--; }
    }
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return out;
}
// Code fragments produced by splitting template literals, not text a user sees.
const CODE = /\$\{|=>|\?'|':|btn\(|^:|^'|\.map\(|\+'/;
// Intentionally Vietnamese: notation keywords and examples that the importer only accepts in Vietnamese.
// Fragments of template strings whose full runtime text is covered by a dictionary entry or pattern.
const KEEP = new Set(['bạn', 'đối thủ', '. Chọn Vào chơi để tham gia hoặc Xem ván để theo dõi.',
  // Pieces joined with numbers, names or moves at runtime; the full text is checked in RUNTIME below.
  'bài đến hạn', 'Nước bạn chọn:', '· độ sâu ghi nhận', 'nửa nước.', 'Tìm kiếm cơ bản gợi ý', 'Kết quả tìm kiếm đề xuất',
  'quy ước tìm kiếm nông', 'centipawn của engine', 'Đối thủ', '· hiệu lực 15 giây', 'Phòng', 'Bạn cầm', 'Tạm khóa 24 giờ',
  'bài đã đến lúc ôn', 'LƯỢT', 'TỰ QUAN SÁT ·', 'Suy nghĩ ban đầu', 'đề nghị hòa. Bên còn lại xác nhận trong 15 giây; đồng hồ vẫn chạy.',
  '· đã kiểm tra', 'vị trí ·', 'nước đầu phù hợp mẫu, không hỗ trợ ·', 'bài', 'mục)', 'Đến lượt', 'ván ·', '· phiên bản', 'Chương', 'chương',
  'hình minh họa ·', 'Biến mẫu đã kiểm chứng:', 'Cấp', '· chưa hiệu chỉnh; không phải Elo.', '· chưa hiệu chỉnh',
  'Đã đổi sang cấp', 'sau 10 ván gần nhất ở cấp', 'thắng,', 'thua.',
  // Sentences about moves and pieces (lesson-steps.js, app.js) and about progress (beginner-ui.js), built at runtime.
  'dùng', 'đi', 'và', 'và chiếu hết', 'và chiếu Tướng', 'Máy', 'Bạn mất', ', đối thủ mất', 'Nước này bỏ lỡ cơ hội ăn', 'Bạn ăn được', 'mà không mất quân nào', ', đổi lại mất',
  'Máy thấy có', 'Có', 'nước khác cũng tốt như vậy.', 'nước khác cũng chiếu hết như vậy.', 'Lúc đó bạn có thể chiếu hết trong', 'nước.', 'của bạn', 'Trong ván bạn đi:', 'Phương án để đối chiếu:', '· đã xem lại', '· chỉ những nước gần nhất', '· chỉ những nước máy thấy đáng xem nhất', 'Ván này dài, nên máy chỉ xem', 'nước gần nhất.', 'Ván này dài, nên máy quét nhanh cả ván rồi Pikafish xem kỹ', 'nước đáng xem nhất.',
  'Hãy bấm một quân', 'trước.', 'Đó là', '. Hãy bấm một quân', 'Đã xong', 'quân. Mỗi quân một bài đi thử ngắn.', 'Bạn nhận ra', 'quân ngay lần đầu', 'nước từng đi chưa tốt, bạn đã tự tìm ra nước tốt hơn ở',
  // The counting sentence of next-practice.js; the full text is in RUNTIME.
  'Chỉ đếm lỗi máy tìm được trong', 'ván gần nhất đã xem lại, không phải điểm trình độ.',
  // The number of notes in a game, and the limit of ★; the full texts are in RUNTIME.
  'ghi chú', 'Bạn đã đánh dấu', 'bài. Hãy bỏ bớt trước khi đánh dấu thêm.',
  // An arrow drawn as an answer and a score in words (answer-arrows.js, engine-lines.js); the full texts are in RUNTIME.
  'tới ô trống', 'chiếu Tướng', 'ít nhất', 'nhiều nhất', 'hoặc nhanh hơn', 'chiếu hết trong', 'hơn rất ít', 'nhỉnh hơn', 'có lợi rõ', 'thắng thế', 'độ sâu', 'Đã vẽ', 'mũi tên',
  'Máy còn tính tiếp, trang chỉ hiện', 'nước đầu của dòng này.', 'Trang gọi là "nhỉnh hơn" từ', 'điểm, "có lợi rõ" từ', 'điểm và "thắng thế" từ', 'điểm. Các mốc này do trang tự đặt.',
  // Numbers of a model game (model-games.js); the full texts are in RUNTIME.
  'chỗ dừng để bạn tự nghĩ, khoảng 5 phút.', 'chỗ dừng', 'nước', 'Nước', 'Đỏ: máy cấp', '. Đen: máy cấp', '. Ván máy đấu máy, lời giảng do Claude (AI) viết.',
  // Numbers of the opening tree (opening-tree.js); the full texts are in RUNTIME.
  'nhánh.', 'Bạn đã đi', 'Bạn tự tìm được', 'nước ngay lần đầu.', 'Gợi ý: quân', 'đang được khoanh tròn.',
  // Numbers in the list of reports (player-safety.js); the full texts are in RUNTIME.
  'báo cáo mới ·', 'người đã báo trong 90 ngày', 'Hiện lại hồ sơ @',
  // The level of the computer in a shared game (app/shared_games.py); the full text is in RUNTIME.
  'Máy cấp',
  // A position that keeps coming back (app/repetition.py, game-tools.js); the full texts are in RUNTIME.
  'thế cờ này đã xuất hiện', 'lần', 'thua: chiếu ở mọi nước và', 'đang chiếu ở mọi nước và', '. Thêm một lần như vậy nữa là thua.', 'Thế cờ này đã xuất hiện', 'lần. Thêm một lần như vậy nữa là hòa.', 'Hòa:', 'hai bên cùng chiếu',
  'không bên nào chiếu hay đuổi cùng một quân', 'ở mọi nước.', 'Cả hai bên', 'đe dọa bắt cùng một quân ở mọi nước và', 'có thể là đuổi dai. Theo luật, bên đuổi dai phải đổi nước. Luật này có nhiều ngoại lệ nên Cờ Chill không tự xử.',
  // The first games against the latest ones (next-practice.js); the full texts are in RUNTIME.
  'Xem lại thêm', 'ván nữa để so những ván đầu với những ván gần đây.', 'Số ván có lỗi này:', 'ván đầu tiên so với', 'ván gần nhất bạn đã xem lại.', 'Bạn đã tự tìm lại', 'nước loại này.', 'Trước', ', nay',
  // The hints of an exercise (hints.js) and how many were opened (v6-learning-ui.js, next-practice.js); the full texts are in RUNTIME.
  'Tướng của bạn đang bị', 'chiếu.', ', đang khoanh tròn', 'Tướng của đối thủ còn', 'ô để chạy', 'ăn được', 'đang khoanh tròn, nhưng chưa phải ở nước này.', 'Bạn đang ăn được',
  'quân, đều đang khoanh tròn.', 'quân của đối thủ đang khoanh tròn không có ai bảo vệ.', 'Đối thủ đang ăn được', 'quân của bạn, đang khoanh tròn.', 'Lời giải', 'Lời giải đi', 'đang khoanh tròn.', 'Theo máy, bạn',
  'Lần gần nhất mở', 'gợi ý.', 'Bạn đã mở',
  // Thanh's City building name: kept in Vietnamese in English mode (the city has no English yet); data-no-translate in the footer sign.
  'Quảng trường']);
// Full runtime text built from the KEEP pieces above (and similar), as the user sees it.
const RUNTIME = ['Tướng của bạn đang bị Xe chiếu.', 'Tướng của bạn đang bị Mã và Pháo chiếu.', 'Tướng của đối thủ còn 1 ô để chạy.', 'Tướng của đối thủ còn 3 ô để chạy, đang khoanh tròn.', 'Lời giải ăn được Xe đang khoanh tròn, nhưng chưa phải ở nước này.',
  'Theo máy, bạn ăn được Mã đang khoanh tròn, nhưng chưa phải ở nước này.', 'Bạn đang ăn được 3 quân, đều đang khoanh tròn.', '2 quân của đối thủ đang khoanh tròn không có ai bảo vệ.', 'Đối thủ đang ăn được 1 quân của bạn, đang khoanh tròn.', 'Lời giải đi Pháo đang khoanh tròn.',
  'Bạn đã mở 1 gợi ý.', 'Bạn đã mở 4 gợi ý.', 'Lần gần nhất mở 2 gợi ý.',
  'Xem lại thêm 2 ván nữa để so những ván đầu với những ván gần đây.', 'Số ván có lỗi này: 5 ván đầu tiên so với 5 ván gần nhất bạn đã xem lại.', 'Bạn đã tự tìm lại 1 nước loại này.', 'Trước 4/5, nay 1/5', 'Đỏ đang chiếu ở mọi nước và thế cờ này đã xuất hiện 3 lần. Thêm một lần như vậy nữa là thua.', 'Đen thua: chiếu ở mọi nước và thế cờ này đã xuất hiện 4 lần.', 'Thế cờ này đã xuất hiện 3 lần. Thêm một lần như vậy nữa là hòa.',
  'Hòa: thế cờ này đã xuất hiện 4 lần, hai bên cùng chiếu ở mọi nước.', 'Hòa: thế cờ này đã xuất hiện 4 lần, không bên nào chiếu hay đuổi cùng một quân ở mọi nước.',
  ...['Đỏ', 'Cả hai bên'].map(who => who + ' đe dọa bắt cùng một quân ở mọi nước và thế cờ này đã xuất hiện 4 lần: có thể là đuổi dai. Theo luật, bên đuổi dai phải đổi nước. Luật này có nhiều ngoại lệ nên Cờ Chill không tự xử.'),
  'Máy cấp 3', 'Đen thắng · 31 nước · Xem lại từng nước trên bàn cờ.', 'Mọi ván bạn đang chia sẻ →', '5 chỗ dừng để bạn tự nghĩ, khoảng 5 phút.', '4 chỗ dừng', '30 nước', 'Nước 12/59', 'Đỏ: máy cấp 6. Đen: máy cấp 2. Ván máy đấu máy, lời giảng do Claude (AI) viết.',
  'Nước 2/5 của bạn', 'Bạn đã đi 1/8 nhánh.', 'Bạn tự tìm được 4/5 nước ngay lần đầu.', 'Gợi ý: quân Mã đang được khoanh tròn.', 'Ôn nhánh khai cuộc · Đến hạn', 'Ôn nhánh khai cuộc · Hẹn 14:30 02/11', 'Mở cây khai cuộc →', 'Ôn lại →', 'Luyện lại →',
  'Dữ liệu khách trên máy này có 1 ván và 5 bài đã luyện, 2 lượt nhiều bước. Xác nhận đây là dữ liệu của bạn và chuyển vào tài khoản?',
  'Xe Đen ăn Mã (X1.5)', 'Mã Đỏ tới ô trống (M2.3)', 'Pháo Đen chiếu Tướng (P5.7)', 'Tướng Đỏ ăn Tốt (Tg5.1)', 'Bạn nhỉnh hơn · 120 điểm', 'Đối thủ có lợi rõ · ít nhất 300 điểm', 'Đỏ thắng thế · nhiều nhất 900 điểm', 'Đen hơn rất ít · 1 điểm',
  'Bạn chiếu hết trong 2 nước', 'Đối thủ chiếu hết trong 3 nước hoặc nhanh hơn', 'độ sâu 14', 'Đã vẽ 2 mũi tên', 'Máy còn tính tiếp, trang chỉ hiện 5 nước đầu của dòng này.',
  'Trang gọi là "nhỉnh hơn" từ 50 điểm, "có lợi rõ" từ 200 điểm và "thắng thế" từ 500 điểm. Các mốc này do trang tự đặt.',
  '3 bài đến hạn', '1 bài đã đến lúc ôn', 'Nước bạn chọn: P2-5', 'Phòng 0123456789', 'Bạn cầm Đỏ', 'Bạn cầm Đen · Đỏ đến lượt', 'Bạn đang xem ván · Đen đến lượt',
  'Bạn đề nghị hòa · hiệu lực 15 giây.', 'Đối thủ đề nghị hòa · hiệu lực 15 giây.', 'Bạn đề nghị đi lại.', 'Đối thủ đề nghị đi lại.',
  'Tạm khóa 24 giờ @user_1?', 'Mở khóa @user_1?', 'Hiện lại hồ sơ @user_1?', '1 báo cáo mới · 1 người đã báo trong 90 ngày', '3 báo cáo mới · 2 người đã báo trong 90 ngày', 'Khách · tự hết sau 24 giờ', 'Tài khoản · Chưa xếp hạng sức cờ', 'Cần học tiếp · chưa hoàn thành · Đến hạn', 'Cần học tiếp · chưa hoàn thành · Hẹn 14:30 02/11',
  'Ôn hình đã học · Đến hạn', 'Lịch ôn tính từ 14:30 01/11. Hẹn ôn 14:30 02/11.', 'Bài do chủ website biên tập và duyệt · WXF',
  'Lượt có hỗ trợ hoặc đã xem lời giải. Chưa chấm chất lượng lập luận.', 'Lượt tự thực hiện chuỗi nước. Chưa chấm chất lượng lập luận.',
  'Lời giải theo mẫu hoặc nội dung đã duyệt, dựa trên nước hợp lệ. Pikafish · độ sâu ghi nhận 12 nửa nước. Chưa có AI chấm lập luận. Không dùng điểm này làm xếp hạng.',
  'Lời giải theo mẫu hoặc nội dung đã duyệt, dựa trên nước hợp lệ.  Chưa có AI chấm lập luận. Không dùng điểm này làm xếp hạng.',
  'Trong ván bạn đi X9.5. Tìm kiếm cơ bản gợi ý một phương án để đối chiếu; chưa phải phán quyết chắc chắn về tư duy.',
  'Trong ván bạn đi M8.7. Kết quả tìm kiếm đề xuất một phương án để đối chiếu; chưa phải phán quyết chắc chắn về tư duy.',
  'Biến hợp lệ được tính: P2-5; sau đó M2.3. Chênh lệch 35 điểm centipawn của engine từ cùng thế và cùng bên đi.',
  'Biến hợp lệ được tính: X9.9. Chênh lệch -4 điểm quy ước tìm kiếm nông từ cùng thế và cùng bên đi.',
  'Không đọc được biên bản ở nửa nước 3. Chỉ nhận ký pháp chuẩn, ví dụ P2-5, M8.7, Xt.1; Tượng ghi là V. Chưa hỗ trợ chú thích xen trong ván.',
  'Vị trí ở nửa nước 12', 'Số liệu do thiết bị đồng bộ, chưa được xác minh độc lập. Không dùng tài khoản thử để tuyên bố tác động sản phẩm.',
  'Thống kê ghi nhận từ tài khoản đã đồng bộ · UTC+7', '3 bài đã đến lúc ôn', 'TỰ QUAN SÁT · LƯỢT 2/3', 'TỰ QUAN SÁT · TRƯỚC LỜI GIẢI',
  'Suy nghĩ ban đầu 1:', 'Đỏ đề nghị hòa. Bên còn lại xác nhận trong 15 giây; đồng hồ vẫn chạy.', 'Đen đề nghị hòa. Bên còn lại xác nhận trong 15 giây; đồng hồ vẫn chạy.',
  'Máy gặp sự cố. Đồng hồ tạm dừng; ván chưa bị tính thua. Đang dùng máy cơ bản; gợi ý cần được đối chiếu.',
  'Pikafish · đã kiểm tra 40 vị trí · lượt phân tích nhanh.', 'máy cơ bản · đã kiểm tra 1 vị trí · lượt phân tích kỹ hơn. Đang dùng máy cơ bản; gợi ý cần được đối chiếu.',
  'nước đầu phù hợp mẫu, không hỗ trợ · 3/6 bài', '(3 mục)', 'Đã lưu tự đánh giá. (1 mục)', 'Đến lượt bạn', 'Đến lượt đối thủ', 'Đỏ đến lượt',
  '3 ván · 5 lượt học', 'draft · phiên bản 2',
  'Số đếm từ dữ liệu đã đồng bộ; chưa xác minh kỹ năng, Elo hoặc hiệu quả học. Không dùng tài khoản thử để tuyên bố tác động sản phẩm.', 'Chương 1', '7 chương', '3 hình minh họa · Cơ bản', 'Biến mẫu đã kiểm chứng: 2/5 nửa nước',
  'Cấp 3 · chưa hiệu chỉnh; không phải Elo.', 'Cấp 4', 'Cấp 5 · chưa hiệu chỉnh', 'Đã đổi sang cấp 3 sau 10 ván gần nhất ở cấp 2: 7 thắng, 2 thua.', 'Trung cấp · mức dự kiến · tối đa 3 quyết định', 'Khó · mức dự kiến · tối đa 6 quyết định', 'Khó · mức dự kiến · tối đa 5 lượt của bạn', 'Trung cấp · mức dự kiến · tối đa 4 lượt của bạn',
  // Buttons whose label and arrow are one text at runtime: empty(…, label) prints "label →".
  'Mở thư viện →', 'Chọn bài khác →', 'Quay lại ván →', 'Mở dữ liệu →', 'Mở hành trình →', 'Hành trình →', 'Bài học →', 'Quay lại phòng →',
  'Đỏ đến lượt · bị chiếu', 'Đen đến lượt · bị chiếu',
  'Bạn đi Mã.', 'Máy dùng Xe ăn Pháo và chiếu Tướng.', 'Đối thủ đi Tướng.', 'Đỏ dùng Tốt ăn Sĩ và chiếu hết.', 'Đen đi Tượng và chiếu Tướng.', 'Bạn mất Pháo.', 'Bạn mất Xe, Mã và Tốt, đối thủ mất Tượng và Sĩ.',
  'Nước này bỏ lỡ cơ hội ăn Xe.', 'Bạn ăn được Mã và Tốt mà không mất quân nào.', 'Bạn ăn được Xe, đổi lại mất Pháo.', 'Máy thấy có 1 nước khác cũng tốt như vậy.', 'Có 2 nước khác cũng chiếu hết như vậy.', 'Lúc đó bạn có thể chiếu hết trong 3 nước.',
  'Nước 12 của bạn', 'Trong ván bạn đi: P2.7; sau đó M8/7.', 'Phương án để đối chiếu: Xt.1.', 'Máy trên thiết bị · đã xem lại 24/24 nước', 'Pikafish · đã xem lại 20/41 nước · chỉ những nước gần nhất', 'Pikafish · đã xem lại 20/41 nước · chỉ những nước máy thấy đáng xem nhất', 'Đang quét cả ván 3 / 40', 'Khi ván đã nghiêng hẳn về một bên, trang chỉ nhắc lúc bạn bỏ lỡ chiếu hết trong ba nước.', 'Chưa thấy nước nào đáng học trong ván này', 'Đang kiểm tra vị trí 3 / 20', 'lượt phân tích nhanh.', 'lượt phân tích kỹ hơn.', 'Ván này dài, nên máy chỉ xem 20 nước gần nhất.', 'Ván này dài, nên máy quét nhanh cả ván rồi Pikafish xem kỹ 20 nước đáng xem nhất.', 'Hãy bấm một quân Đỏ trước.', 'Đó là Tướng Đen. Hãy bấm một quân Đỏ trước.',
  'Đã xong 3/7 quân. Mỗi quân một bài đi thử ngắn.', 'Bạn nhận ra 5/7 quân ngay lần đầu', 'Trong 6 nước từng đi chưa tốt, bạn đã tự tìm ra nước tốt hơn ở 2 nước.',
  'Pháo Đen · đi được', 'Tốt Đỏ · ăn được', 'Chỉ đếm lỗi máy tìm được trong 5 ván gần nhất đã xem lại, không phải điểm trình độ.', 'Chỉ đếm lỗi máy tìm được trong 5 ván gần nhất đã xem lại, không phải điểm trình độ. Pikafish thấy nhiều lỗi hơn máy trên thiết bị, nên đừng so hai loại ván với nhau.',
  'Đã làm 4 lần, tự làm được 1 lần.', 'Đã làm 2 lần, chưa tự làm được.', '1 lỗi', '3 lỗi', '1 ghi chú', '4 ghi chú', 'Nước 4 · Đỏ · X2.6', 'Bạn đã đánh dấu 300 bài. Hãy bỏ bớt trước khi đánh dấu thêm.', 'Không chép tự động được. Hãy tự chép: 9/9 w - - 0 1', 'Lần gần nhất: khoảng 3 phút.', 'Tuần 21/12 – 27/12', 'Bạn đã học 3 ngày liền.', 'Bạn học trong 1 ngày: luyện 4 lượt, chơi 2 ván, xem lại 1 ván.', 'Bạn chơi 2 ván, chưa xem lại ván nào.',
  'Bạn tự làm được 3 trong 4 lượt luyện, không cần trợ giúp.', 'Lỗi hay gặp nhất: Mất quân, có ở 2 ván.', 'Tuần trước đó: 1 lượt luyện, 2 ván xem lại.', 'Tìm nước đáng học nhất →', 'Luyện lại nước này →', 'Tự tìm nước tốt hơn →', 'Chơi ngay →'];

test('every interface and server message fragment translates', () => {
  const sources = [];
  for (const f of fs.readdirSync(path.join(ROOT, 'web'))) {
    if (!f.endsWith('.js') || ['curriculum.js', 'fixtures.js', 'content-en.js', 'i18n-en-ui.js'].includes(f)) continue;
    const src = fs.readFileSync(WEB(f), 'utf8');
    for (const lit of literals(src)) {
      if (VI.test(lit)) for (const p of fragments(lit.replace(/\\'/g, "'").replace(/\\"/g, '"'))) sources.push([f, p]);
    }
  }
  // The block for search engines (JSON-LD) is never shown, like the <meta> tags; tools/test_public_pages.cjs checks it.
  for (const p of fragments(fs.readFileSync(WEB('index.html'), 'utf8').replace(/<script type="application\/ld\+json">[^<]*<\/script>/, ''))) sources.push(['index.html', p]);
  for (const p of RUNTIME) sources.push(['runtime', p]);
  const py = [...fs.readdirSync(path.join(ROOT, 'app')).filter(f => f.endsWith('.py')).map(f => path.join(ROOT, 'app', f)), path.join(ROOT, 'co_chill_server.py')];
  for (const file of py) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)) {
      const s = m[1] ?? m[2];
      if (s && VI.test(s)) for (const p of fragments(s.replace(/\{[^}]*\}/g, '\u0000'))) sources.push([path.basename(file), p]);
    }
  }
  const failures = [...new Map(sources.filter(([, p]) => !CODE.test(p) && !KEEP.has(p))
    .filter(([, p]) => VI.test(translate(p).replace(BRAND, ''))).map(([f, p]) => [p, f]))];
  assert.deepStrictEqual(failures, [], 'Untranslated:\n' + failures.map(([p, f]) => `  ${f}: ${p}`).join('\n'));
});

test('Vietnamese notation converts to WXF', () => {
  const cases = { 'P2-5': 'C2=5', 'M8.7': 'H8+7', 'X1/2': 'R1-2', 'Tg5.1': 'K5+1', 'S4.5': 'A4+5', 'V3.5': 'E3+5', 'B7.1': 'P7+1', 'Xt.1': '+R+1', 'Ms/3': '-H-3' };
  for (const [vi, wxf] of Object.entries(cases)) assert.strictEqual(english.notation(vi), wxf, vi);
  assert.strictEqual(english.notation('Chiếu hết'), 'Chiếu hết');
  assert.strictEqual(translate('Khó · mức dự kiến · tối đa 6 quyết định'), 'Hard · estimated difficulty · up to 6 decisions');
  assert.strictEqual(translate('Trung cấp · mức dự kiến · tối đa 3 lượt của bạn'), 'Intermediate · estimated difficulty · up to 3 of your moves');
  assert.strictEqual(translate('Trong ván bạn đi X9.5. Tìm kiếm cơ bản gợi ý một phương án để đối chiếu; chưa phải phán quyết chắc chắn về tư duy.').startsWith('In the game you played R9+5. A basic search'), true);
  assert.strictEqual(translate('Biến hợp lệ được tính: P2-5; sau đó M2.3. Chênh lệch 35 điểm centipawn của engine từ cùng thế và cùng bên đi.').startsWith('Legal line calculated: C2=5; then H2+3.'), true);
  assert.strictEqual(translate('Bạn dùng Pháo ăn Tốt và chiếu Tướng.'), 'You take a Soldier with a Cannon and give check.');
  assert.strictEqual(translate('Máy đi Tướng.'), 'The computer moves the General.');
  assert.strictEqual(translate('Bạn mất Xe, Mã và Tốt, đối thủ mất Sĩ.'), 'You lose a Chariot, a Horse, and a Soldier; your opponent loses an Advisor.');
  assert.strictEqual(translate('Trong ván bạn đi: P2.7; sau đó M8/7.'), 'In the game you played: C2+7; then H8-7.');
  assert.strictEqual(translate('Không đọc được biên bản ở nửa nước 3. Chỉ nhận ký pháp chuẩn, ví dụ P2-5, M8.7, Xt.1; Tượng ghi là V. Chưa hỗ trợ chú thích xen trong ván.').startsWith('Could not read the move record at half-move 3. Only standard'), true);
});

test('no machine coordinates appear in any text a user can read', () => {
  // Moves are stored as a0a1 inside the engine, database and lesson data, so a literal that is only
  // a move or a square is data. Anything with other words around it is text.
  const MACHINE = /(?<![A-Za-z0-9])[a-i][0-9](?:[a-i][0-9])?(?![A-Za-z0-9])/;
  const WORD = /tọa độ|toạ độ|\bcoordinates\b/i;
  const STYLE = /^\s*[#.]|\{/; // CSS selectors and rules mention h1, h2 as tags.
  // A whole FEN (exercise positions in curriculum-pack.js) is data like a move, not text.
  const FEN = /^[1-9kaehrcpbnKAEHRCPBN]{1,9}(?:\/[1-9kaehrcpbnKAEHRCPBN]{1,9}){9} [wb](?: - - \d+ \d+)?$/;
  const unsafe = text => !STYLE.test(text) && !FEN.test(text.trim()) && /\s/.test(text.trim()) && MACHINE.test(text) || WORD.test(text);
  for (const text of ['Xe a2 → a7', 'Nước a3a4 chưa hợp lệ', 'Dùng tọa độ', 'Use coordinates']) assert.strictEqual(unsafe(text), true, text);
  for (const text of ['a3a4', 'P2-5 M8.7', 'Xt.1 hoặc B7t.1', '#main h1', 'Chariots coordinate', '2e2k1C1/4P2h1/e1c6/4Hh3/p8/2Pp5/8P/4rR2E/9/4HK3 w']) assert.strictEqual(unsafe(text), false, text);
  assert.strictEqual(unsafe('Xe e1h6 rồi 2e2k1C1/4P2h1/e1c6/4Hh3/p8/2Pp5/8P/4rR2E/9/4HK3 w'), true, 'a FEN inside a sentence is still checked');
  const found = [];
  const check = (where, text) => { if (unsafe(text)) found.push(where + ': ' + text); };
  for (const f of fs.readdirSync(path.join(ROOT, 'web'))) {
    if (!f.endsWith('.js') || ['i18n-en-ui.js', 'content-en.js'].includes(f)) continue;
    for (const lit of literals(fs.readFileSync(WEB(f), 'utf8'))) {
      for (const part of lit.split(/<[^>]*>|\u0000/)) check(f, part);
      for (const m of lit.matchAll(/(?:placeholder|title|alt)="([^"$]*)"/g)) if (MACHINE.test(m[1])) found.push(f + ': ' + m[1]);
    }
  }
  for (const [vi, en] of Object.entries(english.dictionary)) { check('dictionary key', vi); check('dictionary value', en); }
  for (const [key, entry] of Object.entries(content)) { check(key, entry.vi); check(key, entry.en); }
  for (const file of ['co_chill_server.py', 'app/online_rooms.py', 'app/content_store.py', 'app/cloud_store.py', 'app/player_safety.py', 'app/rules.py']) {
    for (const m of fs.readFileSync(path.join(ROOT, file), 'utf8').matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)) {
      const text = m[1] ?? m[2];
      if (text && VI.test(text)) check(file, text);
    }
  }
  assert.deepStrictEqual(found, [], 'Machine coordinates in user text:\n' + found.join('\n'));
  assert.strictEqual(require(WEB('xiangqi.js')).describe, undefined, 'XQ.describe wrote machine coordinates');
});

test('English follows the glossary', () => {
  const banned = /\b(squares?|Rook|Knight|King|Bishop|practis\w*|centre|colour)\b/;
  const values = [...Object.values(english.dictionary), ...Object.values(content).map(e => e.en), ...model.map(([, en]) => en)];
  const bad = values.filter(v => banned.test(v));
  assert.deepStrictEqual(bad, [], 'Glossary violations: ' + bad.join(' | '));
});

console.log(`${passed}/5 i18n English tests passed`);
