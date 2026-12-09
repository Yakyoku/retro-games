// 動き 31 番（自走 163）: 艦砲の砲塔はサーボ（角加速度に上限・止まる手前で減速・行き過ぎない）で回り、描画の速さによらず同じ時間で向くこと
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEnemy } from '../shared/render/models.js';

function turn(fps, from, to) {
  const m = buildEnemy({ type: 'cannon', r: 0.9, t: 0, id: 1, x: 10, y: 5, vx: 0, vy: 0 });
  const e = { type: 'cannon', t: 0, id: 1, ang: from, pang: from, cd: 80, burst: 0, flip: false };
  const a = []; for (let f = 0; f < fps * 1.5; f++) { if (f === 5) { e.ang = e.pang = to; } m.anim(e, f / fps, 1, 1 / fps, {}); a.push(m.servo.out); }
  const dt = 1 / fps, w = a.slice(1).map((x, i) => (x - a[i]) / dt), acc = w.slice(1).map((x, i) => Math.abs(x - w[i]) / dt);
  const reach = a.findIndex((x, i) => i > 5 && Math.abs(x - to) < 0.01) / fps - 5 / fps; // 狙いが変わってから向くまで
  return { maxAcc: Math.max(...acc.slice(5)), maxW: Math.max(...w.map(Math.abs)), over: Math.max(0, ...a.map((x) => (to > from ? x - to : to - x))), reach };
}
test('砲塔: 角加速度 ≤ 55 rad/s²（上限 40、144fps の動き出しのコマ）・角速度 ≤ 4.6 rad/s・行き過ぎ < 0.01rad・30〜144fps で同じ時間', () => {
  const rs = [30, 60, 144].map((fps) => turn(fps, Math.PI * 0.6, Math.PI * 0.15));
  for (const r of rs) { assert.ok(r.maxAcc <= 55, `加速度 ${r.maxAcc.toFixed(1)}`); assert.ok(r.maxW <= 4.6, `速度 ${r.maxW.toFixed(2)}`); assert.ok(r.over < 0.01, `行き過ぎ ${r.over}`); assert.ok(r.reach > 0.25 && r.reach < 0.6, `到達 ${r.reach}`); }
  assert.ok(Math.abs(rs[0].reach - rs[2].reach) <= 1 / 30 + 1e-9, rs.map((r) => r.reach).join(' / '));
});
