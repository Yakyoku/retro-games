import test from 'node:test';
import assert from 'node:assert';
import { smokePhase, puffShape } from '../shared/rules.js';

test('煙の位相は速さを積分し、速さが変わる瞬間に跳ばない', () => {
  const s = {}; let t = 0; smokePhase(s, 0.6, t);
  for (; t < 1; t += 1 / 60) smokePhase(s, 0.6, t);
  const before = smokePhase(s, 0.6, t), after = smokePhase(s, 3, t + 1 / 60);
  assert.ok(after - before < 0.06, '切り替えでの飛び ' + (after - before));
  // 以前の式 t*rate は切り替えの瞬間に (3-0.6)*t だけ跳んでいた
  assert.ok((3 - 0.6) * t > 2);
});
test('溜めは高く勢いよく噴き上がって減速し、膨らむと低く小さくぷすぷす途切れる', () => {
  const n = puffShape(0.5, 0, 0), c = puffShape(0.5, 1, 0);
  assert.ok(c.rise > n.rise * 1.4 && c.r > n.r, '噴き上がり');
  assert.ok(puffShape(0.25, 1, 0).rise > 0.55 * 0.4, '出だしが速い（減速する）');
  const gates = Array.from({ length: 30 }, (_, i) => puffShape(0.2, 2, i).a > 0);
  assert.ok(gates.some(Boolean) && gates.some((g) => !g), '途切れる');
  for (let i = 0; i < 30; i++) { const p = puffShape(0.5, 2, i); assert.ok(p.rise < n.rise && p.r < n.r); }
});
import { responsePose } from '../shared/rules.js';
test('プクモは止まった瞬間にぷるんと縦に揺れ、0.5 秒でおさまる（揺れの量 0.09×halt）', () => {
  let mx = 0, mn = 0; for (let s = 0.01; s < 0.5; s += 0.005) { const j = 0.09 * responsePose(0, s).halt; mx = Math.max(mx, j); mn = Math.min(mn, j); }
  assert.ok(mx > 0.03 && mn < -0.01, mx + ' ' + mn);
  assert.ok(Math.abs(0.09 * responsePose(0, 0.6).halt) < 0.005);
});
