// 2D の岩の落ち方（自走 127 回目）: 一定 9 セル/秒 → 落ち始めはゆっくり加速、着地でつぶれて揺り戻し、間をおいて崩れる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TUNE2D } from '../shared/config.js';
import { rockLandPose, rockFallStretch, ROCK_SETTLE } from '../shared/rules.js';

test('落ち始めは遅く、だんだん速く（上限 9 セル/秒）', () => {
  let v, y = 0, t = 0; const dt = 1 / 60, ts = [];
  while (y < 4) { v = Math.min(TUNE2D.rockFall, (v ?? TUNE2D.rockStart) + TUNE2D.rockGravity * dt); y += v * dt; t += dt; if (ts.length < Math.floor(y)) ts.push(t); }
  assert.ok(ts[0] > 0.15 && ts[0] < 0.25, '1 セル目 ' + ts[0]);
  assert.ok(ts[1] - ts[0] < ts[0], '2 セル目は 1 セル目より速い');
  assert.equal(v, TUNE2D.rockFall);
});
test('着地でつぶれて戻り、体積はほぼ一定', () => {
  const a = rockLandPose(0); assert.ok(a.sy < 0.85 && Math.abs(a.sx * a.sx * a.sy - 1) < 1e-9);
  const b = rockLandPose(0.4); assert.ok(Math.abs(b.sy - 1) < 0.01);
  let prev = rockLandPose(0).sy, mx = 0; for (let t = 1 / 60; t < 0.5; t += 1 / 60) { const s = rockLandPose(t).sy; mx = Math.max(mx, Math.abs(s - prev)); prev = s; }
  assert.ok(mx < 0.12, '1 コマの変化 ' + mx);
});
test('崩れは落ち着いてから（ROCK_SETTLE 秒後）始まり、0.9 秒で終わる', () => {
  assert.equal(rockLandPose(ROCK_SETTLE * 0.9).crumble, 0);
  assert.ok(rockLandPose(0.6).crumble > 0); assert.equal(rockLandPose(0.9).crumble, 1);
  assert.ok(rockLandPose(0.1).dust < 1 && rockLandPose(0.5).dust === 1);
});
test('落ちる速さで縦に少し伸びる', () => { assert.equal(rockFallStretch(0).sy, 1); assert.ok(rockFallStretch(1).sy > 1.05 && rockFallStretch(5).sy < 1.08); });
