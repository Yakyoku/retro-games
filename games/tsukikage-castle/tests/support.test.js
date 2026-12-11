// 保存・音・入力の補助テスト
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSave, writeSave, DEFAULTS, SAVE_VERSION } from '../shared/save.js';
import { SAVE_KEY } from '../shared/config.js';
import { getSongs, SONG_DEFS } from '../shared/audio/songs.js';
import { compileTrack } from '../shared/audio/mml.js';
import { FMSynth, TPQ } from '../shared/audio/synth.js';
import { PATCHES } from '../shared/audio/patches.js';
import { makeSamples } from '../shared/audio/pcm.js';
import { SFX, AUDIO_EVENTS, BOSS_CUE, HIT_SFX } from '../shared/audio/sfx.js';
import { AUDIO } from '../shared/config.js';

const mem = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };

test('保存: 初回は既定値、書いて読み戻せる', () => {
  const st = mem();
  const a = loadSave(st); assert.equal(a.status, 'ok'); assert.equal(a.data.difficulty, 'hard');
  a.data.hi.hard = 12345; a.data.audio.music = 0.3; a.data.reached.easy = 4;
  assert.equal(writeSave(a.data, st), true);
  const b = loadSave(st); assert.equal(b.data.hi.hard, 12345); assert.equal(b.data.audio.music, 0.3); assert.equal(b.data.reached.easy, 4);
});
test('保存: 壊れたデータ・範囲外・古い版・使えない保存先でも遊べる', () => {
  assert.equal(loadSave(mem({ [SAVE_KEY]: '{oops' })).status, 'corrupt');
  const r = loadSave(mem({ [SAVE_KEY]: JSON.stringify({ v: SAVE_VERSION, audio: { music: 9 }, reached: { hard: 99 }, hi: { hard: -5 } }) }));
  assert.equal(r.data.audio.music, 1); assert.equal(r.data.reached.hard, 5); assert.equal(r.data.hi.hard, 0);
  const old = loadSave(mem({ [SAVE_KEY]: JSON.stringify({ v: 1, audio: { music: 0.2 } }) }));
  assert.equal(old.data.audio.music, 0.2); assert.equal(old.data.audio.ambient, 0.5);
  assert.equal(loadSave(mem({ [SAVE_KEY]: JSON.stringify({ v: 999 }) })).status, 'reset');
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };
  assert.equal(loadSave(broken).status, 'corrupt'); assert.equal(writeSave(DEFAULTS, broken), false);
});
test('曲: 全小節が 4/4 で、ループする曲は全トラックのループ長がそろう（ずれ・無音の継ぎ目がない）', () => {
  for (const [k, d] of Object.entries(SONG_DEFS)) {
    d.bars.forEach((b, i) => assert.equal(compileTrack(b).endTick, TPQ * 4, `${k} 小節 ${i + 1}`));
    if (d.chorus) [...d.chorus.bars, d.chorus.turn].forEach((b, i) => assert.equal(compileTrack(b).endTick, TPQ * 4, `${k} サビ ${i + 1}`));
  }
  for (const [k, s] of Object.entries(getSongs())) {
    if (SONG_DEFS[k].kind !== 'song') continue;
    const ends = new Set(s.tracks.map((t) => t.endTick)), loops = new Set(s.tracks.map((t) => t.loopTick));
    assert.equal(ends.size, 1, `${k} の長さ`); assert.equal(loops.size, 1, `${k} のループ位置`);
    assert.equal((s.tracks[0].endTick - s.tracks[0].loopTick) % (TPQ * 4), 0, `${k} ループは小節単位`);
  }
});
test('音源: 全曲・全効果音が NaN やクリップなしで鳴り、同時発音数は上限内', () => {
  const sy = new FMSynth(48000); sy.setPatches(PATCHES); sy.setSamples(makeSamples());
  assert.ok(sy.fm.length + sy.psg.length + sy.pcm.length <= AUDIO.maxVoices);
  const L = new Float32Array(48000), R = new Float32Array(48000);
  for (const [id, s] of Object.entries(getSongs())) {
    sy.playSong(s); sy.render(L, R, L.length);
    let pk = 0; for (const x of L) { assert.ok(Number.isFinite(x), id); pk = Math.max(pk, Math.abs(x)); }
    assert.ok(pk > 0.05 && pk < 0.99, `${id} の音量 ${pk}`);
  }
  for (const id of Object.keys(SFX)) { sy.playSong(null); sy.playSfx(SFX[id]); sy.render(L, R, 12000); for (let i = 0; i < 12000; i++) assert.ok(Number.isFinite(L[i]), id); }
});
test('ループの継ぎ目: ループ直前と直後で音が途切れない（無音の区間ができない）', () => {
  const sy = new FMSynth(48000); sy.setPatches(PATCHES); sy.setSamples(makeSamples());
  const s = getSongs().stage1, secs = s.tracks[0].endTick / (s.tempo * TPQ / 60);
  sy.playSong(s);
  const n = Math.floor((secs - 0.25) * 48000), A = new Float32Array(n), B = new Float32Array(n);
  sy.render(A, B, n);
  const W = new Float32Array(48000 / 2), W2 = new Float32Array(48000 / 2); sy.render(W, W2, W.length); // 継ぎ目を挟む 0.5 秒
  let maxGap = 0, run = 0; for (const x of W) { if (Math.abs(x) < 1e-4) run++; else run = 0; maxGap = Math.max(maxGap, run); }
  assert.ok(maxGap < 48000 * 0.05, `無音 ${(maxGap / 48).toFixed(1)}ms`);
});
test('効果音の対応表: 参照する効果音がすべて存在する', () => {
  const ev = { weapon: 'lance', kind: 'orb', weak: true, cause: 'pit', soft: true, deep: true };
  for (const [k, m] of Object.entries(AUDIO_EVENTS)) { const ids = m.by ? ['lance', 'dagger', 'axe', 'torch'].flatMap((w) => [].concat(m.by({ ...ev, weapon: w }), m.by({ ...ev, weapon: w, weak: true, soft: true }))) : m.sfx; for (const id of ids) if (id) assert.ok(SFX[id], `${k} → ${id}`); }
});

test('魔物図鑑: 保存データの seen は壊れていても空のオブジェクトに直り、正しい値は残る', async () => {
  const { loadSave } = await import('../shared/save.js');
  const mk = (v) => ({ getItem: () => v, setItem() {} });
  assert.deepEqual(loadSave(mk(JSON.stringify({ ...DEFAULTS, v: SAVE_VERSION, seen: { ghoul: true } }))).data.seen, { ghoul: true });
  assert.deepEqual(loadSave(mk(JSON.stringify({ ...DEFAULTS, v: SAVE_VERSION, seen: [1, 2] }))).data.seen, {});
  assert.deepEqual(loadSave(mk(null)).data.seen, {});
  const { ZUKAN } = await import('../shared/zukan.js');
  const { ENEMIES, BOSSES } = await import('../shared/config.js');
  assert.equal(ZUKAN.length, Object.keys(ENEMIES).length + Object.keys(BOSSES).length);
  for (const z of ZUKAN) assert.ok((z.kind === 'boss' ? BOSSES : ENEMIES)[z.type], z.type);
});

test('ボスの予備動作: core のすべての構え（〜Wind・水柱・召喚・瞬間移動）に固有の合図音がある', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../shared/core.js', import.meta.url), 'utf8');
  const kinds = new Set([...src.matchAll(/'([a-z]+Wind)'/g)].map((m) => m[1]).concat(['ripple', 'summon', 'warpOut']));
  for (const k of kinds) { assert.ok(BOSS_CUE[k], `${k} に合図がない`); assert.ok(SFX[BOSS_CUE[k]], `${k} → ${BOSS_CUE[k]}`); assert.notEqual(SFX[BOSS_CUE[k]].ch, 'psg', '警告音（矩形波）と同じ枠を取り合わない'); }
  assert.ok(kinds.size >= 12);
});

test('曲の速さ: 残り時間と鎧で速まり、遊んでいないときは楽譜どおり。音源の再生位置も速まる', async () => {
  const { musicTempo } = await import('../shared/audio/sfx.js');
  const g = (mode, time, armor) => ({ mode, time, player: { armor } });
  assert.equal(musicTempo(g('play', 120, true)), 1);
  assert.equal(musicTempo(g('play', 20, true)), 1.08);
  assert.equal(musicTempo(g('play', 5, false)), 1.2);
  assert.equal(musicTempo(g('dying', 5, false)), 1);
  const run = (k) => { const sy = new FMSynth(48000); sy.setPatches(PATCHES); sy.setSamples(makeSamples()); sy.playSong(getSongs().stage1); sy.tempoK = k; const L = new Float32Array(48000), R = new Float32Array(48000); sy.render(L, R, 48000); return sy.seq.tick; };
  const a = run(1), b = run(1.16);
  assert.ok(Math.abs(b / a - 1.16) < 0.02, `${a} → ${b}`);
});

