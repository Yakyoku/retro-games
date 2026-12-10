// 動き 26 番（自走 190）: 機械の動きと音のタイミング。バルワークの殻が 1 段動き出すコマにサーボの音、艦砲の砲塔が止まるコマに止まる音（描画の動きと同じコマ）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEnemy } from '../shared/render/models.js';
test('バルワークの段ごとにサーボの音（開くと上がる・30/144fps で同じ）', () => {
  for (const fps of [30, 144]) {
    const e = { type: 'bulwark', id: 1, t: 0, open: 0, x: 10, y: 9 }, m = buildEnemy(e), out = [], dt = 1 / fps;
    for (let i = 0; i < fps * 1.4; i++) { const T = i * dt; e.open = Math.min(1, T); m.anim(e, T, 1, dt, { sfx: (id, tr) => out.push([id, tr]) }); }
    assert.equal(out.length, 5, `${fps}fps ${out.length}`);
    for (let k = 1; k < out.length; k++) assert.ok(out[k][1] > out[k - 1][1]);
  }
});
test('艦砲は大きく回って止まったコマに 1 回、小さな狙い直しでは鳴らない', () => {
  for (const fps of [30, 60, 144]) {
    const c = { type: 'cannon', id: 2, t: 0, x: 10, y: 4, ang: Math.PI, pang: Math.PI }, m = buildEnemy(c), stops = [], dt = 1 / fps;
    for (let i = 0; i < fps * 3; i++) { const T = i * dt; c.ang = c.pang = T < 1 ? Math.PI : T < 2 ? Math.PI * 0.6 : Math.PI * 0.6 + 0.02; m.anim(c, T, 1, dt, { sfx: () => stops.push(T) }); }
    assert.equal(stops.length, 1, `${fps}fps ${stops}`);
    assert.ok(Math.abs(m.servo.out - Math.PI * 0.6) < 0.03);
  }
});
