import test from 'node:test';
import assert from 'node:assert';
import { heavyStep, stepIndex, HEAVY_SINK } from '../shared/rules.js';

test('ボイランは足音と同じ瞬間に沈み始め、すぐ底を打ってゆっくり戻る', () => {
  const P = Math.PI / 7; // 1 歩
  assert.ok(heavyStep(0).s < 1e-9, '着地の瞬間は 0 から');
  const peak = heavyStep(P * 0.1); assert.ok(Math.abs(peak.s - 1) < 1e-9 && Math.abs(peak.sy - (1 - HEAVY_SINK)) < 1e-9);
  assert.ok(heavyStep(P * 0.5).s < 0.15 && heavyStep(P * 0.99).s < 0.01, '次の着地までに戻る');
  assert.ok(peak.sx > 1 && peak.sx < 1.05, '沈むと横に少し広がる');
  // 沈みの頭は足音の切り替わり（stepIndex）と一致
  for (let k = 1; k < 6; k++) { const a = k * P; assert.equal(stepIndex({ type: 'fire', anim: a + 1e-6 }), stepIndex({ type: 'fire', anim: a - 1e-6 }) + 1); assert.ok(heavyStep(a + 1e-6).s < 0.01 && heavyStep(a - 1e-6).s < 0.01); }
});
test('歩きの重みで弱まり、止まっていれば沈まない。歩の周期はプクモ（π/8 秒）より遅い', () => {
  assert.ok(Math.abs(heavyStep(Math.PI / 70, 0.5).s - 0.5) < 1e-9);
  assert.deepStrictEqual(heavyStep(0.3, 0), { s: 0, sx: 1, sy: 1 });
  assert.ok(Math.PI / 7 > Math.PI / 8);
});
