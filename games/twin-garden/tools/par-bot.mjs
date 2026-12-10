// 目標時間の見直し用の自動ボット（見た目なし・共通コアだけで速く回す）。
// 使い方: node tools/par-bot.mjs [seeds=5]  → 各面のクリア秒数・ミス数・目標時間（parSec）を表にして docs/par-bot.json に書く
// 作戦: 回収対象の多い場所を、杭 3 本以上の輪・杭 2 本＋赤の三角形・杭 1 本＋外周の辺・杭 1 本＋角をはさむ隣の辺・角と杭の凸包の外側の杭の列＋角をはさむ隣の辺のどれかで囲む（いちばん効率のよいもの）。人のうまい遊び方より遅い「下限の目安」で、敵は避けない（ミスは数えるだけ）
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Game, parSec } from '../shared/core/game.js';
import { STAGES } from '../shared/core/stages.js';
import { BOARD } from '../shared/core/config.js';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const seeds = +(process.argv[2] || 5);
const toward = (p, t, k = 1) => { const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy); return d < 0.05 ? { x: 0, y: 0 } : { x: (dx / d) * k, y: (dy / d) * k }; };
const clampIn = (p, m = 0.8) => ({ x: Math.min(BOARD.w - m, Math.max(m, p.x)), y: Math.min(BOARD.h - m, Math.max(m, p.y)) });

