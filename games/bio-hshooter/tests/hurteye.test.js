// 動き 20 番（自走 183）: 敵の表情の幅。撃たれた瞬間は目を細め、体力が減ると半目のまま
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hurtEye } from '../shared/render/models.js';
const eye = () => ({ scale: { x: 1, y: 1, z: 1 } });
test('痛み: 撃たれた瞬間（hit=1）は目の縦が 2 割以下、横は広がる', () => {
  const a = eye(); hurtEye(a, { hp: 4, maxHp: 4 }, { hit: 1 }); assert.ok(a.scale.y <= 0.2 && a.scale.x > 1);
  const b = eye(); hurtEye(b, { hp: 4, maxHp: 4 }, { hit: 0 }); assert.equal(b.scale.y, 1, '無傷・平常は変えない');
});
test('弱り: 体力が減るほど半目に（一撃で倒れる敵は対象外）', () => {
  const ys = [4, 3, 1].map((hp) => { const a = eye(); hurtEye(a, { hp, maxHp: 4 }, {}); return a.scale.y; });
  assert.ok(ys[0] === 1 && ys[1] < 1 && ys[2] < ys[1], ys.join());
  const c = eye(); hurtEye(c, { hp: 1, maxHp: 1 }, {}); assert.equal(c.scale.y, 1);
});
