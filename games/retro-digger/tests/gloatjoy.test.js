import test from 'node:test'; import assert from 'node:assert/strict';
import { gloatJoy } from '../shared/rules.js';
test('プクモの喜び: やられた直後は無表情、0.4 秒で満面の笑み、跳ねは喜びの量に比例', () => {
  assert.equal(gloatJoy(null).joy, 0); assert.equal(gloatJoy(0).joy, 0); assert.equal(gloatJoy(0.1).hop, 0);
  assert.equal(gloatJoy(0.4).joy, 1); assert.ok(gloatJoy(0.3).joy > 0 && gloatJoy(0.3).joy < 1);
  let mx = 0; for (let t = 0.4; t < 2; t += 0.01) mx = Math.max(mx, gloatJoy(t).hop); assert.ok(mx > 0.09 && mx <= 0.1);
  assert.notEqual(gloatJoy(0.6, 0).hop, gloatJoy(0.6, 1).hop); // 個体で跳ねがずれる
});
