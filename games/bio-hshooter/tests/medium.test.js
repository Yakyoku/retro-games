// 動き 32 番（自走 164）: 面ごとの媒質で、撃破の破片の動きが違うこと（同じ初速で 0.8 秒動かす）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MEDIUM, mediumStep } from '../shared/render/world.js';

function fly(md, fps = 60) { const o = { x: 16, y: 9, vx: 6, vy: 0, ph: 0 }; let up = 0; for (let f = 0; f < 0.8 * fps; f++) { mediumStep(md, o, 1 / fps, f / fps); o.x += o.vx / fps; o.y += o.vy / fps; } return { dist: o.x - 16, rise: o.y - 9, v: Math.hypot(o.vx, o.vy) }; }
test('真空は遠くまで減速せず、体液は短く止まって浮き、薄い空気は沈む', () => {
  const [air, fluid, vac, pulse] = MEDIUM.map((m) => fly(m));
  assert.ok(vac.dist > air.dist && air.dist > fluid.dist, `進む距離 ${vac.dist.toFixed(2)} > ${air.dist.toFixed(2)} > ${fluid.dist.toFixed(2)}`);
  assert.ok(vac.v > 5.2, `真空の速さ ${vac.v}`);
  assert.ok(fluid.rise > 0.15 && air.rise < -0.15, `浮き ${fluid.rise.toFixed(2)}・沈み ${air.rise.toFixed(2)}`);
  assert.ok(Math.abs(vac.rise) < 1e-9, '真空は上下に動かない');
  for (const r of [air, fluid, vac, pulse]) assert.ok(Number.isFinite(r.dist));
});
test('描画の速さによらない（30/144fps の差が小さい）', () => {
  for (const md of MEDIUM) { const a = fly(md, 30), b = fly(md, 144); assert.ok(Math.abs(a.dist - b.dist) < 0.35 && Math.abs(a.rise - b.rise) < 0.2, `${md.name} ${a.dist.toFixed(2)}/${b.dist.toFixed(2)} ${a.rise.toFixed(2)}/${b.rise.toFixed(2)}`); }
});
