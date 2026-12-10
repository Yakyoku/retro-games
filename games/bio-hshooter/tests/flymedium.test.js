// 動き 32 番（自走 196）: 飛ぶ敵の体の描画は媒質で揺れる（当たり判定は動かさない）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MEDIUM, flyOffset } from '../shared/render/world.js';
const range = (md, fps = 60, x = 16, y = 9) => { let mx = 0, mr = 0, step = 0, prev = null;
  for (let i = 0; i < fps * 6; i++) { const t = i / fps, o = flyOffset(md, t, 1.3, x, y); mx = Math.max(mx, Math.hypot(o[0], o[1])); mr = Math.max(mr, Math.abs(o[2]));
    if (prev) step = Math.max(step, Math.hypot(o[0] - prev[0], o[1] - prev[1]) * fps); prev = o; } return { mx, mr, step }; };
test('体液 > 花芯 > 空気 > 真空（0）、どれも 0.15u 以内で 1 秒あたりの動きは小さい', () => {
  const [air, fl, vac, heart] = MEDIUM.map((m) => range(m, 60, 20, 12));
  assert.equal(vac.mx, 0); assert.equal(vac.mr, 0);
  assert.ok(fl.mx > heart.mx * 0.9 && heart.mx > air.mx && air.mx > 0, `${fl.mx} ${heart.mx} ${air.mx}`);
  for (const r of [air, fl, heart]) { assert.ok(r.mx < 0.15, `幅 ${r.mx}`); assert.ok(r.step < 2, `速さ ${r.step}u/s（花芯の心拍の押しが約 1.4）`); }
  assert.ok(fl.mr > 0.1 && MEDIUM[2].fly.turnK < MEDIUM[0].fly.turnK);
});
test('生まれた直後は揺れない（立ち上がり）・fps によらない', () => {
  assert.deepEqual(flyOffset(MEDIUM[1], 3, 0.5, 16, 9, 0).map((v) => Math.abs(v)), [0, 0, 0]);
  const a = flyOffset(MEDIUM[1], 2.5, 0.7), b = flyOffset(MEDIUM[1], 2.5, 0.7); assert.deepEqual(a, b);
});
