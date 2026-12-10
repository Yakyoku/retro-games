// 音を開けた瞬間から保存の音量・消音が効く（なめらかに寄せると始まりが元の大きさで鳴る）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Audio } from '../shared/audio/audio.js';

function fakeCtx() {
  const gain = () => { const g = { value: 1, log: [], cancelScheduledValues(t) { this.log.push(['cancel', t]); }, setValueAtTime(v, t) { this.log.push(['set', v, t]); this.value = v; }, setTargetAtTime(v, t, k) { this.log.push(['target', v, t, k]); } }; return { gain: g, connect(x) { return x; } }; };
  return class { constructor() { this.state = 'suspended'; this.currentTime = 0; this.sampleRate = 8000; this.destination = {}; }
    createGain() { return gain(); } createBuffer(ch, n) { return { getChannelData: () => new Float32Array(n) }; }
    createBufferSource() { return { connect() {}, start() {} }; } createPeriodicWave() { return {}; } resume() { return Promise.resolve(); } };
}

test('消音のまま音を開けると、マスターは最初から 0', () => {
  const prevW = globalThis.window, prevSI = globalThis.setInterval;
  globalThis.window = { AudioContext: fakeCtx() };
  globalThis.setInterval = () => 0;
  try {
    const a = new Audio();
    a.setVolume({ master: 0.8, bgm: 0.5, sfx: 0.3, mute: true });
    a.unlock();
    assert.equal(a.master.gain.value, 0);
    assert.equal(a.bgmBus.gain.value, 0.5);
    assert.equal(a.sfxBus.gain.value, 0.3);
    a.setVolume({ mute: false });
    assert.deepEqual(a.master.gain.log.at(-1).slice(0, 2), ['target', 0.8], '開けた後の変更はなめらかに');
  } finally { globalThis.window = prevW; globalThis.setInterval = prevSI; }
});