test('後半の盛り上げ: 中間地点の後だけ、ステージ曲に裏拍の打楽器が足される（ボス曲は変えない）', async () => {
  const { musicDrive } = await import('../shared/audio/sfx.js');
  assert.equal(musicDrive({ mode: 'play', cp: -1 }), false);
  assert.equal(musicDrive({ mode: 'play', cp: 0 }), true);
  assert.equal(musicDrive({ mode: 'play', cp: 0, boss: {} }), false);
  const hits = (id, drive) => { const sy = new FMSynth(48000); sy.setPatches(PATCHES); sy.setSamples(makeSamples()); sy.playSong(getSongs()[id]); sy.drive = drive; let n = 0; const o = sy.pcmPlay.bind(sy); sy.pcmPlay = (ch, ...a) => { if (ch === 1) n++; return o(ch, ...a); }; const L = new Float32Array(48000 * 4), R = new Float32Array(48000 * 4); sy.render(L, R, L.length); assert.ok(L.every(Number.isFinite)); return n; };
  assert.equal(hits('stage1', 0), 0);
  assert.ok(hits('stage1', 1) >= 12, '4 秒でおよそ 2 小節ぶん以上の裏拍');
  assert.equal(hits('boss', 1), hits('boss', 0));
});

test('魔物図鑑: 倒した数は正の整数だけ残り、壊れた値は捨てる', () => {
  const mk = (v) => ({ getItem: () => v, setItem() {} });
  const d = loadSave(mk(JSON.stringify({ ...DEFAULTS, v: SAVE_VERSION, kills: { ghoul: 12, imp: -3, BAD: 5, beast: 'x', lord: 2.7 } }))).data;
  assert.deepEqual(d.kills, { ghoul: 12, lord: 2 });
  assert.deepEqual(loadSave(mk(JSON.stringify({ ...DEFAULTS, v: SAVE_VERSION, kills: [1, 2] }))).data.kills, {});
});

test('ドット絵の騎士: 手描きの部品はパレットにある色だけを使い、つなぎ目が部品の中にある', async () => {
  const { PIXEL_KNIGHT } = await import('../play2d/pixelknight.js');
  const { PAL, STAMPS, VARIANTS } = PIXEL_KNIGHT;
  for (const [k, keys] of Object.entries(VARIANTS)) { assert.ok(keys.length <= 24, `${k} は 24 色まで`); for (const c of keys) assert.ok(PAL[c], `${k} の ${c}`); } // 鎧あり・鎧なしそれぞれ 24 色まで
  assert.equal(Object.keys(PAL).filter((c) => PAL[c] && !Object.values(VARIANTS).some((v) => v.includes(c))).length, 0, 'どの姿にも属さない色はない');
  for (const [name, list] of Object.entries(STAMPS)) for (const s of [].concat(list)) {
    for (const row of s.rows) for (const ch of row) assert.ok(ch in PAL, `${name} の「${ch}」がパレットにない`);
    assert.ok(s.ax >= 0 && s.ax < s.w && s.ay >= 0 && s.ay < s.h, `${name} のつなぎ目`);
  }
});
test('ドット絵の騎士: 0 番の色は透明（板の地が塗られない）', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../play2d/pixelknight.js', import.meta.url), 'utf8');
  assert.match(src, /const KEYS = \['\.'/);
});

test('区画の目印: 各ステージに 3 つ、描き方があり、盤面の中・ボスの間より手前・空中に浮かない', async () => {
  const { LANDMARKS, LANDMARK_KINDS, groundY } = await import('../shared/landmarks.js');
  const { getStages } = await import('../shared/stages.js');
  for (const def of getStages()) {
    const list = LANDMARKS[def.id];
    assert.equal(list.length, 3, `stage ${def.id}`);
    for (const m of list) {
      assert.ok(LANDMARK_KINDS.includes(m.kind), m.kind);
      assert.ok(m.x > 4 && m.x < def.W - 4, `${m.kind} x`);
      if (!def.vertical) { assert.ok(m.x + 8 < def.boss.x0, `${m.kind} はボスの間より手前`); assert.ok(groundY(def, m.x) > 0, `${m.kind} の足元に地面`); }
      else assert.ok(m.y > 2 && m.y < def.H - 10, `${m.kind} y`);
    }
  }
});

test('武器ごとの命中: 全武器に火花と命中音があり、音は FM・PCM・矩形波の別々の枠に重なる', async () => {
  const { HIT_SFX } = await import('../shared/audio/sfx.js');
  const { HIT_FX } = await import('../shared/hitfx.js');
  const { WEAPON_ORDER } = await import('../shared/config.js');
  for (const w of WEAPON_ORDER) {
    assert.ok(HIT_FX[w] && HIT_FX[w].n > 0 && HIT_FX[w].cols.length, `${w} の火花`);
    const names = AUDIO_EVENTS.enemyHit.by({ weapon: w });
    assert.deepEqual(names, HIT_SFX[w]);
    const chs = names.map((n) => { assert.ok(SFX[n], `${w}: ${n}`); return SFX[n].ch; });
    assert.equal(new Set(chs).size, chs.length, `${w} の音が同じ枠を取り合う`);
    for (const weak of [false, true]) for (const n of AUDIO_EVENTS.bossHit.by({ weapon: w, weak })) assert.ok(SFX[n], `boss ${w}: ${n}`);
  }
  assert.ok(new Set(WEAPON_ORDER.map((w) => HIT_SFX[w][0])).size === 4, '武器ごとに主の音が違う');
});

test('投げのキーポーズ: 溜めで深く振りかぶり、振り抜きで腕が前へ伸び、途切れずにつながる', async () => {
  const { throwPose, THROW_KEYS, THROW_T, knightPose } = await import('../shared/anim.js');
  const at = (t) => throwPose(t);
  assert.ok(at(0.03)[0] > at(0)[0], '溜めは開始より深く振りかぶる');
  assert.ok(at(0.07)[0] < at(0.03)[0] - 1, '振り抜きで腕が前へ大きく動く');
  for (const k of THROW_KEYS) assert.deepEqual(at(k[0]).map((v) => +v.toFixed(6)), k.slice(1).map((v) => +v.toFixed(6)));
  for (let t = 0; t < THROW_T; t += 0.002) { const a = at(t), b = at(t + 0.002); assert.ok(Math.abs(a[0] - b[0]) < 0.3, `t=${t.toFixed(3)} で飛ぶ`); }
  const base = { state: 'idle', st: 0, walkPhase: 0, climbPhase: 0, landT: 0, turnT: 0, armor: true, deadT: 0, face: 1, vx: 0, vy: 0 };
  assert.ok(knightPose({ ...base, throwT: THROW_T - 0.02 }, 0).throwK > 0.2, '振り抜く前は手に武器');
  assert.equal(knightPose({ ...base, throwT: THROW_T - 0.1 }, 0).throwK, 0, '振り抜いた後は手から消える');
});

test('敵の予備動作とスミア: 溜めは 1.3 倍まで沈み、攻撃の出だしだけ伸びる', async () => {
  const { enemyAnim, STRIKE, ANTIC, SMEAR_T } = await import('../shared/anim.js');
  const E = (o) => ({ x: 0, phase: 0, hitT: 0, dead: false, deadT: 0, t: 0, ...o });
  assert.ok(Math.abs(enemyAnim(E({ type: 'brute', st: 'windup', t: 2 }), 0).antic - ANTIC) < 1e-9);
  assert.equal(enemyAnim(E({ type: 'brute', st: 'idle' }), 0).antic, 0);
  for (const [type, st] of Object.entries(STRIKE)) {
    assert.equal(enemyAnim(E({ type, st, t: 0 }), 0).smear, 1, `${type} の出だし`);
    assert.equal(enemyAnim(E({ type, st, t: SMEAR_T + 0.01 }), 0).smear, 0, `${type} は一瞬だけ`);
    assert.equal(enemyAnim(E({ type, st, t: 0, dead: true }), 0).smear, 0, '倒れた敵は伸びない');
  }
});

test('ボスの予兆: 音の合図がある溜めには必ず光もあり、同じ組は同じ色', async () => {
  const { BOSS_TELL, bossTell } = await import('../shared/anim.js');
  assert.deepEqual(Object.keys(BOSS_TELL).sort(), Object.keys(BOSS_CUE).sort());
  const byCue = {};
  for (const [st, cue] of Object.entries(BOSS_CUE)) { const c = BOSS_TELL[st].join(','); if (byCue[cue]) assert.equal(byCue[cue], c, `${st} の色`); byCue[cue] = c; }
  const a = bossTell({ st: 'slamWind', t: 0.1 }, 0), b = bossTell({ st: 'slamWind', t: 2 }, 0);
  assert.ok(b.k > a.k && b.r > a.r, '溜めるほど強く大きい');
  assert.equal(bossTell({ st: 'stun', t: 1 }, 0), null);
});

