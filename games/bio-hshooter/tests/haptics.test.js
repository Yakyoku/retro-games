// 自走 127: 振動の表。大事な合図には振動があり、通常弾・命中のような頻繁な音には無い（震えっぱなしにしない）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hapticFor } from '../shared/haptics.js';

test('振動の表', () => {
  for (const e of [{ t: 'hitstop' }, { t: 'sfx', id: 'death' }, { t: 'sfx', id: 'bossDown' }, { t: 'sfx', id: 'powerUp' }, { t: 'sfx', id: 'burst', lv: 3 }]) {
    const h = hapticFor(e); assert.ok(h && h[2] > 0 && Math.max(h[0], h[1]) > 0 && h[0] <= 1 && h[1] <= 1, JSON.stringify(e));
  }
  for (const id of ['shot', 'hit', 'tink', 'explodeS', 'laserC']) assert.equal(hapticFor({ t: 'sfx', id }), null, id);
  assert.ok(hapticFor({ t: 'sfx', id: 'burst', lv: 5 })[2] > hapticFor({ t: 'sfx', id: 'burst', lv: 1 })[2]);
});
