// 合図→鳴り始めの計測（項目 25）: AudioWorklet 側が probe 付きの sfx を受けたら、次の区切りの時刻を返すこと。
// ふだん（probe なし）は何も返さないこと。worklet をまとめた文字列を、AudioWorklet の代わりの入れ物で動かす。
import test from 'node:test'; import assert from 'node:assert'; import path from 'node:path'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url); const __dirname = path.dirname(new URL(import.meta.url).pathname);
const bundle = require('./workletbundle.cjs');
test('worklet は probe 付きの sfx だけ、書き始めた区切りの時刻を返す', () => {
  const src = bundle(path.join(__dirname, '../shared/audio'));
  let Proc = null; const sent = [];
  class AudioWorkletProcessor { constructor() { this.port = { postMessage: (m) => sent.push(m), onmessage: null }; } }
  const g = { AudioWorkletProcessor, registerProcessor: (n, c) => { Proc = c; }, sampleRate: 44100, currentTime: 0, currentFrame: 0 };
  new Function('AudioWorkletProcessor', 'registerProcessor', 'sampleRate', 'G', src.replace(/\bcurrentTime\b/g, 'G.currentTime').replace(/\bcurrentFrame\b/g, 'G.currentFrame'))(g.AudioWorkletProcessor, g.registerProcessor, g.sampleRate, g);
  assert.ok(Proc, 'registerProcessor が呼ばれる');
  const p = new Proc(); const out = [[new Float32Array(128), new Float32Array(128)]];
  p.port.onmessage({ data: { type: 'sfx', name: 'walker_land' } });
  g.currentTime = 1; p.process([], out);
  assert.strictEqual(sent.filter((m) => m.type === 'heard').length, 0, 'probe なしは返さない');
  p.port.onmessage({ data: { type: 'sfx', name: 'walker_land', probe: 7 } });
  g.currentTime = 2.5; g.currentFrame = 110250; p.process([], out);
  const h = sent.filter((m) => m.type === 'heard');
  assert.strictEqual(h.length, 1); assert.strictEqual(h[0].probe, 7); assert.strictEqual(h[0].t, 2.5);
  assert.ok(out[0][0].some((v) => v !== 0), 'その区切りで音が書かれている');
});
