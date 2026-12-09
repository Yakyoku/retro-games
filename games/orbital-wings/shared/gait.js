// 歩く敵（ウォーカー）の脚の位置。2D の描画（2d/sprites2d.js）と計測（tests/motion.mjs）が同じ式を使う。
// 体の中心からの相対位置（体のローカル座標: x は向き fc を掛ける前、y は上が正）と、接地しているかを返す。
export const WALKER_GAIT = {
  legs: [[Math.PI, 0.16], [0, -0.14]],      // [位相のずれ, 腰の横位置]
  local(e, ph, s, hx, by) {
    const air = e.jump > 0;
    if (air) return { x: hx - 0.1, y: by - 0.6 + Math.min(0.2, e.jump * 0.01), ground: false };
    const k = Math.sin(ph + s), lift = Math.max(0, Math.cos(ph + s)) * 0.13 * Math.min(1, Math.abs(e.vx) * 40);
    return { x: hx + k * 0.38, y: -0.8 + lift, ground: lift <= 1e-6 };
  },
  phase(e) { return e.walk || 0; },
  facing(e) { return e.vx < 0 ? 1 : -1; },
  // 世界座標の足（計測用）
  feet(e, g) {
    const dir = e.anchor === 'c' ? -1 : 1, fc = this.facing(e), ph = this.phase(e);
    const cr = (e.crouch > 0 ? 0.22 * Math.min(1, (13 - e.crouch) / 5) : 0) + ((e.land || 0) / 12) * 0.16;
    const by = 0.02 - cr;
    const r = this.legs.map(([s, hx]) => { const f = this.local(e, ph, s, hx, by); return { x: e.x + fc * f.x, y: e.y + dir * f.y, ground: f.ground }; });
    r.fc = fc; return r;
  },
  // 一定の速さで歩いた時、接地中に足が体に対して後ろへ動く量 ÷ 体が進む量（1 で足すべりなし。負は足が前へ滑る）
  strideRatio(v = 3.2 / 60) {
    const e = { vx: -v, walk: 0, jump: 0 }; let rel = 0, body = 0, prev = null;
    for (let i = 0; i < 2000; i++) {
      const f = this.local(e, this.phase(e), 0, 0, 0);
      if (prev && prev.ground && f.ground) { rel += f.x - prev.x; body += v; }   // 左へ歩く（向き fc=1）: 接地中の足は体に対して右（+x）へ同じ量だけ動くのが正しい
      prev = f; e.walk += Math.abs(e.vx) * this.rate;
    }
    return rel / body;
  },
  rate: 3,                                   // 1 単位進むごとの位相の進み（ラジアン）
};
