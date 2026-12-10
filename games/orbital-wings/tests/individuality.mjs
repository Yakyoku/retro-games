// 観点「動き」24 キャラクターごとの個性: 小型の敵の種類ごとに、軌跡の形（曲率）・速さ・加速・上下の割合を数え、
// どの 2 種が動きだけで見分けにくいか（特徴の距離）を出す。軌跡の絵（SVG）も書く。
// 使い方: node tests/individuality.mjs <出力 JSON> <出力 SVG>
import { Game } from '../shared/game.js';
import { writeFileSync } from 'node:fs';
const T = {}, paths = {}, FX = {}, FIELDS = ['aim', 'ang', 'open', 'ext', 'warn', 'charge', 'rot', 'spin', 'shutter', 'gun', 'rise', 'mouth', 'shake', 'beam', 'regen', 'regenT', 'flash'];   // FX: その場の動き（12/10）
for (let st = 1; st <= 7; st++) {
  const g = new Game({ stage: st, difficulty: 'normal', lives: 99, mode: 'practice', seed: 41 + st, invincible: true });
  const tr = new Map(), prev = new Map();
  for (let n = 0; n < 60 * 150 && !g.boss; n++) {
    g.tick({ my: Math.sin(n / 50) * 0.5 }); g.drainEvents();
    for (const e of g.enemies) {
      if (e.dead || e.boss || e.parent || e.delay > 0) continue;
      const k = e.type, t = tr.get(e.id) || tr.set(e.id, { k, p: [], cam: g.camX }).get(e.id);
      t.p.push([e.x - g.camX, e.y]);
      // その場の動き: 向き・開き・伸びなどの値が 1 秒あたりどれだけ変わるか（地形に固定の種類の個性）
      const pv = prev.get(e.id), cur = {}; for (const f of FIELDS) if (typeof e[f] === 'number') cur[f] = e[f]; prev.set(e.id, cur);
      if (pv && g.onScreen(e.x, e.y, 0)) { const X = (FX[k] ||= {}); for (const f in cur) if (f in pv) { const d = Math.abs(cur[f] - pv[f]) * 60; (X[f] ||= []).push(d); } }
    }
  }
  for (const t of tr.values()) {
    const p = t.p; if (p.length < 20) continue;
    const S = (T[t.k] ||= { v: [], a: [], curv: [], vert: [], n: 0 }); S.n++;
    // 画面に対する動き（スクロールで流れるだけの物も、その流れ方が個性）
    for (let i = 2; i < p.length; i++) {
      const vx = (p[i][0] - p[i - 1][0]) * 60, vy = (p[i][1] - p[i - 1][1]) * 60, ux = (p[i - 1][0] - p[i - 2][0]) * 60, uy = (p[i - 1][1] - p[i - 2][1]) * 60;
      const v = Math.hypot(vx, vy), u = Math.hypot(ux, uy); if (v > 60 || u > 60) continue;   // 出現・ワープの飛びは除く
      S.v.push(v); S.a.push(Math.hypot(vx - ux, vy - uy) * 60);
      if (v > 0.3 && u > 0.3) { let d = Math.abs(Math.atan2(vy, vx) - Math.atan2(uy, ux)); if (d > Math.PI) d = 2 * Math.PI - d; S.curv.push(d / (v / 60)); }
      if (v > 0.3) S.vert.push(Math.abs(vy) / v);
    }
    (paths[t.k] ||= []).length < 3 && paths[t.k].push(p.filter((_, i) => i % 3 === 0).map(([x, y]) => [+x.toFixed(2), +y.toFixed(2)]));
  }
}
const med = (a) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const p90 = (a) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length * 0.9)]; };
const rows = Object.entries(T).filter(([k, S]) => !(med(S.a) === 0 && p90(S.a) < 1 && med(S.vert) === 0)).map(([k, S]) => ({ type: k, count: S.n, speed: +med(S.v).toFixed(2), accelP90: +p90(S.a).toFixed(1), curvMed: +med(S.curv).toFixed(3), curvP90: +p90(S.curv).toFixed(2), vertical: +med(S.vert).toFixed(2) }));
// 特徴の距離（対数で揃えた 5 つの量）。いちばん近い相手との距離が小さいほど見分けにくい
const f = (r) => [Math.log1p(r.speed), Math.log1p(r.accelP90) / 2, Math.log1p(r.curvMed * 10), Math.log1p(r.curvP90), r.vertical * 2];
for (const r of rows) { let best = null, bd = 1e9; for (const q of rows) { if (q === r) continue; const d = Math.hypot(...f(r).map((v, i) => v - f(q)[i])); if (d < bd) { bd = d; best = q.type; } } r.nearest = best; r.dist = +bd.toFixed(2); }
rows.sort((a, b) => a.dist - b.dist);
const fixed = Object.keys(T).filter((k) => !rows.find((r) => r.type === k));   // 地形に固定（スクロールで流れるだけ。個性は砲の向き・開閉など、その場の動き）
const fixedMotion = fixed.map((k) => ({ type: k, fields: Object.fromEntries(Object.entries(FX[k] || {}).map(([f, a]) => [f, { activePct: +(a.filter((v) => v > 1e-6).length / a.length * 100).toFixed(0), rateP90PerSec: +p90(a.filter((v) => v > 1e-6)).toFixed(2) }]).filter(([, v]) => v.activePct > 0)) }));
const out = { types: rows.length, fixed, fixedMotion, rows };
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(out, null, 1)); else console.log(JSON.stringify(out, null, 1));
// 軌跡の絵: 種類ごとに 1 マス（画面 32×18 を縮小）、同じ種類の 3 体を重ねる
if (process.argv[3]) {
  const ks = rows.map((r) => r.type).sort(), C = 5, W = 240, H = 150, sc = W / 36;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${C * W}" height="${Math.ceil(ks.length / C) * (H + 22)}" style="background:#111">`;
  const col = ['#7ad0ff', '#ffb050', '#a0ff90'];
  ks.forEach((k, i) => { const x0 = (i % C) * W, y0 = Math.floor(i / C) * (H + 22), r = rows.find((q) => q.type === k);
    s += `<svg x="${x0 + 2}" y="${y0 + 2}" width="${W - 4}" height="${H - 4}" overflow="hidden"><rect width="100%" height="100%" fill="#1c1c24"/>`;
    paths[k].forEach((p, j) => { s += `<polyline fill="none" stroke="${col[j]}" stroke-width="1.6" points="${p.map(([x, y]) => `${((x + 2) * sc).toFixed(1)},${(H - 8 - y * sc * 0.95).toFixed(1)}`).join(' ')}"/>`; });
    s += `</svg><text x="${x0 + 6}" y="${y0 + H + 15}" fill="#fff" font-size="11" font-family="sans-serif">${k} 速さ${r.speed} 曲率${r.curvMed} 近い:${r.nearest}(${r.dist})</text>`; });
  writeFileSync(process.argv[3], s + '</svg>');
}
