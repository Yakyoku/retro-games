// 表情のつなぎ（12/9: 眉・瞳・「> <」の目・目線が 1 コマで切り替わっていた）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smoothRange, lookEase, LOOK_TAU } from '../shared/rules.js';

test('膨らみの量で表情の重みが連続に変わり、目線は時定数で追う（1 コマで跳ばない）', () => {
  assert.equal(smoothRange(0.75, 0.9, 0.7), 0); assert.equal(smoothRange(0.75, 0.9, 0.95), 1);
  // 送気 1 回で膨らみは 1/4 ずつ進むが、表情は 1 コマの間に半分も変わらない（膨らみ自体が数コマかけて増える前提で 0.05 刻み）
  for (let a = 0; a < 1; a += 0.05) assert.ok(Math.abs(smoothRange(0.75, 0.9, a + 0.05) - smoothRange(0.75, 0.9, a)) < 0.6);
  const s = {}; lookEase(s, 1, 0, 0); const [x1] = lookEase(s, -1, 0, 1 / 60);
  assert.ok(x1 > 0 && x1 < 1, '1 コマ目は途中'); let x = x1; for (let i = 2; i < 30; i++) [x] = lookEase(s, -1, 0, i / 60);
  assert.ok(x < -0.99); assert.ok(LOOK_TAU <= 0.1);
});
