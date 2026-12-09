// 向き変えのつなぎ（12/9: 2D は 1 コマで 180° 反転していた。敵は上下に動くたびに右を向き直していた）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { turnTrack, turnOrient, TURN_DUR } from '../shared/sprites2d.js';

test('左右の振り向きは TURN_DUR 秒かけて細くなってから反対を向き、1 コマで反転しない', () => {
  const s = {}; turnTrack(s, 'right', 0);
  let last = turnOrient('right', 'right', 1).mx, maxStep = 0, minW = 9;
  for (let i = 1; i <= 12; i++) { const t = 1 + (i - 1) / 60; const tn = turnTrack(s, 'left', t); const o = turnOrient(tn.from, 'left', tn.k);
    maxStep = Math.max(maxStep, Math.abs(o.mx - last)); minW = Math.min(minW, Math.abs(o.mx)); last = o.mx; }
  assert.equal(last, -1); assert.ok(maxStep < 0.75, '1 コマの変化 ' + maxStep); assert.ok(minW >= 0.08);
  assert.ok(TURN_DUR >= 0.08 && TURN_DUR <= 0.2);
});

test('右 → 上は 90° を回して向く（途中の角度がある）', () => {
  const o = turnOrient('right', 'up', 0.5); assert.ok(Math.abs(o.angle + Math.PI / 4) < 1e-9 && o.mx === 1);
});

test('敵の左右の向き（flip）は上下に動く間も前の左右を保ち、変わるときはなめらか', () => {
  const s = {}; turnTrack(s, 'left', 0); assert.equal(s.flip, -1);
  turnTrack(s, 'up', 1); turnTrack(s, 'up', 2); assert.equal(s.flip, -1, '上へ進んでも左向きのまま');
  const f = []; for (let i = 0; i < 12; i++) f.push(turnTrack(s, 'right', 3 + i / 60).flip);
  assert.ok(f[0] < -0.9 && f.at(-1) === 1); for (let i = 1; i < f.length; i++) assert.ok(f[i] - f[i - 1] < 0.5 && f[i] >= f[i - 1]);
});
