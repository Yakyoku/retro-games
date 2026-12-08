// 使い方: node tools/bands.mjs（作品フォルダで）。効果音と曲が「同じ周波数の帯」でぶつかって埋もれていないかを数値で見る道具
// 曲（第 1 面・ボス）と各効果音をその場で合成し、オクターブ帯（63 Hz〜16 kHz の 9 帯）ごとの平均の強さ（dB）を出す。
// 効果音の「抜け」= 帯ごとの（効果音 − 曲）の最大値（63 Hz〜8 kHz）。0 dB 未満はどの帯でも曲より弱い＝埋もれやすい。どの帯で抜けているか（主な帯）も出す
import { FMSynth } from '../shared/audio/fm-core.js';
import { PATCHES } from '../shared/audio/patches.js';
import { makeSamples } from '../shared/audio/pcm.js';
import { getSongs } from '../shared/audio/songs.js';
import { SFX, SFX_LABEL } from '../shared/audio/sfx.js';
export const ALONE = ['bossDown']; // 曲を止めてから鳴らす音（ボス撃破）は曲と重ならないので除く
const SR = 48000, N = 4096, songs = getSongs(), samples = makeSamples();
export const BANDS = [63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
function synth() { const sy = new FMSynth(SR); sy.setPatches(PATCHES); sy.setSamples(samples); sy.musicVol = 0.8; sy.sfxVol = 0.9; return sy; }
function render(sy, sec) { const n = Math.floor(SR * sec), L = new Float32Array(n), R = new Float32Array(n); for (let o = 0; o < n; o += 512) sy.render(L.subarray(o, o + 512), R.subarray(o, o + 512), Math.min(512, n - o)); const m = new Float32Array(n); for (let i = 0; i < n; i++) m[i] = (L[i] + R[i]) / 2; return m; }
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a); for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const ur = re[i + k], ui = im[i + k], vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr; re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } } }
// 鳴っている区間（−50 dB より大きい枠）の帯ごとの平均パワー → dB
export function bandsOf(x) {
  const acc = new Float64Array(BANDS.length); let frames = 0; const win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  for (let o = 0; o + N <= x.length; o += N / 2) {
    let e = 0; for (let i = 0; i < N; i++) e += x[o + i] * x[o + i]; if (10 * Math.log10(e / N + 1e-20) < -50) continue;
    const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = x[o + i] * win[i]; fft(re, im); frames++;
    for (let k = 1; k < N / 2; k++) { const f = k * SR / N, b = BANDS.findIndex((c) => f >= c / Math.SQRT2 && f < c * Math.SQRT2); if (b >= 0) acc[b] += (re[k] * re[k] + im[k] * im[k]) / (N * N); }
  }
  return Array.from(acc, (v) => 10 * Math.log10(v / Math.max(1, frames) + 1e-20));
}
export function measure(songId = 'stage1') {
  const sy = synth(); sy.playSong(songs[songId]); render(sy, 4); const song = bandsOf(render(sy, 12));
  const rows = {};
  for (const id of Object.keys(SFX)) { const prog = SFX[id], sec = Math.min(3, (prog.len || 30) / 120 + 0.4); const s2 = synth(); const pre = render(s2, 2048 / SR); s2.playSfx(prog); const body = render(s2, sec), x = new Float32Array(pre.length + body.length); x.set(pre); x.set(body, pre.length); const b = bandsOf(x); /* 自走 125: 効果音が 1 サンプル目から鳴るようになったので、窓（ハン）の端に音の頭が重ならないよう前に 2048 サンプルの無音を置く */ const diff = b.map((v, i) => (BANDS[i] > 8000 ? -99 : v - song[i])); /* 16 kHz 帯は 8 kHz の PCM の折り返し（補間なしの再生で出る像）が主で耳に届きにくいので「抜け」には数えない */ const top = diff.indexOf(Math.max(...diff)); rows[id] = { bands: b, margin: diff[top], top: BANDS[top] }; }
  return { song, rows };
}
if (process.argv[1] && process.argv[1].endsWith('bands.mjs')) {
  for (const sid of ['stage1', 'boss']) {
    const { song, rows } = measure(sid);
    console.log(`\n曲 ${sid}: 帯ごと ${BANDS.map((c, i) => `${c >= 1000 ? c / 1000 + 'k' : c}:${song[i].toFixed(0)}`).join(' ')}`);
    for (const [id, r] of Object.entries(rows).sort((a, b) => a[1].margin - b[1].margin)) console.log(`  ${id.padEnd(12)} 抜け ${r.margin >= 0 ? '+' : ''}${r.margin.toFixed(1).padStart(5)} dB（${r.top} Hz 帯）${ALONE.includes(id) ? '（曲を止めてから鳴る）' : r.margin < 1.5 ? ' ← 埋もれやすい' : ''}  ${SFX_LABEL[id] || ''}`);
  }
}
