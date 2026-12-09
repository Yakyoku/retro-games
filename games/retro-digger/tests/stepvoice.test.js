// 敵の種類で足音の音色が違う（自走 130 回目）: ボイランは低く長い「どすっ」、プクモは高く短い「ぽふ」
import { test } from 'node:test';
import assert from 'node:assert/strict';

const render = async (name) => {
  const { WSGCore } = await import('../shared/audio/wsg-core.js');
  const c = new WSGCore(48000); c.handle({ type: 'sfx', name, opts: {} });
  const out = []; const L = new Float32Array(128), R = new Float32Array(128);
  for (let n = 0; n < 60; n++) { c.render(L, R, 128); out.push(...L); }
  return out;
};
const stats = (x) => {
  let zc = 0, e = 0, last = -1; const th = Math.max(...x.map(Math.abs)) * 0.05;
  for (let i = 1; i < x.length; i++) { if ((x[i - 1] < 0) !== (x[i] < 0)) zc++; e += x[i] * x[i]; if (Math.abs(x[i]) > th) last = i; }
  return { zc: zc / x.length, e, len: last / 48000 };
};
test('ボイランの足音はプクモより低く（ゼロ交差が少なく）、長く、重い（エネルギーが大きい）', async () => {
  const a = stats(await render('enemy-step')), b = stats(await render('enemy-step-fire'));
  assert.ok(b.len > a.len * 1.5, `長さ ${a.len.toFixed(3)} / ${b.len.toFixed(3)}`);
  assert.ok(b.e > a.e, `エネルギー ${a.e.toFixed(2)} / ${b.e.toFixed(2)}`);
  const lowRatio = (x) => { const k = 1 - Math.exp(-2 * Math.PI * 300 / 48000); let z = 0, lo = 0, e = 0; for (const v of x) { z += (v - z) * k; lo += z * z; e += v * v; } return lo / e; };
  const ra = lowRatio(await render('enemy-step')), rb = lowRatio(await render('enemy-step-fire'));
  assert.ok(rb > ra * 1.3, `300Hz より下の割合 ${ra.toFixed(3)} / ${rb.toFixed(3)}`);
});
test('どちらの足音も一覧にあり、実際のゲーム（2D・3D）が種類で使い分ける', async () => {
  const { events } = await import('../shared/audio/events.js'); const fs = await import('node:fs');
  for (const n of ['enemy-step', 'enemy-step-fire']) assert.ok(events.some((e) => e.name === n), n);
  for (const f of ['experiments/01-arcade-2d/app.js', 'experiments/02-underground-3d/app.js'])
    assert.ok(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8').includes("n.type === 'fire' ? 'enemy-step-fire' : 'enemy-step'"), f);
});
