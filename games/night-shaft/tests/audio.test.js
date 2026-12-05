// 音 v2: 曲の各パートの長さがそろう・配布用ファイルと manifest がそろう・効果音は無音でなく割れない・ループ位置が正しい
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SONGS2 } from '../shared/audio/songs2.js';
import { parseMML, renderSong, SR } from '../shared/audio/synth2.js';
import { SFX2, carHum2, ambience } from '../shared/audio/sfx2.js';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');

test('曲: 全パートの長さが一致する（小節のずれが無い）', () => {
  for (const [name, song] of Object.entries(SONGS2)) {
    const lens = song.tracks.map((t) => parseMML(t.mml, song.tempo, !!t.drum).length);
    for (const l of lens) assert.ok(Math.abs(l - lens[0]) < 1e-6, `${name}: ${lens.join('/')}`);
  }
});
test('配布用 MP3 と manifest がそろい、ループ曲は「末尾 1 秒＋曲＋先頭 1 秒」の位置を持つ', () => {
  const m = JSON.parse(readFileSync(join(here, 'shared/audio/files/manifest.json'), 'utf8'));
  for (const [name, song] of Object.entries(SONGS2)) {
    assert.ok(m[name], name);
    assert.ok(existsSync(join(here, 'shared/audio/files', m[name].file)), m[name].file);
    if (m[name].hot) assert.ok(existsSync(join(here, 'shared/audio/files', m[name].hot)));
    if (song.loop) { assert.equal(m[name].loopStart, 1.0); const len = parseMML(song.tracks[0].mml, song.tempo, !!song.tracks[0].drum).length; assert.ok(Math.abs(m[name].loopEnd - 1.0 - len) < 0.01, name); }
  }
});
test('短い曲（書類ジングル）をレンダリングでき、NaN が無く割れない', () => {
  const r = renderSong(SONGS2.doc);
  let pk = 0; for (const v of r.L) { assert.ok(Number.isFinite(v)); pk = Math.max(pk, Math.abs(v)); }
  assert.ok(pk > 0.1 && pk <= 1, String(pk));
});
test('効果音: すべて無音でなく、ピーク ≤ 1、ステレオ。走行音は 1 秒ちょうど、環境音はループ用の長さ', () => {
  for (const [name, fn] of Object.entries(SFX2)) {
    const [L, R] = fn(); assert.equal(L.length, R.length, name);
    let pk = 0; for (let i = 0; i < L.length; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
    assert.ok(pk > 0.05 && pk <= 1, `${name} ${pk}`);
  }
  assert.equal(carHum2()[0].length, SR);
  for (const k of ['office', 'lab', 'rain']) assert.ok(ambience(k)[0].length > SR * 10);
});

test('効果音の大きさ: 全部に役割があり、測定値が目標 ±1dB（届かないものはピークが上限）', async () => {
  const { SFX2 } = await import('../shared/audio/sfx2.js');
  const { SR } = await import('../shared/audio/synth2.js');
  const { SFX_ROLE, sfxTarget, applyLevel, loudness, PEAK_CEIL_DB } = await import('../shared/audio/levels.js');
  const off = [];
  for (const n of Object.keys(SFX2)) {
    assert.ok(SFX_ROLE[n], `役割が無い効果音: ${n}`);
    const [L, R] = applyLevel(n, SFX2[n](), SR); const m = loudness(L, R, SR);
    assert.ok(m.peak <= PEAK_CEIL_DB + 0.01, `${n} のピーク ${m.peak.toFixed(2)}dB`);
    if (Math.abs(m.st - sfxTarget(n)) > 1 && m.peak < PEAK_CEIL_DB - 0.05) off.push(`${n} ${m.st.toFixed(1)}/${sfxTarget(n)}`);
  }
  assert.deepEqual(off, []);
  // 主役の銃声は、かごの警告音より大きい
  const lv = (n) => loudness(...applyLevel(n, SFX2[n](), SR), SR).st;
  assert.ok(lv('shot') > lv('carWarn') + 2);
  assert.ok(lv('shot') > lv('eshot'), '主人公の銃声は敵の銃声より大きい');
});
test('効果音の変化: 主要な音は 2〜3 種あり、互いに違う波形で、測定した大きさは 1 種目と ±3dB 以内（音量はそろえた後に同じ目標）', async () => {
  const { SFX_VARIANTS, renderVariant } = await import('../shared/audio/sfx2.js');
  const { loudness } = await import('../shared/audio/levels.js');
  for (const [name, k] of Object.entries(SFX_VARIANTS)) {
    assert.ok(SFX2[name] && k >= 2 && k <= 3, name);
    const base = SFX2[name](); const lb = loudness(base[0], base[1], SR).st;
    for (let v = 1; v < k; v++) {
      const x = renderVariant(name, v);
      let diff = 0; const n = Math.min(x[0].length, base[0].length); for (let i = 0; i < n; i++) diff += Math.abs(x[0][i] - base[0][i]);
      assert.ok(diff / n > 0.005, `${name}~${v} がほぼ同じ`);
      const lv = loudness(x[0], x[1], SR).st; assert.ok(Math.abs(lv - lb) < 3, `${name}~${v} ${lv.toFixed(1)} vs ${lb.toFixed(1)}`);
    }
  }
  // 変化を作った後は元の音に戻る（作り方の状態を残さない）
  const a = SFX2.shot()[0], b = SFX2.shot()[0]; for (let i = 0; i < a.length; i += 97) assert.equal(a[i], b[i]);
});
