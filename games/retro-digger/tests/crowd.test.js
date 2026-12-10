// 敵の群れ（12/9: 敵どうしが重なって描かれていた。2D で 1 フレーム平均 5 組）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { queueHold, spreadOffsets, QUEUE_WAIT } from '../shared/rules.js';

const P = (o) => [o.x, o.y], dt = 1 / 60;
test('すぐ前の敵の後ろで待ち、向かい合う相手とはすれ違い、待ちすぎたら追い越す', () => {
  const a = { alive: true, state: 'walk', x: 0, y: 0 }, b = { alive: true, state: 'walk', x: 0.6, y: 0, mvx: 1, mvy: 0 };
  assert.equal(queueHold(a, [a, b], 1, 0, P, 0.8, 0.4, dt), true, '同じ向きの前の敵の後ろで待つ');
  assert.equal(queueHold(b, [a, b], 1, 0, P, 0.8, 0.4, dt), false, '前の敵は止まらない');
  b.mvx = -1; a.qT = 0; assert.equal(queueHold(a, [a, b], 1, 0, P, 0.8, 0.4, dt), false, '向かい合う相手とはすれ違う');
  b.state = 'wait'; a.qT = 0; let n = 0; while (queueHold(a, [a, b], 1, 0, P, 0.8, 0.4, dt) && n < 200) n++;
  assert.ok(Math.abs(n * dt - QUEUE_WAIT) < 0.05, `待ちは ${n * dt} 秒で切り上げる`);
  b.state = 'ghost'; a.qPass = 0; assert.equal(queueHold(a, [a, b], 1, 0, P, 0.8, 0.4, dt), false, '通り抜け中は避けない');
  const c = { alive: true, state: 'walk', x: 0.3, y: 0.6 }; a.qPass = 0; assert.equal(queueHold(a, [a, c], 1, 0, P, 0.8, 0.4, dt), false, '横の通路の敵は関係ない');
});

test('重なった敵は見た目だけ押し離される（同じ位置の 2 体は進む向きに沿って前後へ、離れていれば動かさない）', () => {
  const a = { id: 0, x: 3, y: 3, mvx: 1, mvy: 0 }, b = { id: 1, x: 3, y: 3, mvx: 1, mvy: 0 }, c = { id: 2, x: 8, y: 3 };
  const s = spreadOffsets([a, b, c], P, 0.9, 0.42);
  assert.ok(s.get(a)[0] > 0.4 && s.get(b)[0] < -0.4 && Math.abs(s.get(a)[1]) < 1e-9, JSON.stringify([...s.values()]));
  assert.deepEqual(s.get(c), [0, 0]);
  const d = { id: 0, x: 0, y: 0 }, e = { id: 1, x: 0.5, y: 0 }, s2 = spreadOffsets([d, e], P, 0.9, 0.42);
  assert.ok(s2.get(d)[0] < 0 && s2.get(e)[0] > 0 && Math.abs(s2.get(d)[0]) <= 0.42);
});
test('通路に沿わせる（自走 135 回目）: 横の通路では縦へはみ出さず、その分を横へ回す。行き止まりは開いた側へ。4 方向とも閉じていればそのまま', async () => {
  const { tunnelLimit } = await import('../shared/rules.js');
  const horiz = (dx, dy) => dy === 0;
  const a = tunnelLimit(0.1, 0.3, horiz); assert.equal(a[1], 0); assert.ok(Math.abs(Math.abs(a[0]) - Math.hypot(0.1, 0.3)) < 1e-9);
  const deadEnd = (dx, dy) => dx === 1 && dy === 0; const b = tunnelLimit(-0.3, 0, deadEnd); assert.ok(b[0] > 0.29 && b[1] === 0);
  assert.deepEqual(tunnelLimit(0.2, 0.1, () => false), [0.2, 0.1]);
});
test('3D（通路の制限なし）は同じ所の 3 体を等間隔の席に並べ、まん中も含めて重ならない', () => {
  const es = [0, 1, 2].map((id) => ({ id, x: 5, y: 5, mvx: 1, mvy: 0 })); const s = spreadOffsets(es, P, 0.9, 0.42);
  const xs = es.map((e) => 5 + s.get(e)[0]).sort((p, q) => p - q); assert.ok(xs[1] - xs[0] > 0.8 && xs[2] - xs[1] > 0.8, JSON.stringify(xs));
});
