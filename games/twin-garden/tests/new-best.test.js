// 本番で面の星の最高が増えたクリアだけ、お知らせの帯に「自己ベスト更新！」（2D と VR は同じ bannerModel）
import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES } from '../shared/core/stages.js';
import { bannerText } from '../shared/ui/banner-lines.js';
import { App } from '../shared/app.js';

const has = (g) => bannerText(g).some((l) => l.includes('ベスト'));
const clear = (stars, newBest) => ({ phase: 'clear', def: STAGES[2], stars, stageTicks: 60 * 40, stageMisses: 0, newBest });

test('自己ベスト: 同じ面・同じ星の数のときだけ出る', () => {
  assert.ok(has(clear(3, { stage: 3, stars: 3 })));
  assert.ok(!has(clear(3, null)));
  assert.ok(!has(clear(3, { stage: 2, stars: 3 })));
  assert.ok(!has(clear(2, { stage: 3, stars: 3 })));
});

test('自己ベスト: 前より増えたときだけ（はじめてのクリア・同じ・練習では付けない）', () => {
  const run = (prev, stars, mode = 'arcade') => {
    const game = { mode, def: STAGES[2] };
    const audio = new Proxy({}, { get: () => () => {} });
    const self = { game, audio, inXR: true, store: { data: { stars: prev ? { 3: prev } : {}, lessonsDone: 0, reached: {} }, save() {} }, input: { rumble() {} }, view: { onEvents() {} }, ui: {}, finishRun() {} };
    App.prototype.handleEvents.call(self, [{ type: 'clear', stars }]);
    return game.newBest || null;
  };
  assert.deepEqual(run(1, 3), { stage: 3, stars: 3 });
  assert.equal(run(0, 2), null);
  assert.equal(run(2, 2), null);
  assert.equal(run(3, 2), null);
  assert.equal(run(1, 3, 'practice'), null);
});

test('自己ベストの音: 増えたときだけ、クリアの曲が終わった後に鳴る', async () => {
  const { BEST_DELAY, songSec } = await import('../shared/audio/audio.js');
  assert.ok(BEST_DELAY >= 0.06 + songSec('clear') && BEST_DELAY < 0.06 + songSec('clear') + 0.2, `${BEST_DELAY}`);
  const calls = (prev, stars) => {
    const log = [];
    const audio = new Proxy({}, { get: (_, k) => (...a) => { if (k === 'sfx') log.push(a); } });
    const self = { game: { mode: 'arcade', def: STAGES[2] }, audio, inXR: true, store: { data: { stars: prev ? { 3: prev } : {}, lessonsDone: 0, reached: {} }, save() {} }, input: { rumble() {} }, view: { onEvents() {} }, ui: {}, finishRun() {} };
    App.prototype.handleEvents.call(self, [{ type: 'clear', stars }]);
    return log.filter((a) => a[0] === 'best');
  };
  assert.deepEqual(calls(1, 3), [['best', 0, BEST_DELAY]]);
  assert.equal(calls(0, 3).length, 0);
  assert.equal(calls(3, 3).length, 0);
});

test('自己ベストの大喜び: 新しい newBest を 1 回だけ大喜びにする', async () => {
  const { bestJoy } = await import('../shared/anim/hop.js');
  const nb = { stage: 3, stars: 3 };
  const j = bestJoy({ newBest: nb }, null);
  assert.ok(j && j.big, '8 匹以上と同じ大喜び（向かい合って輪を描く）');
  assert.equal(bestJoy({ newBest: nb }, nb), null);
  assert.equal(bestJoy({}, null), null);
  assert.equal(bestJoy(null, null), null);
});
