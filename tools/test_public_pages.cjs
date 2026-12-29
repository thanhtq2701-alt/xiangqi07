'use strict';
// The rules pages that open without the app (tools/build_public_pages.cjs) and what a shared link shows.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {FILES, page} = require('./build_public_pages.cjs');
const P = require('../web/piece-guide.js');
const WEB = path.join(__dirname, '..', 'web'), read = file => fs.readFileSync(path.join(WEB, file), 'utf8').replace(/\r\n/g, '\n');
const tests = []; const test = (name, fn) => tests.push({name, fn});

test('both pages are up to date with the pictures and texts of the app', () => {
  for (const [language, file] of Object.entries(FILES)) assert.ok(read(file) === page(language), `web/${file} is out of date: run node tools/build_public_pages.cjs`);
});
test('each page has all seven pieces, their boards, no script, and links that exist', () => {
  const boards = 1 + P.ORDER.reduce((sum, kind) => sum + P.EXAMPLES[kind].length, 0);
  for (const file of Object.values(FILES)) {
    const html = read(file), ids = [...html.matchAll(/<section id="([^"]+)"/g)].map(m => m[1]);
    assert.equal(new Set(ids).size, 7, ids.join()); assert.equal(html.match(/class="guide-board"/g).length, boards);
    assert.doesNotMatch(html, /<script|undefined|\bon[a-z]+="/);
    for (const [, target] of html.matchAll(/(?:href="|url\()([\w-]+\.(?:html|svg|woff2))/g)) assert.ok(fs.existsSync(path.join(WEB, target)), target);
  }
});
test('the English page has no Vietnamese left except the name and the link back', () => {
  const text = read(FILES.en).replace(/<style>[\s\S]*?<\/style>/, '').replace(/<a [^>]*lang="vi"[^>]*>[^<]*<\/a>/, '').replace(/Cờ Chill/g, '');
  assert.deepEqual(text.match(/[^<>"]*[ăâđêôơưàáạảãằắặẳẵầấậẩẫèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ][^<>"]*/gi) || [], []);
});
test('a shared link has a title, a text and a picture that is really there, at the size it states', () => {
  for (const file of ['index.html', ...Object.values(FILES)]) {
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
