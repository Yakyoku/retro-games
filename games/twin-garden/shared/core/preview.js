// 閉じそうな形の予告（見た目のための計算。判定は game.js の findClosure）
// 端が自分のラインの離れた線分に range 単位まで近づいたら、そこへ触れたときに閉じる形と触れる場所を返す。2D・3D で共通。
import { closestOnSeg, area, pointInPoly } from './geom.js';
import { C, BOARD } from './config.js';

/** pts: 赤 → 杭 … → 青 の点列。戻り値: { d（距離）, c（触れる場所）, poly } または null */
export function closePreview(pts, minArea, range = 1.6) {
  const m = pts.length - 1;
  if (m < 2) return null;
  let best = null;
  const take = (c, poly) => { const d = Math.sqrt(c.d2); if (d < range && (!best || d < best.d) && area(poly) >= minArea) best = { d, c, poly }; };
  // 外周の辺で閉じる形（game.js の detectLoops (b) と同じ形）: 杭に 1 つ以上掛けて、両端が同じ辺へ range まで近づいたとき。
  // 距離は遠いほうの端から辺の判定位置まで。両端がもう辺の上にいる（閉じない状態）なら出さない
  const t = C.edgeTol + C.playerRadius, a = pts[0], b = pts[m];
  const gap = [(p) => p.y - t, (p) => BOARD.w - t - p.x, (p) => BOARD.h - t - p.y, (p) => p.x - t];
  const proj = [(p) => ({ x: p.x, y: 0 }), (p) => ({ x: BOARD.w, y: p.y }), (p) => ({ x: p.x, y: BOARD.h }), (p) => ({ x: 0, y: p.y })];
  for (let e = 0; e < 4; e++) {
    const da = Math.max(0, gap[e](a)), db = Math.max(0, gap[e](b)), d = Math.max(da, db);
    if (d <= 0.02) continue;
    const far = da >= db ? a : b, c = proj[e](far);
    take({ x: c.x, y: c.y, d2: d * d }, [...pts.map((p) => ({ x: p.x, y: p.y })), proj[e](b), proj[e](a)]);
  }
  // 角をはさむ隣の辺で閉じる形（detectLoops (b) の角の場合と同じ形）: 赤が辺 i、青が隣の辺 j へ近づいたとき
  const CORNER = [{ x: 0, y: 0 }, { x: BOARD.w, y: 0 }, { x: BOARD.w, y: BOARD.h }, { x: 0, y: BOARD.h }];
  const cornerOf = (i, j) => (i + j === 3 && i * j === 0 ? 0 : i + j === 1 ? 1 : i + j === 3 ? 2 : 3);
  for (let i = 0; i < 4; i++) for (const j of [(i + 1) % 4, (i + 3) % 4]) {
    const da = Math.max(0, gap[i](a)), db = Math.max(0, gap[j](b)), d = Math.max(da, db);
    if (d <= 0.02) continue;
    if (gap[j](a) <= 0 && gap[j](b) <= 0) continue; // 同じ辺の形のほうで扱う
    const far = da >= db ? proj[i](a) : proj[j](b);
    take({ x: far.x, y: far.y, d2: d * d }, [...pts.map((p) => ({ x: p.x, y: p.y })), proj[j](b), CORNER[cornerOf(i, j)], proj[i](a)]);
  }
  if (m < 3) return best;
  for (let k = 2; k < m; k++) { const c = closestOnSeg(pts[0], pts[k], pts[k + 1]); take(c, [{ x: c.x, y: c.y }, ...pts.slice(1, k + 1)]); }
  for (let k = 0; k <= m - 3; k++) { const c = closestOnSeg(pts[m], pts[k], pts[k + 1]); take(c, [{ x: c.x, y: c.y }, ...pts.slice(k + 1, m)]); }
  return best;
}

/** 形の外接箱（boundaryTol だけ広げる）。箱の外の点は pointInPoly を呼ばずに外と分かる */
function bbox(poly) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of poly) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
  const t = C.boundaryTol + 1e-9; return { x0: x0 - t, y0: y0 - t, x1: x1 + t, y1: y1 + t };
}
const inside = (p, poly, b) => p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1 && pointInPoly(p, poly, C.boundaryTol);

/** 予告の形 poly で今閉じたら捕まるもの（game.js の captureIn と同じ判定）。戻り値: [{ x, y, kind }] */
export function previewCatch(g, poly) {
  const out = [], b = bbox(poly);
  for (const m of g.mush) if (m.alive && inside(m, poly, b)) out.push({ x: m.x, y: m.y, kind: 'mush' });
  for (const e of g.enemies) if (e.alive && inside(e, poly, b)) out.push({ x: e.x, y: e.y, kind: e.kind });
  return out;
}

/** 今の予告の形に入っているキノコの子の id の集まり（キャラクターの「つかまえて〜」の顔用。予告が無ければ空） */
export function previewHopeIds(g) {
  const pv = closePreview([g.red, ...g.rope.anchors.map((a) => g.pegs[a.peg]), g.blue], C.minLoopArea);
  const ids = new Set();
  if (pv) { const b = bbox(pv.poly); for (const m of g.mush) if (m.alive && inside(m, pv.poly, b)) ids.add(m.id); }
  return ids;
}
