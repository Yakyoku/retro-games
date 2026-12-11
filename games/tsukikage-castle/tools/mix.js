// 月影の魔城 — 曲のパートごとの音量（耳の代わりの測定）。node tools/mix.js で表を出す。
// 各パートだけを鳴らして、250Hz 以下を 1 次の高域通過で弱めた（低音ほど小さく聞こえる耳の感じ方の近似）RMS を dB で出す。
// 旋律がいちばん大きく、和音・書いた対旋律は旋律の 16.5dB 以内（埋もれない）を tests/support.test.js が見張る。
import { FMSynth, TPQ } from '../shared/audio/synth.js';
import { PATCHES } from '../shared/audio/patches.js';
import { makeSamples } from '../shared/audio/pcm.js';
import { getSongs } from '../shared/audio/songs.js';
import { SFX } from '../shared/audio/sfx.js';

export const GROUPS = {
  bass: (t) => t.kind === 'fm' && t.ch === 0,
  pad: (t) => t.kind === 'fm' && (t.ch === 1 || t.ch === 2),
  counter: (t) => t.kind === 'fm' && t.ch === 3,
  lead: (t) => t.kind === 'psg' && t.ch === 0,
  arp: (t) => t.kind === 'psg' && t.ch === 1,
  drum: (t) => t.kind === 'pcm',
};
const THEME = { stage1: 'graveyard', stage2: 'village', stage3: 'cave', stage4: 'tower', stage5: 'fortress', stage6: 'citadel' };

// 既定は前奏を飛ばしてループ 1 周ぶん（サビや対旋律の休みも含めて平均する）
export function level(song, filter, { sr = 12000, amb = null } = {}) {
  const spb = 60 / (song.tempo * TPQ), t0 = song.tracks[0], skip = t0.loopTick * spb, sec = t0.endTick * spb;
  const sy = new FMSynth(sr); sy.setPatches(PATCHES); sy.setSamples(makeSamples());
  sy.playSong({ ...song, tracks: song.tracks.filter(filter) });
  if (amb) { sy.ambKind = amb; sy.ambVol = 0.5; }
  const n = Math.ceil(sr * sec), L = new Float32Array(n), R = new Float32Array(n); sy.render(L, R, n);
  const a = Math.exp(-2 * Math.PI * 250 / sr); let s = 0, xl = 0, y = 0;
  for (let i = 0; i < n; i++) { const x = (L[i] + R[i]) / 2; y = a * (y + x - xl); xl = x; if (i >= sr * skip) s += y * y; }
  return 10 * Math.log10(s / (n - Math.floor(sr * skip)) + 1e-12);
}
export function levels(id, opts) {
  const s = getSongs()[id], row = {};
  for (const [g, f] of Object.entries(GROUPS)) if (s.tracks.some(f)) row[g] = +level(s, f, opts).toFixed(1);
  if (THEME[id]) row.amb = +level(s, () => false, { ...opts, amb: THEME[id] }).toFixed(1);
  return row;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  for (const id of ['title', 'stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'boss', 'lastboss', 'ending']) {
    const r = levels(id);
    console.log(id.padEnd(9), Object.entries(r).map(([k, v]) => `${k} ${v}${k !== 'lead' && r.lead != null ? `(${(v - r.lead).toFixed(1)})` : ''}`).join('  '));
  }
}
// 旋律とほかのパートの音の高さの重なり: 両方が鳴っている時間のうち、2 半音以内に近づく割合 near と、旋律より上に出る割合 above
export function overlap(id) {
  const s = getSongs()[id], T = s.tracks, L0 = T[0].loopTick, E = T[0].endTick;
  const on = (tr) => tr.events.filter((e) => e[1] === 'n' && typeof e[2] === 'number').map((e) => [e[0], e[0] + e[4], e[2]]);
  const at = (xs, t) => { for (const [a, b, m] of xs) if (t >= a && t < b) return m; return null; };
  const lead = on(T.find(GROUPS.lead)), out = {};
  for (const [g, f] of Object.entries({ counter: GROUPS.counter, arp: GROUPS.arp })) {
    const tr = T.find(f); if (!tr) continue; const xs = on(tr); let both = 0, near = 0, above = 0;
    for (let t = L0; t < E; t += 12) { const a = at(lead, t), b = at(xs, t); if (a == null || b == null) continue; both++; if (Math.abs(b - a) <= 2) near++; if (b > a) above++; }
    out[g] = { near: both ? near / both : 0, above: both ? above / both : 0 };
  }
  return out;
}

// 効果音が曲に埋もれないか: 効果音だけの帯域（オクターブ 7 帯）のエネルギーと、同じ長さの曲の窓（12 箇所）を比べ、
// 「効果音がいちばん勝っている帯域での差」(SMR) の最悪値を dB で返す。設定の既定音量（曲 0.75・効果音 0.85）、duck は曲の下げ幅
const SR = 16000, N = 1024;
const fft = (re) => { const n = re.length, im = new Float64Array(n); for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
  for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k), xr = re[i + k + len / 2] * c - im[i + k + len / 2] * s, xi = re[i + k + len / 2] * s + im[i + k + len / 2] * c; re[i + k + len / 2] = re[i + k] - xr; im[i + k + len / 2] = im[i + k] - xi; re[i + k] += xr; im[i + k] += xi; } } return [re, im]; };
