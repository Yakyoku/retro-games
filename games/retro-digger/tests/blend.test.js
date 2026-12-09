// 状態のつなぎ（12/9: 歩き→膨張・待機で跳ねや揺れが 1 コマで消え、体と足が跳んでいた）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blendTo, BLEND_DUR, hopScaled, hopPose } from '../shared/rules.js';
import { makeChaser, poseEnemy } from '../shared/models3d.js';

globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };

test('重みは BLEND_DUR 秒で 1 → 0 へ一定の速さで移り、間が空いたら目標へ飛ぶ', () => {
  const s = {}; blendTo(s, 1, 0); const w = [];
  for (let i = 1; i <= 10; i++) w.push(blendTo(s, 0, i / 60));
  assert.ok(Math.abs(w[0] - (1 - 1 / 60 / BLEND_DUR)) < 1e-9); assert.equal(w.at(-1), 0);
  assert.equal(blendTo(s, 1, 5), 1);
  const h = hopScaled(0.3, 0.5), f = hopPose(0.3); assert.ok(Math.abs(h.lift - f.lift / 2) < 1e-9 && Math.abs(h.sx * h.sx * h.sy - 1) < 1e-9);
});

test('3D: 跳ねの頂点で膨らみ始めても、体は 1 コマで地面へ落ちない', () => {
  const o = makeChaser(), u = o.userData; let a = 0; for (; a < 1; a += 1 / 600) if (hopPose(a).lift > 0.99) break;
  const ys = [];
  for (let i = 0; i < 12; i++) { const t = 1 + i / 60, st = i < 3 ? 'walk' : 'inflated'; poseEnemy(o, { state: st, anim: a + i / 60, t: 0 }, 0, false, t, [0, 0]); ys.push(u.body.position.y); }
  let maxJump = 0; for (let i = 1; i < ys.length; i++) maxJump = Math.max(maxJump, Math.abs(ys[i] - ys[i - 1]));
  assert.ok(maxJump < 0.06, '1 コマの体の上下 ' + maxJump + ' ' + ys.map((y) => y.toFixed(3)));
});
