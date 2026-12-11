// 鉄骨レスキュー — 曲データのテスト（ループの長さがそろう・音域・効果音の表）
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMML } from '../shared/audio/mml.js';
import { SONGS } from '../shared/audio/songs.js';
import { SFX } from '../shared/audio/sfx.js';

test('ループ曲は全トラックの拍数がそろう', () => {
  for (const [name, song] of Object.entries(SONGS)) {
    const beats = song.tracks.map((t) => parseMML(t).beats);
    if (song.loop) assert.ok(beats.every((b) => Math.abs(b - beats[0]) < 1e-9), `${name}: ${beats}`);
    for (const t of song.tracks) for (const n of parseMML(t).notes) assert.ok(n.f > 40 && n.f < 5000, `${name} の音域外 ${n.f}`);
  }
});
test('MML: 付点・タイ・オクターブ', () => {
  const r = parseMML('t120 o4 l4 c. d8 e&e >c');
  assert.equal(r.notes.length, 4);
  assert.equal(r.notes[0].d, 1.5); assert.equal(r.notes[2].d, 2);
  assert.ok(Math.abs(r.notes[3].f - 523.25) < 0.1);
  assert.equal(r.beats, 5);
});
test('効果音: 主要イベントがすべて登録され、優先度と系統を持つ', () => {
  for (const k of ['jump', 'land', 'step', 'climb', 'jumpOver', 'smash', 'hammer', 'swing', 'lift', 'throw', 'barrelBounce', 'device', 'deviceWrong', 'ventWarn', 'steam', 'timeWarn', 'bonk', 'menuMove', 'menuOk', 'menuBack', 'pause', 'boltHop', 'crateOut', 'checkpoint']) {
    assert.ok(SFX[k], k); assert.equal(typeof SFX[k].pri, 'number', k); assert.ok(SFX[k].ch, k);
  }
});

test('音量の測定結果: 全曲・全効果音が目標 ±1.5dB・音割れなし（tools/sound-levels.mjs の記録）', async () => {
  const { readFileSync } = await import('node:fs');
  const { items } = JSON.parse(readFileSync(new URL('../progress/sound-levels.json', import.meta.url), 'utf8'));
  const loops = ['stage', 'training', 'hammer', 'title', 'conveyor', 'lift', 'tower', 'summit'];
  const tgt = { step: -30, stepBelt: -30, stepLift: -30, climb: -30, ladderOn: -30, land: -30, release: -30, barrelBounce: -27, barrelLadder: -27, crateOut: -27, crateDrop: -27, boltHop: -27, ventWarn: -22, timeWarn: -23,
    menuMove: -28, menuOk: -28, menuBack: -28, pause: -28, swingDenied: -28, grabMiss: -28, deviceAlready: -28, hammerEnd: -28, swing: -28, whiff: -27 };
  for (const it of items) {
    const t = it.kind === 'music' ? (loops.includes(it.name) ? -29 : -26) : (tgt[it.name] ?? -24);
    assert.ok(Math.abs(it.rmsDb - t) <= 1.5, `${it.kind} ${it.name}: ${it.rmsDb}dB（目標 ${t}）`);
    assert.equal(it.clipped, 0, `${it.name} が音割れ`);
  }
  for (const s of Object.values(SONGS)) assert.ok(s.gain > 0 && s.gain < 2);
  // 同時発音: 曲＋樽・木箱・足音の中でも、大事な音・危険の予告は背景より 3dB 以上大きい（ジングル中のジャンプは除く）
  const { mix } = JSON.parse(readFileSync(new URL('../progress/sound-levels.json', import.meta.url), 'utf8'));
  for (const m of mix) if (m.song !== 'miss') assert.ok(m.ratioDb >= 3, `${m.song} の中の ${m.target}: ${m.ratioDb}dB`);
  for (const [n, d] of Object.entries(SFX)) for (const q of d.seg) assert.ok(q.v <= 1, n);
});

test('ループの継ぎ目に曲の中より長い無音がなく、単発の曲はぶつ切りで終わらない（tools/sound-levels.mjs の記録）', async () => {
  const { readFileSync } = await import('node:fs');
  const { seams } = JSON.parse(readFileSync(new URL('../progress/sound-levels.json', import.meta.url), 'utf8'));
  assert.ok(seams && seams.length === Object.keys(SONGS).length);
  for (const q of seams) {
    if (q.loop) assert.ok(q.seamGapMs <= q.innerMaxGapMs, `${q.name}: 継ぎ目の無音 ${q.seamGapMs}ms > 曲の中 ${q.innerMaxGapMs}ms`);
    else assert.ok(q.tailAfterEnd < 0.01, `${q.name}: 終わりが切れている ${q.tailAfterEnd}`);
  }
});

test('危険・合図の音どうし（と自分のジャンプ）は高さの目安が 1.2 倍以上離れて聞き分けられる（sound-levels の記録）', async () => {
  const { readFileSync } = await import('node:fs');
  const { items } = JSON.parse(readFileSync(new URL('../progress/sound-levels.json', import.meta.url), 'utf8'));
  const z = (n) => items.find((i) => i.kind === 'sfx' && i.name === n).zcr;
  const group = ['ventWarn', 'timeWarn', 'boltHop', 'throw', 'steam', 'jump'];
  for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
    const a = z(group[i]), b = z(group[j]), r = Math.max(a, b) / Math.min(a, b);
    assert.ok(r >= 1.2, `${group[i]}(${a}) と ${group[j]}(${b}) が近い: ${r.toFixed(2)}`);
  }
});

