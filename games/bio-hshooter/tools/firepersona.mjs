// 動き 24 番（自走 187）: 撃ち方の個性の表。node tools/firepersona.mjs（作品フォルダで、約 10 秒）
// tools/persona.mjs は通り道で比べるので、据え付けで動かない砲台 5 種は比べられなかった。こちらは撃つ敵すべてを「撃ち方」で比べる:
//   間隔（1 体が画面にいる間の斉射の間隔の中央値 秒）・数（1 回の斉射の弾数）・広がり（1 回の斉射の向きの幅 rad）・
//   速さ（弾の速さ u/s）・狙い（斉射の真ん中の弾と自機への向きの差 rad）・大きさ（弾の半径）・加速（生まれて 0.5 秒後の速さ ÷ 初速。自走 188）
// 新しい敵弾は生まれた瞬間に 2.5u 以内で一番近い敵（ボスを除く。aim() が e.fireT を残した敵がいればその中から）の弾とする。特徴を標準化し、一番似ている相手との距離を出す
import { createGame, step, FIELD_W } from '../shared/game-core.js';
import { STAGES } from '../shared/stages.js';
const MIN = Number(process.env.MIN || 1.0);
const per = new Map(); // e → { type, vol: [{ t, bs: [{ang, sp, r, aimErr}] }], t0, t1 }
for (let i = 0; i < STAGES.length; i++) for (const seed of [1, 2, 3]) {
  const s = createGame({ stage: i, seed, invincible: true }); let g = 0, lastId = -1; const watch = [];
  while (!s.boss && g++ < 60 * 400) {
    const ty = 9 + 6 * Math.sin(g / 140), p = s.player;
    step(s, { x: p.x < 6 ? 1 : p.x > 8 ? -1 : 0, y: p.y < ty - 0.5 ? 1 : p.y > ty + 0.5 ? -1 : 0, fire: false }); s.events.length = 0;
    for (const e of s.enemies) if (!e.dead && !e.boss && e.x > -1 && e.x < FIELD_W + 1) { let r = per.get(e); if (!r) per.set(e, r = { type: e.type, vol: [], t0: g, t1: g }); r.t1 = g; }
    for (const b of s.ebullets) {
      if (b.id <= lastId) continue;
      if (b.kind === 'flame') continue; // 艦尾の炎は 3 tick ごとの粒（弾ではなく噴射）
      let best = 2.5, who = null; const shot = s.enemies.some((e) => !e.dead && !e.boss && e.fireT != null && s.tick - e.fireT <= 1 && Math.hypot(e.x - b.x, e.y - b.y) < 2.5); for (const e of s.enemies) { if (e.dead || e.boss) continue; if (shot && !(e.fireT != null && s.tick - e.fireT <= 1)) continue; const d = Math.hypot(e.x - b.x, e.y - b.y); if (d < best) { best = d; who = e; } }
      if (!who) continue;
      const r = per.get(who); if (!r) continue;
      const ang = Math.atan2(b.vy, b.vx), pa = Math.atan2(p.y - b.y, p.x - b.x);
      let v = r.vol[r.vol.length - 1]; if (!v || v.t !== g) r.vol.push(v = { t: g, bs: [] });
      const rec = { ang, sp: Math.hypot(b.vx, b.vy), r: b.r, b, aimErr: Math.abs(Math.atan2(Math.sin(ang - pa), Math.cos(ang - pa))) }; v.bs.push(rec); watch.push(rec);
    }
    for (const b of s.ebullets) lastId = Math.max(lastId, b.id);
    for (let k = watch.length - 1; k >= 0; k--) { const w = watch[k]; if (w.b.t >= 30 || w.b.dead) { w.acc = w.b.t >= 30 ? Math.hypot(w.b.vx, w.b.vy) / w.sp : 1; w.b = null; watch.splice(k, 1); } }
  }
}
const med = (a) => { if (!a.length) return NaN; const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
const byType = {};
for (const r of per.values()) {
  if (!r.vol.length) continue;
  const T = byType[r.type] = byType[r.type] || { gap: [], n: [], spread: [], sp: [], aim: [], r: [], acc: [], shooters: 0, onScreen: 0, vols: 0 };
  T.shooters++; T.vols += r.vol.length; T.onScreen += (r.t1 - r.t0) / 60;
  for (let k = 1; k < r.vol.length; k++) T.gap.push((r.vol[k].t - r.vol[k - 1].t) / 60);
  for (const v of r.vol) {
    const angs = v.bs.map((b) => b.ang).sort((a, b) => a - b); T.n.push(v.bs.length);
    T.spread.push(v.bs.length > 1 ? Math.min(2 * Math.PI, angs[angs.length - 1] - angs[0]) : 0);
    for (const b of v.bs) { T.sp.push(b.sp); T.r.push(b.r); if (b.acc != null) T.acc.push(b.acc); }
    T.aim.push(Math.min(...v.bs.map((b) => b.aimErr)));
  }
}
const F = ['gap', 'n', 'spread', 'sp', 'aim', 'r', 'acc'], NAMES = ['間隔', '数', '広がり', '速さ', '狙い', '大きさ', '加速'];
// 1 回しか撃たない敵（間隔が取れない）は、画面にいた時間を間隔とみなす
const rows = Object.entries(byType).map(([id, T]) => ({ id, shooters: T.shooters, vols: T.vols, gap: T.gap.length ? med(T.gap) : T.onScreen / T.shooters, n: med(T.n), spread: med(T.spread), sp: med(T.sp), aim: med(T.aim), r: med(T.r), acc: T.acc.length ? med(T.acc) : 1 }))
  .filter((r) => r.vols >= 3);
const tf = (f, x) => (f === 'gap' || f === 'n' || f === 'sp' || f === 'acc') ? Math.log(0.2 + x) : f === 'spread' || f === 'aim' ? Math.log(0.05 + x) : x;
const st = {}; for (const f of F) { const xs = rows.map((r) => tf(f, r[f])); const m = xs.reduce((a, b) => a + b, 0) / xs.length; st[f] = [m, Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length) || 1]; }
const z = (r) => F.map((f) => (tf(f, r[f]) - st[f][0]) / st[f][1]);
for (const r of rows) { let best = Infinity, who = ''; for (const q of rows) if (q !== r) { const a = z(r), b = z(q); const d = Math.sqrt(a.reduce((s, x, k) => s + (x - b[k]) ** 2, 0)); if (d < best) { best = d; who = q.id; } } r.near = who; r.dist = best; }
rows.sort((a, b) => a.dist - b.dist);
console.log('名前'.padEnd(10), '体数 斉射', ...NAMES.map((n) => n.padStart(5)), '  一番似ている相手（距離）');
for (const r of rows) console.log(r.id.padEnd(10), String(r.shooters).padStart(4), String(r.vols).padStart(4), r.gap.toFixed(2).padStart(6), String(r.n).padStart(5), r.spread.toFixed(2).padStart(6), r.sp.toFixed(1).padStart(6), r.aim.toFixed(2).padStart(6), r.r.toFixed(2).padStart(6), r.acc.toFixed(2).padStart(6), `  ${r.near}（${r.dist.toFixed(2)}）${r.dist < MIN ? ' ← 似すぎ' : ''}`);
const bad = rows.filter((r) => r.dist < MIN);
console.log(`${rows.length} 種、距離 ${MIN} 未満: ${bad.length ? bad.map((r) => `${r.id}-${r.near}`).join(', ') : 'なし'}`);
if (process.env.JSON) console.log(JSON.stringify(rows));
