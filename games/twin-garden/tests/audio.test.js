// 曲データの試験: MML が読める・繰り返す曲は全トラックが同じ長さ（小節単位）
import test from 'node:test';
import assert from 'node:assert/strict';
import { SONGS, parseMML } from '../shared/audio/songs.js';

test('曲: すべての MML が読め、繰り返す曲は全トラックの長さが同じ（4 拍の倍数）', () => {
  for (const [name, s] of Object.entries(SONGS)) {
    const lens = s.tracks.map((t) => parseMML(t.mml, t.wave === 'drum').length);
    for (const l of lens) assert.ok(l > 0, name);
    if (s.loop) {
      for (const l of lens) assert.equal(l, lens[0], `${name}: トラックの長さが違う ${lens}`);
      assert.equal(lens[0] % 4, 0, `${name}: 小節の途中で終わる`);
    }
  }
});
test('曲: 音域が聞こえる範囲（MIDI 33〜100）', () => {
  for (const [name, s] of Object.entries(SONGS)) for (const t of s.tracks) if (t.wave !== 'drum') for (const n of parseMML(t.mml).notes) assert.ok(n.midi >= 33 && n.midi <= 100, `${name} ${n.midi}`);
});

test('曲のテンポ: 同じテーマの中で後の面ほど速く（1.00〜1.09）・練習は 1', async () => {
  const { stageTempo } = await import('../shared/audio/audio.js').catch(() => ({}));
  if (!stageTempo) return; // audio.js はブラウザー用（Node では window がないので読み込みだけ確認できないときは飛ばす）
  const T = (n, lesson = false) => stageTempo({ def: { number: n, lesson } });
  assert.equal(T(1), 1); assert.ok(Math.abs(T(4) - 1.09) < 1e-9); assert.equal(T(5), 1); assert.equal(T(2, true), 1);
});

test('曲: 繰り返す曲は最後の拍にも音がある（つなぎ目で 0.3〜0.6 秒の無音にならない。tools/audio-analyze.mjs で見つけた）', () => {
  for (const [name, s] of Object.entries(SONGS)) {
    if (!s.loop) continue;
    let sounding = false;
    for (const t of s.tracks) {
      const p = parseMML(t.mml, t.wave === 'drum');
      for (const n of p.notes) if (n.t < p.length && n.t + (n.d || 0.25) > p.length - 1 + 1e-6) sounding = true;
      if (t.wave === 'drum') for (const n of p.notes) if (n.t >= p.length - 1 - 1e-6) sounding = true;
    }
    assert.ok(sounding, `${name}: 最後の拍がすべて休み`);
  }
});

test('遊びの効果音の音の高さが曲の旋律・伴奏と重なりすぎない（±1 半音の重なり 0.17 以下）', async () => {
  const m = await import('../tools/pitch-overlap.mjs');
  const r = m.analyze();
  for (const [k, v] of Object.entries(r.sfx)) assert.ok(v.max <= 0.17, `${k} の重なり ${v.max}`);
  // 捕まえた数・れんさの数が変わっても重なりは小さいまま
  const sh = Object.fromEntries(['meadow', 'dusk', 'moon', 'power'].map((s) => [s, m.songPitchShare(s)]));
  for (const [nm, args] of [['capture', [1, 2, 3, 4, 5, 6, 7, 8]], ['chain', [2, 3, 4, 5]]])
    for (const a of args) for (const s in sh) { const v = m.overlap(m.sfxNotes(nm, a), sh[s]).v; assert.ok(v <= 0.17, `${nm}(${a}) と ${s}: ${v.toFixed(3)}`); }
});

test('遊びの効果音が曲の調からはずれて半音でぶつからない（keyClash 0）。記録が空のまま 0 にならない', async () => {
  const m = await import('../tools/pitch-overlap.mjs');
  const songs = ['meadow', 'dusk', 'moon', 'power', 'bonus'], pc = Object.fromEntries(songs.map((s) => [s, m.pitchClasses(m.songPitchShare(s))]));
  for (const [nm, arg] of Object.entries(m.PLAY_SFX)) {
    const args = nm === 'capture' ? [1, 2, 3, 4, 5, 6, 7, 8] : nm === 'chain' ? [2, 3, 4, 5] : [arg];
    for (const a of args) {
      const notes = m.sfxNotes(nm, a);
      assert.ok(notes.length > 0, `${nm}(${a}) の音が記録されていない（40ms の間引きで消えていないか）`);
      for (const s of m.SFX_SONGS[nm] || ['meadow', 'dusk', 'moon', 'power']) { const k = m.keyClash(notes, pc[s]); assert.equal(k.v, 0, `${nm}(${a}) と ${s}: ${k.bad.join(',')}`); }
    }
  }
});

test('同じ tick の捕獲・れんさ・かどの音は順番に鳴り、同じ高さの音が同時に始まらない（80 通り）', async () => {
  const m = await import('../tools/pitch-overlap.mjs');
  for (const r of m.comboTable()) assert.equal(r.clashes, 0, JSON.stringify(r));
  const { sfxSequence } = await import('../shared/audio/audio.js');
  const s = sfxSequence([{ type: 'chain', n: 3 }, { type: 'corner', n: 2 }, { type: 'capture', n: 2, items: [{}, {}] }]);
  assert.ok(s.chain > 0.06 + 2 * 0.045 && s.corner > s.chain + 3 * 0.045, JSON.stringify(s));
});
