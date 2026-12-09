// 動きのつなぎ目の総当たり点検（自動）: shared/anim/ の時間で決まる形（跳ね・決めのポーズ 3 段・ミス・くるり・口・杭・ばね草・切り返し・走り出し・
// 重心移動・歩き方 2 人・着地の飾り・向き）を 60fps で 1 フレームずつ進め、1 フレームの変化の最大（d1）と、その変化の変わり方の最大（d2＝急に動き出す・止まる）を表にする。
// 使い方: 作品フォルダで node tools/continuity-audit.mjs（ブラウザー不要）。結果は docs/continuity-audit.json。tests/continuity.test.js が同じ表で上限を確かめる
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hopPose, HOP, CHEER, CHEER_SMALL, CHEER_BIG, joyLevel, joySpin } from '../shared/anim/hop.js';
import { hurtPose } from '../shared/anim/hurt.js';
import { talkOpen } from '../shared/anim/mouth.js';
import { ringOut, PEG_POP, SPRING_BOING } from '../shared/anim/react.js';
import { makeReverse, stepReverse, REVERSE, makeStart, stepStart, START } from '../shared/anim/bump.js';
import { makeIdle, stepIdle, IDLE } from '../shared/anim/idle.js';
import { personaPose, PERSONA } from '../shared/anim/persona.js';
import { makeGait, advanceGait } from '../shared/anim/gait.js';
import { makeWobble, stepWobble, LAND_KICK } from '../shared/anim/wobble.js';
import { turnToward } from '../shared/anim/turn.js';

const F = 1 / 60;
const series = (n, f) => Array.from({ length: n }, (_, i) => f(i, i * F));
/** ch: { 名前: 値の列 } から d1・d2 の最大と、その場所（フレーム） */
function measure(ch) {
  const out = {};
  for (const [k, v] of Object.entries(ch)) {
    let d1 = 0, d1At = 0, d2 = 0, d2At = 0;
    for (let i = 1; i < v.length; i++) { const a = Math.abs(v[i] - v[i - 1]); if (a > d1) { d1 = a; d1At = i; } }
    for (let i = 2; i < v.length; i++) { const a = Math.abs(v[i] - 2 * v[i - 1] + v[i - 2]); if (a > d2) { d2 = a; d2At = i; } }
    out[k] = { d1: +d1.toFixed(4), d1At, d2: +d2.toFixed(4), d2At };
  }
  return out;
}
const pose = (arr, keys) => Object.fromEntries(keys.map((k) => [k, arr.map((p) => p[k])]));

export function audit() {
  const rows = {};
  // 跳ね（ばね草、0.35 秒＋着地）: 止まった形から始まり、止まった形で終わる
  rows.hop = measure(pose(series(40, (i, t) => (t <= 0.35 + HOP.L ? hopPose(t, 0.35) : { y: 0, sx: 1, sy: 1 })), ['y', 'sx', 'sy']));
  for (const [name, n] of [['cheerSmall', 1], ['cheer', 3], ['cheerBig', 9]]) {
    const j = joyLevel(n);
    rows[name] = measure({ ...pose(series(40, (i, t) => hopPose(t, j.sec, j.cheer)), ['y', 'sx', 'sy']), spin: series(40, (i, t) => joySpin(j, t)), mouth: series(40, (i, t) => talkOpen(t)) });
  }
  rows.hurt = measure(pose(series(110, (i, t) => hurtPose(t, 1.6)), ['ang', 'sx', 'sy', 'y', 'kb']));
  rows.pegPop = measure({ scale: series(50, (i, t) => 1 + ringOut(t, PEG_POP)) });
  rows.springCoil = measure({ scaleY: series(70, (i, t) => 1 - ringOut(t, SPRING_BOING)) });
  { const st = makeReverse(); rows.reverse = measure({ sy: series(40, (i) => 1 - REVERSE.squash * stepReverse(st, i < 20 ? 0.08 : -0.08, 0, F)) }); }
  { const st = makeStart(); rows.start = measure({ sy: series(40, (i) => 1 - START.squash * stepStart(st, i < 20 ? 0 : 0.08, 0, F)) }); }
  { const st = makeIdle(11); rows.idle = measure({ shift: series(60 * 20, (i) => stepIdle(st, i > 60 * 15, F) * IDLE.shift) }); }
  for (const kind of ['round', 'square']) {
    const st = makeGait(); let x = 0; advanceGait(st, 0, 0, PERSONA[kind]);
    const ps = series(120, () => { x += 5 * F; return personaPose(kind, advanceGait(st, x, 0, PERSONA[kind]), 0.14); });
    rows['walk_' + kind] = measure(pose(ps, ['y', 'sx', 'sy', 'roll']));
  }
  { const s = makeWobble(); s.w += LAND_KICK; rows.landWobble = measure({ ang: series(60, () => stepWobble(s, 0, F)) }); }
  { let a = 0; rows.turn90 = measure({ ang: series(40, () => (a = turnToward(a, Math.PI / 2, F))) }); }
  return rows;
}
// 上限（1 フレーム、60fps）。scale: 縦横の倍率の d1、y: 高さの d1（ばね草の踏み切りは 0.35 秒で 0.7 上がる速い跳ねなので 0.13）、shift: 横ずれ、
// mouth: 口の開き（0.12 秒の音節で開け閉めするのが形）、turnD2: 回転の速さの変わり方（急に回り出す・止まるの目安。回転そのものの速さは見ない）
export const LIMITS = { scale: 0.14, y: 0.13, shift: 0.02, mouth: 0.3, turnD2: 0.2 };
export function check(rows, L = LIMITS) {
  const bad = [];
  for (const [row, chs] of Object.entries(rows)) for (const [c, m] of Object.entries(chs)) {
    const kind = ['sx', 'sy', 'scale', 'scaleY'].includes(c) ? 'scale' : c === 'y' || c === 'kb' ? 'y' : c === 'shift' ? 'shift' : c === 'mouth' ? 'mouth' : 'turn';
    if (kind === 'turn') { if (m.d2 > L.turnD2) bad.push(`${row}.${c} d2 ${m.d2}`); }
    else if (m.d1 > L[kind]) bad.push(`${row}.${c} d1 ${m.d1}`);
  }
  return bad;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const rows = audit();
  writeFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'continuity-audit.json'), JSON.stringify({ at: new Date().toISOString(), fps: 60, limits: LIMITS, rows }, null, 1) + '\n');
  for (const [k, v] of Object.entries(rows)) console.log(k.padEnd(14), Object.entries(v).map(([c, m]) => `${c} d1 ${m.d1} d2 ${m.d2}`).join(' | '));
}
