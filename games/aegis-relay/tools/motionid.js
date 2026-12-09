// AEGIS RELAY — 敵の動きの個性を測る（ブラウザもサーバーも使わない。ルールの shared/sim.js をそのまま回す）
// 使い方: node tools/motionid.js
// 測り方: 8 エリアを無敵・撃たない自機で最後まで流し、空の敵 1 機ずつの道すじ（60Hz の位置）を集める。
//   道すじから 7 つの特徴（平均の速さ、速さのばらつき、向きの変わる速さ、横の折り返しの回数、縦に進む割合、止まっている割合、加速の強さ）を出し、
//   1 機ずつ抜いて残りの種類ごとの平均と比べる（いちばん近い種類を答えにする）。動きだけで種類を当てられた割合が「個性」の強さ。
// 合格: 全体で 90% 以上、どの種類も 75% 以上（ジェミニの半身は左右で同じ動きなので 1 つにまとめる）
import { createGame, step } from '../shared/sim.js';
import { AREAS } from '../shared/rules.js';

const tracks = new Map();
for (let a = 0; a < AREAS.length; a++) {
  const g = createGame({ startArea: a, invincible: true });
  const inp = { mx: 0, my: 0, fire: false };
  for (let t = 0; t < 60 * 150 && g.area === a && g.mode === 'play'; t++) {
    step(g, inp); g.events.length = 0;
    for (const e of g.enemies) {
      if (e.ground) continue;
      const k = a + ':' + e.id; let tr = tracks.get(k);
      if (!tr) { tr = { type: /^twin[LR]$/.test(e.type) ? 'twinLR' : e.type, p: [] }; tracks.set(k, tr); }
      tr.p.push([e.x, e.y]);
    }
  }
}
function feats(p) {
  const n = p.length, v = [], hd = []; let rev = 0, lastSx = 0, vert = 0, stop = 0, acc = 0;
  for (let i = 1; i < n; i++) { const dx = (p[i][0] - p[i - 1][0]) * 60, dy = (p[i][1] - p[i - 1][1]) * 60, s = Math.hypot(dx, dy); v.push([dx, dy, s]); if (s < 3) stop++; if (Math.abs(dy) > Math.abs(dx)) vert++; const sx = Math.abs(dx) > 5 ? Math.sign(dx) : 0; if (sx && lastSx && sx !== lastSx) rev++; if (sx) lastSx = sx; if (s > 3) hd.push(Math.atan2(dy, dx)); }
  let turn = 0; for (let i = 1; i < hd.length; i++) { let d = hd[i] - hd[i - 1]; d = Math.atan2(Math.sin(d), Math.cos(d)); turn += Math.abs(d); }
  for (let i = 1; i < v.length; i++) acc += Math.hypot(v[i][0] - v[i - 1][0], v[i][1] - v[i - 1][1]) * 60;
  const sp = v.map((q) => q[2]), m = sp.reduce((s, x) => s + x, 0) / sp.length, sd = Math.sqrt(sp.reduce((s, x) => s + (x - m) ** 2, 0) / sp.length), secs = n / 60;
  return [m, sd / (m || 1), turn / secs, rev / secs, vert / v.length, stop / v.length, Math.log1p(acc / v.length)];
}
const rows = [...tracks.values()].filter((t) => t.p.length >= 90).map((t) => ({ type: t.type, f: feats(t.p) }));
const D = rows[0].f.length, mu = Array(D).fill(0), sg = Array(D).fill(0);
for (const r of rows) r.f.forEach((x, i) => { mu[i] += x / rows.length; });
for (const r of rows) r.f.forEach((x, i) => { sg[i] += (x - mu[i]) ** 2 / rows.length; });
for (const r of rows) r.z = r.f.map((x, i) => (x - mu[i]) / (Math.sqrt(sg[i]) || 1));
const types = [...new Set(rows.map((r) => r.type))];
const res = {}; let okN = 0;
for (const r of rows) {
  let best = null, bd = Infinity;
  for (const t of types) {
    const ms = rows.filter((q) => q !== r && q.type === t); if (!ms.length) continue;
    const c = Array(D).fill(0); for (const q of ms) q.z.forEach((x, i) => { c[i] += x / ms.length; });
    const d = Math.hypot(...c.map((x, i) => x - r.z[i])); if (d < bd) { bd = d; best = t; }
  }
  const o = res[r.type] = res[r.type] || { n: 0, ok: 0, miss: {} }; o.n++; if (best === r.type) { o.ok++; okN++; } else o.miss[best] = (o.miss[best] || 0) + 1;
}
const all = okN / rows.length, worst = Math.min(...Object.values(res).map((o) => o.ok / o.n));
console.log(`[motionid] 道すじ ${rows.length} 本・種類 ${types.length}`);
for (const [t, o] of Object.entries(res)) console.log(`  ${t.padEnd(8)} ${o.ok}/${o.n}（${Math.round(o.ok / o.n * 100)}%）${Object.keys(o.miss).length ? ' まちがえた先 ' + JSON.stringify(o.miss) : ''}`);
console.log(`[motionid] 動きだけで種類を当てられた割合 ${(all * 100).toFixed(1)}%（いちばん低い種類 ${(worst * 100).toFixed(0)}%）`);
const ok = all >= 0.9 && worst >= 0.75; console.log(ok ? '[motionid] OK' : '[motionid] NG'); process.exit(ok ? 0 : 1);
