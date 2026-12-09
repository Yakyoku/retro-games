// 待機の動き（見た目だけ。ルール・当たり判定は変えない）。2D・3D・計測（tests/motion.mjs）が同じ式を使う。
// st は描画側が持つ状態。乱数は描画用の小さな生成器（ルールの乱数は使わない）
const rnd = (st) => { st.s = (st.s * 1103515245 + 12345) >>> 0; return (st.s >>> 8) / 16777216; };

// まばたき: 間隔は 2〜6 秒でばらつく、閉じている長さ 0.11 秒、4 回に 1 回ほど二度まばたき。返り値 true = 目を閉じている
export function blink(st, t, seed = 1) {
  if (st.s === undefined || t < (st.last ?? 0) - 1) { st.s = (seed * 2654435761) >>> 0; st.next = t + 0.8 + rnd(st) * 3; st.until = -1; st.second = -1; }
  st.last = t;
  if (t >= st.next) {
    st.until = t + 0.11;
    st.second = rnd(st) < 0.25 ? t + 0.3 : -1;             // 二度まばたき（0.3 秒後にもう一度）
    st.next = t + 2 + rnd(st) * 4;
  }
  if (st.second > 0 && t >= st.second) { st.until = t + 0.1; st.second = -1; }
  return t < st.until;
}

// 自機の待機: 操作をやめて 0.5 秒たつと、ゆっくり上下に浮き（周期の違う 2 つの揺れを重ねるので同じ形を繰り返さない）、
// 機首がわずかに上下し、5〜11 秒ごとに翼を小さく揺らす。動き出すとすぐ消える。
// 返り値 { dy: 上下（単位）, pitch: 機首（ラジアン）, roll: 翼の揺れ（ラジアン）, w: 待機の強さ 0..1 }
// 周りを見るしぐさ（12/10）: 止まって 1 秒を過ぎると 4〜8 秒ごとに、機首を近くの敵（なければ上か下）の方へ 0.09 rad 向けて
// 0.25 秒で寄せ・0.6 秒見て・0.35 秒で戻す。lookY は注目先の上下（−1..1、0 は注目先なし）
export const GLANCE = { amp: 0.09, in: 0.25, hold: 0.6, out: 0.35, every: [4, 8] };
export function glanceTarget(g, p) {
  let best = null, bd = 196;
  for (const e of g.enemies) { if (e.dead || e.boss || e.delay > 0 || e.x < p.x + 1) continue; const d = (e.x - p.x) ** 2 + (e.y - p.y) ** 2; if (d < bd) { bd = d; best = e; } }
  return best ? Math.max(-1, Math.min(1, (best.y - p.y) / 5)) : 0;
}
export function shipIdle(st, t, dt, moving, lookY = 0) {
  if (st.s === undefined) { st.s = 7; st.still = 0; st.w = 0; st.rockAt = t + 5 + rnd(st) * 6; st.rockT = -1; st.glAt = t + 1 + rnd(st) * 2; st.glT = -1; }
  st.still = moving ? 0 : st.still + dt;
  const want = st.still > 0.5 ? 1 : 0;
  st.w += (want - st.w) * Math.min(1, dt * (want ? 1.5 : 12));
  if (st.w < 0.05) st.rockAt = Math.max(st.rockAt, t + 3);
  if (t >= st.rockAt && st.rockT < 0) { st.rockT = 0; st.rockAt = t + 5 + rnd(st) * 6; st.rockDir = rnd(st) < 0.5 ? -1 : 1; }
  let roll = 0;
  if (st.rockT >= 0) { st.rockT += dt; const k = st.rockT / 1.1; roll = k < 1 ? Math.sin(k * Math.PI * 2) * (1 - k) * 0.12 * st.rockDir : 0; if (k >= 1) st.rockT = -1; }
  // 周りを見る: 待機の重みが十分（止まって約 1 秒）の時だけ始める。動き出したら途中でも戻す
  if (st.glAt === undefined) { st.glAt = t + 1; st.glT = -1; }
  if (st.w < 0.6) st.glAt = Math.max(st.glAt, t + 1);
  if (t >= st.glAt && st.glT < 0 && st.w >= 0.6) { st.glT = 0; st.glDir = lookY ? Math.sign(lookY) * Math.max(0.5, Math.abs(lookY)) : (rnd(st) < 0.5 ? -1 : 1); st.glAt = t + GLANCE.every[0] + rnd(st) * (GLANCE.every[1] - GLANCE.every[0]); }
  let look = 0;
  if (st.glT >= 0) {
    st.glT += Math.max(0, dt); const G = GLANCE, u = st.glT, T = G.in + G.hold + G.out;
    const e = u < G.in ? u / G.in : u < G.in + G.hold ? 1 : Math.max(0, 1 - (u - G.in - G.hold) / G.out);
    look = G.amp * st.glDir * e * e * (3 - 2 * e);
    if (u >= T) st.glT = -1;
  }
  const w = st.w;
  return {
    look: look * w,
    w,
    dy: w * (0.035 * Math.sin(t * 2.17) + 0.018 * Math.sin(t * 1.31 + 1.3)),
    pitch: w * 0.035 * Math.sin(t * 1.7 + 0.4) + look * w,
    roll: roll * w,
  };
}
