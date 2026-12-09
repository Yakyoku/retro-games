import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBump, stepBump, BUMP } from '../shared/anim/bump.js';

test('端の反応: 端に着いた瞬間だけ始まり、壁の向きを返し、0.2 秒で終わる。端に居続けても繰り返さない', () => {
  const st = makeBump(), R = 0.25, W = 24, H = 18; const p = { x: 23, y: 9, px: 23, py: 9 };
  const ks = [];
  for (let i = 0; i < 60; i++) { p.px = p.x; p.x = Math.min(W - R, p.x + 5 / 60); ks.push(stepBump(st, p, R, W, H, 1 / 60)); }
  const first = ks.findIndex((q) => q.k > 0);
  assert.ok(first > 0 && ks[first].nx === 1 && ks[first].ny === 0);
  const active = ks.filter((q) => q.k > 0).length;
  assert.ok(Math.abs(active / 60 - BUMP.sec) < 2 / 60, `${active} フレーム`);
  assert.ok(Math.max(...ks.map((q) => q.k)) > 0.6);
});
test('端の反応: 止まったまま端に置かれた（面の始まり）ときは起きない。角では斜めの向き', () => {
  const st = makeBump(); const p = { x: 0.25, y: 9, px: 0.25, py: 9 };
  assert.equal(stepBump(st, p, 0.25, 24, 18, 1 / 60).k, 0);
  const s4 = makeBump(); stepBump(s4, { x: 0.25, y: 0.25, px: 0.3, py: 0.3 }, 0.25, 24, 18, 0); const r4 = stepBump(s4, { x: 0.25, y: 0.25, px: 0.25, py: 0.25 }, 0.25, 24, 18, 1 / 60);
  assert.ok(r4.nx < 0 && r4.ny < 0 && r4.k > 0);
});
test('切り返し: 向きが 120° 以上変わったときだけ 0.15 秒つぶれる（直角や同じ向きでは起きない）', async () => {
  const { makeReverse, stepReverse, REVERSE } = await import('../shared/anim/bump.js');
  const run = (dirs) => { const st = makeReverse(), ks = []; for (const [x, y, n] of dirs) for (let i = 0; i < n; i++) ks.push(stepReverse(st, x, y, 1 / 60)); return ks; };
  const rev = run([[0.08, 0, 20], [-0.08, 0, 30]]);
  assert.ok(rev.filter((k) => k > 0).length >= 8 && rev.filter((k) => k > 0).length <= 9 && Math.max(...rev) > 0.9);
  assert.ok(run([[0.08, 0, 20], [0, 0.08, 30]]).every((k) => k === 0), '直角では起きない');
  assert.ok(run([[0.08, 0, 20], [0, 0, 5], [-0.08, 0, 20]]).some((k) => k > 0), '一度止まってからの切り返しも（止まって 0.15 秒以内）');
  void REVERSE;
});
test('走り出しのため: 止まっていたあと動き出すと 0.1 秒縮み、走り続けや短い止まりでは起きない', async () => {
  const { makeStart, stepStart } = await import('../shared/anim/bump.js');
  const run = (seq) => { const st = makeStart(), ks = []; for (const [x, n] of seq) for (let i = 0; i < n; i++) ks.push(stepStart(st, x, 0, 1 / 60)); return ks; };
  const a = run([[0, 30], [0.08, 30]]).slice(30);
  assert.ok(a.filter((k) => k > 0).length >= 5 && a.filter((k) => k > 0).length <= 6 && Math.max(...a) > 0.85, '止まってからの走り出し');
  assert.ok(a.slice(8).every((k) => k === 0), '走り続けでは起きない');
  assert.ok(run([[0.08, 30], [0, 3], [0.08, 20]]).slice(30).every((k) => k === 0), '0.05 秒の止まりでは起きない');
  const b = run([[0, 30], [0.08, 30]]).slice(30), c = (() => { const st = makeStart(), ks = []; for (let i = 0; i < 15; i++) stepStart(st, 0, 0, 1 / 30); for (let i = 0; i < 15; i++) ks.push(stepStart(st, 0.08, 0, 1 / 30)); return ks; })();
  assert.ok(Math.abs(b.filter((k) => k > 0).length / 60 - c.filter((k) => k > 0).length / 30) < 0.04, '30fps でも同じ長さ');
});
