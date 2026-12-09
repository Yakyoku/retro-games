import test from 'node:test';
import assert from 'node:assert/strict';
import { makeIdle, stepIdle, IDLE } from '../shared/anim/idle.js';

const run = (seed, sec, fps, moving = () => false) => { const st = makeIdle(seed), vs = []; for (let i = 0; i < sec * fps; i++) vs.push(stepIdle(st, moving(i / fps), 1 / fps)); return vs; };
test('待機の重心移動: 1.2 秒たってから左右へ、間隔はばらつき、キャラでずれる', () => {
  const a = run(11, 60, 60);
  assert.ok(a.slice(0, 60).every((v) => v === 0), '1 秒までは動かない');
  assert.ok(Math.max(...a) > 0.55 && Math.min(...a) < -0.55, '左右の両方へ');
  assert.ok(a.every((v) => Math.abs(v) <= 1), '範囲');
  // 向きが変わる時刻の間隔
  const turns = []; let prev = 0; a.forEach((v, i) => { const s = Math.sign(Math.round(v * 10)); if (s && s !== prev) { turns.push(i / 60); prev = s; } });
  const gaps = turns.slice(1).map((t, i) => t - turns[i]);
  assert.ok(gaps.length >= 12, `移す回数 ${gaps.length}`);
  assert.ok(Math.max(...gaps) - Math.min(...gaps) > 1, 'ばらつき');
  const b = run(29, 60, 60); assert.ok(a.some((v, i) => Math.abs(v - b[i]) > 0.5), 'アカネとソラで違う');
  // 1 フレームの変化が小さい（なめらか）
  assert.ok(a.slice(1).every((v, i) => Math.abs(v - a[i]) < 0.12));
});
test('待機の重心移動: 動き出すと真ん中へ戻り、fps に依らない', () => {
  const st = makeIdle(11); for (let i = 0; i < 240; i++) stepIdle(st, false, 1 / 60);
  for (let i = 0; i < 30; i++) stepIdle(st, true, 1 / 60);
  assert.ok(Math.abs(st.v) < 0.01);
  const a = run(11, 20, 60), c = run(11, 20, 30);
  assert.ok(c.every((v, i) => Math.abs(v - a[i * 2 + 1]) < 0.1), '30fps と 60fps の差（重心の幅 −1〜1 のうち 0.1 未満）');
  assert.equal(stepIdle(makeIdle(3), false, NaN), 0);
  void IDLE;
});
