// 遠い足音のこもり（自走 158 回目: 足音は距離で大きさだけが変わり、音色は近くても遠くても同じだった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WSGCore } from '../shared/audio/wsg-core.js';

const SR = 48000;
function render(name, opts) {
  const c = new WSGCore(SR); c.playSfx(name, { gain: 1, ...opts });
  const n = Math.round(0.15 * SR), L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i += 128) c.render(L.subarray(i, i + 128), R.subarray(i, i + 128), Math.min(128, n - i));
  let e = 0, d = 0, zc = 0; for (let i = 1; i < n; i++) { const x = L[i] + R[i], p = L[i - 1] + R[i - 1]; e += x * x; d += (x - p) ** 2; if ((x >= 0) !== (p >= 0)) zc++; }
  return { rms: Math.sqrt(e / n), bright: Math.sqrt(d / (e || 1)), zc };
}

for (const name of ['enemy-step', 'enemy-step-fire']) test(`${name}: 遠いほど高い成分が減り（こもる）、少し低くなる`, () => {
  const near = render(name, { far: 0 }), mid = render(name, { far: 0.5 }), far = render(name, { far: 1 });
  assert.ok(near.rms > 0.001, '音が出る');
  assert.ok(far.bright < mid.bright && mid.bright < near.bright * 0.995, `明るさ ${near.bright.toFixed(4)} → ${mid.bright.toFixed(4)} → ${far.bright.toFixed(4)}`);
  assert.ok(far.zc < near.zc, `ゼロ交差 ${near.zc} → ${far.zc}`);
});

test('far を渡さない音（ほかの効果音）は以前と同じ', () => {
  const a = render('enemy-step', {}), b = render('enemy-step', { far: 0 });
  assert.equal(a.bright, b.bright); assert.equal(a.zc, b.zc);
});
