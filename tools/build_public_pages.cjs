/* Writes the rules of Xiangqi as plain pages that open without the app and that search engines can read:
 *   web/luat-co-tuong.html (Vietnamese) and web/xiangqi-rules.html (English).
 * Texts and boards come from web/piece-guide.js, so they match the pictures inside the app. The pages load no script.
 * Run after changing piece-guide.js or its English: node tools/build_public_pages.cjs
 * tools/test_public_pages.cjs fails when the two files are out of date. */
'use strict';
const fs = require('node:fs'), path = require('node:path');
const WEB = path.join(__dirname, '..', 'web'), SITE = 'https://cochill.vn/';
const XQ = require(path.join(WEB, 'xiangqi.js')), P = require(path.join(WEB, 'piece-guide.js'));
const english = require(path.join(WEB, 'i18n-en-ui.js')), legacy = require(path.join(WEB, 'v6-ui.js'));
english.addEntries(Object.values(require(path.join(WEB, 'content-en.js'))).map(entry => [entry.vi, entry.en]));
const FILES = {vi:'luat-co-tuong.html', en:'xiangqi-rules.html'};
const escape = value => String(value).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const COPY = {
  vi:{title:'Luật cờ tướng bằng hình cho người mới', description:'Cách đi của bảy quân cờ tướng, mỗi quân có hình bàn cờ: chỗ đi được, quân ăn được, lúc nào bị cản. Kèm cách thắng một ván.',
    lead:'Chấm xanh là chỗ đi được. Vòng đỏ là quân ăn được. Dấu chéo là chỗ không tới được.', try:'Đi thử từng quân trên bàn cờ →', tryNote:'Miễn phí, không cần tài khoản.', other:'Read this page in English',
    board:'Bàn cờ và mục tiêu', start:'Bàn cờ lúc bắt đầu ván', points:['Quân đứng trên giao điểm của các đường kẻ, không đứng trong ô vuông.', 'Sông là dải ngang ở giữa. Tượng không qua được; Tốt qua rồi thì mạnh hơn.', 'Cung là khung có hai đường chéo. Tướng và Sĩ chỉ ở trong đó.', 'Đỏ đi trước. Mỗi lượt đi một quân.', 'Mục tiêu: làm Tướng đối phương không còn đường thoát.'],
    end:'Chiếu và hết ván', ending:['Đe dọa ăn Tướng gọi là chiếu. Không được đi nước khiến Tướng mình bị chiếu.', 'Bị chiếu thì phải gỡ ngay: dời Tướng, ăn quân đang chiếu, hoặc lấy quân khác che lại.', 'Bị chiếu mà không gỡ được là thua. Đến lượt mà không còn nước đi hợp lệ cũng thua.', 'Luật xử lặp nước khi thi đấu có nhiều trường hợp riêng, trang này không nói tới.'],
    next:'Biết luật rồi thì làm gì?', nextText:'Chơi một ván với máy. Sau ván, Cờ Chill tìm một nước đáng học để bạn tự nghĩ ra nước tốt hơn.', play:'Mở Cờ Chill →', made:'Hình vẽ, thế cờ và câu chữ ở trang này do AI (Claude) soạn. Chỗ quân đi được do bộ luật của ứng dụng tính.', red:'Đỏ', black:'Đen'},
  en:{title:'Xiangqi (Chinese chess) rules in pictures', description:'How each of the seven Xiangqi pieces moves, with boards that show where it can go, what it can take and what blocks it. Plus how a game is won.',
    lead:'Green dot: a point the piece can move to. Red ring: a piece it can take. Cross: a point it cannot reach.', try:'Try each piece on a board →', tryNote:'Free, no account needed.', other:'Đọc trang này bằng tiếng Việt',
    board:'The board and the goal', start:'The board at the start of a game', points:['Pieces stand on the points where lines meet, not inside the squares.', 'The river is the band across the middle. Elephants cannot cross it; Soldiers grow stronger once they do.', 'The palace is the frame with two diagonals. The General and the Advisors stay inside it.', 'Red moves first. Each turn moves one piece.', 'The goal: leave the enemy General with no escape.'],
    end:'Check and the end of the game', ending:['A threat to take the General is a check. You may not make a move that leaves your own General in check.', 'A check must be answered at once: move the General, take the piece that gives check, or put another piece in the way.', 'If you cannot answer a check, you lose. If it is your turn and you have no legal move, you also lose.', 'Tournament rules on repeated moves have many special cases; this page does not cover them.'],
    next:'You know the rules. What now?', nextText:'Play a game against the computer. Afterwards, Cờ Chill finds one move worth learning from and lets you look for a better one yourself.', play:'Open Cờ Chill →', made:'The pictures, positions and texts on this page were made by AI (Claude). The points a piece can reach are calculated by the rules of the app.', red:'Red', black:'Black'}
};
const STYLE = `@font-face{font-family:'Be Vietnam Pro';src:url(font-be-vietnam-pro-400.woff2) format('woff2');font-weight:400;font-display:swap}@font-face{font-family:'Be Vietnam Pro';src:url(font-be-vietnam-pro-700.woff2) format('woff2');font-weight:700;font-display:swap}@font-face{font-family:'Noto Serif TC';src:url(font-noto-serif-tc-900.woff2) format('woff2');font-weight:900;font-display:swap}
*{box-sizing:border-box}body{margin:0;background:#f7eedd;color:#33241a;font:18px/1.65 'Be Vietnam Pro',Arial,sans-serif}main,header,footer{max-width:1000px;margin:0 auto;padding:0 20px}header{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center;justify-content:space-between;padding-top:18px}a{color:#8e2219}h1{margin:26px 0 10px;font-size:clamp(28px,5vw,42px);line-height:1.2}h2{margin:0 0 10px;font-size:25px;line-height:1.3}p{margin:0 0 12px}.brand{font-weight:700;font-size:21px;text-decoration:none}.button{display:inline-block;margin:6px 0;padding:13px 22px;border-radius:14px;background:#b8322a;color:#fff;font-weight:700;text-decoration:none}.button+.note{display:block}.button:hover{background:#8e2219}.note{color:#6d5847;font-size:16px}section{margin:22px 0;padding:22px;border-radius:20px;background:#fffaf0;border:1px solid #ead9bd}.head{display:flex;gap:12px;align-items:center;margin-bottom:10px}.head h2{margin:0}.boards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:18px;margin-top:14px}figure{margin:0;max-width:400px}figcaption{margin-top:8px;color:#6d5847;font-size:16px}li{margin-bottom:6px}ul{margin:0;padding-left:22px}footer{padding-bottom:40px}:focus-visible{outline:3px solid #2f6b4f;outline-offset:3px}
.guide-piece{display:block;flex:none;width:58px;height:58px}.guide-disc{fill:currentColor}.guide-disc.red{color:#b8322a}.guide-disc.black{color:#231c16}.guide-disc .edge{fill:#a9783e}.guide-disc .top{fill:#f7e6c2}.guide-disc .ring{fill:none;stroke:currentColor;stroke-width:1.5}.guide-han{font-family:'Noto Serif TC',serif;font-weight:900}.guide-board{display:block;width:100%;height:auto;border-radius:14px}.wood{fill:#f1d6a4}.grid{fill:none;stroke:#7a5230;stroke-width:1.6}.river{fill:#cfe3e6;opacity:.55}.palace{fill:rgba(200,150,62,.34)}.zone{font:700 19px 'Be Vietnam Pro',Arial,sans-serif;fill:#5b3b1e}.start{fill:rgba(47,107,79,.2);stroke:#2f6b4f;stroke-width:3}.go{fill:#2f6b4f;stroke:#fff8ee;stroke-width:2}.take{fill:none;stroke:#b8322a;stroke-width:4}.stop{fill:none;stroke:#8e2219;stroke-width:5;stroke-linecap:round}.stop.under{stroke:#fff8ee;stroke-width:9}.cause{fill:none;stroke:#c8963e;stroke-width:4;stroke-dasharray:7 5}`;
function page(language) {
  const c = COPY[language], isEnglish = language === 'en', other = isEnglish ? 'vi' : 'en';
  const t = text => isEnglish ? english.translate(text, value => legacy.t(value, 'en')) : text;
  // Labels inside the pictures: the text nodes and aria-labels that piece-guide.js writes in Vietnamese.
  const svg = markup => isEnglish ? markup.replace(/aria-label="([^"]*)"/g, (_, text) => `aria-label="${escape(t(text))}"`).replace(/>([^<>]+)<\/text>/g, (_, text) => `>${escape(t(text))}</text>`) : markup;
  const pieces = P.ORDER.map(kind => { const info = P.PIECES[kind];
    return `<section id="piece-${kind}"><div class="head">${svg(P.picture(kind.toUpperCase(), 'han', isEnglish))}${svg(P.picture(kind, 'han', isEnglish))}<h2>${escape(t(info.name))}</h2></div><p>${escape(t(info.move))}</p><p>${escape(t(info.block))}</p><div class="boards">${P.EXAMPLES[kind].map(example => `<figure>${svg(P.diagram(example, 'han', isEnglish))}<figcaption>${escape(t(example.note))}</figcaption></figure>`).join('')}</div><p class="note" style="margin-top:14px">${escape(t(info.han))}</p></section>`; }).join('\n');
  const home = isEnglish ? '/?lang=en' : '/', url = SITE + FILES[language];
  return `<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#b8322a">
<title>${c.title} · Cờ Chill</title>
<meta name="description" content="${escape(c.description)}">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="vi" href="${SITE + FILES.vi}">
<link rel="alternate" hreflang="en" href="${SITE + FILES.en}">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Cờ Chill">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${escape(c.title)}">
<meta property="og:description" content="${escape(c.description)}">
<meta property="og:image" content="${SITE}share-co-chill.jpg">
<meta name="twitter:card" content="summary_large_image">
<style>${STYLE}</style>
</head>
<body>
<header><a class="brand" href="${home}">Cờ Chill</a><a href="${FILES[other]}" hreflang="${other}" lang="${other}">${c.other}</a></header>
<main>
<h1>${c.title}</h1>
<p>${c.lead}</p>
<p><a class="button" href="${home}#pieces">${c.try}</a> <span class="note">${c.tryNote}</span></p>
<section><h2>${c.board}</h2><div class="boards"><figure>${svg(P.diagram({fen:XQ.START_FEN, note:'Bàn cờ lúc bắt đầu ván', named:true}, 'han', isEnglish))}<figcaption>${c.start}</figcaption></figure><ul>${c.points.map(text => `<li>${text}</li>`).join('')}</ul></div></section>
${pieces}
<section><h2>${c.end}</h2><ul>${c.ending.map(text => `<li>${text}</li>`).join('')}</ul></section>
<section><h2>${c.next}</h2><p>${c.nextText}</p><a class="button" href="${home}">${c.play}</a></section>
</main>
<footer><p class="note">${c.made}</p></footer>
</body>
</html>
`;
}
module.exports = {FILES, page};
if (require.main === module) for (const [language, file] of Object.entries(FILES)) { fs.writeFileSync(path.join(WEB, file), page(language)); console.log('Wrote web/' + file); }
