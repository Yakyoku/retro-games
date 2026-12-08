// 自走 124: tick の進まないフレームの間に押して離した短い押下でも 1 発撃てる（TapLatch）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step } from '../shared/game-core.js';
import { TapLatch } from '../shared/tap-latch.js';

const shots = (s) => s.shots.filter((o) => o.owner === 'p').length;
function run(useLatch) {
  const s = createGame({ invincible: true }); const L = new TapLatch();
  for (let i = 0; i < 80; i++) step(s, {}); // 入場が終わるまで
  s.shots.length = 0;
  // フレーム列: [入力, その間に進む tick 数]。押して離すまでのフレームでは tick が進まない（ヒットストップ・120Hz）
  const frames = [[{ fire: true }, 0], [{}, 0], [{}, 1], [{}, 1]];
  for (const [inp, n] of frames) { if (useLatch) L.feed(inp); for (let k = 0; k < n; k++) step(s, useLatch ? L.forStep(inp) : inp); }
  return shots(s);
}
test('短い押下: 取っておく仕組みなしでは消え、ありでは 1 発', () => {
  assert.equal(run(false), 0);
  assert.equal(run(true), 1);
});
test('押しっぱなしは 1 発だけ（溜めに入る）・連打は押した数だけ', () => {
  const s = createGame({ invincible: true }); const L = new TapLatch();
  for (let i = 0; i < 80; i++) step(s, {});
  s.shots.length = 0;
  for (let i = 0; i < 30; i++) { const inp = { fire: true }; L.feed(inp); step(s, L.forStep(inp)); }
  assert.equal(shots(s), 1);
  for (let i = 0; i < 10; i++) { L.feed({}); step(s, L.forStep({})); }
  s.shots.length = 0;
  for (let t = 0; t < 4; t++) { for (const inp of [{ fire: true }, {}, {}]) { L.feed(inp); step(s, L.forStep(inp)); } }
  assert.equal(shots(s), 4);
});
