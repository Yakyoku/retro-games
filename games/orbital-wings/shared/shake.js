// 画面の揺れの波形（見た目だけ）。2D・3D・計測（tests/motion.mjs）が同じ式を使う。
// 前は 1 本の正弦波 91〜97 rad/秒（14〜15 Hz）で、60fps では 1 フレームに位相が 1.5〜1.6 rad 進み、30fps（低スペック）では
// 標本化の限界（15 Hz）を超えて向きがばらばらに跳んでいた。周期 0.1〜0.2 秒（5〜9 Hz）の波を 2 本重ねたなめらかな揺れにする（12/10）。
// 戻り値は -1〜1 程度の [x, y]。振幅は呼ぶ側が掛ける。
const TAU = Math.PI * 2;
export const SHAKE_WAVE = { fx: [9.3, 5.7], fy: [8.1, 4.9], w: [0.65, 0.35] };
export function shakeWave(t) {
  const W = SHAKE_WAVE;
  return [W.w[0] * Math.sin(TAU * W.fx[0] * t) + W.w[1] * Math.sin(TAU * W.fx[1] * t + 1.3),
    W.w[0] * Math.cos(TAU * W.fy[0] * t) + W.w[1] * Math.sin(TAU * W.fy[1] * t + 0.4)];
}
