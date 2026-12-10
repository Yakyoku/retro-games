// 「動き」の観点の自動計測（ルールのシミュレーションだけで測れるもの）
// 使い方: node tests/motion.mjs [出力 json]
// 長さの単位はゲーム内の 1 単位。歩く敵（ウォーカー）の背丈が約 1.6 単位なので、1 単位 ≒ 1 m として本物の目安と比べる。
// 描画の式（2d/sprites2d.js の drawWalker）と同じ式で足の位置を出す。式を変えたらここも合わせる（WALKER_GAIT）。
import { Game } from '../shared/game.js';
import { animDt, FixedStep } from '../shared/loop.js';
import { writeFileSync } from 'node:fs';
import { WALKER_GAIT, drawAngle } from '../shared/gait.js';
import { blink, shipIdle, GLANCE } from '../shared/idle.js';
import { separate, CROWD, chasing, WAIT, brakePose } from '../shared/crowd.js';
import { walkerMood, MOOD, turretMood, TURRET_MOOD, dartMood, DART_MOOD } from '../shared/mood.js';
import { shakeWave, SHAKE_WAVE } from '../shared/shake.js';
import { flinch, FLINCH, crumble, crumbles, CRUMBLE, bossFlinch, BOSS_FLINCH } from '../shared/react.js';
import { flameSway, shipHeft, walkerSway, landSquash, ROLL, LANDING, tipSway, TIP_SWAY, TIP_GAIN, kickEvent, shipKick, KICK, blobJelly, JELLY } from '../shared/sway.js';
import { FACE } from '../shared/face.js';
import { PLAYER } from '../shared/config.js';
import { MEDIUM, trace, mediumLook } from '../shared/medium.js';
import { face, moodFrom, angerLevel, ANGER } from '../shared/face.js';
import { gazeAngle, picoEyes, picoTarget, visorLook, VISOR } from '../shared/gaze.js';
import { ModernSynth } from '../shared/audio/modern.js';
import { makeSkillBot } from './skillbot.mjs';

const out = {};
const TICK = 1 / 60;

// ---- 1・4・9・10: ウォーカーの足（すべり・歩幅と速度・坂での浮き/めり込み・脚の飛び） ----
function walkerRun(stage, seed, ticks) {
  const g = new Game({ stage, difficulty: 'normal', lives: 99, mode: 'practice', seed, invincible: true });
  const feet = new Map();            // id → 前の tick の足の位置
  const S = { slide: [], slideTurn: [], subSlide: [], gap: [], pop: [], flip: 0, turnDeg: [], airPop: [], samples: 0, jumps: [] };
  const sts = new Map();             // id → 描画の状態（向き）
  const jump = new Map();
  for (let n = 0; n < ticks; n++) {
    g.tick({ mx: 0, my: n % 240 < 120 ? 0.3 : -0.3, fire: false });
    g.drainEvents();
    for (const e of g.enemies) {
      if (e.type !== 'walker' || e.dead) continue;
      const st = sts.get(e.id) || sts.set(e.id, {}).get(e.id);
      const half = WALKER_GAIT.feet(e, g, { ...st }, 0.5, 0);   // tick の途中（補間 0.5）の足
      const pos = WALKER_GAIT.feet(e, g, st, 1);
      const prev = feet.get(e.id);
      S.samples++;
      for (let k = 0; k < 2; k++) {
        const f = pos[k];
        if (f.stance && e.jump === 0) {   // 接地しているはずの足（届かず浮いている足も含む）と地面の距離
          const fl = e.anchor === 'f' ? g.floorAt(f.x) : g.ceilAt(f.x);
          S.gap.push(Math.abs(f.y - fl));
        }
        if (prev) {
          const q = prev.pos[k];
          if (f.ground && q.ground && e.jump === 0 && prev.jump === 0) (Math.abs(pos.fc) < 0.999 || Math.abs(prev.fc) < 0.999 ? S.slideTurn : S.slide).push(Math.abs(f.x - q.x));
          if (f.ground && q.ground && half[k].ground && e.jump === 0 && Math.abs(pos.fc) >= 0.999) S.subSlide.push(Math.abs(half[k].x - f.x));
          const d = Math.hypot(f.x - q.x - (e.x - prev.x), f.y - q.y - (e.y - prev.y));
          S.pop.push(d);
          if ((e.jump > 0) !== (prev.jump > 0)) S.airPop.push(d);
        }
      }
      if (prev) { const dA = Math.abs(Math.acos(Math.max(-1, Math.min(1, pos.fc))) - Math.acos(Math.max(-1, Math.min(1, prev.fc)))) * 180 / Math.PI; if (dA > 0) S.turnDeg.push(dA); if (dA >= 30) S.flip++; }
      feet.set(e.id, { pos, x: e.x, y: e.y, jump: e.jump, fc: pos.fc });
      // ジャンプの高さの記録（放物線との差）
      if (e.jump > 0) { if (!jump.has(e.id)) jump.set(e.id, { y0: e.anchor === 'f' ? g.floorAt(e.x) + 0.8 : g.ceilAt(e.x) - 0.8, d: e.anchor === 'f' ? 1 : -1, ys: [] }); jump.get(e.id).ys.push(e.y); }
      else if (jump.has(e.id)) { S.jumps.push(jump.get(e.id)); jump.delete(e.id); }
    }
  }
  return S;
}
const stat = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))]; return { n: a.length, med: +q(0.5).toFixed(4), p95: +q(0.95).toFixed(4), max: +s[s.length - 1].toFixed(4) }; };
{
  const all = { slide: [], slideTurn: [], subSlide: [], turnDeg: [], gap: [], pop: [], airPop: [], flip: 0, samples: 0, jumps: [] };
  for (const [st, sd] of [[1, 3], [2, 5], [4, 7]]) {
    const r = walkerRun(st, sd, 60 * 120);
    for (const k of ['slide', 'slideTurn', 'subSlide', 'turnDeg', 'gap', 'pop', 'airPop', 'jumps']) all[k].push(...r[k]);
    all.flip += r.flip; all.samples += r.samples;
  }
  // 歩幅と速度の比: 接地している間に足が体に対して動いた量 ÷ 体が進んだ量（1.0 で足すべりなし）
  const ratio = WALKER_GAIT.strideRatio();
  // ジャンプ: 高さの 2 階差（重力）が一定か
  const acc = [];
  for (const j of all.jumps) for (let i = 2; i < j.ys.length; i++) acc.push(j.d * (j.ys[i] - 2 * j.ys[i - 1] + j.ys[i - 2]));
  const am = acc.reduce((a, b) => a + b, 0) / (acc.length || 1);
  const asd = Math.sqrt(acc.reduce((a, b) => a + (b - am) ** 2, 0) / (acc.length || 1));
  const heights = all.jumps.map((j) => Math.max(...j.ys.map((y) => j.d * (y - j.y0))));
  out.walker = {
    samples: all.samples,
    slidePerTick: stat(all.slide),                 // 接地中の足が 1 tick で地面に対して動いた量
    footGroundGap: stat(all.gap),                  // 接地中の足と地面（坂・段差）の距離
    footGroundGapOver2cm: +(all.gap.filter((v) => v > 0.02).length / (all.gap.length || 1)).toFixed(4),   // 2cm を超えて浮いた割合
    footPopPerTick: stat(all.pop),                 // 体に対する足の 1 tick の移動量
    footPopOver02: all.pop.filter((v) => v >= 0.2).length,   // 1 tick で 0.2 単位以上動いた回数（飛び）
    footPopAtJumpSwitch: stat(all.airPop),         // 跳ぶ・着地の瞬間の足の飛び
    slideDuringTurn: stat(all.slideTurn),          // 振り向いている間の接地中の足の動き（参考）
    subTickSlide: stat(all.subSlide),              // 補間 0.5 と 1 の間で接地中の足が動いた量
    turnDegPerTick: stat(all.turnDeg),             // 振り向きの 1 tick の角度
    facingFlips: all.flip,                         // 1 tick で 30 度以上向きが変わった回数
    strideRatio: +ratio.toFixed(3),
    jumps: all.jumps.length, jumpTicks: stat(all.jumps.map((j) => j.ys.length)), jumpHeight: stat(heights),
    gravityPerTick2: { mean: +am.toFixed(6), sd: +asd.toFixed(7) },
    crouchTicks: 12, landTicks: 12,
  };
}

