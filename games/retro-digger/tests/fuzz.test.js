// でたらめな入力（連打・小刻みな方向転換・VR の頭の瞬間移動）で全 6 面を回し、
// 数値が壊れない・主人公が土や壁に入らない・敵が盤の外へ出ない・点数が減らないことを確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame2D, step } from '../shared/game2d.js';
import { createGame3D, step3d, circleFree } from '../shared/game3d.js';

const lcg = (s) => () => (s = (s * 1103515245 + 12345) >>> 0) / 4294967296;
const DIRS = [null, 'up', 'down', 'left', 'right'];

test('2D: でたらめな入力で全 6 面 × 3 難易度を回しても壊れない', () => {
  const R = lcg(12345);
  for (const difficulty of ['easy', 'normal', 'hard']) for (let st = 0; st < 6; st++) for (let seed = 1; seed <= 2; seed++) {
    const g = createGame2D({ difficulty, stageIndex: st, seed });
    let dir = null, hold = 0, pump = false, last = 0;
    for (let t = 0; t < 60 * 45; t++) {
      if (hold-- <= 0) { dir = DIRS[(R() * 5) | 0]; hold = (R() * (R() < 0.3 ? 4 : 40)) | 0; pump = R() < 0.35; }
      step(g, { dir, pump: pump && R() < 0.5 ? t % 2 === 0 : pump });
      const P = g.player, b = g.board, tag = `${difficulty} 面${st + 1} seed${seed} t${t}`;
      const nums = [P.x, P.y, g.score.score, ...g.enemies.flatMap((e) => [e.x, e.y]), ...g.rocks.map((r) => r.y)];
      assert.ok(nums.every(Number.isFinite), '数値が壊れた ' + tag);
      assert.ok(P.x >= -0.01 && P.y >= -0.01 && P.x <= b.cols - 0.99 && P.y <= b.rows - 0.99, '主人公が盤の外 ' + tag);
      if (!P.dead && g.phase === 'play') assert.equal(b.open[Math.round(P.y) * b.cols + Math.round(P.x)], 1, '主人公が土の中 ' + tag);
      for (const e of g.enemies) assert.ok(e.x > -0.6 && e.y > -0.6 && e.x < b.cols - 0.4 && e.y < b.rows - 0.4, '敵が盤の外 ' + tag);
      assert.ok(g.score.score >= last, '点数が減った ' + tag); last = g.score.score;
      assert.ok(g.fx.length <= 40 && g.popups.length <= 20, '演出が溜まり続ける ' + tag);
      if (g.phase === 'over' || (g.phase === 'clear' && g.phaseT > 2)) break;
    }
  }
});

test('3D・VR: でたらめな移動・狙い・引き金・頭の瞬間移動で全 6 面を回しても壊れない', () => {
  const R = lcg(999), keep = Math.random; Math.random = lcg(7);
  try {
    for (const vr of [false, true]) for (const difficulty of ['easy', 'hard']) for (let st = 0; st < 6; st++) {
      const g = createGame3D({ difficulty, stageIndex: st, seed: 3 });
      let mv = null, hold = 0, trig = false, yaw = 0, last = 0;
      for (let t = 0; t < 60 * 40; t++) {
        const P = g.player;
        if (hold-- <= 0) { hold = (R() * (R() < 0.3 ? 5 : 45)) | 0; yaw = R() * Math.PI * 2; mv = R() < 0.7 ? [Math.cos(yaw) * 0.07, Math.sin(yaw) * 0.07] : null; trig = R() < 0.45; }
        const inp = { move: mv, trigger: trig && R() >= 0.1, aim: { o: [P.x, 1.5, P.z], d: [Math.cos(yaw), -0.05 + R() * 0.1, Math.sin(yaw)] }, locomoting: !!mv };
        if (!vr && R() < 0.01) inp.step = [Math.cos(yaw), Math.sin(yaw), 1.2];
        if (vr) { const j = R() < 0.002 ? 3 : 0.06; inp.body = [P.x + (R() - 0.5) * j, P.z + (R() - 0.5) * j]; }
        step3d(g, inp);
        const tag = `${vr ? 'VR' : '3D'} ${difficulty} 面${st + 1} t${t}`;
        const nums = [P.x, P.z, P.bx, P.bz, g.score.score, ...g.enemies.flatMap((e) => [e.x, e.z]), ...g.rocks.flatMap((r) => [r.x, r.y, r.z])];
        assert.ok(nums.every(Number.isFinite), '数値が壊れた ' + tag);
        if (!vr && !P.dead && g.phase === 'play') assert.ok(circleFree(g, P.x, P.z, 0.05), '主人公が壁の中 ' + tag);
        assert.ok(g.score.score >= last, '点数が減った ' + tag); last = g.score.score;
        assert.ok(g.fx.length <= 60, '演出が溜まり続ける ' + tag);
        if (g.phase === 'over' || g.phase === 'clear') break;
      }
    }
  } finally { Math.random = keep; }
});
