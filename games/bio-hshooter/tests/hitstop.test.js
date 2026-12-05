// 大型の敵（体力 14 以上）を倒したときだけ hitstop のイベントが出る（画面側で 0.05 秒止める）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, spawnEnemy, killEnemy } from '../shared/game-core.js';

test('大型の敵だけ短い停止', () => {
  const s = createGame({ invincible: true });
  const kill = (type) => { s.events.length = 0; const e = spawnEnemy(s, { type, x: 0, sx: 20, y: 9, on: null }, 0, { x: 20, y: 9 }); killEnemy(s, e); return s.events.filter((v) => v.t === 'hitstop'); };
  assert.equal(kill('hatcher').length, 1);
  assert.equal(kill('bulwark').length, 1);
  assert.equal(kill('drifter').length, 0);
  assert.equal(kill('puff').length, 0);
  assert.ok(kill('hatcher')[0].sec <= 0.06);
});
