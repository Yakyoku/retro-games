// 手の動き（12/9: 2D の主人公の手は送気しても走っても止まったまま、3D 一人称のノズルには手が無かった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeNozzle, poseNozzleHand } from '../shared/models3d.js';

globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };

test('3D: ノズルに握る手があり、送気の強さで指が曲がり込み親指が押し下がる', () => {
  const n = makeNozzle(), u = n.userData;
  assert.ok(u.hand && u.fingers.length === 4 && u.thumb);
  poseNozzleHand(n, 0); const f0 = u.fingers.map((f) => f.rotation.y), t0 = u.thumb.rotation.x, s0 = u.hand.scale.x;
  poseNozzleHand(n, 1);
  u.fingers.forEach((f, i) => assert.ok(f.rotation.y < f0[i] - 0.5, '指 ' + i));
  assert.ok(u.thumb.rotation.x > t0 + 0.3 && u.hand.scale.x < s0);
});
