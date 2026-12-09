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

// 急な切り返し（進む向きが 1 フレームで 120° 以上変わる）で一瞬つぶれる（0.15 秒）。見た目だけ
export const REVERSE = { sec: 0.15, squash: 0.18, cos: -0.5 };
export function makeReverse() { return { vx: 0, vy: 0, el: Infinity, still: 0 }; }
export function stepReverse(st, vx, vy, dt, o = REVERSE) {
  const l0 = Math.hypot(st.vx, st.vy), l1 = Math.hypot(vx, vy);
  if (l0 > 1e-4 && l1 > 1e-4 && (st.vx * vx + st.vy * vy) / (l0 * l1) < o.cos) st.el = 0; else st.el += Math.max(0, Math.min(dt, 0.25));
  if (l1 > 1e-4) { st.vx = vx; st.vy = vy; st.still = 0; } else if ((st.still += Math.max(0, dt)) > o.sec) { st.vx = 0; st.vy = 0; } // 止まって 0.15 秒以内の逆向きも切り返し
  return st.el < o.sec ? Math.sin(Math.PI * st.el / o.sec) : 0;
}
// 走り出しのため: 0.12 秒以上止まっていたあと動き出したフレームから 0.1 秒、縦に縮む（判定は 1 tick で動き出すまま、見た目だけ）
export const START = { sec: 0.1, squash: 0.12, rest: 0.12 };
export function makeStart() { return { still: Infinity, el: Infinity }; }
export function stepStart(st, vx, vy, dt, o = START) {
  const d = Math.max(0, Math.min(dt, 0.25));
  if (Math.hypot(vx, vy) > 1e-4) { if (st.still >= o.rest) st.el = 0; else st.el += d; st.still = 0; }
  else { st.still += d; st.el += d; }
  return st.el < o.sec ? Math.sin(Math.PI * st.el / o.sec) : 0;
}
