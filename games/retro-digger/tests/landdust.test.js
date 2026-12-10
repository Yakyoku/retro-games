// 自走 142 回目: 跳ねの着地で足元に土ぼこりが広がって薄れる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { landDust, LAND_DUST_SPAN, hopPose, HOP_CONTACT } from '../shared/rules.js';
test('着地の瞬間に出て、広がりながら薄れ、周期の途中で消える', () => {
  assert.equal(landDust(LAND_DUST_SPAN), null); assert.equal(landDust(0.9), null); assert.equal(landDust(0.1, 0), null);
  let prevK = -1, peak = 0, peakU = 0;
  for (let u = 0; u < LAND_DUST_SPAN; u += 0.01) { const D = landDust(u); assert.ok(D.k > prevK); prevK = D.k; if (D.a > peak) { peak = D.a; peakU = u; } }
  assert.ok(peak > 0.5 && peakU < 0.1, `濃さ ${peak} @ ${peakU}`);
  assert.ok(landDust(LAND_DUST_SPAN - 0.01).a < 0.02);
});
test('土ぼこりが出るのは着地（接地の始まり）で、跳ねの強さに比例する', () => {
  assert.equal(hopPose(0).air, false); assert.ok(HOP_CONTACT < LAND_DUST_SPAN);
  assert.ok(Math.abs(landDust(0.05, 0.5).a - landDust(0.05, 1).a * 0.5) < 1e-9);
});
