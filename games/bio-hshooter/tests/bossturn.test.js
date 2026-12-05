// 自走 64: ハートの第 2 段階から「遅れて曲がる弾」。減速して止まりかけ、向き直った瞬間の自機の位置へ飛ぶ
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step } from '../shared/game-core.js';

test('ハートの遅れて曲がる弾', () => {
  const s = createGame({ stage: 3, seed: 5 }); s.lives = 99;
  let boss = null;
  for (let g = 0; g < 60 * 400 && !boss; g++) { step(s, { x: 0, y: 0, fire: false }); s.player.inv = 999; s.events.length = 0; if (s.boss && s.boss.inv <= 0) boss = s.boss; }
  assert.ok(boss && boss.type === 'heart');
  let seen = 0, ok = 0, slowed = 0;
  for (let g = 0; g < 600; g++) {
    boss.hp = Math.min(boss.hp, boss.maxHp * 0.6);
    step(s, { x: 0, y: 0, fire: false }); s.player.inv = 999; s.events.length = 0;
    for (const b of s.ebullets) {
      if (b.turnAt && b.t === b.turnAt - 1 && Math.hypot(b.vx, b.vy) < 1.5) slowed++;
      if (b.turnAt && b.t === b.turnAt) { seen++; const a = Math.atan2(b.vy, b.vx), want = Math.atan2(s.player.y - b.y, s.player.x - b.x); if (Math.abs(Math.atan2(Math.sin(a - want), Math.cos(a - want))) < 0.2) ok++; }
    }
  }
  assert.ok(seen >= 8, `向き直った弾 ${seen}`);
  assert.ok(ok >= seen * 0.9, '自機へ向き直る');
  assert.ok(slowed >= seen * 0.9, '向き直る前に止まりかける');
});
