// 膨らんだ敵を通路の壁で押さえる（12/9: 2D で膨らんだ敵が土にはみ出して描かれた）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wallSqueeze } from '../shared/rules.js';
import { createGame2D, edgeOpen } from '../shared/game2d.js';
import { makeScore } from '../shared/rules.js';

test('横の通路（上下が土）では縦の半径を通路の半幅＋縁までに押さえ、横へ広がる。片側だけ土・壁なしでは変えない', () => {
  const r = 0.38 * 1.95 * 1.28; // いちばん膨らんだプクモ（セル）
  const a = wallSqueeze(r, true, false); assert.ok(Math.abs(r * a.sy - 0.56) < 1e-9 && a.sx > 1 && a.sx <= 1.45);
  const b = wallSqueeze(r, false, true); assert.ok(Math.abs(r * b.sx - 0.56) < 1e-9 && b.sy > 1);
  assert.deepEqual(wallSqueeze(r, false, false), { sx: 1, sy: 1 });
  assert.deepEqual(wallSqueeze(0.4, true, false), { sx: 1, sy: 1 }, '小さいうちは押さえない');
});

test('実際の 2D の面で、敵のいる横の通路は上下が土（押さえが効く場面がある）', () => {
  const g = createGame2D({ difficulty: 'normal', stageIndex: 0, score: makeScore(), seed: 1 }), b = g.board;
  const n = g.enemies.filter((e) => { const c = Math.round(e.x), r = Math.round(e.y); return !edgeOpen(b, c, r, c, r - 1) && !edgeOpen(b, c, r, c, r + 1); }).length;
  assert.ok(n >= 1, String(n));
});
