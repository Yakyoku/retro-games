// AEGIS RELAY — 効果音の音量のつり合いを波形から測る（毎回同じ条件: 48kHz・各音を 1 回合成）
// 使い方: node tools/sound-check.js          → 表を出す
//         tests/audio.test.js からは measureSfx() と LIMITS を使う
// loud = いちばん大きい 50ms の RMS（dB、再生時の gain 込み）／ pkOut = 再生時の最大値 ／ bright = 高い成分の割合（1 次差分で近似）
import { SFX } from '../shared/audio/sfx.js';
import { fileURLToPath } from 'node:url';

export const SR = 48000;
// 守る範囲（2026-12-05 の測定値をもとに、少し余裕を持たせたもの）
export const LIMITS = {
  loud: [-26, -3],         // どの効果音も、この範囲の大きさ
  pkOut: 0.9,             // 再生時の最大値（これ以下なら重なっても割れにくい）
  arcLoud: [-18, -12],    // ARC の声 5 種はこの 6dB の幅にそろえる
  arcBright: 0.12,        // ARC の声は耳に刺さらない（高い成分の割合）
  uiBelow: -12,           // メニューの音はゲーム中の大きな音より小さい
};

export function measureSfx() {
  const rows = [];
  for (const [name, d] of Object.entries(SFX)) {
    let x = d.make(0); if (Array.isArray(x)) x = x[0];
    let pk = 0, clip = 0, nan = 0, dc = 0, hi = 0, tot = 0;
    for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > pk) pk = a; if (a > 0.999) clip++; if (!(a >= 0)) nan++; dc += x[i]; tot += x[i] * x[i]; if (i) { const dd = x[i] - x[i - 1]; hi += dd * dd; } }
    const w = Math.min(2400, x.length); let best = 0;
    for (let s = 0; s + w <= x.length; s += 600) { let e = 0; for (let i = s; i < s + w; i++) e += x[i] * x[i]; if (e > best) best = e; }
    rows.push({ name, gain: d.gain, pri: d.pri, ui: !!d.ui, sec: x.length / SR, peak: pk, pkOut: pk * d.gain, clip, nan, dc: dc / x.length,
      loud: 10 * Math.log10(Math.max(1e-12, best / w)) + 20 * Math.log10(d.gain), bright: hi / Math.max(1e-12, tot), end: Math.max(...Array.from(x.slice(-48), Math.abs)) });
  }
  return rows.sort((a, b) => b.loud - a.loud);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const r of measureSfx()) console.log(r.name.padEnd(13), `loud ${r.loud.toFixed(1).padStart(6)}dB  pkOut ${r.pkOut.toFixed(2)}  sec ${r.sec.toFixed(2)}  bright ${r.bright.toFixed(3)}  dc ${r.dc.toFixed(3)}  end ${r.end.toFixed(3)}  pri ${r.pri}${r.ui ? ' ui' : ''}${r.clip ? ' CLIP' + r.clip : ''}${r.nan ? ' NAN' : ''}`);
}
