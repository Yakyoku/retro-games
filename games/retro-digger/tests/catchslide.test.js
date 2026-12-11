import test from 'node:test'; import assert from 'node:assert/strict';
import { catchSlide } from '../shared/rules.js';
test('追いついた瞬間の止まり: 1 tick で止まらず、勢いで少し滑って止まる', () => {
  assert.deepEqual(catchSlide(0, 3, 0), [0, 0]); assert.deepEqual(catchSlide(null, 3, 0), [0, 0]);
  const v = 3, dt = 1 / 60; const sp = (t) => (catchSlide(t + dt, v, 0)[0] - catchSlide(t, v, 0)[0]) / dt;
  assert.ok(sp(0) > v * 0.85); // 止まった直後の速さは止まる直前に近い（段差なし）
  assert.ok(sp(0.3) < v * 0.02); // 0.3 秒でほぼ止まる
  assert.ok(Math.abs(catchSlide(5, v, 0)[0] - v * 0.07) < 1e-6); // 滑る距離は v × tau（0.21 セル）
  const d = catchSlide(0.1, 0, -2); assert.equal(d[0], 0); assert.ok(d[1] < 0);
});
