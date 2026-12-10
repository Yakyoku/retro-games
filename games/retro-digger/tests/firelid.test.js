// 自走 144 回目: ボイランの煙突とふたが踏みしめの後に遅れて揺れる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fireLid, fireGait } from '../shared/rules.js';
const P = 2 * Math.PI / 7;
test('着地の瞬間は 0 から始まり、少し遅れて最大になり、次の着地までにほぼ収まる。1 コマで跳ばない', () => {
  const at = (tau) => fireLid(tau);
  assert.ok(Math.abs(at(0).lift) < 1e-9 && Math.abs(at(0).tilt) < 1e-9);
  let peakT = 0, peak = 0; for (let x = 0; x < P / 2; x += 0.005) { const L = at(x).lift; if (L > peak) { peak = L; peakT = x; } }
  assert.ok(peak > 0.025 && peakT > 0.02 && peakT < 0.12, `${peak} @ ${peakT}`);
  assert.ok(Math.abs(at(P / 2 - 0.01).tilt) < 0.03, '次の着地前に収まる');
  let prev = fireLid(0); for (let a = 0; a < 3; a += 1 / 60) { const L = fireLid(a); assert.ok(Math.abs(L.lift - prev.lift) < 0.02 && Math.abs(L.tilt - prev.tilt) < 0.06, `${a}`); prev = L; }
});
test('左右の足で煙突の傾きが逆になり、歩いていないと動かない。着地の時刻は fireGait の踏みしめと同じ', () => {
  assert.ok(Math.sign(fireLid(0.07).tilt) === -Math.sign(fireLid(P / 2 + 0.07).tilt));
  assert.deepEqual(fireLid(0.07, 0), { lift: 0, tilt: 0 });
  assert.ok(fireGait(0.001, 1).feet[0].sq > 0.9 && fireGait(P / 2 + 0.001, 1).feet[1].sq > 0.9);
});
