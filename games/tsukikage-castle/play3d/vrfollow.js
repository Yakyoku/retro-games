// VR の箱庭の縦の追従（three を使わない。テストから直接呼べる）
// 跳んでいる間は箱庭を動かさない（体を動かしていないのに景色が動くと酔う）。主人公が地面に立っているか、
// 盤面の端（中心から VH/2 − 2.5 マス）に近づいたときだけ、1.5 マス以上ずれたら目標を決め直し、そこまでゆっくり動かす。
// f: 状態（f.ty = 目標の高さ）、sy: 今の中心の高さ、wantY: カメラが望む高さ、p: 主人公、py: 主人公の高さ。新しい中心の高さを返す
export function vrFollowY(f, sy, wantY, p, py, dt, VH) {
  if (f.ty == null) f.ty = sy;
  const edge = p && Math.abs(py - sy) > VH / 2 - 2.5;
  if ((!p || p.ground || edge) && Math.abs(wantY - f.ty) > 1.5) f.ty = wantY;
  const d = f.ty - sy;
  // 端に近いとき（大きな段差を落ちる・登る）は速く寄せ、それでも主人公が盤面の端から 1 マス以内に入らないよう止める
  //（以前は 9 マスの段差で主人公が盤面の外へ 2 マス出ていた）
  let n = Math.abs(d) > 0.02 ? sy + d * Math.min(1, dt * (edge ? 6 : 1.5)) : f.ty;
  const m = VH / 2 - 1; if (p) { const c = Math.max(py - m, Math.min(py + m, n)); if (c !== n) { n = c; if (Math.abs(f.ty - py) > m) f.ty = c; } }
  return n;
}
