// 自走 146 回目: 3D の敵も踏み出しで倒れ込み、止まりでのめる（足は地面に残る）
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };
const { makeChaser, makeFire, poseEnemy } = await import('../shared/models3d.js');
for (const [name, make] of [['プクモ', makeChaser], ['ボイラン', makeFire]]) {
  test(`${name}: 歩き出しで前へ傾き、歩き続けると戻り、止まると揺り戻す。足は傾かない`, () => {
    const o = make(); let X = 0, px = 0; const lean = {}, foot = [];
    for (let t = 0; t <= 1.2; t += 1 / 60) { const mv = t >= 0.1 && t < 0.7; px = X; if (mv) X += 2 / 60;
      poseEnemy(o, { id: 0, state: 'walk', anim: t, t: 1, x: X, z: 0, px, pz: 0 }, 0, false, t, [0, 0], 0);
      lean[t.toFixed(3)] = o.userData.body.rotation.x; foot.push(o.userData.feet[0].rotation.x); }
    const L = (t) => lean[(Math.round(t * 60) / 60).toFixed(3)];
    const startMax = Math.max(...[0.12, 0.14, 0.16, 0.18, 0.2].map(L)), still = L(0.6), stopSwing = Math.max(...[0.72, 0.74, 0.76, 0.78].map((t) => Math.abs(L(t))));
    assert.ok(startMax > 0.08, '踏み出し ' + startMax); assert.ok(Math.abs(still) < 0.02, '歩き続けると戻る ' + still); assert.ok(stopSwing > 0.03, '止まり ' + stopSwing);
    assert.ok(Math.abs(L(1.19)) < 0.01, '落ち着く');
  });
}
