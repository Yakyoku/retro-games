// ボス前の予兆（自走 42）: 各面でボスが出る約 3 秒前に 'approach' が 1 回だけ出て、曲を消す指示が同時に出る
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step } from '../shared/game-core.js';
import { STAGES } from '../shared/stages.js';

for (let i = 0; i < STAGES.length; i++) {
  test(`第 ${i + 1} 面: ボスの約 3 秒前に予兆が 1 回`, () => {
    const s = createGame({ stage: i, seed: 1 }); s.lives = 99;
    let tA = -1, tB = -1, nA = 0, fade = false;
    for (let g = 0; g < 60 * 400 && tB < 0; g++) {
      step(s, { x: 0, y: 0, fire: false });
      s.player.inv = 999; s.lives = 99;
      for (const e of s.events) {
        if (e.t === 'approach') { nA++; if (tA < 0) tA = g; }
        if (e.t === 'music' && !e.id && tA === g) fade = true;
        if (e.t === 'boss') tB = g;
      }
      s.events.length = 0;
    }
    assert.ok(tB > 0, 'ボスが出る');
    assert.equal(nA, 1, '予兆は 1 回');
    assert.ok(fade, '予兆と同時に曲を消す');
    const sec = (tB - tA) / 60;
    assert.ok(sec > 2.4 && sec < 4.5, `予兆からボスまで ${sec.toFixed(1)} 秒`);
  });
}
