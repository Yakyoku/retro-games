import test from 'node:test'; import assert from 'node:assert/strict';
import { popFlash } from '../shared/rules.js';
test('3D の破裂の光: プクモは丸く青緑、ボイランは横長で橙、光は速く抜ける', () => {
  const c = popFlash('chaser', 0.5), f = popFlash('fire', 0.5);
  assert.equal(c.sx, c.sy); assert.ok(f.sx / f.sy > 1.6); assert.notEqual(c.color, f.color);
  assert.equal(popFlash('chaser', 0).opacity, 1); assert.equal(popFlash('chaser', 1).opacity, 0);
  assert.equal(popFlash('fire', 1).light, 0); assert.ok(popFlash('fire', 0.5).light < 6 * 0.5); // 光は不透明度より速く抜ける
  assert.ok(popFlash('chaser', 0.3).sx - popFlash('chaser', 0).sx > popFlash('chaser', 1).sx - popFlash('chaser', 0.7).sx); // 速く出てゆっくり
});