// ---- 11・12: 自機の反応と傾き（2D の描画の式: tilt を毎秒 11 の速さで目標へ寄せる） ----
{
  // 傾きは shared/sway.js の shipHeft（2D・3D と同じ式）。上へ 30 tick 押して離す
  const hs = {}, rows = [], all = [];
  for (let i = 0; i < 90; i++) { const r = shipHeft(hs, 0, i < 30 ? -1 : 0, 1, TICK); all.push(r.tilt); if (i <= 30) rows.push(+r.tilt.toFixed(3)); }
  const peakT = Math.max(...all.slice(0, 30)), t90 = rows.findIndex((v) => v >= peakT * 0.9);
  const after = all.slice(30), back = Math.min(...after), settle = after.findIndex((v, i) => after.slice(i).every((w) => Math.abs(w) < 0.02));
  // 加減速の機首の上下: 前へ 20 tick 押して離す
  const ps = {}, pitch = []; for (let i = 0; i < 60; i++) pitch.push(shipHeft(ps, i >= 5 && i < 25 ? 1 : 0, 0, 1, TICK).pitch);
  const tiltBySpeed = [1, 1.5, 2, 2.5].map((m) => { const q = {}; let v = 0; for (let i = 0; i < 120; i++) v = shipHeft(q, 0, -1, m, TICK).tilt; return +v.toFixed(2); });
  out.heft = { tiltPeak: +peakT.toFixed(3), overshootAfterStop: +(-back).toFixed(3), overshootPct: +(-back / peakT * 100).toFixed(1), settleAfterStopSec: +(settle / 60).toFixed(2), pitchOnAccel: +Math.max(...pitch).toFixed(3), pitchOnStop: +Math.min(...pitch).toFixed(3), pitchSettleSec: +(pitch.slice(25).findIndex((v, i, a) => a.slice(i).every((w) => Math.abs(w) < 0.005)) / 60).toFixed(2), tiltAtSpeedLevel: tiltBySpeed };
  const g = new Game({ stage: 1, difficulty: 'normal', lives: 99, mode: 'practice', seed: 1, invincible: true });
  for (let i = 0; i < 200; i++) g.tick({});
  const y0 = g.player.y; g.tick({ my: 1 }); const dy1 = g.player.y - y0;
  let n = 1; while (n < 10) { const y = g.player.y; g.tick({ my: 1 }); if (Math.abs((g.player.y - y) - dy1) > 1e-9) break; n++; }
  const y1 = g.player.y; g.tick({}); const stopDy = g.player.y - y1;
  { // 11・12: 強い出来事で機体が押される（shared/sway.js kickEvent / shipKick）
    const run = (ev) => { const st = {}; kickEvent(st, ev); const r = []; for (let i = 0; i < 90; i++) r.push(shipKick(st, 1 / 60)); 
      const ext = (k) => r.reduce((m, q, i) => (Math.abs(q[k]) > Math.abs(m.v) ? { v: q[k], i } : m), { v: 0, i: 0 });
      const last = r.findLastIndex((q) => Math.hypot(q.dx, q.dy) > 0.01);
      return { peakDx: +ext('dx').v.toFixed(3), peakDy: +ext('dy').v.toFixed(3), peakAtTicks: Math.max(ext('dx').i, ext('dy').i) + 1, pitchMaxRad: +Math.max(...r.map((q) => Math.abs(q.pitch))).toFixed(3), settleSec: +((last + 1) / 60).toFixed(2), maxStepPerTick: +Math.max(...r.map((q, i) => (i ? Math.hypot(q.dx - r[i - 1].dx, q.dy - r[i - 1].dy) : Math.hypot(q.dx, q.dy)))).toFixed(3) }; };
    out.kick = { params: KICK, speedUp: run({ t: 'powerup', item: 'SPEED' }), shieldHit: run({ t: 'shieldhit' }) };
  }
  out.player = { tiltCurve: rows.slice(0, 12), tilt90Ticks: t90, moveStartTicks: dy1 > 0 ? 1 : -1, accelTicks: n >= 10 ? 0 : n, speedPerTick: +dy1.toFixed(4), stopDriftAfterRelease: +stopDy.toFixed(5) };
}

// ---- 13・17・24: 敵ごとの大きさと速さ、同じ群れの動きのばらつき、重なり ----
{
  const types = {};
  let overlaps = 0, pairs = 0, overRaw = 0, overNew = 0; const byPair = {}; const offStep = []; let offN = 0, offJerk = 0; const yieldPairs = new Map(), yieldShips = new Set(); const waitOn = [], waitOff = []; let yieldTicks = 0, yieldAll = 0, yN = 0, yClR = 0, yClV = 0;   // 見た目のずらしの 1 tick の動き（がたつかないか）
  const waves = new Map();
  for (let st = 1; st <= 7; st++) {
    const g = new Game({ stage: st, difficulty: 'normal', lives: 99, mode: 'practice', seed: 11 + st, invincible: true });
    const last = new Map(), dst = new Map(), offPrev = new Map();   // dst: 描画の向き（shared/gait.js drawAngle）
    for (let n = 0; n < 60 * 150 && !g.boss; n++) {
      g.tick({ my: Math.sin(n / 50) * 0.5 });
      g.drainEvents();
      const list = g.enemies.filter((e) => !e.dead && !e.boss);
      for (const e of list) {
        if (e.ang !== undefined) { const st = dst.get(e.id) || dst.set(e.id, {}).get(e.id); drawAngle(e, st, 1 / 60); }
        const l = last.get(e.id);
        if (l) {
          const v = Math.hypot(e.x - l.x - (g.scrollD || 0) * 0, e.y - l.y) * 60;
          const T = (types[e.type] ||= { r: e.r, v: [], turn: [], drawn: [] });
          T.v.push(v);
          if (l.ang !== undefined && e.ang !== undefined) { let d = Math.abs(e.ang - l.ang); if (d > Math.PI) d = 2 * Math.PI - d; T.turn.push(d * 180 / Math.PI); }
          if (l.da !== undefined) { let d = Math.abs(dst.get(e.id).da - l.da); if (d > Math.PI) d = 2 * Math.PI - d; T.drawn.push(d * 180 / Math.PI); }
        }
        last.set(e.id, { x: e.x, y: e.y, ang: e.ang, da: dst.get(e.id)?.da });
        if (e.type === 'dart') { const w = `${st}:${Math.round(e.t === 1 ? e.x : -1)}`; }
      }
      // 重なり: 描画と同じく見た目の位置（shared/crowd.js で離した位置）で数える。描かれない待機中（delay）は除く
      separate(g.enemies, (e) => e._m || (e._m = {}), 1 / 60);
      for (const e of g.enemies) if (e._m && e._m.cx !== undefined) { const p = offPrev.get(e.id); if (p) { const ax = e._m.cx - p[0], ay = e._m.cy - p[1]; offStep.push(Math.hypot(ax, ay)); if (p[2] !== undefined) { offN++; if (Math.hypot(ax - p[2], ay - p[3]) > 0.03) offJerk++; } } offPrev.set(e.id, [e._m.cx, e._m.cy, p ? e._m.cx - p[0] : undefined, p ? e._m.cy - p[1] : undefined]); }
      const vis = list.filter((e) => !(e.delay > 0));
      const chase = (f, l) => chasing(f, l) > 0;   // shared/crowd.js と同じ判定
      for (const e of vis) if (e._m && CROWD.types[e.type]) { yieldAll++; if (vis.some((l) => l !== e && l._m && l.type === e.type && chase(e, l))) { yieldTicks++; yieldShips.add(st + ':' + e.id); } }
      for (const f of vis) if (f._m && CROWD.types[f.type] && f.type !== 'rock') for (const l of vis) { if (l === f || !l._m || l.type !== f.type || !chase(f, l)) continue; const k = st + ':' + f.id + ':' + l.id;
        const dr = Math.hypot(f.x - l.x, f.y - l.y), dv = Math.hypot(f.x + f._m.cx - l.x - l._m.cx, f.y + f._m.cy - l.y - l._m.cy); if (dr > 2) continue;
        const q = yieldPairs.get(k) || { rule: 99, vis: 99 }; if (dr < q.rule) { q.rule = dr; q.vis = dv; } if (q.t === yN - 1) { yClR += q.dr - dr; yClV += q.dv - dv; } q.dr = dr; q.dv = dv; q.t = yN; yieldPairs.set(k, q); }
      yN++;
      for (const e of vis) if (e._m && e.type === 'dart') { const c = vis.some((l) => l !== e && l.type === 'dart' && chase(e, l)); (c ? waitOn : waitOff).push(e._m.wait || 0); }
      const P = (e) => CROWD.types[e.type] && e._m ? [e.x + (e._m.cx || 0), e.y + (e._m.cy || 0)] : [e.x, e.y];
      for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
        const a = vis[i], b = vis[j]; if (a.parent || b.parent || a.keep || b.keep) continue;
        pairs++;
        const [ax, ay] = P(a), [bx, by] = P(b);
        if (Math.hypot(ax - bx, ay - by) < (a.r + b.r) * 0.6) { const kk = [a.type, b.type].sort().join('+'); byPair[kk] = (byPair[kk] || 0) + 1; overlaps++; if (Math.hypot(a.x - b.x, a.y - b.y) >= (a.r + b.r) * 0.6) overNew++; }
        if (Math.hypot(a.x - b.x, a.y - b.y) < (a.r + b.r) * 0.6) overRaw++;
      }
    }
  }
  out.enemies = Object.fromEntries(Object.entries(types).map(([k, T]) => [k, { r: T.r, speed: stat(T.v), turnDegPerTick: stat(T.turn), drawnTurnDegPerTick: stat(T.drawn) }]));
  { // 17: 大きさと速さ。自分で動く種類の速さ（中央値）と大きさの順位相関、体の長さ/秒、二脚のフルード数と歩数
    const self = Object.entries(types).filter(([k, T]) => T.v.length > 50 && !['rock', 'pebble', 'vent', 'popper', 'piston', 'hatch'].includes(k))
      .map(([k, T]) => { const v = T.v.slice().sort((a, b) => a - b), med = v[Math.floor(v.length / 2)]; return { k, r: T.r, v: med }; }).filter((q) => q.v > 0.5);
    const rank = (a) => { const s = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]), r = []; s.forEach(([, i], j) => (r[i] = j)); return r; };
    const rr = rank(self.map((q) => q.r)), rv = rank(self.map((q) => q.v)), n = self.length;
    const rho = 1 - 6 * rr.reduce((a, x, i) => a + (x - rv[i]) ** 2, 0) / (n * (n * n - 1));
    const v = 3.2, L = WALKER_GAIT.REACH, cyc = 2 * WALKER_GAIT.A / WALKER_GAIT.DUTY;
    out.sizeSpeed = { selfMoving: self.map((q) => ({ type: q.k, r: q.r, speed: +q.v.toFixed(2), bodyLengthsPerSec: +(q.v / (2 * q.r)).toFixed(1) })).sort((a, b) => a.r - b.r), spearmanSizeVsSpeed: +rho.toFixed(2),
      walker: { speed: v, legLength: L, froude: +(v * v / (9.8 * L)).toFixed(2), duty: WALKER_GAIT.DUTY, gait: WALKER_GAIT.DUTY < 0.5 ? '走り（両足が浮く瞬間あり）' : '歩き', stepsPerSec: +(2 * v / cyc).toFixed(2), strideLegLengths: +(cyc / L).toFixed(2), stepsPerSecWithOldDuty055: +(2 * v / (2 * WALKER_GAIT.A / 0.55)).toFixed(2) },
      falling: 'rock・pebble は落ちる物（重力で速くなる）なので自分で動く種類から外した。落下の重力の値はルールなので変えない' };
  }
  { // 道をゆずる: 後ろの機が絵だけ下がった組で、いちばん近づいた時の距離（ルールの位置 → 見た目の位置）
    const inc = [...yieldPairs.values()].filter((q) => q.rule < 9).map((q) => q.vis - q.rule).sort((a, b) => a - b);
    out.crowdYield = { pairs: inc.length, yieldTickRatio: +(yieldTicks / (yieldAll || 1)).toFixed(4), closestGapGainMed: inc.length ? +inc[inc.length >> 1].toFixed(3) : null, gainP10: inc.length ? +inc[Math.floor(inc.length * 0.1)].toFixed(3) : null, waitWhileChasing: (() => { const m = (a) => a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(3) : null; return { chasingMean: m(waitOn), otherMean: m(waitOff), chasingTicks: waitOn.length, otherOver03: +(waitOff.filter((w) => w > 0.3).length / (waitOff.length || 1)).toFixed(4), flameLenAtMeanWait: +(1 - 0.65 * m(waitOn)).toFixed(3), noseUpDegAtMeanWait: +(brakePose(m(waitOn)).pitch * 180 / Math.PI).toFixed(1), flapAtMeanWait: +brakePose(m(waitOn)).flap.toFixed(3), noseUpDegOtherMean: +(waitOff.reduce((x, w) => x + brakePose(w).pitch, 0) / (waitOff.length || 1) * 180 / Math.PI).toFixed(2) }; })(), ships: yieldShips.size, closingSpeedVisOverRule: +(yClV / (yClR || 1)).toFixed(3),
      note: '同じ向きで後ろの機が前の機に追いつく組（ルールの位置で選ぶ）。closingSpeedVisOverRule は追いつく間の近づく速さ（見た目 ÷ ルール、1 より小さいほど後ろの機が待っているように見える）。gain は組ごとの最接近距離が見た目でどれだけ開いたか（単位）' };
  }
  out.enemyOverlap = { pairs, overlaps, ratio: +(overlaps / (pairs || 1)).toFixed(4), withoutSeparation: overRaw, ratioWithout: +(overRaw / (pairs || 1)).toFixed(4), byPair,
    offsetStep: (() => { const v = offStep.sort((a, b) => a - b); return { p99: +v[Math.floor(v.length * 0.99)].toFixed(4), max: +v[v.length - 1].toFixed(4), jerkRatio: +(offJerk / (offN || 1)).toFixed(5), note: '1 tick のずらしの変化（単位）。jerkRatio は向きが 0.03 以上急に変わった tick の割合' }; })() };
}

