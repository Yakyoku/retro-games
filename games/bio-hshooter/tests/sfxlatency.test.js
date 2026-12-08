// 自走 125: 効果音は playSfx の直後（1 ms 未満）から鳴る（以前は最初の段を 1/120 秒＝8.3 ms 待っていた）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FMSynth } from '../shared/audio/fm-core.js';
import { PATCHES } from '../shared/audio/patches.js';
import { makeSamples } from '../shared/audio/pcm.js';
import { SFX } from '../shared/audio/sfx.js';

test('撃つ・当たる・溜めの効果音は 1 ms 以内に鳴り始める', () => {
  const SR = 48000, samples = makeSamples(SR);
  for (const id of ['shot', 'hit', 'tink', 'charge', 'explodeS', 'laserC']) {
    const sy = new FMSynth(SR); sy.setPatches(PATCHES); sy.setSamples(samples); sy.sfxVol = 0.9; sy.musicVol = 0;
    sy.playSfx(SFX[id]); const n = 2400, L = new Float32Array(n), R = new Float32Array(n); sy.render(L, R, n);
    let i = 0; while (i < n && Math.abs(L[i]) < 1e-4) i++;
    assert.ok(i / SR * 1000 < 1, `${id} の鳴り始め ${(i / SR * 1000).toFixed(1)} ms`);
  }
});
