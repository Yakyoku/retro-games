// 動き 16 番（自走 154）: 大画面のカメラの揺れが描画の速さによらずなめらかに減ること
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCam, camStep } from '../shared/camera.js';

// 論理（60Hz）は 0 tick に shake=1、以後 ×0.9。描画は fps で回し、揺れの強さ c.sh の列を返す
function envelope(fps, sec = 1, hold = 0) {
  const c = createCam(), out = []; let shake = 0, acc = 0, tick = 0;
  for (let f = 0; f < sec * fps; f++) {
    acc += 1 / fps;
    while (acc >= 1 / 60 - 1e-9) { acc -= 1 / 60; shake = tick === 0 ? 1 : shake * 0.9; if (hold && tick < hold) shake = Math.max(shake, 0.08); tick++; }
    camStep(c, 9, shake, 1 / fps); out.push(c.sh);
  }
  return out;
}

test('揺れの強さは毎コマ単調に減り、段（同じ値が 2 コマ続く）が無い', () => {
  for (const fps of [30, 60, 90, 120, 144]) {
    const e = envelope(fps);
    const k0 = e.findIndex((x) => x > 0); for (let i = k0 + 1; i < e.length; i++) assert.ok(e[i] < e[i - 1], `${fps}fps ${i} コマ目 ${e[i - 1]} → ${e[i]}`);
  }
});

test('0.5 秒後の強さは描画の速さによらず同じ（±6%。出来事を受け取るコマの位置の差だけ）', () => {
  const v = [30, 60, 120].map((fps) => envelope(fps, 0.5).at(-1));
  for (const x of v) assert.ok(Math.abs(x / v[1] - 1) < 0.06, v.join(' / '));
});

test('地鳴り（毎 tick 0.08 以上に保つ）の間は 0.07 より下がらない', () => {
  const e = envelope(120, 2, 120);
  for (let i = 60; i < 220; i++) assert.ok(e[i] >= 0.07, `${i}: ${e[i]}`);
});

test('揺れのずれは上限（SHAKE_CAP）を超えず、小さな揺れはほぼそのまま（自走 181）', async () => {
  const { SHAKE_CAP, SHAKE_AMP } = await import('../shared/camera.js');
  for (const shake of [0.05, 3]) {
    const c = createCam(); let mx = 0, raw = 0;
    for (let f = 0; f < 120; f++) { const v = camStep(c, 9, f === 0 ? shake : 0, 1 / 60); mx = Math.max(mx, Math.hypot(v.x - 16, v.y - c.y)); }
    if (shake > 1) assert.ok(mx <= SHAKE_CAP + 1e-9, `強い揺れ ${mx}`);
    else { const c2 = createCam(); c2.t = 0; const v = camStep(c2, 9, shake, 1 / 60); raw = shake * SHAKE_AMP * 1.6; assert.ok(mx < raw && mx > raw * 0.5, `小さな揺れ ${mx} / ${raw}`); }
  }
});