// ---- 7・21: 待機（自機の浮遊・翼の揺れ）と、ピコのまばたきの間隔 ----
{
  const bl = [];
  for (let i = 0; i < 2; i++) {
    const st = {}; let was = false, t0 = -1, start = 0; const iv = [], dur = [];
    for (let n = 0; n < 60 * 300; n++) { const t = 10 + n / 60, b = blink(st, t, i + 1); if (b && !was) { if (t0 >= 0) iv.push(t - t0); t0 = t; start = t; } if (!b && was) dur.push(t - start); was = b; }
    bl.push({ iv, dur });
  }
  const iv = bl.flatMap((b) => b.iv), dur = bl.flatMap((b) => b.dur);
  const m = iv.reduce((a, b) => a + b, 0) / iv.length, sd = Math.sqrt(iv.reduce((a, b) => a + (b - m) ** 2, 0) / iv.length);
  const st = {}; const dys = [], rocks = []; let inRock = false, last = -1;
  for (let n = 0; n < 60 * 120; n++) { const t = n / 60, r = shipIdle(st, t, 1 / 60, n < 60); dys.push(r.dy); const on = Math.abs(r.roll) > 0.005; if (on && !inRock && t - last > 1.5) { if (last >= 0) rocks.push(+(t - last).toFixed(2)); last = t; } inRock = on; }
  const after = dys.slice(120);
  // 周りを見るしぐさ: 2 分止まって、上に敵がいる想定（lookY=0.8）
  { const s2 = {}; const gl = []; let on = false, t0 = 0, pk = 0, lastOn = -1; const gaps = [];
    for (let n = 0; n < 60 * 120; n++) { const t = n / 60, r = shipIdle(s2, t, 1 / 60, n < 60, 0.8); const a = Math.abs(r.look);
      if (a > 0.002 && !on) { on = true; t0 = t; pk = 0; if (lastOn >= 0) gaps.push(+(t - lastOn).toFixed(2)); lastOn = t; }
      if (on) pk = Math.max(pk, r.look); if (on && a <= 0.002) { on = false; gl.push({ dur: +(t - t0).toFixed(2), peak: +pk.toFixed(3) }); } }
    out.idleGlance = { params: GLANCE, count: gl.length, first: gl.slice(0, 3), intervalsSec: gaps.slice(0, 8), signFollowsTarget: gl.every((x) => x.peak > 0) }; }
  out.idle = {
    blinkInterval: { n: iv.length, mean: +m.toFixed(2), sd: +sd.toFixed(2), min: +Math.min(...iv).toFixed(2), max: +Math.max(...iv).toFixed(2), doubleBlinks: iv.filter((v) => v < 0.5).length },
    blinkDuration: stat(dur),
    shipBobRange: +(Math.max(...after) - Math.min(...after)).toFixed(3),
    shipWingRockIntervals: rocks,
    idleStartsAfterSec: +((dys.findIndex((v, i) => i > 60 && Math.abs(v) > 0.002) - 60) / 60).toFixed(2),
  };
}

