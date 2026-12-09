// 端末対応（自走 167）: モデルごとの描画の回数（見える Mesh・InstancedMesh・Points・Line の数。材質の配列は数だけ）を Node で数える。node tools/drawcount.mjs（作品フォルダで）
// 大画面とQuest で輪郭線の有無が違う所は opts で切り替える（VR=1 で { vr: true }）。ボスは 1 体で画面を占めるので、Quest の 1 フレームの予算に効く
import * as THREE from 'three';
import { buildEnemy, buildPlayer } from '../shared/render/models.js';
import { ENEMY } from '../shared/enemies.js';
import { BOSS } from '../shared/bosses.js';
import { createGame, spawnEnemy, step } from '../shared/game-core.js';
const VR = !!process.env.VR;
export function draws(obj) {
  let n = 0; const by = {};
  obj.traverse((o) => { let v = true; for (let q = o; q; q = q.parent) if (!q.visible) { v = false; break; }
    if (!v || !(o.isMesh || o.isPoints || o.isLine)) return;
    const k = Array.isArray(o.material) ? o.material.length : 1; n += k;
    const key = (o.userData.outline ? 'outline:' : '') + (o.material?.name || o.material?.type || '?'); by[key] = (by[key] || 0) + k; });
  return { n, by };
}
const ids = (process.env.IDS || [...Object.keys(ENEMY), ...Object.keys(BOSS)].join(',')).split(',');
const s = createGame({ stage: 0, seed: 1, invincible: true });
const rows = [];
for (const id of ids) {
  let m; try { s.enemies.length = 0; const e = spawnEnemy(s, { type: id, x: s.scrollX + 24, y: 9 }); if (!s.enemies.includes(e)) s.enemies.push(e); for (let k = 0; k < 3; k++) step(s, {}); m = buildEnemy(e); } catch (err) { console.log(id, 'ERR', err.message); continue; }
  if (!m || !m.obj) continue;
  const d = draws(m.obj); rows.push([id, d.n, BOSS[id] ? 'BOSS' : '', d.by]);
}
rows.sort((a, b) => b[1] - a[1]);
for (const r of rows) console.log(r[0].padEnd(12), String(r[1]).padStart(4), r[2], process.env.BY ? JSON.stringify(r[3]) : '');
