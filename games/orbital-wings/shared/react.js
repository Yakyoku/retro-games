// 当たった時のひるみ（見た目だけ。ルールの位置・当たり判定は変えない）。2D・3D・計測（tests/motion.mjs）が同じ式を使う。
// ルールは被弾のたびに e.hitN を増やし、e.hitVx/hitVy（弾の速度）と e.hitD（ダメージ）を残す。
// 弾の進む向きへ 2 フレームで押され、8 フレームかけて戻る。押される量はダメージに比例し、大きい敵ほど小さい。
// tilt: 中型以上（半径 0.7 以上）は押されると同時にのけぞる（上が弾の向きへ傾く。地面に付いた敵は半分）。12/10
export const FLINCH = { out: 2 / 60, back: 8 / 60, tilt: 0.14, tiltMinR: 0.7 };
export function flinch(st, e, dt) {
  if (e.boss) return null;
  if ((e.hitN || 0) !== (st.hn || 0)) {
    st.hn = e.hitN || 0;
    const v = Math.hypot(e.hitVx || 0, e.hitVy || 0) || 1;
    st.kx = (e.hitVx || 1) / v; st.ky = (e.hitVy || 0) / v;
    st.ka = Math.min(0.3, (0.07 + 0.05 * (e.hitD || 1)) / Math.max(0.6, e.r || 0.6)) * (e.anchor ? 0.5 : 1);
    st.kr = (e.r || 0) >= FLINCH.tiltMinR ? -st.kx * FLINCH.tilt * Math.min(1, (e.hitD || 1) / 2 + 0.5) * (e.anchor ? 0.5 : 1) : 0;
    st.kt = 0;
  }
  if (st.kt === undefined || st.kt < 0) return null;
  st.kt += dt;
  const T = FLINCH.out + FLINCH.back, p = st.kt;
  if (p >= T) { st.kt = -1; return null; }
  const k = p < FLINCH.out ? p / FLINCH.out : (1 - (p - FLINCH.out) / FLINCH.back) ** 2;
  return { dx: st.kx * st.ka * k, dy: st.ky * st.ka * k, k, rot: (st.kr || 0) * k };
}
// 撃破の崩れ（見た目だけ）: 中型以上（半径 0.7 以上）の敵は、倒れた瞬間に弾の向きへ傾きながら押されて縮み、5 フレームで消える
// （爆発の火の塊の下で形が崩れて見える）。地面・天井に付いた敵は押される量を半分に。小型は従来どおり爆発で消える
export const CRUMBLE = { dur: 5 / 60, minR: 0.7, tilt: 0.5, push: 0.35, shrink: 0.3, overFx: 3 / 60 };   // overFx: 最初の 3 フレームは爆発の光の上に描く（12/10）
export const crumbles = (e) => !e.boss && (e.r || 0) >= CRUMBLE.minR && e.type !== 'tentacle';   // 触手は根元が地面に付いているので除く（先端だけ爆発で消える）
export function crumble(c, dt) {
  c.t = (c.t || 0) + dt;
  const k = Math.min(1, c.t / CRUMBLE.dur); if (c.t > CRUMBLE.dur + 1e-6) return null;
  const v = Math.hypot(c.hvx || 0, c.hvy || 0), ux = v ? c.hvx / v : 1, uy = v ? c.hvy / v : 0, an = c.anchor ? 0.5 : 1;
  const ease = 1 - (1 - k) * (1 - k);   // 出だしが速く、最後にゆるむ
  // 傾き: 弾の向きの横成分で回る向きを決める（右へ押されると時計回り = 上が弾の向きへ倒れる）
  return { k, dx: ux * CRUMBLE.push * an * ease, dy: uy * CRUMBLE.push * an * ease - (c.anchor ? 0 : 0.12 * ease), rot: -ux * CRUMBLE.tilt * an * ease + uy * 0.2 * ease, s: 1 - CRUMBLE.shrink * ease, alpha: 1 - k * k };
}

// ボスの部位に当たった時のひるみ（見た目だけ）: 重い体なので押される量は小さく、当たった部位の位置と弾の向きで体が回る
// （中心より上の部位を右へ撃つと時計回りに、下の部位なら反時計回りに傾く = 剛体のてこ）。2 フレームで押され、10 フレームで戻る。
// 連射で重なる時は前の分に足して上限で止める（震え続けないように）。
export const BOSS_FLINCH = { out: 2 / 60, back: 10 / 60, push: 0.05, maxPush: 0.14, torque: 0.012, maxRot: 0.05 };
export function bossFlinch(st, e, dt) {
  if ((e.hitN || 0) !== (st.hn ?? (st.hn = e.hitN || 0))) {
    const n = (e.hitN || 0) - st.hn; st.hn = e.hitN || 0;
    const v = Math.hypot(e.hitVx || 0, e.hitVy || 0) || 1, ux = (e.hitVx || 1) / v, uy = (e.hitVy || 0) / v, d = (e.hitD || 1) * Math.min(3, n);
    const cur = st.t >= 0 && st.t < BOSS_FLINCH.out + BOSS_FLINCH.back ? st.k0 || 0 : 0;
    const keep = Math.max(0, cur);
    st.dx = (st.dx || 0) * keep + ux * BOSS_FLINCH.push * d; st.dy = (st.dy || 0) * keep + uy * BOSS_FLINCH.push * d;
    const m = Math.hypot(st.dx, st.dy); if (m > BOSS_FLINCH.maxPush) { st.dx *= BOSS_FLINCH.maxPush / m; st.dy *= BOSS_FLINCH.maxPush / m; }
    // 回る向き: てこの腕 (hitPx, hitPy) と押す向き (ux, uy) の外積。y が上向きの座標なので、正 = 反時計回り
    const rot = ((e.hitPx || 0) * uy - (e.hitPy || 0) * ux) * BOSS_FLINCH.torque * d;
    st.rot = Math.max(-BOSS_FLINCH.maxRot, Math.min(BOSS_FLINCH.maxRot, (st.rot || 0) * keep + rot));
    st.t = 0;
  }
  if (!(st.t >= 0)) return null;
  st.t += dt;
  const T = BOSS_FLINCH.out + BOSS_FLINCH.back, p = st.t;
  if (p >= T) { st.t = -1; st.k0 = 0; return null; }
  const k = p < BOSS_FLINCH.out ? p / BOSS_FLINCH.out : (1 - (p - BOSS_FLINCH.out) / BOSS_FLINCH.back) ** 2; st.k0 = k;
  return { dx: st.dx * k, dy: st.dy * k, rot: st.rot * k, k };
}
