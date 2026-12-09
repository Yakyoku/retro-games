// 画面に収める（見た目だけ）。2D は盤の上に HUD があり、盤の縁は 0.7 単位。自機の絵は足もとから上へ 1.24（中心から上へ 0.94）あるので、
// 上の端（y が小さい）でばね草やミスで跳ねると頭が縁を越えて HUD の下に入った（tools/frame-audit.mjs で 2D の上の角 8 件）。
// 跳ねの見た目の高さを、頭が縁の内側に残る上限 cap = y − 0.24 へ tanh でなめらかに寄せる（盤の真ん中ではほぼ変わらない）。
export const FRAME_FIT = { top: 0.94, frame: 0.7, min: 0.05 };

export function capLift(lift, y, f = FRAME_FIT) {
  if (!(lift > 0) || !Number.isFinite(y)) return Number.isFinite(lift) ? lift : 0;
  const cap = Math.max(f.min, y + f.frame - f.top);
  return cap * Math.tanh(lift / cap);
}
