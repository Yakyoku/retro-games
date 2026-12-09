// 敵の足音の時機（12/9: 0.32 秒ごとの一定の間隔で鳴らし、跳ねの着地 0.39 秒とずれていった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../shared/config.js';
import { createGame2D, step } from '../shared/game2d.js';
import { makeScore, stepLanded, hopPose } from '../shared/rules.js';

test('足音は足が床に着いた tick にだけ鳴る（プクモは跳ねの着地、ボイランは一歩ごと）', () => {
  const g = createGame2D({ difficulty: 'normal', stageIndex: 0, score: makeScore(), seed: 3 }); g.player.guard = 1e9;
  let n = 0;
  for (let i = 0; i < 60 * 40; i++) { step(g, { dir: null }); if (g.phase !== 'play') continue;
    for (const e of g.enemies.filter((x) => x.alive && x.state === 'walk')) if (stepLanded(e)) {
      n++; const per = e.type === 'fire' ? Math.PI / 7 : Math.PI / 8, ph = ((e.anim % per) + per) % per;
      assert.ok(ph < RULES.tick + 1e-9, `${e.type} ${ph}`);
      if (e.type !== 'fire') assert.ok(!hopPose(e.anim).air, 'プクモの足音が空中で鳴った');
    } }
  assert.ok(n > 30, String(n));
});

test('待機明けなど間が空いたあとの最初の呼び出しでは鳴らない', () => {
  const e = { type: 'chaser', anim: 1 }; stepLanded(e); e.anim = 5; assert.equal(stepLanded(e), false);
});
