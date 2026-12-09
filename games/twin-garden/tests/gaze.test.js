import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gazeLead, makeGaze, stepGaze } from '../shared/anim/gaze.js';
import { turnToward } from '../shared/anim/turn.js';

// 90° 向きを変えるとき: 黒目が見る先へ寄りきる時刻と、体が 90% 回る時刻を比べる
function run(fps) {
  const dt = 1 / fps; let yaw = 0, t = 0, eyeT = null, bodyT = null, back = null; const g = makeGaze();
  while (t < 1.2) {
    t += dt; yaw = turnToward(yaw, Math.PI / 2, dt);
    stepGaze(g, gazeLead(yaw, Math.PI / 2), 0, dt);
    if (eyeT == null && g.x > 0.9) eyeT = t;
    if (bodyT == null && yaw > Math.PI / 2 * 0.9) bodyT = t;
    if (eyeT != null && back == null && g.x < 0.1) back = t;
  }
  return { eyeT, bodyT, back, end: g.x };
}

test('視線: 顔（黒目）が体より先に向き、体が追いつくと真ん中へ戻る（30/60/90fps で同じ）', () => {
  const r = [30, 60, 90].map(run);
  for (const x of r) {
    assert.ok(x.eyeT < 0.13, `黒目 ${x.eyeT}`);
    assert.ok(x.bodyT > x.eyeT * 2, `体 ${x.bodyT} 黒目 ${x.eyeT}`);
    assert.ok(x.back != null && x.back < 0.7, `戻り ${x.back}`);
    assert.ok(Math.abs(x.end) < 0.02);
  }
  assert.ok(Math.abs(r[0].eyeT - r[2].eyeT) < 0.04);
  assert.ok(Math.abs(r[0].bodyT - r[2].bodyT) < 0.04);
});

test('視線: 近いほうへ寄る・異常な入力で壊れない', () => {
  assert.equal(gazeLead(3, -3) > 0, true); // 3 → −3 は +0.28 rad が近い
  assert.equal(gazeLead(0, -2), -1);
  assert.equal(gazeLead(0, NaN), 0);
  const g = { x: NaN, y: 0 }; stepGaze(g, NaN, Infinity, NaN);
  assert.ok(Number.isFinite(g.x) && Number.isFinite(g.y));
  const h = makeGaze(); stepGaze(h, 1, 0, 1 / 60); const a = h.x; stepGaze(h, 1, 0, 5); assert.ok(a > 0.3 && a < 0.5 && h.x > 0.99); // 1 フレームで飛ばない・長い dt は 0.25 秒まで
});