test('振動の表: 出来事ごとに長さと強さ、斧の命中は短剣より強い', async () => {
  const { rumbleFor } = await import('../shared/app.js');
  const axe = rumbleFor({ type: 'enemyHit', weapon: 'axe' }), dag = rumbleFor({ type: 'enemyHit', weapon: 'dagger' });
  assert.ok(axe[1] > dag[1] && axe[0] > dag[0]);
  for (const t of ['bossHit', 'enemyDie', 'guard', 'armorBreak', 'death', 'bossDie', 'bellLand', 'crumble', 'tideWarn']) { const r = rumbleFor({ type: t }); assert.ok(r && r[0] > 0 && r[1] > 0 && r[1] <= 1, t); }
  assert.equal(rumbleFor({ type: 'tick' }), null);
});

// 被弾の閃き: 既定はオン、保存で切れる（古い保存データにはオンで入る）
test('被弾の閃きの設定', () => {
  const mk = (raw) => ({ getItem: () => raw, setItem() {} });
  assert.equal(DEFAULTS.hurtFlash, true);
  assert.equal(loadSave(mk(JSON.stringify({ ...DEFAULTS, v: SAVE_VERSION, hurtFlash: false }))).data.hurtFlash, false);
  const old = { ...DEFAULTS, v: SAVE_VERSION }; delete old.hurtFlash;
  assert.equal(loadSave(mk(JSON.stringify(old))).data.hurtFlash, true);
});

test('タッチの方向の円: 既定は触れた所が中心、決まった位置も保存され、変な値は既定へ', () => {
  const mem = (o = {}) => ({ getItem: (k) => o[k] ?? null, setItem: (k, v) => { o[k] = v; } });
  assert.equal(loadSave(mem()).data.controls.touchStick, 'float');
  const st = mem(); const a = loadSave(st); a.data.controls.touchStick = 'fixed'; writeSave(a.data, st);
  assert.equal(loadSave(st).data.controls.touchStick, 'fixed');
  assert.equal(loadSave(mem({ [SAVE_KEY]: JSON.stringify({ v: SAVE_VERSION, controls: { touchStick: 'xyz' } }) })).data.controls.touchStick, 'float');
});

test('図鑑: 雑魚 8 種すべてに溜めの姿（状態名）と避け方の図の種類・一言がある', async () => {
  const { ZUKAN } = await import('../shared/zukan.js');
  const en = ZUKAN.filter((z) => z.kind === 'enemy');
  assert.equal(en.length, 8);
  for (const z of en) {
    assert.ok(['emerge', 'windup', 'warn', 'cast'].includes(z.tell), `${z.type} tell`);
    assert.ok(['wait', 'crouch', 'side', 'jump', 'shoot', 'away', 'arc'].includes(z.dodge), `${z.type} dodge`);
    assert.ok(z.how && z.how.length <= 12, `${z.type} how は短く`);
  }
});

test('曲の形: ステージ曲とボス曲は 32 小節（A-B-A-C）でループし、サビ C は A より高い音域・別の和音進行', () => {
  const S = getSongs();
  for (const id of ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'boss', 'lastboss']) {
    const d = SONG_DEFS[id], t = S[id].tracks;
    assert.ok(d.chorus && d.chorus.bars.length === 8 && d.chorus.prog.split(/\s+/).length === 8, id + ' のサビ');
    assert.equal((t[0].endTick - t[0].loopTick) / (TPQ * 4), 32, id + ' のループ長');
    assert.notEqual(d.chorus.prog, d.prog.split(/\s+/).slice(0, 8).join(' '), id + ' サビの和音進行');
    const lead = t.find((x) => x.kind === 'psg' && x.ch === 0), bar = TPQ * 4, L0 = t[0].loopTick;
    const avg = (b0, b1) => { const ns = lead.events.filter((e) => e[1] === 'n' && e[0] >= L0 + b0 * bar && e[0] < L0 + b1 * bar).map((e) => e[2]); return ns.reduce((a, b) => a + b, 0) / ns.length; };
    assert.ok(avg(24, 32) > avg(0, 8) + 3, `${id} サビの平均音高 ${avg(24, 32).toFixed(1)} / A ${avg(0, 8).toFixed(1)}`);
    // A の繰り返し（17〜23 小節）は前半と同じ旋律
    const pick = (b0) => lead.events.filter((e) => e[1] === 'n' && e[0] >= L0 + b0 * bar && e[0] < L0 + (b0 + 7) * bar).map((e) => [e[0] - L0 - b0 * bar, e[2]]);
    assert.deepEqual(pick(16), pick(0), id + ' A の繰り返し');
  }
});
test('環境音の拍: ステージ曲ではテーマごとの鐘・水滴・泡が拍の位置で鳴り、環境音を消すと鳴らない', async () => {
  const { AMB_BEAT } = await import('../shared/audio/synth.js');
  const run = (song, kind, vol) => {
    const sy = new FMSynth(48000); sy.setPatches(PATCHES); sy.setSamples(makeSamples()); sy.playSong(getSongs()[song]); sy.ambKind = kind; sy.ambVol = vol;
    const at = []; const o = sy.pcmPlay.bind(sy); sy.pcmPlay = (ch, name, ...a) => { if (ch === 2) at.push([sy.seq.tick, name]); return o(ch, name, ...a); };
    const L = new Float32Array(48000 * 8), R = new Float32Array(48000 * 8); sy.render(L, R, L.length);
    assert.ok(L.every(Number.isFinite), kind); return at;
  };
  for (const kind of ['graveyard', 'village', 'cave', 'tower', 'fortress', 'citadel']) {
    const at = run('stage1', kind, 0.5);
    assert.ok(at.length >= 2, kind + ' が鳴る ' + at.length);
    for (const [tick] of at) assert.equal((tick - 0) % (TPQ / 4), 0, kind + ' は 16 分の格子の上'); // 拍に揃う
    assert.ok(AMB_BEAT[kind].length >= 2);
    assert.equal(run('stage1', kind, 0).length, 0, kind + ' 音量 0');
    assert.equal(run('boss', kind, 0.5).length, 0, kind + ' ボス曲では鳴らさない');
  }
});
test('曲の音量のつり合い（耳の代わりの測定 tools/mix.js）: 旋律が前に出て、和音・書いた対旋律が埋もれず、環境音は控えめ', async () => {
  const { levels } = await import('../tools/mix.js');
  for (const id of ['title', 'stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'boss', 'lastboss', 'ending']) {
    const r = levels(id), d = SONG_DEFS[id];
    for (const [g, v] of Object.entries(r)) if (g !== 'lead' && g !== 'amb') assert.ok(v < r.lead, `${id} の ${g} ${v} が旋律 ${r.lead} より大きい`);
    assert.ok(r.bass <= r.lead - 3, `${id} ベースが旋律に近すぎる ${r.bass} / ${r.lead}`);
    assert.ok(r.pad >= r.lead - 16.5, `${id} 和音が埋もれる ${r.pad} / ${r.lead}`);
    if (d.counter) assert.ok(r.counter >= r.lead - 16.5, `${id} 書いた対旋律が埋もれる ${r.counter} / ${r.lead}`);
    if (r.amb != null) assert.ok(r.amb <= r.lead - 15 && r.amb >= r.lead - 30, `${id} 環境音の拍 ${r.amb} / ${r.lead}`);
  }
});
test('伴奏の置き場所: 自動で作る分散和音・対旋律は旋律の下に置き、旋律と重ならない（旋律がいちばん上に聞こえる）', async () => {
  const { overlap } = await import('../tools/mix.js');
  for (const [id, d] of Object.entries(SONG_DEFS)) {
    if (d.kind !== 'song') continue;
    const o = overlap(id);
    if (o.arp) assert.ok(o.arp.above <= 0.02 && o.arp.near <= 0.05, `${id} 分散和音 上 ${(o.arp.above * 100).toFixed(0)}% 近 ${(o.arp.near * 100).toFixed(0)}%`);
    if (o.counter && !d.counter) assert.ok(o.counter.above <= 0.02 && o.counter.near <= 0.05, `${id} 自動の対旋律 上 ${(o.counter.above * 100).toFixed(0)}% 近 ${(o.counter.near * 100).toFixed(0)}%`);
  }
});
test('ボスの合図の音が曲に埋もれない（周波数の帯ごとに比べ、合図の 0.5 秒は曲を 6dB 下げた状態で +3dB 以上）', async () => {
  const { masking } = await import('../tools/mix.js');
  const lord = ['summon', 'ringWind', 'boneWind', 'quakeWind', 'warpOut', 'hellWind', 'sweepWind'];
  for (const [kind, id] of Object.entries(BOSS_CUE)) {
    for (const song of lord.includes(kind) ? ['boss', 'lastboss'] : ['boss']) {
      const smr = masking(song, id, 0.5);
      assert.ok(smr >= 3, `${song} の ${kind}（${id}）SMR ${smr.toFixed(1)}dB`);
    }
  }
  assert.ok(masking('boss', 'warn', 0.5) >= 3, '警告音');
});
test('ステージの効果音が曲に埋もれない（危険の合図は曲を 3dB 下げて +3dB 以上、手応えの音は 0dB・命中は −3dB・かすめは −9dB 以上）', async () => {
  const { masking } = await import('../tools/mix.js');
  const danger = { bone: ['bone'], orb: ['orb'], fireball: ['fireball'], water: ['water'], feather: ['feather'], zapBig: ['zapBig'], splash: ['splash'], emerge: AUDIO_EVENTS.ghoulEmerge.sfx, impDive: ['impDive'], appear: ['appear'] };
  const plain = { armorBreak: [AUDIO_EVENTS.armorBreak.sfx, 0], fire: [['throwLance', 'whoosh'], 0], enemyDie: [AUDIO_EVENTS.enemyDie.sfx, 0], weaponGet: [['weaponGet'], 0], treasure: [['treasure'], 0], armorGet: [['armorGet'], 0], checkpoint: [['checkpoint'], 0], hit: [HIT_SFX.lance, -3], clink: [AUDIO_EVENTS.clink.sfx, -3], graze: [AUDIO_EVENTS.graze.sfx, -9] };
  for (const song of ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6']) {
    for (const [k, ids] of Object.entries(danger)) { const v = masking(song, ids, 0.7); assert.ok(v >= 3, `${song} ${k} ${v.toFixed(1)}dB`); }
    for (const [k, [ids, min]] of Object.entries(plain)) { const v = masking(song, ids); assert.ok(v >= min, `${song} ${k} ${v.toFixed(1)}dB`); }
  }
});
test('効果音が耳に刺さりすぎない（4〜12kHz の強さが塔の曲の最大 +6dB 以内）', async () => {
  const { harshness } = await import('../tools/mix.js');
  for (const id of Object.keys(SFX)) { const h = harshness(id); assert.ok(h <= 6, `${id} ${h.toFixed(1)}dB`); }
});
test('曲の展開: 32 小節の曲はサビ C が A・B より 0.3dB 以上大きい（太鼓を細かく・旋律と和音を 1 段上げる）', async () => {
  const { sections } = await import('../tools/mix.js');
  for (const id of ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'boss', 'lastboss']) {
    const r = sections(id);
    assert.ok(r.C.db >= r.A.db + 0.3 && r.C.db >= r.B.db + 0.3, `${id} A ${r.A.db.toFixed(1)} B ${r.B.db.toFixed(1)} C ${r.C.db.toFixed(1)}`);
  }
});

