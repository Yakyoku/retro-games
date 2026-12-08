// 月影の魔城 — 曲の大きさ（ラウドネス）とピーク。node tools/loudness.js で表を出す。
// ITU-R BS.1770 の考え方: K 特性（高域を約 +4dB 持ち上げ・低域を切る 2 段のフィルター）→ 400ms の区間（75% 重なり）の平均二乗 →
// −70 LUFS の絶対ゲート・平均 −10 LU の相対ゲートで静かな所を除いて平均（LUFS）。ピークは標本の最大（dBFS）。
// 曲どうしの大きさが揃っている（±1.5 LU）こと・ピークが 0dBFS を超えない（割れない）ことを tests/support.test.js が見張る。
import { FMSynth, TPQ } from '../shared/audio/synth.js';
import { PATCHES } from '../shared/audio/patches.js';
import { makeSamples } from '../shared/audio/pcm.js';
import { getSongs } from '../shared/audio/songs.js';
import { SFX, AUDIO_EVENTS } from '../shared/audio/sfx.js';

const SR = 24000;
// RBJ のビクワッド（K 特性の 2 段を標本化周波数に合わせて作る）
function biquad(type, f0, q, gainDb) {
  const A = Math.pow(10, gainDb / 40), w = 2 * Math.PI * f0 / SR, cs = Math.cos(w), al = Math.sin(w) / (2 * q);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'shelf') { const s = 2 * Math.sqrt(A) * al; b0 = A * ((A + 1) + (A - 1) * cs + s); b1 = -2 * A * ((A - 1) + (A + 1) * cs); b2 = A * ((A + 1) + (A - 1) * cs - s); a0 = (A + 1) - (A - 1) * cs + s; a1 = 2 * ((A - 1) - (A + 1) * cs); a2 = (A + 1) - (A - 1) * cs - s; }
  else { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = (1 + cs) / 2; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}
const K1 = biquad('shelf', 1681, 0.71, 4), K2 = biquad('hp', 38, 0.5, 0);
function filt(x, [b0, b1, b2, a1, a2]) { const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; }
export function measure(L, R) {
  const kl = filt(filt(L, K1), K2), kr = filt(filt(R, K1), K2), B = Math.floor(0.4 * SR), H = Math.floor(0.1 * SR), z = [];
  for (let i = 0; i + B <= kl.length; i += H) { let s = 0; for (let j = i; j < i + B; j++) s += kl[j] * kl[j] + kr[j] * kr[j]; z.push(s / B); }
  const lk = (p) => -0.691 + 10 * Math.log10(p + 1e-12);
  const g1 = z.filter((p) => lk(p) > -70), m1 = g1.reduce((a, b) => a + b, 0) / (g1.length || 1), g2 = g1.filter((p) => lk(p) > lk(m1) - 10);
  let pk = 0; for (let i = 0; i < L.length; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
  return { lufs: +lk(g2.reduce((a, b) => a + b, 0) / (g2.length || 1)).toFixed(1), peak: +(20 * Math.log10(pk + 1e-12)).toFixed(1) };
}
// 曲を前奏からループ 1 周の終わりまで、ゲームと同じ曲の音量（musicVol 0.75）で鳴らして測る
export function loudness(id) {
  const s = getSongs()[id], t0 = s.tracks[0], sec = Math.min(120, (t0.endTick || TPQ * 64) * 60 / (s.tempo * TPQ));
  const sy = new FMSynth(SR); sy.setPatches(PATCHES); sy.setSamples(makeSamples()); sy.musicVol = 0.75; sy.playSong(s);
  const n = Math.ceil(SR * sec), L = new Float32Array(n), R = new Float32Array(n); sy.render(L, R, n);
  return { ...measure(L, R), sec: +sec.toFixed(1), loop: !!t0.loopTick || s.loop !== false };
}
// 出来事（AUDIO_EVENTS）の効果音を全部の層を重ねて鳴らし、400ms の区間の最大の大きさ（LUFS 相当）を返す。e は by() に渡す出来事の中身
export function eventLoudness(ev, e = {}) {
  const d = AUDIO_EVENTS[ev], ids = [].concat((d.sfx || (d.by ? d.by(e) : [])) || []).filter(Boolean);
  const sy = new FMSynth(SR); sy.setPatches(PATCHES); sy.setSamples(makeSamples()); sy.sfxVol = 0.85; for (const id of ids) if (SFX[id]) sy.playSfx(SFX[id]);
  const n = SR * 1.5, L = new Float32Array(n), R = new Float32Array(n); sy.render(L, R, n);
  const k = filt(filt(L, K1), K2), B = Math.floor(0.4 * SR), H = Math.floor(0.05 * SR); let mx = 0;
  for (let i = 0; i + B <= n; i += H) { let s = 0; for (let j = i; j < i + B; j++) s += k[j] * k[j]; mx = Math.max(mx, s / B); }
  return +(-0.691 + 10 * Math.log10(mx * 2 + 1e-12)).toFixed(1);
}
if (import.meta.url === `file://${process.argv[1]}`) {
  for (const id of Object.keys(getSongs())) console.log(id.padEnd(10), JSON.stringify(loudness(id)));
}
