import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capLift, FRAME_FIT } from '../shared/anim/frame.js';

test('画面に収める: 上の端では跳ねても頭が盤の縁の内側、真ん中ではほぼそのまま、y に対してなめらか', () => {
  const head = (y, lift) => y - FRAME_FIT.top - capLift(lift, y);
  for (const y of [0.35, 0.5, 1, 1.5]) for (const lift of [0.1, 0.32, 0.7, 1]) assert.ok(head(y, lift) >= -FRAME_FIT.frame - 1e-9, `y ${y} lift ${lift}`);
  assert.ok(Math.abs(capLift(0.7, 9) - 0.7) < 0.005);
  assert.ok(Math.abs(capLift(0.32, 17) - 0.32) < 0.001);
  let prev = capLift(0.7, 0.3); for (let y = 0.3; y < 18; y += 0.01) { const c = capLift(0.7, y); assert.ok(Math.abs(c - prev) < 0.01); prev = c; }
  assert.equal(capLift(0, 0.35), 0); assert.equal(capLift(NaN, 1), 0); assert.equal(capLift(0.5, NaN), 0.5);
});
