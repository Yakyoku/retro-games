import test from 'node:test'; import assert from 'node:assert/strict';
import { antennaBend } from '../shared/rules.js';
test('触角は天井が土なら天井で曲がって外へ寝る、天井が無ければそのまま', () => {
  assert.deepEqual(antennaBend(1, 0.1, -0.35, 0.2, -0.53, null), [0.2, -0.53, 0]);
  assert.deepEqual(antennaBend(1, 0.1, -0.35, 0.2, -0.53, -0.9), [0.2, -0.53, 0]); // 天井が十分高い
  const [tx, ty] = antennaBend(1, 0.1, -0.35, 0.2, -0.53, -0.4375);
  assert.ok(ty - 0.06 >= -0.4375 - 0.005); // 葉の先が天井の下（または根元の高さまで寝た）
  assert.ok(tx > 0.2); // 外へ寝る
  const [txl] = antennaBend(-1, -0.1, -0.35, -0.2, -0.53, -0.4375); assert.ok(txl < -0.2); // 左の触角は左へ
  assert.ok(antennaBend(1, 0.1, -0.35, 0.2, -0.53, -0.3)[1] <= -0.35); // 根元より下へは曲げない
});
