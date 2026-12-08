// 自走 126: 連射は途切れない一定のリズム（画面内 6 発の上限に当たって「5 発→長い間」にならない）、近くの敵には 5 tick おきのまま
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, spawnEnemy } from '../shared/game-core.js';

const own = (s) => s.shots.filter((o) => o.owner === 'p').length;
test('空いた画面: どの位置でも連射の間隔が一定', () => {
  for (const px of [0.6, 3, 8, 16]) {
    const s = createGame({ invincible: true }); for (let i = 0; i < 80; i++) step(s, {});
    const t = []; for (let i = 0; i < 300; i++) { s.enemies = []; s.player.x = px; const b = own(s); step(s, { rapid: true }); if (own(s) > b) t.push(i); }
    const g = t.slice(1).map((v, i) => v - t[i]).slice(10);
    assert.equal(Math.max(...g) - Math.min(...g), 0, `x=${px} の間隔 ${Math.min(...g)}〜${Math.max(...g)}`);
  }
});
test('近くの敵: 5 tick おき（毎秒 12 発）のまま', () => {
  const s = createGame({ invincible: true }); for (let i = 0; i < 80; i++) step(s, {});
  s.player.x = 3; s.player.y = 9; let fired = 0;
  for (let i = 0; i < 240; i++) {
    s.ebullets = []; s.enemies = s.enemies.filter((e) => e.type === 'bulwark');
    if (!s.enemies.length) { const e = spawnEnemy(s, { type: 'bulwark', x: 0, sx: 9, y: 9, on: null }, 0, { x: 9, y: 9 }); e.hp = 1e6; }
    s.enemies[0].x = 9; s.enemies[0].y = 9; const b = s.stats.shots; step(s, { rapid: true }); fired += s.stats.shots - b;
  }
  assert.ok(fired >= 46, `4 秒で ${fired} 発`);
});
