// 主人公のマフラーの尾（描画から切り離した純粋な計算。tools/e2e/motion-measure.mjs で毎フレーム記録して確かめる）
// 6 点の鎖。首の後ろに留め、重さ・向かい風（立ち止まると弱く、走ると強い。走りの強さは以前と同じ）・はためきで揺れる。1/120 秒の小刻みで進め、フレームレートが違っても同じ動きにする。
// 体の中へ入り込まないよう、横を向いているときは背中の線より前へ出た点を背中側へ押し戻す（毎刻み 50%、ふわっと戻る）。
export const SCARF_K = { n: 6, seg: 0.085, grav: -2.2, flap: 0.8, wind: 0.15, windRun: 0.64, damp: 0.88, gain: 8, sub: 1 / 120, back: 0.13, push: 0.5, sideOnly: 0.6 };

// 体の帯（横から見た胴の前後の範囲）。p: 位置, P: 姿勢, fv: 向き（-1..1）。戻り値: 高さ y の背中の線（世界座標の x）と範囲
export function torsoBand(p, P, fv) {
  const f = fv >= 0 ? 1 : -1, s = Math.max(0.22, Math.abs(fv)) * f;
  const y0 = p.y + P.hip[1] - 0.3, y1 = p.y + P.neck[1];
  const backAt = (y) => { const u = Math.max(0, Math.min(1, (y - (p.y + P.hip[1])) / Math.max(0.1, P.neck[1] - P.hip[1]))); return p.x + s * (P.hip[0] + (P.neck[0] - P.hip[0]) * u) - f * SCARF_K.back; };
  return { f, y0, y1, backAt, frontAt: (y) => backAt(y) + f * SCARF_K.back * 2 };
}

export class ScarfSim {
  constructor() { this.pts = null; this.clock = 0; }
  update(p, A, dt) {
    const P = A.pose, fv = A.faceV, f = fv >= 0 ? 1 : -1;
    const nx = p.x + P.neck[0] * f - 0.04 * f, ny = p.y + P.neck[1] - 0.06;
    if (!this.pts) this.pts = Array.from({ length: SCARF_K.n }, () => ({ x: nx, y: ny, vx: 0, vy: 0 }));
    const pts = this.pts; pts[0].x = nx; pts[0].y = ny;
    if (!(dt > 0)) return pts;
    const K = SCARF_K, wind = -f * (K.wind + (A.speed || 0) * K.windRun), band = torsoBand(p, P, fv), side = Math.abs(fv) >= K.sideOnly;
    for (let left = dt; left > 1e-9; left -= K.sub) {
      const h = Math.min(K.sub, left); this.clock += h; const damp = Math.pow(K.damp, h * 60);
      for (let i = 1; i < pts.length; i++) {
        const q = pts[i];
        q.vy += (K.grav + Math.sin(this.clock * 6.25 + i) * K.flap * (0.3 + (A.speed || 0) * 0.3)) * h; q.vx += wind * h * 3;
        q.vx *= damp; q.vy *= damp;
        q.x += q.vx * h * K.gain; q.y += q.vy * h * K.gain;
        const a = pts[i - 1]; const dx = q.x - a.x, dy = q.y - a.y; const d = Math.hypot(dx, dy) || 1;
        q.x = a.x + dx / d * K.seg; q.y = a.y + dy / d * K.seg;
        if (side && q.y > band.y0 && q.y < band.y1) { const xb = band.backAt(q.y); const over = (q.x - xb) * band.f; if (over > 0) q.x -= band.f * over * K.push; }
      }
    }
    return pts;
  }
}
