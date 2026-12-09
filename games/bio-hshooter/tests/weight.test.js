// 動き 11 番（自走 153）: 操作の重さが速さの段階・向きでそろうこと
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, SPEEDS, PLAYER_ACC_TICKS } from '../shared/game-core.js';

function ready(lv) { const s = createGame({ invincible: true }); for (let i = 0; i < 80; i++) step(s, {}); s.player.enter = 0; s.player.x = 4; s.player.y = 4; s.player.speedLv = lv; s.player.vx = 0; s.player.vy = 0; return s; }

test('どの段階でも最高速まで同じ tick 数、斜めでも速さは同じ', () => {
  for (let lv = 0; lv < SPEEDS.length; lv++) {
    const s = ready(lv); let n = 0;
    while (Math.hypot(s.player.vx, s.player.vy) < SPEEDS[lv] - 1e-6 && n < 20) { step(s, { x: 1, y: 1 }); n++; }
    assert.equal(n, PLAYER_ACC_TICKS, `段階 ${lv}`);
    for (let i = 0; i < 5; i++) step(s, { x: 1, y: 1 });
    assert.ok(Math.abs(Math.hypot(s.player.vx, s.player.vy) - SPEEDS[lv]) < 1e-6, `斜めの速さ 段階 ${lv}`);
  }
});
