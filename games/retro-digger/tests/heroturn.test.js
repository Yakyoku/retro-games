// 自走 141 回目: 2D 主人公の左右の振り向きが細い線（幅 0.08）にならず、正面のコマ（両目）を通り、足を踏み替える
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawHero, turnTrack, TURN_MIN_W } from '../shared/sprites2d.js';
function mock() {
  const rec = { scales: [], eyes: 0, feet: [] };
  const grad = { addColorStop() {} };
  const ctx = new Proxy({}, { get(o, k) {
    if (k === 'rec') return rec;
    if (k === 'scale') return (x) => rec.scales.push(x);
    if (k === 'ellipse') return (x, y, rx, ry) => { if (Math.abs(rx - 0.045) < 1e-9 && Math.abs(ry - 0.07) < 1e-9) rec.eyes++; if (Math.abs(rx - 0.11) < 1e-9) rec.feet.push(y); };
    if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => grad;
    if (k === 'getTransform') return () => ({ inverse: () => null });
    return o[k] ?? (() => {});
  }, set(o, k, v) { o[k] = v; return true; } });
  return ctx;
}
const st = (tn, face) => ({ face, turn: tn, moving: false, walk: 0, still: 1, go: 0, idle: 0, pumping: -1 });
test('振り向きの間、横の幅は TURN_MIN_W 以上で、まん中では両目が見え、足を持ち上げる', () => {
  const s = {}; turnTrack(s, 'right', 0); turnTrack(s, 'left', 1);
  let minW = 9, twoEyes = 0, lift = 0;
  for (let i = 0; i <= 12; i++) {
    const tn = turnTrack(s, 'left', 1 + i / 120), c = mock(); drawHero(c, 0, 0, 64, st(tn, 'left'), 0.3);
    minW = Math.min(minW, Math.abs(c.rec.scales[0]));
    if (c.rec.eyes >= 2) twoEyes++;
    lift = Math.max(lift, ...c.rec.feet.map((y) => 0.33 - y));
  }
  assert.ok(minW >= TURN_MIN_W - 1e-9, '幅 ' + minW);
  assert.ok(twoEyes >= 3, '両目のコマ ' + twoEyes);
  assert.ok(lift > 0.03, '踏み替え ' + lift);
});
test('振り向いていないときは横顔（目は 1 つ）、上下への向き変えは今までどおり', () => {
  const s = {}; turnTrack(s, 'right', 0); const c = mock(); drawHero(c, 0, 0, 64, st(turnTrack(s, 'right', 5), 'right'), 0.3);
  assert.equal(c.rec.eyes, 1);
  const u = {}; turnTrack(u, 'right', 0); turnTrack(u, 'up', 1); const d = mock(); drawHero(d, 0, 0, 64, st(turnTrack(u, 'up', 1.05), 'up'), 0.3);
  assert.equal(d.rec.eyes, 1);
});
test('自走 182 回目: 上下 ↔ 左右の向き変えでも幅は TURN_MIN_W 以上、左を向いていたら鏡のまま上下へ回る', () => {
  const pairs = [['left', 'up'], ['left', 'down'], ['up', 'left'], ['right', 'up'], ['down', 'right']];
  for (const [a, b] of pairs) for (const pre of ['left', 'right']) {
    const s = {}; turnTrack(s, pre, 0); turnTrack(s, a, 1); turnTrack(s, a, 5); turnTrack(s, b, 6);
    let minW = 9; for (let i = 0; i <= 12; i++) { const c = mock(); drawHero(c, 0, 0, 64, st(turnTrack(s, b, 6 + i / 120), b), 0.3); minW = Math.min(minW, Math.abs(c.rec.scales[0])); }
    assert.ok(minW >= TURN_MIN_W - 1e-9, `${pre}→${a}→${b} 幅 ${minW}`);
  }
});
