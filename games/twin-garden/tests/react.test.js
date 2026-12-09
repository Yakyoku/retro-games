// 物の反応: 杭は掛かった瞬間にふくらんで戻り、ばね草は縮んでから伸びて戻る。どちらも 1 フレームで飛ばない
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ringOut, PEG_POP, SPRING_BOING, makePegs, stepPegs } from '../shared/anim/react.js';

test('減衰振動: 0 から始まり、1 フレームの変化が小さく、時間が過ぎると 0', () => {
  for (const o of [PEG_POP, SPRING_BOING]) {
    const a = []; for (let i = 0; i < 90; i++) a.push(ringOut(i / 60, o));
    assert.equal(a[0], 0);
    assert.ok(a.slice(1).every((v, i) => Math.abs(v - a[i]) < 0.2), '飛ばない');
    assert.ok(Math.max(...a) > o.amp * 0.5 && Math.min(...a) < 0, '行って戻る');
    assert.equal(ringOut(o.sec, o), 0); assert.equal(ringOut(NaN, o), 0); assert.equal(ringOut(undefined, o), 0);
  }
  // ばね草の高さ 1 − ringOut: まず縮む
  assert.ok(1 - ringOut(0.05, SPRING_BOING) < 0.75, '乗った直後に縮む');
});
test('杭: 新しく掛かった杭だけ経過時間が 0 に戻る', () => {
  const st = makePegs(); stepPegs(st, new Set([1]), 1 / 60); stepPegs(st, new Set([1]), 0.2);
  assert.ok(Math.abs(st.el.get(1) - 0.2) < 1e-9);
  stepPegs(st, new Set([1, 3]), 1 / 60);
  assert.equal(st.el.get(3), 0); assert.ok(st.el.get(1) > 0.2);
  stepPegs(st, new Set([3]), 1 / 60); stepPegs(st, new Set([1, 3]), 1 / 60);
  assert.equal(st.el.get(1), 0, '外れてまた掛かると、もう一度');
});

import { PEG_TWANG, SPLASH, inStream, stepSplash } from '../shared/anim/react.js';
test('物の反応: 外れた杭ははじかれて揺れ、流れに入った瞬間だけしぶきとつぶれ（入り続けても繰り返さない）', () => {
  const st = makePegs();
  stepPegs(st, new Set([1, 2]), 1 / 60);
  stepPegs(st, new Set([2]), 1 / 60);
  assert.equal(st.off.get(1), 0); assert.equal(st.off.has(2), false);
  let maxA = 0; for (let i = 0; i < 40; i++) { stepPegs(st, new Set([2]), 1 / 60); maxA = Math.max(maxA, Math.abs(ringOut(st.off.get(1), PEG_TWANG))); }
  assert.ok(maxA > 0.08 && maxA <= PEG_TWANG.amp);
  assert.equal(ringOut(st.off.get(1), PEG_TWANG), 0);
  const streams = [{ x: 5, y: 5, w: 3, h: 2, dx: 1, dy: 0 }];
  assert.ok(inStream(streams, { x: 6, y: 6 })); assert.equal(inStream(streams, { x: 9, y: 6 }), null); assert.equal(inStream(undefined, { x: 6, y: 6 }), null);
  const sp = {}; const enters = [];
  for (let i = 0; i < 90; i++) { const x = 3 + i * 0.05; enters.push(stepSplash(sp, inStream(streams, { x, y: 6 }), 1 / 60)); }
  assert.equal(enters.filter(Boolean).length, 1);
  const sp2 = {}; stepSplash(sp2, null, 1 / 60); stepSplash(sp2, streams[0], 1 / 60); let maxR = 0, prev = 0, jump = 0;
  for (let i = 0; i < 40; i++) { stepSplash(sp2, streams[0], 1 / 60); const r = ringOut(sp2.el, SPLASH); maxR = Math.max(maxR, r); jump = Math.max(jump, Math.abs(r - prev)); prev = r; }
  assert.ok(maxR > 0.12 && jump < 0.07);
  assert.equal(stepSplash({}, null, NaN), false);
});
