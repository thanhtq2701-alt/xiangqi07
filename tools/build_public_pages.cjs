/* Writes plain pages that open without the app and that search engines can read, each in Vietnamese and in English:
 *   the rules (web/luat-co-tuong.html, web/xiangqi-rules.html), with texts and boards from web/piece-guide.js,
 *   one page for each subject in tools/public_articles.cjs, and web/sitemap.xml and web/robots.txt.
 * The pages run no script; the only <script> is a block of data (JSON-LD) that describes the page to search engines.
 * Run after changing piece-guide.js, its English, or public_articles.cjs: node tools/build_public_pages.cjs
 * tools/test_public_pages.cjs fails when a file is out of date. */
'use strict';
const fs = require('node:fs'), path = require('node:path');
const WEB = path.join(__dirname, '..', 'web'), SITE = 'https://cochill.vn/';
const XQ = require(path.join(WEB, 'xiangqi.js')), P = require(path.join(WEB, 'piece-guide.js'));
const english = require(path.join(WEB, 'i18n-en-ui.js')), legacy = require(path.join(WEB, 'v6-ui.js'));
english.addEntries(Object.values(require(path.join(WEB, 'content-en.js'))).map(entry => [entry.vi, entry.en]));
const CC = require(path.join(WEB, 'game-tools.js')), {ARTICLES} = require('./public_articles.cjs');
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
.guide-piece{display:block;flex:none;width:58px;height:58px}.guide-disc{fill:currentColor}.guide-disc.red{color:#b8322a}.guide-disc.black{color:#231c16}.guide-disc .edge{fill:#a9783e}.guide-disc .top{fill:#f7e6c2}.guide-disc .ring{fill:none;stroke:currentColor;stroke-width:1.5}.guide-han{font-family:'Noto Serif TC',serif;font-weight:900}.guide-board{display:block;width:100%;height:auto;border-radius:14px}.wood{fill:#f1d6a4}.grid{fill:none;stroke:#7a5230;stroke-width:1.6}.river{fill:#cfe3e6;opacity:.55}.palace{fill:rgba(200,150,62,.34)}.zone{font:700 19px 'Be Vietnam Pro',Arial,sans-serif;fill:#5b3b1e}.start{fill:rgba(47,107,79,.2);stroke:#2f6b4f;stroke-width:3}.go{fill:#2f6b4f;stroke:#fff8ee;stroke-width:2}.take{fill:none;stroke:#b8322a;stroke-width:4}.stop{fill:none;stroke:#8e2219;stroke-width:5;stroke-linecap:round}.stop.under{stroke:#fff8ee;stroke-width:9}.cause{fill:none;stroke:#c8963e;stroke-width:4;stroke-dasharray:7 5}
.arrow{fill:none;stroke:#c26a12;stroke-width:9;stroke-linecap:round;opacity:.9}.arrow-head{fill:#c26a12;opacity:.95}.arrow.better{stroke:#2f6b4f}.arrow-head.better{fill:#2f6b4f}details{margin:14px 0 24px;border-top:1px solid #ead9bd;padding-top:12px}summary{display:inline-block;padding:9px 16px;border-radius:12px;border:2px solid #b8322a;color:#8e2219;font-weight:700;cursor:pointer}details>p{margin-top:14px}table{border-collapse:collapse;margin:0 0 14px;max-width:100%}th,td{padding:7px 12px;border:1px solid #ead9bd;text-align:left;vertical-align:top}th{background:#f7eedd}@media(max-width:360px){th,td{padding:6px 5px}}.code{font-family:Consolas,Menlo,monospace;overflow-wrap:anywhere}p.code{padding:10px 14px;border-radius:12px;background:#f7eedd}.move,b.code{white-space:nowrap}.files{display:grid;grid-template-columns:repeat(9,1fr);text-align:center;font-weight:700;color:#5b3b1e}ol{margin:0 0 12px;padding-left:24px}.links{columns:2 280px}`;
const PAGES = [{id:'rules', files:FILES, title:[COPY.vi.title, COPY.en.title]}, ...ARTICLES];
const jsonLd = data => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
// What a page says about itself to search engines: only what can be seen on the page. No ratings, dates or numbers of users.
function about(language, title, description, url) {
  const home = SITE + (language === 'en' ? '?lang=en' : '');
  return jsonLd({'@context':'https://schema.org', '@graph':[
    {'@type':'LearningResource', name:title, description, url, inLanguage:language, isAccessibleForFree:true, educationalLevel:language === 'en' ? 'Beginner' : 'Người mới', isPartOf:{'@type':'WebSite', name:'Cờ Chill', url:SITE}},
    {'@type':'BreadcrumbList', itemListElement:[{'@type':'ListItem', position:1, name:'Cờ Chill', item:home}, {'@type':'ListItem', position:2, name:title, item:url}]}]});
}
function head(language, files, title, description) {
  const url = SITE + files[language];
  return `<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#b8322a">
<title>${title} · Cờ Chill</title>
<meta name="description" content="${escape(description)}">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="vi" href="${SITE + files.vi}">
<link rel="alternate" hreflang="en" href="${SITE + files.en}">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Cờ Chill">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:image" content="${SITE}share-co-chill.jpg">
<meta name="twitter:card" content="summary_large_image">
${about(language, title, description, url)}
<style>${STYLE}</style>
</head>`;
}
const more = (language, id) => `<section><h2>${language === 'en' ? 'Read more' : 'Đọc thêm'}</h2><ul class="links">${PAGES.filter(p => p.id !== id).map(p => `<li><a href="${p.files[language]}">${escape(p.title[language === 'en' ? 1 : 0])}</a></li>`).join('')}</ul></section>`;
function page(language) {
  const c = COPY[language], isEnglish = language === 'en', other = isEnglish ? 'vi' : 'en';
  const t = text => isEnglish ? english.translate(text, value => legacy.t(value, 'en')) : text;
  // Labels inside the pictures: the text nodes and aria-labels that piece-guide.js writes in Vietnamese.
  const svg = markup => isEnglish ? markup.replace(/aria-label="([^"]*)"/g, (_, text) => `aria-label="${escape(t(text))}"`).replace(/>([^<>]+)<\/text>/g, (_, text) => `>${escape(t(text))}</text>`) : markup;
  const pieces = P.ORDER.map(kind => { const info = P.PIECES[kind];
    return `<section id="piece-${kind}"><div class="head">${svg(P.picture(kind.toUpperCase(), 'han', isEnglish))}${svg(P.picture(kind, 'han', isEnglish))}<h2>${escape(t(info.name))}</h2></div><p>${escape(t(info.move))}</p><p>${escape(t(info.block))}</p><div class="boards">${P.EXAMPLES[kind].map(example => `<figure>${svg(P.diagram(example, 'han', isEnglish))}<figcaption>${escape(t(example.note))}</figcaption></figure>`).join('')}</div><p class="note" style="margin-top:14px">${escape(t(info.han))}</p></section>`; }).join('\n');
  const home = isEnglish ? '/?lang=en' : '/';
  return `${head(language, FILES, c.title, c.description)}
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
${more(language, 'rules')}
</main>
<footer><p class="note">${c.made}</p></footer>
</body>
</html>
`;
}
const mated = pos => !pos.legalMoves().length && pos.inCheck();
// The words of one move, from its notation: "Pháo 2 bình 5", "Cannon on file 2, sideways to file 5".
const DIRECTIONS = {'.':['tiến', 'forward'], '/':['thoái', 'backward'], '-':['bình', 'sideways']}, STACK = {t:['trước', 'Front'], s:['sau', 'Rear']};
function article(entry, language) {
  const isEnglish = language === 'en', other = isEnglish ? 'vi' : 'en', L = (vi, en) => isEnglish ? en : vi;
  const home = isEnglish ? '/?lang=en' : '/', title = L(...entry.title), description = L(...entry.description);
  const name = (letter, sided) => { const vi = P.nameOf(letter), text = L(vi, english.translate(vi, value => legacy.t(value, 'en')));
    return !sided ? text : L(`${text} ${letter === letter.toLowerCase() ? 'Đen' : 'Đỏ'}`, `${letter === letter.toLowerCase() ? 'black' : 'red'} ${text}`); };
  const plain = (value, move) => { const text = CC.notateMove(value, move); return isEnglish ? english.notation(text) : text; };
  const h = {name, mated, plain,
    link:id => { const target = PAGES.find(p => p.id === id); return `<a href="${target.files[language]}">${escape(L(...target.title))}</a>`; },
    move:(value, move) => `<b class="move">${escape(plain(value, move))}</b>`,
    say:(value, move) => {
      const pos = typeof value === 'string' ? XQ.Position.fromFen(value) : value, piece = name(pos.board[XQ.index(move.slice(0, 2))]);
      const [, from, sign, end] = CC.notateMove(pos, move).match(/^(?:Tg|[SVXMPB])([1-9ts])([./-])([1-9])$/), [vi, en] = DIRECTIONS[sign];
      const steps = sign !== '-' && !'aeh'.includes(pos.board[XQ.index(move.slice(0, 2))].toLowerCase());
      return isEnglish ? `${STACK[from] ? `${STACK[from][1]} ${piece}` : `${piece} on file ${from}`}, ${en} ${steps ? `${end} point${end === '1' ? '' : 's'}` : `to file ${end}`}` : `${piece} ${STACK[from] ? STACK[from][0] : from} ${vi} ${end}`;
    },
    board:(example, caption, numbered) => {
      const files = numbers => numbered ? `<div class="files" aria-hidden="true">${numbers.map(n => `<span>${n}</span>`).join('')}</div>` : '';
      return `<figure>${files([1,2,3,4,5,6,7,8,9])}${P.diagram({...example, note:escape(example.note)}, 'han', isEnglish)}${files([9,8,7,6,5,4,3,2,1])}${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>`;
    },
    // Moves from one position as a table, Red on the left, with each move in words.
    line:(moves, fen = XQ.START_FEN) => { let pos = XQ.Position.fromFen(fen); const cells = moves.map(move => { const cell = `${h.move(pos, move)}<br><span class="note">${h.say(pos, move)}</span>`; pos = pos.play(move); return cell; });
      return h.table([L('Nước', 'Move'), L('Đỏ', 'Red'), L('Đen', 'Black')], cells.filter((_, i) => i % 2 === 0).map((cell, i) => [String(i + 1), cell, cells[i * 2 + 1] || ''])); },
    checked:[L('Ai kiểm tra các nước này?', 'Who checked these moves?'), `<p>${L('Pikafish, một máy chơi cờ mạnh, đã xét từng nước trong bảng: nước nào cũng nằm trong bốn lựa chọn đầu của nó, và hai bên gần ngang nhau. Đó không phải là cách duy nhất. Đối thủ đi khác thì hãy nghĩ lại từ đầu, đừng đi theo trí nhớ.', 'Pikafish, a strong engine, looked at every move in the table: each was among its first four choices, and the two sides stay close to equal. It is not the only way to play. If your opponent plays something else, think again instead of following the table.')}</p>`],
    // Positions to solve, Red to move: the answer has the move, its picture and the reason.
    solve:list => list.map(({fen, key, why}, i) => `<div class="boards">${h.board({fen, note:L(`Thế ${i + 1}, Đỏ đi trước`, `Position ${i + 1}, Red to move`)}, L(`Thế ${i + 1}. Đỏ đi trước, chiếu hết trong một nước.`, `Position ${i + 1}. Red to move, mate in one.`))}</div>${h.answer(`<p>${h.move(fen, key)} · ${h.say(fen, key)}</p><div class="boards">${h.board({fen, arrow:[key.slice(0, 2), key.slice(2)], note:L('Lời giải', 'Answer')}, '')}<p>${L(...why)}</p></div>`)}`).join(''),
    answer:html => `<details><summary>${L('Xem đáp án', 'Show the answer')}</summary>${html}</details>`,
    table:(columns, rows) => `<table><thead><tr>${columns.map(text => `<th scope="col">${text}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table>`};
  return `${head(language, entry.files, title, description)}
<body>
<header><a class="brand" href="${home}">Cờ Chill</a><a href="${entry.files[other]}" hreflang="${other}" lang="${other}">${COPY[language].other}</a></header>
<main>
<h1>${title}</h1>
<p>${L(...entry.lead)}</p>
${entry.sections(L, h).map(([heading, html]) => `<section><h2>${heading}</h2>${html}</section>`).join('\n')}
<section><h2>${L('Tự tay thử', 'Try it yourself')}</h2><a class="button" href="${home}${entry.link}">${L(...entry.button)}</a> <span class="note">${COPY[language].tryNote}</span></section>
${more(language, entry.id)}
</main>
<footer><p class="note">${COPY[language].made} ${L('Chưa có chuyên gia cờ tướng nào duyệt trang này.', 'No Xiangqi expert has reviewed this page.')}</p></footer>
</body>
</html>
`;
}
// Every public address, with the same page in the other language. No dates: the build does not know when a text last changed.
function sitemap() {
  const pair = files => ['vi', 'en'].map(language => `<xhtml:link rel="alternate" hreflang="${language}" href="${SITE + files[language]}"/>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
<url><loc>${SITE}</loc></url>
${PAGES.flatMap(({files}) => ['vi', 'en'].map(language => `<url><loc>${SITE + files[language]}</loc>${pair(files)}</url>`)).join('\n')}
</urlset>
`;
}
// Nothing is closed to search engines: the front page needs /api/ to draw itself, and /api/ holds no page to list.
const ROBOTS = `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`;
// File name -> text, for everything this tool writes.
function build() {
  const files = {};
  for (const language of ['vi', 'en']) { files[FILES[language]] = page(language); for (const entry of ARTICLES) files[entry.files[language]] = article(entry, language); }
  return {...files, 'sitemap.xml':sitemap(), 'robots.txt':ROBOTS};
}
module.exports = {FILES, PAGES, page, build};
if (require.main === module) for (const [file, text] of Object.entries(build())) { fs.writeFileSync(path.join(WEB, file), text); console.log('Wrote web/' + file); }
