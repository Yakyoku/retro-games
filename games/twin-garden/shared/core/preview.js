// 閉じそうな形の予告（見た目のための計算。判定は game.js の findClosure）
// 端が自分のラインの離れた線分に range 単位まで近づいたら、そこへ触れたときに閉じる形と触れる場所を返す。2D・3D で共通。
import { closestOnSeg, area } from './geom.js';

/** pts: 赤 → 杭 … → 青 の点列。戻り値: { d（距離）, c（触れる場所）, poly } または null */
export function closePreview(pts, minArea, range = 1.6) {
  const m = pts.length - 1;
  if (m < 3) return null;
  let best = null;
  const take = (c, poly) => { const d = Math.sqrt(c.d2); if (d < range && (!best || d < best.d) && area(poly) >= minArea) best = { d, c, poly }; };
  for (let k = 2; k < m; k++) { const c = closestOnSeg(pts[0], pts[k], pts[k + 1]); take(c, [{ x: c.x, y: c.y }, ...pts.slice(1, k + 1)]); }
  for (let k = 0; k <= m - 3; k++) { const c = closestOnSeg(pts[m], pts[k], pts[k + 1]); take(c, [{ x: c.x, y: c.y }, ...pts.slice(k + 1, m)]); }
  return best;
}
