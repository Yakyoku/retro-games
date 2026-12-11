import test from 'node:test'; import assert from 'node:assert/strict';
import { fpDeathPose } from '../shared/rules.js';
test('3D 一人称のやられ: はじかれて上を向き、傾きながら沈み、床で小さく弾んで止まる', () => {
  assert.deepEqual(fpDeathPose(null), { y: 0, pitch: 0, roll: 0 });
  const z = fpDeathPose(0); assert.equal(z.y, 0); assert.ok(Math.abs(z.pitch) < 1e-9);
  assert.ok(fpDeathPose(0.12).pitch > 0.2); // はじかれて上を向く
  assert.ok(fpDeathPose(0.12).y > -0.01); // はじかれた時点ではまだ沈まない
  let prev = 0; for (let t = 0.15; t <= 0.85; t += 0.05) { const y = fpDeathPose(t).y; assert.ok(y <= prev + 1e-9); prev = y; } // 沈みは単調
  assert.ok(Math.abs(fpDeathPose(2).y + 0.6) < 0.002); assert.ok(fpDeathPose(2).pitch < -0.3); // 沈みきってうつむく
  let mx = -1; for (let t = 0.86; t < 1.2; t += 0.005) mx = Math.max(mx, fpDeathPose(t).y); assert.ok(mx > -0.6 && mx < -0.56); // 小さく弾む
  assert.ok(fpDeathPose(0.5, 'rock').y < fpDeathPose(0.5).y); // 岩は速く低く
  assert.ok(fpDeathPose(1, 'enemy', -1).roll < 0 && fpDeathPose(1).roll > 0.3);
});
