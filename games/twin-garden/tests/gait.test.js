// 虫の脚の運び: 三脚の 2 組が交互・地面に着いている足は滑らない・止まると脚も止まる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGait, advanceGait, tripodLeg, GAIT } from '../shared/anim/gait.js';

test('脚の運び: 同じ組（左前・右中・左後ろ）はそろい、もう一方の組と半周ずれる', () => {
  for (const ph of [0.1, 0.3, 0.6, 0.85]) {
    const a = [tripodLeg(ph, 0, -1), tripodLeg(ph, 1, 1), tripodLeg(ph, 2, -1)], b = [tripodLeg(ph, 0, 1), tripodLeg(ph, 1, -1), tripodLeg(ph, 2, 1)];
    for (const l of a) assert.deepEqual(l, a[0]);
    for (const l of b) assert.deepEqual(l, b[0]);
    assert.ok((a[0].lift > 0) !== (b[0].lift > 0) || (a[0].lift === 0 && b[0].lift === 0), `ph=${ph} 両組が同時に浮いている`);
  }
});

test('脚の運び: 2 単位/秒で進む間、地面に着いている足の地面上の位置は 1 フレームで 1mm 相当（0.001 単位）も動かない', () => {
  for (const fps of [30, 60, 90]) {
    const st = makeGait(), v = 2, dt = 1 / fps; let x = 0, prev = null, worst = 0;
    advanceGait(st, x, 0);
    for (let f = 0; f < fps * 2; f++) {
      x += v * dt; const ph = advanceGait(st, x, 0);
      const l = tripodLeg(ph, 0, -1), foot = x + l.pos; // 足先の地面上の位置 = 体の位置 + 前へのずれ
      if (prev && prev.lift === 0 && l.lift === 0) worst = Math.max(worst, Math.abs(foot - prev.foot));
      prev = { foot, lift: l.lift };
    }
    assert.ok(worst < 0.001, `${fps}fps で ${worst.toFixed(4)} 滑る`);
  }
});

test('脚の運び: 止まると位相が進まず、ワープ（2 単位以上）でも跳ばない。1 周で GAIT.cycle 進む', () => {
  const st = makeGait(); advanceGait(st, 5, 5);
  const p0 = advanceGait(st, 5, 5); assert.equal(advanceGait(st, 5, 5), p0);
  assert.equal(advanceGait(st, 20, 5), p0);
  const p1 = advanceGait(st, 20 + GAIT.cycle / 4, 5); assert.ok(Math.abs(p1 - ((p0 + 0.25) % 1)) < 1e-9);
});
test('転がり: 回った角度 × 半径 = 進んだ距離、止まると止まり、左へは反対向き、ワープは数えない', async () => {
  const { makeRoll, advanceRoll, ROLL } = await import('../shared/anim/gait.js');
  const st = makeRoll(); let x = 3, y = 4; advanceRoll(st, x, y);
  for (let i = 0; i < 120; i++) { x += 2 / 60; y += 1 / 60; advanceRoll(st, x, y); }
  const dist = Math.hypot(4, 2);
  assert.ok(Math.abs(st.a * ROLL.r - dist) < 1e-9 && st.sd === 1);
  const a0 = st.a; for (let i = 0; i < 60; i++) advanceRoll(st, x, y); assert.equal(st.a, a0, '止まると回らない');
  for (let i = 0; i < 10; i++) { x -= 0.03; advanceRoll(st, x, y); } assert.equal(st.sd, -1, '左へ');
  for (let i = 0; i < 10; i++) { y += 0.03; x += 0.001; advanceRoll(st, x, y); } assert.equal(st.sd, -1, 'ほぼ真下では向きを変えない');
  const a1 = st.a; advanceRoll(st, x + 5, y); assert.equal(st.a, a1, 'ワープ');
});
test('遅い fps のストロボ対策: 60fps では形を変えず、1 フレームで 0.42 周以上進むと振れ幅 0（脚はそろい、跳ねは平均の高さ）', async () => {
  const { makeGait, advanceGait, strobeFade, tripodLeg, GAIT } = await import('../shared/anim/gait.js');
  const { personaPose, PERSONA } = await import('../shared/anim/persona.js');
  const dphAt = (fps, speed, cyc) => { const st = makeGait(); advanceGait(st, 0, 0, { cycle: cyc }); advanceGait(st, speed / fps, 0, { cycle: cyc }); return st.dph; };
  assert.equal(strobeFade(dphAt(60, 2, GAIT.cycle)), 1, 'トゲムシ 60fps');
  assert.equal(strobeFade(dphAt(60, 5, PERSONA.round.cycle)), 1, 'アカネ 60fps');
  const f30 = strobeFade(dphAt(30, 5, PERSONA.round.cycle)); assert.ok(f30 > 0.5 && f30 < 0.7, `アカネ 30fps（0.30 周）は半分ほど残す ${f30}`);
  assert.equal(strobeFade(dphAt(5, 2, GAIT.cycle)), 0, 'トゲムシ 5fps（0.8 周）は 0');
  const l = tripodLeg(0.3, 0, -1, GAIT, 0); assert.equal(l.pos, 0); assert.equal(l.lift, 0);
  const p = personaPose('round', 0.1, 0.14, 0); assert.ok(Math.abs(p.y - 0.14 * 2 / Math.PI) < 1e-9 && p.sy === 1);
  assert.ok(strobeFade(0.3) > 0 && strobeFade(0.3) < 1, '途中はなめらかに');
});

import { struggle, STRUGGLE, burrBob } from '../shared/anim/gait.js';
test('凍りが解けた直後のもがき: 0.6 秒だけ脚と体を振り、弱まって 0 へ（つながる）。イガ火の揺らぎは速く転がるほど速い', () => {
  let flips = 0, prev = 0, maxLeg = 0;
  for (let el = 0; el < STRUGGLE.sec; el += 1 / 240) { const s = struggle(el); if (Math.sign(s.leg) !== Math.sign(prev) && s.leg !== 0 && prev !== 0) flips++; maxLeg = Math.max(maxLeg, Math.abs(s.leg)); prev = s.leg; }
  assert.ok(flips >= 10, `振れ ${flips}`);
  assert.ok(maxLeg > 0.15 && maxLeg <= STRUGGLE.leg);
  const end = struggle(STRUGGLE.sec - 1e-6); assert.ok(Math.abs(end.leg) < 0.03 && Math.abs(end.body) < 0.02);
  assert.deepEqual(struggle(STRUGGLE.sec), { leg: 0, body: 0 });
  assert.deepEqual(struggle(NaN), { leg: 0, body: 0 });
  // 1 秒間の上下の山の数: 止まっている（転がった角度が増えない）より、速く転がる（1 秒に 10 rad）ほうが多い
  const peaks = (w) => { let n = 0, a = burrBob(0, 0), b = burrBob(1 / 240, w / 240); for (let k = 2; k < 240; k++) { const c = burrBob(k / 240, (w * k) / 240); if (b > a && b > c) n++; a = b; b = c; } return n; };
  assert.ok(peaks(10) > peaks(0));
  assert.ok(Number.isFinite(burrBob(1, NaN)));
});
