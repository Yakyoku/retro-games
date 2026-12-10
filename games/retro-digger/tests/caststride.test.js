// 自走 140 回目: 紹介画面の 3D 主人公が足踏みでなく実際に歩き、接地中の足首が床に止まる
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };
const THREE = await import('three');
const { makeHero, poseHero, heroStride, heroCastWalk } = await import('../shared/models3d.js');
test('体を heroStride だけ進めると、接地中の足首は床に止まる（滑り 1% 未満）', () => {
  const h = makeHero(), v = new THREE.Vector3(); let slip = 0, body = 0, prev = null;
  for (let t = 0; t < 2; t += 1 / 120) { h.position.z = heroStride(t * 9); poseHero(h, 'walk', t); h.updateMatrixWorld(true);
    const leg = Math.cos(t * 9) >= 0 ? 0 : 1; h.userData.legs[leg].userData.ankle.getWorldPosition(v);
    if (prev && prev.leg === leg) { slip += Math.abs(v.z - prev.z); body += Math.abs(h.position.z - prev.bz); }
    prev = { leg, z: v.z, bz: h.position.z }; }
  assert.ok(body > 1, '体が進む ' + body); assert.ok(slip / body < 0.01, '滑り ' + slip / body);
});
test('heroStride は途切れず、後ろへ戻らない', () => {
  let prev = heroStride(0);
  for (let ph = 0.01; ph < 20; ph += 0.01) { const x = heroStride(ph); assert.ok(x >= prev - 1e-9 && x - prev < 0.01, `${ph}`); prev = x; }
});
test('紹介の歩きは小さな円を 1 周し、2.2 秒でちょうど元へ戻る。進む向き＝体の向き、進む量＝脚から逆算した量', () => {
  for (const [t0, side] of [[0, 1], [2.2, -1], [4.4, 1], [6.6, -1], [13.37, -1]]) {
    const a = heroCastWalk(t0, t0, 2.2, side), b = heroCastWalk(t0 + 2.2, t0, 2.2, side);
    assert.ok(Math.hypot(a.x, a.z) < 1e-9 && Math.hypot(b.x, b.z) < 1e-9, `${t0}`);
    assert.ok(a.r > 0.2 && a.r < 0.32, '半径 ' + a.r);
    for (let t = t0; t <= t0 + 2.2; t += 0.05) assert.ok(heroCastWalk(t, t0, 2.2, side).x * side >= -1e-9, '片側だけ');
    for (let t = t0; t < t0 + 2.2 - 0.01; t += 0.01) {
      const p = heroCastWalk(t, t0, 2.2, side), q = heroCastWalk(t + 0.01, t0, 2.2, side), dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
      const ds = heroStride((t + 0.01) * 9) - heroStride(t * 9);
      if (ds > 1e-4) { assert.ok(Math.abs(d - ds) / ds < 0.01, `量 ${t}`); const cos = (dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) / d; assert.ok(cos > 0.99, `向き ${t} ${cos}`); }
    }
  }
});
