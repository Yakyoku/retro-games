// 揺れ物のばね: fps が違っても同じ揺れ方・止まってから 0.3〜1 秒で静まる・ずれた入力でも壊れない
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepWobble, makeWobble } from '../shared/anim/wobble.js';

function run(fps, sec, targetAt) {
  const s = makeWobble(), dt = 1 / fps, out = [];
  for (let i = 0; i * dt < sec; i++) { const t = i * dt; stepWobble(s, targetAt(t), dt); out.push([t + dt, s.a]); }
  return out;
}
const at = (log, t) => log.reduce((b, r) => (Math.abs(r[0] - t) < Math.abs(b[0] - t) ? r : b))[1];

test('揺れ物: 30fps・60fps・90fps で同じ揺れ方（差 0.02rad 未満）', () => {
  const drive = (t) => (t < 0.5 ? -0.4 : 0); // 0.5 秒進んで止まる
  const a = run(30, 1.5, drive), b = run(60, 1.5, drive), c = run(90, 1.5, drive);
  for (const t of [0.2, 0.5, 0.7, 0.9, 1.2]) { assert.ok(Math.abs(at(a, t) - at(b, t)) < 0.02, `30/60 t=${t}`); assert.ok(Math.abs(at(c, t) - at(b, t)) < 0.02, `90/60 t=${t}`); }
});

test('揺れ物: 止まると行きすぎて戻り（揺り戻しあり）、0.3〜1 秒で 0.02rad 以内に静まる', () => {
  const log = run(60, 3, (t) => (t < 1 ? -0.4 : 0));
  const after = log.filter((r) => r[0] > 1);
  assert.ok(Math.max(...after.map((r) => r[1])) > 0.02, '揺り戻しがない');
  const settle = after.find((r, i) => after.slice(i).every((q) => Math.abs(q[1]) < 0.02))[0] - 1;
  assert.ok(settle >= 0.3 && settle <= 1, `静まるまで ${settle.toFixed(2)} 秒`);
});

test('揺れ物: 大きすぎる入力・長い dt・NaN でも角度は有限で上限内', () => {
  const s = makeWobble();
  for (const [t, dt] of [[50, 0.016], [-50, 2], [NaN, 0.016], [0.3, -1], [0.3, 0.5]]) { stepWobble(s, t, dt); assert.ok(Number.isFinite(s.a) && Math.abs(s.a) < 1.5); }
});
