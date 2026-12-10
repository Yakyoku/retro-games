// 自走 145 回目: やられの顔は 1 コマで切り替えず、見開いた目 → × の目、ランプは点滅して消え、手は放り出される
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deathFace } from '../shared/rules.js';
test('1 コマ目は見開いた目でランプも点き、× は 0.1 秒から 0.25 秒で現れる', () => {
  const a = deathFace(0); assert.equal(a.shock, 1); assert.equal(a.cross, 0); assert.ok(a.lamp > 0.9); assert.equal(a.fling, 0);
  assert.equal(deathFace(0.05).cross, 0); assert.equal(deathFace(0.25).cross, 1); assert.equal(deathFace(0.3).shock, 0);
  assert.equal(deathFace(0.4).lamp, 0); assert.equal(deathFace(0.2).fling, 1);
});
test('× の目と手は 1 コマ（1/60 秒）で大きく跳ばない', () => {
  let p = deathFace(0); for (let k = 1 / 60; k < 1; k += 1 / 60) { const d = deathFace(k); assert.ok(Math.abs(d.cross - p.cross) < 0.13 && Math.abs(d.shock - p.shock) < 0.18 && Math.abs(d.fling - p.fling) < 0.13, `${k}`); p = d; }
});
