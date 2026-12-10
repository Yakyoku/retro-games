// ボイランの視線（自走 156 回目: 瞳が前に固定で主人公を見なかった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawFire } from '../shared/sprites2d.js';

function pupils(look, face = 'right') {
  const arcs = []; let fill = null;
  const ctx = new Proxy({}, { get(o, k) { if (k in o) return o[k];
    if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} });
    if (k === 'arc') return (x, y, r) => arcs.push([x, y, r, o.fillStyle]);
    return () => {}; }, set(o, k, v) { o[k] = v; return true; } });
  drawFire(ctx, 0, 0, 60, { state: 'walk', t: 1, anim: 0, face, amt: 0, look, hopW: 0, blinkOff: 9 }, 0.31);
  return arcs.filter((a) => a[2] > 0.03 && a[2] < 0.05);
}

test('瞳は主人公の方へ動き、顔の向きが変わっても同じ側を見る', () => {
  const r = pupils([1, 0]), l = pupils([-1, 0]), u = pupils([0, -1]), d = pupils([0, 1]);
  assert.equal(r.length, 2);
  assert.ok(r[0][0] > l[0][0] + 0.04, '右を見ると瞳が右へ');
  assert.ok(u[0][1] < d[0][1] - 0.03, '上を見ると瞳が上へ');
  const lf = pupils([-1, 0], 'left'), rf = pupils([1, 0], 'left');
  assert.ok(Math.abs(lf[0][0] - r[0][0]) < 1e-9, '左向きで左の主人公を見る＝右向きで右を見るのと同じ形（鏡写し）');
  assert.ok(rf[0][0] < lf[0][0], '左向きで右の主人公を見ると、瞳は顔の後ろ側へ');
});
