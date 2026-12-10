// プクモの口（自走 149 回目: おびえ 0.3・膨らみの始まりで口の形が 1 コマで切り替わった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chaserMouth } from '../shared/rules.js';

const keys = ['cx', 'cy', 'hw', 'hh', 'sag'];
const jump = (a, b) => Math.max(...keys.map((k) => Math.abs(a[k] - b[k])));

test('ふだんは閉じた笑み、おびえると開いた「o」、膨らむと大きな「O」', () => {
  const s = chaserMouth(0, 0, 0.42), f = chaserMouth(0, 1, 0.42), i = chaserMouth(0.9, 0, 0.6);
  assert.ok(s.hh === 0 && s.sag > 0.03); assert.ok(f.hh > 0.04 && f.sag === 0); assert.ok(i.hh > f.hh && i.hw > f.hw);
});

test('おびえ・膨らみを少しずつ変えると口の形も少しずつ変わる（1 コマで跳ばない）', () => {
  for (let k = 0; k < 100; k++) {
    const a = k / 100, b = (k + 1) / 100;
    assert.ok(jump(chaserMouth(0, a, 0.42), chaserMouth(0, b, 0.42)) < 0.012, 'おびえ ' + a);
    assert.ok(jump(chaserMouth(a * 0.3, 0, 0.42 + a * 0.05), chaserMouth(b * 0.3, 0, 0.42 + b * 0.05)) < 0.02, '膨らみ ' + a);
  }
});
