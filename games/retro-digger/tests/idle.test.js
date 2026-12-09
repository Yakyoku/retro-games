// 主人公の待機（12/9: 立ち止まると呼吸とまばたきだけだった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../shared/config.js';
import { heroIdle, IDLE_START, IDLE_SLOT } from '../shared/rules.js';
import { createGame2D, step } from '../shared/game2d.js';
import { makeScore } from '../shared/rules.js';

test('立ち止まって 2 秒たつと 見回す → 持ち直す を交互に。どれも 0 から始まり 0 に戻り、1 コマで跳ばない', () => {
  assert.deepEqual(heroIdle(1.9), heroIdle(0));
  const kinds = new Set(); let prev = heroIdle(0);
  for (let s = 0; s < IDLE_START + IDLE_SLOT * 4; s += RULES.tick) {
    const a = heroIdle(s); kinds.add(a.kind);
    for (const k of ['lookX', 'lookY', 'tilt', 'grip', 'dip']) assert.ok(Math.abs(a[k] - prev[k]) < 0.15, `${k} ${s}`);
    prev = a;
  }
  assert.ok(kinds.has(1) && kinds.has(2));
  const look = heroIdle(IDLE_START + 0.42), grip = heroIdle(IDLE_START + IDLE_SLOT + 0.38), regrip = heroIdle(IDLE_START + IDLE_SLOT + 1.1);
  assert.ok(look.lookX < -0.9, String(look.lookX)); assert.ok(grip.grip < -0.9 && grip.dip > 0.5 && regrip.grip > 0.5);
});

test('実際の 2D のゲームで、立ち止まると idle が数え、動き出した tick に 0 へ戻る', () => {
  const g = createGame2D({ difficulty: 'normal', stageIndex: 0, score: makeScore(), seed: 2 }); g.player.guard = 1e9;
  for (let i = 0; i < 600; i++) step(g, { dir: null });
  assert.ok(g.player.idle > 5);
  step(g, { dir: 'right' }); if (g.player.idle > 0) step(g, { dir: 'left' });
  assert.equal(g.player.idle, 0);
});
