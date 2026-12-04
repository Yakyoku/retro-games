// 使い方: node tools/autoplay.mjs（作品フォルダで）。各面を 3 回、自動操作で通してミスの位置（scroll）を出す。難易度の偏りを測る道具
// 先読みで逃げる自動操作: 9 方向それぞれ 24 tick 先までの自機・敵弾・敵の位置を等速で予測し、最も安全な向きを選ぶ
import { createGame, step, hitsTerrain, SPEEDS } from '../shared/game-core.js';
import { STAGES } from '../shared/stages.js';
const DT = 1 / 60, DIRS = []; for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) DIRS.push([x, y]);
function choose(s) {
  const p = s.player, v = SPEEDS[p.speedLv] * DT; let best = DIRS[4], bs = -1e9;
  for (const [dx, dy] of DIRS) {
    const m = dx && dy ? Math.SQRT1_2 : 1; let x = p.x, y = p.y, score = 0;
    for (let k = 1; k <= 24; k++) {
      x = Math.max(0.5, Math.min(31.5, x + dx * v * m)); y = Math.max(0.5, Math.min(17.5, y + dy * v * m));
      const w = 1 / k;
      if (hitsTerrain(s, x + s.stage.speed * DT * k, y, 0.5)) { score -= 50 * w; }
      for (const b of s.ebullets) { const bx = b.x + b.vx * DT * k, by = b.y + b.vy * DT * k; const d = Math.hypot(bx - x, by - y); if (d < 0.9) score -= (0.9 - d) * 60 * w; }
      for (const e of s.enemies) { if (e.dead) continue; const ex = e.x + (e.vx || 0) * DT * k, ey = e.y + (e.vy || 0) * DT * k; const d = Math.hypot(ex - x, ey - y) - (e.r || 0.8); if (d < 0.8) score -= (0.8 - d) * 40 * w; }
    }
    score -= Math.abs(x - 7) * 0.2 + (x < 3 ? (3 - x) * 3 : 0) + Math.abs(y - 9) * 0.005;
    if (score > bs) { bs = score; best = [dx, dy]; }
  }
  return best;
}
for (let i = 0; i < STAGES.length; i++) {
  const all = [];
  for (const seed of [1, 2, 3]) {
    const s = createGame({ stage: i, seed }); s.lives = 99;
    let g = 0, wasAlive = true; const deaths = [];
    while (!s.boss && g++ < 60 * 400) {
      const [x, y] = choose(s);
      step(s, { x, y, fire: g % 8 < 4, rapid: true }); s.events.length = 0;
      if (s.lives < 50) s.lives = 99;
      const alive = s.player.alive; if (wasAlive && !alive) deaths.push(Math.round(s.scrollX)); wasAlive = alive;
    }
    all.push(deaths);
  }
  console.log(`stage ${i + 1}: ミス`, all.map(d => d.length).join('/'), JSON.stringify(all));
}
