// 動き 1 番（自走 170）: スティルターは速く歩くほど歩幅も歩調も増え（どちらも √速さ に近い）、どの速さ・描画の速さでも重心が支えの外へ出ない
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEnemy } from '../shared/render/models.js';
function gait(v, fps, sec = 8) {
  const m = buildEnemy({ type: 'stilter', r: 0.9, t: 0, id: 1, x: 10, y: 5, vx: 0, vy: 0 });
  const e = { type: 'stilter', t: 0, id: 1, x: 10, y: 5, wv: v, air: false, crouch: 0, land: 0, flip: false };
  let x = 10, steps = 0, out = 0; const strides = [], from = new Map();
  for (let f = 0; f < fps * sec; f++) {
    x += v / fps; e.x = x; const before = m.legs.map((L) => L.t);
    m.anim(e, f / fps, 1, 1 / fps, { x, y: 5, scroll: 0, floor: () => 5 - 0.88, ceil: () => 30, vx: v, vy: 0, step: () => {} });
    m.legs.forEach((L, i) => { if (before[i] >= 1 && L.t < 1) from.set(i, L.from); if (before[i] < 1 && L.t >= 1) { steps++; if (f > fps) strides.push(Math.abs(L.to - from.get(i))); } });
    const B = m.body.userData.bal; if (B && B.swing && Math.min(B.com - B.lo, B.hi - B.com) < 0) out++;
  }
  strides.sort((a, b) => a - b); return { rate: steps / sec, stride: strides[strides.length >> 1], out };
}
for (const fps of [30, 60, 144]) test(`${fps}fps: 速いほど歩幅と歩調が増え、重心は支えの中`, () => {
  const g = [0.8, 1.2, 1.6, 2.2].map((v) => gait(v, fps));
  for (let k = 1; k < g.length; k++) { assert.ok(g[k].stride > g[k - 1].stride, `歩幅 ${g[k - 1].stride}→${g[k].stride}`); assert.ok(g[k].rate >= g[k - 1].rate, `歩調 ${g[k - 1].rate}→${g[k].rate}`); }
  const r = g[3].stride / g[0].stride; assert.ok(r > 1.4 && r < 2.4, `歩幅の比 ${r.toFixed(2)}（速さの比 2.75 の √ 付近）`);
  for (const x of g) assert.equal(x.out, 0);
});