const BANDS = [[90, 180], [180, 355], [355, 710], [710, 1400], [1400, 2800], [2800, 5600], [5600, 8000]];
const bands = (x) => { const e = BANDS.map(() => 0); let w = 0; for (let o = 0; o + N <= x.length; o += N / 2) { w++; const re = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = x[o + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); const [r, im] = fft(re); for (let k = 1; k < N / 2; k++) { const f = k * SR / N, p = r[k] * r[k] + im[k] * im[k]; BANDS.forEach(([a, b], j) => { if (f >= a && f < b) e[j] += p; }); } } return e.map((v) => 10 * Math.log10(v / Math.max(1, w) + 1e-12)); }; // 窓の数で割る（長さの違う音と曲を同じ尺度で比べる）
const render = (fn, sec, duck = 1) => { const sy = new FMSynth(SR); sy.setPatches(PATCHES); sy.setSamples(makeSamples()); sy.musicVol = 0.75 * duck; sy.sfxVol = 0.85; fn(sy); const n = Math.floor(SR * sec), L = new Float32Array(n), R = new Float32Array(n); sy.render(L, R, n); return L.map((v, i) => (v + R[i]) / 2); };
const musicCache = {};
export function masking(song, id, duck = 1) {
  const key = song + duck, m = musicCache[key] || (musicCache[key] = render((sy) => sy.playSong(getSongs()[song]), 40, duck));
  const full = render((sy) => { for (const x of [].concat(id)) sy.playSfx(SFX[x]); }, 0.9); // id は 1 つか配列（同時に鳴らす層）
  // 鳴っている長さだけで比べる（短い音を後ろの無音で薄めない）: 包絡が頂点の −30dB を最後に越えた所まで、最短 N サンプル
  let pk = 0; for (const v of full) pk = Math.max(pk, Math.abs(v)); let end = N; for (let i = full.length - 1; i >= 0; i--) if (Math.abs(full[i]) > pk * 0.0316) { end = Math.max(N, i + 1); break; }
  const sx = full.slice(0, end), eb = bands(sx), len = sx.length;
  let worst = Infinity;
  for (let k = 0; k < 12; k++) { const o = SR * 8 + k * SR * 2.5, mb = bands(m.slice(o, o + len)); worst = Math.min(worst, Math.max(...eb.map((v, j) => v - mb[j]))); }
  return worst;
}

