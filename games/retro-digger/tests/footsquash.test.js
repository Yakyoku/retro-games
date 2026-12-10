// プクモの足の着地のつぶれ（自走 152 回目: 着地でも足の形が変わらなかった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hopFootSquash, hopScaled, HOP_CONTACT } from '../shared/rules.js';

test('着地の瞬間は 0 から始まり、接地の始め 20% で最大、40% で戻り、空中では 0', () => {
  assert.equal(hopFootSquash(0), 0);
  assert.ok(Math.abs(hopFootSquash(HOP_CONTACT * 0.2) - 1) < 1e-9);
  assert.ok(hopFootSquash(HOP_CONTACT * 0.4) < 1e-9 && hopFootSquash(HOP_CONTACT * 0.6) === 0 && hopFootSquash(0.8) === 0);
  for (let k = 0; k < 50; k++) assert.ok(Math.abs(hopFootSquash(k / 50 * HOP_CONTACT) - hopFootSquash((k + 1) / 50 * HOP_CONTACT)) < 0.25, '1 コマで跳ばない');
});

test('歩きの重み w が跳ねと一緒に足のつぶれも弱める', () => {
  assert.equal(hopScaled(0.2, 0.4).w, 0.4);
});
