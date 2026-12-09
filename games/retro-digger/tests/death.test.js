// やられの動き（12/9: 主人公は揺れ→一定の速さで縮むだけ、岩・敵のつぶれは 1 コマで平らになっていた）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deathPose, crushPose } from '../shared/rules.js';
import { RULES } from '../shared/config.js';

test('主人公のやられは 衝撃（はじかれて伸び縮み）→ よろめき（減っていく揺れ）→ 崩れ（ゆっくり始まる縮み）の 3 段で、1 コマで跳ばない', () => {
  const at = (k) => deathPose(k);
  assert.ok(at(0.1).dx < -0.1 && at(0.04).sy > 1.08 && at(0).sy === 1, '衝撃');
  const sw1 = Math.max(...[0.2, 0.25, 0.3].map((k) => Math.abs(at(k).rot))), sw2 = Math.max(...[0.55, 0.6, 0.65].map((k) => Math.abs(at(k).rot)));
  assert.ok(sw1 > sw2 && sw1 > 0.1, `よろめき ${sw1} ${sw2}`);
  assert.ok(at(0.75).scale > 0.98 && at(1.5).scale < 0.5 && at(RULES.missDuration).scale >= 0.2, '崩れ');
  let last = at(0), maxR = 0, maxS = 0; for (let i = 1; i < RULES.missDuration * 60; i++) { const d = at(i / 60); maxR = Math.max(maxR, Math.abs(d.rot - last.rot)); maxS = Math.max(maxS, Math.abs(d.scale - last.scale), Math.abs(d.sy - last.sy)); last = d; }
  assert.ok(maxR < 0.25 && maxS < 0.1, `${maxR} ${maxS}`);
});

test('つぶれは 0.06 秒で平らへ行き過ぎ、はね返って 0.32 に落ち着く', () => {
  assert.equal(crushPose(0).sy, 1); assert.ok(crushPose(0.06).sy < 0.25);
  const later = [0.1, 0.15, 0.2].map((k) => crushPose(k).sy); assert.ok(Math.max(...later) > 0.33, 'はね返りがない');
  assert.ok(Math.abs(crushPose(1).sy - 0.32) < 0.002);
});
