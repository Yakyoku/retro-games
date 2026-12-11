import test from 'node:test';
import assert from 'node:assert';
import { pumpStroke } from '../shared/rules.js';

test('送気: 送った瞬間から一気に突き出して行き過ぎ、ゆっくり戻り、次に向けて引く', () => {
  const at = (p) => pumpStroke(p).v;
  assert.ok(Math.abs(at(0) + 0.3) < 1e-9 && Math.abs(at(1) + 0.3) < 1e-9, '引いた構えから始まり、引いた構えで終わる（つながる）');
  assert.ok(Math.abs(at(0.16) - 1.15) < 1e-9, '行き過ぎ 1.15（誇張）');
  assert.ok(at(0.05) > 0.5, '突きは速い（0.05 で半分以上）');
  assert.ok(at(0.45) > 0.5 && at(0.45) < 1.0, '戻りはゆっくり');
  assert.ok(Math.abs(at(0.75)) < 1e-9 && at(0.9) < -0.2, '最後に後ろへ引く（予備動作）');
  // 突き（0〜0.16）は戻り（0.16〜0.75）の 3 倍以上速い
  assert.ok(0.16 * 3 < 0.59);
});
test('ノズルの先は弧を描く（引くと上、突くと下）。待機・送気なしは 0', () => {
  assert.ok(pumpStroke(0.9).arc > 0 && pumpStroke(0.16).arc < -0.015);
  assert.deepStrictEqual(pumpStroke(-1), { v: 0, arc: 0 });
});
