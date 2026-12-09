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
  // 自走 151: 体力が多いほど長く、溜め撃ちで倒すと長く、上限 0.09 秒
  assert.ok(kill('engine')[0].sec > kill('bulwark')[0].sec);
  { s.events.length = 0; const e = spawnEnemy(s, { type: 'bulwark', x: 0, sx: 20, y: 9, on: null }, 0, { x: 20, y: 9 }); const base = kill('bulwark')[0].sec; e.hitPow = 2.1; s.events.length = 0; killEnemy(s, e); const v = s.events.find((x) => x.t === 'hitstop').sec; assert.ok(v > base && v <= 0.09); }
});
