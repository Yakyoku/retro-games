// 138 回目: 地上物と地形の接触。砲台・トーチカ・コアは必ず島の上（5 点すべて）に載っていること。
// 島の外にかかるパネル・格納庫は 2D で浮遊台（影・下の光・ゆるい上下）として描く（play2d/actors.js の floatK・hoverPad）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildArea, islandSpanAt } from '../shared/area-gen.js';

const R = { turret: 9, bunker: 11, core: 20, dock: 12, panel: 8 };
const onLand = (isl, wy, x) => isl.some((i) => { const sp = islandSpanAt(i, wy); return sp && x >= sp[0] - 2 && x <= sp[1] + 2; });
const pts = (o, r) => [[o.wy, o.x], [o.wy - r, o.x], [o.wy + r, o.x], [o.wy, o.x - r], [o.wy, o.x + r]];

test('砲台・トーチカ・コアは 8 エリアすべてで島の上に載る', () => {
  let n = 0;
  for (let a = 0; a < 8; a++) {
    const A = buildArea(a);
    for (const o of A.ground) {
      if (!['turret', 'bunker', 'core'].includes(o.type)) continue;
      n++;
      for (const [wy, x] of pts(o, o.type === 'core' ? 0 : R[o.type])) assert.ok(onLand(A.islands, wy, x), `エリア${a + 1} ${o.type} (${o.x.toFixed(0)}, ${o.wy.toFixed(0)}) が島の外`);
    }
  }
  assert.ok(n > 100);
});

test('島の外にかかるパネル・格納庫は数えられる（浮遊台として描く対象）', () => {
  let float = 0, all = 0;
  for (let a = 0; a < 8; a++) {
    const A = buildArea(a);
    for (const o of A.ground) if (o.type === 'panel' || o.type === 'dock') { all++; if (pts(o, R[o.type]).some(([wy, x]) => !onLand(A.islands, wy, x))) float++; }
  }
  assert.ok(all > 0 && float > 0 && float < all);
});
