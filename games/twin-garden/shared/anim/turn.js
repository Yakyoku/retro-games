// 向きの補間（見た目だけ）。毎フレーム残りの一定割合で近づけると fps で速さが変わる（60fps と 90fps で 1.5 倍、4fps では極端に遅い）ので、
// 経過時間 dt から割合 1 − e^(−k·dt) を出す。k = 9 で 90° の向き変えが約 0.3 秒（残り 6° 以内）、本物の目安 0.3〜0.5 秒に入る。
export const TURN_K = 9;
export function turnToward(cur, want, dt, k = TURN_K) {
  let d = want - cur; d = Math.atan2(Math.sin(d), Math.cos(d));
  const f = 1 - Math.exp(-k * Math.max(0, Math.min(dt, 0.25)));
  return cur + d * f;
}
