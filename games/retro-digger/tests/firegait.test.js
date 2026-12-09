// ボイランの重い歩き（12/9: 足は体の下に止まったまま、体を揺らして滑るだけだった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../shared/config.js';
import { fireGait, FIRE_DUTY } from '../shared/rules.js';

test('接地中の足は体の速さでちょうど後ろへ動き（滑らない）、着地は足音の時機（π/7 ごと）にそろう', () => {
  const spd = 0.9, dt = RULES.tick; let stanceTicks = 0;
  for (let a = 0; a < 3; a += dt) {
    const g0 = fireGait(a, spd), g1 = fireGait(a + dt, spd);
    for (let i = 0; i < 2; i++) {
      if (g0.feet[i].stance && g1.feet[i].stance) { stanceTicks++; assert.ok(Math.abs((g1.feet[i].x - g0.feet[i].x) / dt + spd) < 1e-6, '接地中の滑り'); assert.equal(g0.feet[i].y, 0); }
      assert.ok(Math.abs(g1.feet[i].x - g0.feet[i].x) < 0.08 && Math.abs(g1.feet[i].a - g0.feet[i].a) < 0.12, '1 コマで跳ばない');
    }
  }
  assert.ok(stanceTicks > 0);
  // 着地（接地の始め）は anim が π/7 の倍数のとき
  for (let k = 1; k < 6; k++) { const a = k * Math.PI / 7 + 1e-6; const g = fireGait(a, spd); assert.ok(g.feet.some((f) => f.stance && f.sq > 0.99), `着地 ${k}`); }
  assert.ok(FIRE_DUTY > 0.5, '両足が着く時間がある（重い歩き）');
});

test('踏みしめで足は平らにつぶれて体が沈み、接地の終わりはかかとが上がる。重み 0 なら足は止まる', () => {
  const g = fireGait(1e-6, 1); assert.ok(g.sink > 0.02);
  const late = fireGait(0.99 * FIRE_DUTY * 2 * Math.PI / 7, 1); assert.ok(late.feet[0].a < -0.25, String(late.feet[0].a));
  const z = fireGait(0.7, 1, 0); assert.ok(z.feet.every((f) => f.x === 0 && f.y === 0 && f.a === 0 && f.sq === 0));
});