// 短い押しの持ち越し: ヒットストップ中や、1 歩も進まないフレーム（120Hz の画面）に押して離したジャンプも、次に進む 1 歩で読まれる
test('静止中・0 歩のフレームの短い押しを落とさない', async () => {
  const L = {}; const g0 = { addEventListener: globalThis.addEventListener, document: globalThis.document };
  globalThis.addEventListener = (t, f) => { L[t] = f; }; globalThis.document = { addEventListener() {}, hidden: false };
  try {
    const { GameApp } = await import('../shared/app.js');
    const { Input } = await import('../shared/input.js');
    const { TICK } = await import('../shared/config.js');
    const core = await import('../shared/core.js');
    const mk = () => { const input = new Input(); const seen = [];
      const app = { t: 0, input, screen: 'play', started: true, hold: false, flash: 0, hitstop: 0, acc: 0, ignoreOk: 0, debug: false,
        g: (() => { const g = core.createGame({ stage: 0, noEnemies: true }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) core.step(g, {}); for (let i = 0; i < 60; i++) core.step(g, {}); return g; })(),
        audio: { tempo() {}, drive() {} }, unlock() {}, pause() {}, handleEvents() {} };
      input.pollPad = () => {};
      return { app, input, seen }; };
    const tap = (input) => { const code = input.keys.jump[0]; L.keydown({ code, preventDefault() {} }); L.keyup({ code }); };
    const run = (app, dt, seen) => { const inp = app.input, st = inp.state.bind(inp), mn = inp.menu.bind(inp); let inMenu = false;
      inp.menu = (d) => { inMenu = true; try { return mn(d); } finally { inMenu = false; } };
      inp.state = () => { const s = st(); if (!inMenu) seen.push(s.jump); return s; }; // メニュー判定の読み取りは数えない（ゲームの 1 歩だけ）
      try { GameApp.prototype.frame.call(app, dt); } finally { inp.state = st; inp.menu = mn; } };
    { const { app, input, seen } = mk(); app.hitstop = 0.1; tap(input); run(app, 1 / 60, seen); assert.equal(seen.length, 0, '静止中は 1 歩も進まない');
      app.hitstop = 0; run(app, TICK, seen); assert.equal(seen[0], true, '静止明けの 1 歩でジャンプが読まれる'); assert.ok(app.g.player.vy > 0, '跳び始める'); }
    { const { app, input, seen } = mk(); app.acc = 0; tap(input); run(app, TICK / 2.2, seen); assert.equal(seen.length, 0, '0 歩のフレーム');
      run(app, TICK, seen); assert.equal(seen[0], true, '次に進む 1 歩でジャンプが読まれる'); assert.ok(app.g.player.vy > 0, '跳び始める');
      run(app, TICK, seen); assert.equal(seen[seen.length - 1], false, '読んだ後は消える（押しっぱなしにならない）'); }
  } finally { globalThis.addEventListener = g0.addEventListener; globalThis.document = g0.document; }
});

// 曲の大きさ（tools/loudness.js の LUFS）: ステージ 6 曲は平均 ±0.75 LU に揃い、ボス曲はステージより小さくなく、どの曲も割れない（ピーク −1dBFS 未満）
test('曲の大きさが揃い、割れない', async () => {
  const { loudness } = await import('../tools/loudness.js');
  const { getSongs } = await import('../shared/audio/songs.js');
  const r = {}; for (const id of Object.keys(getSongs())) r[id] = loudness(id);
  const st = ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6'], mean = st.reduce((a, k) => a + r[k].lufs, 0) / st.length;
  for (const k of st) assert.ok(Math.abs(r[k].lufs - mean) <= 0.75, `${k} ${r[k].lufs} LUFS（平均 ${mean.toFixed(1)}）`);
  for (const k of ['boss', 'lastboss']) assert.ok(r[k].lufs >= mean - 0.5, `${k} がステージより小さい ${r[k].lufs}`);
  for (const [k, v] of Object.entries(r)) assert.ok(v.peak < -1, `${k} のピーク ${v.peak}dBFS`);
});

// 出力の頭打ち（softclip）: 段差がなく（隣り合う入力で出力が飛ばない）、単調に増え、±1 を超えない。0.6 以下は従来の式のまま
test('出力の頭打ちはなめらかで段差がない', async () => {
  const { softclip } = await import('../shared/audio/synth.js');
  let prev = softclip(-3), maxStep = 0;
  for (let x = -3 + 1e-4; x <= 3; x += 1e-4) { const y = softclip(x); assert.ok(y >= prev - 1e-12, `単調 ${x.toFixed(4)}`); maxStep = Math.max(maxStep, y - prev); assert.ok(Math.abs(y) < 1, `±1 未満 ${x}`); prev = y; }
  assert.ok(maxStep < 1.01e-4, `段差 ${maxStep}`);
  for (const x of [0.1, 0.3, 0.5, 0.6]) assert.ok(Math.abs(softclip(x) - (x - x ** 3 / 4.32 * 0.35)) < 1e-12, `小さい音は従来の式 ${x}`);
});

// 直流と左右: どの曲も直流が音量（RMS）の 1% 未満、左右の相関は 0.85〜0.995（真ん中に寄りつつ少し広がる。逆相で消えない）、左右の音量差 0.5dB 未満
test('曲に直流がなく、左右に少し広がる', async () => {
  const { FMSynth, TPQ } = await import('../shared/audio/synth.js');
  const { PATCHES } = await import('../shared/audio/patches.js');
  const { makeSamples } = await import('../shared/audio/pcm.js');
  const { getSongs } = await import('../shared/audio/songs.js');
  for (const id of ['title', 'stage1', 'stage3', 'stage5', 'boss', 'ending']) {
    const s = getSongs()[id], SR = 12000, sy = new FMSynth(SR); sy.setPatches(PATCHES); sy.setSamples(makeSamples()); sy.musicVol = 0.75; sy.playSong(s);
    const n = Math.floor(SR * Math.min(30, s.tracks[0].endTick * 60 / (s.tempo * TPQ))), L = new Float32Array(n), R = new Float32Array(n); sy.render(L, R, n);
    let ml = 0, el = 0, er = 0, c = 0; for (let i = 0; i < n; i++) { ml += L[i]; el += L[i] ** 2; er += R[i] ** 2; c += L[i] * R[i]; }
    const rms = Math.sqrt(el / n), corr = c / Math.sqrt(el * er);
    assert.ok(Math.abs(ml / n) < rms * 0.01, `${id} 直流 ${(ml / n / rms * 100).toFixed(1)}%`);
    assert.ok(corr > 0.85 && corr < 0.995, `${id} 左右の相関 ${corr.toFixed(3)}`);
    assert.ok(Math.abs(10 * Math.log10(el / er)) < 0.5, `${id} 左右の音量差`);
  }
});

