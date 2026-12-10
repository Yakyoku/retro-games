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
