// プクモの跳ね（12/9: |sin| の一定の上下だけで、しゃがむ予備動作・着地のつぶれが無かった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hopPose, HOP_CONTACT, hopFootSquash } from '../shared/rules.js';
import { makeChaser, poseEnemy } from '../shared/models3d.js';

globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };
const P = Math.PI / 8; // 1 回の跳ねの秒数（以前と同じ）

test('接地中はしゃがんで（縦に縮む）浮かず、空中は放物線（一定の加速）で頂点 1', () => {
  const mid = hopPose(P * HOP_CONTACT / 2);
  assert.equal(mid.lift, 0); assert.ok(mid.sy < 0.9 && mid.sx > 1, JSON.stringify(mid));
  const n = 60, h = [];
  for (let i = 0; i <= n; i++) h.push(hopPose(P * (HOP_CONTACT + (1 - HOP_CONTACT) * (i / n) * 0.9999)).lift);
  const d2 = []; for (let i = 1; i < n; i++) d2.push(h[i + 1] - 2 * h[i] + h[i - 1]);
  assert.ok(Math.max(...d2) - Math.min(...d2) < 1e-6, '加速が一定でない'); assert.ok(d2[0] < 0);
  assert.ok(Math.abs(Math.max(...h) - 1) < 0.01);
  const top = hopPose(P * (HOP_CONTACT + (1 - HOP_CONTACT) / 2)); assert.ok(Math.abs(top.sy - 1) < 0.01, '頂点では伸び縮みしない');
  const off = hopPose(P * (HOP_CONTACT + 0.02)); assert.ok(off.sy > 1.05, '跳び出しで縦に伸びる ' + off.sy);
});

test('1/60 秒ごとの変化がなめらかで、体積はほぼ一定', () => {
  let last = hopPose(0), maxL = 0, maxS = 0;
  for (let i = 1; i < 240; i++) { const H = hopPose(i / 60); maxL = Math.max(maxL, Math.abs(H.lift - last.lift)); maxS = Math.max(maxS, Math.abs(H.sy - last.sy)); last = H;
    assert.ok(Math.abs(H.sx * H.sx * H.sy - 1) < 1e-9); }
  assert.ok(maxL < 0.3 && maxS < 0.1, `${maxL} ${maxS}`);
});

test('3D: 跳ねの間、体の底は足より下にめり込まず、接地中は足の高さにとどまる', () => {
  const o = makeChaser(), u = o.userData;
  let minBottom = 9, contactMax = 0;
  for (let i = 0; i < 120; i++) {
    const e = { state: 'walk', anim: i / 60, t: i / 60, inf: null };
    poseEnemy(o, e, 0, false, i / 60, [0, 0]);
    const bottom = u.body.position.y - 0.47 * u.body.scale.y;
    minBottom = Math.min(minBottom, bottom);
    if (!hopPose(e.anim).air) contactMax = Math.max(contactMax, Math.abs(bottom - 0.13));
  }
  assert.ok(minBottom > 0.12, String(minBottom)); assert.ok(contactMax < 1e-9, String(contactMax));
});

test('3D: 足は跳ねについて浮き、空中はつま先が下がり、接地中は床の高さで平ら', () => {
  const o = makeChaser(), u = o.userData; let air = 0;
  for (let i = 0; i < 48; i++) {
    const a = i / 120; poseEnemy(o, { state: 'walk', anim: a, t: a }, 0, false, a, [0, 0]);
    const H = hopPose(a), f = u.feet[0];
    if (!H.air) { const q = hopFootSquash(H.u), bottom = f.position.y - 0.13 * f.scale.y; assert.ok(Math.abs(f.position.y - (0.07 - 0.078 * 0.35 * q)) < 1e-9 && Math.abs(bottom - (0.07 - 0.078)) < 0.003 && Math.abs(f.rotation.x) < 1e-9, `接地 ${i}`); } // 自走 152 回目: 着地でつぶれても足の底は床に残る
    else if (H.lift > 0.5) { assert.ok(f.position.y > 0.12 && f.rotation.x > 0.25, `空中 ${i}`); air++; }
  }
  assert.ok(air > 3);
});

test('接地中の足は地面に止まる（両足をそろえ、足の前後＝速さ×接地の秒数）', async () => {
  const { HOP_CONTACT_SEC } = await import('../shared/rules.js');
  const v = 2.6; let prev = null, maxSlip = 0, n = 0;
  for (let i = 0; i < 600; i++) { const t = i / 600, H = hopPose(t), foot = v * t + H.slide * v * HOP_CONTACT_SEC;
    if (prev && !H.air && !prev.air && H.u > prev.u) { maxSlip = Math.max(maxSlip, Math.abs(foot - prev.foot)); n++; } prev = { foot, air: H.air, u: H.u }; }
  assert.ok(n > 100 && maxSlip < 1e-9, `${n} ${maxSlip}`);
});

test('3D: 歩いている間、接地中の足は床に止まる', () => {
  const o = makeChaser(), u = o.userData, v = 1.7, dt = 1 / 60; let prev = null, maxSlip = 0, n = 0;
  for (let i = 1; i < 60; i++) { const a = i / 60, e = { state: 'walk', anim: a, t: a, x: 0, px: 0, z: v * a, pz: v * (a - dt) };
    poseEnemy(o, e, 0, false, a, [0, 0]); const foot = e.z + u.feet[0].position.z - 0.05, H = hopPose(a);
    if (prev && !H.air && !prev.air && H.u > prev.u) { maxSlip = Math.max(maxSlip, Math.abs(foot - prev.foot)); n++; } prev = { foot, air: H.air, u: H.u }; }
  assert.ok(n > 5 && maxSlip < 1e-6, `${n} ${maxSlip}`);
});
