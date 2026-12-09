// 送気の手首のはね（自走 128 回目）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeKick, kickHit, kickStep } from '../shared/rules.js';

test('1 回の送気で手首が上へはね、0.3 秒でほぼ戻る', () => {
  const K = makeKick(); kickHit(K, 1); let mx = 0, t = 0, at = 0;
  while (t < 0.3) { const a = kickStep(K, 1 / 60); t += 1 / 60; if (a > mx) { mx = a; at = t; } }
  assert.ok(mx > 0.7 && mx < 1.2, '最大 ' + mx); assert.ok(at < 0.06, '素早くはねる ' + at);
  assert.ok(Math.abs(K.a) < 0.05, '戻る ' + K.a);
});
test('コマの間隔が違っても同じ動き（ばらつき 0.05 以内）', () => {
  const run = (dt) => { const K = makeKick(); kickHit(K, 1); let t = 0; while (t < 0.05 - 1e-9) { kickStep(K, dt); t += dt; } return K.a; };
  assert.ok(Math.abs(run(1 / 60) - run(1 / 120)) < 0.05);
});
test('続けて送気すると重なって大きくなりすぎない（5 回で 2 未満）', () => {
  const K = makeKick(); let mx = 0;
  for (let i = 0; i < 5; i++) { kickHit(K, 1); for (let f = 0; f < 15; f++) mx = Math.max(mx, kickStep(K, 1 / 60)); }
  assert.ok(mx < 2, String(mx));
});