// 効果音の大きさの順位（tools/loudness.js の eventLoudness）: 大事な出来事ほど大きい
test('効果音の大きさが出来事の大事さの順になっている', async () => {
  const { eventLoudness: L } = await import('../tools/loudness.js');
  const bossDie = L('bossDie'), death = L('death', { cause: 'pit' }), weak = L('bossHit', { weak: true }), hitL = L('bossHit', { weapon: 'lance' }), hitA = L('bossHit', { weapon: 'axe' });
  for (const ev of ['ghoulEmerge', 'growl', 'checkpoint', 'armorBreak', 'enemyDie']) assert.ok(bossDie >= L(ev), `ボス撃破 ${bossDie} ≥ ${ev}`);
  assert.ok(death >= L('enemyDie') && death >= L('weaponGet'), `死亡 ${death}`);
  assert.ok(weak >= Math.max(hitL, hitA) + 1, `弱点への命中 ${weak} は普通の命中 ${hitL}/${hitA} より 1 以上大きい`);
  assert.ok(L('tideWarn') >= L('fire', { weapon: 'lance' }) + 2, '溶岩の知らせは投げる音より大きい');
  assert.ok(L('bossIntro') >= L('enemyHit', { weapon: 'lance' }), 'ボスの登場は普通の命中より大きい');
  for (const ev of ['tally', 'graze', 'burn', 'clink']) assert.ok(L(ev) <= L('enemyHit', { weapon: 'lance' }), `頻繁な ${ev} は命中より小さい`);
});

// 敵・仕掛けの効果音は主人公から見た左右に振る（audio.js の sfxPan → synth の playSfx(…, pan)）
test('敵の効果音が主人公から見た左右に聞こえる', async () => {
  const { sfxPan } = await import('../shared/audio/audio.js');
  assert.equal(sfxPan(undefined, 5), 0); assert.equal(sfxPan(14, 5), 1); assert.equal(sfxPan(-20, 5), -1); assert.ok(Math.abs(sfxPan(9.5, 5) - 0.5) < 1e-9);
  const e = (id, pan) => { const sy = new FMSynth(48000); sy.setPatches(PATCHES); sy.setSamples(makeSamples()); sy.playSfx(SFX[id], undefined, 0, pan); const n = 24000, L = new Float32Array(n), R = new Float32Array(n); sy.render(L, R, n); let l = 0, r = 0; for (let i = 0; i < n; i++) { l += L[i] * L[i]; r += R[i] * R[i]; } return 10 * Math.log10((l + 1e-12) / (r + 1e-12)); };
  for (const id of ['bone', 'orb', 'fireball', 'growl', 'kill', 'killBody']) {
    assert.ok(Math.abs(e(id, 0)) < 0.5, `${id} 真ん中`);
    assert.ok(e(id, -1) > 4 && e(id, 1) < -4, `${id} 左 ${e(id, -1).toFixed(1)} / 右 ${e(id, 1).toFixed(1)}dB`);
  }
});

// 遠い効果音ほど小さい（audio.js の sfxGain → playSfx(…, gain)）
test('画面の外の遠い敵の効果音は小さく鳴る', async () => {
  const { sfxGain } = await import('../shared/audio/audio.js');
  assert.equal(sfxGain(undefined, 0), 1); assert.equal(sfxGain(8, 0), 1); assert.equal(sfxGain(-6, 0), 1); assert.equal(sfxGain(40, 0), 0.45);
  assert.ok(sfxGain(14, 0) < 1 && sfxGain(14, 0) > sfxGain(20, 0));
  const lvl = (g) => { const sy = new FMSynth(48000); sy.setPatches(PATCHES); sy.setSamples(makeSamples()); sy.playSfx(SFX.orb, undefined, 0, 0, g); const n = 24000, L = new Float32Array(n), R = new Float32Array(n); sy.render(L, R, n); let e = 0; for (let i = 0; i < n; i++) e += L[i] * L[i]; return 10 * Math.log10(e + 1e-12); };
  const d = lvl(1) - lvl(0.45); assert.ok(d > 5 && d < 9, `遠い音は ${d.toFixed(1)}dB 小さい`);
});

// スティックの 8 方向（shared/input.js の stickDir）: 浅く倒しても隙間がなく、横に走りながら少しずれてもしゃがまない
test('スティックを浅く・斜めに倒しても方向が抜けない', async () => {
  const { stickDir } = await import('../shared/input.js');
  let gap = 0, n = 0;
  for (let m = 0.4; m <= 1.001; m += 0.05) for (let a = 0; a < 360; a += 3) { const r = a * Math.PI / 180, d = stickDir(Math.cos(r) * m, -Math.sin(r) * m); n++; if (!d.left && !d.right && !d.up && !d.down) gap++; }
  assert.equal(gap, 0, `方向が入らない向き ${gap}/${n}`);
  assert.deepEqual(stickDir(0.1, 0.05), { left: false, right: false, up: false, down: false }, '遊び');
  const at = (deg, m = 1) => { const r = deg * Math.PI / 180; return stickDir(Math.cos(r) * m, -Math.sin(r) * m); };
  assert.ok(at(-25).right && !at(-25).down, '右へ走りながら 25° 下にずれてもしゃがまない');
  assert.ok(at(-45, 0.5).right && at(-45, 0.5).down, '浅い斜めは両方');
  assert.ok(at(90, 0.45).up && !at(90, 0.45).left && !at(90, 0.45).right);
  assert.ok(at(180, 0.4).left);
});

// 「画面の閃き」をオフにすると稲妻も弱まる（play2d/ambience.js の lightning）
test('画面の閃きをオフにすると稲妻は 1 回だけ・弱く光る', async () => {
  const { lightning } = await import('../play2d/ambience.js');
  const scan = (save) => { let mx = 0, strikes = 0, prev = 0; for (let t = 0; t < 300; t += 0.004) { const ctx = { fillRect() {}, set fillStyle(v) {} }; const a = lightning({ def: { theme: 'tower' }, time: t, W: 10, H: 10, app: { save } }, ctx); if (a >= 0.2 && prev < 0.2) strikes++; prev = a; mx = Math.max(mx, a); } return { mx, strikes }; };
  const on = scan({ hurtFlash: true }), off = scan({ hurtFlash: false });
  assert.ok(on.mx >= 0.3 && on.strikes > 0, '既定は稲妻が光る');
  assert.ok(off.mx <= 0.1 && off.strikes === 0, `オフでは弱い（最大 ${off.mx}）`);
});

// VR の箱庭の縦の追従（play3d/vrfollow.js）: 跳んでも動かず、地面の高さが 9 マス変わったら付いていき、主人公は盤面から出ない
test('VR の箱庭は跳んでも動かず、段差には付いていく', async () => {
  const { vrFollowY } = await import('../play3d/vrfollow.js');
  const VH = 13.5, dt = 1 / 60; let f = {}, sy = 8, moved = 0;
  for (let i = 0; i < 600; i++) { const t = (i % 60) / 60, py = 2 + Math.max(0, 4 * t * (1 - t) * 4); const n = vrFollowY(f, sy, Math.max(VH / 2, py + 2), { ground: py <= 2 }, py, dt, VH); if (Math.abs(n - sy) > 1e-6) moved++; sy = n; }
  assert.ok(moved <= 60, `跳び続けて動いたフレーム ${moved}`);
  // 地面が 2 → 11 に上がって歩き続ける。落ちるときは逆
  let worst = 0; f = {}; sy = 6.75;
  for (const [g0, g1] of [[2, 11], [11, 2]]) for (let i = 0; i < 300; i++) { const py = i < 30 ? g0 : i < 60 ? g0 + (g1 - g0) * (i - 30) / 30 : g1; sy = vrFollowY(f, sy, Math.max(VH / 2, py + 2), { ground: i < 30 || i >= 60 }, py, dt, VH); worst = Math.max(worst, Math.abs(py - sy)); }
  assert.ok(worst <= VH / 2 - 1 + 1e-9, `主人公と盤面の中心の差の最大 ${worst.toFixed(2)}（盤面の半分 ${VH / 2}）`);
  assert.ok(Math.abs(sy - Math.max(VH / 2, 4)) <= 1.5 + 1e-9, '落ち着いた後は望む高さから 1.5 マス以内');
});

// 音を出す前の慣らし（synth.js の warmUpSynth）: 使い捨ての音源で回すだけで、本番の音源の音は変わらない
test('音源の慣らしは本番の音を変えない', async () => {
  const { warmUpSynth } = await import('../shared/audio/synth.js');
  const songs = getSongs(), run = () => { const sy = new FMSynth(48000); sy.setPatches(PATCHES); sy.setSamples(makeSamples()); sy.playSong(songs.stage1); sy.playSfx(SFX.orb); const L = new Float32Array(24000), R = new Float32Array(24000); sy.render(L, R, 24000); return L; };
  const a = run(); warmUpSynth(48000, PATCHES, makeSamples(), songs, SFX, 60); const b = run();
  assert.deepEqual(Array.from(b.slice(0, 24000)), Array.from(a.slice(0, 24000)));
});

