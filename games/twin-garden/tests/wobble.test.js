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

test('体の傾きのばね（LEAN）: 止まると 1 回だけ少し揺り戻し、1 秒以内に静まる。fps に依らない', async () => {
  const { LEAN } = await import('../shared/anim/wobble.js');
  const run = (fps) => { const s = makeWobble(); for (let i = 0; i < fps; i++) stepWobble(s, 0.175, 1 / fps, LEAN); let mn = 0, crossings = 0, prev = s.a, settle = null; for (let i = 0; i < fps * 1.5; i++) { stepWobble(s, 0, 1 / fps, LEAN); mn = Math.min(mn, s.a); if (Math.sign(s.a) !== Math.sign(prev) && prev !== 0) crossings++; prev = s.a; if (settle === null && Math.abs(s.a) < 0.01 && i > 2) { let ok = true; const c = { ...s }; for (let j = 0; j < fps; j++) { stepWobble(c, 0, 1 / fps, LEAN); if (Math.abs(c.a) >= 0.01) ok = false; } if (ok) settle = i / fps; } } return { mn, settle }; };
  const a = run(30), b = run(60), c = run(90);
  for (const r of [a, b, c]) { assert.ok(r.mn < -0.005 && r.mn > -0.05, `揺り戻し ${r.mn}`); assert.ok(r.settle !== null && r.settle < 1, `静まる ${r.settle}`); }
  assert.ok(Math.abs(a.mn - c.mn) < 0.005);
});

test('見た目の慣性（INERTIA_KICK）: 走り出しは体が後ろに残り、止まるとつんのめってから 1 秒以内に起きる。fps に依らない', async () => {
  const { LEAN, INERTIA_KICK } = await import('../shared/anim/wobble.js');
  const run = (fps) => {
    const s = makeWobble(); const dt = 1 / fps; let startMin = 0, stopMax = 0, settle = null;
    s.w += -5 * INERTIA_KICK; // 0 → 5 単位/秒
    for (let i = 0; i < fps; i++) { stepWobble(s, 0.175, dt, LEAN); startMin = Math.min(startMin, s.a); }
    const steady = s.a; s.w += 5 * INERTIA_KICK; // 5 → 0
    for (let i = 0; i < fps * 1.5; i++) { stepWobble(s, 0, dt, LEAN); stopMax = Math.max(stopMax, s.a); if (settle === null && i > fps * 0.3 && Math.abs(s.a) < 0.01) settle = i / fps; }
    return { startMin, stopMax, steady, settle };
  };
  const r = [30, 60, 90].map(run);
  for (const q of r) { assert.ok(q.startMin < -0.02, `走り出しで後ろへ ${q.startMin}`); assert.ok(q.stopMax > q.steady + 0.03, `止まるとつんのめる ${q.stopMax}`); assert.ok(q.settle !== null && q.settle < 1, `起きる ${q.settle}`); }
  assert.ok(Math.abs(r[0].stopMax - r[2].stopMax) < 0.01);
});
test('風と着地: テーマで強さが違い、着地の一押しは前へ振れてから 1 秒で静まる', async () => {
  const { windAt, WIND, LAND_KICK, makeWobble, stepWobble } = await import('../shared/anim/wobble.js');
  const peak = (th) => { let m = 0; for (let i = 0; i < 600; i++) m = Math.max(m, Math.abs(windAt(i / 60, th))); return m; };
  assert.ok(peak('meadow') > peak('dusk') && peak('dusk') > peak('moon') && peak('meadow') <= WIND.meadow + 1e-9);
  assert.ok(Math.abs(windAt(1, 'meadow', 0) - windAt(1, 'meadow', 2.1)) > 0.01, 'キャラで位相がずれる');
  const s = makeWobble(); s.w += LAND_KICK; const a = []; for (let i = 0; i < 90; i++) a.push(stepWobble(s, 0, 1 / 60));
  assert.ok(Math.max(...a) > 0.15 && Math.min(...a) < 0, '前へ振れて揺り戻す');
  assert.ok(a.slice(60).every((v) => Math.abs(v) < 0.02), '1 秒で静まる');
});

test('庭を渡る風: 近いものは同じ向きにそよぎ、風は左から右へ流れる', async () => {
  const { gustAt, GUST } = await import('../shared/anim/wobble.js');
  let same = 0, n = 0;
  for (let t = 0; t < 20; t += 0.05) { const a = gustAt(t, 'meadow', 10), b = gustAt(t, 'meadow', 10.6); if (Math.abs(a) > 0.02) { n++; if (Math.sign(a) === Math.sign(b)) same++; } }
  assert.ok(same / n > 0.9, `0.6 離れた 2 本は 9 割以上同じ向き（${same}/${n}）`);
  const dt = 0.1, dx = (1.7 / GUST.k) * dt * 0.7; /* 主な波は x 方向へ 1.7/k 単位/秒で進む */
  let match = 0, m = 0;
  for (let t = 0; t < 20; t += 0.05) { const a = gustAt(t, 'meadow', 5), b = gustAt(t + dt, 'meadow', 5 + dx); m++; if (Math.abs(a - b) < Math.abs(a - gustAt(t + dt, 'meadow', 5 - dx))) match++; }
  assert.ok(match / m > 0.6, '右へ進む波（左へ進む波より合う）');
  for (const th of ['meadow', 'dusk', 'moon']) for (let t = 0; t < 10; t += 0.1) assert.ok(Math.abs(gustAt(t, th, 3)) < 0.1, '傾きは 0.1rad 未満');
});
