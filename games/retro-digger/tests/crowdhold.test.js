// 自走 138 回目: 主人公のすぐそばに入れる敵は 1 体。ほかは手前で待ち、待つ列は追い越さない
import test from 'node:test';
import assert from 'node:assert/strict';
import { crowdHold, queueHold, QUEUE_WAIT } from '../shared/rules.js';
const P = (o) => [o.x, o.y];
test('すぐそばに 1 体いれば、近づく 2 体目は待つ（遠ざかる一歩は止めない）', () => {
  const a = { id: 0, alive: true, state: 'walk', x: 5.3, y: 5 }, b = { id: 1, alive: true, state: 'walk', x: 6.4, y: 5 };
  assert.equal(crowdHold(b, [a, b], 5, 5, P, -1, 0, 1), true);
  assert.equal(crowdHold(b, [a, b], 5, 5, P, 1, 0, 1), false);
  assert.equal(crowdHold(a, [a, b], 5, 5, P, -1, 0, 1), false);
});
test('膨らませ中の敵は数えない（ポンプ中に横から来る危うさは残す）', () => {
  const a = { id: 0, alive: true, state: 'inflate', x: 5.3, y: 5 }, b = { id: 1, alive: true, state: 'walk', x: 6.4, y: 5 };
  assert.equal(crowdHold(b, [a, b], 5, 5, P, -1, 0, 1), false);
});
test('手前で待つ敵の後ろは QUEUE_WAIT を過ぎても追い越さない', () => {
  const a = { id: 0, alive: true, state: 'walk', x: 6.4, y: 5, cHold: true, mvx: -1, mvy: 0 }, b = { id: 1, alive: true, state: 'walk', x: 7.0, y: 5 };
  for (let t = 0; t < QUEUE_WAIT * 3; t += 1 / 60) assert.equal(queueHold(b, [a, b], -1, 0, P, 0.8, 0.4, 1 / 60), true);
  a.cHold = false; let passed = false;
  for (let t = 0; t < QUEUE_WAIT * 2; t += 1 / 60) if (!queueHold(b, [a, b], -1, 0, P, 0.8, 0.4, 1 / 60)) passed = true;
  assert.equal(passed, true);
});
test('自走 139 回目: 実際の 2D で主人公に群がっても敵どうしが重ならず、通り抜けたままにもならない', async () => {
  const { createGame2D, step } = await import('../shared/game2d.js');
  const { makeScore } = await import('../shared/rules.js');
  let over = 0, frames = 0, ghost = 0, alive = 0;
  for (const st of [0, 5]) {
    const g = createGame2D({ difficulty: 'normal', stageIndex: st, score: makeScore(), seed: 3 });
    for (let i = 0; i < 3600; i++) { g.player.guard = 99; step(g, { dir: null, pump: false }); frames++;
      const es = g.enemies.filter((e) => e.alive && e.state !== 'ghost' && e.state !== 'ghostWarn');
      for (let a = 0; a < es.length; a++) for (let b = a + 1; b < es.length; b++) if (Math.hypot(es[a].x - es[b].x, es[a].y - es[b].y) < 0.6) over++;
      for (const e of g.enemies) if (e.alive) { alive++; if (e.state === 'ghost') ghost++; } }
  }
  assert.ok(over / frames < 1, `重なる組 ${over / frames}`); // 138 回目まで 5.64 組（1 面と 6 面）
  assert.ok(ghost / alive < 0.2, `通り抜け中 ${ghost / alive}`);
});