// 耳に刺さる帯域（4〜12kHz）の強さ: 32kHz で鳴らし、窓ごとの最大を dB で返す。効果音は塔の曲（stage4）の最大と比べ、+6dB 以内をテストが見張る
const HSR = 32000;
const renderH = (fn, sec) => { const sy = new FMSynth(HSR); sy.setPatches(PATCHES); sy.setSamples(makeSamples()); sy.musicVol = 0.75; sy.sfxVol = 0.85; fn(sy); const n = Math.floor(HSR * sec), L = new Float32Array(n), R = new Float32Array(n); sy.render(L, R, n); return L.map((v, i) => (v + R[i]) / 2); };
const harshOf = (x) => { let worst = -200; for (let o = 0; o + N <= x.length; o += N / 2) { const re = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = x[o + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); const [r, im] = fft(re); let e = 0; for (let k = 1; k < N / 2; k++) { const f = k * HSR / N; if (f >= 4000 && f < 12000) e += r[k] ** 2 + im[k] ** 2; } worst = Math.max(worst, 10 * Math.log10(e / (N * N / 8) + 1e-12)); } return worst; };
let harshRef = null;
export function harshness(id) {
  if (harshRef == null) harshRef = harshOf(renderH((sy) => sy.playSong(getSongs().stage4), 20).slice(HSR * 4));
  return harshOf(renderH((sy) => sy.playSfx(SFX[id]), 0.8)) - harshRef;
}
// 曲の展開: ループの A・B・A・C（各 8 小節）の音量（dB）と音の数。サビ C が A・B より大きいことをテストが見張る
export function sections(id) {
  const s = getSongs()[id], t0 = s.tracks[0], bar = TPQ * 4, L0 = t0.loopTick, spt = 60 / (s.tempo * TPQ), sr = 12000;
  const sy = new FMSynth(sr); sy.setPatches(PATCHES); sy.setSamples(makeSamples()); sy.playSong(s);
  const n = Math.ceil(t0.endTick * spt * sr), L = new Float32Array(n), R = new Float32Array(n); sy.render(L, R, n);
  const out = {};
  for (const [k, b0] of [['A', 0], ['B', 8], ['A2', 16], ['C', 24]]) {
    const i0 = Math.floor((L0 + b0 * bar) * spt * sr), i1 = Math.floor((L0 + (b0 + 8) * bar) * spt * sr); let e = 0; for (let i = i0; i < i1; i++) e += L[i] * L[i];
    out[k] = { db: 10 * Math.log10(e / (i1 - i0) + 1e-12), notes: s.tracks.reduce((a, t) => a + t.events.filter((ev) => ev[1] === 'n' && ev[0] >= L0 + b0 * bar && ev[0] < L0 + (b0 + 8) * bar).length, 0) };
  }
  return out;
}

// スマホの小さいスピーカーの近似（400Hz の 1 次高域通過を 2 段）で、パートの大きさを測る。ベースの基音は 40〜110Hz なので、倍音が無いと消える
export function phone(song, filter, { sr = 16000, hp = 400, sec = 20 } = {}) {
  const spb = 60 / (song.tempo * TPQ), t0 = song.tracks[0], skip = t0.loopTick * spb, len = Math.min(t0.endTick * spb, skip + sec);
  const sy = new FMSynth(sr); sy.setPatches(PATCHES); sy.setSamples(makeSamples()); sy.playSong({ ...song, tracks: song.tracks.filter(filter) });
  const n = Math.ceil(sr * len), L = new Float32Array(n), R = new Float32Array(n); sy.render(L, R, n);
  const a = Math.exp(-2 * Math.PI * hp / sr); let s = 0, x1 = 0, y1 = 0, x2 = 0, y2 = 0;
  for (let i = 0; i < n; i++) { const x = (L[i] + R[i]) / 2; y1 = a * (y1 + x - x1); x1 = x; y2 = a * (y2 + y1 - x2); x2 = y1; if (i >= sr * skip) s += y2 * y2; }
  return 10 * Math.log10(s / (n - Math.floor(sr * skip)) + 1e-12);
}

