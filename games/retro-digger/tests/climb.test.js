// ボイランのよじ登り（自走 136 回目）: 縦に進む間、接地中の足は通路に止まる（体に対して体の速さで逆へ動く）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fireGait } from '../shared/rules.js';

test('上へ進むと接地中の足は体に対して下へ、体の速さと同じ速さで動く（遅いとき。速いと幅 0.12 で頭打ち）', () => {
  const v = -0.3, dt = 1 / 600; let checked = 0;
  for (let a = 0; a < 2; a += dt) { const g0 = fireGait(a, 0, 1, v), g1 = fireGait(a + dt, 0, 1, v);
    for (let i = 0; i < 2; i++) if (g0.feet[i].stance && g1.feet[i].stance) { const footVel = (g1.feet[i].y - g0.feet[i].y) / dt; assert.ok(Math.abs(footVel - v) < 1e-6, String(footVel)); checked++; } }
  assert.ok(checked > 100);
});
test('下へ進むと逆向き、止まっている・横に進むときは上下に運ばない', () => {
  const up = fireGait(0.05, 0, 1, -0.3).feet[0], down = fireGait(0.05, 0, 1, 0.3).feet[0]; assert.ok(up.stance && up.y * down.y < 0, JSON.stringify([up, down]));
  assert.equal(fireGait(0.1, 0.4, 1, 0).feet[0].y, 0);
  assert.ok(Math.abs(fireGait(0.1, 0, 1, -50).feet[0].y) <= 0.12 + 1e-9, '幅は 0.12 まで');
});
test('自走 137 回目: 実際の速さ（1.4 描画単位/秒）でも、周期を速くすれば接地中の足は滑らない', async () => {
  const { fireClimbRate } = await import('../shared/rules.js');
  const v = -1.38, r = fireClimbRate(v), dt = 1 / 600; assert.ok(r > 2.5 && r < 4, String(r)); assert.equal(fireClimbRate(0), 1);
  let checked = 0;
  for (let a = 0; a < 1; a += dt * r) { const g0 = fireGait(a, 0, 1, v, r), g1 = fireGait(a + dt * r, 0, 1, v, r);
    for (let i = 0; i < 2; i++) if (g0.feet[i].stance && g1.feet[i].stance) { assert.ok(Math.abs((g1.feet[i].y - g0.feet[i].y) / dt - v) < 1e-6); checked++; } }
  assert.ok(checked > 50);
});
