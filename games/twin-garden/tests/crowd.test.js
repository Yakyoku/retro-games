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
