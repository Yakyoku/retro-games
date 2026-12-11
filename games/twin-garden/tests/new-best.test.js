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
