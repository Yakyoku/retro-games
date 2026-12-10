// 描くカメラの追従（2026-12-10、2D の render.js から 2D・3D 共通へ）。論理カメラ（core の g.cam）は「プレイヤーを画面外に出さない」
// 押し出しなどで 1 歩の間に速さが跳ぶ（加速度 240u/s²）。描くときは臨界減衰のばね（固有の速さ CAM_W）で追い、急な動きを丸める。
// 計算は 1/240 秒刻み（画面の fps で揺れ方が変わらない）で、刻みの間は補間する。論理カメラから CAM_MAX 以上は離れない（プレイヤーを見失わない）。
export const CAM_W = 11, CAM_MAX = { x: 1.2, y: 0.8 }, CAM_SUB = 1 / 240, CAM_RESET = 6;
export function camFollow(c, cx, cy, dt) {
  if (!c || !Number.isFinite(c.x) || Math.hypot(c.x - cx, c.y - cy) > CAM_RESET) c = { x: cx, y: cy, vx: 0, vy: 0, acc: 0, ox: cx, oy: cy }; // ステージの切り替え・復活は跳ぶ
  const w = CAM_W; c.acc = Math.min(0.1, (c.acc || 0) + Math.max(0, dt));
  while (c.acc >= CAM_SUB) {
    c.acc -= CAM_SUB; const d = CAM_SUB; c.ox = c.x; c.oy = c.y;
    c.vx += (-(c.x - cx) * w * w - 2 * w * c.vx) * d; c.vy += (-(c.y - cy) * w * w - 2 * w * c.vy) * d; c.x += c.vx * d; c.y += c.vy * d;
  }
  // 刻みの途中は前の刻みと今の刻みを残りの割合で補間する（144Hz の画面で 1 刻み・2 刻みが交互になって揺れないように）
  const a = c.acc / CAM_SUB, x = c.ox + (c.x - c.ox) * a, y = c.oy + (c.y - c.oy) * a;
  c.rx = Math.min(cx + CAM_MAX.x, Math.max(cx - CAM_MAX.x, x)); c.ry = Math.min(cy + CAM_MAX.y, Math.max(cy - CAM_MAX.y, y));
  return c;
}
