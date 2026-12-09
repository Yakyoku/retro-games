// 表情の混ぜ方（描画から切り離した純粋な計算。tools/e2e/motion-measure.mjs で毎フレーム記録して確かめる）
// 目と眉が先に動き、口は 0.05 秒遅れて追う（顔のパーツごとの時間差）。どちらも 0.2 秒かけて混ぜ、やられ（hurt）は目と眉だけ即座に。
export const EXPR_K = { blend: 0.2, mouthLag: 0.05, keys: ['normal', 'surprise', 'hurt', 'smile'] };

export class ExprBlend {
  constructor() { this.t = 0; this.hist = []; this.upper = { normal: 1, surprise: 0, hurt: 0, smile: 0 }; this.mouth = { ...this.upper }; }
  update(expr, dt) {
    if (!(dt > 0)) return this;
    this.t += dt; this.hist.push([this.t, expr]);
    while (this.hist.length > 1 && this.hist[1][0] <= this.t - EXPR_K.mouthLag + 1e-6) this.hist.shift();
    const mouthT = this.hist[0][0] <= this.t - EXPR_K.mouthLag + 1e-6 ? this.hist[0][1] : null; // 0.05 秒前の表情（まだ無ければ今の口のまま）
    const step = (W, target, k) => { for (const key of EXPR_K.keys) { const d = (key === target ? 1 : 0) - W[key]; W[key] += Math.max(-k, Math.min(k, d)); } };
    step(this.upper, expr, expr === 'hurt' ? 1 : Math.min(1, dt / EXPR_K.blend));
    if (mouthT) step(this.mouth, mouthT, Math.min(1, dt / EXPR_K.blend));
    return this;
  }
  get value() { return { upper: { ...this.upper }, mouth: { ...this.mouth } }; }
}
