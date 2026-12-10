// 3D の主人公の足首（自走 132 回目）
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };
const { heroAnkle, makeHero, poseHero } = await import('../shared/models3d.js');

test('接地中のまん中は靴が地面と平ら（脚の傾き＋足首 = 0）', () => {
  for (const ph of [-0.3, 0, 0.3]) { const world = Math.sin(ph) * 0.5 + heroAnkle(ph); assert.ok(Math.abs(world) < 1e-9, `${ph}: ${world}`); }
});
test('接地の終わりにかかとが上がり（つま先下）、着地前につま先が上がる', () => {
  const push = Math.sin(Math.PI / 2 - 0.05) * 0.5 + heroAnkle(Math.PI / 2 - 0.05); assert.ok(push > 0.4, '蹴り出し ' + push);
  const pre = Math.sin(1.5 * Math.PI - 0.05) * 0.5 + heroAnkle(1.5 * Math.PI - 0.05); assert.ok(pre < -0.25, '着地前 ' + pre);
});
test('1 周の間で角度が跳ばない', () => {
  let prev = heroAnkle(0), mx = 0;
  for (let i = 1; i <= 2000; i++) { const a = heroAnkle(i / 2000 * 2 * Math.PI); mx = Math.max(mx, Math.abs(a - prev)); prev = a; }
  assert.ok(mx < 0.01, String(mx));
});
test('モデル: 走ると足首が動き、止まると 0', () => {
  const h = makeHero(), u = h.userData; poseHero(h, 'walk', 0.2); assert.ok(u.legs.some((l) => Math.abs(l.userData.ankle.rotation.x) > 0.05));
  poseHero(h, 'wait', 0.3); assert.ok(u.legs.every((l) => l.userData.ankle.rotation.x === 0));
});