test('音源のコードで、行の途中のコメントがその後ろの命令を飲み込んでいない（ノイズを止め忘れる不具合の再発防止）', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../shared/audio/audio.js', import.meta.url), 'utf8');
  for (const [i, line] of src.split('\n').entries()) {
    const k = line.indexOf('// ');
    if (k > 0 && !line.slice(0, k).trim().startsWith('//')) assert.ok(!/\b(src|osc|g|node)\.(stop|start|connect)\(/.test(line.slice(k)), `${i + 1} 行目: コメントの後ろに命令 ${line.trim()}`);
  }
  assert.ok(/src\.start\(t0, [^;]+\); src\.stop\(t0 \+ d \+ 0\.02\);/.test(src), 'ノイズの音源を止めている');
});

test('最初の操作で音が出る（tools/audio-unlock.mjs の記録）: キー・タッチ 1 回で鳴り、パッドだけなら案内が出てクリックで鳴る', async () => {
  const { readFileSync } = await import('node:fs');
  const r = JSON.parse(readFileSync(new URL('../progress/audio-unlock.json', import.meta.url), 'utf8'));
  assert.equal(r.ok, true);
  assert.equal(r.cases.key.after.ctx, 'running'); assert.equal(r.cases.touch.after.ctx, 'running');
  assert.equal(r.cases.pad.afterPad.hint, true); assert.notEqual(r.cases.pad.afterPad.ctx, 'running');
  assert.equal(r.cases.pad.afterClick.ctx, 'running'); assert.equal(r.cases.pad.afterClick.hint, false);
});
test('残り時間が少ないときの急ぎのテンポ: ループ曲を 1.15 倍にしても今の拍の位置が変わらず（音が飛ばない）、戻すと元の速さ', async () => {
  const { GameAudio } = await import('../shared/audio/audio.js');
  const a = Object.create(GameAudio.prototype);
  const tracks = [{ tempo: 150 }];
  a.ctx = { currentTime: 10 }; a.song = { loop: true, tracks, spb: 60 / 150, t0: 2 };
  const beatAt = (t) => (t - a.song.t0) / a.song.spb;
  const before = beatAt(10.12);
  a.hurry(1.15);
  assert.ok(Math.abs(beatAt(10.12) - before) < 1e-9, '切り替えの時点の拍が同じ');
  assert.ok(Math.abs(a.song.spb - 60 / 150 / 1.15) < 1e-12, '1.15 倍');
  a.ctx.currentTime = 20; const b2 = beatAt(20.12); a.hurry(1);
  assert.ok(Math.abs(beatAt(20.12) - b2) < 1e-9 && Math.abs(a.song.spb - 0.4) < 1e-12, '元の速さに戻る');
  // ジングル（ループでない曲）は速さを変えない
  a.song = { loop: false, tracks, spb: 0.4, t0: 0 }; a.hurry(1.15); assert.equal(a.song.spb, 0.4);
});

test('クリア直前の盛り上げ: climax を入れるとループ曲の低音と刻みに重ねる音が増え、切ると元に戻る（拍の位置は変えない）', async () => {
  const { GameAudio } = await import('../shared/audio/audio.js');
  const a = Object.create(GameAudio.prototype); let voices = 0;
  a.voice = () => { voices++; return {}; };
  const tr = (w) => ({ tempo: 150, beats: 4, notes: [0, 1, 2, 3].map((t) => ({ t, d: 1, q: 6, v: 12, f: 110, w })) });
  const mk = () => ({ name: 'x', loop: true, tracks: [tr('triangle'), tr('square'), tr('noise')], spb: 0.4, t0: 0, beats: 4, idx: [0, 0, 0], lap: 0, gain: {}, nodes: [] });
  a.ctx = { currentTime: 0 }; a.song = mk(); a.climaxOn = false; a.schedule(); const plain = voices;
  voices = 0; a.song = mk(); a.climax(true); a.schedule();
  assert.ok(plain > 0 && voices > plain, `重ねる音 ${plain} → ${voices}`);
  voices = 0; a.song = mk(); a.climax(false); a.schedule(); assert.equal(voices, plain);
});

test('和声: ループ曲とタイトルの曲で、拍の頭に旋律と低音が短 2 度・長 7 度・増 4 度でぶつからない（最上階の導音 1 か所は意図）', async () => {
  const { parseMML } = await import('../shared/audio/mml.js');
  const ALLOW = { summit: [14] };   // 最上階: ニ短調の導音（ド♯）で緊張を残す
  for (const [name, s] of Object.entries(SONGS)) {
    if (!s.loop) continue;
    const pitched = s.tracks.map((src) => ({ src, t: parseMML(src) })).filter((o) => !/@4/.test(o.src) && o.t.notes.length);
    if (pitched.length < 2) continue;
    const avg = (o) => o.t.notes.reduce((a, n) => a + n.midi, 0) / o.t.notes.length;
    pitched.sort((a, b) => avg(a) - avg(b));
    const bass = pitched[0].t, mel = pitched[pitched.length - 1].t;
    const at = (t, x) => x.notes.find((n) => n.t <= t + 1e-9 && t < n.t + n.d - 1e-9);
    const clash = [];
    for (let b = 0; b < bass.beats; b++) { const m = at(b, mel), l = at(b, bass); if (!m || !l) continue;
      if ([1, 6, 11].includes(((m.midi - l.midi) % 12 + 12) % 12) && !(ALLOW[name] || []).includes(b)) clash.push(b); }
    assert.deepEqual(clash, [], `${name}: 拍 ${clash.join(',')}`);
  }
});
