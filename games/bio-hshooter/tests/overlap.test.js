// 動き（自走 147）: 飛ぶ敵が地形にめり込まない・敵どうしが半分以上重ならない
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, hitsTerrain, FIELD_W, TERRAIN_K } from '../shared/game-core.js';
test('飛ぶ敵は地形にほぼめり込まない（第 1・3 面、無敵で 60 秒）', () => {
  for (const stage of [0, 2]) {
    const s = createGame({ stage, seed: 1, invincible: true }); let on = 0, inT = 0;
    for (let g = 0; g < 3600 && !s.boss; g++) {
      step(s, { x: 0, y: 0, fire: g % 8 < 4, rapid: true }); s.events.length = 0;
      for (const e of s.enemies) {
        if (e.dead || e.boss || e.anchored || e.x < 0 || e.x > FIELD_W || (e.type === 'dart' && e.t <= 22)) continue;
        on++; if (hitsTerrain(s, e.x, e.y, (e.r || 0.5) * 0.6)) inT++;
      }
    }
    assert.ok(on > 500, `敵が出ていない（面 ${stage + 1}）`);
    assert.ok(inT / on < 0.01, `面 ${stage + 1}: ${(100 * inT / on).toFixed(2)}%`);
  }
  assert.ok(TERRAIN_K >= 0.6);
});
test('重なった 2 体は離れていく', async () => {
  const s = createGame({ stage: 0, seed: 1, invincible: true });
  const { spawnEnemy } = await import('../shared/game-core.js');
  const a = spawnEnemy(s, { type: 'puff' }, 0, { x: 20, y: 9 }), b = spawnEnemy(s, { type: 'puff' }, 0, { x: 20.1, y: 9 });
  const d0 = Math.hypot(a.x - b.x, a.y - b.y);
  for (let k = 0; k < 20; k++) { step(s, { x: 0, y: 0 }); s.events.length = 0; }
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > d0 + 0.3);
});
