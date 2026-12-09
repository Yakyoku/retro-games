// 「動き」の測定をテストにしたもの（足の位置の記録。progress/shots/foot-trace の測り方と同じ）
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step } from '../shared/core.js';
import { knightPose, knightJoints, smoothPose } from '../shared/anim.js';
import { TICK } from '../shared/config.js';

const U2M = 1.7 / 1.64; // 1 単位 ≒ 1.04m
// 待機→走り→待機→反転→走りながら跳ぶ→着地→しゃがみ を自動で操作し、状態の切り替わりの 1 フレームの関節の飛び（cm）を返す
function pops(smooth) {
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player; let t = 0, kp = null, prev = null; const out = [];
  const seq = [[{}, 60], [{ right: true }, 150], [{}, 30], [{ left: true }, 20], [{ right: true, jump: true }, 1], [{ right: true }, 70], [{}, 40], [{ down: true }, 20], [{}, 20]];
  const pts = (J) => [J.legF[1], J.legB[1], J.armF[1], J.armB[1], J.head];
  for (const [inp, n] of seq) for (let i = 0; i < n; i++) {
    step(g, inp); t += TICK; const T = knightPose(p, t); const P = smooth ? (kp = smoothPose(kp, T, TICK, p)) : T;
    const cur = { st: p.state, face: p.face, J: pts(knightJoints(P, p.face)) };
    if (prev && prev.st !== cur.st) { let m = 0; for (let k = 0; k < cur.J.length; k++) m = Math.max(m, Math.hypot(cur.J[k][0] * cur.face - prev.J[k][0] * prev.face, cur.J[k][1] - prev.J[k][1])); out.push({ tr: `${prev.st}→${cur.st}`, cm: m * U2M * 100 }); }
    prev = cur;
  }
  return out;
}

test('つなぎ: 補間ありなら状態の切り替わりで関節が 1 フレームに 25cm 以上飛ばない（2D・3D 共通の smoothPose）', () => {
  const raw = pops(false), sm = pops(true);
  assert.ok(Math.max(...raw.map((x) => x.cm)) > 40, '補間なしでは大きく飛ぶ（測り方の確認）');
  for (const x of sm) assert.ok(x.cm < 25, `${x.tr} ${x.cm.toFixed(1)}cm`);
});
