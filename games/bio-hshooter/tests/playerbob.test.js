// 動き 32 番（自走 195）: 止まった自機の浮き沈みは面の媒質で変わる（体液は大きくゆっくり、真空はほとんど揺れない）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlayer } from '../shared/render/models.js';
import { MEDIUM } from '../shared/render/world.js';
export function bobRun(bob, fps = 60) { const m = buildPlayer(), p = { x: 8, y: 9, alive: true }, dt = 1 / fps, ys = [];
  let cross = 0, prev = 0;
  for (let i = 0; i < fps * 8; i++) { const T = i * dt; m.anim(p, T, 1, dt, { vx: 0, vy: 0, bob }); if (T > 2) { const y = m.body.position.y; ys.push(y); if (prev < 0 && y >= 0) cross++; prev = y; } }
  return { amp: Math.max(...ys) - Math.min(...ys), perSec: cross / 6 }; }
test('浮き沈みの幅と速さ: 体液 > 空気 > 真空、遅さ: 体液・真空は空気より遅い', () => {
  const [air, fl, vac] = [0, 1, 2].map((i) => bobRun(MEDIUM[i].bob));
  assert.ok(fl.amp > air.amp * 1.6 && vac.amp < air.amp * 0.4, `${fl.amp} ${air.amp} ${vac.amp}`);
  assert.ok(fl.perSec < air.perSec * 0.7 && vac.perSec < air.perSec * 0.7, `${fl.perSec} ${air.perSec} ${vac.perSec}`);
  assert.ok(fl.amp < 0.2, '上下の幅 0.2u 未満（当たり判定 0.22u の半分以下の振れ）');
});
