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

import { lureOpportunity, LURE_REACH } from '../shared/rules.js';
import { plan } from '../tools/bot2d.js';
import { step } from '../shared/game2d.js';
import { RULES } from '../shared/config.js';
test('誘い込みの好機: 下が土の岩の近くで、追ってくる敵が 4 セル以内のときだけ true', () => {
  const g = createGame2D({ difficulty: 'normal', stageIndex: 0, score: makeScore(), seed: 1 }), b = g.board, open = (c, r) => r < b.rows && isOpen(b, c, r);
  const k = g.rocks.find((r) => r.state === 'held' && !open(r.c, r.r + 1)); assert.ok(k);
  const P = { x: k.c, y: k.r + 3 }, e = { x: k.c + 2, y: k.r + 3, alive: true, state: 'walk' };
  assert.equal(lureOpportunity(open, k, P, [e]), true);
  assert.equal(lureOpportunity(open, k, P, [{ ...e, x: k.c + 6 }]), false); // 追ってきていない
  assert.equal(lureOpportunity(open, k, { x: k.c, y: k.r + 2 + LURE_REACH }, [e]), false); // 岩まで遠い
  assert.equal(lureOpportunity(open, k, P, [{ ...e, state: 'ghost' }]), false);
});
test('誘い込みの作戦をとる自動プレイヤーは 4 面で岩で敵を倒す（横切る敵を待つだけでは 0 だった）', () => {
  const g = createGame2D({ difficulty: 'normal', stageIndex: 3, score: makeScore(), seed: 300 }); let tick = 0, pumpT = 0;
  while (tick < 240 / RULES.tick && !['clear', 'over', 'overShown'].includes(g.phase)) { const pl = g.phase === 'play' ? plan(g, { rocks: true, lure: true }) : { dir: null, pump: false }; pumpT++; step(g, { dir: pl.dir, pump: pl.pump && pumpT % 12 < 6 }); tick++; if (g.events) g.events.length = 0; }
  assert.ok(g.enemies.filter((e) => e.rock).length >= 1);
});
