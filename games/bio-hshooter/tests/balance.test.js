// 動き 27 番（自走 161）: スティルターが歩くとき、脚を上げている間も体の中心が残る 2 本の足の間にあること（重心が支えの外へ出ない）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEnemy } from '../shared/render/models.js';

for (const fps of [30, 60, 144]) test(`${fps}fps で左右どちらへ歩いても重心が支えの中`, () => {
  for (const dir of [-1, 1]) {
    const m = buildEnemy({ type: 'stilter', r: 0.9, t: 0, id: 1, x: 10, y: 5, vx: 0, vy: 0 });
    const e = { type: 'stilter', t: 0, id: 1, x: 10, y: 5, wv: dir * 1.7, air: false, crouch: 0, land: 0, flip: false };
    let x = 10, out = 0, n = 0, minM = Infinity;
    for (let f = 0; f < fps * 6; f++) {
      x += dir * 1.7 / fps; e.x = x;
      m.anim(e, f / fps, 1, 1 / fps, { x, y: 5, scroll: 0, floor: () => 5 - 0.88, ceil: () => 30, vx: dir * 1.7, vy: 0 });
      const B = m.body.userData.bal; if (B && B.swing) { n++; const mg = Math.min(B.com - B.lo, B.hi - B.com); minM = Math.min(minM, mg); if (mg < 0) out++; }
    }
    assert.ok(n > fps * 0.5, `脚を上げたコマ ${n}`);
    assert.equal(out, 0, `向き ${dir}: 支えの外 ${out}/${n}（最小の余裕 ${minM.toFixed(3)}）`);
  }
});
