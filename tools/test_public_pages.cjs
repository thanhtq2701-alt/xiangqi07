'use strict';
// The pages that open without the app (tools/build_public_pages.cjs, tools/public_articles.cjs), what search engines read,
// and what a shared link shows.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {FILES, PAGES, page, build} = require('./build_public_pages.cjs');
const {MATE_IN_1, MATE_IN_2, HORSE, NOTATION, FEN, PATTERNS, PATTERN_QUIZ, HORSE_CANNON, HEAVEN, PLAY, OPENING, ENDINGS, ENDING_LINES, WEEK, SETUP} = require('./public_articles.cjs');
const {solve, key:stateKey} = require('./solve_small_endings.cjs');
const XQ = require('../web/xiangqi.js'), CC = require('../web/game-tools.js');
const P = require('../web/piece-guide.js');
const WEB = path.join(__dirname, '..', 'web'), read = file => fs.readFileSync(path.join(WEB, file), 'utf8').replace(/\r\n/g, '\n');
const ALL = PAGES.flatMap(p => Object.values(p.files)), JSON_LD = /<script type="application\/ld\+json">([^<]*)<\/script>/g;
const data = file => [...read(file).matchAll(JSON_LD)].map(m => JSON.parse(m[1])), hidden = html => html.replace(/<details>[\s\S]*?<\/details>/g, '');
const tests = []; const test = (name, fn) => tests.push({name, fn});

