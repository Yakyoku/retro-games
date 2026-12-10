// 動き 12 番（自走 177）: 光の帯は世界に置いていく。スクロールの速さぶん、帯の点が後ろ（−x）へ流れる
import test from 'node:test';
import assert from 'node:assert/strict';
import { Ribbons } from '../shared/render/ribbons.js';

test('止まっている物の帯もスクロールで後ろへ伸びる', () => {
  const r = new Ribbons(2000);
  for (let f = 0; f < 30; f++) { r.touch('k', 5, 5, 0, 0.1, [1, 1, 1], 0.5); r.update(1 / 60, -2.2); }
  const pts = r.list.get('k').pts, xs = pts.map((p) => p.x);
  assert.ok(pts.length >= 5, '点が増える');
  assert.ok(Math.min(...xs) < 5 - 0.8, `最古の点が後ろへ流れる（${Math.min(...xs).toFixed(2)}）`);
  assert.ok(Math.abs(xs[xs.length - 1] - 5) < 0.06, '先頭は物の位置');
});

test('流れ無し（driftX=0）なら以前どおり点は動かない', () => {
  const r = new Ribbons(2000);
  for (let f = 0; f < 30; f++) { r.touch('k', 5, 5, 0, 0.1, [1, 1, 1], 0.5); r.update(1 / 60); }
  for (const p of r.list.get('k').pts) assert.equal(p.x, 5);
});
