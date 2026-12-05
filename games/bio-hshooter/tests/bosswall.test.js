// 自走 62: キール・ハートの第 2 形態だけ「狭まる弾の壁」。6 枚の縦一列の弾、どの壁にも自機が通れる隙間（3u 以上）があり、隙間は狭まっていく
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step } from '../shared/game-core.js';
import { FIELD_H } from '../shared/game-core.js';

test('キール・ハートの第 2 形態に狭まる弾の壁', () => {
  const s = createGame({ stage: 2, seed: 3 }); s.lives = 99;
  let boss = null;
  for (let g = 0; g < 60 * 400 && !boss; g++) { step(s, { x: 0, y: 0, fire: false }); s.player.inv = 999; s.events.length = 0; if (s.boss && s.boss.inv <= 0) boss = s.boss; }
  assert.ok(boss && boss.type === 'keelheart');
  const walls = new Map();
  for (let g = 0; g < 400; g++) {
    boss.hp = Math.min(boss.hp, boss.maxHp * 0.45);
    const before = new Set(s.ebullets.map((b) => b.id));
    step(s, { x: 0, y: 0, fire: false }); s.player.inv = 999; s.events.length = 0;
    const fresh = s.ebullets.filter((b) => !before.has(b.id) && b.r === 0.3);
    if (fresh.length >= 8) walls.set(g, fresh.map((b) => b.y).sort((a, b) => a - b));
  }
  assert.equal(walls.size, 6, '壁は 6 枚');
  const gaps = [...walls.values()].map((ys) => { let m = 0; for (let i = 1; i < ys.length; i++) m = Math.max(m, ys[i] - ys[i - 1]); m = Math.max(m, ys[0], FIELD_H - ys.at(-1)); return m - 0.6; });
  for (const gp of gaps) assert.ok(gp >= 3, `隙間 ${gp.toFixed(2)}u`);
  assert.ok(gaps[0] > gaps.at(-1), '隙間は狭まる');
});
