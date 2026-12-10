// 2D の岩の落ち方（自走 127 回目）: 一定 9 セル/秒 → 落ち始めはゆっくり加速、着地でつぶれて揺り戻し、間をおいて崩れる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TUNE2D } from '../shared/config.js';
import { rockLandPose, rockFallStretch, ROCK_SETTLE } from '../shared/rules.js';

test('落ち始めは遅く、だんだん速く（上限 9 セル/秒）', () => {
  let v, y = 0, t = 0; const dt = 1 / 60, ts = [];
  while (y < 7) { v = Math.min(TUNE2D.rockFall, (v ?? TUNE2D.rockStart) + TUNE2D.rockGravity * dt); y += v * dt; t += dt; if (ts.length < Math.floor(y)) ts.push(t); }
  assert.ok(ts[0] > 0.18 && ts[0] < 0.3, '1 セル目 ' + ts[0]);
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
test('大きさの対応: 2D の岩の加速とプクモの跳ねの重力が、主人公の背から決まる地球の重力（7.8 セル/秒²）に 10% 以内でそろう', async () => {
  const { HOP_CONTACT, HOP_RATE_RUN } = await import('../shared/rules.js');
  const cell = 1.67 / (1.05 * 1.28), g = 9.8 / cell; // 主人公の絵の高さ 1.05 × 描画倍率 1.28 セル = 1.67m
  const air = (1 - HOP_CONTACT) * Math.PI / 8 / HOP_RATE_RUN, h = 0.09 * 1.28, hopG = 8 * h / (air * air);
  assert.ok(Math.abs(TUNE2D.rockGravity / g - 1) < 0.1, `岩 ${TUNE2D.rockGravity} / ${g.toFixed(2)}`);
  assert.ok(Math.abs(hopG / g - 1) < 0.1, `跳ね ${hopG.toFixed(2)} / ${g.toFixed(2)}`);
});
