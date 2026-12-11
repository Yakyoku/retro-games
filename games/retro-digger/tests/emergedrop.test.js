import test from 'node:test'; import assert from 'node:assert/strict';
import { emergeDrop, dustTint, bandAt, EMERGE_FALL, landDust } from '../shared/rules.js';
test('通り抜けから戻る着地: 上から落ちて大きくつぶれ、揺れ戻し、着地で土ぼこり', () => {
  assert.deepEqual(emergeDrop(-0.8), { dy: 0, sx: 1, sy: 1, dust: -1 }); // 3D の待ち（負の時間）は何もしない
  assert.ok(emergeDrop(0).dy <= -0.34 && emergeDrop(0).sy > 1.15); // 上で縦に伸びている
  assert.ok(emergeDrop(0.09).dy - emergeDrop(0.08).dy > emergeDrop(0.02).dy - emergeDrop(0.01).dy); // だんだん速く落ちる
  const L = emergeDrop(EMERGE_FALL); assert.equal(L.dy, 0); assert.ok(L.sy < 0.7 && L.sx > 1.2); // 着いた瞬間に大きくつぶれる
  assert.ok(emergeDrop(EMERGE_FALL + 0.08).sy > 1); // 揺れ戻しで伸びる
  assert.ok(Math.abs(emergeDrop(0.8).sy - 1) < 0.01);
  assert.equal(emergeDrop(0.05).dust, -1); assert.ok(landDust(emergeDrop(EMERGE_FALL + 0.05).dust, 1).a > 0.3);
});
test('土ぼこりの色は地層の色を砂色へ寄せたもの、深さで段が変わる', () => {
  const soil = dustTint('#c98a3c'), vol = dustTint('#963c2c'), cry = dustTint('#5363b8');
  assert.notDeepEqual(soil, vol); assert.ok(cry[2] > cry[0]); assert.ok(vol[0] > vol[2]);
  assert.deepEqual(dustTint('#f0dcb4'), [240, 220, 180]);
  assert.equal(bandAt(1, 13), 0); assert.equal(bandAt(12, 13), 3); assert.equal(bandAt(-3, 13), 0); assert.equal(bandAt(99, 13), 3);
});
