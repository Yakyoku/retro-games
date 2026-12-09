// 操作への反応（12/9: 押して 1 フレームで動き出すが、姿勢が最初から一定で、踏み出しも止まりの勢いもなかった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../shared/config.js';
import { createGame2D, step } from '../shared/game2d.js';
import { makeScore, responsePose } from '../shared/rules.js';

test('踏み出しは押した次のコマから前へ倒れ込み 0.1 秒以内に最大、止まりは 0 から始まってのめり→揺り戻し→落ち着く', () => {
  assert.ok(responsePose(RULES.tick, 0).lean > 0.08, '1 コマ目から傾く');
  let best = 0, at = 0; for (let k = 1; k < 30; k++) { const l = responsePose(k * RULES.tick, 0).lean; if (l > best) { best = l; at = k; } }
  assert.ok(at * RULES.tick <= 0.1 && best > 0.12, `${at} ${best}`);
  assert.ok(responsePose(0.4, 0).lean < 0.01, '0.4 秒で元へ');
  assert.equal(responsePose(0, 0).lean, 0); assert.ok(Math.abs(responsePose(0, 1e-6).lean) < 1e-3, '止まりは 0 から');
  const h = [0.05, 0.18].map((s) => responsePose(0, s).lean); assert.ok(h[0] > 0.08 && h[1] < 0, `のめり→揺り戻し ${h}`);
  assert.ok(Math.abs(responsePose(0, 0.7).lean) < 0.01);
  for (let k = 1; k < 40; k++) { const a = responsePose(k * RULES.tick, 0), b = responsePose((k + 1) * RULES.tick, 0); assert.ok(Math.abs(a.lean - b.lean) < 0.13, '1 コマで跳ばない'); }
});

test('実際の 2D のゲームで、押した最初の tick から go が数え始め、離すと 0 に戻る', () => {
  const g = createGame2D({ difficulty: 'normal', stageIndex: 0, score: makeScore(), seed: 2 }); g.player.guard = 1e9;
  for (let i = 0; i < 400 && g.phase !== 'play'; i++) step(g, { dir: null });
  for (let i = 0; i < 30; i++) step(g, { dir: null });
  const x0 = g.player.x;
  step(g, { dir: 'right' }); if (g.player.x === x0) step(g, { dir: 'left' });
  assert.ok(g.player.go > 0 && g.player.go <= RULES.tick * 1.01, String(g.player.go));
  for (let i = 0; i < 4; i++) step(g, { dir: g.player.face });
  assert.ok(responsePose(g.player.go, 0).lean > 0.12);
  step(g, { dir: null }); assert.equal(g.player.go, 0); assert.ok(g.player.still > 0 && g.player.still < 0.05);
});
