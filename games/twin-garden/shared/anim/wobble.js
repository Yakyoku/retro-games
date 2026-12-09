// 揺れ物（頭の葉っぱ・アンテナ）のばね。見た目だけ（判定に使わない）。
// 角度 a を目標 target へ、ばね k・減衰 c で追わせる。1/120 秒より長い dt は刻んで進めるので、
// fps が違っても同じ揺れ方になる（毎フレームの割合で近づける補間は fps で速さが変わるため使わない）。
export const WOBBLE = { k: 80, c: 10, max: 0.7 }; // ω = √80 ≈ 8.9 rad/秒・減衰比 ≈ 0.56 → 止まってから約 0.6 秒で静まる
// 3D の体の前傾・曲がるときの傾き用（頭の飾りより重く、止まると 1 回だけ少し後ろへ揺り戻す）
export const LEAN = { k: 60, c: 9, max: 0.3 }; // 減衰比 ≈ 0.58
// 見た目の慣性: 速さ（単位/秒）が Δ 変わった瞬間に、傾きの角速度へ −Δ×INERTIA_KICK（rad/秒）を足す。5 単位/秒の止まりで約 0.1rad つんのめる
export const INERTIA_KICK = 0.3;

export function stepWobble(s, target, dt, o = WOBBLE) {
  const t = Math.max(-o.max, Math.min(o.max, target));
  let left = Math.min(Math.max(0, dt), 0.25);
  while (left > 1e-9) {
    const h = Math.min(left, 1 / 120);
    s.w += (-o.k * (s.a - t) - o.c * s.w) * h;
    s.a += s.w * h;
    left -= h;
  }
  if (!Number.isFinite(s.a) || !Number.isFinite(s.w)) { s.a = 0; s.w = 0; }
  return s.a;
}
export function makeWobble() { return { a: 0, w: 0 }; }