test('every page, the sitemap and robots.txt are up to date with the texts and pictures they come from', () => {
  for (const [language, file] of Object.entries(FILES)) assert.ok(read(file) === page(language), `web/${file} is out of date: run node tools/build_public_pages.cjs`);
  const files = build(); assert.deepEqual(Object.keys(files).sort(), [...ALL, 'robots.txt', 'sitemap.xml'].sort());
  for (const [file, text] of Object.entries(files)) assert.ok(read(file) === text, `web/${file} is out of date: run node tools/build_public_pages.cjs`);
});
test('both rules pages have all seven pieces and their boards', () => {
  const boards = 1 + P.ORDER.reduce((sum, kind) => sum + P.EXAMPLES[kind].length, 0);
  for (const file of Object.values(FILES)) {
    const html = read(file), ids = [...html.matchAll(/<section id="([^"]+)"/g)].map(m => m[1]);
    assert.equal(new Set(ids).size, 7, ids.join()); assert.equal(html.match(/class="guide-board"/g).length, boards);
  }
});
test('no page runs a script, and every link leads somewhere', () => {
  const app = fs.readdirSync(WEB).filter(file => /\.js$/.test(file)).map(read).join('\n');
  for (const file of ALL) {
    const html = read(file); assert.equal([...html.matchAll(JSON_LD)].length, 1, file);
    assert.doesNotMatch(html.replace(JSON_LD, ''), /<script|undefined|NaN|\bon[a-z]+="/, file);
    for (const [, route] of html.matchAll(/href="\/(?:\?lang=en)?#([^"]*)"/g)) assert.match(route, /^(?:pieces|lessons|play|setup|online|howto)$/);
    for (const {files} of PAGES) if (!Object.values(files).includes(file)) assert.ok(html.includes(`<a href="${files[/<html lang="en"/.test(html) ? 'en' : 'vi']}">`), `${file} has no link to ${files.vi}`);
    for (const [, target] of html.matchAll(/(?:href="|url\()([\w-]+\.(?:html|svg|woff2))/g)) assert.ok(fs.existsSync(path.join(WEB, target)), target);
  }
});
test('the English pages have no Vietnamese left except the name and the link back', () => {
  for (const {files} of PAGES) { const text = read(files.en).replace(/<style>[\s\S]*?<\/style>/, '').replace(/<a [^>]*lang="vi"[^>]*>[^<]*<\/a>/, '').replace(/Cờ Chill/g, '');
  assert.deepEqual(text.match(/[^<>"]*[ăâđêôơưàáạảãằắặẳẵầấậẩẫèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ][^<>"]*/gi) || [], [], files.en); }
});
const mated = pos => !pos.legalMoves().length && pos.inCheck(), mates = pos => pos.legalMoves().filter(move => mated(pos.play(move)));
test('each mate in 1 has exactly one answer, and it is out of sight until the reader opens it', () => {
  for (const {fen, key} of MATE_IN_1) assert.deepEqual(mates(XQ.Position.fromFen(fen)), [key], fen);
  const vi = read('chieu-het-mot-nuoc.html'); assert.equal(vi.match(/<details>/g).length, MATE_IN_1.length);
  for (const {fen, key} of MATE_IN_1) { const move = CC.notateMove(fen, key); assert.ok(vi.includes(`>${move}<`)); assert.ok(!hidden(vi).includes(`>${move}<`), move); }
  assert.doesNotMatch(hidden(vi), /class="arrow"/); assert.doesNotMatch(hidden(read('xiangqi-mate-in-1.html')), /class="arrow"/);
});
test('each mate in 2 has one first move that wins against every defence, and the page answers each defence', () => {
  for (const [file, {fen, key, replies}] of [...MATE_IN_2.map(p => ['chieu-het-hai-nuoc.html', p]), ...WEEK.filter(p => p.replies).map(p => ['co-the-hom-nay.html', p])]) {
    const pos = XQ.Position.fromFen(fen); assert.deepEqual(mates(pos), [], fen + ' is a mate in 1');
    const wins = pos.legalMoves().filter(move => { const next = pos.play(move), answers = next.legalMoves(); return answers.length > 0 && answers.every(answer => mates(next.play(answer)).length > 0); });
    assert.deepEqual(wins, [key], fen); const next = pos.play(key); assert.ok(next.inCheck());
    assert.deepEqual(Object.keys(replies).sort(), next.legalMoves().sort(), fen);
    // One mating move only: the page shows one, and another would make the reader's own answer look wrong.
    for (const answer of Object.keys(replies)) { const last = next.play(answer), [mate, ...others] = mates(last); assert.deepEqual(others, [], fen + ' ' + answer);
      const text = `<b class="move">${CC.notateMove(next, answer)}</b>: <b class="move">${CC.notateMove(last, mate)}</b> chiếu hết`; assert.ok(read(file).includes(text), text); assert.ok(!hidden(read(file)).includes(text)); }
  }
  for (const file of ['chieu-het-hai-nuoc.html', 'xiangqi-mate-in-2.html', 'co-the-hom-nay.html', 'xiangqi-puzzle-of-the-day.html']) assert.doesNotMatch(hidden(read(file)), /class="arrow"/);
});
test('the mates on the pages are not exercises of the app', () => {
  const app = fs.readdirSync(WEB).filter(file => /\.js$/.test(file)).map(read).join('\n');
  for (const {fen} of [...MATE_IN_1, ...MATE_IN_2, ...PATTERNS, ...PATTERN_QUIZ, ...HORSE_CANNON.quiz, ...HEAVEN.quiz, ...WEEK]) for (const text of [fen, CC.shareFen(fen)]) assert.ok(!app.includes(text.split(' ')[0]), fen);
});
const lineBetween = (a, b) => { // the points strictly between two points on one line, or null
  const [i, j] = [a, b].map(XQ.index).sort((x, y) => x - y), step = i % 9 === j % 9 ? 9 : Math.floor(i / 9) === Math.floor(j / 9) ? 1 : 0;
  return step ? Array.from({length:(j - i) / step - 1}, (_, n) => i + (n + 1) * step) : null; };
const find = (pos, piece) => pos.board.flatMap((p, i) => p === piece ? [XQ.square(i)] : []), without = (pos, square) => { const board = [...pos.board]; board[XQ.index(square)] = '.'; return new XQ.Position(board, pos.turn); };
const SHAPES = { // what makes each picture the pattern it is called, with the board after the last move
  smothered:pos => find(pos, 'a').length === 2 && find(pos, 'C').length === 1 && !find(pos, 'R').length && !find(pos, 'H').length,
  double:pos => { const [k] = find(pos, 'k'), on = find(pos, 'C').map(c => lineBetween(k, c)); return on.length === 2 && on.every(Boolean) && Math.max(...on.map(points => points.filter(i => pos.board[i] !== '.').length)) === 1 && on.some(points => find(pos, 'C').some(c => points.includes(XQ.index(c)))); },
  chariots:pos => find(pos, 'R').length === 2 && !find(pos, 'C').length && find(pos, 'R').every(r => without(pos, r).legalMoves().length > 0),
  general:pos => { const [k] = find(pos, 'k'), [K] = find(pos, 'K'), [r] = find(pos, 'R'); return K[0] === 'e' && k[0] !== 'e' && r[0] === k[0] && pos.board.every((p, i) => i % 9 !== 4 || p === '.' || p === 'K'); },
  angler:pos => /^[cg]7$/.test(find(pos, 'H')[0]) && find(pos, 'R').length === 1 && without(pos, find(pos, 'H')[0]).legalMoves().length > 0,
  'horse-cannon':pos => { const [k] = find(pos, 'k'), [h] = find(pos, 'H'), [c] = find(pos, 'C'), near = lineBetween(k, h), all = lineBetween(k, c); return near?.length === 1 && all?.includes(XQ.index(h)) && all.every(i => i === XQ.index(h) || pos.board[i] === '.'); },
  heaven:pos => { const [k] = find(pos, 'k'), cannons = find(pos, 'C'); return k === 'e9' && cannons.some(c => c[1] === '9') && cannons.some(c => c[0] === 'e') && cannons.every(c => without(pos, c).legalMoves().length > 0); }
};
test('each pattern is a real mate, has one answer, and has the shape its page describes', () => {
  assert.deepEqual(PATTERNS.map(p => p.id).sort(), Object.keys(SHAPES).sort());
  const cases = [...PATTERNS.map(p => [p, p.id]), ...PATTERN_QUIZ.map(p => [p, p.pattern]), [HORSE_CANNON.flat, 'horse-cannon'], ...HORSE_CANNON.quiz.map(p => [p, 'horse-cannon']), ...HEAVEN.quiz.map(p => [p, 'heaven'])];
  for (const [{fen, key}, id] of cases) { const pos = XQ.Position.fromFen(fen); assert.deepEqual(mates(pos), [key], fen); assert.ok(SHAPES[id](pos.play(key)), `${id}: ${fen}`); }
  for (const file of ['sat-phap-co-ban.html', 'ma-hau-phao.html', 'thien-dia-phao.html']) for (const {fen, key} of file[0] === 's' ? PATTERN_QUIZ : file[0] === 'm' ? HORSE_CANNON.quiz : HEAVEN.quiz) { const text = `${CC.notateMove(fen, key)}</b> · `; assert.ok(read(file).includes(text), text); assert.ok(!hidden(read(file)).includes(text), text); }
});
test('what the pattern pages say about blocking and pins is what the rules say', () => {
  const blocked = XQ.Position.fromFen(HORSE_CANNON.blocked.fen); assert.ok(blocked.inCheck()); assert.ok(SHAPES['horse-cannon'](blocked)); assert.deepEqual(blocked.legalMoves(), [HORSE_CANNON.blocked.reply]);
  // Two black pieces stand between each Cannon and the General, and Black has no legal move at all.
  const pinned = XQ.Position.fromFen(HEAVEN.before); assert.equal(HEAVEN.before.split(' ')[0], PATTERNS.find(p => p.id === 'heaven').fen.split(' ')[0]);
  assert.ok(!pinned.inCheck()); assert.deepEqual(pinned.legalMoves(), []);
  for (const cannon of find(pinned, 'C')) assert.equal(lineBetween('e9', cannon).filter(i => pinned.board[i] !== '.').length, 2);
});
test('the week has seven positions, the first two are mates in one', () => {
  assert.equal(WEEK.length, 7); assert.deepEqual(WEEK.map(p => Boolean(p.replies)), [false, false, true, true, true, true, true]);
  for (const {fen, key} of WEEK.slice(0, 2)) { assert.deepEqual(mates(XQ.Position.fromFen(fen)), [key], fen); assert.ok(!hidden(read('co-the-hom-nay.html')).includes(CC.notateMove(fen, key))); }
  const all = [...MATE_IN_1, ...MATE_IN_2, ...PATTERNS, ...PATTERN_QUIZ, ...HORSE_CANNON.quiz, ...HEAVEN.quiz, ...WEEK].map(p => p.fen); assert.equal(new Set(all).size, all.length);
});
test('what the opening pages say about the middle Soldier and the Horse is what the rules say', () => {
  const start = XQ.Position.fromFen(XQ.START_FEN), after = moves => moves.reduce((pos, move) => pos.play(move), start), o = OPENING.line, takes = (pos, square) => pos.legalMoves().filter(move => move.endsWith(square));
  const redAgain = new XQ.Position(after([o[0]]).board, 'w'); assert.ok(redAgain.legalMoves().includes(OPENING.greedy));
  assert.deepEqual(takes(after([o[0], OPENING.careless, OPENING.greedy]), 'e6'), []); assert.deepEqual(takes(after([o[0], o[1], OPENING.greedy]), 'e6'), ['g7e6']);
  for (const horse of ['h9g7', 'b9c7']) { assert.ok(takes(after([o[0], horse, OPENING.greedy]), 'e6').length); assert.ok(read('khai-cuoc-phao-dau.html').includes(CC.notateMove(after([o[0]]), horse))); }
  // Both Horses can take back on the middle Soldier's point once the picture is complete.
  const board = [...after(o.slice(0, 6)).board]; board[XQ.index('e6')] = 'C'; board[XQ.index('e2')] = '.'; assert.deepEqual(takes(new XQ.Position(board, 'b'), 'e6').sort(), ['c7e6', 'g7e6']);
  const horse = moves => new XQ.Position(after(moves).board, 'b').legalMoves().filter(move => move.startsWith('g7')).map(move => move.slice(2));
  assert.ok(!horse(o.slice(0, 7)).some(square => ['f5', 'h5'].includes(square))); assert.ok(['f5', 'h5'].every(square => horse(o.slice(0, 8)).includes(square)));
  assert.ok(new XQ.Position(after(o).board, 'b').legalMoves().includes('h9h6')); // the exchange of Chariots that Black offers
});
test('the endgame page gives the numbers that the rules give, and its lines end with no legal move for Black', () => {
  for (const [red, black] of [['P', ''], ['H', '']]) { const {positions, won, longest} = solve(red, black); assert.deepEqual(ENDINGS.find(e => e.red === red && e.black === black), {red, black, positions, won, longest}); }
  const soldier = solve('P'), value = fen => soldier.all.get(stateKey(XQ.Position.fromFen(fen)));
  for (const [state, win] of soldier.all) if (state.endsWith('w')) assert.equal(win > 0, state.indexOf('P') >= 9, state); // lost only on the last rank
  assert.ok(value(ENDING_LINES.ready.fen) > 0); assert.equal(value(ENDING_LINES.spent.fen), 0);
  for (const {fen, moves} of [ENDING_LINES.soldier, ENDING_LINES.horse]) { const {all} = solve(fen === ENDING_LINES.soldier.fen ? 'P' : 'H'); let pos = XQ.Position.fromFen(fen); for (const move of moves) { const before = all.get(stateKey(pos)); pos = pos.play(move); assert.equal(all.get(stateKey(pos)), before - 1); } assert.deepEqual(pos.legalMoves(), []); assert.ok(!pos.inCheck()); }
  // A Cannon alone never wins: Black has a legal move in every position. The larger rows were solved once with the same tool.
  let count = 0; for (const K of [66, 67, 68, 75, 76, 77, 84, 85, 86]) for (const k of [3, 4, 5, 12, 13, 14, 21, 22, 23]) for (let c = 0; c < 90; c++) { if (c === K || c === k) continue; const board = Array(90).fill('.'); board[K] = 'K'; board[k] = 'k'; board[c] = 'C'; let pos; try { pos = XQ.Position.fromFen(new XQ.Position(board, 'b').fen()); } catch { continue; } count++; assert.ok(pos.legalMoves().length, pos.fen()); }
  assert.ok(count > 4000); assert.equal(ENDINGS.find(e => e.red === 'C' && !e.black).won, 0);
  assert.deepEqual(mates(XQ.Position.fromFen(ENDING_LINES.cannon.fen)), [ENDING_LINES.cannon.key]);
});
test('the board that is set up wrongly differs from the start only where the page says', () => {
  const right = XQ.Position.fromFen(XQ.START_FEN), wrong = XQ.Position.fromFen(SETUP.wrong);
  assert.deepEqual(right.board.flatMap((piece, i) => piece === wrong.board[i] ? [] : [XQ.square(i)]).sort(), ['a0', 'b0', 'h1', 'h2']);
});
test('the pages about playing and reviewing name buttons and numbers that the app really has', () => {
  const app = fs.readdirSync(WEB).filter(file => /\.js$/.test(file)).map(read).join('\n'), english = require('../web/i18n-en-ui.js'), legacy = require('../web/v6-ui.js');
  const quoted = file => [...hidden(read(file)).matchAll(/“([^”]+)”/g)].map(m => m[1]);
  for (const id of ['computer', 'friends', 'review']) { const {files} = PAGES.find(p => p.id === id), vi = quoted(files.vi); assert.ok(vi.length);
    for (const label of vi) assert.ok(app.includes(label), label);
    assert.deepEqual(quoted(files.en), vi.map(label => english.translate(label, value => legacy.t(value, 'en')))); }
  const pos = XQ.Position.fromFen(PLAY.trap.fen), next = pos.play(PLAY.trap.move); assert.ok(next.legalMoves().includes(PLAY.trap.by + PLAY.trap.move.slice(2)));
  const missed = XQ.Position.fromFen(PLAY.missed.fen); assert.ok(missed.legalMoves().includes(PLAY.missed.played)); assert.deepEqual(mates(missed), [PLAY.missed.better]);
  assert.ok(!hidden(read('phan-tich-van-co-tuong.html')).includes('better"'));
  assert.equal(require('../web/experience.js').preferences({}).botLevel, 2);
  for (const text of [/thắng từ 7 ván thì lên[^.]*thua từ 6 ván thì xuống/, /ất kết nối 30 giây/]) { assert.match(app, text); assert.ok(['choi-co-tuong-voi-may.html', 'choi-co-tuong-hai-nguoi.html'].some(file => text.test(read(file))), String(text)); }
});
test('what the Horse page says about numbers, blocked legs and protection is what the rules say', () => {
  const count = example => P.reach(example.fen, example.from).length;
  assert.deepEqual([P.EXAMPLES.h[0], HORSE.edge, HORSE.corner, HORSE.start, ...HORSE.quiz].map(count), [8, 4, 2, 2, 4, 5]);
  assert.ok(P.reach(HORSE.takes.fen, 'e4').includes('d6')); assert.ok(!P.reach(HORSE.cannot.fen, 'd6').includes('e4'));
  assert.equal(HORSE.takes.fen.split(' ')[0], HORSE.cannot.fen.split(' ')[0]);
  for (const example of [HORSE.takes, HORSE.cannot]) for (const square of example.blocked || []) assert.ok(!P.reach(example.fen, example.from).includes(square));
  // "The point nearer the middle gives it more ways to go, and from there it protects the middle Soldier."
  const from = square => { const pos = XQ.Position.fromFen(XQ.START_FEN).play('h0' + square); return new XQ.Position(pos.board, 'w'); };
  const ways = square => from(square).legalMoves().filter(move => move.startsWith(square)).length; assert.ok(ways('g2') > ways('i2'));
  const board = [...from('g2').board]; board[XQ.index('e3')] = 'p'; assert.ok(new XQ.Position(board, 'w').legalMoves().includes('g2e3'));
});
test('the moves on the notation page read back as the moves they stand for', () => {
  const vi = read('doc-bien-ban-co-tuong.html'), en = read('xiangqi-notation.html');
  for (const {fen, move} of [NOTATION.sideways, NOTATION.forward, NOTATION.back, NOTATION.tandem, ...NOTATION.quiz]) { const text = CC.notateMove(fen, move); assert.equal(CC.parseNotation(fen, text), move); assert.ok(vi.includes(`<b class="move">${text}</b>`), text); }
  let pos = XQ.Position.fromFen(XQ.START_FEN); for (const move of NOTATION.opening) pos = pos.play(move);
  for (const text of ['P2-5</b> · Pháo 2 bình 5', 'B7.1</b> · Tốt 7 tiến 1', 'X7/3</b> · Xe 7 thoái 3', 'Xt-5</b> · Xe trước bình 5', 'M5.4</b> · Mã 5 tiến 4', 'V3.5</b> · Tượng 3 tiến 5']) assert.ok(vi.includes(text), text);
  for (const text of ['C2=5</b> · Cannon on file 2, sideways to file 5', 'P7+1</b> · Soldier on file 7, forward 1 point<', 'R7-3</b> · Chariot on file 7, backward 3 points', '+R=5</b> · Front Chariot, sideways to file 5', 'E3+5</b> · Elephant on file 3, forward to file 5']) assert.ok(en.includes(text), text);
  for (const [html, answers] of [[vi, ['M5.4', 'V3.5']], [en, ['H5+4', 'E3+5']]]) for (const text of answers) assert.ok(!hidden(html).includes(text), text);
});
test('every FEN line on the page can be read by the app, and every wrong one is refused', () => {
  const html = read('fen-co-tuong.html');
  for (const fen of [FEN.sample, FEN.quiz, XQ.START_FEN]) { const line = CC.shareFen(fen); assert.ok(html.includes(`<p class="code">${line}</p>`), line); assert.equal(XQ.Position.fromFen(line).fen(), XQ.Position.fromFen(fen).fen()); }
  for (const [line] of FEN.wrong) { assert.throws(() => XQ.Position.fromFen(line), undefined, line); assert.ok(html.includes(line)); }
  assert.ok(!hidden(html).includes(CC.shareFen(FEN.quiz)));
});
test('the data for search engines says what the page says, and claims no ratings, dates or users', () => {
  for (const file of ['index.html', ...ALL]) {
    const html = read(file), [found, ...others] = data(file); assert.deepEqual(others, []); const main = found['@graph'] ? found['@graph'][0] : found;
    assert.equal(main.url, html.match(/<link rel="canonical" href="([^"]+)"/)[1]); assert.equal(main.description, html.match(/<meta property="og:description" content="([^"]+)"/)[1]);
    if (file !== 'index.html') { assert.equal(main.name, html.match(/<h1>([^<]+)<\/h1>/)[1]); assert.equal(main.inLanguage, html.match(/<html lang="(..)"/)[1]); }
    assert.doesNotMatch(JSON.stringify(found), /"(?:aggregateRating|review\w*|date\w*|author|award|interactionStatistic)":/i);
  }
});
test('the sitemap has each public address once, with both languages, and robots.txt points to it', () => {
  const xml = read('sitemap.xml'), listed = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  const pages = fs.readdirSync(WEB).filter(file => /\.html$/.test(file)).map(file => 'https://cochill.vn/' + (file === 'index.html' ? '' : file));
  assert.deepEqual([...listed].sort(), pages.sort()); assert.doesNotMatch(xml, /lastmod|priority/);
  for (const {files} of PAGES) for (const language of ['vi', 'en']) { const html = read(files[language]);
    assert.match(html, new RegExp(`<html lang="${language}">`)); for (const other of ['vi', 'en']) { const at = 'https://cochill.vn/' + files[other]; assert.ok(html.includes(`<link rel="alternate" hreflang="${other}" href="${at}">`)); assert.equal(xml.split(`hreflang="${other}" href="${at}"`).length, 3); } }
  assert.equal(read('robots.txt'), 'User-agent: *\nAllow: /\n\nSitemap: https://cochill.vn/sitemap.xml\n');
  const titles = ALL.map(file => read(file).match(/<title>([^<]+)</)[1]); assert.equal(new Set(titles).size, titles.length);
});
test('a shared link has a title, a text and a picture that is really there, at the size it states', () => {
  for (const file of ['index.html', ...ALL]) {
    const html = read(file), tag = name => html.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]+)"`))?.[1];
    for (const name of ['description', 'og:title', 'og:description', 'og:url', 'og:image']) assert.ok(tag(name), `${file} ${name}`);
    assert.equal(html.match(/<link rel="canonical" href="([^"]+)"/)[1], tag('og:url'));
    assert.equal(tag('og:url'), 'https://cochill.vn/' + (file === 'index.html' ? '' : file));
    assert.equal(tag('og:image'), 'https://cochill.vn/share-co-chill.jpg');
  }
  const jpg = fs.readFileSync(path.join(WEB, 'share-co-chill.jpg')); let i = 2;
  while (![0xC0, 0xC1, 0xC2].includes(jpg[i + 1])) i += 2 + jpg.readUInt16BE(i + 2);
  assert.deepEqual([jpg.readUInt16BE(i + 7), jpg.readUInt16BE(i + 5)], [1200, 630]); assert.ok(jpg.length < 300000);
});

let failed = 0;
for (const {name, fn} of tests) { try { fn(); console.log('PASS ' + name); } catch (error) { failed++; console.error('FAIL ' + name + '\n' + error.stack); } }
console.log(`${tests.length - failed}/${tests.length} public page tests passed`);
process.exitCode = failed ? 1 : 0;
