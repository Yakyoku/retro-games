// 待つ間の敵のしぐさ（自走 159 回目: 2D の待ちは止まって瞬くだけで、性格の差が見えなかった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waitIdle, WAIT_PERIOD, WAIT_DUR } from '../shared/rules.js';

test('しぐさは WAIT_PERIOD 秒ごとに 0 から始まって 0 で終わり、その間は何もしない', () => {
  assert.equal(waitIdle(0).k, 0); assert.ok(waitIdle(WAIT_DUR / 2).k > 0.99);
  assert.ok(waitIdle(WAIT_DUR + 0.01).k === 0 && waitIdle(WAIT_PERIOD - 0.01).k === 0);
  for (let t = 0; t < WAIT_PERIOD * 2; t += 1 / 60) assert.ok(Math.abs(waitIdle(t).k - waitIdle(t + 1 / 60).k) < 0.05, '1 コマで跳ばない ' + t.toFixed(2));
});

test('プクモは右と左の両方を見回して 2 回跳ね、ボイランのあくびは真ん中で最大', () => {
  let mn = 0, mx = 0, hops = 0, prev = 0, up = false;
  for (let t = 0; t <= WAIT_DUR; t += 1 / 120) { const w = waitIdle(t); mn = Math.min(mn, w.look); mx = Math.max(mx, w.look);
    if (w.hop > prev && !up) { up = true; hops++; } if (w.hop < prev) up = false; prev = w.hop; }
  assert.ok(mn < -0.5 && mx > 0.5); assert.equal(hops, 2);
  assert.ok(waitIdle(WAIT_DUR / 2).yawn > 0.99 && waitIdle(WAIT_DUR * 0.1).yawn < 0.15);
});

test('敵ごとのずれで、いっせいに同じしぐさをしない', () => {
  assert.notEqual(waitIdle(0.5, 0).k, waitIdle(0.5, 0.91).k);
});
