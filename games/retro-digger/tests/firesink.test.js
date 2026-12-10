// ボイランの前ぶれ（自走 151 回目: 前ぶれでは点線の輪郭と目だけで、体が描かれず沈み込みが無かった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawFire } from '../shared/sprites2d.js';

function recorder() {
  const log = { fill: 0, clip: 0, scales: [] };
  const ctx = new Proxy({}, { get(o, k) {
    if (k in o) return o[k];
    if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} });
    if (k === 'fill') return () => { log.fill++; };
    if (k === 'clip') return () => { log.clip++; };
    if (k === 'scale') return (a, b) => { log.scales.push([a, b]); };
    return () => {};
  }, set(o, k, v) { o[k] = v; return true; } });
  return { ctx, log };
}

test('前ぶれでは体を描き、足元を支点に横へ広がって縦につぶれる（進むほど平たい）', () => {
  const run = (k) => { const { ctx, log } = recorder(); drawFire(ctx, 0, 0, 80, { state: 'ghostWarn', t: k, sink: k, anim: 0, face: 'right', amt: 0, look: [0, 0] }, 0.3); return log; };
  const a = run(0.3), b = run(0.8);
  assert.ok(a.fill > 10, '体（足・釜・目など）が描かれる: ' + a.fill);
  assert.equal(a.clip, 1, '地面より下は切り取る');
  const sq = (l) => l.scales.find(([x, y]) => x > 1 && y < 1);
  assert.ok(sq(a) && sq(b) && sq(b)[1] < sq(a)[1] && sq(b)[0] > sq(a)[0]);
});
