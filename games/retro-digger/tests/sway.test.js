// 触角のしなり（12/9: 一定の正弦波で揺れるだけで、止まる・曲がる・跳ねるに遅れてついてこなかった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeSway, swayStep } from '../shared/rules.js';
import { makeChaser, poseEnemy } from '../shared/models3d.js';

globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };

test('止まると先が進行方向へ振れ、揺れ戻りながら 1.5 秒で収まる。一定の速さの間は振れない', () => {
  const s = makeSway(), a = [];
  for (let i = 0; i < 240; i++) { const t = i / 60, x = t < 1 ? 2.6 * t : 2.6; swayStep(s, x, 0, 0, t); a.push(s.a); }
  assert.ok(Math.abs(a[55]) < 0.01, '等速で振れ続けている ' + a[55]); // 動き出しのしなりは収まっている
  const after = a.slice(60, 150), peak = Math.max(...after);
  assert.ok(peak > 0.15, '止まったときのしなり ' + peak);
  let flips = 0; for (let i = 1; i < after.length; i++) if (Math.sign(after[i]) !== Math.sign(after[i - 1]) && Math.abs(after[i]) > 0.005) flips++;
  assert.ok(flips >= 2, '揺れ戻りがない'); assert.ok(Math.abs(a[239]) < 0.01, '収まらない ' + a[239]);
});

test('間が空いたら静止からやり直す（読み込み直後や一時停止明けに暴れない）', () => {
  const s = makeSway(); swayStep(s, 0, 0, 0, 0); swayStep(s, 5, 0, 0, 1); assert.equal(s.a, 0);
});

test('3D: 歩いてから止まると触角が前へしなり、その後収まる', () => {
  const o = makeChaser(), u = o.userData, rx = [];
  for (let i = 0; i < 200; i++) { const t = i / 60; o.position.z = t < 1 ? 1.7 * t : 1.7; poseEnemy(o, { state: 'inflated', anim: 0, t: 0 }, 0, false, t, [0, 0]); rx.push(u.ants[0].rotation.x); }
  const peak = Math.max(...rx.slice(60, 90)); assert.ok(peak > 0.12, String(peak)); assert.ok(Math.abs(rx[199]) < 0.02, String(rx[199]));
});
