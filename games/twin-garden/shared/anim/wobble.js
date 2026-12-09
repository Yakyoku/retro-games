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
// 風: テーマごとの弱い揺れ（春の野原がいちばん強く、月夜は静か）。2 つの正弦を重ねて規則的に見えないように、位相はキャラごとにずらす
export const WIND = { meadow: 0.07, dusk: 0.045, moon: 0.022 };
export function windAt(t, theme, ph = 0) {
  const a = WIND[theme] ?? WIND.meadow;
  return a * (0.7 * Math.sin(t * 1.7 + ph) + 0.3 * Math.sin(t * 3.1 + ph * 2.3));
}
// 跳ねの着地: 頭の飾りの角速度に足す（前へお辞儀してから揺り戻す）
export const LAND_KICK = 4.5;

// 庭を渡る風（見た目だけ）: 位置 x で位相をずらし、風が左から右へ GUST.speed 単位/秒で流れていく。
// キノコの子・植物が同じ向きにそよぐ（前は植物が 1 本ずつ別々の sin で揺れ、キノコの子は揺れなかった）。
// 返り値は傾き（rad、+ で上が +x へ倒れる）
export const GUST = { k: 0.45, gain: 1.3 };
export function gustAt(t, theme, x, gain = GUST.gain, o = GUST) { return windAt(t, theme, -x * o.k) * gain; }
