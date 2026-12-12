import test from 'node:test'; import assert from 'node:assert/strict';
import { createGame2D, step, TURN_EARLY, TURN_LATE } from '../shared/game2d.js';
import { makeScore } from '../shared/rules.js';
// 横の通路を進み、縦の横道のある列の「手前 off セル（早め）／過ぎて off セル（遅め）」で曲がりを押して、横道へ入れるかを上下・左右 4 通りで調べる
function turnWindow() { const res = [];
for (const side of ['up', 'down']) for (const dirIn of ['right', 'left']) for (let off = -0.9; off <= 0.91; off += 0.1) {
  const g = createGame2D({ difficulty: 'normal', stageIndex: 0, score: makeScore(), seed: 1 }), b = g.board;
  g.enemies.forEach((e, i) => { if (i) { e.alive = false; e.x = e.y = 99; } else { e.x = e.px = 0; e.y = e.py = b.rows - 1; e.state = 'wait'; e.wake = 1e9; e.guard = 1e9; } }); g.rocks.length = 0;
  const id = (c, r) => r * b.cols + c, R = 8, C = 6;
  for (let c = 0; c < b.cols; c++) for (let r = 1; r < b.rows; r++) b.open[id(c, r)] = 0;
  for (let c = 2; c <= 10; c++) { b.open[id(c, R)] = 1; if (c < 10) b.h[id(c, R)] = 1; }
  const rs = side === 'up' ? [5, 6, 7] : [9, 10, 11]; for (const r of rs) b.open[id(C, r)] = 1;
  for (let r = Math.min(...rs, R); r < Math.max(...rs, R); r++) b.v[id(C, r)] = 1;
  const P = g.player, sx = dirIn === 'right' ? 1 : -1; P.x = P.px = C - sx * 3; P.y = P.py = R; P.face = dirIn;
  const pressAt = C + sx * off; // off<0: 手前で押す（早め）、off>0: 過ぎてから（遅め）
  let t = 0; while (g.phase !== 'play' && t++ < 600) step(g, { dir: null, pump: false });
  P.x = C - sx * 3; P.y = R; P.face = dirIn; if (g.phase !== 'play') console.log('phase', g.phase);
  let pressed = false, ok = false;
  for (let k = 0; k < 120; k++) { if (!pressed && (P.x - pressAt) * sx >= 0) pressed = true; step(g, { dir: pressed ? side : dirIn, pump: false }); if (g.events) g.events.length = 0;
    if (pressed && Math.abs(P.x - C) < 0.01 && (side === "up" ? P.y <= 6 : P.y >= 10)) { ok = true; break; } }
  res.push({ side, dirIn, off: +off.toFixed(1), ok });
}
  return res; }
test('曲がりの許し: 早めは 0.8 セル前・遅めは 0.5 セル過ぎまで 4 通りとも横道へ入る。1 セル近く離れていれば入らない（新しく掘る）', () => {
  const res = turnWindow();
  for (const r of res) {
    if (r.off >= -TURN_EARLY + 0.01 && r.off <= TURN_LATE - 0.1 + 0.01) assert.ok(r.ok, `${r.side}/${r.dirIn} ${r.off}`);
    if (r.off <= -0.9 || r.off >= 0.7) assert.ok(!r.ok, `${r.side}/${r.dirIn} ${r.off} は入らないはず`);
  }
});
