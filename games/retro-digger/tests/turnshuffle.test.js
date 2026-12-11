import test from 'node:test'; import assert from 'node:assert/strict';
import { turnShuffle } from '../shared/rules.js';
test('3D の向き変えの踏み替え: 回り残しがあると左右の足が交互に上がり、着いた足は元の向きに残る', () => {
  for (const f of turnShuffle(0.02, 1.3)) { assert.equal(f.lift, 0); assert.equal(f.yaw, 0); } // 回っていないときは何もしない
  let both = 0, l0 = 0, l1 = 0; for (let t = 0; t < 1; t += 0.005) { const F = turnShuffle(1.2, t); if (F[0].lift > 0.01 && F[1].lift > 0.01) both++; l0 = Math.max(l0, F[0].lift); l1 = Math.max(l1, F[1].lift); }
  assert.equal(both, 0); assert.ok(l0 > 0.065 && l1 > 0.065); // 同時には上がらない
  const F = turnShuffle(1.2, Math.PI / 2 / 25); assert.ok(Math.abs(F[0].yaw) < 1e-6 && Math.abs(F[1].yaw + 1.2 * 0.7) < 1e-6); // 上がった足は体と同じ向き、着いた足は元の向き
  assert.ok(turnShuffle(0.2, 0.06).reduce((a, f) => a + f.lift, 0) < turnShuffle(1, 0.06).reduce((a, f) => a + f.lift, 0)); // 回り残しが大きいほど強い
});
