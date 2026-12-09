// 頭上の岩におびえる反応（12/9: 真上の岩が揺れても落ちてきても、敵は何の反応もしていなかった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame2D } from '../shared/game2d.js';
import { createGame3D } from '../shared/game3d.js';
import { makeScore } from '../shared/rules.js';
import { rockFright2d } from '../shared/render2d.js';
import { rockFright3d } from '../shared/render3d.js';
import { makeChaser, makeFire, poseEnemy } from '../shared/models3d.js';

// 接地影の絵を作るための最小の代役（Node には document が無い）
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };

test('2D: 真上の岩が揺れ始めると、その列の下の敵だけがおびえる（隣の列・岩より上・通り抜け中はおびえない）', () => {
  const g = createGame2D({ difficulty: 'normal', stageIndex: 0, score: makeScore(), seed: 1 });
  const rk = g.rocks[0], [a, b, c] = g.enemies;
  Object.assign(a, { x: rk.c, y: rk.r + 2, state: 'walk' }); Object.assign(b, { x: rk.c + 1, y: rk.r + 2, state: 'walk' }); Object.assign(c, { x: rk.c, y: rk.r - 1, state: 'walk' });
  assert.equal(rockFright2d(g, a), 0, '岩がまだ動いていないのにおびえた');
  rk.state = 'loose'; rk.t = 0.5;
  assert.equal(rockFright2d(g, a), 1); assert.equal(rockFright2d(g, b), 0); assert.equal(rockFright2d(g, c), 0);
  a.state = 'ghost'; assert.equal(rockFright2d(g, a), 0);
});

test('3D: 同じセルの天井の岩が揺れるとおびえ、姿勢が見上げて震える（プクモは「お」の口・ボイランは目を見開く）', () => {
  const g = createGame3D({ difficulty: 'normal', stageIndex: 2, score: makeScore(), seed: 1 });
  const rk = g.rocks[0], e = g.enemies[0];
  Object.assign(e, { x: rk.x + 0.3, z: rk.z, state: 'walk' });
  assert.equal(rockFright3d(g, e), 0);
  rk.state = 'fall'; assert.equal(rockFright3d(g, e), 1);
  e.x = rk.x + 2.4 * 2; assert.equal(rockFright3d(g, e), 0, '2 セル離れているのにおびえた');
  const ch = makeChaser(), st = { state: 'walk', anim: 0, t: 0 };
  poseEnemy(ch, st, 0, false, 0.3, [0, 0], 0); assert.ok(ch.userData.body.rotation.x === 0); assert.equal(ch.userData.mouthO.visible, false);
  poseEnemy(ch, st, 0, false, 0.3, [0, 0], 1); assert.ok(ch.userData.body.rotation.x < -0.2); assert.equal(ch.userData.mouthO.visible, true);
  const fi = makeFire();
  poseEnemy(fi, st, 0, false, 0.3, [0, 0], 1); assert.ok(fi.userData.body.rotation.x < -0.2); assert.equal(fi.userData.eyes[0].lid.rotation.x, -1.0);
  poseEnemy(fi, st, 0.5, false, 0.3, [0, 0], 1); assert.ok(fi.userData.body.rotation.x === 0, '膨らんでいる間はおびえの姿勢にしない');
});
