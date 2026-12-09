// 視線（見た目だけ）。顔（黒目）が体より先に向く。
// 体の向きは turn.js の k 9（90° に約 0.3 秒）で追うので、その残りの角度ぶん黒目を先に寄せる（gazeLead）。
// 黒目の位置そのものも k 28（約 0.1 秒で 95%）の指数で追わせ、見る先が切り替わったとき 1 フレームで飛ばない（stepGaze）。
export const GAZE = { k: 28, lead: 0.6, max: 0.03 };

/** 体の向き cur から見たい向き want までの残り（近いほうへ）を −1〜1 に。lead（rad）以上残っていれば端まで寄る */
export function gazeLead(cur, want, lead = GAZE.lead) {
  let d = want - cur; d = Math.atan2(Math.sin(d), Math.cos(d));
  if (!Number.isFinite(d)) return 0;
  return Math.max(-1, Math.min(1, d / lead));
}

export function makeGaze() { return { x: 0, y: 0 }; }

/** 目標 (tx, ty) へ割合 1 − e^(−k·dt) で近づける（fps に依らない）。dt は 0.25 秒まで */
export function stepGaze(st, tx, ty, dt, k = GAZE.k) {
  const f = 1 - Math.exp(-k * Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, 0.25)));
  if (!Number.isFinite(st.x)) st.x = 0;
  if (!Number.isFinite(st.y)) st.y = 0;
  st.x += ((Number.isFinite(tx) ? tx : 0) - st.x) * f;
  st.y += ((Number.isFinite(ty) ? ty : 0) - st.y) * f;
  return st;
}
