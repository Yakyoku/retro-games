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
