// 面ごとの難しさの測定（ボットの時間だけでは人の難しさが分からないので、敵の圧と不注意なときのミスも数える）。
// 全 12 面×5 通りの種で par-bot のボットを動かし、
//   sec: 面クリアまでの秒（よけるボットの中央値）
//   danger: 敵が 1.9 以内に入った合図（danger イベント）の 1 分あたりの回数（よけるボット）
//   near: 2 人のどちらかに生きている敵が 2.4 以内にいる tick の割合（よけるボット）
//   firstHit: 敵をよけないボット（不注意な人の代わり）が最初に敵にさわるまでの秒（中央値。ミスせずクリアした種は数えず、5 通りとも無ければ null）・hitSeeds: さわった種の数
//   （ボットは決まった動きなので、ミスで面をやり直すと同じ所で同じミスをくり返す。1 分あたりの回数には意味がないので最初の 1 回だけを見る）
// 結果は docs/difficulty-audit.json。node tools/difficulty-audit.mjs
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STAGES } from '../shared/core/stages.js';
import { runStage } from './par-bot.mjs';

const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const SEEDS = [0, 1, 2, 3, 4].map((s) => 1000 + s * 77);
const med = (a) => { const b = a.filter((x) => x != null).sort((x, y) => x - y); return b.length ? b[Math.floor((b.length - 1) / 2)] : null; };

export function measure(i, seed, avoid) {
  let ticks = 0, near = 0, danger = 0, firstHit = null, t = 0;
  const r = runStage(i, seed, (g) => {
    // ミスの起きた tick は phase がもう miss なので、イベントは phase を見る前に数える
    for (const e of g.events) { if (e.type === 'danger') danger++; if (e.type === 'miss' && g.lastMiss && g.lastMiss.cause !== 'energy' && firstHit == null) firstHit = t / 60; }
    t++;
    if (g.phase !== 'play') return;
    ticks++;
    if (g.enemies.some((e) => e.alive && Math.min(Math.hypot(e.x - g.red.x, e.y - g.red.y), Math.hypot(e.x - g.blue.x, e.y - g.blue.y)) < 2.4)) near++;
  }, { avoid });
  const min = Math.max(ticks, 1) / 3600;
  return { sec: r.sec, danger: danger / min, near: near / Math.max(ticks, 1), firstHit };
}

export function audit() {
  return STAGES.map((def, i) => {
    const a = SEEDS.map((s) => measure(i, s, true)), c = SEEDS.map((s) => measure(i, s, false));
    return { stage: i + 1, name: def.name.replace(/\[([^|\]]+)\|[^\]]+\]/g, '$1'), enemies: (def.patrol?.length || 0) + (def.chase?.length || 0), mush: def.mush.length,
      sec: med(a.map((x) => x.sec)), danger: +med(a.map((x) => x.danger)).toFixed(2), near: +med(a.map((x) => x.near)).toFixed(3), firstHit: med(c.map((x) => x.firstHit)) == null ? null : +med(c.map((x) => x.firstHit)).toFixed(1), hitSeeds: c.filter((x) => x.firstHit != null).length };
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const rows = audit();
  for (const r of rows) console.log(`${String(r.stage).padStart(2)} ${r.name.padEnd(8, '　')} 敵${r.enemies} 数${r.mush} ${String(Math.round(r.sec)).padStart(4)}秒 合図${r.danger}/分 近い${(r.near * 100).toFixed(1)}% 不注意で最初にさわる ${r.firstHit ?? '-'}秒（${r.hitSeeds}/5）`);
  writeFileSync(join(here, 'docs/difficulty-audit.json'), JSON.stringify({ at: new Date().toISOString(), seeds: SEEDS.length, rows }, null, 1) + '\n');
}
