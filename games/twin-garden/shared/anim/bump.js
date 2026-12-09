// 盤の端にぶつかったときの反応（見た目だけ。判定の位置は共通コアのまま、端でぴたっと止まる）。
// 前は端に着いても何も起きず、見えない壁で止まったように見えた。
// 端に着いた瞬間（前のフレームは端でなく、今は端で、動いていた）から BUMP.sec 秒、壁の向きにつぶれて少し跳ね返る。
export const BUMP = { sec: 0.2, squash: 0.24, back: 0.06 };
export function makeBump() { return { on: false, el: Infinity, nx: 0, ny: 0 }; }
export function stepBump(st, p, R, W, H, dt, o = BUMP) {
  const e = 1e-6, nx = p.x <= R + e ? -1 : p.x >= W - R - e ? 1 : 0, ny = p.y <= R + e ? -1 : p.y >= H - R - e ? 1 : 0;
  const on = nx !== 0 || ny !== 0, moving = Math.hypot(p.x - p.px, p.y - p.py) > 1e-3;
  if (on && !st.on && moving) { st.el = 0; st.nx = nx; st.ny = ny; } else st.el += Math.max(0, Math.min(dt, 0.25));
  st.on = on;
  if (!(st.el < o.sec)) return { k: 0, nx: 0, ny: 0, off: 0 };
  const u = st.el / o.sec, k = Math.sin(Math.PI * u) * (1 - u * 0.5);
  const l = Math.hypot(st.nx, st.ny) || 1;
  return { k, nx: st.nx / l, ny: st.ny / l, off: -o.back * Math.sin(Math.PI * u) }; // off: 壁と反対へ（負＝法線の逆）
}
