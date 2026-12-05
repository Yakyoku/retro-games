// 2D の難易度の目安を測る自動プレイヤー（ルールの層で動く。描画なし）。
// 使い方: node tools/bot2d.js [試行回数=3]
// 作戦: 近い敵へ（通路は 1、土は 3 の重みで）最短経路で進み、同じ行・列で 3 セル以内に並んで間に土がなければポンプを連打。
// 火炎型が溜めて同じ行にいれば縦に逃げる。岩は使わない（＝人より弱い目安）。1 面 240 秒まで。
import { createGame2D, step, edgeOpen } from '../shared/game2d.js';
import { RULES } from '../shared/config.js';
import { makeScore } from '../shared/rules.js';

const DV = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
function plan(g) {
  const b = g.board, P = g.player, pc = Math.round(P.x), pr = Math.round(P.y);
  const alive = g.enemies.filter((e) => e.alive && e.state !== 'ghost' && e.state !== 'ghostWarn');
  // 炎を避ける
  for (const e of g.enemies) if (e.alive && (e.state === 'charge' || e.state === 'breath') && Math.abs(e.y - P.y) < 0.6 && Math.abs(e.x - P.x) < 5) {
    return { dir: pr > 1 && edgeOpen(b, pc, pr, pc, pr - 1) ? 'up' : 'down', pump: false };
  }
  // 並んでいればポンプ
  for (const e of alive) {
    const ec = Math.round(e.x), er = Math.round(e.y);
    for (const [d, [dx, dy]] of Object.entries(DV)) {
      for (let k = 1; k <= 3; k++) {
        const c = pc + dx * k, r = pr + dy * k;
        if (!edgeOpen(b, c - dx, r - dy, c, r)) break;
        if (c === ec && r === er) return { dir: P.face === d ? null : d, pump: P.face === d, face: d };
      }
    }
  }
  if (!alive.length) return { dir: null, pump: false };
  // 近い敵への最短経路（土は重み 3）
  const N = b.rows * b.cols, dist = new Float32Array(N).fill(1e9), prev = new Int32Array(N).fill(-1), seen = new Uint8Array(N);
  const id = (c, r) => r * b.cols + c; dist[id(pc, pr)] = 0;
  const goal = new Set(alive.map((e) => id(Math.round(e.x), Math.round(e.y))));
  for (let it = 0; it < N; it++) {
    let u = -1, best = 1e9; for (let i = 0; i < N; i++) if (!seen[i] && dist[i] < best) { best = dist[i]; u = i; }
    if (u < 0) break; seen[u] = 1; if (goal.has(u)) { let v = u; while (prev[v] !== id(pc, pr) && prev[v] >= 0) v = prev[v]; const vc = v % b.cols, vr = (v / b.cols) | 0; const d = vc > pc ? 'right' : vc < pc ? 'left' : vr > pr ? 'down' : 'up'; return { dir: d, pump: false }; }
    const uc = u % b.cols, ur = (u / b.cols) | 0;
    for (const [dx, dy] of Object.values(DV)) {
      const c = uc + dx, r = ur + dy; if (c < 0 || r < 1 || c >= b.cols || r >= b.rows) continue;
      if (g.rocks.some((k) => k.state !== 'gone' && k.c === c && Math.round(k.y) === r)) continue;
      const w = edgeOpen(b, uc, ur, c, r) ? 1 : 3; const v = id(c, r);
      if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; }
    }
  }
  return { dir: null, pump: false };
}

const trials = +(process.argv[2] || 3);
const rows = [];
for (const diff of ['easy', 'normal', 'hard']) {
  for (let st = 0; st < 6; st++) {
    let clears = 0, timeSum = 0, livesLost = 0;
    for (let t = 0; t < trials; t++) {
      const g = createGame2D({ difficulty: diff, stageIndex: st, score: makeScore(), seed: 100 + t * 17 });
      const lives0 = g.lives; let tick = 0, pumpT = 0;
      while (tick < 240 / RULES.tick && !['clear', 'over', 'overShown'].includes(g.phase)) {
        const pl = g.phase === 'play' ? plan(g) : { dir: null, pump: false };
        pumpT++; step(g, { dir: pl.dir, pump: pl.pump && pumpT % 12 < 6 }); tick++;
      }
      if (g.phase === 'clear') { clears++; timeSum += g.playT || tick * RULES.tick; }
      livesLost += lives0 - g.lives + (g.phase === 'over' ? 1 : 0);
    }
    rows.push({ diff, stage: st + 1, clearRate: `${clears}/${trials}`, avgClearSec: clears ? Math.round(timeSum / clears) : '-', livesLostPerTry: +(livesLost / trials).toFixed(1) });
  }
}
console.table(rows);
