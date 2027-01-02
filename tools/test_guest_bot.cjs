'use strict';
// The opponent on this device (web/guest-bot.js), for a learner without an account. Chance is replaced by a fixed list of
// numbers, so every run plays the same games.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const XQ = require('../web/xiangqi.js');
const Bot = require('../web/guest-bot.js');
const Tree = require('../web/opening-tree.js');
const WEB = path.join(__dirname, '../web');
const tests = []; const test = (name, fn) => tests.push({name, fn});
const SLOW = 30000;  // milliseconds: a busy computer may not change an answer
function dice(seed) { return () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296; }
const at = fen => XQ.Position.fromFen(fen);
// Every answer the bot can give in this position.
function answers(fen, options = {}) { const random = dice(1); return new Set(Array.from({length:60}, () => Bot.choose(at(fen), {random, maxMs:SLOW, ...options}).move)); }
function game(first, second, plies) {
  let pos = at(XQ.START_FEN); const history = [];
  while (history.length < plies && !pos.status().over) {
    const move = (pos.turn === 'w' ? first : second)(pos, history), before = pos.fen(); pos = pos.play(move); history.push({move, before, after:pos.fen()});
  }
  return {pos, history, moves:history.map(step => step.move)};
}
const bot = random => (pos, history) => Bot.choose(pos, {history, random, maxMs:SLOW}).move;
const old = pos => XQ.analyze(pos, {depth:1, maxMs:SLOW}).bestMove;

test('the first moves come from the opening tree, on either side of the board', () => {
  assert.deepEqual([...answers(XQ.START_FEN)].sort(), ['b2e2', 'h2e2']);
  const cannon = at(XQ.START_FEN).play('h2e2').fen(), mirrored = at(XQ.START_FEN).play('b2e2').fen(), mirror = move => move.replace(/[a-i]/g, file => String.fromCharCode(202 - file.charCodeAt(0)));
  const replies = [...answers(cannon)].sort(); assert.ok(replies.length);
  for (const reply of replies) assert.ok(Tree.BRANCHES.some(branch => branch.moves[0] === 'h2e2' && branch.moves[1] === reply), reply);
  assert.deepEqual([...answers(mirrored)].sort(), replies.map(mirror).sort());
  assert.equal(Bot.choose(at(cannon), {random:dice(1)}).depth, 0);
});
test('it takes a Chariot that is free and leaves a protected Soldier alone', () => {
  assert.deepEqual([...answers('r4k3/9/9/9/R8/9/9/9/9/3K5 w')], ['a5a9']);
  assert.ok(!answers('3k5/4r4/9/4p4/9/9/4R4/9/9/5K3 w').has('e3e6'));
});
test('it gives mate when it can mate at once', () => {
  for (const move of answers('4k4/R8/1R7/9/9/9/9/9/9/3K5 w')) assert.equal(at('4k4/R8/1R7/9/9/9/9/9/9/3K5 w').play(move).status().over, true, move);
});
test('every move of whole games is legal, and the same Soldier does not march down the edge', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const random = dice(seed), {moves} = game(bot(random), bot(random), 60);  // play() refuses an illegal move
    for (const side of [0, 1]) {
      const own = moves.filter((_, ply) => ply % 2 === side).slice(0, 10), moved = new Set(own.map(move => move.slice(0, 2)).filter(from => !own.some(move => move.slice(2) === from)));
      assert.ok(moved.size >= 4, `only ${moved.size} pieces were moved: ${own.join(' ')}`);
    }
  }
});
test('it does not repeat a position while another good move is there', () => {
  const fens = [1, 2, 3].map(seed => game(bot(dice(seed)), bot(dice(seed + 10)), 30).pos.fen()), fen = fens.find(one => answers(one).size > 2), all = answers(fen);
  for (const move of all) { const after = at(fen).play(move).fen(); assert.ok(!answers(fen, {history:[{move, before:fen, after}]}).has(move), move); }
});
test('it beats the search it replaces', () => {
  for (let seed = 1; seed <= 4; seed++) {
    const random = dice(seed), red = seed % 2 === 1, {pos} = game(red ? bot(random) : old, red ? old : bot(random), 160), status = pos.status();
    const lead = XQ.evaluate(pos) * (pos.turn === (red ? 'w' : 'b') ? 1 : -1);
    assert.ok(status.over ? status.winner === (red ? 'w' : 'b') : lead > 1000, `game ${seed}: ${pos.fen()}`);
  }
});
test('the page loads it after the other files, and plays without it until then', () => {
  const index = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8'), app = fs.readFileSync(path.join(WEB, 'app.js'), 'utf8');
  assert.match(index, /<script type="text\/plain" data-guest-bot src="guest-bot\.js\?v=[0-9a-f]{8}"><\/script>/); assert.doesNotMatch(index, /<script src="guest-bot/);
  assert.match(app, /bot\?bot\.choose\(pos,\{history:g\.moves,depth\}\):XQ\.analyze\(/);
});

let passed = 0;
for (const {name, fn} of tests) { try { fn(); passed++; console.log('ok - ' + name); } catch (error) { console.error('FAIL ' + name + '\n' + (error.stack || error)); process.exitCode = 1; } }
console.log(`${passed}/${tests.length} guest opponent tests passed`);
