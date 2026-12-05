// 連鎖（自走 59）: 0.75 秒以内に続けて倒すと段が上がり、得点が増え、爆発音が半音ずつ上がる。間が空くと 1 に戻る
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, spawnEnemy, killEnemy, step } from '../shared/game-core.js';

test('連鎖で得点と音程が上がり、間が空くと戻る', () => {
  const s = createGame({ invincible: true });
  const kill = () => { s.events.length = 0; const before = s.score; const e = spawnEnemy(s, { type: 'drifter', x: 0, sx: 20, y: 9, on: null }, 0, { x: 20, y: 9 }); killEnemy(s, e); const snd = s.events.find((v) => v.t === 'sfx' && /^explode/.test(v.id)); return { pts: s.score - before, tr: snd.tr || 0, chain: s.events.find((v) => v.t === 'chain') }; };
  const tick = (n) => { for (let i = 0; i < n; i++) step(s, { x: 0, y: 0, fire: false }); };
  const a = kill(); tick(10); const b = kill(); tick(10); const c = kill();
  assert.equal(a.tr, 0); assert.equal(b.tr, 1); assert.equal(c.tr, 2);
  assert.ok(b.pts > a.pts && c.pts > b.pts);
  assert.ok(!a.chain && !b.chain && c.chain && c.chain.n === 3);
  for (let k = 0; k < 10; k++) { tick(5); kill(); }
  assert.equal(kill().tr, 7, '音程は 7 半音まで');
  tick(60); assert.equal(kill().tr, 0, '間が空くと戻る');
  assert.ok(s.stats.maxChain >= 13);
});