// 画面の揺れの設定（save.js の shakeK）: 既定は端末の「動きを減らす」に従い、選べば強い・弱い・なし
test('画面の揺れは端末の動きを減らす設定に従い、選んで変えられる', async () => {
  const { shakeK } = await import('../shared/save.js');
  assert.equal(shakeK({ shake: null }, false), 1); assert.equal(shakeK({ shake: null }, true), 0);
  assert.equal(shakeK({ shake: 0.5 }, true), 0.5); assert.equal(shakeK({ shake: 1 }, true), 1); assert.equal(shakeK({ shake: 0 }, false), 0);
  const store = new Map([[SAVE_KEY, JSON.stringify({ v: SAVE_VERSION, shake: 7 })]]);
  const s = loadSave({ getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) });
  assert.equal(s.data.shake, null, 'おかしな値は「端末に従う」に戻す');
});

// 左右の同時押し（input.js の state）: 後から押した方を優先し、片方を離すまで保つ
test('左右を同時に押すと後から押した方へ進む', async () => {
  const g0 = { addEventListener: globalThis.addEventListener, document: globalThis.document };
  globalThis.addEventListener = () => {}; globalThis.document = { addEventListener() {}, hidden: false };
  try {
    const { Input } = await import('../shared/input.js');
    const inp = new Input(), K = (a) => inp.keys[a][0], st = () => { const s = inp.state(); return (s.left ? 'L' : '') + (s.right ? 'R' : '') + (s.up ? 'U' : '') + (s.down ? 'D' : ''); };
    inp.down.add(K('left')); assert.equal(st(), 'L');
    inp.down.add(K('right')); assert.equal(st(), 'R', '左を押したまま右を足すと右へ'); assert.equal(st(), 'R', '何度読んでも同じ');
    inp.down.delete(K('right')); assert.equal(st(), 'L', '右を離すと左に戻る');
    inp.down.add(K('right')); assert.equal(st(), 'R'); inp.down.delete(K('left')); assert.equal(st(), 'R');
    inp.down.add(K('left')); assert.equal(st(), 'L', '右を押したまま左を足すと左へ');
    inp.down.clear(); st(); inp.down.add(K('left')); inp.down.add(K('right')); assert.equal(st(), '', '同じ瞬間に両方なら止まる');
    inp.down.clear(); st(); inp.down.add(K('down')); st(); inp.down.add(K('up')); assert.equal(st(), 'U', '上下も同じ');
  } finally { globalThis.addEventListener = g0.addEventListener; globalThis.document = g0.document; }
});

// 端末に音を止められたとき（iOS の電話・Siri で 'interrupted' など）: こちらが止めたのでなければ知らせ、少し待って再開を試す。こちらが止めた時（タブを隠した）は試さない
test('端末に止められた音は知らせてから再開を試し、自分で止めた時は触らない', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { GameAudio } = await import('../shared/audio/audio.js');
  const mkCtx = () => ({ state: 'running', resumes: 0, onstatechange: null, resume() { this.resumes++; return Promise.resolve(); }, suspend() { this.state = 'suspended'; this.onstatechange(); return Promise.resolve(); } });
  const a = new GameAudio(); a.ctx = mkCtx(); let told = 0; a.onInterrupt = () => told++; a.watchState();
  a.ctx.state = 'interrupted'; a.ctx.onstatechange();
  assert.equal(told, 1, '知らせる');
  t.mock.timers.tick(500); assert.equal(a.ctx.resumes, 1, '0.5 秒後に再開を試す');
  t.mock.timers.tick(500); assert.equal(a.ctx.resumes, 2);
  for (let k = 0; k < 20; k++) t.mock.timers.tick(500); assert.equal(a.ctx.resumes, 4, '試すのは 4 回まで');
  a.ctx.state = 'running'; a.ctx.onstatechange();
  const b = new GameAudio(); b.ctx = mkCtx(); let told2 = 0; b.onInterrupt = () => told2++; b.watchState();
  b.suspend(); for (let k = 0; k < 20; k++) t.mock.timers.tick(500);
  assert.equal(told2, 0, '自分で止めたら知らせない'); assert.equal(b.ctx.resumes, 0, '自分で止めたら再開しない');
  b.resume(); assert.equal(b.held, false);
});

