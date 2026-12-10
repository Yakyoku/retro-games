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

// 動き 32 番（自走 195）: 面の媒質で跡が流れる
import { MEDIUM } from '../shared/render/world.js';
function trailRise(md, fps = 60) { const r = new Ribbons(2000); for (let f = 0; f < fps * 0.6; f++) { r.touch('k', 5, 5, 0, 0.6, [1, 1, 1], 0.5); r.update(1 / fps, 0, md); }
  const pts = r.list.get('k').pts; return { old: pts[0].y - 5, head: pts[pts.length - 1].y - 5, spread: Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y)) }; }
test('体液では跡が浮いて揺らぎ、真空ではまっすぐ、先頭は物から離れない', () => {
  const air = trailRise(MEDIUM[0].trail), fl = trailRise(MEDIUM[1].trail), vac = trailRise(MEDIUM[2].trail);
  assert.equal(vac.spread, 0, '真空はまっすぐ');
  assert.ok(fl.old > air.old + 0.1 && air.old > 0, `体液 ${fl.old.toFixed(2)} > 空気 ${air.old.toFixed(2)} > 0`);
  for (const v of [air, fl]) assert.ok(Math.abs(v.head) < 0.02, `先頭 ${v.head}`);
  const a30 = trailRise(MEDIUM[1].trail, 30), a144 = trailRise(MEDIUM[1].trail, 144);
  assert.ok(Math.abs(a30.old - a144.old) < 0.08, `30/144fps ${a30.old} ${a144.old}`);
});
