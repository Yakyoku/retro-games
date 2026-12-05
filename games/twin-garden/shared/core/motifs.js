// 面ごとの背景の目印（見た目だけ。判定に無関係）: どの面に何を置くかと、置く場所。2D・3D で共通。
// 杭・植物・ばね草・月光花・出発点から離し、目印どうしも 3 単位離す。練習とボーナスには置かない
import { BOARD } from './config.js';
import { makeRng } from './rng.js';

export const MOTIF_PLAN = { 1: ['stones'], 2: ['clover'], 3: ['puffs'], 4: ['petals'], 5: ['reeds'], 6: ['pebbles'], 7: ['leaves'], 8: ['reeds', 'pebbles'], 9: ['moss'], 10: ['star'], 11: ['leaves'], 12: ['moss', 'star'] };

/** 戻り値: { spots: [{ kind, x, y }], rng（形の揺らぎに続けて使う乱数） } */
export function motifSpots(def) {
  const r = makeRng(def.number * 977 + 13);
  const spots = [];
  if (def.lesson) return { spots, rng: r };
  const kinds = MOTIF_PLAN[def.number] || [];
  const avoid = [...def.pegs.map((p) => [p.x, p.y, 1.4]), ...(def.plants || []).map((p) => [p.x, p.y, 1.2]), ...(def.spring || []).map((p) => [p.x, p.y, 1.2]), ...(def.bloom || []).map((p) => [p.x, p.y, 1.2]), [def.start.red.x, def.start.red.y, 1.6], [def.start.blue.x, def.start.blue.y, 1.6]];
  const free = (x, y) => avoid.every(([ax, ay, d]) => (x - ax) ** 2 + (y - ay) ** 2 > d * d);
  for (const kind of kinds) {
    for (let k = 0, tries = 0; k < 3 && tries < 400; tries++) {
      const x = 1.5 + r.next() * (BOARD.w - 3), y = 1.5 + r.next() * (BOARD.h - 3);
      if (!free(x, y)) continue;
      k++; avoid.push([x, y, 3]); spots.push({ kind, x, y });
    }
  }
  return { spots, rng: r };
}