// ---- 15: 当たった向きのひるみ（自動操縦で撃って、被弾ごとにひるみの向きと弾の向きの角度差・押される量を記録） ----
{
  const ang = [], amp = {}, tiltT = {}, tiltSign = [], deaths = { n: 0, dir: 0 }, kinds = new Set(), cr = { n: 0, small: 0, notFound: 0, frames: [], dirErr: [], tilt: [], types: {} };
  for (const st of [1, 3, 5]) {
    const g = new Game({ stage: st, difficulty: 'normal', lives: 99, mode: 'practice', seed: 21 + st, invincible: true });
    g.debugFullPower?.();
    const bot = makeSkillBot(), S = new Map();
    for (let n = 0; n < 60 * 90 && !g.boss; n++) {
      g.tick(bot(g));
      for (const ev of g.drainEvents()) if (ev.t === 'explode' && ev.by) {
        deaths.n++; if (ev.hvx || ev.hvy) deaths.dir++;
        // 撃破の崩れ（2D・3D の render と同じ探し方: 倒れた敵をルールの位置と種類で見つける）
        const e = g.enemies.concat(S.prevList || []).find((q) => q.dead && q.type === ev.kind && Math.abs(q.x - ev.x) < 1e-6 && Math.abs(q.y - ev.y) < 1e-6);
        if (!e) { cr.notFound++; continue; }
        if (!crumbles(e)) { cr.small++; continue; }
        const w = { hvx: ev.hvx, hvy: ev.hvy, anchor: !!e.anchor }; let c, last = null, fr = 0; while ((c = crumble(w, 1 / 60))) { last = c; fr++; }
        cr.n++; cr.frames.push(fr); (cr.types[e.type] = (cr.types[e.type] || 0) + 1);
        if (last && (ev.hvx || ev.hvy)) { let d = Math.abs(Math.atan2(last.dy + (w.anchor ? 0 : 0.12), last.dx) - Math.atan2(ev.hvy, ev.hvx)); if (d > Math.PI) d = 2 * Math.PI - d; cr.dirErr.push(d * 180 / Math.PI); cr.tilt.push(Math.abs(last.rot)); }
      }
      S.prevList = g.enemies.slice();
      for (const e of g.enemies) {
        if (e.dead || e.boss) continue;
        const s = S.get(e.id) || S.set(e.id, {}).get(e.id), hn = s.hn || 0;
        const f = flinch(s, e, 1 / 60);
        if ((e.hitN || 0) !== hn && f) {
          // 押される向き（2 フレーム目で最大になる向き）と弾の速度の角度差
          const a1 = Math.atan2(s.ky, s.kx), a2 = Math.atan2(e.hitVy || 0, e.hitVx || 1); let d = Math.abs(a1 - a2); if (d > Math.PI) d = 2 * Math.PI - d;
          ang.push(d * 180 / Math.PI);
          const key = `${e.type}/${e.hitD}`; (amp[key] ||= []).push(+s.ka.toFixed(3)); kinds.add(Math.round(a2 * 180 / Math.PI / 15) * 15);
          (tiltT[e.type] ||= []).push(+Math.abs(s.kr || 0).toFixed(3)); if (s.kr) tiltSign.push(Math.sign(s.kr) === -Math.sign(s.kx) ? 1 : 0);
        }
      }
    }
  }
  const amps = Object.fromEntries(Object.entries(amp).slice(0, 12).map(([k, v]) => [k, v[0]]));
  out.crumble = { params: CRUMBLE, deaths: deaths.n, crumbled: cr.n, smallNoCrumble: cr.small, notFound: cr.notFound, byType: cr.types, frames: stat(cr.frames), pushVsShotDeg: stat(cr.dirErr), tiltRad: stat(cr.tilt) };
  out.flinch = { tiltByType: Object.fromEntries(Object.entries(tiltT).map(([k, v]) => [k, Math.max(...v)])), tiltTopFollowsShot: tiltSign.length ? +(tiltSign.reduce((a, b) => a + b, 0) / tiltSign.length).toFixed(3) : null, hits: ang.length, angleDiffDeg: stat(ang), pushByTypeAndDamage: amps, hitDirectionsDeg: [...kinds].sort((a, b) => a - b), deaths: deaths.n, deathsWithDirection: deaths.dir, outTicks: 2, backTicks: 8 };
}

// ---- 22: 揺れ物（触手の先端・ピコの光の尾）。shared/sway.js tipSway ----
{
  // ① 一定の速さで 1 秒動いて止めた時: 行き過ぎ・収まるまで
  const step = (speed) => { const st = {}; let y = 0; const rows = [];
    for (let n = 0; n < 60 * 3; n++) { if (n < 60) y += speed / 60; rows.push(tipSway(st, 0, y, 1 / 60).ly); }
    const peak = rows[59], after = rows.slice(60), over = Math.max(0, ...after.map((v) => -v * Math.sign(peak))) / Math.abs(peak);
    let settle = after.length; for (let i = after.length - 1; i >= 0; i--) if (Math.abs(after[i]) > Math.abs(peak) * 0.05) { settle = i + 1; break; }
    return { lagUnits: +peak.toFixed(3), overshootPct: +(over * 100).toFixed(1), settleSec: +(settle / 60).toFixed(2), lag63Ticks: rows.findIndex((v) => Math.abs(v) >= Math.abs(peak) * 0.63) }; };
  // ② 実際の触手（ルールのまま動かす）の先端に付けた時の伸び
  const tip = { tips: 0, ticks: 0, speed: [], lag: [], maxStep: 0 };
  for (const stage of [5, 6]) {
    const g = new Game({ stage, difficulty: 'normal', lives: 99, mode: 'practice', seed: 3, invincible: true });
    const S = new Map();
    for (let n = 0; n < 60 * 150 && !g.boss; n++) {
      g.tick({ my: Math.sin(n / 40) * 0.8 }); g.drainEvents();
      for (const e of g.enemies) if (e.type === 'tentacle' && !e.dead) {
        let s = S.get(e.id); if (!s) { S.set(e.id, s = { st: {}, l: null }); tip.tips++; }
        const r = tipSway(s.st, e.x, e.y, 1 / 60, TIP_GAIN.tentacle); tip.ticks++;
        if (s.l && Math.hypot(e.x - s.l.x, e.y - s.l.y) <= TIP_SWAY.jump) { tip.speed.push(Math.hypot(e.x - s.l.x, e.y - s.l.y) * 60); tip.lag.push(r.m); tip.maxStep = Math.max(tip.maxStep, Math.hypot(r.lx - s.l.lx, r.ly - s.l.ly)); }
        s.l = { x: e.x, y: e.y, lx: r.lx, ly: r.ly };
      }
    }
  }
  // ③ ピコ（オプション）: 自機が上へ 1 秒動いて止まった時の尾（画面上の位置で計算。自機の速さ 8 単位/秒）
  const pico = step(8);
  out.tipSway = { params: TIP_SWAY, tentacleStep4: step(4), picoStep8: pico, tentacleLive: { tips: tip.tips, ticks: tip.ticks, tipSpeed: stat(tip.speed), stretch: stat(tip.lag), maxStretchStepPerTick: +tip.maxStep.toFixed(4) } };
}

// ---- 22: 揺れ物（推進炎のなびき）。上へ 1 秒動いてから止めた時の曲がりの変化 ----
{
  const st = {}; const rows = [];
  flameSway(st, 0, 0.72, 1 / 60);   // 止まった状態から始める
  for (let n = 0; n < 60 * 3; n++) { const vy = n < 60 ? 1 : 0; const r = flameSway(st, vy, 0.72, 1 / 60); rows.push(r.bend); }
  const peak0 = rows[59], after = rows.slice(60);
  const lag63 = rows.findIndex((v) => v >= peak0 * 0.63);
  const minAfter = Math.min(...after), overshoot = Math.max(0, -minAfter) / peak0;
  let settle = after.length; for (let i = after.length - 1; i >= 0; i--) if (Math.abs(after[i]) > peak0 * 0.05) { settle = i + 1; break; }
  out.sway = { bendAtSpeedRad: +peak0.toFixed(3), lagTo63pctTicks: lag63, overshootAfterStopPct: +(overshoot * 100).toFixed(1), settleAfterStopSec: +(settle / 60).toFixed(2), curve: after.filter((_, i) => i % 6 === 0).slice(0, 10).map((v) => +v.toFixed(3)) };
}

// ---- 14: ウォーカーのバイザーの光・石像の目の芯の光が自機を追う（shared/gaze.js visorLook。実際の面でルールのまま動かす）----
{
  const err = [], step = [], wid = new Set(), heads = new Set(); let ticks = 0;
  for (const stage of [1, 2, 3, 4]) {
    const g = new Game({ stage, difficulty: 'normal', lives: 99, mode: 'practice', seed: 21 + stage, invincible: true });
    const S = new Map();
    for (let n = 0; n < 60 * 150 && !g.boss; n++) {
      g.tick({ my: Math.sin(n / 45) * 0.8 }); g.drainEvents();
      for (const e of g.enemies) if ((e.type === 'walker' || e.type === 'stonehead') && !e.dead && g.onScreen(e.x, e.y, 0)) {
        const dir = e.anchor === 'c' ? -1 : 1, sh = e.type === 'stonehead', ex = e.x - (sh ? 0.55 : 0), ey = e.y + (sh ? 1.0 : 0.23) * dir;
        (sh ? heads : wid).add(stage * 1000 + e.id);
        let s = S.get(e.id); if (!s) S.set(e.id, s = { st: {}, l: null });
        const r = visorLook(s.st, ex, ey, g.player.x, g.player.y, 1 / 60); ticks++;
        const want = Math.atan2(g.player.y - ey, g.player.x - ex);
        if (s.l) { err.push(Math.abs(Math.atan2(Math.sin(want - r.a), Math.cos(want - r.a))) * 180 / Math.PI); step.push(Math.hypot(r.ox - s.l.ox, r.oy - s.l.oy)); }
        s.l = r;
      }
    }
  }
  out.visor = { walkers: wid.size, stoneheads: heads.size, ticks, range: VISOR, angleErrDeg: stat(err), pointStepPerTick: stat(step) };
}

