// 月影の魔城 — マントの揺れ（肩から下がる点の鎖）。
// 1/120 秒の決まった刻みで進め（30fps でも 144fps でも同じ揺れ）、地形の固い升目（床・壁・天井）にめり込まない。
// solid(x, y) は世界の座標の点が固い地形の中なら true を返す関数（core の tile(g, x, y) === T.SOLID）
// grav は世界の重力（anim.js の WORLD_G = 24）と同じ（2026-12-12 に 16→24。布は damp で空気に止められて騎士よりゆっくり落ちる）
export const CAPE = { n: 7, seg: 0.14, sub: 1 / 120, damp: 0.94, grav: 24, wind: 6, pad: 0.02 };

export class CapeSim {
  constructor() { this.reset(); }
  reset() { this.pts = null; this.acc = 0; this.ax = this.ay = this.fx = this.sx = this.sy = null; }
  // ax, ay: 肩の付け根（世界）。face: 向き。frontX: これより前（体の前）へ回らない x（世界）。floorY: 騎士の足元（地形の判定が無いときの床）
  step(dt, ax, ay, face, frontX, floorY, time, solid) {
    const C = CAPE;
    let P = this.pts;
    if (!P || Math.hypot(P[0].x - ax, P[0].y - ay) > 2) {
      P = this.pts = Array.from({ length: C.n }, (_, i) => ({ x: ax - face * 0.02 * i, y: ay - i * C.seg, px: ax - face * 0.02 * i, py: ay - i * C.seg }));
      this.acc = 0; this.ax = this.ay = this.fx = this.sx = this.sy = null;
    }
    // 1/120 秒の決まった刻みで進める（刻みの数で拘束の固さが変わらないように）。付け根は前のコマから今のコマへ直線で割り振り、
    // 刻みの途中で止まった残りの時間（最大 1/120 秒）は、付け根の動いた分だけ鎖ごとずらして見せる（遅れて見えないように）
    const x0 = this.ax ?? ax, y0 = this.ay ?? ay, f0 = this.fx ?? frontX, T = Math.min(Math.max(0, dt), 0.1), h = C.sub, k = Math.pow(C.damp, h * 60); // 減衰は 60fps の 1 コマ 0.94 と同じ割合を秒あたりで
    this.acc = Math.min(this.acc + T, 0.1);
    let sx = x0, sy = y0;
    while (this.acc >= h - 1e-9) {
      this.acc -= h; const u = T > 0 ? Math.min(1, Math.max(0, (T - this.acc) / T)) : 1; // この刻みの終わりがコマの中のどこか（0 前のコマ・1 今）
      sx = x0 + (ax - x0) * u; sy = y0 + (ay - y0) * u; const fx = f0 + (frontX - f0) * u, fy = sy - (ay - floorY);
      const t = time - this.acc, wind = Math.sin(t * 1.7) * 0.6;
      P[0].x = sx; P[0].y = sy; P[0].px = sx; P[0].py = sy;
      for (let i = 1; i < P.length; i++) { const c = P[i], vx = (c.x - c.px) * k, vy = (c.y - c.py) * k; c.px = c.x; c.py = c.y; c.x += vx + wind * h * h * C.wind; c.y += vy - C.grav * h * h; }
      for (let it = 0; it < 4; it++) for (let i = 1; i < P.length; i++) {
        const a = P[i - 1], b = P[i], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6, diff = (d - C.seg) / d;
        if (i === 1) { b.x -= dx * diff; b.y -= dy * diff; } else { a.x += dx * diff * 0.5; a.y += dy * diff * 0.5; b.x -= dx * diff * 0.5; b.y -= dy * diff * 0.5; }
        if ((b.x - fx) * face > 0) b.x = fx; // 体の前に回らない
        collide(b, fy, solid, C.pad);
      }
      this.sx = sx; this.sy = sy;
    }
    this.ax = ax; this.ay = ay; this.fx = frontX;
    // 見せる鎖: 最後の刻みの付け根から今の付け根までずらす（床・壁は見せる位置でも守る）
    const ox = ax - (this.sx ?? ax), oy = ay - (this.sy ?? ay), out = this.out || (this.out = P.map(() => ({ x: 0, y: 0 })));
    for (let i = 0; i < P.length; i++) { const o = out[i]; o.x = P[i].x + ox; o.y = P[i].y + oy; if (i) { if ((o.x - frontX) * face > 0) o.x = frontX; collide(o, floorY, solid, C.pad); } }
    return out;
  }
}
// 点を固い升目の外へ出す（いちばん近い面へ）。出した向きの速さは消して、面に沿って滑らせる
function collide(b, floorY, solid, pad) {
  if (b.y < floorY + pad) { b.y = floorY + pad; if (b.py < b.y) b.py = b.y; }
  if (!solid || !solid(b.x, b.y)) return;
  const tx = Math.floor(b.x), ty = Math.floor(b.y);
  const cand = [
    [!solid(tx - 1 + 0.5, b.y), tx - pad - b.x, 0],     // 左の面へ
    [!solid(tx + 1 + 0.5, b.y), tx + 1 + pad - b.x, 0], // 右の面へ
    [!solid(b.x, ty + 1 + 0.5), 0, ty + 1 + pad - b.y], // 上の面へ（床）
    [!solid(b.x, ty - 1 + 0.5), 0, ty - pad - b.y],     // 下の面へ（天井）
  ].filter((c) => c[0]);
  if (!cand.length) return;
  let best = cand[0]; for (const c of cand) if (Math.abs(c[1]) + Math.abs(c[2]) < Math.abs(best[1]) + Math.abs(best[2])) best = c;
  b.x += best[1]; b.y += best[2];
  if (best[1]) b.px = b.x; if (best[2]) b.py = b.y;
}
