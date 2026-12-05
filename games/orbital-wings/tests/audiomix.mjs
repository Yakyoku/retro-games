// モダン音源: ①曲の切り替え（道中→ボス→クリア）の継ぎ目に「無音の穴」や「プチッという段差」が無いか ②効果音が最大に重なった時の音量とピーク を数値で測る
// 使い方: node tests/audiomix.mjs
import { ModernSynth } from '../shared/audio/modern.js';
import { loudness, truePeak, maxStep } from '../tools/audio-metrics.js';
const SR = 48000, sec = (s) => Math.round(s * SR);
function run(steps) {   // steps: [秒, その時刻にする操作]。戻り値は全体の L/R
  const sy = new ModernSynth(SR); const total = sec(steps.at(-1)[0]); const L = new Float32Array(total), R = new Float32Array(total); let pos = 0;
  for (const [t, fn] of steps) { const to = sec(t); for (; pos < to; pos += 128) sy.renderStereo(L, R, pos, Math.min(128, to - pos)); pos = to; fn?.(sy); }
  return { L, R };
}
const rmsDb = (x, a, b) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return 10 * Math.log10(s / (b - a) + 1e-12); };
function seam(name, L, t0) {   // 切り替え時刻 t0 の前後: 20ms ごとの音量の最小値（穴）と、標本間の最大の段差（プチ音）
  const a = sec(t0 - 0.05), b = sec(t0 + 1.5); let lo = 0, loAt = 0; for (let i = a; i < b; i += sec(0.02)) { const v = rmsDb(L, i, i + sec(0.02)); if (v < lo) { lo = v; loAt = i; } }
  const ref = rmsDb(L, sec(t0 - 2), sec(t0)), st = maxStep(L, a, b), stRef = maxStep(L, sec(t0 - 4), sec(t0));
  console.log(`${name}: 直前 2 秒の音量 ${ref.toFixed(1)}dB ／ 切り替え後 1.5 秒の最小（20ms）${lo.toFixed(1)}dB（${((loAt / SR - t0) * 1000).toFixed(0)}ms 後、差 ${(lo - ref).toFixed(1)}dB）／ 最大の段差 ${st.step.toFixed(3)}（切り替え前の通常時 ${stRef.step.toFixed(3)}）`);
  return { hole: lo - ref, step: st.step, stepRef: stRef.step };
}
const out = {};
for (const st of ['stage1', 'stage4', 'stage7']) {
  const boss = st === 'stage7' ? 'final' : 'boss';
  const { L } = run([[0, (s) => s.playMusic(st, { restart: true })], [10, (s) => { s.sfx('boss_enter'); s.sfx('stinger'); s.playMusic(boss, { fade: 0.15 }); }], [14, null]]);
  out[st + '→' + boss] = seam(`${st} → ${boss}`, L, 10);
}
// 効果音の重なり: ボス曲＋毎フレーム近く鳴らし続ける（実際の最悪に近い）
const LOUD = ['explode_l', 'explode_m', 'laser', 'missile', 'enemy_hit', 'boss_explode', 'player_die', 'capsule', 'shield_hit'];
for (const [name, vol] of [['既定の音量', null], ['すべて最大', { master: 1, bgm: 1, sfx: 1 }]]) {
  const mk = (withSfx) => { const sy = new ModernSynth(SR); if (vol) sy.setVolumes(vol); sy.playMusic('boss'); sy.setIntensity(2); const n = sec(12), L = new Float32Array(n), R = new Float32Array(n); let f = 0;
    for (let pos = 0; pos < n; pos += 800, f++) { if (withSfx && pos > sec(2)) { sy.sfx('shot'); if (f % 2 === 0) sy.sfx(LOUD[(f >> 1) % LOUD.length], { pan: ((f % 5) - 2) / 4 }); if (f % 3 === 0) sy.sfx('explode_s'); } sy.renderStereo(L, R, pos, Math.min(800, n - pos)); }
    return { L: L.subarray(sec(2)), R: R.subarray(sec(2)) }; };
  const a = mk(false), b = mk(true); const la = loudness(a.L, a.R, SR), lb = loudness(b.L, b.R, SR), pk = Math.max(truePeak(b.L), truePeak(b.R));
  const num = (v) => (typeof v === 'number' ? v : v.lufs ?? v.integrated ?? v.I);
  console.log(`効果音の重なり（${name}）: 曲だけ ${num(la).toFixed(1)} LUFS → 効果音を重ね続けて ${num(lb).toFixed(1)} LUFS（差 ${(num(lb) - num(la)).toFixed(1)}）／ トゥルーピーク ${(typeof pk === 'number' ? pk : pk.peak ?? pk.tp).toFixed(3)}`);
}

// ③ 実際のゲームの流れ（道中の終わり → 警告 → ボス → 撃破 → クリア）を音にして、完全な無音（-50dB 未満）が続く長さを測る
{
  const { Game } = await import('../shared/game.js'); const { botInput } = await import('../shared/bot.js');
  for (const stage of [1, 7]) {
    const g = new Game({ stage, invincible: true, mode: 'practice', seed: 5 }); g.debugFullPower(); g.drainEvents();
    const sy = new ModernSynth(SR); sy.playMusic('stage' + stage, { restart: true }); const chunks = []; const marks = {}; let n = 0, skipped = false;
    while (n < 60 * 240 && !(g.state === 'stageclear' && g.clearTimer > 200) && !g.over) {
      if (!skipped && n === 300) { g.debugSkipToBoss(); skipped = true; g.drainEvents(); }
      g.tick(botInput(g)); n++;
      for (const ev of g.drainEvents()) {
        if (ev.t === 'sfx') sy.sfx(ev.n);
        else if (ev.t === 'explode') sy.sfx(ev.size === 'l' ? 'explode_l' : ev.size === 'm' ? 'explode_m' : 'explode_s');
        else if (ev.t === 'music') { const id = ev.id; if (!id) { sy.stopMusic({ fade: 0.7 }); marks[marks.stop1 === undefined ? 'stop1' : 'stop2'] = n; } else if (id === 'boss' || id === 'final') { sy.sfx('boss_enter'); sy.sfx('stinger'); sy.playMusic(id, { fade: 0.15 }); marks.boss = n; } else if (/^stage/.test(id)) { /* そのまま */ } else { sy.playMusic(id, { fade: 0.3 }); marks.clear = n; } }
      }
      const L = new Float32Array(800), R = new Float32Array(800); sy.renderStereo(L, R); chunks.push(L);
    }
    const all = new Float32Array(chunks.length * 800); chunks.forEach((c, i) => all.set(c, i * 800));
    const quiet = (a, b) => { let run = 0, worst = 0, minDb = 0; for (let i = a * 800; i + 960 <= b * 800; i += 960) { const v = rmsDb(all, i, i + 960); if (v < minDb) minDb = v; if (v < -50) { run += 20; if (run > worst) worst = run; } else run = 0; } return { worst, minDb }; };
    const q1 = quiet(marks.stop1, marks.boss + 60), q2 = quiet(marks.stop2, marks.clear + 60);
    console.log(`第 ${stage} 面の実際の流れ: 警告〜ボス曲開始 ${((marks.boss - marks.stop1) / 60).toFixed(1)} 秒の間、無音（-50dB 未満）の最長 ${q1.worst}ms・最小 ${q1.minDb.toFixed(1)}dB ／ 撃破〜クリア曲 ${((marks.clear - marks.stop2) / 60).toFixed(1)} 秒の間、無音の最長 ${q2.worst}ms・最小 ${q2.minDb.toFixed(1)}dB`);
  }
}