// 合図どうしの見分けやすさ（耳の代わりの測定・2026-12-12 の方法の切り替え）: 合図の音を 16kHz で鳴らし、
// ①Bark に近い 18 帯の音色の形（各帯の dB から全体の平均を引いた形）②時間の形（0.6 秒を 12 区間に分けた RMS の dB、頂点で正規化）③鳴っている長さ
// の 3 つで、2 つの音の違いを dB の二乗平均で出す。違いが小さい組は聞き分けにくい
const CB = [100, 200, 300, 400, 510, 630, 770, 920, 1080, 1270, 1480, 1720, 2000, 2320, 2700, 3150, 3700, 4400, 5300, 6400, 7700];
const featCache = {};
export function cueFeature(ids) {
  const key = [].concat(ids).join('+'); if (featCache[key]) return featCache[key];
  const x = render((sy) => { for (const id of [].concat(ids)) sy.playSfx(SFX[id]); }, 0.8);
  let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v)); let end = N; for (let i = x.length - 1; i >= 0; i--) if (Math.abs(x[i]) > pk * 0.0316) { end = Math.max(N, i + 1); break; }
  const e = new Array(CB.length - 1).fill(0); let w = 0;
  for (let o = 0; o + N <= end; o += N / 2) { w++; const re = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = x[o + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); const [r, im] = fft(re); for (let k = 1; k < N / 2; k++) { const f = k * SR / N, p2 = r[k] * r[k] + im[k] * im[k]; for (let j = 0; j < e.length; j++) if (f >= CB[j] && f < CB[j + 1]) { e[j] += p2; break; } } }
  const db = e.map((v) => 10 * Math.log10(v / Math.max(1, w) + 1e-12)), top = Math.max(...db), spec0 = db.map((v) => Math.max(v, top - 40)), mean = spec0.reduce((a, b) => a + b, 0) / spec0.length, spec = spec0.map((v) => v - mean);
  const seg = Math.floor(SR * 0.6 / 12), env = []; for (let k = 0; k < 12; k++) { let q = 0; for (let i = k * seg; i < (k + 1) * seg; i++) q += (x[i] || 0) ** 2; env.push(10 * Math.log10(q / seg + 1e-12)); }
  const etop = Math.max(...env), envN = env.map((v) => Math.max(v - etop, -40));
  return (featCache[key] = { spec, env: envN, len: end / SR });
}
const rms = (a, b) => Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0) / a.length);
export function cueDistance(a, b) {
  const A = cueFeature(a), B = cueFeature(b);
  return { spec: rms(A.spec, B.spec), env: rms(A.env, B.env), len: Math.abs(A.len - B.len), d: Math.hypot(rms(A.spec, B.spec), 0.5 * rms(A.env, B.env), 20 * Math.abs(A.len - B.len)) };
}

