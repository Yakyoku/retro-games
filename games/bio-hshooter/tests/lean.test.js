// 動き 27 番（自走 191）: スティルターは動き出しで進む向きへ前のめり、止まるときは後ろへ反り、上り坂で前・下り坂で後ろへ傾く。どの描画の速さでも同じ大きさ、最大 0.16rad、重心は支えの外へ出ない
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEnemy } from '../shared/render/models.js';
export function leanRun(fps, { slope = 0, flip = false } = {}) {
  const m = buildEnemy({ type: 'stilter', r: 0.9, t: 0, id: 1, x: 10, y: 5, vx: 0, vy: 0 });
  const e = { type: 'stilter', t: 0, id: 1, x: 10, y: 5, wv: 0, air: false, crouch: 0, land: 0, flip, slope };
  let x = 10, v = 0, out = 0; const rec = [];
  for (let f = 0; f < fps * 6; f++) {
    const T = f / fps, want = T < 1 ? 0 : T < 3.5 ? -1.6 : 0; v += Math.max(-4 / fps, Math.min(4 / fps, want - v)); // 4u/s² で動き出し・止まる（左へ）
    x += v / fps; e.x = x; e.wv = v;
    m.anim(e, T, 1, 1 / fps, { x, y: 5, scroll: 0, floor: () => 5 - 0.88, ceil: () => 5 + 0.88, vx: v, vy: 0, step: () => {} });
    rec.push([T, m.body.userData.lean]); const B = m.body.userData.bal; if (B && B.swing && Math.min(B.com - B.lo, B.hi - B.com) < 0) out++;
  }
  const at = (a, b, fn) => fn(...rec.filter(([T]) => T >= a && T < b).map((r) => r[1]));
  return { start: at(1, 1.6, Math.max), cruise: at(2.6, 3.4, (...a) => a.reduce((s, x) => s + x, 0) / a.length), stop: at(3.5, 4.3, Math.min), rest: at(5.5, 6, (...a) => Math.max(...a.map(Math.abs))), max: Math.max(...rec.map((r) => Math.abs(r[1]))), out };
}
for (const fps of [30, 60, 144]) test(`${fps}fps: 動き出しで前、止まると後ろ、止まれば戻る`, () => {
  const r = leanRun(fps);
  assert.ok(r.start > 0.06, `動き出し ${r.start}`); /* 左へ進む＝前は +z 回り（頭が左） */
  assert.ok(r.stop < -0.06, `止まる ${r.stop}`); assert.ok(Math.abs(r.cruise) < 0.02, `一定の速さ ${r.cruise}`);
  assert.ok(r.rest < 0.01, `止まったあと ${r.rest}`); assert.ok(r.max <= 0.161); assert.equal(r.out, 0);
});
test('坂: 上りは前へ、下りは後ろへ。30/144fps の差は小さい', () => {
  const up = leanRun(60, { slope: 1 }), dn = leanRun(60, { slope: -1 });
  assert.ok(up.cruise > 0.08 && dn.cruise < -0.08, `${up.cruise} / ${dn.cruise}`);
  const a = leanRun(30), b = leanRun(144); assert.ok(Math.abs(a.start - b.start) < 0.015 && Math.abs(a.stop - b.stop) < 0.015, `${a.start}/${b.start} ${a.stop}/${b.stop}`);
});
test('天井でも進む向きへ前のめり（体の向きは π 回っている）', () => { const r = leanRun(60, { flip: true }), n = leanRun(60); assert.ok(r.max > 0.06); /* 天井はローカルの左右が逆＝同じ大きさで符号が逆 */ assert.ok(Math.abs(r.cruise + n.cruise) < 0.005 && r.out === 0); });
