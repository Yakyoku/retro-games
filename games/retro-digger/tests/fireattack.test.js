// ボイランの攻撃の体（自走 157 回目: 溜めは震えるだけ、吐いても体が動かなかった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fireAttackPose } from '../shared/rules.js';

test('溜めは 0 から始まり、終わりに向けて沈んで反る（予備動作）', () => {
  const a = fireAttackPose('charge', 0, 0.8), z = fireAttackPose('walk', 0);
  for (const k of ['sy', 'back', 'lean']) assert.ok(Math.abs(a[k] - z[k]) < 1e-12, k);
  const m = fireAttackPose('charge', 0.4, 0.8), e = fireAttackPose('charge', 0.8, 0.8);
  assert.ok(e.sy < m.sy && m.sy < 1 && e.lean < m.lean && m.lean < 0 && e.back > m.back);
});

test('吐く瞬間は溜めの終わりから続き、伸びへ跳ね返り、反動で後ろへ押されてから戻る', () => {
  const end = fireAttackPose('charge', 0.8, 0.8), b0 = fireAttackPose('breath', 0);
  for (const k of ['sx', 'sy', 'back', 'lean']) assert.ok(Math.abs(end[k] - b0[k]) < 1e-9, k);
  let maxSy = 0, maxBack = 0; for (let t = 0; t < 0.5; t += 1 / 60) { const p = fireAttackPose('breath', t); maxSy = Math.max(maxSy, p.sy); maxBack = Math.max(maxBack, p.back); }
  assert.ok(maxSy > 1.03, '伸びへ跳ね返る'); assert.ok(maxBack > end.back, '反動で後ろへ押される');
  const late = fireAttackPose('breath', 0.9); assert.ok(Math.abs(late.sy - 1) < 0.01 && late.back < 0.01 && Math.abs(late.lean) < 0.01, '吐き終わりには元へ');
});
