// 共通コアの 1 tick の重さの点検（自動・node だけ）。par-bot のボットで全 12 面を遊ばせ、Game.prototype.step と、その中の
// 重そうな処理（detectLoops・checkAim〔閉じそうな形の予告と ×N〕・moveMush・moveEnemies）の時間を performance.now で測る。
// 加えて、杭を全部掛けた最悪の形で closePreview・previewCatch・previewHopeIds を 1 万回ずつ回す。
// 基準: 1 tick の p99 が BUDGET_MS 以内（60 tick/秒の 1 フレーム 16.7ms の 3%。Quest 3 のブラウザーはこの環境の数倍遅い前提）。
// 結果 docs/perf-audit.json。使い方（作品フォルダで）: node tools/perf-audit.mjs
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { Game } from '../shared/core/game.js';
import { STAGES } from '../shared/core/stages.js';
import { closePreview, previewCatch, previewHopeIds } from '../shared/core/preview.js';
import { C } from '../shared/core/config.js';
import { runStage } from './par-bot.mjs';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
export const BUDGET_MS = 0.5;
const PARTS = ['detectLoops', 'checkAim', 'moveMush', 'moveEnemies'];

const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : 0; };
const r3 = (x) => +x.toFixed(4);

export function audit({ seeds = 1 } = {}) {
  const P = Game.prototype, orig = {}, acc = {};
  let stepTimes = [];
  for (const k of ['step', ...PARTS]) {
    orig[k] = P[k];
    P[k] = function (...a) { const t0 = performance.now(); try { return orig[k].apply(this, a); } finally { const d = performance.now() - t0; if (k === 'step') stepTimes.push(d); else acc[k] = (acc[k] || 0) + d; } };
  }
  const rows = [];
  for (let s = 0; s < 3; s++) runStage(s, 999); // JIT の立ち上がりを測らないよう、先に空回し
  try {
    for (let s = 0; s < STAGES.length; s++) {
      stepTimes = []; for (const k of PARTS) acc[k] = 0;
      for (let k = 0; k < seeds; k++) runStage(s, 1000 + k);
      const total = stepTimes.reduce((a, b) => a + b, 0) || 1;
      rows.push({ stage: s + 1, ticks: stepTimes.length, meanMs: r3(total / stepTimes.length), p99Ms: r3(pct(stepTimes, 0.99)), maxMs: r3(Math.max(...stepTimes)), share: Object.fromEntries(PARTS.map((k) => [k, +(acc[k] / total).toFixed(3)])) });
    }
  } finally { for (const k of Object.keys(orig)) P[k] = orig[k]; }
  // 最悪の形: いちばん杭の多い面で、杭を全部掛け、赤と青を形の内側の近くに置く
  const si = STAGES.reduce((b, d, i) => (d.pegs.length > STAGES[b].pegs.length ? i : b), 0);
  const g = new Game({ difficulty: 'normal', mode: 'arcade', startStage: si, seed: 1 });
  g.rope.anchors = g.pegs.map((_, i) => ({ peg: i, side: 1 }));
  Object.assign(g.red, { x: g.pegs[0].x - 1, y: g.pegs[0].y }); Object.assign(g.blue, { x: g.pegs[0].x - 1.2, y: g.pegs[0].y + 0.4 });
  const N = 10000, bench = (f) => { f(); const t0 = performance.now(); for (let i = 0; i < N; i++) f(); return r3((performance.now() - t0) / N); };
  const pts = [g.red, ...g.rope.anchors.map((a) => g.pegs[a.peg]), g.blue];
  const pv = closePreview(pts, C.minLoopArea);
  const worst = { stage: si + 1, pegs: g.pegs.length, mush: g.mush.length, preview: !!pv,
    closePreviewMs: bench(() => closePreview(pts, C.minLoopArea)), previewCatchMs: pv ? bench(() => previewCatch(g, pv.poly)) : null, previewHopeIdsMs: bench(() => previewHopeIds(g)) };
  const p99 = Math.max(...rows.map((r) => r.p99Ms));
  return { budgetMs: BUDGET_MS, worstP99Ms: p99, ok: p99 <= BUDGET_MS, rows, worst, node: process.version };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = audit();
  writeFileSync(join(here, 'docs/perf-audit.json'), JSON.stringify({ at: new Date().toISOString(), ...r }, null, 1) + '\n');
  console.table(r.rows.map(({ share, ...x }) => ({ ...x, ...share })));
  console.log('最悪の形', JSON.stringify(r.worst));
  console.log(`1 tick の p99 の最大 ${r.worstP99Ms}ms（基準 ${r.budgetMs}ms）→ ${r.ok ? '合格' : '超過'}`);
}
