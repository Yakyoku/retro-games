import test from 'node:test'; import assert from 'node:assert/strict';
import { rockOpportunity } from '../shared/rules.js';
import { createGame2D, isOpen } from '../shared/game2d.js';
import { makeScore } from '../shared/rules.js';
test('岩の好機: 支えられた岩の下の土の先の通路（落ちる道）に歩く敵がいるときだけ true', () => {
  const g = createGame2D({ difficulty: 'normal', stageIndex: 0, score: makeScore(), seed: 1 }), b = g.board, open = (c, r) => r < b.rows && isOpen(b, c, r);
  const k = g.rocks.find((r) => r.c === 2 && r.r === 3); assert.ok(k, '1 面の (2,3) の岩'); // 下の 5 行目は横の通路
  const e = { x: 2, y: 5, alive: true, state: 'walk' };
  assert.equal(rockOpportunity(open, b.rows, k, [e]), true);
  assert.equal(rockOpportunity(open, b.rows, k, [{ ...e, x: 4 }]), false); // 落ちる列にいない
  assert.equal(rockOpportunity(open, b.rows, k, [{ ...e, state: 'ghost' }]), false); // 通り抜け中は当たらない
  assert.equal(rockOpportunity(open, b.rows, { ...k, state: 'loose' }, [e]), false); // もう揺れている岩は好機ではない
});
