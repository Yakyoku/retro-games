// 手の動き（12/9: 2D の主人公の手は送気しても走っても止まったまま、3D 一人称のノズルには手が無かった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeNozzle, poseNozzleHand } from '../shared/models3d.js';

globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };

test('3D: ノズルに握る手があり、送気の強さで指が曲がり込み親指が押し下がる', () => {
  const n = makeNozzle(), u = n.userData;
  assert.ok(u.hand && u.fingers.length === 4 && u.thumb);
  const curl = (f) => f.rotation.y + (f.userData.tip ? f.userData.tip.rotation.y : 0); // 12/9: 付け根と先の 2 節の合計
  assert.ok(u.fingers.every((f) => f.userData.tip), '指は 2 節');
  poseNozzleHand(n, 0); const f0 = u.fingers.map(curl), t0 = u.thumb.rotation.x, s0 = u.hand.scale.x;
  poseNozzleHand(n, 1);
  u.fingers.forEach((f, i) => assert.ok(curl(f) > f0[i] + 0.9, '指 ' + i)); // 先の節がグリップへ巻き込む向き
  assert.ok(u.thumb.rotation.x > t0 + 0.3 && u.hand.scale.x < s0);
});

test('膨らんだ敵の手はばたつき（左右で位相がずれ、しぼみ始めは速い）、膨らんでいなければ動かない', async () => {
  const { flail } = await import('../shared/rules.js');
  const { makeChaser, makeFire, poseEnemy } = await import('../shared/models3d.js');
  assert.equal(flail(1, 0, false, 1), 0);
  const ys = []; const o = makeChaser();
  for (let i = 0; i < 30; i++) { poseEnemy(o, { state: 'inflated', anim: 0, t: 0 }, 0.6, false, i / 60, [0, 0]); ys.push(o.userData.hands.map((h) => h.position.y)); }
  const range = (k) => Math.max(...ys.map((y) => y[k])) - Math.min(...ys.map((y) => y[k]));
  assert.ok(range(0) > 0.08 && range(1) > 0.08, `${range(0)} ${range(1)}`);
  assert.ok(ys.some((y) => Math.sign(y[0]) !== Math.sign(y[1])), '左右が同じに動いている');
  let cross = (rec) => { let n = 0, last = flail(0, 0.6, rec, 1); for (let i = 1; i < 60; i++) { const v = flail(i / 60, 0.6, rec, 1); if (Math.sign(v) !== Math.sign(last)) n++; last = v; } return n; };
  assert.ok(cross(true) > cross(false));
  const f = makeFire(), z = [];
  for (let i = 0; i < 60; i++) { poseEnemy(f, { state: 'walk', anim: i / 60, t: i / 60 }, 0, false, i / 60, [0, 0]); z.push(f.userData.arms[0].position.z); }
  assert.ok(Math.max(...z) - Math.min(...z) > 0.15, 'ボイランが歩いても腕が振れない');
});
