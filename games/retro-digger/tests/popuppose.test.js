import test from 'node:test';
import assert from 'node:assert';
import { popupPose } from '../shared/rules.js';

test('得点の文字: ためで横につぶれ、縦に伸びて飛び出し、ばねで戻る', () => {
  const a = popupPose(0.05); assert.ok(a.sx > 1.1 && a.sy < 0.8 && a.rise < 0, 'ため');
  const b = popupPose(0.09); assert.ok(b.sy > 1.25 && b.sx < 0.85, '伸び');
  const c = popupPose(0.3); assert.ok(Math.abs(c.sx - 1) < 0.02 && Math.abs(c.sy - 1) < 0.02, '戻る');
  const d = popupPose(0.42); assert.ok(d.sx > 1.04 && Math.abs(d.sx - d.sy) < 1e-9, '止まり際のふくらみ');
});
test('上昇はスローアウト（前半で 7 割以上進む）で単調、最後は 1 で消える', () => {
  let prev = -1; for (let t = 0.08; t <= 1.2; t += 0.01) { const r = popupPose(t).rise; assert.ok(r >= prev - 1e-9); prev = r; }
  assert.ok(popupPose(0.6).rise > 0.7);
  const e = popupPose(1.2); assert.ok(Math.abs(e.rise - 1) < 1e-9 && e.alpha === 0);
  assert.ok(popupPose(1.4, 1.4).alpha === 0);
});
