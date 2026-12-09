// 音楽・効果音（自走 168）: 実際の遊びの最中の「曲と効果音の混ざり方」を測る。node tools/mixdense.mjs（作品フォルダで、約 1 分）
// 各面を無敵の自動操作（溜め撃ち＋連射、sfxvoices と同じ）で 120 秒流し、同じ時間軸で「曲＋効果音」と「曲だけ」を合成する。
// 0.4 秒の窓ごとに RMS の差（効果音でどれだけ大きくなったか）を出す。差が大きい窓が続くと曲が聞こえず、聞き疲れの元になる。
// ほかに: 出力の |x| > 0.9（softclip が強く潰す所）の割合、1 秒あたりの効果音の数の最大、窓の差を一番大きくした効果音
import { FMSynth } from '../shared/audio/fm-core.js';
import { PATCHES } from '../shared/audio/patches.js';
import { makeSamples } from '../shared/audio/pcm.js';
import { getSongs } from '../shared/audio/songs.js';
import { SFX } from '../shared/audio/sfx.js';
import { createGame, step } from '../shared/game-core.js';
const SR = 48000, songs = getSongs(), samples = makeSamples();
const db = (x) => (x > 1e-9 ? 10 * Math.log10(x) : -90);
function synth() { const sy = new FMSynth(SR); sy.setPatches(PATCHES); sy.setSamples(samples); sy.musicVol = 0.8; sy.sfxVol = 0.9; return sy; }
export function measure(stages = [0, 1, 2, 3], sec = 120, opt = {}) {
  const out = [];
  for (const st of stages) {
    const A = synth(), B = synth(); const song = songs['stage' + (st + 1)]; A.playSong(song); B.playSong(song);
    const s = createGame({ stage: st, seed: 1234 + st, invincible: true });
    const N = 800, aL = new Float32Array(N), aR = new Float32Array(N), bL = new Float32Array(N), bR = new Float32Array(N);
    const win = Math.round(SR * 0.4); let ea = 0, eb = 0, n = 0, hot = 0, tot = 0; const wins = []; let ids = {}; const perSec = []; let secCnt = 0, secN = 0;
    for (let t = 0; t < sec * 60 && s.mode !== 'clear'; t++) {
      const c = t % 150;
      step(s, { x: 0.3 * Math.sin(t / 90), y: Math.sin(t / 70), fire: c < 70, rapid: c >= 80, pod: t % 420 === 0 });
      let k = 0;
      for (const ev of s.events) if (ev.t === 'sfx' && SFX[ev.id]) { if (k++ < 10) { A.playSfx(SFX[ev.id], null, ev.tr || 0); ids[ev.id] = (ids[ev.id] || 0) + 1; secCnt++; } if (ev.id === 'death') A.playSfx(SFX.deathFm); }
      s.events.length = 0; A.render(aL, aR, N); B.render(bL, bR, N);
      for (let i = 0; i < N; i++) {
        const a = aL[i] * aL[i] + aR[i] * aR[i], b = bL[i] * bL[i] + bR[i] * bR[i]; ea += a; eb += b; n++; tot += 2;
        if (Math.abs(aL[i]) > 0.9) hot++; if (Math.abs(aR[i]) > 0.9) hot++;
        if (n === win) { wins.push({ d: db(ea / n) - db(eb / n), a: db(ea / n / 2), ids }); ea = eb = n = 0; ids = {}; }
      }
      if (++secN === 60) { perSec.push(secCnt); secCnt = secN = 0; }
    }
    const ds = wins.map((w) => w.d).sort((x, y) => x - y), q = (p) => ds[Math.min(ds.length - 1, Math.floor(ds.length * p))];
    const top = wins.slice().sort((x, y) => y.d - x.d).slice(0, 5).map((w) => `${w.d.toFixed(1)}dB ${Object.entries(w.ids).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([i, c]) => i + '×' + c).join(',')}`);
    // 6 dB 以上の窓が何個続いたか（最長）
    let run = 0, maxRun = 0; for (const w of wins) { run = w.d >= 6 ? run + 1 : 0; maxRun = Math.max(maxRun, run); }
    out.push({ stage: st + 1, med: q(0.5), p90: q(0.9), max: ds[ds.length - 1], over6: wins.filter((w) => w.d >= 6).length / wins.length, maxRun6s: maxRun * 0.4, hotPct: (hot / tot) * 100, maxPerSec: Math.max(...perSec), loudMax: Math.max(...wins.map((w) => w.a)), top });
  }
  return out;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  for (const r of measure()) { const { top, ...o } = r; console.log(JSON.stringify(o, (k, v) => typeof v === 'number' ? Math.round(v * 100) / 100 : v)); console.log('   大きい窓: ' + top.join(' | ')); }
}
