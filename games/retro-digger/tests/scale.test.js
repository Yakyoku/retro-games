// 大きさの手がかり（12/9: 3D の落石が 2.2G、一人称の視点は進んでも上下しなかった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TUNE3D } from '../shared/config.js';
import { jogBob, JOG_STRIDE } from '../shared/rules.js';
import { createGame3D, step3d } from '../shared/game3d.js';
import { makeScore } from '../shared/rules.js';

test('一人称の頭の上下は 1 歩（0.93m）に 1 回・約 2.4cm、2.6m/秒で 2.8 歩/秒、止まると 0.15 秒でおさまる', () => {
  const ys = []; for (let d = 0; d <= JOG_STRIDE * 2; d += 0.01) ys.push(jogBob(d, 0).y);
  const amp = Math.max(...ys) - Math.min(...ys); assert.ok(amp > 0.02 && amp < 0.03, String(amp));
  assert.ok(Math.abs(TUNE3D.moveSpeed / JOG_STRIDE - 2.8) < 0.05);
  assert.ok(Math.abs(jogBob(0.3, 0.15).y) < 1e-9 && Math.abs(jogBob(0.3, 0.15).x) < 1e-9);
  for (let d = 0; d < 2; d += TUNE3D.moveSpeed / 60) assert.ok(Math.abs(jogBob(d + TUNE3D.moveSpeed / 60, 0).y - jogBob(d, 0).y) < 0.008, '1 コマで跳ばない');
});

test('3D の落石は地球の重力（9.8m/s²）で落ちる', () => {
  assert.equal(TUNE3D.rockGravity, 9.8);
  for (let st = 0; st < 6; st++) {
    const g = createGame3D({ difficulty: 'normal', stageIndex: st, score: makeScore(), seed: 1 });
    for (let i = 0; i < 200; i++) step3d(g, { move: [0, 0], aim: null, trigger: false, step: null, locomoting: false, body: null });
    const r = g.rocks[0]; if (!r) continue;
    r.state = 'fall'; r.vy = 0; r.supports.forEach(() => {}); const y0 = r.y; let n = 0;
    while (r.state === 'fall' && n < 200) { g.player.guard = 9; step3d(g, { move: [0, 0], aim: null, trigger: false, step: null, locomoting: false, body: null }); n++; }
    const want = Math.sqrt(2 * (y0 - 0.78) / 9.8);
    assert.ok(Math.abs(n / 60 - want) < 0.06, `${n / 60} ${want}`); return;
  }
});
