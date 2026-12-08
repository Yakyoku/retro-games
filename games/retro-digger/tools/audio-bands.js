// 効果音が曲に埋もれていないかを、オクターブ帯ごとに数値で見る（耳で聞く代わりではない）。使い方: node tools/audio-bands.js
// 各効果音の帯ごとの最大エネルギーと、各地層の曲（歩いている間）の帯ごとの 75% 値の差（dB）のうち最も大きい帯を出す。
// 0 dB 以上なら、少なくともその帯では曲より大きく、聞き分けやすい。音量はゲームの既定値（全体 0.8・曲 0.7・効果音 0.85）。
import { WSGCore } from '../shared/audio/wsg-core.js';
import { SFX, sfxLength } from '../shared/audio/sfx-defs.js';
const SR = 48000, VOL = { master: 0.8, bgm: 0.7, sfx: 0.85, amb: 0.35 };
function render(sec, setup) { const c = new WSGCore(SR); c.handle({ type: 'vol', ...VOL }); setup(c); const n = Math.round(sec * SR), L = new Float32Array(n), R = new Float32Array(n); for (let i = 0; i < n; i += 128) c.render(L.subarray(i, i + 128), R.subarray(i, i + 128), Math.min(128, n - i)); return L.map((x, i) => (x + R[i]) / 2); }
const N = 4096; const win = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
function spec(a, off) { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = (a[off + i] || 0) * win[i];
  // 素朴な FFT（基数 2）
  for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= N; len <<= 1) { const ang = -2 * Math.PI / len; for (let i = 0; i < N; i += len) for (let k = 0; k < len / 2; k++) { const wr = Math.cos(ang * k), wi = Math.sin(ang * k); const a1 = i + k, b1 = i + k + len / 2; const xr = re[b1] * wr - im[b1] * wi, xi = re[b1] * wi + im[b1] * wr; re[b1] = re[a1] - xr; im[b1] = im[a1] - xi; re[a1] += xr; im[a1] += xi; } }
  return Array.from({ length: N / 2 }, (_, k) => re[k] ** 2 + im[k] ** 2); }
const BANDS = [125, 250, 500, 1000, 2000, 4000, 8000];
function bands(a, peakOnly) { // 各オクターブ帯のエネルギー（peakOnly: 窓ごとの最大、さもなくば中央値）
  const per = BANDS.map(() => []);
  for (let off = 0; off + N <= a.length; off += N / 2) { const s = spec(a, off); BANDS.forEach((f, b) => { const lo = Math.floor(f / Math.SQRT2 / SR * N), hi = Math.ceil(f * Math.SQRT2 / SR * N); let e = 0; for (let k = lo; k <= hi; k++) e += s[k]; per[b].push(e); }); }
  return per.map((v) => { v.sort((x, y) => x - y); return 10 * Math.log10((peakOnly ? v[v.length - 1] : v[Math.floor(v.length * 0.75)]) + 1e-12); });
}
const bgm = {}; for (const th of ['soil', 'crystal', 'volcano']) bgm[th] = bands(render(10, (c) => { c.handle({ type: 'walk', on: true }); c.handle({ type: 'music', name: 'stage-' + th }); }), false);
const rows = [];
for (const n of Object.keys(SFX)) { const b = bands(render(Math.max(sfxLength(n, { stage: 3 }) + 0.1, N / SR + 0.05), (c) => c.handle({ type: 'sfx', name: n, opts: { stage: 3 } })), true);
  const row = { 音: n }; for (const th of Object.keys(bgm)) { const snr = b.map((x, i) => x - bgm[th][i]); const best = Math.max(...snr); row[th] = best.toFixed(1) + '@' + BANDS[snr.indexOf(best)]; } rows.push(row); }
rows.sort((a, b) => parseFloat(a.soil) - parseFloat(b.soil)); console.table(rows);
