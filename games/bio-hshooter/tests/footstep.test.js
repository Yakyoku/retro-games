// 動き 26 番（自走 160）: 足音が床・歩く速さ・左右の足で変わり、着地の音が落ちた強さで低くなること
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepSound, STEP_SFX } from '../shared/render/world.js';
import { SFX } from '../shared/audio/sfx.js';
import { createGame, step, spawnEnemy } from '../shared/game-core.js';

test('面ごとに違う足音、速さと左右で半音がずれる', () => {
  assert.equal(new Set(STEP_SFX).size, 4);
  for (const id of STEP_SFX) assert.ok(SFX[id], id);
  for (let i = 0; i < 4; i++) assert.equal(stepSound(i, 1.5, 0).id, STEP_SFX[i]);
  assert.ok(stepSound(0, 2.5, 0).tr > stepSound(0, 0.8, 0).tr, '速いほど高い');
  assert.notEqual(stepSound(0, 1.5, 0).tr, stepSound(0, 1.5, 1).tr, '左右');
  for (const v of [0, 1, 2, 5]) for (const l of [0, 1, 2]) assert.ok(Math.abs(stepSound(0, v, l).tr) <= 3);
});

test('着地の音: 高く跳んで落ちるほど低い', () => {
  const trs = [];
  for (const h of [0.6, 3.6]) {
    const s = createGame({ invincible: true }); s.scrollX = s.pscroll = 70; for (let i = 0; i < 80; i++) step(s, {});
    s.enemies = []; s.bullets = []; const e = spawnEnemy(s, { type: 'stilter', sx: 20 }); for (let i = 0; i < 5; i++) step(s, {});
    e.y += e.flip ? -h : h; e.air = true; e.vy = 0; let tr = null;
    for (let i = 0; i < 120 && tr == null; i++) { s.events.length = 0; step(s, {}); for (const ev of s.events) if (ev.id === 'stilterLand') tr = ev.tr; }
    trs.push(tr);
  }
  assert.ok(trs[0] != null && trs[1] != null, String(trs));
  assert.ok(trs[1] < trs[0], `低いところ ${trs[0]}・高いところ ${trs[1]}`);
});
