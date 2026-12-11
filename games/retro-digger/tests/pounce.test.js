import test from 'node:test';
import assert from 'node:assert';
import { pouncePose } from '../shared/rules.js';

test('プクモの飛びかかり: 遠いと何もせず、近づくと低く溜め、触れる直前に伸びて飛び出す', () => {
  assert.deepStrictEqual(pouncePose(2), { crouch: 0, lunge: 0, off: 0, cy: 1, cx: 1, ln: 1, lw: 1 });
  const c = pouncePose(1.05); assert.ok(c.crouch > 0.9 && c.cy < 0.88 && c.lunge === 0, '溜め');
  const l = pouncePose(0.6); assert.ok(l.lunge > 0.9 && l.ln > 1.19 && l.off > 0.12 && l.crouch < 0.01, '伸びて飛び出す');
  let prev = -1; for (let d = 1.6; d > 0.5; d -= 0.01) { const P = pouncePose(d); assert.ok(P.lunge >= prev - 1e-9); prev = P.lunge;
    assert.ok(Math.abs(P.cx * P.cx * P.cy - 1) < 1e-9 && Math.abs(P.lw * P.lw * P.ln - 1) < 1e-9); }
});
