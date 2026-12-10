// 動き（2026-12-09）: 飛ぶ敵が地形にめり込む・敵どうしが重なる回数を測る。node tools/overlap.mjs（作品フォルダで）
// 各面を無敵で通し（pace.mjs と同じ自機の動き）、画面内の敵について毎 tick:
//  地形: 地形に付く敵（anchored）・ボス・発進中のダート以外で、体の半径の 6 割の円が地形（床・天井・壁）に入っている
//  重なり: ボス以外の 2 体の中心の距離 < (半径の和)×0.6（見た目で体の半分以上が重なる）
// 出力: 種類ごとの「めり込んだ tick ÷ 画面にいた tick」と、重なりの組の tick（種類の組ごと）
import { createGame, step, hitsTerrain, FIELD_W } from '../shared/game-core.js';
import { STAGES } from '../shared/stages.js';
const SEEDS = (process.env.SEEDS || '1,2,3').split(',').map(Number), DETAIL = !!process.env.DETAIL;
const out = { terrain: {}, pairs: {}, total: { on: 0, inT: 0, pairTicks: 0, enemyTicks: 0, free: 0 } };
for (let i = 0; i < STAGES.length; i++) for (const seed of SEEDS) {
  const s = createGame({ stage: i, seed, invincible: true }); s.lives = 99;
  let g = 0;
  while (!s.boss && g++ < 60 * 400) {
    const ty = 9 + 6 * Math.sin(g / 140), p = s.player;
    step(s, { x: p.x < 6 ? 1 : p.x > 8 ? -1 : 0, y: p.y < ty - 0.5 ? 1 : p.y > ty + 0.5 ? -1 : 0, fire: g % 8 < 4, rapid: true }); s.events.length = 0;
    const en = s.enemies.filter((e) => !e.dead && !e.boss && e.x > 0 && e.x < FIELD_W);
    for (const e of en) {
      out.total.enemyTicks++;
      if (e.anchored || (e.type === 'dart' && e.t <= 22)) continue; // 発進口から出てくる途中のダートは数えない
      const k = (out.terrain[e.type] = out.terrain[e.type] || { on: 0, inT: 0, where: [] }); k.on++; out.total.on++;
      if (hitsTerrain(s, e.x, e.y, (e.r || 0.5) * 0.6)) { k.inT++; out.total.inT++; if (DETAIL && k.where.length < 6) k.where.push(`面${i + 1} scroll ${s.scrollX.toFixed(0)} (${e.x.toFixed(1)},${e.y.toFixed(1)})`); }
    }
    for (let a = 0; a < en.length; a++) for (let b = a + 1; b < en.length; b++) {
      const A = en[a], B = en[b];
      if (Math.hypot(A.x - B.x, A.y - B.y) < ((A.r || 0.5) + (B.r || 0.5)) * 0.6) { const key = [A.type, B.type].sort().join('+'); out.pairs[key] = (out.pairs[key] || 0) + 1; out.total.pairTicks++; if (!A.anchored && !B.anchored && !A.parts && !B.parts && A.t > 30 && B.t > 30) { out.total.free++; out.freePairs = out.freePairs || {}; out.freePairs[key] = (out.freePairs[key] || 0) + 1; } }
    }
  }
}
const T = out.total;
console.log(`地形へのめり込み: ${T.inT} / ${T.on} tick（${(100 * T.inT / Math.max(1, T.on)).toFixed(2)}%）`);
for (const [t, k] of Object.entries(out.terrain).sort((a, b) => b[1].inT / b[1].on - a[1].inT / a[1].on)) console.log(`  ${t.padEnd(10)} ${(100 * k.inT / k.on).toFixed(2).padStart(6)}%（${k.inT}/${k.on}）${DETAIL ? ' ' + k.where.join(' / ') : ''}`);
console.log(`敵どうしの重なり: ${T.pairTicks} 組×tick（画面の敵 1 体×tick あたり ${(T.pairTicks / Math.max(1, T.enemyTicks)).toFixed(4)}）`);
console.log(`  うち飛ぶ敵どうし（地形に付く敵・節のある敵・生まれて 0.5 秒以内を除く）: ${T.free}（1 体×tick あたり ${(T.free / Math.max(1, T.enemyTicks)).toFixed(4)}）`);
console.log('  飛ぶ敵どうしの内訳: ' + Object.entries(out.freePairs || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join('・'));
for (const [k, v] of Object.entries(out.pairs).sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`  ${k.padEnd(22)} ${v}`);
