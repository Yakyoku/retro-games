// 動き 17 番（2026-12-09）: キャラクターの「大きさと速さ」の表。node tools/scale.mjs（作品フォルダで）
// 大きさ: models.js の形を Node で組み立て、輪郭線・被弾の殻を除いた箱の長い辺（u）。自機は描画の 1.15 倍を掛ける
// 速さ: 各面を種 3 個・無敵で通し、画面内の敵の「背景に対する速さ」（盤面の移動＋スクロール）の中央値と 90% 値（u/s）
// 体長/秒 = 速さ ÷ 大きさ。大きいものほど体長/秒が小さいのが自然（動物は体長 L に対しておおむね L^-0.5）
import * as THREE from 'three';
import { buildEnemy, buildPlayer } from '../shared/render/models.js';
import { ENEMY } from '../shared/enemies.js';
import { createGame, step, FIELD_W, SPEEDS } from '../shared/game-core.js';
import { STAGES } from '../shared/stages.js';
function sizeOf(obj) {
  obj.updateMatrixWorld(true); const box = new THREE.Box3(), tmp = new THREE.Box3();
  obj.traverse((o) => { if (!o.isMesh || o.userData.outline || o.material?.side === THREE.BackSide || !o.visible) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); box.union(tmp); });
  const v = box.getSize(new THREE.Vector3()); return Math.max(v.x, v.y);
}
const pct = (a, k) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(b.length * k))]; };
const speeds = {};
for (let i = 0; i < STAGES.length; i++) for (const seed of [1, 2, 3]) {
  const s = createGame({ stage: i, seed, invincible: true }); const prev = new Map(); let g = 0, psx = s.scrollX;
  while (!s.boss && g++ < 60 * 400) {
    const ty = 9 + 6 * Math.sin(g / 140), p = s.player;
    step(s, { x: p.x < 6 ? 1 : p.x > 8 ? -1 : 0, y: p.y < ty - 0.5 ? 1 : p.y > ty + 0.5 ? -1 : 0, fire: g % 8 < 4, rapid: true }); s.events.length = 0;
    const ds = s.scrollX - psx; psx = s.scrollX;
    for (const e of s.enemies) {
      if (e.dead || e.boss || e.x < 0 || e.x > FIELD_W) { prev.delete(e); continue; }
      const q = prev.get(e);
      if (q && Math.abs(ds) < 1) (speeds[e.type] = speeds[e.type] || []).push(Math.hypot(e.x - q[0] + ds, e.y - q[1]) * 60);
      prev.set(e, [e.x, e.y]);
    }
  }
}
// 自走 182: ボスも測る（最後のやり直し地点から 40 秒、10 秒ごとに体力を削って形態を変える。スクロールはボス戦で止まる）
const BOSSES = [];
for (let i = 0; i < STAGES.length; i++) {
  const s = createGame({ stage: i, seed: 1, invincible: true }); if (i || true) { const { startStage } = await import('../shared/game-core.js'); startStage(s, i, 3, true); }
  let g = 0, q = null, psx = s.scrollX; const sp = [];
  while (g++ < 60 * 40) { const ty = 9 + 6 * Math.sin(g / 140), p = s.player;
    if (s.boss && g % 600 === 0) s.boss.hp = Math.max(1, s.boss.hp - s.boss.maxHp * 0.2);
    step(s, { x: p.x < 6 ? 1 : p.x > 8 ? -1 : 0, y: p.y < ty - 0.5 ? 1 : p.y > ty + 0.5 ? -1 : 0, fire: g % 8 < 4, rapid: true }); s.events.length = 0;
    const ds = s.scrollX - psx; psx = s.scrollX; const b = s.boss;
    if (b && !b.dead && b.t > 120) { if (q && Math.abs(ds) < 1) sp.push(Math.hypot(b.x - q[0] + ds, b.y - q[1]) * 60); q = [b.x, b.y]; } }
  const b = s.boss; if (!b) continue; let L = NaN; try { L = sizeOf(buildEnemy({ ...b, t: 0 }).inner || buildEnemy({ ...b, t: 0 }).obj); } catch (err) { L = (b.r || 2) * 2; }
  BOSSES.push({ id: b.type, L, v50: pct(sp, 0.5), v90: pct(sp, 0.9) });
}
// 自分では進まず流れに漂うもの（機雷・胞子袋・運び屋・装甲殻）は体長の法則の外。ゆっくり漂うのが自然
const DRIFT = new Set(['puff', 'thistle', 'lantern', 'bulwark']);
const rows = [];
const pl = buildPlayer(); rows.push({ id: 'player', L: sizeOf(pl.obj) * 1.15, v50: SPEEDS[0], v90: SPEEDS[SPEEDS.length - 1] });
for (const [id, def] of Object.entries(ENEMY)) {
  let L = 0; try { L = sizeOf(buildEnemy({ type: id, r: def.r, t: 0, id: 0, x: 0, y: 0, vx: -1, vy: 0, parts: id === 'coilworm' ? [{ ox: 0, oy: 0 }] : undefined }).inner); } catch (err) { L = NaN; }
  const sp = speeds[id]; if (!sp) continue;
  rows.push({ id, L, v50: pct(sp, 0.5), v90: pct(sp, 0.9), anchored: !!def.anchored });
}
rows.sort((a, b) => b.L - a.L);
console.log('名前'.padEnd(10), '大きさu', '速さ中央', '速さ90%', '体長/秒(中央)', '体長/秒(90%)', '自然な目安(90%)');
// 目安: 自機の (体長/秒) × (L/自機の L)^-0.5 の 0.5〜2 倍の範囲
const P = rows.find((r) => r.id === 'player'), base = P.v90 / P.L;
for (const r of rows) {
  const b50 = r.v50 / r.L, b90 = r.v90 / r.L, ref = base * Math.pow(r.L / P.L, -0.5), k = b90 / ref;
  r.k = k; console.log(r.id.padEnd(10), r.L.toFixed(2).padStart(6), r.v50.toFixed(1).padStart(7), r.v90.toFixed(1).padStart(7), b50.toFixed(1).padStart(10), b90.toFixed(1).padStart(10), `${k.toFixed(2)}倍${r.anchored ? '（地形に付く）' : DRIFT.has(r.id) ? '（漂う）' : ''}${!r.anchored && !DRIFT.has(r.id) && (k > 2 || k < 0.5) ? ' ← 外れ' : ''}`);
}
for (const r of BOSSES) { const b90 = r.v90 / r.L, ref = base * Math.pow(r.L / P.L, -0.5); r.k = b90 / ref; console.log(('boss:' + r.id).padEnd(10), r.L.toFixed(2).padStart(6), r.v50.toFixed(1).padStart(7), r.v90.toFixed(1).padStart(7), (r.v50 / r.L).toFixed(1).padStart(10), b90.toFixed(1).padStart(10), `${r.k.toFixed(2)}倍（ボス）`); }
const bad = rows.filter((r) => r.id !== 'player' && !r.anchored && !DRIFT.has(r.id) && (r.k > 2 || r.k < 0.5));
console.log(`自分で進む敵 ${rows.filter((r) => r.id !== 'player' && !r.anchored && !DRIFT.has(r.id)).length} 種のうち目安の 0.5〜2 倍を外れるもの: ${bad.length ? bad.map((r) => r.id).join(', ') : 'なし'}`);
if (process.env.JSON) console.log(JSON.stringify(rows));