// 面ごとの空気: 2D の爆発と同じ値の破片（速さ 5・上へ +1.5、重力 9、抵抗 0.35）と煙（上へ 0.55、重力 -0.3、抵抗 0.4）の 1 秒後
{
  const st = {};
  for (const [id, M] of Object.entries(MEDIUM)) {
    const d = trace(M, 5, 1.5, 9, 0.35, 1), d0 = trace(M, 5, 1.5, 9, 0.35, 0.25), sm = trace(M, -0.6, 0.55, -0.3, 0.4, 1, true);
    st[id] = { name: M.name, debrisDrop1s: +(-d.y).toFixed(2), debrisSpeedKeep1s: +(Math.hypot(d.vx, d.vy) / Math.hypot(d0.vx, d0.vy)).toFixed(2), debrisRun1s: +d.x.toFixed(2), smokeRise1s: +sm.y.toFixed(2), smokeDrift1s: +sm.x.toFixed(2), look: { smoke: mediumLook(M, true), debris: mediumLook(M, false) } };
  }
  out.medium = st;
}

// ピコの表情の移り変わり: 合図から表情が 90% に寄るまで・戻り始め・戻り終わり・1 フレームの最大の変化
{
  const run = (ev) => {
    const st = {}; let mood = null, t = 0; const rows = [];
    for (let k = 0; k < 120; k++) { if (k === 6) mood = moodFrom(ev, t); const F = face(st, mood, t, false, TICK); rows.push(F); t += TICK; }
    const key = ev.t === 'powerup' ? 'happy' : 'wow', v = rows.map((r) => r[key]), peak = Math.max(...v);
    const up90 = v.findIndex((x) => x >= peak * 0.9) - 6, last = v.length - 1 - v.slice().reverse().findIndex((x) => x >= peak * 0.999), off = v.findIndex((x, i) => i > last && x <= 0.01);
    let maxStep = 0; for (let i = 1; i < v.length; i++) maxStep = Math.max(maxStep, Math.abs(v[i] - v[i - 1]));
    return { peak: +peak.toFixed(2), to90pctSec: +(up90 / 60).toFixed(2), holdSec: +((last - 6 - up90) / 60).toFixed(2), backSec: +((off - last) / 60).toFixed(2), maxStepPerFrame: +maxStep.toFixed(3) };
  };
  { // ボスの怒りの移り変わり（shared/face.js angerLevel）: 体力が 1/3 を切った瞬間から
    const st = {}, a = []; for (let i = 0; i < 40; i++) a.push(angerLevel(st, true, 1 / 60));
    const steps = a.map((v, i) => v - (a[i - 1] || 0));
    out.anger = { durSec: ANGER.dur, to50pctSec: +((a.findIndex((v) => v >= 0.5) + 1) / 60).toFixed(3), to95pctSec: +((a.findIndex((v) => v >= 0.95) + 1) / 60).toFixed(3), maxStepPerFrame: +Math.max(...steps).toFixed(3), firstFrame: +a[0].toFixed(4), curve: a.filter((_, i) => i % 3 === 0).map((v) => +v.toFixed(2)) };
  }
  out.face = { happySmall: run({ t: 'powerup', item: 'SPEED' }), happyBig: run({ t: 'powerup', item: 'OPTION' }), wow: run({ t: 'shieldhit' }) };
}

// 14 視線: ボスの目（原点）が自機を追う。①自機が上下に往復（速さ 8、距離 10）②自機が反対側へ瞬間移動（復活のような大きな飛び）
{
  const st = {}, err = [], rates = []; let prev = null;
  for (let i = 0; i < 600; i++) {
    const t = i / 60, py = 6 * Math.sin(t * 8 / 6 / 2), a = gazeAngle(st, 0, 0, -10, py, TICK), want = Math.atan2(py, -10);
    if (prev !== null) rates.push(Math.abs(Math.atan2(Math.sin(a - prev), Math.cos(a - prev))) * 60);
    if (i > 60) err.push(Math.abs(Math.atan2(Math.sin(want - a), Math.cos(want - a))) * 180 / Math.PI);
    prev = a;
  }
  const j = {}; gazeAngle(j, 0, 0, -10, 8, TICK); for (let i = 0; i < 60; i++) gazeAngle(j, 0, 0, -10, 8, TICK);
  const target = Math.atan2(-8, -10); let reach = -1, mx = 0, last = j.a;
  for (let i = 0; i < 120; i++) { const a = gazeAngle(j, 0, 0, -10, -8, TICK); mx = Math.max(mx, Math.abs(Math.atan2(Math.sin(a - last), Math.cos(a - last))) * 60); last = a; if (reach < 0 && Math.abs(Math.atan2(Math.sin(target - a), Math.cos(target - a))) < 0.05) reach = i + 1; }
  out.gaze = { pursuitErrDeg: stat(err), pursuitRateRadPerSec: stat(rates), jumpReachSec: +(reach / 60).toFixed(2), jumpMaxRateRadPerSec: +mx.toFixed(1), jumpDeg: +(Math.abs(Math.atan2(16, 0)) * 0 + 2 * Math.atan2(8, 10) * 180 / Math.PI).toFixed(1) };
}

// 21 ピコの目: 全装備で 1 面を 60 秒。注目先（カプセル・敵・前）ごとの割合、目の向きと注目先の角度差、目の回る速さ
{
  const g = new Game({ stage: 1, difficulty: 'normal', lives: 99, mode: 'practice', seed: 5, invincible: true });
  g.debugFullPower && g.debugFullPower();
  const st = {}, kinds = {}, err = [], rate = []; let prev = null; const found = []; let fpk = 0, fon = false, fk = 0, fstep = 0;
  for (let n = 0; n < 3600; n++) {
    g.tick({ my: Math.sin(n / 70) * 0.6, fire: n % 20 < 10 }); g.drainEvents();
    if (!g.power.options) continue;
    const o = g.optionPos(0), e = picoEyes(st, g, o.x, o.y, TICK), t = picoTarget(g, o.x, o.y);
    kinds[e.kind] = (kinds[e.kind] || 0) + 1;
    if (e.big > 0) { if (!fon) { fon = true; fk = 0; fpk = 0; } fk++; fpk = Math.max(fpk, e.big); } else if (fon) { fon = false; found.push({ peak: +fpk.toFixed(3), ticks: fk }); }
    const want = Math.atan2(t.y - o.y, t.x - o.x); err.push(Math.abs(Math.atan2(Math.sin(want - e.a), Math.cos(want - e.a))) * 180 / Math.PI);
    if (prev !== null) rate.push(Math.abs(Math.atan2(Math.sin(e.a - prev), Math.cos(e.a - prev))) * 60);
    prev = e.a;
  }
  out.picoEyes = { ticks: err.length, targetShare: kinds, angleErrDeg: stat(err), rateRadPerSec: stat(rate), found: { count: found.length, first: found.slice(0, 3), maxStep: +Math.max(...found.map(() => 0.25 / Math.round(0.06 * 60))).toFixed(3) } };
}

// 31 ウォーカーの胴とアンテナ: 歩き（速さ 2.4）→ 1 秒後に止まる → 着地（腰が 0.3 下がって戻る）
{
  const st = {}, L = [], A = [], B = [];
  for (let i = 0; i < 240; i++) {
    const vx = i < 60 ? -2.4 : 0, by = i >= 150 && i < 156 ? -0.3 : 0;
    const r = walkerSway(st, vx, by, TICK); L.push(r.lean); A.push(r.ant); B.push(r.by);
  }
  const lean0 = L[59], after = L.slice(60, 150), peak = Math.max(0, ...after.map((v) => -Math.sign(lean0) * v));
  const settle = (a, eps) => a.findIndex((v, i) => a.slice(i).every((w) => Math.abs(w) < eps));
  const antA = A.slice(60, 150), body = B.slice(150, 240);
  out.walkerSway = { leanWalkRad: +lean0.toFixed(3), leanOvershootAfterStopRad: +peak.toFixed(3), leanOvershootPct: +(peak / Math.abs(lean0) * 100).toFixed(0), leanSettleSec: +(settle(after, 0.005) / 60).toFixed(2), antennaPeakRad: +Math.max(...antA.map(Math.abs)).toFixed(3), antennaSettleSec: +(settle(antA, 0.01) / 60).toFixed(2), bodyLagMin: +Math.min(...body).toFixed(3), bodyLagTicks: body.findIndex((v) => v === Math.min(...body)) };
}

