import test from 'node:test';
import assert from 'node:assert';
import { cheerPose } from '../shared/rules.js';

test('勝ちのしぐさ: ためでしゃがみ、跳んでノズルを突き上げ（行き過ぎ）、着地でつぶれる', () => {
  const crouch = cheerPose(0.11); assert.ok(crouch.sy < 0.9 && crouch.dy === 0 && crouch.lean > 0.05, 'ため（前かがみ）');
  const top = cheerPose(0.29); assert.ok(top.dy < -0.3 && top.sy > 1, '跳び上がって伸びる');
  let minRot = 0; for (let c = 0.12; c < 0.6; c += 0.005) minRot = Math.min(minRot, cheerPose(c).rot);
  assert.ok(minRot < -1.7, 'ノズルを高く突き上げ（行き過ぎ）' + minRot);
  const land = cheerPose(0.53); assert.ok(land.sy < 0.93 && land.dy === 0, '着地でつぶれる');
});
test('その後は胸を張って反り、ノズルを 2 回突き上げ、ときどき小さく跳ねる（くり返し）', () => {
  for (let c = 0.7; c < 4; c += 0.05) assert.ok(cheerPose(c).lean < -0.05, '反ったまま');
  const pumps = []; for (let c = 0.6; c < 2.4; c += 0.01) pumps.push(cheerPose(c).rot);
  let peaks = 0; for (let i = 1; i < pumps.length - 1; i++) if (pumps[i] < pumps[i - 1] && pumps[i] <= pumps[i + 1] && pumps[i] < -1.55) peaks++;
  assert.equal(peaks, 2, '1.8 秒に 2 回');
  assert.ok(cheerPose(0.6 + 1.35).dy < -0.07, '小さく跳ねる');
  for (let c = 0; c < 4; c += 0.01) { const P = cheerPose(c); assert.ok(Math.abs(P.sx * P.sx * P.sy - 1) < 1e-9); }
});
