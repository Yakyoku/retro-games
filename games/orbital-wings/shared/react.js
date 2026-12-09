// 当たった時のひるみ（見た目だけ。ルールの位置・当たり判定は変えない）。2D・3D・計測（tests/motion.mjs）が同じ式を使う。
// ルールは被弾のたびに e.hitN を増やし、e.hitVx/hitVy（弾の速度）と e.hitD（ダメージ）を残す。
// 弾の進む向きへ 2 フレームで押され、8 フレームかけて戻る。押される量はダメージに比例し、大きい敵ほど小さい。
export const FLINCH = { out: 2 / 60, back: 8 / 60 };
export function flinch(st, e, dt) {
  if (e.boss) return null;
  if ((e.hitN || 0) !== (st.hn || 0)) {
    st.hn = e.hitN || 0;
    const v = Math.hypot(e.hitVx || 0, e.hitVy || 0) || 1;
    st.kx = (e.hitVx || 1) / v; st.ky = (e.hitVy || 0) / v;
    st.ka = Math.min(0.3, (0.07 + 0.05 * (e.hitD || 1)) / Math.max(0.6, e.r || 0.6)) * (e.anchor ? 0.5 : 1);
    st.kt = 0;
  }
  if (st.kt === undefined || st.kt < 0) return null;
  st.kt += dt;
  const T = FLINCH.out + FLINCH.back, p = st.kt;
  if (p >= T) { st.kt = -1; return null; }
  const k = p < FLINCH.out ? p / FLINCH.out : (1 - (p - FLINCH.out) / FLINCH.back) ** 2;
  return { dx: st.kx * st.ka * k, dy: st.ky * st.ka * k, k };
}