// 5 着地の沈み込み: 実際のゲームで跳んだウォーカーの着地の速さごとに、沈む深さと長さ（全面）
{
  const rows = [];
  for (let st = 1; st <= 7; st++) {
    const g = new Game({ stage: st, difficulty: 'normal', lives: 99, mode: 'practice', seed: 21 + st, invincible: true }); const S = new Map();
    for (let n = 0; n < 60 * 150 && !g.boss; n++) {
      g.tick({ my: Math.sin(n / 50) * 0.5 }); g.drainEvents();
      for (const e of g.enemies) { if (e.type !== 'walker' || e.dead) continue; const s = S.get(e.id) || S.set(e.id, { st: {}, sqMax: 0, t: 0, on: false }).get(e.id);
        const r = landSquash(s.st, e.jump > 0, Math.abs(e.vyj || 0) * 60, TICK);
        if (r.sq > 0) { if (!s.on) { s.on = true; s.sqMax = 0; s.t = 0; s.k = r.k; } s.sqMax = Math.max(s.sqMax, r.sq); s.t++; }
        else if (s.on) { s.on = false; rows.push({ k: +s.k.toFixed(2), depth: +s.sqMax.toFixed(2), ticks: s.t }); } }
    }
  }
  const by = (lo, hi) => { const a = rows.filter((r) => r.k >= lo && r.k < hi); return a.length ? { n: a.length, depth: +(a.reduce((x, r) => x + r.depth, 0) / a.length).toFixed(2), ticks: +(a.reduce((x, r) => x + r.ticks, 0) / a.length).toFixed(1) } : null; };
  out.landing = { landings: rows.length, small: by(0, 0.9), flat: by(0.9, 1.15), drop: by(1.15, 9), kRange: [Math.min(...rows.map((r) => r.k)), Math.max(...rows.map((r) => r.k))] };
}

// 26 足音のタイミング: 着地した tick と足音の合図の tick の差（全面）、足音の波形の立ち上がり（音源で書き出して測る）
{
  const diffs = []; let lands = 0, sfxN = 0, offscreen = 0;
  for (let st = 1; st <= 7; st++) {
    const g = new Game({ stage: st, difficulty: 'normal', lives: 99, mode: 'practice', seed: 31 + st, invincible: true }); const prev = new Map();
    for (let n = 0; n < 60 * 150 && !g.boss; n++) {
      g.tick({ my: Math.sin(n / 50) * 0.5 }); const ev = g.drainEvents().filter((x) => x.t === 'sfx' && x.n === 'walker_land');
      for (const e of g.enemies) { if (e.type !== 'walker') continue; const was = prev.get(e.id); prev.set(e.id, e.jump);
        if (was > 0 && e.jump === 0) { lands++; const m = ev.find((x) => Math.abs(x.x - e.x) < 1e-6); if (m) { sfxN++; diffs.push(0); } else if (!g.onScreen(e.x, e.y, 1)) offscreen++; else diffs.push(99); } }
    }
  }
  const sy = new ModernSynth(48000); sy.sfx('walker_land'); const L = new Float32Array(48000), R = new Float32Array(48000); sy.renderStereo(L, R);
  let peak = 0; for (const v of L) peak = Math.max(peak, Math.abs(v)); const on = L.findIndex((v) => Math.abs(v) > peak * 0.1), pk = L.findIndex((v) => Math.abs(v) === peak);
  out.footstep = { landings: lands, withSound: sfxN, offscreenSilent: offscreen, frameDiff: stat(diffs), onsetMs: +(on / 48).toFixed(1), peakMs: +(pk / 48).toFixed(1), frameMs: 16.7 };
}

// 28 アニメの原則: 主な動作ごとの「ため・本動作・余韻」のフレーム数（60fps）。値は各部品の定数と、上の計測から
{
  const F = (sec) => Math.round(sec * 60);
  const jt = out.walker?.jumpTicks?.med ?? null, fl = out.landing?.flat?.ticks ?? null;
  const rows = [
    { act: 'ウォーカーの跳び', pre: 12, main: jt, post: fl, note: 'しゃがみ（ルール）→ 空中 → 着地の沈み込み（落差に比例）' },
    { act: '自機の面クリアの回転', pre: ROLL.start - ROLL.pre, main: ROLL.end - ROLL.start, post: ROLL.post - ROLL.end, note: '沈んで機首を上げる → 1 回転 → 浮いて揺れて戻る' },
    { act: '自機の登場', pre: null, main: PLAYER.enterTicks, post: F(0.6), note: '画面外から入る（ため不要）→ 翼を 2 回振る' },
    { act: '敵のひるみ', pre: 0, main: F(FLINCH.out), post: F(FLINCH.back), note: '当たった瞬間に押される（ためなし＝反応）→ 戻る' },
    { act: 'ピコのうれしい顔', pre: 0, main: F(FACE.attack), post: F(FACE.release), note: '0.2 秒で寄せ、0.7 秒残して 0.35 秒で戻す' },
    { act: '自機の傾き（上下）', pre: 0, main: out.player?.tilt90Ticks ?? null, post: Math.round((out.heft?.settleAfterStopSec ?? 0) * 60), note: '押すと遅れて傾き、離すと小さく戻る' },
    { act: 'ボスの撃破', pre: null, main: 144, post: 51, note: '連鎖する爆発（約 2.4 秒）→ 煙だけの間（約 0.85 秒、評価は 195 tick）→ 評価' },
  ];
  for (const r of rows) { r.preRatio = r.pre != null && r.main ? +(r.pre / r.main).toFixed(2) : null; r.postRatio = r.post != null && r.main ? +(r.post / r.main).toFixed(2) : null; }
  out.principles = rows;
}

// 27 ボスの攻撃の予備動作: 全 7 ボスと 2 分戦い（自機は動かない・無敵）、弾のまとまり（20 tick 以上あいたら別）ごとに
//   ①見た目の合図（ボスの状態の切り替え・溜めの光・照準）から最初の弾までの tick ②自機に当たる向きの弾が自機に届くまでの秒
// を記録する。②が 0.3 秒（人の反応の目安）未満のまとまりを「短すぎ」として数える
{
  const rows = [], FOLLOW = ['slam', 'beam'];
  for (let st = 1; st <= 7; st++) {
    const g = new Game({ stage: st, difficulty: 'normal', lives: 99, mode: 'practice', seed: 40 + st, invincible: true });
    g.debugSkipToBoss(); for (let i = 0; i < 6000 && !g.boss; i++) { g.tick({}); g.drainEvents(); }
    if (!g.boss) continue;
    const B = g.boss; let maxId = g.nextId, lastCue = 0, lastSt = B.st, lastFire = -999, cur = null; const bursts = [];
    for (let n = 0; n < 60 * 120 && !B.dead; n++) {
      g.tick({}); g.drainEvents();
      if (B.st !== lastSt) { if (!FOLLOW.includes(B.st)) lastCue = n; lastSt = B.st; }   // 予告（照準・溜め）に続く本動作（slam・beam）は、予告の始まりから数える
      const p = g.player, fresh = g.ebullets.filter((b) => b.id >= maxId); maxId = g.nextId;
      if (!fresh.length || B.st === 'enter') continue;
      if (n - lastFire > 20) { cur = { st: B.st, cue: n - lastCue, n: 0, reach: Infinity }; bursts.push(cur); }
      lastFire = n;
      for (const b of fresh) { cur.n++; const vx = b.vx, vy = b.vy, v2 = vx * vx + vy * vy; if (v2 < 1e-9) continue;
        const t = ((p.x - b.x) * vx + (p.y - b.y) * vy) / v2; if (t <= 0) continue;
        const cx = b.x + vx * t - p.x, cy = b.y + vy * t - p.y; if (Math.hypot(cx, cy) < (b.r || 0.24) + 0.5) cur.reach = Math.min(cur.reach, t / 60); }
    }
    const aimed = bursts.filter((b) => b.reach < Infinity), reach = aimed.map((b) => b.reach).sort((a, b) => a - b);
    const cues = bursts.map((b) => b.cue).sort((a, b) => a - b);
    rows.push({ stage: st, boss: B.type, bursts: bursts.length, aimed: aimed.length, cueTicksMed: cues.length ? cues[Math.floor(cues.length / 2)] : null, cueTicksMin: cues[0] ?? null,
      reachSecMin: reach.length ? +reach[0].toFixed(2) : null, reachSecMed: reach.length ? +reach[Math.floor(reach.length / 2)].toFixed(2) : null, tooShort: aimed.filter((b) => b.reach < 0.3).length, tooShortNoCue: aimed.filter((b) => b.reach < 0.3 && b.cue < 30).length,
      states: [...new Set(bursts.map((b) => b.st))].join('/') });
  }
  out.bossWindup = rows;
}

