// 向きの補間: 90° の向き変えが 30/60/90fps のどれでも 0.25〜0.4 秒で残り 6° 以内、1 フレームで 30° 以上飛ばない（60fps 以上）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { turnToward } from '../shared/anim/turn.js';

test('向きの補間: 90° に 0.25〜0.4 秒（fps に依らない）・60fps 以上で 1 フレーム 30° 未満', () => {
  const res = {};
  for (const fps of [30, 60, 90]) {
    let a = 0, t = 0, maxStep = 0; const want = Math.PI / 2, dt = 1 / fps;
    while (Math.abs(want - a) > (6 * Math.PI) / 180) { const b = turnToward(a, want, dt); maxStep = Math.max(maxStep, Math.abs(b - a)); a = b; t += dt; }
    res[fps] = t;
    assert.ok(t >= 0.25 && t <= 0.4, `${fps}fps で ${t.toFixed(3)} 秒`);
    if (fps >= 60) assert.ok((maxStep * 180) / Math.PI < 30, `${fps}fps で 1 フレーム ${((maxStep * 180) / Math.PI).toFixed(1)}°`);
  }
  assert.ok(Math.abs(res[30] - res[90]) < 0.05, '30fps と 90fps で 0.05 秒以上違う');
});

test('向きの補間: 近いほうへ回る（350°→10° は +20°）・長い dt でも行きすぎない', () => {
  const a = turnToward((350 * Math.PI) / 180, (10 * Math.PI) / 180, 1);
  assert.ok(Math.abs(Math.atan2(Math.sin(a), Math.cos(a)) - (10 * Math.PI) / 180) < 0.05);
});