// 鋭さと粗さ（耳の代わりの測定・2026-12-12）: 32kHz で鳴らし、
// 鋭さ S は Zwicker の式の近似（Bark 帯ごとの固有ラウドネスを エネルギー^0.23 とし、15.8 Bark より上を 0.066·e^{0.171z} で重くした重心 ×0.11、acum）。
// 粗さ R は 700Hz の高域通過の包絡（1ms）を 32ms の窓で見て、15〜300Hz の揺れの深さを 70Hz を山とした重みで足した値（相対の目安。揺れのない音でも 6 前後）
const bark = (f) => 13 * Math.atan(0.00076 * f) + 3.5 * Math.atan((f / 7500) ** 2), gz = (z) => (z < 15.8 ? 1 : 0.066 * Math.exp(0.171 * z));
export function sharpRough(id) {
  const x = renderH((sy) => sy.playSfx(SFX[id]), 1), M = 2048;
  let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v)); let end = M; for (let i = x.length - 1; i >= 0; i--) if (Math.abs(x[i]) > pk * 0.0316) { end = Math.max(M, i + 1); break; }
  const spec = new Float64Array(24); let w = 0;
  for (let o = 0; o + M <= end; o += M / 2) { w++; const re = new Float64Array(M); for (let i = 0; i < M; i++) re[i] = x[o + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / M)); const [r, im] = fft(re); for (let k = 1; k < M / 2; k++) spec[Math.min(23, Math.floor(bark(k * HSR / M)))] += r[k] ** 2 + im[k] ** 2; }
  let num = 0, den = 0; for (let z = 0; z < 24; z++) { const n = Math.pow(spec[z] / Math.max(1, w) + 1e-20, 0.23); num += n * gz(z + 0.5) * (z + 0.5); den += n; }
  const hop = 32, a = Math.exp(-2 * Math.PI * 700 / HSR), env = []; let y = 0, xl = 0, q = 0;
  for (let i = 0; i < end; i++) { y = a * (y + x[i] - xl); xl = x[i]; q += y * y; if ((i + 1) % hop === 0) { env.push(Math.sqrt(q / hop)); q = 0; } }
  const er = HSR / hop, F = 256; let rough = 0;
  for (let o = 0; o + 32 <= env.length; o += 16) { let mean = 0; for (let i = 0; i < 32; i++) mean += env[o + i]; mean /= 32; if (mean < 1e-5) continue; const re = new Float64Array(F); for (let i = 0; i < 32; i++) re[i] = env[o + i] - mean; const [r, im] = fft(re); let m = 0; for (let k = 1; k < F / 2; k++) { const f = k * er / F; if (f >= 15 && f <= 300) m += Math.exp(-(Math.log2(f / 70) ** 2) / 1.2) * Math.hypot(r[k], im[k]) / 16; } rough = Math.max(rough, m / mean); }
  return { sharp: 0.11 * num / den, rough };
}

// 旋律の形（耳の代わりの測定・2026-12-12）: 旋律（PSG 1 番）のループ 1 周の音を並べ（同じ時刻は最高音）、ループの最後→最初のつなぎ目も含めて
// 隣り合う音の跳び・同音／順次（1〜2 半音）／小跳（3〜5）／跳躍（6 以上）の割合・音域・跳躍の後に逆へ戻る割合を返す
export function melodyShape(id) {
  const s = getSongs()[id], lead = s.tracks.find(GROUPS.lead); if (!lead) return null;
  const L0 = lead.loopTick ?? 0, E = lead.endTick, m = [];
  for (const e of lead.events.filter((e) => e[1] === 'n' && typeof e[2] === 'number' && e[0] >= L0 && e[0] < E).sort((a, b) => a[0] - b[0])) { if (m.length && m[m.length - 1][0] === e[0]) { if (e[2] > m[m.length - 1][2]) m[m.length - 1] = e; } else m.push(e); }
  const seq = lead.loopTick != null ? [...m, m[0]] : m, iv = []; for (let i = 1; i < seq.length; i++) iv.push(seq[i][2] - seq[i - 1][2]);
  const n = iv.length, frac = (f) => iv.filter(f).length / n, ps = m.map((e) => e[2]);
  let lf = 0, rec = 0; for (let i = 0; i + 1 < n; i++) if (Math.abs(iv[i]) >= 6) { lf++; if (Math.sign(iv[i + 1]) === -Math.sign(iv[i])) rec++; }
  return { maxJump: Math.max(...iv.map(Math.abs)), step: frac((v) => Math.abs(v) <= 2), skip: frac((v) => Math.abs(v) >= 3 && Math.abs(v) <= 5), leap: frac((v) => Math.abs(v) >= 6), range: Math.max(...ps) - Math.min(...ps), recover: lf ? rec / lf : 1 };
}
