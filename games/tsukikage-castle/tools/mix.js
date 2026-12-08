// 月影の魔城 — 曲のパートごとの音量（耳の代わりの測定）。node tools/mix.js で表を出す。
// 各パートだけを鳴らして、250Hz 以下を 1 次の高域通過で弱めた（低音ほど小さく聞こえる耳の感じ方の近似）RMS を dB で出す。
// 旋律がいちばん大きく、和音・書いた対旋律は旋律の 16.5dB 以内（埋もれない）を tests/support.test.js が見張る。
import { FMSynth, TPQ } from '../shared/audio/synth.js';
import { PATCHES } from '../shared/audio/patches.js';
import { makeSamples } from '../shared/audio/pcm.js';
import { getSongs } from '../shared/audio/songs.js';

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
