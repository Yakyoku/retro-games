// ポンプの手応えの見た目（12/9: 命中が目に見えず、空気を入れても大きさが段ごとに瞬間的に切り替わるだけだった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../shared/config.js';
import { makeInflate, inflateAir, inflateUpdate, airPunch, makeScore } from '../shared/rules.js';
import { createGame2D, step, edgeOpen } from '../shared/game2d.js';

test('空気を入れた直後だけ 0.2 秒弾み、刺さっていないとき・しぼみ始めは弾まない', () => {
  const inf = makeInflate(); assert.equal(airPunch(inf), 0);
  inf.attached = true; inflateAir(inf, 4); assert.equal(airPunch(inf), 0, '入れた瞬間は 0 から始まる');
  inflateUpdate(inf, 0.1, 4); assert.ok(airPunch(inf) > 0.08, String(airPunch(inf)));
  inflateUpdate(inf, 0.12, 4); assert.equal(airPunch(inf), 0);
  inflateAir(inf, 4); inf.attached = false; inflateUpdate(inf, 0.1, 4); assert.equal(airPunch(inf), 0);
});

test('2D: ポンプが敵に刺さると、その場に光の星が出る', () => {
  const g = createGame2D({ difficulty: 'normal', stageIndex: 0, score: makeScore(), seed: 1 });
  const P = g.player, e = g.enemies[0]; g.enemies.slice(1).forEach((x) => { x.alive = false; x.state = 'pop'; x.t = 9; });
  const D = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] };
  const face = Object.keys(D).find((k) => edgeOpen(g.board, P.x, P.y, P.x + D[k][0], P.y + D[k][1])); assert.ok(face, '主人公の隣に通路が無い');
  const [ex, ey] = [P.x + D[face][0], P.y + D[face][1]];
  let hit = null;
  for (let i = 0; i < Math.round(3 / RULES.tick) && !hit; i++) {
    if (g.phase === 'play') { P.guard = 99; Object.assign(e, { x: ex, y: ey, px: ex, py: ey, tx: ex, ty: ey, state: 'wait', wake: 99, t: 0 }); P.face = face; }
    step(g, { dir: null, pump: g.phase === 'play' });
    hit = g.fx.find((f) => f.kind === 'hit');
  }
  assert.ok(hit, '星が出なかった'); assert.equal(hit.x, e.x);
});