// スマホのスピーカー（400Hz より下がほぼ出ない）でもベースが聞こえる: 旋律との差が −14dB 以内（以前は −13〜−18.5dB で、低い曲ほど消えていた）
test('スマホのスピーカーでもベースが聞こえる（倍音で旋律の −14dB 以内）', async () => {
  const { phone, GROUPS } = await import('../tools/mix.js');
  const S = getSongs();
  for (const id of ['title', 'stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'boss', 'lastboss', 'ending']) {
    const d = phone(S[id], GROUPS.bass) - phone(S[id], GROUPS.lead);
    assert.ok(d >= -14, `${id} ${d.toFixed(1)}dB`);
  }
});

// タッチの方向の円: 遊びより外へ引いたら、どの向きでも何かの方向に入る（以前は浅い上下で 12% 抜けていた）。向きの分け方はスティックと同じ
test('タッチの方向の円は遊びの外ならどの向きにも入り、スティックと同じ角度で分ける', async () => {
  const { touchDir, stickDir } = await import('../shared/input.js');
  for (const r of [40, 60, 90]) {
    const dead = Math.max(8, r * 0.28);
    for (let d = dead * 1.05; d <= r * 1.2; d += 2) for (let a = 0; a < 360; a += 3) {
      const dx = Math.cos(a * Math.PI / 180) * d, dy = -Math.sin(a * Math.PI / 180) * d, o = touchDir(dx, dy, r);
      assert.ok(o.left || o.right || o.up || o.down, `r${r} d${d.toFixed(0)} ${a}°`);
    }
    const z = touchDir(dead * 0.9, 0, r); assert.ok(!z.left && !z.right && !z.up && !z.down, '遊びの中は中立');
  }
  assert.deepEqual(touchDir(50, -50 * Math.tan(25 * Math.PI / 180), 60), { left: false, right: true, up: false, down: false }, '右 25° 上は右だけ');
  assert.deepEqual(touchDir(40, 40, 60), stickDir(40 / 60, 40 / 60, 0.08), '斜めはスティックと同じ');
});

// 色覚の違い: ボスの予兆の 7 色は 1 型・2 型・3 型の見え方（tools/cvd.js の模擬）でも互いに ΔE 25 以上離れ、暗い夜の背景に対して 3:1 以上で光る
test('ボスの予兆の色は色覚の違いでも見分けられ、暗い背景で見える', async () => {
  const { closest, simulate } = await import('../tools/cvd.js');
  const { TELL_COL, BOSS_TELL } = await import('../shared/anim.js');
  for (const [kind, v] of Object.entries(closest(TELL_COL))) assert.ok(v.dE >= 25, `${kind}: ${v.pair.join('/')} の差 ${v.dE.toFixed(1)}`);
  const cols = new Set(Object.values(TELL_COL));
  for (const [st, c] of Object.entries(BOSS_TELL)) assert.ok(cols.has(c), `${st} の色は TELL_COL のどれか`);
  const lum = (c) => { const l = simulate(c, 'normal'); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; }, bg = lum([10, 12, 24]);
  for (const [k, c] of Object.entries(TELL_COL)) assert.ok((lum(c) + 0.05) / (bg + 0.05) >= 3, `${k} の明るさの比`);
});

// HUD の文字の大きさ: スマホの横画面（高さ 320〜390 CSS px）でも見出しが HUD_MIN_CSS（10 CSS px）以上、中央の枠と右の枠が重ならない幅で頭打ち。VR の板（cssPx なし）は従来の s
test('HUD はスマホの横画面でも読める大きさで、左右の枠と重ならない', async () => {
  const { UI, HUD_MIN_CSS, HUD_HALF } = await import('../shared/ui.js');
  const ui = new UI();
  for (const [w, h, dpr] of [[568, 320, 2], [667, 375, 2], [844, 390, 3], [1280, 720, 1], [1920, 1080, 1]]) {
    const rect = { x: 0, y: 0, w: w * dpr, h: h * dpr }, s = Math.min(rect.w / 1920, rect.h / 1080), reserveRight = 64 * dpr;
    const hs = ui.hudScale(rect, s, { cssPx: dpr, reserveRight });
    assert.ok(hs >= s, '小さくはしない');
    assert.ok(20 * hs / dpr >= HUD_MIN_CSS - 1e-9 || hs * HUD_HALF >= rect.w / 2 - reserveRight - 1e-6, `${w}×${h}: 見出し ${(20 * hs / dpr).toFixed(1)} CSS px`);
    assert.ok(hs * HUD_HALF <= Math.max(rect.w / 2 - reserveRight, s * HUD_HALF) + 1e-6, `${w}×${h}: 右の枠が中央の枠に重ならない`);
    if (w <= 844) assert.ok(20 * hs / dpr >= (w < 600 ? 9 : HUD_MIN_CSS) - 1e-9, `${w}×${h} の横画面は目安に届く（幅 568 はポーズボタンの分で 9.4）`);
  }
  assert.equal(ui.hudScale({ w: 1000, h: 500 }, 0.3, {}), 0.3, 'VR の板は従来どおり');
});

test('設定・ポーズ・ゲームオーバーの一覧はスマホでも項目が 13 CSS px 以上で、図のある画面とタイトルは変えない', async () => {
  const { UI, MENU_MIN_CSS } = await import('../shared/ui.js');
  const ui = new UI(), items = [{ label: 'a' }, { label: 'b' }];
  for (const [w, h, dpr] of [[568, 320, 2], [667, 375, 2], [844, 390, 3], [1024, 768, 2], [1280, 720, 1], [1920, 1080, 1]]) {
    const rect = { x: 0, y: 0, w: w * dpr, h: h * dpr }, s = Math.min(rect.w / 1920, rect.h / 1080);
    for (const screen of ['settings', 'paused', 'gameover']) {
      const ms = ui.menuScale({ screen, menu: { items } }, rect, s, { cssPx: dpr });
      assert.ok(ms >= s, '小さくはしない');
      assert.ok(30 * ms / dpr >= MENU_MIN_CSS - 1e-9, `${w}×${h} ${screen}: 項目 ${(30 * ms / dpr).toFixed(1)} CSS px`);
      assert.ok(ms * 900 <= Math.max(rect.w, s * 900) + 1e-6, `${w}×${h}: 枠が画面の幅に収まる`);
    }
    assert.equal(ui.menuScale({ screen: 'title', menu: { items } }, rect, s, { cssPx: dpr }), s, 'タイトルは従来どおり');
    assert.equal(ui.menuScale({ screen: 'settings', menu: { items: [{ label: 'k', art: 'controls', h: 300 }] } }, rect, s, { cssPx: dpr }), s, '操作説明の図は従来どおり（別に 1 枚ずつ大きくする）');
    assert.ok(ui.menuScale({ screen: 'settings', menu: { items: [{ label: 'k', art: 'keymap', h: 190 }, ...items] } }, rect, s, { cssPx: dpr }) * 30 / dpr >= MENU_MIN_CSS - 1e-9, '割り当ての図のある一覧も大きくする');
  }
  assert.equal(ui.menuScale({ screen: 'paused', menu: { items } }, { w: 1000, h: 500 }, 0.3, {}), 0.3, 'VR の板は従来どおり');
});

test('地図の数字・凡例はスマホでも 10 CSS px 以上で描き、描き終えたら文字の最小を元に戻す', async () => {
  const { UI, MAP_MIN_CSS } = await import('../shared/ui.js');
  const ui = new UI(); ui.minText = 0; let seen = 0;
  const dpr = 2, s = 640 / 1080;
  ui.withMin(MAP_MIN_CSS * dpr, () => { seen = ui.fs(12 * s); });
  assert.ok(seen / dpr >= MAP_MIN_CSS, `数字 ${(seen / dpr).toFixed(1)} CSS px`);
  assert.equal(ui.minText, 0, '元に戻る');
  ui.minText = 30; ui.withMin(MAP_MIN_CSS * dpr, () => { seen = ui.fs(12 * s); });
  assert.equal(seen, 30, 'VR の最小のほうが大きければそちら'); assert.equal(ui.minText, 30);
  assert.throws(() => ui.withMin(20, () => { throw new Error('x'); })); assert.equal(ui.minText, 30, '途中で失敗しても戻る');
});

test('縦持ちの HUD は 2 段にして、左右の枠だけを 1 段目の幅に収めて大きくする', async () => {
  const { UI, HUD_MIN_CSS, HUD_ROW } = await import('../shared/ui.js');
  const ui = new UI(); ui.portrait = true;
  for (const [w, h, dpr] of [[320, 568, 2], [375, 667, 2], [390, 844, 3], [768, 1024, 2]]) {
    const rect = { x: 0, y: 0, w: w * dpr, h: h * dpr }, s = Math.min(rect.w / 1080, rect.h / 1920), reserveRight = 64 * dpr;
    const hs = ui.hudScale(rect, s, { cssPx: dpr, reserveRight });
    assert.ok(hs >= s, '小さくはしない');
    assert.ok(hs * HUD_ROW <= Math.max(rect.w - reserveRight, s * HUD_ROW) + 1e-6, `${w}×${h}: 左右の枠がポーズボタンの手前に収まる`);
    assert.ok(20 * hs / dpr >= (w < 360 ? 8.5 : HUD_MIN_CSS) - 1e-9, `${w}×${h}: 見出し ${(20 * hs / dpr).toFixed(1)} CSS px（幅 320 はポーズボタンの分で 8.5）`);
  }
});

test('狭い横画面と縦持ちの操作説明は図を 1 枚ずつ大きく出し、←→ とタップでめくれる（広い横画面は 3 枚のまま）', async () => {
  const { UI, HOWTO_K, HOWTO_KP } = await import('../shared/ui.js');
  const ui = new UI(), app = { screen: 'howto' };
  for (const [w, h, dpr] of [[568, 320, 2], [667, 375, 2], [844, 390, 3], [1024, 768, 2]]) {
    const W = w * dpr, s = Math.min(W / 1920, h * dpr / 1080), pw = Math.min(W - 40 * s, 1240 * s);
    assert.equal(ui.howtoK(app, pw, s, { cssPx: dpr }), HOWTO_K, `${w}×${h} は 1 枚ずつ`);
    assert.ok(14 * s * HOWTO_K / dpr >= 7, `${w}×${h}: 図の中のいちばん小さい文字 ${(14 * s * HOWTO_K / dpr).toFixed(1)} CSS px`);
  }
  for (const [w, h] of [[1280, 720], [1920, 1080]]) { const s = Math.min(w / 1920, h / 1080), pw = Math.min(w - 40 * s, 1240 * s); assert.equal(ui.howtoK(app, pw, s, { cssPx: 1 }), 0, `${w}×${h} は 3 枚並べる`); }
  ui.portrait = true; assert.equal(ui.howtoK(app, 600, 0.3, { cssPx: 2 }), HOWTO_KP, '縦持ちも 1 枚ずつ（もっと大きく）'); assert.equal(ui.howtoK(app, 600, 0.3, {}), 0, '縦持ちでも VR の板は従来どおり'); ui.portrait = false;
  assert.equal(ui.howtoK({ screen: 'settings' }, 600, 0.3, { cssPx: 2 }), 0, '操作説明だけ');
  assert.equal(ui.howtoK(app, 600, 0.3, {}), 0, 'VR の板は従来どおり');
});

test('狭い横画面の操作説明は 4 枚目「きまり」に説明の行をまとめ、板に収まる大きさで折り返す', async () => {
  const { UI } = await import('../shared/ui.js');
  const ui = new UI(), got = [];
  let fz = 0; const ctx = { set font(f) { fz = parseFloat(f.split(' ')[1]); }, get font() { return ''; }, measureText: (t) => ({ width: [...t].length * fz }) };
  ui.text = (c, str, x, y, size) => got.push({ str, x, y, size });
  const lines = ['Quest 3: 左スティック 移動・右 A ジャンプ・右トリガー 攻撃・右 B ポーズ・メニューはレーザーとトリガー', '鎧を着ていれば 1 回は耐える。鎧が壊れた後に当たるとやられる。穴・水・溶岩は即死', '攻撃ボタン長押しで連射。武器は拾うと持ち替え（槍・短剣・斧・火炎）。ボスは攻撃の後の隙に 1.5 倍のダメージ', '高難度: 残機 3・180 秒・跳んだら向きを変えられない ／ 易しい: 残機 5・300 秒・中間地点が多い・空中で少し寄せられる'];
  const s = 0.5, w = 1000 * s, h = 226 * s; ui.howtoRules(ctx, lines, w, h, s);
  assert.equal(got.map((g) => g.str).join('').replace(/ /g, ''), lines.join('').replace(/ /g, ''), '文字を落とさない（折り返しの空白は除く）');
  assert.ok(got.every((g) => [...g.str].length * g.size <= w - 90 * s + 1e-6), '板の幅に収まる');
  assert.ok(got[0].y - got[0].size / 2 >= 0 && got.at(-1).y + got.at(-1).size / 2 <= h, '板の高さに収まる');
  const { HOWTO_K } = await import('../shared/ui.js');
  assert.ok(got[0].size * HOWTO_K >= 22 * s * 1.3, `図と同じ倍率で、元の説明の行（22）の 1.3 倍以上: ${(got[0].size * HOWTO_K / s).toFixed(0)}`);
  const app = { howtoPages: 4, howtoPage: 3, audio: { sfx() {} } };
  const adj = (d) => { const n = app.howtoPages || 3; app.howtoPage = ((app.howtoPage || 0) + d + n) % n; };
  adj(1); assert.equal(app.howtoPage, 0); adj(-1); assert.equal(app.howtoPage, 3);
});

test('メニューの案内の行と操作説明の頁の名前はスマホで 10 CSS px まで大きくし、画面の幅に収める', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../shared/ui.js', import.meta.url), 'utf8');
  const { HINT_MIN_CSS } = await import('../shared/ui.js');
  assert.equal(HINT_MIN_CSS, 10);
  assert.match(src, /hz = Math\.max\(hz, Math\.min\(HINT_MIN_CSS \* opt\.cssPx, fit, 34 \* s\)\)/, '案内の行は 10 CSS px・幅・下の余白の小さい方まで');
  assert.match(src, /    if \(opt\.cssPx\) \{ ctx\.font = `600/, 'VR の板（cssPx なし）は従来どおり（タイトルも 2026-12-10 から対象）');
  assert.match(src, /Math\.max\(26 \* s, Math\.min\(HINT_MIN_CSS \* opt\.cssPx, 34 \* s\)\)/, '頁の名前も 10 CSS px まで');
});

test('割り当ての図と一覧の説明の行はスマホで 10 CSS px 以上（図は withMin、説明の行は一覧を大きくした画面で 28）', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../shared/ui.js', import.meta.url), 'utf8');
  const { PAD_MIN_CSS, UI } = await import('../shared/ui.js');
  assert.equal(PAD_MIN_CSS, 10);
  assert.match(src, /it\.art === 'keymap'\) this\.withMin\(PAD_MIN_CSS \* \(opt\.cssPx \|\| 0\)/, 'キーボードの図も最小を上げる');
  assert.match(src, /const fi = \(this\.menuBig && app\.screen !== 'title' \? 28 : 22\) \* s/, '説明の行は大きくした一覧で 28');
  // 568×320・2 倍の画面: 一覧の倍率 ms で 28ms が 10 CSS px 以上になる
  const ui = new UI(), W = 1136, H = 640, s = Math.min(W / 1920, H / 1080);
  const ms = ui.menuScale({ screen: 'settings', menu: { items: [{ label: 'a' }] } }, { w: W, h: H }, s, { cssPx: 2 });
  assert.ok(28 * ms / 2 >= 10, `説明の行 ${(28 * ms / 2).toFixed(1)} CSS px`);
});

test('背の低い横画面の操作説明は、あいている高さの分だけ図をさらに大きくする（上限 HOWTO_KMAX）', async () => {
  const { UI, HOWTO_K, HOWTO_KMAX } = await import('../shared/ui.js');
  const ui = new UI(), app = { screen: 'howto' };
  for (const [w, h, dpr] of [[568, 320, 2], [667, 375, 2], [844, 390, 3]]) {
    const W = w * dpr, H = h * dpr, s = Math.min(W / 1920, H / 1080), pw = Math.min(W - 40 * s, 1240 * s);
    const k = ui.howtoK(app, pw, s, { cssPx: dpr }, H);
    assert.ok(k > HOWTO_K && k <= HOWTO_KMAX, `${w}×${h}: ${k.toFixed(2)}`);
    assert.ok(250 * s * k + 344 * s <= H + 1e-6, `${w}×${h}: 図が画面の高さに収まる`);
    assert.ok(14 * s * k / dpr >= 9.5, `${w}×${h}: 図の中のいちばん小さい文字 ${(14 * s * k / dpr).toFixed(1)} CSS px`);
  }
  assert.equal(ui.howtoK(app, 1000, 0.5, { cssPx: 2 }), HOWTO_K, '高さを渡さなければ従来の倍率');
});

test('操作説明の「戻る」はスマホで大きくし、幅の足りない画面の案内は短い言い方にする', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../shared/ui.js', import.meta.url), 'utf8');
  assert.match(src, /HF \? Math\.max\(30 \* s, Math\.min\(MENU_MIN_CSS \* opt\.cssPx, lh \* 0\.6\)\) : /, '1 枚ずつの操作説明の項目は 13 CSS px まで（行の高さの 0.6 まで）');
  assert.match(src, /if \(fit < HINT_MIN_CSS \* opt\.cssPx\) \{ const sh = /, '収まらないときは短い案内');
  const { HOWTO_KP } = await import('../shared/ui.js'); assert.equal(HOWTO_KP, 2.45);
});

test('図鑑の文字はスマホで 10 CSS px 以上（withMin）、図の見出しは大きくしたら 1 行にまとめる', async () => {
  const fs = await import('node:fs'), src = fs.readFileSync(new URL('../shared/ui.js', import.meta.url), 'utf8'), r2 = fs.readFileSync(new URL('../play2d/render.js', import.meta.url), 'utf8');
  const { ZUKAN_MIN_CSS } = await import('../shared/ui.js'); assert.equal(ZUKAN_MIN_CSS, 10);
  assert.match(src, /this\.withMin\(ZUKAN_MIN_CSS \* \(opt\.cssPx \|\| 0\), \(\) => this\.zukan\(/);
  assert.match(src, /const wrap = \(str, yy, size, color, maxLines\) => \{ size = this\.fs\(size\);/, '折り返す説明も最小に合わせて測る');
  assert.match(src, /app\.drawZukanTell\(ctx, [^;]*this\.fs\(18 \* s\)\)/, '図の見出しの大きさを渡す');
  assert.match(r2, /const big = !!labPx && labPx > 18 \* s \* 1\.05;/);
  const { UI } = await import('../shared/ui.js'); const ui = new UI(); let seen = -1;
  ui.withMin(20, () => { seen = ui.fs(5); }); assert.equal(seen, 20); assert.equal(ui.fs(5), 5, '終わったら戻る');
});

test('タイトルの文字はスマホで 10 CSS px まで大きくし、案内は幅に収める', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../shared/ui.js', import.meta.url), 'utf8');
  const { TITLE_MIN_CSS } = await import('../shared/ui.js'); assert.equal(TITLE_MIN_CSS, 10);
  assert.match(src, /m = \(px\) => \(opt\.cssPx \? Math\.max\(px, Math\.min\(TITLE_MIN_CSS \* opt\.cssPx, px \* 1\.8\)\) : px\)/, 'cssPx の無い VR の板は従来どおり');
  for (const k of ['CREDIT, W / 2, fy - 6 * s, m(30 * s)', 'REFERENCE, W / 2, fy + 32 * s, m(24 * s)']) assert.ok(src.includes(k), k);
  assert.match(src, /\(app\.screen === 'zukan' \|\| isTitle\) && opt\.cssPx/, 'タイトルの項目も');
  assert.match(src, /    if \(opt\.cssPx\) \{ ctx\.font = `600 \$\{hz\}px/, '案内の行はタイトルでも幅に収める');
});

// 耳の代わりの測定（2026-12-12 の方法の切り替え）: ボスの合図の音どうしが聞き分けられる。音色の形（18 帯）・時間の形・長さの違い（tools/mix.js の cueDistance）が
// どの組でも 5.5 以上（直す前は 叩きつけと薙ぎ払い 3.8・突進と急降下 4.9）
test('ボスの合図の音は種類どうしで聞き分けられる（音色・時間の形・長さの違いがどの組でも 5.5 以上）', async () => {
  const { cueDistance } = await import('../tools/mix.js');
  const cues = [...new Set(Object.values(BOSS_CUE))];
  let worst = { d: Infinity };
  for (let i = 0; i < cues.length; i++) for (let j = i + 1; j < cues.length; j++) { const r = cueDistance(cues[i], cues[j]); if (r.d < worst.d) worst = { ...r, a: cues[i], b: cues[j] }; }
  assert.ok(worst.d >= 5.5, `いちばん近い組 ${worst.a}・${worst.b} ${worst.d.toFixed(1)}`);
});
test('よく鳴る効果音は鋭すぎず粗すぎない（投げ・命中・足音・かすめ: 鋭さ 3.0 acum 以下・粗さ 25 以下）', async () => {
  const { sharpRough } = await import('../tools/mix.js');
  const ids = new Set(['whoosh', 'throwLance', 'throwDagger', 'throwAxe', 'throwTorch', ...Object.values(HIT_SFX).flat().filter((id) => id !== 'clinkSq'), ...AUDIO_EVENTS.graze.sfx,
    'step', 'stepArmor', 'stepStone', 'stepStoneArmor', 'stepWood', 'stepWoodArmor', 'land', 'landStone', 'landWood']);
  for (const id of ids) { const { sharp, rough } = sharpRough(id); assert.ok(sharp <= 3.0, `${id} 鋭さ ${sharp.toFixed(2)}`); assert.ok(rough <= 25, `${id} 粗さ ${rough.toFixed(1)}`); }
});
test('旋律は 1 オクターブを越えて跳ばず（ループのつなぎ目も）、跳躍は 2 割以下', async () => {
  const { melodyShape } = await import('../tools/mix.js');
  for (const id of ['title', 'stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'boss', 'lastboss', 'ending', 'start', 'clear', 'death', 'gameover']) {
    const m = melodyShape(id); if (!m) continue;
    assert.ok(m.maxJump <= 12, `${id} 最大の跳び ${m.maxJump} 半音`); assert.ok(m.leap <= 0.2, `${id} 跳躍 ${(m.leap * 100).toFixed(0)}%`);
  }
});
