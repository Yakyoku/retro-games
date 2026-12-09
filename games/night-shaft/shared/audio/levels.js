// 効果音の大きさの測定（耳ではなく数値でそろえるため）。
// 「短時間ラウドネス」= 低域（約 100Hz 以下）を一次の高域通過で弱め、高域（約 2kHz 以上）を少し持ち上げた信号の
// 50ms 窓 RMS の最大値（dBFS）。ITU-R BS.1770 の K 特性を簡略化したもので、厳密な LUFS ではない。
export const SR_LEVELS = 48000;
export function loudness(L, R, sr = SR_LEVELS) {
  const a = Math.exp(-2 * Math.PI * 100 / sr); // 高域通過（100Hz）
  const b = Math.exp(-2 * Math.PI * 2000 / sr); // 2kHz 付近の持ち上げ（低域通過との差分で +約 4dB）
  const win = Math.max(1, Math.round(sr * 0.05));
  const n = L.length; const e = new Float32Array(n);
  let peak = 0;
  for (const X of [L, R]) {
    let px = 0, hp = 0, lp = 0;
    for (let i = 0; i < n; i++) {
      const x = X[i]; peak = Math.max(peak, Math.abs(x));
      hp = a * (hp + x - px); px = x;
      lp = (1 - b) * hp + b * lp;
      const y = hp + 0.6 * (hp - lp);
      e[i] += y * y * 0.5;
    }
  }
  let acc = 0, best = 0;
  for (let i = 0; i < n; i++) { acc += e[i]; if (i >= win) acc -= e[i - win]; if (i >= win - 1 || i === n - 1) best = Math.max(best, acc / Math.min(win, i + 1)); }
  const db = (v) => 10 * Math.log10(Math.max(v, 1e-12));
  return { st: db(best), peak: 20 * Math.log10(Math.max(peak, 1e-9)) };
}

// 役割ごとの目標（短時間ラウドネス dBFS）。主役の手応え ＞ 危険の知らせ ＞ 合図 ＝ 操作音 ＞ 動作の音 ＞ 細部。
const ROLE = {
  main: -11, threat: -13, warn: -15, cue: -15, ui: -18, action: -18, detail: -22, step: -26,
};
export const SFX_ROLE = {
  shot: 'main', hit: 'main', kick: 'main', crush: 'main', lightCrash: 'main',
  eshot: 'threat', windup: 'warn', bossAlarm: 'warn', bossHit: 'main',
  carWarn: 'cue', call: 'cue', carStop: 'cue', doorWarn: 'cue', needDocs: 'cue', combo: 'cue', docGrab: 'cue', spot: 'cue', bulletCover: 'cue', lightHit: 'cue', carLimit: 'cue',
  jump: 'action', land: 'action', kickSwing: 'action', dodge: 'action', bodyfall: 'action', whizz: 'action', nearMiss: 'action', doorOpen: 'action', doorEnter: 'action', carStart: 'action',
  shell: 'detail', carPass: 'detail',
  uiMove: 'ui', uiOk: 'ui', uiBack: 'ui',
  step0: 'step', step1: 'step', step2: 'step', step3: 'step', stepC0: 'step', stepC1: 'step', stepM0: 'step', stepM1: 'step', stepK0: 'step', stepK1: 'step', stepH0: 'step', stepH1: 'step', stepL0: 'step', stepL1: 'step', stepR0: 'step',
};
export const PEAK_CEIL_DB = -1;
export function sfxTarget(name) { return ROLE[SFX_ROLE[name]] ?? -18; }
// 目標に合わせる倍率（ピークが -1dBFS を超えない範囲で）
export function levelGain(name, L, R, sr) {
  const m = loudness(L, R, sr);
  let g = sfxTarget(name) - m.st;
  g = Math.min(g, PEAK_CEIL_DB - m.peak);
  return { gain: Math.pow(10, g / 20), capped: sfxTarget(name) - m.st > PEAK_CEIL_DB - m.peak, before: m.st };
}
export function applyLevel(name, LR, sr) {
  const [L, R] = LR; const { gain } = levelGain(name, L, R, sr);
  for (let i = 0; i < L.length; i++) { L[i] *= gain; R[i] *= gain; }
  return LR;
}
