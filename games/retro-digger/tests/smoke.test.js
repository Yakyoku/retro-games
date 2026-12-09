// ボイランの煙のたなびき（12/9: 進んでも止まっても煙は真上へ同じように昇った）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smokeLag, smokeOffset, SMOKE_TAU } from '../shared/rules.js';

test('進むと高く昇った煙ほど後ろへ流れ、止まると急には戻らず SMOKE_TAU 秒ほどで真上へ戻る', () => {
  assert.equal(smokeOffset(0, 1), -0); assert.ok(smokeOffset(1, 1) < smokeOffset(0.5, 1) && smokeOffset(0.5, 1) < 0);
  assert.equal(smokeOffset(0.8, 0), -0);
  const s = {}; let t = 0; smokeLag(s, 0.8, t);
  for (let i = 0; i < 60; i++) { t += 1 / 60; smokeLag(s, 0.8, t); }
  t += 1 / 60; const v1 = smokeLag(s, 0, t); assert.ok(v1 > 0.75, '止まった次のコマではまだ流れている');
  for (let i = 0; i < Math.round(SMOKE_TAU * 60); i++) { t += 1 / 60; smokeLag(s, 0, t); }
  assert.ok(s.sv < 0.8 * 0.4 && s.sv > 0.8 * 0.3, String(s.sv));
  for (let i = 0; i < 120; i++) { t += 1 / 60; smokeLag(s, 0, t); } assert.ok(s.sv < 0.01);
});
