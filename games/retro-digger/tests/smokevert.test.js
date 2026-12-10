// ボイランの煙の上下のたなびき（自走 147 回目: 上下に進んでも煙は真上へ同じように昇った）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smokeVert } from '../shared/rules.js';

test('上へ進むと煙は低く押し戻され（煙突より下へは回らない）、下へ進むと高く伸びる', () => {
  assert.ok(Math.abs(smokeVert(0.7, 0).dy) + Math.abs(smokeVert(0.7, 0).dx) === 0);
  const up = smokeVert(0.8, -0.7), dn = smokeVert(0.8, 0.7);
  assert.ok(up.dy > 0 && up.dy < 0.35 * 0.8, String(up.dy));
  assert.ok(dn.dy < 0 && dn.dy >= -0.35 * 0.8, String(dn.dy));
  assert.ok(smokeVert(0.9, -5).dy <= 0.28 * 0.9 + 1e-9);
  assert.ok(Math.abs(smokeVert(0.2, -0.7).dy) < Math.abs(up.dy), '昇ったばかりの煙ほど押されない');
});

test('押された煙は puff ごとに左右へ交互に広がる', () => {
  const a = smokeVert(0.8, -0.7, 0), b = smokeVert(0.8, -0.7, 1);
  assert.ok(a.dx < 0 && b.dx > 0 && Math.abs(a.dx + b.dx) < 1e-9);
});
