// 「動き」の観点の自動計測（ルールのシミュレーションだけで測れるもの）
// 使い方: node tests/motion.mjs [出力 json]
// 長さの単位はゲーム内の 1 単位。歩く敵（ウォーカー）の背丈が約 1.6 単位なので、1 単位 ≒ 1 m として本物の目安と比べる。
// 描画の式（2d/sprites2d.js の drawWalker）と同じ式で足の位置を出す。式を変えたらここも合わせる（WALKER_GAIT）。
import { Game } from '../shared/game.js';
import { writeFileSync } from 'node:fs';
import { WALKER_GAIT } from '../shared/gait.js';

const out = {};
const TICK = 1 / 60;

// ---- 1・4・9・10: ウォーカーの足（すべり・歩幅と速度・坂での浮き/めり込み・脚の飛び） ----
function walkerRun(stage, seed, ticks) {
  const g = new Game({ stage, difficulty: 'normal', lives: 99, mode: 'practice', seed, invincible: true });
  const feet = new Map();            // id → 前の tick の足の位置
  const S = { slide: [], ratio: [], gap: [], pop: [], flip: 0, flipTicks: 0, airPop: [], samples: 0, jumps: [] };
  const jump = new Map();
  for (let n = 0; n < ticks; n++) {
    g.tick({ mx: 0, my: n % 240 < 120 ? 0.3 : -0.3, fire: false });
    g.drainEvents();
    for (const e of g.enemies) {
      if (e.type !== 'walker' || e.dead) continue;
      const pos = WALKER_GAIT.feet(e, g);
      const prev = feet.get(e.id);
      S.samples++;
      for (let k = 0; k < 2; k++) {
        const f = pos[k];
        if (f.ground && e.jump === 0) {
          const fl = e.anchor === 'f' ? g.floorAt(f.x) : g.ceilAt(f.x);
          S.gap.push(Math.abs(f.y - fl));
        }
        if (prev) {
          const q = prev.pos[k];
          if (f.ground && q.ground && e.jump === 0 && prev.jump === 0) S.slide.push(Math.abs(f.x - q.x));
          const d = Math.hypot(f.x - q.x - (e.x - prev.x), f.y - q.y - (e.y - prev.y));
          S.pop.push(d);
          if ((e.jump > 0) !== (prev.jump > 0)) S.airPop.push(d);
        }
      }
      if (prev && prev.fc !== pos.fc) S.flip++;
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
  const all = { slide: [], gap: [], pop: [], airPop: [], flip: 0, samples: 0, jumps: [] };
  for (const [st, sd] of [[1, 3], [2, 5], [4, 7]]) {
    const r = walkerRun(st, sd, 60 * 120);
    for (const k of ['slide', 'gap', 'pop', 'airPop', 'jumps']) all[k].push(...r[k]);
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
    footPopPerTick: stat(all.pop),                 // 体に対する足の 1 tick の移動量
    footPopAtJumpSwitch: stat(all.airPop),         // 跳ぶ・着地の瞬間の足の飛び
    facingFlips: all.flip,                         // 向きが 1 tick で反転した回数
    strideRatio: +ratio.toFixed(3),
    jumps: all.jumps.length, jumpTicks: stat(all.jumps.map((j) => j.ys.length)), jumpHeight: stat(heights),
    gravityPerTick2: { mean: +am.toFixed(6), sd: +asd.toFixed(7) },
    crouchTicks: 12, landTicks: 12,
  };
}

// ---- 11・12: 自機の反応と傾き（2D の描画の式: tilt を毎秒 11 の速さで目標へ寄せる） ----
{
  const k = 11; const rows = []; let tilt = 0;
  for (let i = 0; i <= 30; i++) { rows.push(+tilt.toFixed(3)); tilt += (1 - tilt) * (1 - Math.exp(-TICK * k)); }
  const t90 = rows.findIndex((v) => v >= 0.9);
  const g = new Game({ stage: 1, difficulty: 'normal', lives: 99, mode: 'practice', seed: 1, invincible: true });
  for (let i = 0; i < 200; i++) g.tick({});
  const y0 = g.player.y; g.tick({ my: 1 }); const dy1 = g.player.y - y0;
  let n = 1; while (n < 10) { const y = g.player.y; g.tick({ my: 1 }); if (Math.abs((g.player.y - y) - dy1) > 1e-9) break; n++; }
  const y1 = g.player.y; g.tick({}); const stopDy = g.player.y - y1;
  out.player = { tiltCurve: rows.slice(0, 12), tilt90Ticks: t90, moveStartTicks: dy1 > 0 ? 1 : -1, accelTicks: n >= 10 ? 0 : n, speedPerTick: +dy1.toFixed(4), stopDriftAfterRelease: +stopDy.toFixed(5) };
}

// ---- 13・17・24: 敵ごとの大きさと速さ、同じ群れの動きのばらつき、重なり ----
{
  const types = {};
  let overlaps = 0, pairs = 0;
  const waves = new Map();
  for (let st = 1; st <= 7; st++) {
    const g = new Game({ stage: st, difficulty: 'normal', lives: 99, mode: 'practice', seed: 11 + st, invincible: true });
    const last = new Map();
    for (let n = 0; n < 60 * 150 && !g.boss; n++) {
      g.tick({ my: Math.sin(n / 50) * 0.5 });
      g.drainEvents();
      const list = g.enemies.filter((e) => !e.dead && !e.boss);
      for (const e of list) {
        const l = last.get(e.id);
        if (l) {
          const v = Math.hypot(e.x - l.x - (g.scrollD || 0) * 0, e.y - l.y) * 60;
          const T = (types[e.type] ||= { r: e.r, v: [], turn: [] });
          T.v.push(v);
          if (l.ang !== undefined && e.ang !== undefined) { let d = Math.abs(e.ang - l.ang); if (d > Math.PI) d = 2 * Math.PI - d; T.turn.push(d * 180 / Math.PI); }
        }
        last.set(e.id, { x: e.x, y: e.y, ang: e.ang });
        if (e.type === 'dart') { const w = `${st}:${Math.round(e.t === 1 ? e.x : -1)}`; }
      }
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j]; if (a.parent || b.parent || a.keep || b.keep) continue;
        pairs++;
        if (Math.hypot(a.x - b.x, a.y - b.y) < (a.r + b.r) * 0.6) overlaps++;
      }
    }
  }
  out.enemies = Object.fromEntries(Object.entries(types).map(([k, T]) => [k, { r: T.r, speed: stat(T.v), turnDegPerTick: stat(T.turn) }]));
  out.enemyOverlap = { pairs, overlaps, ratio: +(overlaps / (pairs || 1)).toFixed(4) };
}

const file = process.argv[2];
const s = JSON.stringify(out, null, 1);
if (file) writeFileSync(file, s + '\n'); else console.log(s);
