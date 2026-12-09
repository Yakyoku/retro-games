import test from 'node:test';
import assert from 'node:assert/strict';
import { hurtPose, HURT } from '../shared/anim/hurt.js';

const T = 1.6;
test('やられ: ぶつかった瞬間は横につぶれ（回らない）、はね上がって回り、減速して正面（2 回転）で止まる', () => {
  const p0 = hurtPose(0, T);
  assert.ok(p0.sx > 1.2 && p0.sy < 0.8 && p0.ang === 0);
  assert.ok(hurtPose(HURT.HIT + HURT.upSec / 2, T).y > 0.25);
  const end = hurtPose(T, T); assert.ok(Math.abs(end.ang - HURT.turns * 2 * Math.PI) < 1e-9);
  assert.deepEqual([end.sx, end.sy, end.y], [1, 1, 0]);
  // 減速: 前半の回転の速さ > 後半
  const w = (a, b) => (hurtPose(b, T).ang - hurtPose(a, T).ang) / (b - a);
  assert.ok(w(0.2, 0.3) > 3 * w(1.4, 1.5));
});
test('やられ: 形と角度は途中で飛ばない（1/240 秒ごと）', () => {
  let prev = hurtPose(0, T);
  for (let s = 1 / 240; s <= T + 0.01; s += 1 / 240) {
    const p = hurtPose(s, T);
    assert.ok(Math.abs(p.ang - prev.ang) < 0.15 && Math.abs(p.sx - prev.sx) < 0.06 && Math.abs(p.sy - prev.sy) < 0.06 && Math.abs(p.y - prev.y) < 0.03, `t=${s.toFixed(3)} ${JSON.stringify(p)} ${JSON.stringify(prev)}`);
    prev = p;
  }
});
