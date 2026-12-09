// 跳ねの周期が進む速さに結びつく（自走 125 回目）
import test from 'node:test';
import assert from 'node:assert/strict';
import { hopPose, hopRateTarget, hopRateStep, HOP_RATE_IDLE, HOP_RATE_RUN, HOP_CONTACT } from '../shared/rules.js';

test('速いほど周期が短く、止まっても足踏みは続く', () => {
  assert.equal(hopRateTarget(0), HOP_RATE_IDLE);
  assert.equal(hopRateTarget(1), HOP_RATE_RUN);
  assert.ok(hopRateTarget(0.5) > HOP_RATE_IDLE && hopRateTarget(0.5) < HOP_RATE_RUN);
  assert.ok(hopRateTarget(5) <= 0.84, '速すぎても上限');
});
test('基準の速さで 1 回の跳ねは 1.3〜1.6 セル（以前は 1.0）', () => {
  const per = Math.PI / 8 / HOP_RATE_RUN, cells = 2.6 * per;
  assert.ok(cells > 1.3 && cells < 1.6, String(cells));
});
test('倍率は急に変わらない（0.2 秒の時定数）', () => {
  let r = hopRateStep(undefined, 0, 1 / 60); assert.equal(r, HOP_RATE_IDLE);
  const r1 = hopRateStep(r, 1, 1 / 60); assert.ok(r1 - r < 0.03, '1 コマで跳ばない ' + (r1 - r));
  for (let i = 0; i < 60; i++) r = hopRateStep(r, 1, 1 / 60);
  assert.ok(Math.abs(r - HOP_RATE_RUN) < 0.02, '1 秒でほぼ届く');
});
test('基準の速さで 1 コマの高さの変化が 0.2 以下（以前 0.25）', () => {
  let a = 0, prev = hopPose(0).lift, mx = 0;
  for (let i = 0; i < 600; i++) { a += HOP_RATE_RUN / 60; const l = hopPose(a).lift; mx = Math.max(mx, Math.abs(l - prev)); prev = l; }
  let b = 0, p2 = hopPose(0).lift, old = 0;
  for (let i = 0; i < 600; i++) { b += 1 / 60; const l = hopPose(b).lift; old = Math.max(old, Math.abs(l - p2)); p2 = l; }
  assert.ok(mx <= 0.2 && old > 0.24, `${mx} / 以前 ${old}`);
  assert.ok(HOP_CONTACT > 0.3);
});
