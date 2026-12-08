// 耳の代わりの点検（数値による。耳で聞いた評価ではない）: 効果音の音の高さが、曲の旋律と同じところに重なっていないか
// 使い方（作品フォルダで）: node tools/pitch-overlap.mjs   → docs/pitch-overlap.json
// 考え方: 同じ高さ（±1 半音）の音が同時に鳴ると、音色がちがっても効果音が旋律に溶けて聞き分けにくい。
//  - 曲: 繰り返す曲の旋律・伴奏（ベースの三角波と打楽器を除く）を MML から読み、音の高さごとに鳴っている時間の割合を出す
//  - 効果音: Audio.sfx を本物のまま動かし、tone() を記録に差し替えて、鳴らす音の高さ・長さ・大きさを集める（WebAudio は使わない）
//  - 重なり: 効果音の各音について「曲がその高さ ±1 半音を鳴らしている時間の割合」を、音の大きさ×長さで重みづけした平均
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SONGS, parseMML } from '../shared/audio/songs.js';
import { Audio } from '../shared/audio/audio.js';

export const PLAY_SONGS = ['meadow', 'dusk', 'moon', 'bonus', 'power'];
// 遊びの最中に鳴る効果音（メニューの音・ジングルと重なる音は除く）。arg は代表の値
export const PLAY_SFX = { wrap: 0, unwrap: 0, capture: 3, empty: 0, plant: 0, grow: 0, power: 0, powerEnd: 0, hint: 0, chest: 0, gem: 2, hit: 0, bonusHit: 0, bloom: 0, unfreeze: 0, chain: 3, spring: 0, freeze: 0, warn: 0, corner: 0, danger: 0 };

// 効果音が鳴る場面の曲（ふだんは 3 テーマと強化の曲。ボーナスだけの音はボーナスの曲）
export const SFX_SONGS = { warn: ['bonus'], gem: ['bonus'], bonusHit: ['bonus'] };
const STAGE_SONGS = ['meadow', 'dusk', 'moon', 'power'];
const hzMidi = (hz) => 69 + 12 * Math.log2(hz / 440);

/** 曲の旋律と伴奏で、音の高さ（MIDI）ごとに鳴っている時間の割合 */
export function songPitchShare(name) {
  const s = SONGS[name], share = {};
  let len = 0;
  for (const tr of s.tracks) {
    if (tr.wave === 'drum' || tr.wave === 'tri' && /o[23]/.test(tr.mml.slice(0, 4))) continue; // ベースと打楽器は除く
    const p = parseMML(tr.mml, false);
    len = Math.max(len, p.length);
    for (const n of p.notes) share[n.midi] = (share[n.midi] || 0) + n.d * tr.vol;
  }
  // 割合は「一番大きい旋律トラックが鳴り続けたら 1」になるようにする
  const top = Math.max(...s.tracks.filter((t) => t.wave !== 'drum').map((t) => t.vol));
  for (const k in share) share[k] /= len * top;
  return share;
}

/** 効果音が鳴らす音の高さ・重み（大きさ×長さ） */
export function sfxNotes(name, arg = 0) {
  const a = new Audio();
  const out = [];
  a.ctx = { state: 'running', currentTime: 0 };
  a.sfxBus = {};
  a.tone = (wave, hz, at, dur, vol) => out.push({ midi: hzMidi(hz), w: dur * vol, wave });
  a.noiseHit = () => {};
  a.lastSfx = {};
  a.sfx(name, arg);
  return out;
}

/** 効果音と曲の重なり（0〜1）。いちばん重なる音の高さも返す */
export function overlap(notes, share) {
  let sum = 0, wt = 0, worst = null;
  for (const n of notes) {
    const m = Math.round(n.midi);
    const v = (share[m - 1] || 0) + (share[m] || 0) + (share[m + 1] || 0);
    sum += v * n.w; wt += n.w;
    if (!worst || v > worst.v) worst = { midi: m, v };
  }
  return { v: wt ? sum / wt : 0, worst };
}

export function analyze() {
  const shares = Object.fromEntries(PLAY_SONGS.map((s) => [s, songPitchShare(s)]));
  const rows = {};
  for (const [name, arg] of Object.entries(PLAY_SFX)) {
    const notes = sfxNotes(name, arg);
    if (!notes.length) continue;
    const per = {};
    for (const s of SFX_SONGS[name] || STAGE_SONGS) per[s] = +overlap(notes, shares[s]).v.toFixed(3);
    const vals = Object.values(per);
    rows[name] = { songs: Object.keys(per), range: [Math.round(Math.min(...notes.map((n) => n.midi))), Math.round(Math.max(...notes.map((n) => n.midi)))], max: Math.max(...vals), mean: +(vals.reduce((x, y) => x + y, 0) / vals.length).toFixed(3), per };
  }
  const songRange = Object.fromEntries(PLAY_SONGS.map((s) => { const ks = Object.keys(shares[s]).map(Number); return [s, [Math.min(...ks), Math.max(...ks)]]; }));
  return { songRange, sfx: rows };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = analyze();
  const here = join(dirname(fileURLToPath(import.meta.url)), '..');
  writeFileSync(join(here, 'docs/pitch-overlap.json'), JSON.stringify({ note: '効果音の音の高さと曲の旋律・伴奏の重なり（±1 半音を鳴らしている時間の割合。0 は重ならない）。耳での評価ではない', ...r }, null, 1) + '\n');
  const list = Object.entries(r.sfx).sort((a, b) => b[1].max - a[1].max);
  console.log('曲の音域', JSON.stringify(r.songRange));
  for (const [k, v] of list) console.log(k.padEnd(9), 'max', v.max.toFixed(3), 'mean', v.mean.toFixed(3), 'range', v.range.join('-'), JSON.stringify(v.per));
}
