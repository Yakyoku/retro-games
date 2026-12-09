// 振り向きの中間（自走 126 回目）: 体は細い線にならず正面を向き、顔のパーツは連続に動く。足は踏み替える
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { turnTrack, turnWidth, turnScale, turnFeature, turnStep, TURN_MIN_W, TURN_DUR } from '../shared/sprites2d.js';

test('振り向きの途中も体の幅は TURN_MIN_W 以上（以前は 0.08）', () => {
  for (let f = -1; f <= 1; f += 0.01) assert.ok(Math.abs(turnScale(f)) >= TURN_MIN_W - 1e-9);
  assert.equal(turnWidth(1), 1); assert.equal(turnWidth(-1), 1);
});
test('顔のパーツの画面上の位置は鏡の符号が変わっても跳ばない', () => {
  const scr = (f) => turnScale(f) * turnFeature(f, 0.27, -0.12);
  let prev = scr(1), mx = 0;
  for (let i = 1; i <= 400; i++) { const f = 1 - 2 * i / 400; const v = scr(f); mx = Math.max(mx, Math.abs(v - prev)); prev = v; }
  assert.ok(mx < 0.01, '1 歩の変化 ' + mx);
  assert.ok(Math.abs(scr(1) - 0.27) < 1e-9 && Math.abs(scr(-1) + 0.27) < 1e-9, '横顔の位置');
  assert.ok(Math.abs(scr(1e-6) + 0.12) < 1e-3, '正面の位置');
});
test('踏み替え: 振り向きの間に 2 本の足が順に持ち上がり、終わると下りる', () => {
  assert.deepEqual(turnStep(1), [0, 0]); assert.deepEqual(turnStep(undefined), [0, 0]);
  const a = turnStep(0.3), b = turnStep(0.8);
  assert.ok(a[0] > 0.9 && a[1] === 0 && b[1] > 0.6 && b[0] === 0, JSON.stringify([a, b]));
});
test('turnTrack は振り向きの進み p を返し、終わると 1', () => {
  const s = {}; turnTrack(s, 'right', 0); assert.equal(turnTrack(s, 'right', 0.5).p, 1);
  const m = turnTrack(s, 'left', 1 + TURN_DUR * 0.7).p; assert.equal(m, 0);
  const q = turnTrack(s, 'left', 1 + TURN_DUR * 0.7).p; assert.ok(q >= 0 && q <= 1);
  assert.ok(turnTrack(s, 'left', 1 + TURN_DUR * 0.7 + TURN_DUR * 0.7).p > 0.3);
  assert.equal(turnTrack(s, 'left', 5).p, 1);
});
