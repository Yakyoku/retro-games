// 目の向き（見た目専用）: 注目先へ一瞬で向かず、0.08 秒の反応の遅れ＋回る速さの上限（毎秒 5 rad ≒ 290 度）で追う。
// 大きくずれた時（0.6 rad 超）は速い目の動き（毎秒 14 rad）で一気に寄せる。2D・3D・計測（tests/motion.mjs）が同じ式を使う
export const GAZE = { lag: 0.08, rate: 5, jump: 0.6, jumpRate: 14 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export function gazeAngle(st, ex, ey, tx, ty, dt) {
  const want = Math.atan2(ty - ey, tx - ex);
  dt = Math.min(dt, 0.1);
  if (st.t === undefined) { st.t = want; st.a = want; }
  st.t += wrap(want - st.t) * (1 - Math.exp(-dt / GAZE.lag));            // 反応の遅れ
  const err = wrap(st.t - st.a), r = (Math.abs(err) > GAZE.jump ? GAZE.jumpRate : GAZE.rate) * dt;
  st.a = wrap(st.a + Math.max(-r, Math.min(r, err)));
  return st.a;
}
