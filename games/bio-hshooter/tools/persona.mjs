// 動き 24 番（2026-12-10）: キャラクターごとの「動きの個性」の表。node tools/persona.mjs（作品フォルダで、約 10 秒）
// 各面を種 3 個・無敵で通し、画面内の敵 1 体ごとの通り道（背景に対する位置）から 6 つの特徴を取り、種類ごとの中央値を並べる:
//   速さ（u/s の中央値）・速さの揺れ（1 体の中の 標準偏差/平均）・曲がり（進む向きの変化 rad/s）・縦の割合（|vy|/(|vx|+|vy|)）・
//   止まる割合（0.4u/s 未満の時間）・拍（速さの山の数/秒）
// 特徴を種類の間で標準化し、一番似ている相手との距離を出す（距離が小さいほど見分けにくい。MIN 未満を「似すぎ」と表示）
import { ENEMY } from '../shared/enemies.js';
import { createGame, step, FIELD_W } from '../shared/game-core.js';
import { STAGES } from '../shared/stages.js';
const MIN = Number(process.env.MIN || 1.0);
const tracks = new Map(); // e → { type, pts: [[x, y]] }（背景に対する位置）
for (let i = 0; i < STAGES.length; i++) for (const seed of [1, 2, 3]) {
  const s = createGame({ stage: i, seed, invincible: true }); let g = 0;
  while (!s.boss && g++ < 60 * 400) {
    const ty = 9 + 6 * Math.sin(g / 140), p = s.player;
    step(s, { x: p.x < 6 ? 1 : p.x > 8 ? -1 : 0, y: p.y < ty - 0.5 ? 1 : p.y > ty + 0.5 ? -1 : 0, fire: false }); s.events.length = 0;
    for (const e of s.enemies) {
      if (e.dead || e.boss || e.x < -1 || e.x > FIELD_W + 1) continue;
      let t = tracks.get(e); if (!t) tracks.set(e, t = { type: e.type, pts: [] });
      t.pts.push([e.x + s.scrollX, e.y]);
    }
  }
}
const med = (a) => { if (!a.length) return NaN; const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
const per = {};
for (const t of tracks.values()) {
  const P = t.pts; if (P.length < 40) continue;
  const v = [], hd = []; let vert = 0, tot = 0, still = 0, peaks = 0;
  for (let k = 1; k < P.length; k++) { const dx = (P[k][0] - P[k - 1][0]) * 60, dy = (P[k][1] - P[k - 1][1]) * 60; const sp = Math.hypot(dx, dy); v.push(sp); hd.push(Math.atan2(dy, dx));
    if (sp < 0.4) still++; vert += Math.abs(dy); tot += Math.abs(dx) + Math.abs(dy); }
  const vs = v.map((x, k) => v.slice(Math.max(0, k - 3), k + 4).reduce((a, b) => a + b, 0) / (Math.min(v.length, k + 4) - Math.max(0, k - 3))); // 7 tick の平均でならす
  for (let k = 1; k < vs.length - 1; k++) if (vs[k] > vs[k - 1] && vs[k] >= vs[k + 1] && vs[k] > 0.5) { let lo = vs[k]; for (let j = k; j < Math.min(vs.length, k + 30); j++) lo = Math.min(lo, vs[j]); if (vs[k] - lo > 0.25 * vs[k]) peaks++; }
  let turn = 0, nt = 0; for (let k = 1; k < hd.length; k++) if (v[k] > 0.5 && v[k - 1] > 0.5) { let d = hd[k] - hd[k - 1]; d = Math.atan2(Math.sin(d), Math.cos(d)); turn += Math.abs(d) * 60; nt++; }
  const mean = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length);
  (per[t.type] = per[t.type] || []).push({ v: med(v), cv: mean > 0.05 ? sd / mean : 0, turn: nt ? turn / nt : 0, vert: tot ? vert / tot : 0, still: still / v.length, beat: peaks / (P.length / 60) });
}
const F = ['v', 'cv', 'turn', 'vert', 'still', 'beat'], NAMES = ['速さ', '揺れ', '曲がり', '縦', '止まる', '拍'];
const rows = Object.entries(per).map(([id, a]) => { const r = { id, n: a.length, anchored: !!ENEMY[id]?.anchored }; for (const f of F) r[f] = med(a.map((x) => x[f])); return r; });
// 地形に据え付けで動かない砲台（止まる割合 0.95 以上）は動きの比べ方の外。個性は狙い方・予告（tools/tellshot.mjs）で見る
const fixed = rows.filter((r) => r.anchored && r.still >= 0.95); for (const r of fixed) rows.splice(rows.indexOf(r), 1);
console.log(`据え付けで動かないもの（比べない）: ${fixed.map((r) => r.id).join(', ')}`);
// 標準化（速さ・曲がり・拍は log で）
const tf = (f, x) => (f === 'v' || f === 'turn' || f === 'beat') ? Math.log(0.2 + x) : x;
const st = {}; for (const f of F) { const xs = rows.map((r) => tf(f, r[f])); const m = xs.reduce((a, b) => a + b, 0) / xs.length; st[f] = [m, Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length) || 1]; }
const z = (r) => F.map((f) => (tf(f, r[f]) - st[f][0]) / st[f][1]);
for (const r of rows) { let best = Infinity, who = ''; for (const q of rows) if (q !== r) { const a = z(r), b = z(q); const d = Math.sqrt(a.reduce((s, x, k) => s + (x - b[k]) ** 2, 0)); if (d < best) { best = d; who = q.id; } } r.near = who; r.dist = best; }
rows.sort((a, b) => a.dist - b.dist);
console.log('名前'.padEnd(10), '体数', ...NAMES.map((n) => n.padStart(5)), '  一番似ている相手（距離）');
for (const r of rows) console.log(r.id.padEnd(10), String(r.n).padStart(4), r.v.toFixed(2).padStart(6), r.cv.toFixed(2).padStart(6), r.turn.toFixed(2).padStart(6), r.vert.toFixed(2).padStart(6), r.still.toFixed(2).padStart(6), r.beat.toFixed(2).padStart(6), `  ${r.near}（${r.dist.toFixed(2)}）${r.dist < MIN ? ' ← 似すぎ' : ''}${r.anchored ? ' [地形に付く]' : ''}`);
const bad = rows.filter((r) => r.dist < MIN);
console.log(`${rows.length} 種、距離 ${MIN} 未満: ${bad.length ? bad.map((r) => `${r.id}-${r.near}`).join(', ') : 'なし'}`);
if (process.env.JSON) console.log(JSON.stringify(rows));
