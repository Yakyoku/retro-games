import test from 'node:test';
import assert from 'node:assert';
import { fireMouthOpen, angerEase } from '../shared/rules.js';

test('ボイランの口: ふだん 0.015、吐くと 0.12、膨らむと開く。怒りの量でならせば溜め→吐きで跳ばない', () => {
  assert.ok(Math.abs(fireMouthOpen('walk', 0, 0, 0) - 0.015) < 1e-9);
  assert.ok(Math.abs(fireMouthOpen('breath', 0.1, 0, 1) - 0.12) < 1e-9);
  assert.ok(fireMouthOpen('inflated', 0, 0.5, 0) > 0.05);
  // 歩き → 溜め → 吐き → 歩き を 60fps で流し、1 コマの変化が小さいこと
  const s = {}; let prev = null, maxJump = 0;
  for (let i = 0; i < 240; i++) { const t = i / 60, st = i < 60 ? 'walk' : i < 140 ? 'charge' : i < 180 ? 'breath' : 'walk', et = i < 60 ? t : i < 140 ? t - 1 : i < 180 ? t - 140 / 60 : t - 3;
    const a = angerEase(s, st === 'charge' || st === 'breath' ? 1 : 0, t), o = fireMouthOpen(st, et, 0, a);
    if (prev !== null && st !== 'breath' && i !== 180) maxJump = Math.max(maxJump, Math.abs(o - prev)); prev = o; }
  assert.ok(maxJump < 0.02, String(maxJump));
});
