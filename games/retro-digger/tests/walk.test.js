// 2D 主人公の足の運び（12/9: 足が時間で振れていたため、体が進む速さと合わず 1 秒に 3.6 セル滑っていた。止まると足が 1 コマで跳んだ）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../shared/config.js';
import { createGame2D, step, edgeOpen } from '../shared/game2d.js';
import { makeScore } from '../shared/rules.js';
import { heroFeet, HERO_REST } from '../shared/sprites2d.js';

test('接地している足は地面に対して動かない（歩いた距離に周期を結びつける）', () => {
  const v = 4.2 / (1.28 * 1.12) * RULES.tick; // 1 tick に進む描画単位
  let prev = null, maxSlip = 0, grounded = 0, steps = 0;
  for (let i = 0; i < 600; i++) {
    const walk = i * v, F = heroFeet(walk, 0);
    const cur = [walk - 0.1 + F.a[0], walk + 0.1 + F.b[0]];
    if (prev) for (const k of [0, 1]) if (F.grounded[k] && prev.g[k]) { maxSlip = Math.max(maxSlip, Math.abs(cur[k] - prev.x[k])); grounded++; }
    if (prev && F.grounded[0] && !prev.g[0]) steps++;
    prev = { x: cur, g: F.grounded };
  }
  assert.ok(grounded > 100, String(grounded));
  assert.ok(maxSlip < 1e-9, '接地中の滑り ' + maxSlip);
  assert.ok(steps / 10 > 2 && steps / 10 < 3.2, '1 秒の周期 ' + steps / 10); // 片足が 1 秒に 2〜3 回着く（駆け足 4〜6 歩/秒）
});

test('止まると足は HERO_REST 秒かけて休みの姿勢へ戻り、1 コマで大きく跳ばない', () => {
  const walk = 0.37; let last = heroFeet(walk, 0), maxJump = 0;
  for (let s = RULES.tick; s <= HERO_REST + 0.05; s += RULES.tick) {
    const F = heroFeet(walk, s); maxJump = Math.max(maxJump, Math.abs(F.a[0] - last.a[0]), Math.abs(F.b[0] - last.b[0]), Math.abs(F.bob - last.bob)); last = F;
  }
  assert.deepEqual([last.a[0], last.b[0], last.bob].map((x) => Math.abs(x) < 1e-12), [true, true, true]);
  assert.ok(maxJump < 0.05, '1 コマの跳び ' + maxJump);
});

test('ゲーム: 主人公の walk は進んだ距離、止まると still が増える', () => {
  const g = createGame2D({ difficulty: 'normal', stageIndex: 0, score: makeScore(), seed: 1 });
  const P = g.player; P.guard = 99; g.enemies.forEach((x) => { x.state = 'wait'; x.wake = 99; x.t = 0; }); // 全滅させると面クリアで止まるので、待機させておく
  const D = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] };
  const dir = Object.keys(D).find((k) => edgeOpen(g.board, P.x, P.y, P.x + D[k][0], P.y + D[k][1]));
  while (g.phase !== 'play') step(g, { dir: null });
  const x0 = P.x, y0 = P.y, w0 = P.walk;
  for (let i = 0; i < 10; i++) step(g, { dir });
  assert.ok(Math.abs((P.walk - w0) - (Math.abs(P.x - x0) + Math.abs(P.y - y0))) < 1e-9);
  assert.equal(P.still, 0);
  for (let i = 0; i < 12; i++) step(g, { dir: null }); // 曲がりの先行受付（0.12 秒）が残っていれば先に使い切る
  const s0 = P.still; assert.ok(s0 > 0, String(s0));
  step(g, { dir: null }); step(g, { dir: null });
  assert.ok(Math.abs(P.still - s0 - 2 * RULES.tick) < 1e-9, String(P.still));
});

test('足首: 着地の瞬間は平ら、蹴り出しでかかとが上がり、振り出しの終わりはつま先が上がる。1 コマの変化はなめらか', () => {
  const D = 0.3, ST = 0.32 / D; // HERO_STRIDE（2A/D）
  const at = (v) => heroFeet(v * ST, 0).a;
  assert.ok(Math.abs(at(0)[2]) < 1e-9, '着地で平ら');
  assert.ok(at(D - 1e-6)[2] > 0.35 && at(D - 1e-6)[1] < -0.03, '蹴り出し ' + at(D - 1e-6));
  assert.ok(at(D + (1 - D) * 0.8)[2] < -0.25, 'つま先が上がる');
  assert.ok(Math.abs(at(0.999999)[2]) < 1e-4, '着地の直前に平らへ戻る');
  const v = 4.2 / (1.28 * 1.12) / 60; let last = heroFeet(0, 0), maxA = 0;
  for (let i = 1; i < 120; i++) { const F = heroFeet(i * v, 0); maxA = Math.max(maxA, Math.abs(F.a[2] - last.a[2])); last = F; }
  assert.ok(maxA < 0.3, '1 コマの角度の変化 ' + maxA);
});
