import test from 'node:test';
import assert from 'node:assert';
import { Camera2D } from '../experiments/01-2d/camera2d.js';

const run = (fps, steps) => { const cam = new Camera2D(); const p = { x: 5, y: 0, face: 1, grounded: true, state: 'play' }; let v = cam.update(p, 1 / fps, 16.5, true, true); const out = [];
  for (let i = 0; i < fps * 2; i++) { steps(p, i / fps); v = cam.update(p, 1 / fps, 16.5, true); out.push(v); } return out; };

test('カメラ: 小さなジャンプでは上下に動かず、落ちたら追う', () => {
  const jump = run(60, (p, t) => { p.grounded = t > 0.6; p.y = p.grounded ? 0 : 4 * t * (0.6 - t) * 3; });
  assert.ok(Math.max(...jump.map((v) => Math.abs(v.cy - 1.35))) < 1e-9);
  const fall = run(60, (p, t) => { p.grounded = false; p.y = -8 * t * t; });
  assert.ok(fall.at(-1).cy < -20, '落下に追いつく');
});

test('カメラ: 60fps と 20fps で同じ時間に同じ所へ追いつき、速さが段差なく変わる', () => {
  const step = (p, t) => { if (t > 0.1) p.face = -1; };
  const a = run(60, step), b = run(20, step);
  for (const k of [0.5, 1, 1.5]) assert.ok(Math.abs(a[Math.round(k * 60) - 1].x0 - b[Math.round(k * 20) - 1].x0) < 0.08, `${k}s`);
  const vs = a.slice(1).map((v, i) => (v.x0 - a[i].x0) * 60);
  assert.ok(Math.max(...vs.slice(1).map((v, i) => Math.abs(v - vs[i]))) < 0.2, '1 コマで速さが 0.2 m/s 以上変わらない');
});

test('カメラ: 0.2 秒だけ逆を向いても先読みは振れず、0.25 秒続けば切り替わる', () => {
  const short = run(60, (p, t) => { p.face = t > 0.5 && t < 0.7 ? -1 : 1; });
  assert.ok(Math.max(...short.map((v) => Math.abs(v.x0 - short[0].x0))) < 1e-6, '短い逆向きでは動かない');
  const long = run(60, (p, t) => { p.face = t > 0.5 ? -1 : 1; });
  assert.ok(long.at(-1).x0 < long[0].x0 - 0.3, '向きが続けば反対側を見せる（左の壁の手前で止まる）');
});
