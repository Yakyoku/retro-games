// 光と演出（自走 165）: 大きな爆発の白い閃光は、前の閃光から 0.35 秒たっていなければ弱まる（連鎖で画面が点滅しない）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../shared/render/world.js';
test('閃光の間引き', () => {
  const w = { t: 0 }, g = (s) => World.prototype.flashGate.call(w, s);
  assert.equal(g(0.5), 1, '小さな爆発は対象外');
  assert.equal(g(2.4), 1, '最初の大きな閃光はそのまま');
  w.t = 0.1; const a = g(2.4); assert.ok(a < 0.35 && a >= 0.2, `0.1 秒後 ${a}`);
  w.t = 0.2; assert.ok(g(2.4) < 0.35);
  w.t = 1.0; assert.equal(g(2.4), 1, '間が空けば元どおり');
});
