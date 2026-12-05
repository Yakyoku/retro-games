// 難しさの曲線: 到達探索の操作列（撃たずに走り抜ける）を敵ありで再生し、プレイヤーの体に敵・敵の弾が触れた回数（被弾 1 回＝無敵 1.2 秒の間は数えない）を数える。
// 撃たない走者が受ける「圧力」の目安で、ステージ間の比較に使う（人の手応えの代わりではない）。
// 使い方: node tools/difficulty.js [ステージ番号 1-6]
import { createGame, step } from '../shared/core.js';
import { getStages } from '../shared/stages.js';
import { solveStage } from './reach.js';

const ov = (a, b) => Math.abs(a.x - b.x) * 2 < a.w + b.w && a.y < b.y + b.h && b.y < a.y + a.h;
export function pressure(index, inputs, opts = {}) {
  const g = createGame({ stage: index, god: true, noAmbush: true, difficulty: opts.difficulty || 'hard' });
  g.mode = 'play'; g.time = 9999;
  let hits = 0, cd = 0, frames = 0; const where = [];
  for (const inp of inputs) {
    step(g, inp); frames++;
    if (g.mode === 'bossIntro' || g.bossState !== 'none') break;
    cd -= 1 / 60; if (cd > 0) continue;
    const p = g.player, pb = { x: p.x, y: p.y, w: p.w * 0.8, h: p.h * 0.92 };
    const hit = g.enemies.some((e) => !e.dead && e.harm && ov(pb, e.hb || e))
      || g.eshots.some((s) => !s.dead && !s.harmless && !(s.warn != null && !s.active) && (s.box ? ov({ x: s.x, y: s.y, w: s.box.w, h: s.box.h }, pb) : s.r > 0 && Math.hypot(Math.max(Math.abs(s.x - p.x) - pb.w / 2, 0), s.y < p.y ? p.y - s.y : Math.max(0, s.y - p.y - pb.h)) < s.r))
      || g.jets.some((j) => j.on && ov(pb, { x: j.x + 0.5, y: j.y, w: 0.8, h: j.h }));
    if (hit) { hits++; cd = 1.2; where.push(Math.round(g.def.vertical ? p.y : p.x)); }
  }
  const def = getStages()[index];
  return { hits, seconds: frames / 60, perMin: hits / (frames / 3600), enemies: def.enemies.length, waves: (def.ambushes || []).reduce((n, a) => n + a.waves.flat().length, 0), where };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const only = process.argv[2] ? [Number(process.argv[2]) - 1] : [0, 1, 2, 3, 4, 5];
  for (const i of only) {
    const r = solveStage(i); if (!r.ok) { console.log(`ステージ ${i + 1}: 到達不可`); continue; }
    const m = pressure(i, r.inputs);
    console.log(`ステージ ${i + 1}: 走り抜け ${m.seconds.toFixed(0)} 秒・接触 ${m.hits} 回（${m.perMin.toFixed(1)}/分）・配置の敵 ${m.enemies}・待ち伏せ ${m.waves} 体　場所 ${m.where.join(',')}`);
  }
}
