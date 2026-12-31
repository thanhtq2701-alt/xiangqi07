/* Draws app/board_card.png: the parts from which app/board_card.py puts together the picture of a shared game or position.
 *
 *     node tools/draw_board_card.cjs
 *
 * Development only: needs an installed Chrome, Chromium or Edge (tools/browser.cjs), which the server does not. Run it again after a
 * change to the pieces in web/piece-guide.js, their colours in web/style.css, or the logo. The empty card is on top; below it, in one
 * row, are the 14 pieces in the order of PARTS and the two marks of the last move. No row of the file is filtered, so the server
 * reads it with nothing but zlib.
 */
'use strict';
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const {Browser, findBrowser} = require('./browser.cjs');

const ROOT = path.resolve(__dirname, '..'), WEB = path.join(ROOT, 'web'), TARGET = path.join(ROOT, 'app', 'board_card.png');
const WIDTH = 1200, HEIGHT = 630, CELL = 60, LEFT = 330, TOP = 15, PARTS = 'RHEAKCPrheakcp';
const PG = require(path.join(WEB, 'piece-guide.js'));
const inline = (name, type) => `data:${type};base64,${fs.readFileSync(path.join(WEB, name)).toString('base64')}`;

function html() {
  // The colours of the pieces and the board are read from the page's own style sheet, so the card cannot drift away from the site.
  const css = fs.readFileSync(path.join(WEB, 'style.css'), 'utf8').split('\n').filter(line => /^\.guide-(disc|han|board)/.test(line)).join('\n');
  const board = PG.diagram({fen:'4k4/9/9/9/9/9/9/9/9/3K5 w'}).replace(/<g transform.*?<\/g>/gs, '');
  const spots = [...PARTS].map((piece, i) => `<g transform="translate(${i * 50} 0)">${PG.disc(piece)}</g>`).join('');
  const marks = `<circle cx="725" cy="25" r="23.200" fill="none" stroke="#fff" stroke-width="3"/><circle cx="775" cy="25" r="7.500" fill="#fff" stroke="#755a35" stroke-opacity=".45" stroke-width="2"/>`;
  return `<!doctype html><style>@font-face{font-family:Han;src:url(${inline('font-noto-serif-tc-900.woff2', 'font/woff2')});font-weight:900}
    :root{--font-piece:Han}${css}
    body{margin:0;width:${WIDTH}px;height:${HEIGHT + CELL}px;position:relative;overflow:hidden}
    .card{position:absolute;inset:0 0 auto;height:${HEIGHT}px;background:#fbeed5}
    .card>*{position:absolute}.card .guide-board{left:${LEFT}px;top:${TOP}px;width:${CELL * 9}px;height:${CELL * 10}px;border-radius:18px;box-shadow:0 0 0 5px #a9783e}
    .logo{left:14px;top:50%;width:296px;mix-blend-mode:multiply;transform:translateY(-50%)}.pet{right:58px;top:50%;width:210px;transform:translateY(-50%)}
    .parts{position:absolute;left:0;top:${HEIGHT}px;width:${CELL * 16}px;height:${CELL}px}</style>
    <div class="card"><img class="logo" src="${inline('logo-co-chill.webp', 'image/webp')}">${board}<img class="pet" src="${inline('pet-chill.svg', 'image/svg+xml')}"></div>
    <svg class="parts" viewBox="0 0 800 50">${spots}${marks}</svg>`;
}

/** The pixels of a PNG with 8 bits a channel and transparency, which is what the browser gives. */
function pixels(png) {
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20), data = [];
  if (png[24] !== 8 || png[25] !== 6 || png[28] !== 0) throw new Error('Not the kind of PNG that was expected.');
  for (let at = 8; at < png.length;) { const size = png.readUInt32BE(at); if (png.toString('latin1', at + 4, at + 8) === 'IDAT') data.push(png.subarray(at + 8, at + 8 + size)); at += size + 12; }
  const raw = zlib.inflateSync(Buffer.concat(data)), row = width * 4, out = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < row; x++) {
    const left = x < 4 ? 0 : out[y * row + x - 4], up = y ? out[(y - 1) * row + x] : 0, corner = y && x >= 4 ? out[(y - 1) * row + x - 4] : 0;
    const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner);
    out[y * row + x] = raw[y * (row + 1) + 1 + x] + [0, left, up, (left + up) >> 1, a <= b && a <= c ? left : b <= c ? up : corner][raw[y * (row + 1)]];
  }
  return {width, height, out};
}

function write({width, height, out}) {
  const chunk = (name, body) => { const part = Buffer.concat([Buffer.from(name, 'latin1'), body]), size = Buffer.alloc(4), sum = Buffer.alloc(4); size.writeUInt32BE(body.length); sum.writeUInt32BE(zlib.crc32(part)); return Buffer.concat([size, part, sum]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head.set([8, 6, 0, 0, 0], 8);
  const rows = Array.from({length:height}, (_, y) => Buffer.concat([Buffer.from([0]), out.subarray(y * width * 4, (y + 1) * width * 4)]));
  fs.writeFileSync(TARGET, Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows), {level:9})), chunk('IEND', Buffer.alloc(0))]));
}

(async () => {
  const file = findBrowser();
  if (!file) throw new Error('Install Chrome, Chromium or Edge, or name one in CO_CHILL_BROWSER.');
  const browser = await Browser.start(file);
  try {
    const page = await browser.page('about:blank', {width:WIDTH, height:HEIGHT + CELL});
    await page.run(`document.open();document.write(${JSON.stringify(html())});document.close()`);
    await page.run("Promise.all([document.fonts.load('900 27px Han', '車'), ...[...document.images].map(image => image.decode())]).then(() => document.fonts.ready).then(() => true)");
    await page.send('Emulation.setDefaultBackgroundColorOverride', {color:{r:0, g:0, b:0, a:0}});
    write(pixels(Buffer.from((await page.send('Page.captureScreenshot', {format:'png'})).data, 'base64')));
  } finally { await browser.stop(); }
  console.log(`${path.relative(ROOT, TARGET)}: ${fs.statSync(TARGET).size} bytes`);
})().catch(error => { console.error(error.message); process.exitCode = 1; });
