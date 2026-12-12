// 「動き」26 足音・効果音と動きのタイミング: 耳の代わりに「実際の遊びの音の中で足音が埋もれずに聞こえるか」を数える。
// 全 7 面を自動操縦（2D、無敵）で頭からボス直前まで進め、ゲームが出した音の合図と曲の切り替えを app.js と同じ形でモダン音源に渡し、
// ①全部の音 ②足音（walker_land）だけ鳴らさない音 の 2 本を書き出す（効果音のゆらぎは音ごとの番号で決まるので、ほかの音は同じに鳴る）。
// 足音として聞こえる分 = ① − ②（声の取り合いで消えた分も反映される）。着地から 0〜60ms の窓で、1/3 オクターブ帯ごとに
// 足音の量と「それ以外の音（曲・ほかの効果音）」の量を比べ、足音がそれ以外を上回る帯（信号対マスカー比 SMR ≥ 0dB）が 1 つでもあれば「聞こえる」とする。
// 使い方: node tests/footstepmask.mjs [出力 json]
import { Game } from '../shared/game.js';
import { botInput } from '../shared/bot.js';
import { ModernSynth } from '../shared/audio/modern.js';
import { fft } from '../tools/audio-metrics.js';
import { VIEW_W } from '../shared/config.js';
import fs from 'fs';
const SR = 48000, SPT = SR / 60, OUT = process.argv[2];
const panOf = (g, x) => (typeof x === 'number' ? Math.max(-0.5, Math.min(0.5, (x - g.camX) / VIEW_W - 0.5)) : 0);
function play(stage, mode) {   // mode: 'bot'＝自動操縦（撃って倒す）、'weave'＝上下に揺れながら撃ち続ける（足音の多い・音の混んだ場面）
  const g = new Game({ variant: '2d', stage, invincible: true, difficulty: 'normal', lives: 99, mode: 'practice', seed: 31 + stage });
  const calls = [];   // [tick, kind, args]
  let t = 0;
  while (!g.boss && t < 60 * 150) {
    g.tick(mode === 'bot' ? botInput(g) : { my: Math.sin(t / 50) * 0.5, fire: true }); t++;
    const last = { x: undefined, size: 's' };
    for (const ev of g.drainEvents()) {
      if (ev.t === 'explode') { last.x = ev.x; last.size = ev.size; }
      else if (ev.t === 'music') calls.push([t, 'music', ev.id]);
      else if (ev.t === 'gauge') calls.push([t, 'sfx', 'capsule', { step: ev.sel, pan: panOf(g, g.player.x) }]);
      else if (ev.t === 'powerup' && ev.item !== 'SHIELD') calls.push([t, 'sfx', 'powerup_' + String(ev.item).toLowerCase(), { pan: panOf(g, g.player.x) }]);
      else if (ev.t === 'sfx') {
        let n = ev.n, x = ev.x;
        if (n === 'capsule' || n === 'powerup' || n === 'shield_hit') continue;
        if (x === undefined) {
          if (n === 'explode_s' || n === 'explode_m' || n === 'part_destroyed' || n === 'cell_pop') { x = last.x; if (n === 'explode_m' && last.size === 'l') n = 'explode_l'; }
          else if (['shot', 'double', 'laser', 'missile', 'player_die', 'shield_on', 'deny'].includes(n)) x = g.player.x;
        }
        calls.push([t, 'sfx', n, { pan: panOf(g, x) }]);
      }
    }
  }
  return { ticks: t, calls };
}
function render(ticks, calls, skip) {
  const sy = new ModernSynth(SR); const n = ticks * SPT + SR, L = new Float32Array(n), R = new Float32Array(n);
  let ci = 0; const steps = [];
  for (let tk = 0; tk <= ticks; tk++) {
    for (; ci < calls.length && calls[ci][0] === tk; ci++) {
      const [, k, a, o] = calls[ci];
      if (k === 'music') { if (/^stage/.test(a)) sy.playMusic(a, { restart: true, lead: true, fade: 0.25 }); else if (a) sy.playMusic(a, { fade: 0.3 }); }
      else if (a === 'walker_land') { steps.push(tk * SPT); if (!skip) sy.sfx(a, o); }
      else sy.sfx(a, o);
    }
    for (let p = 0; p < SPT; p += 128) sy.renderStereo(L, R, tk * SPT + p, Math.min(128, SPT - p));
  }
  return { L, R, steps };
}
const N = 4096, WIN = Math.round(0.06 * SR);
const hann = Float32Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (WIN - 1)));
const CENT = []; for (let f = 50; f < 16000; f *= 2 ** (1 / 3)) CENT.push(f);
function bandE(x, y, at) {   // 左右を足した窓の 1/3 オクターブ帯の量
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < WIN; i++) re[i] = ((x[at + i] || 0) + (y[at + i] || 0)) * 0.5 * hann[i];
  fft(re, im);
  return CENT.map((c) => { const a = Math.floor(c * 2 ** (-1 / 6) * N / SR), b = Math.ceil(c * 2 ** (1 / 6) * N / SR); let s = 0; for (let k = a; k < b; k++) s += re[k] * re[k] + im[k] * im[k]; return s + 1e-12; });
}
const res = { rule: 'SMR ≥ 0dB の 1/3 オクターブ帯が 1 つ以上で「聞こえる」。窓は着地から 60ms', modes: {} };
for (const mode of ['bot', 'weave']) {
let all = [], audible = 0; const R0 = res.modes[mode] = { stages: {} };
for (let st = 1; st <= 7; st++) {
  const { ticks, calls } = play(st, mode);
  const A = render(ticks, calls, false), B = render(ticks, calls, true);
  const dL = A.L.map((v, i) => v - B.L[i]), dR = A.R.map((v, i) => v - B.R[i]);
  const smr = A.steps.map((at) => { const s = bandE(dL, dR, at), m = bandE(B.L, B.R, at); let best = -99, bf = 0; s.forEach((v, i) => { const d = 10 * Math.log10(v / m[i]); if (d > best) { best = d; bf = CENT[i]; } }); return { db: best, hz: bf }; });
  smr.forEach((x, i) => { if (x.db >= 0) return; const tk = A.steps[i] / SPT; x.tick = tk; { const s = bandE(dL, dR, A.steps[i]), m = bandE(B.L, B.R, A.steps[i]); x.prof = CENT.map((c, j) => [Math.round(c), +(10 * Math.log10(s[j])).toFixed(0), +(10 * Math.log10(m[j])).toFixed(0)]); }
    x.near = calls.filter((c) => c[1] === 'sfx' && c[2] !== 'walker_land' && c[0] >= tk - 20 && c[0] <= tk + 3).map((c) => c[2]);
    let e = 0; for (let k = 0; k < WIN; k++) e += dL[A.steps[i] + k] ** 2; x.stepRms = +(10 * Math.log10(e / WIN + 1e-12)).toFixed(1); });
  const ok = smr.filter((x) => x.db >= 0).length;
  R0.stages[st + '_buried'] = smr.filter((x) => x.db < 0); audible += ok; all.push(...smr.map((x) => x.db));
  const s = smr.map((x) => x.db).sort((a, b) => a - b);
  R0.stages[st] = { steps: smr.length, audible: ok, minDb: s.length ? +s[0].toFixed(1) : null, medDb: s.length ? +s[s.length >> 1].toFixed(1) : null, bestBandHzMed: smr.length ? Math.round(smr.map((x) => x.hz).sort((a, b) => a - b)[smr.length >> 1]) : null };
  console.log(`${mode} 第 ${st} 面: 足音 ${smr.length} 回、聞こえる ${ok} 回、SMR 最小 ${R0.stages[st].minDb}dB・中央 ${R0.stages[st].medDb}dB（いちばん抜ける帯の中央 ${R0.stages[st].bestBandHzMed}Hz）`);
}
all.sort((a, b) => a - b);
R0.total = { steps: all.length, audible, rate: +(audible / Math.max(1, all.length)).toFixed(3), minDb: +all[0].toFixed(1), p10Db: +all[Math.floor(all.length * 0.1)].toFixed(1), medDb: +all[all.length >> 1].toFixed(1) };
console.log(mode, '合計', JSON.stringify(R0.total));
}
if (OUT) fs.writeFileSync(OUT, JSON.stringify(res, null, 1) + '\n');