// 囲める形は「端 → 杭の列 → 端」の折れ線なので、回収対象の多い場所を杭 3 本以上の凸な輪で囲む
function inPoly(p, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; }
function hull(pts) {
  const s = [...pts].sort((a, b) => a.x - b.x || a.y - b.y), cr = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo = [], up = []; for (const p of s) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (const p of s.reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
function plan(g) {
  const alive = g.mush.filter((m) => m.alive);
  if (!alive.length) return null;
  let best = null;
  for (const m of alive) {
    for (const rad of [5, 7.5, 11]) {
      const ps = g.pegs.filter((p) => Math.hypot(p.x - m.x, p.y - m.y) < rad);
      if (ps.length < 3) continue;
      const h = hull(ps); if (h.length < 3) continue;
      const n = alive.filter((q) => inPoly(q, h)).length; if (!n) continue;
      let per = 0; for (let i = 0; i < h.length; i++) per += Math.hypot(h[i].x - h[(i + 1) % h.length].x, h[i].y - h[(i + 1) % h.length].y);
      const score = n / (per + 6);
      if (!best || score > best.score) best = { h, score };
      break;
    }
  }
  // 杭 2 本と、回収対象の向こう側に赤が立つ三角形（赤も形の頂点になる）。輪の外の回収対象はこちらで取る
  for (const m of alive) {
    const ps = [...g.pegs].sort((p, q) => Math.hypot(p.x - m.x, p.y - m.y) - Math.hypot(q.x - m.x, q.y - m.y)).slice(0, 2);
    if (ps.length < 2) continue;
    const mid = { x: (ps[0].x + ps[1].x) / 2, y: (ps[0].y + ps[1].y) / 2 }, l = Math.hypot(m.x - mid.x, m.y - mid.y) || 1;
    const X = clampIn({ x: m.x + ((m.x - mid.x) / l) * 1.6, y: m.y + ((m.y - mid.y) / l) * 1.6 }, 0.45);
    const tri = [X, ps[0], ps[1]], n = alive.filter((q) => inPoly(q, tri)).length; if (!n) continue;
    const per = Math.hypot(X.x - ps[0].x, X.y - ps[0].y) + Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) + Math.hypot(ps[1].x - X.x, ps[1].y - X.y);
    const score = n / (per + 6);
    if (!best || score > best.score) best = { h: tri, score, free: true };
  }
  // 外周の辺で閉じる形: 辺の近くの回収対象は、杭 1 本を回って両端を同じ辺に着ける（辺の区間で閉じる）
  if (!best) for (const m of alive) {
    const dE = [m.y, BOARD.w - m.x, BOARD.h - m.y, m.x], e = dE.indexOf(Math.min(...dE)); if (dE[e] > 4.5) continue;
    const inward = [{ x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }, { x: 1, y: 0 }][e];
    const ps = g.pegs.filter((p) => { const dp = [p.y, BOARD.w - p.x, BOARD.h - p.y, p.x][e]; return dp > dE[e] + 0.6 && dp < dE[e] + 5 && Math.abs((p.x - m.x) * inward.y) + Math.abs((p.y - m.y) * inward.x) < 4; });
    for (const P of ps) {
      const along = { x: Math.abs(inward.y), y: Math.abs(inward.x) }, span = 3.2;
      const onEdge = (k) => clampIn({ x: P.x + along.x * k - inward.x * 30, y: P.y + along.y * k - inward.y * 30 }, 0.4);
      const A = onEdge(-span), B = onEdge(span), tri = [A, P, B];
      const n = alive.filter((q) => inPoly(q, [A, { x: P.x, y: P.y }, B])).length; if (!n) continue;
      const per = Math.hypot(A.x - P.x, A.y - P.y) * 2 + span * 2;
      const score = n / (per + 6);
      if (!best || score > best.score) best = { h: tri, score, free: true, edge: true, P }; // 杭の形が無いときだけの予備
    }
  }
  // 角をはさむ隣の辺で閉じる形: 角の近くの回収対象は、角に近い杭 1 本を回って、赤は一方の辺・青は隣の辺に着ける
  for (const [cx, cy] of [[0, 0], [BOARD.w, 0], [BOARD.w, BOARD.h], [0, BOARD.h]]) {
    const near = alive.filter((q) => Math.hypot(q.x - cx, q.y - cy) < 6); if (!near.length) continue;
    for (const P of g.pegs) {
      if (Math.hypot(P.x - cx, P.y - cy) > 9) continue;
      const sx = cx ? -1 : 1, sy = cy ? -1 : 1; // 角から盤の内へ向かう向き
      const A = clampIn({ x: P.x + sx * 2.5, y: cy }, 0.2), B = clampIn({ x: cx, y: P.y + sy * 2.5 }, 0.2);
      const poly = [A, { x: P.x, y: P.y }, B, { x: cx, y: cy }];
      const n = alive.filter((q) => inPoly(q, poly)).length; if (!n) continue;
      const per = Math.hypot(A.x - P.x, A.y - P.y) + Math.hypot(B.x - P.x, B.y - P.y) + 6;
      const score = n / (per + 6);
      if (!best || score > best.score) best = { h: [A, P, B], score, free: true, edge: true, P, out: { x: sx, y: sy } };
    }
  }
  // 角をはさむ隣の辺で閉じる形（杭の列）: 角から遠い杭でも、角と杭の凸包の「角から見て外側の列」を順に回れば、赤は一方の辺・青は隣の辺で閉じられる（10 面の十字の 4 区画など）
  for (const [cx, cy] of [[0, 0], [BOARD.w, 0], [BOARD.w, BOARD.h], [0, BOARD.h]]) {
    const near = alive.filter((q) => Math.hypot(q.x - cx, q.y - cy) < 9); if (near.length < 2) continue;
    const sx = cx ? -1 : 1, sy = cy ? -1 : 1, C = { x: cx, y: cy };
    const ps = g.pegs.filter((p) => Math.hypot(p.x - cx, p.y - cy) < 14); if (ps.length < 2) continue;
    const hp = hull([C, ...ps]); const k = hp.findIndex((p) => p === C); if (k < 0) continue;
    const ang = (p) => Math.atan2((p.y - cy) * sy, (p.x - cx) * sx); // 0 = 横の辺ぞい、π/2 = 縦の辺ぞい
    const chain = [...hp.slice(k + 1), ...hp.slice(0, k)].sort((a, b) => ang(a) - ang(b)); if (chain.length < 2) continue;
    const A = clampIn({ x: chain[0].x + sx * 1.6, y: cy }, 0.2), B = clampIn({ x: cx, y: chain[chain.length - 1].y + sy * 1.6 }, 0.2);
    const poly = [A, ...chain, B, C];
    const n = alive.filter((q) => inPoly(q, poly)).length; if (n < 2) continue;
    let per = Math.hypot(A.x - chain[0].x, A.y - chain[0].y) + Math.hypot(B.x - chain[chain.length - 1].x, B.y - chain[chain.length - 1].y);
    for (let i = 1; i < chain.length; i++) per += Math.hypot(chain[i].x - chain[i - 1].x, chain[i].y - chain[i - 1].y);
    const score = n / (per + 6);
    if (!best || score > best.score) best = { h: [A, ...chain, B], score, free: true, chainCorner: { A, B, chain, sx, sy } };
  }
  if (!best) return null;
  // 赤が待つ頂点は、追ってくる敵からいちばん遠い杭にする（待っている間につかまらないように）
  const chasers = g.enemies.filter((e) => e.alive && e.kind === 'chaser');
  const far = (p) => (chasers.length ? Math.min(...chasers.map((e) => Math.hypot(e.x - p.x, e.y - p.y))) : 0);
  if (!best.free && chasers.length) { let k = 0; best.h.forEach((p, i) => { if (far(p) > far(best.h[k])) k = i; }); best.h = [...best.h.slice(k), ...best.h.slice(0, k)]; }
  const h = best.h, c = h.reduce((s, p) => ({ x: s.x + p.x / h.length, y: s.y + p.y / h.length }), { x: 0, y: 0 });
  const out = (p, k) => { const dx = p.x - c.x, dy = p.y - c.y, l = Math.hypot(dx, dy) || 1; return clampIn({ x: p.x + (dx / l) * k, y: p.y + (dy / l) * k }, 0.45); };
  // 赤は最初の杭の外で待ち、青は残りの杭の外側を順に回って最初の杭の外へ戻り、赤に触れて閉じる
  const park = best.free ? h[0] : out(h[0], 1.1);
  if (best.chainCorner) { const { A, B, chain, sx, sy } = best.chainCorner; const l = Math.SQRT2; return { park: A, way: [...chain.map((p) => clampIn({ x: p.x + (sx / l) * 0.9, y: p.y + (sy / l) * 0.9 }, 0.45)), B], k: 0, t: 0 }; }
  if (best.edge) { const P = best.P, A = best.h[0], B = best.h[2]; const ix = best.out ? best.out.x : P.x - (A.x + B.x) / 2, iy = best.out ? best.out.y : P.y - (A.y + B.y) / 2, l = Math.hypot(ix, iy) || 1; return { park: A, way: [clampIn({ x: P.x + (ix / l) * 0.9, y: P.y + (iy / l) * 0.9 }, 0.45), B], k: 0, t: 0 }; }
  const way = best.free ? [...h.slice(1).map((p) => out(p, 0.9)), park] : [...h.slice(1).map((p) => out(p, 0.9)), out(h[0], 0.9), park];
  return { park, way, k: 0, t: 0 };
}

export function runStage(i, seed, onStep = null, opts = {}) { // onStep(g) は各 tick の後に呼ぶ（試験でイベントを読む）。opts.avoid が false なら敵をよけない（不注意な人の代わり、difficulty-audit）
  const g = new Game({ difficulty: 'normal', mode: 'arcade', startStage: i, seed });
  g.lives = 999;
  let pl = null, lastAng = 0, caps0 = 0;
  for (let tick = 0; tick < 60 * 400; tick++) {
    if (g.phase !== 'play') { pl = null; g.step({ r: { x: 0, y: 0 }, b: { x: 0, y: 0 } }); if (onStep) onStep(g); if (g.phase === 'clear' || g.phase === 'bonusIntro' || g.phase === 'complete') return { sec: g.stageTicks / 60, misses: g.stats.misses }; continue; }
    g.energy = Math.max(g.energy, 100); // エネルギーは減らさない（植物を集める動きは入れていないので、囲む速さだけを測る）
    if (!pl) { pl = plan(g); caps0 = g.stats.captures; if (!pl) { g.step({ r: { x: 0, y: 0 }, b: { x: 0, y: 0 } }); continue; } }
    let r = toward(g.red, pl.park), b = toward(g.blue, pl.way[0]);
    if (pl.k === 0 && Math.hypot(g.red.x - pl.park.x, g.red.y - pl.park.y) > 0.4) b = toward(g.blue, pl.park); // 先に 2 人で最初の杭の外へ
    else { const w = pl.way[pl.k - 1 < 0 ? 0 : pl.k]; b = toward(g.blue, w); if (Math.hypot(g.blue.x - w.x, g.blue.y - w.y) < 0.35) pl.k++; if (pl.k === 0) pl.k = 0; }
    if (pl.k >= pl.way.length || g.stats.captures > caps0 || ++pl.t > 60 * 25) pl = null;
    // 敵が近いときは離れる向きを足す（止まっている間は気にしない）
    const avoid = (p, v) => { if (g.freezeT > 0) return v; let x = v.x, y = v.y; for (const e of g.enemies) { if (!e.alive) continue; const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy); if (d < 2.4) { const w = ((2.4 - d) / 2.4) * 3; x += (dx / (d || 1)) * w; y += (dy / (d || 1)) * w; } } const l = Math.hypot(x, y); return l < 1e-6 ? v : { x: x / Math.max(1, l), y: y / Math.max(1, l) }; };
    if (opts.avoid !== false) { r = avoid(g.red, r); b = avoid(g.blue, b); }
    g.step({ r, b });
    if (onStep) onStep(g);
  }
  if (process.env.BOT_DEBUG) console.log('stage', i + 1, 'left', g.mush.filter((m) => m.alive).length, 'caps', g.stats.captures, 'miss', g.stats.misses, g.lastMiss);
  return { sec: null, misses: g.stats.misses };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const rows = STAGES.map((def, i) => {
    const runs = Array.from({ length: seeds }, (_, s) => runStage(i, 1000 + s * 77));
    const ok = runs.filter((x) => x.sec != null).map((x) => x.sec).sort((a, b) => a - b);
    const med = ok.length ? ok[Math.floor(ok.length / 2)] : null;
    return { stage: def.number, name: def.name.replace(/\[([^|]+)\|[^\]]+\]/g, '$1'), mush: def.mush.length, par: parSec(def), botMedianSec: med && Math.round(med), cleared: `${ok.length}/${seeds}`, missesAvg: +(runs.reduce((s, x) => s + x.misses, 0) / seeds).toFixed(1) };
  });
  console.table(rows);
  writeFileSync(join(here, 'docs/par-bot.json'), JSON.stringify({ at: new Date().toISOString(), seeds, rows }, null, 2) + '\n');
}
