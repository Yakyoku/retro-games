// 相棒 BIT の動き（描画から切り離した純粋な計算。tools/e2e/motion-measure.mjs で毎フレーム記録して確かめる）
// 本体はばね（横は減衰比 0.7 で止まり際に数 cm 行き過ぎて戻る、縦は臨界減衰）で主人公の肩の後ろへ遅れて付く。
// 傾きはドローンと同じく、速さで前へ傾き、ブレーキ（減速）では後ろへ起こす。
// 目（レンズ）は案内の向きへ「少し行き過ぎて戻る」ばね（減衰比 0.55）で振り向き、本体も向き変えのときに
// 遅れて体ごと回る（turn: -1..1、0 で正面）。1/120 秒の小刻みで進め、フレームレートが違っても同じ動きにする。
export const BUDDY_K = { follow: 9, followZ: 0.7, followDead: 3, tiltV: 0.05, tiltA: 0.012, propBase: 30, propGain: 55, thrustT: 0.08, dipA: 0.0025, lensW: 16, lensZ: 0.55, turnW: 9, turnZ: 0.7, sub: 1 / 120 };

export class BuddyMotion {
  constructor(p) { this.reset(p); }
  reset(p) { const f = p.face || 1; Object.assign(this, { x: p.x - f * 0.45, y: p.y + 1.98, vx: 0, vy: 0, lx: 0, ly: 0, lvx: 0, lvy: 0, turn: f, tv: 0, tilt: 0, ax: 0, thrust: 0, propA: 0, propW: BUDDY_K.propBase }); }
  // gx, gy: 案内の向き（-1, 0, 1）。dead: やられて落ちる
  update(p, dt, t, { dead = false, gx = 0, gy = 0 } = {}) {
    const face = p.face || 1;
    const tx = p.x - face * 0.45, ty = dead ? p.y + 0.35 : p.y + 1.98 + Math.sin(t * 2.6) * 0.07;
    const k = dead ? BUDDY_K.followDead : BUDDY_K.follow;
    const lxT = dead ? 0 : gx, lyT = dead ? -0.3 : gy, turnT = dead ? this.turn : face;
    const vx0 = this.vx; const zx = dead ? 1 : BUDDY_K.followZ;
    for (let left = dt; left > 1e-9; left -= BUDDY_K.sub) {
      const h = Math.min(BUDDY_K.sub, left);
      // ブレーキ（速さと逆向きの加速）では機体が少し沈み、ばねで浮き上がって戻る（浮き沈み）
      const brake = dead ? 0 : Math.max(0, -Math.sign(this.vx) * this.ax);
      this.vx += ((tx - this.x) * k * k - this.vx * 2 * zx * k) * h; this.vy += ((ty - this.y) * k * k - this.vy * 2 * k - brake * BUDDY_K.dipA * k * k) * h;
      this.x += this.vx * h; this.y += this.vy * h;
      const w = BUDDY_K.lensW, z = BUDDY_K.lensZ;
      this.lvx += ((lxT - this.lx) * w * w - this.lvx * 2 * z * w) * h; this.lvy += ((lyT - this.ly) * w * w - this.lvy * 2 * z * w) * h;
      this.lx += this.lvx * h; this.ly += this.lvy * h;
      const tw = BUDDY_K.turnW, tz = BUDDY_K.turnZ;
      this.tv += ((turnT - this.turn) * tw * tw - this.tv * 2 * tz * tw) * h; this.turn += this.tv * h;
    }
    if (Math.abs(this.x - p.x) > 6 || Math.abs(this.y - p.y) > 6) { this.x = tx; this.y = ty; this.vx = this.vy = 0; } // 扉・エスカレーターで離れたら追いつく
    if (!(dt > 0)) return this; // 一時停止など時間が進まないフレームは傾きもそのまま（ブレーキの傾きを 0 に戻さない）
    const ax = (this.vx - vx0) / dt; this.ax = ax;
    // プロペラ: 加速・ブレーキのときは回転を上げ（推力）、浮いているだけのときは基本の回転へ 0.08 秒で戻る
    const want = dead ? 0 : Math.min(1, Math.abs(ax) / 6 + Math.abs(this.vx) / 10);
    this.thrust += (want - this.thrust) * (1 - Math.exp(-dt / BUDDY_K.thrustT));
    this.propW = dead ? 4 : BUDDY_K.propBase + BUDDY_K.propGain * this.thrust; this.propA += this.propW * dt;
    this.tilt = Math.max(-0.4, Math.min(0.4, this.vx * BUDDY_K.tiltV + ax * BUDDY_K.tiltA)) + (dead ? 0.6 : 0);
    return this;
  }
}
