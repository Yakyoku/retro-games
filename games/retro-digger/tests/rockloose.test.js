import test from 'node:test';
import assert from 'node:assert';
import { rockLoosePose } from '../shared/rules.js';

const maxAbsDx = (t0, t1, warn) => { let m = 0; for (let tm = 0; tm < 1; tm += 0.002) m = Math.max(m, Math.abs(rockLoosePose(t0 + (t1 - t0) * 0.5, warn, tm).dx)); return m; };
test('落ちる前の岩: 揺れは時間とともに大きくなる（緊張が高まる）', () => {
  const early = maxAbsDx(0.35, 0.35, 0.8), late = maxAbsDx(0.6, 0.6, 0.8);
  assert.ok(late > early * 1.4, early + ' → ' + late);
});
test('最後の 0.14 秒は揺れが止まって持ち上がり、縦に縮んでためる', () => {
  const P = rockLoosePose(0.8, 0.8, 0.123);
  assert.equal(P.dx, 0); assert.ok(Math.abs(P.dy + 0.06) < 1e-9 && P.sy < 0.94 && P.sx > 1.04);
  const before = rockLoosePose(0.6, 0.8, 0.1); assert.equal(before.dy, 0); assert.equal(before.sy, 1);
  assert.deepStrictEqual(rockLoosePose(-1, 0.8, 0), { dx: 0, dy: 0, sx: 1, sy: 1 });
});
