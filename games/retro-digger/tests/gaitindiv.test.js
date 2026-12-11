import test from 'node:test';
import assert from 'node:assert';
import { gaitIndiv, hopIndiv, hopPose } from '../shared/rules.js';

test('個体差: 敵ごとに跳ねの高さ・つぶれ・前のめり・揺れが違い、決まった範囲に収まる', () => {
  const G = [1, 2, 3, 4, 5, 6].map((i) => gaitIndiv(i * 0.91));
  for (const g of G) { assert.ok(g.lift >= 0.8 && g.lift <= 1.2); assert.ok(g.squash >= 0.75 && g.squash <= 1.25); assert.ok(Math.abs(g.tilt) <= 0.07); assert.ok(g.sway >= 0.75 && g.sway <= 1.25); }
  const lifts = G.map((g) => g.lift); assert.ok(Math.max(...lifts) - Math.min(...lifts) > 0.15, '十分にばらつく');
  assert.ok(G.some((g) => g.tilt > 0.01) && G.some((g) => g.tilt < -0.01), '前のめりとそり気味の両方がいる');
  assert.deepStrictEqual(gaitIndiv(0), { lift: 1, squash: 1, tilt: 0, sway: 1 });
  assert.deepStrictEqual(gaitIndiv(2.73), gaitIndiv(2.73), '同じ個体は毎回同じ');
});
test('跳ねの個体差は高さとつぶれの量だけで、周期（足音の時機）は変えない。体積はほぼ保つ', () => {
  const g = gaitIndiv(3 * 0.91);
  for (let a = 0; a < 1; a += 0.05) { const H = hopPose(a), I = hopIndiv(H, g);
    assert.equal(I.u, H.u); assert.ok(Math.abs(I.lift - H.lift * g.lift) < 1e-12); assert.ok(Math.abs(I.sx * I.sx * I.sy - 1) < 1e-9); }
});
