// 相棒 BIT の動き（描画から切り離した純粋な計算。tools/e2e/motion-measure.mjs で毎フレーム記録して確かめる）
// 本体は臨界減衰のばねで主人公の肩の後ろへ遅れて付き、速さで傾く。
// 目（レンズ）は案内の向きへ「少し行き過ぎて戻る」ばね（減衰比 0.55）で振り向き、本体も向き変えのときに
// 遅れて体ごと回る（turn: -1..1、0 で正面）。1/120 秒の小刻みで進め、フレームレートが違っても同じ動きにする。
export const BUDDY_K = { follow: 9, followDead: 3, lensW: 16, lensZ: 0.55, turnW: 9, turnZ: 0.7, sub: 1 / 120 };

export class BuddyMotion {
  constructor(p) { this.reset(p); }
  reset(p) { const f = p.face || 1; Object.assign(this, { x: p.x - f * 0.45, y: p.y + 1.98, vx: 0, vy: 0, lx: 0, ly: 0, lvx: 0, lvy: 0, turn: f, tv: 0 }); }
  // gx, gy: 案内の向き（-1, 0, 1）。dead: やられて落ちる
  update(p, dt, t, { dead = false, gx = 0, gy = 0 } = {}) {
    const face = p.face || 1;
    const tx = p.x - face * 0.45, ty = dead ? p.y + 0.35 : p.y + 1.98 + Math.sin(t * 2.6) * 0.07;
    const k = dead ? BUDDY_K.followDead : BUDDY_K.follow;
    const lxT = dead ? 0 : gx, lyT = dead ? -0.3 : gy, turnT = dead ? this.turn : face;
    for (let left = dt; left > 1e-9; left -= BUDDY_K.sub) {
      const h = Math.min(BUDDY_K.sub, left);
      this.vx += ((tx - this.x) * k * k - this.vx * 2 * k) * h; this.vy += ((ty - this.y) * k * k - this.vy * 2 * k) * h;
      this.x += this.vx * h; this.y += this.vy * h;
      const w = BUDDY_K.lensW, z = BUDDY_K.lensZ;
      this.lvx += ((lxT - this.lx) * w * w - this.lvx * 2 * z * w) * h; this.lvy += ((lyT - this.ly) * w * w - this.lvy * 2 * z * w) * h;
      this.lx += this.lvx * h; this.ly += this.lvy * h;
      const tw = BUDDY_K.turnW, tz = BUDDY_K.turnZ;
      this.tv += ((turnT - this.turn) * tw * tw - this.tv * 2 * tz * tw) * h; this.turn += this.tv * h;
    }
    if (Math.abs(this.x - p.x) > 6 || Math.abs(this.y - p.y) > 6) { this.x = tx; this.y = ty; this.vx = this.vy = 0; } // 扉・エスカレーターで離れたら追いつく
    this.tilt = Math.max(-0.4, Math.min(0.4, this.vx * 0.08)) + (dead ? 0.6 : 0);
    return this;
  }
}
