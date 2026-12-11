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
import { Audio, playEvents } from '../shared/audio/audio.js';

export const PLAY_SONGS = ['meadow', 'dusk', 'moon', 'bonus', 'power'];
// 遊びの最中に鳴る効果音（メニューの音・ジングルと重なる音は除く）。arg は代表の値
export const PLAY_SFX = { wrap: 0, unwrap: 0, capture: 3, empty: 0, plant: 0, grow: 0, power: 0, powerEnd: 0, hint: 0, chest: 0, gem: 2, hit: 0, bonusHit: 0, bloom: 0, unfreeze: 0, chain: 3, spring: 0, freeze: 0, warn: 0, corner: 0, danger: 0, huddle: 0, untangle: 0, aim: 0, best: 0 };

// 効果音が鳴る場面の曲（ふだんは 3 テーマと強化の曲。ボーナスだけの音はボーナスの曲）
export const SFX_SONGS = { warn: ['bonus'], gem: ['bonus'], bonusHit: ['bonus'] };
const STAGE_SONGS = ['meadow', 'dusk', 'moon', 'power'];
// sfx() は同じ音の 40ms 以内の連打を間引く（performance.now() と lastSfx）。起動直後（now < 40ms）だと最初の 1 回まで消えて
// 音が 0 個のまま「重なり 0」になってしまうので、記録用には常に「ずっと前に鳴らした」ことにする
const NO_THROTTLE = new Proxy({}, { get: () => -1e9, set: () => true });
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
  a.tone = (wave, hz, at, dur, vol) => out.push({ midi: hzMidi(hz), w: dur * vol, wave, at, dur });
  a.noiseHit = () => {};
  a.lastSfx = NO_THROTTLE;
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

/** 曲の調（音名 12 個の鳴る割合、合計 1） */
export function pitchClasses(share) {
  const pc = new Array(12).fill(0); let t = 0;
  for (const k in share) { pc[((+k % 12) + 12) % 12] += share[k]; t += share[k]; }
  return pc.map((v) => (t ? v / t : 0));
}

/** 調からはずれた音: 曲でほとんど鳴らない音名（2% 未満）で、半音となりの音名を曲がよく鳴らす（8% 超）もの。
 *  効果音の重み（大きさ×長さ）のうち、そういう音の割合（0 なら曲の調とぶつからない）と、その音の高さ */
export function keyClash(notes, pc) {
  let c = 0, w = 0; const bad = new Set();
  for (const n of notes) {
    const m = Math.round(n.midi), p = ((m % 12) + 12) % 12;
    w += n.w;
    if (pc[p] < 0.02 && Math.max(pc[(p + 1) % 12], pc[(p + 11) % 12]) > 0.08) { c += n.w; bad.add(m); }
  }
  return { v: w ? c / w : 0, bad: [...bad] };
}

/** 同じ tick に出るイベントを playEvents に通し、別の効果音どうしで同じ高さ（±0.5 半音）の音が 30ms 以内に始まる組を数える */
export function comboClashes(events) {
  const a = new Audio(), notes = [];
  let cur = '';
  a.ctx = { state: 'running', currentTime: 0 }; a.sfxBus = {}; a.lastSfx = NO_THROTTLE;
  a.tone = (wave, hz, at, dur) => notes.push({ name: cur, midi: hzMidi(hz), at });
  a.noiseHit = () => {};
  const sfx = a.sfx.bind(a);
  a.sfx = (name, ...r) => { cur = name; sfx(name, ...r); };
  a.playSong = a.stopSong = () => {}; a.songPos = () => null;
  playEvents(a, { kind: 'stage', def: { number: 1 } }, events);
  const clash = [];
  for (let i = 0; i < notes.length; i++) for (let j = i + 1; j < notes.length; j++) {
    const p = notes[i], q = notes[j];
    if (p.name !== q.name && Math.abs(p.midi - q.midi) < 0.5 && Math.abs(p.at - q.at) < 0.03) clash.push(`${p.name}/${q.name} ${Math.round(p.midi)}`);
  }
  return clash;
}

/** 捕獲 1〜8 体 × れんさ なし・2〜5 × かど あり／なし の全部の組み合わせ */
export function comboTable() {
  const rows = [];
  for (let n = 1; n <= 8; n++) for (const k of [0, 2, 3, 4, 5]) for (const corner of [false, true]) {
    const ev = [];
    if (k) ev.push({ type: 'chain', n: k });
    if (corner) ev.push({ type: 'corner', n });
    ev.push({ type: 'capture', n, items: new Array(n).fill({}) });
    rows.push({ n, chain: k, corner, clashes: comboClashes(ev).length });
  }
  return rows;
}

export function analyze() {
  const shares = Object.fromEntries(PLAY_SONGS.map((s) => [s, songPitchShare(s)]));
  const rows = {};
  for (const [name, arg] of Object.entries(PLAY_SFX)) {
    const notes = sfxNotes(name, arg);
    if (!notes.length) continue;
    const per = {};
    const key = {};
    for (const s of SFX_SONGS[name] || STAGE_SONGS) { per[s] = +overlap(notes, shares[s]).v.toFixed(3); key[s] = +keyClash(notes, pitchClasses(shares[s])).v.toFixed(3); }
    const vals = Object.values(per);
    rows[name] = { keyClash: Math.max(...Object.values(key)), songs: Object.keys(per), range: [Math.round(Math.min(...notes.map((n) => n.midi))), Math.round(Math.max(...notes.map((n) => n.midi)))], max: Math.max(...vals), mean: +(vals.reduce((x, y) => x + y, 0) / vals.length).toFixed(3), per };
  }
  const songRange = Object.fromEntries(PLAY_SONGS.map((s) => { const ks = Object.keys(shares[s]).map(Number); return [s, [Math.min(...ks), Math.max(...ks)]]; }));
  const combos = comboTable();
  return { songRange, sfx: rows, comboClashes: combos.reduce((x, r) => x + r.clashes, 0), comboWorst: combos.sort((p, q) => q.clashes - p.clashes)[0] };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = analyze();
  const here = join(dirname(fileURLToPath(import.meta.url)), '..');
  writeFileSync(join(here, 'docs/pitch-overlap.json'), JSON.stringify({ note: '効果音の音の高さと曲の旋律・伴奏の重なり（±1 半音を鳴らしている時間の割合。0 は重ならない）と、曲の調からはずれて半音でぶつかる音の割合（keyClash）。耳での評価ではない', ...r }, null, 1) + '\n');
  const list = Object.entries(r.sfx).sort((a, b) => b[1].max - a[1].max);
  console.log('曲の音域', JSON.stringify(r.songRange));
  console.log('同時に鳴る効果音の同じ高さの重なり（80 通りの合計）', r.comboClashes, JSON.stringify(r.comboWorst));
  for (const [k, v] of list) console.log(k.padEnd(9), 'key', v.keyClash.toFixed(2), 'max', v.max.toFixed(3), 'mean', v.mean.toFixed(3), 'range', v.range.join('-'), JSON.stringify(v.per));
}
