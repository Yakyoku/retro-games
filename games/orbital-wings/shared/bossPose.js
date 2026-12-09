// ボスの登場ポーズ（定位置に着いた瞬間から 1.4 秒）。描画だけの動き（当たり判定・規則は変えない）。2D・3D 共通
// t: 0→1（経過の割合）。返す dx・dy は世界の単位、rot はラジアン（2D のみ）、sx・sy は拡大（2D のみ）
export const POSE_SEC = 1.4;
export function bossPose(type, t) {
  const u = 1 - t, hump = Math.sin(Math.PI * t), out = { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1 };
  switch (type) {
    case 'ignis': out.dx = -1.8 * hump; out.rot = -0.14 * hump; break;                                   // 機首を下げて前へ突っ込み、戻る
    case 'warden': { const b = Math.sin(Math.PI * 2 * t) * u; out.sx = out.sy = 1 + 0.1 * b; out.dy = 0.15 * b; break; }   // 大きく息をする（2 回ふくらむ）
    case 'colossus': out.dy = -1.4 * u * u; out.dx = Math.sin(t * 60) * 0.08 * u; break;                // 下からせり上がり、地響きで震える
    case 'crusher': out.dx = Math.sin(t * 50) * 0.1 * u; out.dy = 0.35 * hump; out.sy = 1 + 0.05 * hump; break;   // 力をためて伸び上がる
    case 'hydra': out.dy = 0.6 * hump; out.rot = 0.12 * hump; break;                                     // のけぞって吠える
    case 'nucleus': { const b = Math.sin(Math.PI * 2 * t) * u; out.sx = 1 + 0.12 * b; out.sy = 1 - 0.1 * b; break; }   // ぶるんと伸び縮み
    case 'omega': out.dx = 0.8 * u * u; out.sx = out.sy = 1 + 0.08 * u; break;                          // 大きく見せてから構える
  }
  return out;
}