const file = process.argv[2];
// 28 低スペック: ゲームが 1 フレームの上限（5 tick）に当たって遅くなった時、見た目の動きの経過時間（animDt）がゲームの時間に合うか
{
  const res = [];
  for (const frameMs of [16.7, 50, 100, 160]) {
    const g = { tickN: 0 }, fs = new FixedStep(), st = {}; let now = 0, sumA = 0, sumG = 0, sumR = 0; fs.advance(now, () => g.tickN++);
    for (let i = 0; i < 60; i++) { const t0 = g.tickN + fs.alpha; now += frameMs / 1000; const a = fs.advance(now, () => g.tickN++); const real = Math.min(0.1, frameMs / 1000); const d = animDt(st, g, a, real); if (i > 2) { sumA += d; sumG += (g.tickN + a - t0) / 60; sumR += real; } }
    res.push({ frameMs, gameSpeed: +(sumG / sumR).toFixed(2), animVsGame: +(sumA / sumG).toFixed(3) });
  }
  out.animDt = res;
}
// 23 個性: 粘体の伸び縮み（blobJelly）。上下へ 1 秒動いて止まる時の伸び・揺れ返しの回数・収まるまでの秒（小石は形が変わらない＝0）
{
  const st = {}, W = [];
  for (let i = 0; i < 300; i++) { const vy = i >= 30 && i < 90 ? 2.2 : 0; const r = blobJelly(st, 0, vy, TICK); W.push(Math.sin(r.ang) * r.w); }
  const peak = Math.max(...W.slice(30, 90)), after = W.slice(90); let sw = 0; for (let i = 1; i < after.length; i++) if (Math.sign(after[i]) !== Math.sign(after[i - 1]) && Math.abs(after[i]) > 0.003) sw++;
  const settle = after.findIndex((v, i) => after.slice(i).every((q) => Math.abs(q) < 0.005));
  out.jelly = { params: JELLY, stretchWhileMoving: +peak.toFixed(3), reboundAfterStop: +(-Math.min(...after)).toFixed(3), swings: sw, settleSec: +(settle / 60).toFixed(2), pebble: '形は変わらない（回るだけ、伸び 0）' };
}
// 20 喜怒哀楽: 顔のないウォーカーの気持ち（shared/mood.js）。全面を自動で撃ちながら進め、状態ごとの平均と、撃たれてからすくむまでの tick
{
  const by = { crouch: [], near: [], calm: [], wounded: [], hitNext: [] }, react = [], step = [];
  for (let stg = 1; stg <= 7; stg++) {
    const g = new Game({ stage: stg, difficulty: 'normal', lives: 99, mode: 'practice', seed: 31 + stg, invincible: true }); const M = new Map();
    for (let n = 0; n < 60 * 150 && !g.boss; n++) {
      g.tick({ my: Math.sin(n / 50) * 0.5, fire: true }); g.drainEvents();
      for (const e of g.enemies) { if (e.type !== 'walker' || e.dead) continue; const st = M.get(e.id) || M.set(e.id, {}).get(e.id); const f0 = st.fear || 0, r0 = st.rage || 0, hp0 = st.hp;
        const m = walkerMood(st, e, g.player.x, TICK); step.push(Math.max(Math.abs(m.fear - f0), Math.abs(m.rage - r0)));
        if (hp0 !== undefined && e.hp < hp0) { by.hitNext.push(m.fear); st.hitAt = n; }
        if (st.hitAt !== undefined && st.k === undefined && m.fear >= 0.5) { st.k = 1; react.push(n - st.hitAt); }
        const ahead = (g.player.x - e.x) * (e.vx >= 0 ? 1 : -1);
        if (e.hp < st.hp0) by.wounded.push(m); else if (e.crouch > 0) by.crouch.push(m); else if (ahead > 0 && ahead < MOOD.near) by.near.push(m); else by.calm.push(m); }
    }
  }
  const avg = (a, k) => a.length ? +(a.reduce((x, m) => x + (typeof m === 'number' ? m : m[k]), 0) / a.length).toFixed(3) : null;
  step.sort((a, b) => a - b);
  out.walkerMood = { params: MOOD, ticks: Object.fromEntries(Object.entries(by).map(([k, a]) => [k, a.length])),
    fear: { calm: avg(by.calm, 'fear'), crouch: avg(by.crouch, 'fear'), near: avg(by.near, 'fear'), wounded: avg(by.wounded, 'fear'), hitTick: avg(by.hitNext) },
    rage: { calm: avg(by.calm, 'rage'), crouch: avg(by.crouch, 'rage'), near: avg(by.near, 'rage'), wounded: avg(by.wounded, 'rage') },
    hitToCowerTicks: stat(react), maxStepPerTick: +step[step.length - 1].toFixed(3), p99StepPerTick: +step[Math.floor(step.length * 0.99)].toFixed(3),
    note: 'fear = おびえ（縮こまる・アンテナが垂れる・バイザーが震えて弱まる）、rage = いきり（胴を起こして乗り出す・バイザーが強く光る）。calm は自機が前にいない・無傷・ためていない時' };
}
// 20 喜怒哀楽: 砲台の気持ち（shared/mood.js turretMood）。撃つ前 30 tick・それ以外・傷ありの平均
{
  const by = { before: [], other: [], wounded: [] }; let hits = 0, hitFear = 0;
  for (let stg = 1; stg <= 7; stg++) {
    const g = new Game({ stage: stg, difficulty: 'normal', lives: 99, mode: 'practice', seed: 51 + stg, invincible: true }); const M = new Map();
    for (let n = 0; n < 60 * 150 && !g.boss; n++) {
      g.tick({ my: Math.sin(n / 50) * 0.5, fire: true }); g.drainEvents();
      for (const e of g.enemies) { if (e.type !== 'turret' || e.dead) continue; const st = M.get(e.id) || M.set(e.id, {}).get(e.id), hp0 = st.hp;
        const iv = g.fireInterval(e.rate ?? 120), ttf = iv - (e.t + e.id * 17) % iv, m = turretMood(st, e, ttf, TICK);
        if (hp0 !== undefined && e.hp < hp0) { hits++; hitFear += m.fear; }
        (e.hp < st.hp0 ? by.wounded : ttf < TURRET_MOOD.lead ? by.before : by.other).push(m); }
    }
  }
  const avg = (a, k) => a.length ? +(a.reduce((x, m) => x + m[k], 0) / a.length).toFixed(3) : null;
  out.turretMood = { params: TURRET_MOOD, ticks: { before: by.before.length, other: by.other.length, wounded: by.wounded.length }, rage: { before: avg(by.before, 'rage'), other: avg(by.other, 'rage'), wounded: avg(by.wounded, 'rage') },
    fear: { before: avg(by.before, 'fear'), other: avg(by.other, 'fear'), wounded: avg(by.wounded, 'fear'), hitTick: hits ? +(hitFear / hits).toFixed(3) : null }, hits,
    note: 'before = 撃つ前 30 tick（いきり: 核の灯が強まり砲身が前へ）、wounded = 撃たれて体力が減った後（おびえ: 砲身が引っ込み狙いが震え灯が瞬く）' };
}
// 15 やられ: ボスの部位に当たった向きのひるみ（shared/react.js bossFlinch）。全 7 ボスを 40 秒、自機の高さを上下させながら撃ち続ける。
// 当たるたびに、押された向きと弾の向きの差（度）・回った向きがてこ（部位の位置 × 弾の向き）の向きと合うか・押し／回りの最大を数える
{
  const rows = [];
  for (let st = 1; st <= 7; st++) {
    const g = new Game({ stage: st, difficulty: 'normal', lives: 99, mode: 'practice', seed: 60 + st, invincible: true });
    g.debugSkipToBoss(); for (let i = 0; i < 6000 && !g.boss; i++) { g.tick({}); g.drainEvents(); }
    if (!g.boss) continue;
    const B = g.boss, sf = {}; let hn = B.hitN || 0, hits = 0, dirErr = 0, rotOk = 0, rotN = 0, maxPush = 0, maxRot = 0, active = 0, ticks = 0; const parts = new Set();
    for (let n = 0; n < 60 * 40 && !B.dead; n++) {
      g.tick({ my: Math.sin(n / 40) * 0.8, fire: true }); g.drainEvents();
      const nh = B.hitN || 0, newHit = nh !== hn;
      const r = bossFlinch(sf, B, TICK); ticks++; if (r) active++;
      if (newHit) { hits += nh - hn; hn = nh; parts.add(`${Math.round(B.hitPx)},${Math.round(B.hitPy)}`);
        const ux = B.hitVx || 1, uy = B.hitVy || 0, a1 = Math.atan2(sf.dy, sf.dx), a0 = Math.atan2(uy, ux); let d = Math.abs(a1 - a0) * 180 / Math.PI; if (d > 180) d = 360 - d; dirErr = Math.max(dirErr, d);
        const lever = (B.hitPx || 0) * uy - (B.hitPy || 0) * ux; if (Math.abs(lever) > 0.3) { rotN++; if (Math.sign(lever) === Math.sign(sf.rot)) rotOk++; } }
      if (r) { maxPush = Math.max(maxPush, Math.hypot(r.dx, r.dy)); maxRot = Math.max(maxRot, Math.abs(r.rot)); }
    }
    rows.push({ stage: st, boss: B.type, hits, partsHit: parts.size, pushDirMaxErrDeg: +dirErr.toFixed(1), rotMatchesLever: rotN ? +(rotOk / rotN).toFixed(3) : null, leverHits: rotN, maxPush: +maxPush.toFixed(3), maxRotDeg: +(maxRot * 180 / Math.PI).toFixed(2), activeRatio: +(active / ticks).toFixed(3) });
  }
  out.bossFlinch = { params: BOSS_FLINCH, rows, note: '押される向きは弾の向き（重なった時は前の分と足すので最初の 1 発以外は少しずれる）。回る向きは当たった部位の位置と弾の向きの外積（中心より上を右へ撃つと時計回り）。activeRatio はひるみが動いている tick の割合' };
}
// 4 階段・坂・段差: 坂の傾きで歩幅を変える（shared/gait.js SLOPE_UP/SLOPE_DOWN、見た目だけ）。
// 平ら → 上り坂（傾き 0.5）→ 平ら → 下り坂（傾き 0.5）を一定の速さ 3.2/秒で歩かせ、区間ごとの歩幅（1 歩で足が進む量）・1 秒の歩数・接地中の足の滑り（世界の x の動き）を測る
{
  const v = 3.2 / 60, hill = (x) => { const a = 6, b = 12, c = 18, d = 24; if (x < a) return 0; if (x < b) return (x - a) * 0.5; if (x < c) return 3; if (x < d) return 3 - (x - c) * 0.5; return 0; };
  const g = { floorAt: hill, ceilAt: () => 40 };
  const e = { vx: v, walk: 0, jump: 0, x: 0, px: 0, y: hill(0) + WALKER_GAIT.HIP, py: hill(0) + WALKER_GAIT.HIP, anchor: 'f' }, st = {};
  const sec = { flat: { steps: 0, t: 0, A: [] }, up: { steps: 0, t: 0, A: [] }, down: { steps: 0, t: 0, A: [] } };
  let prev = null, slipMax = 0; const slips = [];
  for (let i = 0; i < 60 * 12 && e.x < 30; i++) {
    const p = WALKER_GAIT.pose(e, g, e.x, e.y, st, 1 / 60, false);
    const zone = e.x > 6.6 && e.x < 11.4 ? 'up' : e.x > 18.6 && e.x < 23.4 ? 'down' : (e.x < 5.4 || (e.x > 12.6 && e.x < 17.4) || e.x > 24.6) ? 'flat' : null;
    if (zone) { sec[zone].t += 1 / 60; sec[zone].A.push(WALKER_GAIT.A * st.as); }
    if (prev) p.legs.forEach((l, k) => { const q = prev.legs[k]; if (q.ground && l.ground && zone) { const dw = Math.abs((e.x + l.ox) - (e.px + q.ox)); slips.push(dw); slipMax = Math.max(slipMax, dw); } if (zone && !q.ground && l.ground) sec[zone].steps++; });
    prev = p; e.px = e.x; e.x += v; e.walk += v * 3; e.y = hill(e.x) + WALKER_GAIT.HIP; e.py = e.y;
  }
  slips.sort((a, b) => a - b);
  const R = (z) => ({ stepsPerSec: +(sec[z].steps / (sec[z].t || 1)).toFixed(2), strideHalf: sec[z].A.length ? +(sec[z].A.reduce((a, b) => a + b, 0) / sec[z].A.length).toFixed(3) : null });
  out.slopeStride = { params: { up: WALKER_GAIT.SLOPE_UP, down: WALKER_GAIT.SLOPE_DOWN, slope: 0.5 }, flat: R('flat'), up: R('up'), down: R('down'), stanceSlipP99: +slips[Math.floor(slips.length * 0.99)].toFixed(4), stanceSlipMax: +slipMax.toFixed(4),
    note: 'stepsPerSec は 1 秒に着地する足の数、strideHalf は歩幅の半分（単位）。stanceSlip は接地中の足が 1 フレームに世界で動いた量（単位、0 が理想）' };
}
// 16 カメラ: 画面の揺れの波形（shared/shake.js）。前の式（2D: sin 91t・cos 77t、3D: sin 97t・cos 83t）と比べ、60fps と 30fps（低スペック）で
//   ① 1 フレームの位置の跳び（振幅を 1 とした平均・最大）② 向きが逆になる回数（1 秒あたり、x）③ 隣のフレームの跳びの向きの相関（1 に近いほどなめらか、負は行ったり来たり）を出す
{
  const olds = { old2d: (t) => [Math.sin(t * 91), Math.cos(t * 77)], old3d: (t) => [Math.sin(t * 97), Math.cos(t * 83)], now: shakeWave };
  const res = {};
  for (const [k, f] of Object.entries(olds)) for (const fps of [60, 30]) {
    const n = fps * 4, P = []; for (let i = 0; i < n; i++) P.push(f(1.234 + i / fps));
    const J = []; let rev = 0, cs = 0, cn = 0;
    for (let i = 1; i < n; i++) { J.push(Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); if (i > 1) { const a = P[i - 1][0] - P[i - 2][0], b = P[i][0] - P[i - 1][0]; if (a * b < 0) rev++;
      const ax = P[i - 1][0] - P[i - 2][0], ay = P[i - 1][1] - P[i - 2][1], bx = P[i][0] - P[i - 1][0], by = P[i][1] - P[i - 1][1], m = Math.hypot(ax, ay) * Math.hypot(bx, by); if (m > 1e-9) { cs += (ax * bx + ay * by) / m; cn++; } } }
    res[`${k}_${fps}fps`] = { jumpMean: +(J.reduce((a, b) => a + b, 0) / J.length).toFixed(3), jumpMax: +Math.max(...J).toFixed(3), reversalsPerSec: +(rev / 4).toFixed(1), stepCorrelation: +(cs / cn).toFixed(3) };
  }
  out.shakeWave = { params: SHAKE_WAVE, ...res, note: '振幅 1 のときの値。stepCorrelation は続く 2 フレームの動きの向きの余弦の平均（1 = 同じ向きに流れる、−1 = 毎フレーム逆向きに跳ぶ）' };
}
// 20 喜怒哀楽: ダートの気持ち（shared/mood.js dartMood）。全面を撃ちながら進め、かすめた tick・狙っている tick・撃つ前・ふだんの平均
{
  const by = { graze: [], aim: [], before: [], calm: [] };
  for (let stg = 1; stg <= 7; stg++) {
    const g = new Game({ stage: stg, difficulty: 'normal', lives: 99, mode: 'practice', seed: 71 + stg, invincible: true }); const M = new Map();
    for (let n = 0; n < 60 * 150 && !g.boss; n++) {
      g.tick({ my: Math.sin(n / 50) * 0.5, fire: true }); g.drainEvents();
      for (const e of g.enemies) { if (e.type !== 'dart' || e.dead || e.delay > 0) continue; const st = M.get(e.id) || M.set(e.id, {}).get(e.id);
        const ttf = e.shoot ? g.fireInterval(e.shoot) - (e.t + e.id * 13) % g.fireInterval(e.shoot) : 999, m = dartMood(st, e, g, ttf, TICK);
        const graze = g.shots.some((q) => !q.dead && Math.hypot(q.x - e.x, q.y - e.y) < DART_MOOD.near);
        const p = g.player, px = p.x - e.x, py = p.y - e.y, pd = Math.hypot(px, py), v = Math.hypot(e.vx, e.vy);
        const aim = v > 1e-4 && pd < DART_MOOD.aimDist && (px * e.vx + py * e.vy) / (pd * v) > Math.cos(DART_MOOD.aimDeg * Math.PI / 180);
        (graze ? by.graze : e.shoot && ttf < DART_MOOD.lead ? by.before : aim ? by.aim : by.calm).push(m); }
    }
  }
  const avg = (a, k) => a.length ? +(a.reduce((x, m) => x + m[k], 0) / a.length).toFixed(3) : null;
  out.dartMood = { params: DART_MOOD, ticks: Object.fromEntries(Object.entries(by).map(([k, a]) => [k, a.length])), fear: Object.fromEntries(Object.keys(by).map((k) => [k, avg(by[k], 'fear')])), rage: Object.fromEntries(Object.keys(by).map((k) => [k, avg(by[k], 'rage')])),
    note: 'graze = 自機の弾が 1.0 単位以内（おびえ: 翼がばたつき目が弱まる）、before = 撃つ前 24 tick、aim = 自機へまっすぐ向かっている（いきり: 目が強く光り噴射が伸びる）' };
}
const s = JSON.stringify(out, null, 1);
if (file) writeFileSync(file, s + '\n'); else console.log(s);

