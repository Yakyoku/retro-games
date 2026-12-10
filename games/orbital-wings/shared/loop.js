// 固定ステップの駆動（描画 FPS に関係なく 1 秒 60 tick）。
// タブ復帰などの巨大な経過時間は maxCatchUp tick までしか処理しない（一気に進めない）。
import { TICK } from './config.js';

export class FixedStep {
  constructor({ maxCatchUp = 5 } = {}) { this.acc = 0; this.maxCatchUp = maxCatchUp; this.last = null; this.alpha = 0; }
  reset() { this.acc = 0; this.last = null; }
  // now: 秒。step() を必要な回数呼び、補間係数 alpha（0..1）を返す
  advance(now, step, paused = false) {
    if (this.last === null) { this.last = now; return this.alpha = 0; }
    let dt = now - this.last; this.last = now;
    if (dt < 0) dt = 0;
    if (paused) { this.acc = 0; return this.alpha = 0; }
    this.acc += Math.min(dt, TICK * this.maxCatchUp);
    let n = 0;
    while (this.acc >= TICK - 1e-9 && n < this.maxCatchUp) { step(); this.acc -= TICK; n++; }
    if (n >= this.maxCatchUp) this.acc = Math.min(this.acc, TICK);
    return this.alpha = Math.max(0, Math.min(1, this.acc / TICK));
  }
}

// 見た目の動き（ばね・待機・表情など）の経過時間（2026-12-10）: ふだんは描画の実時間だが、
// ゲームが遅くなった時（1 フレームに進める tick の上限に当たった時）は、ゲームの時間の進み（tick ＋ 補間）に合わせる。
// ゲームが止まっている時（一時停止・タイトルの演出）は実時間のまま（待機の動きを止めない）
export function animDt(st, g, alpha, realDt) {
  if (!g) return realDt;
  const gp = (g.tickN || 0) + (alpha || 0), gd = st.gp === undefined ? realDt : (gp - st.gp) * TICK; st.gp = gp;
  return gd > 1e-6 ? Math.min(realDt, gd) : realDt;
}
