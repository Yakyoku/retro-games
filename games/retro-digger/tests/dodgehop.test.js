import test from 'node:test'; import assert from 'node:assert/strict';
import { dodgeHop, DODGE_UP, DODGE_AIR } from '../shared/rules.js';
test('落石に驚いて跳び退く: ため→後ろへ反って跳ぶ→着地でつぶれて戻る', () => {
  assert.equal(dodgeHop(null).k, 0); assert.equal(dodgeHop(2).k, 0);
  assert.ok(dodgeHop(DODGE_UP * 0.99).sy < 0.86 && dodgeHop(DODGE_UP * 0.99).dy === 0); // ためでしゃがむ
  const top = dodgeHop(DODGE_UP + DODGE_AIR / 2); assert.ok(Math.abs(top.dy + 0.3) < 1e-9 && top.lean < -0.2); // 頂点 0.3 セル・後ろへ反る
  assert.ok(dodgeHop(DODGE_UP + 0.03).sy > 1.05); // 上りで縦に伸びる
  const land = dodgeHop(DODGE_UP + DODGE_AIR); assert.equal(land.dy, 0); assert.ok(land.sy < 0.76 && land.dust === 0); // 着地で大きくつぶれる
  assert.ok(Math.abs(dodgeHop(0.95).sy - 1) < 0.01);
  for (let t = 0; t < 1; t += 0.01) assert.ok(dodgeHop(t).dy <= 0); // 地面より下へは行かない
});
