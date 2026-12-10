// 3D の主人公の上下半身（自走 131 回目）: 上半身だけが腰を支点に傾き、頭は打ち消して水平に近く、脚は傾かない
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };
const { makeHero, poseHero, heroLean } = await import('../shared/models3d.js');

test('走ると上半身が前へ 0.1〜0.16 rad 傾き、頭はその約 6 割を打ち消す', () => {
  for (let t = 0; t < 1; t += 0.05) { const L = heroLean('walk', t); assert.ok(L.lean >= 0.1 && L.lean <= 0.17); assert.ok(L.head < 0 && Math.abs(L.head / L.lean + 0.6) < 0.15); }
  assert.deepEqual(heroLean('wait', 1), { lean: 0, head: 0 });
  assert.ok(heroLean('pump', 0, 1).lean < 0, '送気で後ろへ反る');
});
test('モデル: 上半身のグループだけが傾き、脚・体全体は傾かない。切り替えはなめらか', () => {
  const h = makeHero(), u = h.userData;
  assert.ok(u.upper && u.upper.children.includes(u.head) && !u.upper.children.includes(u.legs[0]));
  let t = 0; for (let i = 0; i < 60; i++) { poseHero(h, 'wait', t); t += 1 / 60; }
  assert.ok(Math.abs(u.upper.rotation.x) < 1e-6);
  let prev = u.upper.rotation.x, mx = 0;
  for (let i = 0; i < 60; i++) { t += 1 / 60; poseHero(h, 'walk', t); mx = Math.max(mx, Math.abs(u.upper.rotation.x - prev)); prev = u.upper.rotation.x; }
  assert.ok(u.upper.rotation.x > 0.1, String(u.upper.rotation.x)); assert.ok(mx < 0.035, '1 コマの変化 ' + mx);
  assert.equal(u.body.rotation.x, 0);
});
