import test from 'node:test';
import assert from 'node:assert';
import { camKick, CAM_KICK } from '../shared/rules.js';

test('カメラの沈みは 0 から始まり、下へ沈んでから減衰ばねで戻る', () => {
  assert.ok(Math.abs(camKick(0, 0.05).y) < 1e-9);
  const ys = []; for (let t = 0; t <= 1.2; t += 1 / 120) ys.push(camKick(t, 0.05).y);
  const min = Math.min(...ys), max = Math.max(...ys);
  assert.ok(min < -0.03 && min >= -0.05, '下に沈む ' + min);
  assert.ok(max > 0 && max < -min * 0.35, '行き過ぎは小さく 1 回 ' + max);
  assert.ok(Math.abs(camKick(0.6, 0.05).y) < 0.001, '0.6 秒でほぼ静止');
  assert.deepStrictEqual(camKick(2, 0.05), { y: 0, pitch: 0 });
  assert.deepStrictEqual(camKick(0.1, 0), { y: 0, pitch: 0 });
});
test('うなずき（pitch）は沈みと同じ向きで小さめ、岩の方が破裂より強い', () => {
  const k = camKick(0.03, 0.05); assert.ok(k.pitch < 0 && Math.abs(k.pitch) < Math.abs(k.y));
  assert.ok(CAM_KICK['rock-land'] > CAM_KICK.pop && CAM_KICK['rock-crush'] > CAM_KICK['rock-land']);
});
