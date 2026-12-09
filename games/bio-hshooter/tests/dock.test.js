// 動き 23 番（自走 158）: 離れた SEED に触れて付くとき、一瞬で吸い付かず数 tick で定位置へ寄ること
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, POD_OFFSET } from '../shared/game-core.js';

test('SEED の付き方: 1 tick の跳びが小さく、0.3 秒で定位置', () => {
  for (const [dx, dy] of [[1.0, 0.5], [-0.9, -0.6], [0.6, 0.9]]) {
    const s = createGame({ invincible: true }); for (let i = 0; i < 80; i++) step(s, {});
    const p = s.player; p.enter = 0; p.x = 10; p.y = 9; p.vx = p.vy = 0;
    s.pod = { x: 10 + dx, y: 9 + dy, state: 'free', level: 0, color: 'P', vx: 0, vy: 0, cool: 0 };
    let rel = [s.pod.x - p.x, s.pod.y - p.y], maxJump = 0, docked = false;
    for (let k = 0; k < 18; k++) {
      step(s, {}); s.events.length = 0;
      const r = [s.pod.x - p.x, s.pod.y - p.y];
      maxJump = Math.max(maxJump, Math.hypot(r[0] - rel[0], r[1] - rel[1])); rel = r;
      if (s.pod.state === 'front' || s.pod.state === 'back') docked = true;
    }
    assert.ok(docked, '付いた');
    assert.ok(maxJump < 0.5, `跳び ${maxJump.toFixed(3)}`);
    const side = s.pod.state === 'front' ? 1 : -1;
    assert.ok(Math.abs(s.pod.x - p.x - side * POD_OFFSET) < 0.01 && Math.abs(s.pod.y - p.y) < 0.01, '定位置');
  }
});
