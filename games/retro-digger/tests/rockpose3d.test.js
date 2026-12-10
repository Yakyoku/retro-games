// 3D の岩の着地（自走 148 回目: 着地の瞬間から一様に縮んで回るだけだった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rockPose3d, ROCK_SETTLE } from '../shared/rules.js';

test('落ちる速さで縦に伸び、着地でつぶれて底は床に残り、揺れ戻る', () => {
  const f = rockPose3d('fall', 0, 1); assert.ok(f.sy > 1 && f.sx < 1);
  const h = rockPose3d('held', 0, 0); assert.deepEqual([h.sx, h.sy, h.dy], [1, 1, 0]);
  const l0 = rockPose3d('landed', 0, 0); assert.ok(l0.sy < 0.85 && l0.sx > 1, '着地の瞬間につぶれる');
  assert.ok(Math.abs(0.78 + l0.dy - 0.78 * l0.sy) < 1e-9, '底（中心 − 半分の高さ）が床に残る');
  const l1 = rockPose3d('landed', 0.08, 0); assert.ok(l1.sy > 1, '揺れ戻りで一度伸びる');
});

test('ROCK_SETTLE 秒までは崩れず、その後に縮んで傾く', () => {
  assert.equal(rockPose3d('landed', ROCK_SETTLE - 0.01, 0).crumble, 0);
  const a = rockPose3d('landed', 0.5, 0), b = rockPose3d('landed', 0.85, 0);
  assert.ok(a.crumble > 0 && b.crumble > a.crumble && b.sy < a.sy && b.rz > a.rz);
});
