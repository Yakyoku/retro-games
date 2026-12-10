// ボイランの表情（自走 150 回目: 溜め・膨らみ・おびえで表情が 1 コマで切り替わり、怒り眉が無かった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fireFace, angerEase, ANGER_TAU } from '../shared/rules.js';

test('溜めに入ると怒りは ANGER_TAU 秒ほどで上がり、眉が現れてまぶたが上がる', () => {
  const s = {}; let t = 0; angerEase(s, 0, t);
  t += 1 / 60; const a1 = angerEase(s, 1, t); assert.ok(a1 > 0 && a1 < 0.3, '1 コマでは跳ばない');
  for (let i = 0; i < Math.round(ANGER_TAU * 60) - 1; i++) { t += 1 / 60; angerEase(s, 1, t); }
  assert.ok(s.ag > 0.55 && s.ag < 0.7, String(s.ag));
  const calm = fireFace(0, 0, 0), mad = fireFace(1, 0, 0);
  assert.equal(calm.brow, 0); assert.equal(mad.brow, 1); assert.ok(mad.lid < calm.lid);
});

test('膨らみ・おびえ・怒りを少しずつ変えると表情も少しずつ変わる', () => {
  const keys = ['lid', 'lidA', 'pupil', 'py', 'brow', 'open'];
  const jump = (a, b) => Math.max(...keys.map((k) => Math.abs(a[k] - b[k])));
  for (let k = 0; k < 100; k++) { const a = k / 100, b = (k + 1) / 100;
    assert.ok(jump(fireFace(0, a, 0), fireFace(0, b, 0)) < 0.2, '膨らみ ' + a);
    assert.ok(jump(fireFace(0, 0, a), fireFace(0, 0, b)) < 0.06, 'おびえ ' + a);
    assert.ok(jump(fireFace(a, 0, 0), fireFace(b, 0, 0)) < 0.02, '怒り ' + a); }
  assert.ok(fireFace(0, 0.9, 0).lidA === 0 && fireFace(1, 0.9, 0).brow === 0, '膨らむとまぶた・眉は消える');
});
