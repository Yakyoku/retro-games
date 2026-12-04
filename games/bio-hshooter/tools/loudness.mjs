// 使い方: node tools/loudness.mjs（作品フォルダで）。耳で聞けない代わりに、曲と効果音をその場で合成して音量を数値で測る道具
// 曲: 4〜34 秒の RMS（dBFS）とピーク・音割れ（|x|>1）の数。効果音: 単独で鳴らしたときの RMS（鳴っている間）とピーク、
// 第 1 面の曲の上に重ねたときに曲より何 dB 大きいか（−6 dB より小さいと曲に埋もれやすい）。音量は既定値（曲 0.8・効果音 0.9）
import { FMSynth } from '../shared/audio/fm-core.js';
import { PATCHES } from '../shared/audio/patches.js';
import { makeSamples } from '../shared/audio/pcm.js';
import { getSongs, SONG_ORDER } from '../shared/audio/songs.js';
import { SFX, SFX_LABEL } from '../shared/audio/sfx.js';
const SR = 48000, songs = getSongs(), samples = makeSamples();
const db = (x) => (x > 0 ? 20 * Math.log10(x) : -120);
function synth() { const sy = new FMSynth(SR); sy.setPatches(PATCHES); sy.setSamples(samples); sy.musicVol = 0.8; sy.sfxVol = 0.9; return sy; }
function render(sy, sec) { const n = Math.floor(SR * sec), L = new Float32Array(n), R = new Float32Array(n); for (let o = 0; o < n; o += 512) sy.render(L.subarray(o, o + 512), R.subarray(o, o + 512), Math.min(512, n - o)); return [L, R]; }
function stats(L, R, a = 0, b = L.length) { let s = 0, pk = 0, clip = 0; for (let i = a; i < b; i++) { const l = L[i], r = R[i]; s += (l * l + r * r) / 2; const m = Math.max(Math.abs(l), Math.abs(r)); if (m > pk) pk = m; if (m > 1) clip++; } return { rms: db(Math.sqrt(s / Math.max(1, b - a))), peak: db(pk), clip }; }
const out = { songs: {}, sfx: {} };
console.log('曲（4〜34 秒）  RMS dBFS / ピーク dBFS / 音割れ');
for (const id of SONG_ORDER) {
  const sy = synth(); sy.playSong(songs[id]); const [L, R] = render(sy, 34); const st = stats(L, R, SR * 4); out.songs[id] = st;
  console.log(`  ${id.padEnd(9)} ${st.rms.toFixed(1).padStart(6)} / ${st.peak.toFixed(1).padStart(5)} / ${st.clip}`);
}
// 曲の上に重ねたときの差: 第 1 面の曲を 6 秒鳴らした所に効果音を足し、効果音の区間で「重ねた音 − 曲だけ」の差分の RMS を比べる
const base = synth(); base.playSong(songs.stage1); render(base, 6);
console.log('\n効果音  単独 RMS / ピーク ／ 第 1 面の曲に対して（dB）');
const songOnly = (() => { const sy = synth(); sy.playSong(songs.stage1); render(sy, 6); return render(sy, 2); })();
const songRms = stats(...songOnly).rms;
const rows = [];
for (const id of Object.keys(SFX)) {
  const prog = SFX[id], sec = Math.min(3, (prog.len || 30) / 120 + 0.4);
  const sy = synth(); sy.playSfx(prog); const [L, R] = render(sy, sec);
  let a = 0; while (a < L.length && Math.abs(L[a]) < 1e-4) a++; let b = L.length; while (b > a && Math.abs(L[b - 1]) < 1e-3) b--;
  const st = stats(L, R, a, Math.max(a + 1, b));
  const rel = st.rms - songRms; out.sfx[id] = { ...st, rel };
  rows.push([id, st, rel]);
}
rows.sort((x, y) => x[2] - y[2]);
for (const [id, st, rel] of rows) console.log(`  ${id.padEnd(12)} ${st.rms.toFixed(1).padStart(6)} / ${st.peak.toFixed(1).padStart(5)}  ${rel >= 0 ? '+' : ''}${rel.toFixed(1).padStart(5)} ${rel < -6 ? '← 埋もれやすい' : rel > 10 ? '← 大きすぎ' : ''}  ${SFX_LABEL[id] || ''}`);
console.log(`\n第 1 面の曲の RMS ${songRms.toFixed(1)} dBFS`);
if (process.argv[2] === 'json') console.log(JSON.stringify(out));
