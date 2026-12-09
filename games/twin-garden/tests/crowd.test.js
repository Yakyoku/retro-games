import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../shared/core/game.js';
import { C } from '../shared/core/config.js';

test('群れ: 回収対象どうしは押し合い、30 秒たっても体が半分以上重ならない（全 12 面）', () => {
  for (let st = 0; st < 12; st++) {
    const g = new Game({ difficulty: 'normal', mode: 'arcade', startStage: st, seed: 11 + st }); g.lives = 99;
    let worst = Infinity;
    for (let t = 0; t < 60 * 30; t++) {
      g.step({ r: { x: 0, y: 0 }, b: { x: 0, y: 0 } });
      if (t < 120 || t % 10) continue;
      const ms = g.mush.filter((m) => m.alive);
      for (let a = 0; a < ms.length; a++) for (let b = a + 1; b < ms.length; b++) worst = Math.min(worst, Math.hypot(ms[a].x - ms[b].x, ms[a].y - ms[b].y));
    }
    assert.ok(worst > C.mushRadius, `${st + 1} 面 いちばん近い 2 匹 ${worst.toFixed(3)}`);
  }
});

test('驚いた子は自機と反対へ少し後ずさり、落ち着くと戻る（fps に依らない）', async () => {
  const { makeBackoff, stepBackoff, BACKOFF } = await import('../shared/anim/crowd.js');
  const run = (fps) => { const st = makeBackoff(); const tr = []; for (let i = 0; i < fps * 2; i++) tr.push(stepBackoff(st, 1, i < fps * 0.8, 1, 0, 1 / fps)); return tr; };
  for (const fps of [30, 60, 90]) {
    const tr = run(fps), peak = tr[Math.round(fps * 0.8) - 1];
    assert.ok(peak.x > BACKOFF.dist * 0.95 && peak.x <= BACKOFF.dist + 1e-9, '自機と反対（+x）へ dist まで');
    assert.ok(Math.abs(peak.y) < 1e-9);
    assert.ok(tr[tr.length - 1].x < BACKOFF.dist * 0.03, '落ち着くと戻る');
    for (let i = 1; i < tr.length; i++) assert.ok(Math.abs(tr[i].x - tr[i - 1].x) < 0.05, '1 フレームで飛ばない');
  }
  const a = run(30)[17].x, b = run(60)[35].x; assert.ok(Math.abs(a - b) < 0.01);
});
