// 通り抜けの出入り（12/9: 速さが一定で、土に入る・出る瞬間に加速も減速もなかった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../shared/config.js';
import { createGame2D, step } from '../shared/game2d.js';
import { makeScore, ghostEase, ghostBrake, emergePose, GHOST_EASE } from '../shared/rules.js';

test('速さの倍率は 0.15 からなめらかに 1 へ、減速は最低 0.3。出た直後は伸び→つぶれ→1 に落ち着く', () => {
  assert.ok(Math.abs(ghostEase(0) - 0.15) < 1e-9 && ghostEase(GHOST_EASE) === 1);
  for (let t = 0; t < GHOST_EASE; t += RULES.tick) assert.ok(ghostEase(t + RULES.tick) - ghostEase(t) < 0.08, '1 コマで跳ばない');
  assert.ok(Math.abs(ghostBrake(0, 0.5) - 0.3) < 1e-9 && ghostBrake(0.5, 0.5) === 1);
  assert.ok(emergePose(0).sy > 1.25 && emergePose(0.13).sy < 0.92 && Math.abs(emergePose(RULES.ghostLandGuard).sy - 1) < 0.03);
});

test('実際の 2D のゲームで、通り抜けは ゆっくり出る → 速く進む → 実体に戻る直前に減速 の順になる', () => {
  let checked = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const g = createGame2D({ difficulty: 'normal', stageIndex: 0, score: makeScore(), seed }); g.player.guard = 1e9;
    const tr = new Map();
    for (let i = 0; i < 60 * 60 && checked < 6; i++) {
      const prev = new Map(g.enemies.map((e) => [e, [e.x, e.y, e.state]]));
      step(g, { dir: null }); if (g.phase !== 'play') continue;
      for (const e of g.enemies) {
        const p = prev.get(e); if (!p) continue;
        if (p[2] === 'ghost' && e.state === 'ghost') { if (!tr.has(e)) tr.set(e, []); tr.get(e).push(Math.hypot(e.x - p[0], e.y - p[1])); }
        if (p[2] === 'ghost' && e.state === 'land' && tr.get(e)?.length > 40) {
          const v = tr.get(e), peak = Math.max(...v);
          assert.ok(v[0] < peak * 0.3, `出だし ${v[0]} / ${peak}`);
          assert.ok(v[v.length - 1] < peak * 0.6, `戻る直前 ${v[v.length - 1]} / ${peak}`);
          for (let k = 1; k < v.length; k++) assert.ok(Math.abs(v[k] - v[k - 1]) < peak * 0.25, `速さが急に変わった ${k}`);
          checked++;
        }
        if (e.state !== 'ghost') tr.delete(e);
      }
    }
  }
  assert.ok(checked >= 2, `確かめた通り抜け ${checked}`);
});
