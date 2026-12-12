// 遊びの核の 10 点の条件（12/12 の 3 回ルールで立て直し）: 人の感想ではなく、Claude が毎回測れる合格基準をまとめて判定する。
// 使い方（作品フォルダで）: node tools/core-gate.mjs [種の数=5]
// 結果 docs/core-gate.json。どれか 1 つでも不合格なら終了コード 1。
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runStage } from './par-bot.mjs';
import { STAGES } from '../shared/core/stages.js';
import { parSec } from '../shared/core/game.js';

const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const seeds = +(process.argv[2] || 5);
const start = Date.now();
const read = (f) => JSON.parse(readFileSync(join(here, 'docs', f), 'utf8'));
const fresh = (d) => Date.parse(d.at) >= start - 1000;

// ボットで全 12 面×種を遊び、クリア・秒・わざ・イベントを集める
const waza = {}, ev = {}, rows = [];
for (let i = 0; i < STAGES.length; i++) {
  const secs = [];
  for (let s = 0; s < seeds; s++) {
    let last = null;
    const r = runStage(i, 1000 + s * 77, (g) => { last = g; for (const e of g.events) ev[e.type] = (ev[e.type] || 0) + 1; });
    if (r.sec != null) secs.push(r.sec);
    for (const [k, v] of Object.entries((last && last.stats.waza) || {})) waza[k] = (waza[k] || 0) + v;
  }
  secs.sort((a, b) => a - b);
  const med = secs.length ? secs[Math.floor(secs.length / 2)] : null;
  rows.push({ stage: i + 1, cleared: secs.length, med: med && +med.toFixed(1), par: parSec(STAGES[i]), ratio: med ? +(parSec(STAGES[i]) / med).toFixed(2) : 0 });
}

function run(args, min) {
  try { return { ok: true, out: execFileSync(process.execPath, args, { cwd: here, timeout: min * 60000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; }
  catch (e) { return { ok: false, out: String(e.stdout || e.message) }; }
}
const tail = (s) => s.trim().split('\n').slice(-3).join(' / ');

const gates = [
  { id: 'clear', name: `全 12 面がボット ${seeds} 通りともクリアできる（詰む配置がない）`, go: () => ({ pass: rows.every((r) => r.cleared === seeds), detail: rows.filter((r) => r.cleared < seeds).map((r) => `${r.stage}面 ${r.cleared}/${seeds}`).join('・') || '全部' }) },
  { id: 'par', name: '星 3 つの目標時間が全面でボットの中央値の 1.9 倍以上（人にも届く）', go: () => { const w = Math.min(...rows.map((r) => r.ratio)); return { pass: w >= 1.9, detail: `最小 ${w} 倍` }; } },
  { id: 'waza', name: '4 つの閉じ方（くるり・へん・かど・ごっつん）がすべて実際に使われる（攻め方が 1 つでない）', go: () => ({ pass: ['cross', 'edge', 'corner', 'meet'].every((k) => waza[k] > 0), detail: JSON.stringify(waza) }) },
  { id: 'depth', name: 'れんさ・なかまよび・ねらえるの合図が遊びの中で起きる', go: () => ({ pass: ev.chain > 0 && ev.huddle > 0 && ev.aim > 0, detail: `れんさ ${ev.chain || 0}・なかまよび ${ev.huddle || 0}・ねらえる ${ev.aim || 0}` }) },
  { id: 'preview', name: '閉じる前の予告: 全捕獲に予告・形の一致 中央値 0.95 以上・「×N」の一致 9 割以上', go: () => { run(['tools/preview-audit.mjs'], 10); const d = read('preview-audit.json'); const m = d.catchMatch / d.catchChecked; return { pass: fresh(d) && d.recall === 1 && d.iouMedian >= 0.95 && m >= 0.9, detail: `予告 ${d.withPreview}/${d.captures}・IoU ${d.iouMedian}・×N ${d.catchMatch}/${d.catchChecked}` }; } },
  { id: 'onramp', name: '1〜4 面は不注意でもすぐ（10 秒以内）には敵に当たらない（当たる種が 2 つ以上なら最初の当たりの中央値 10 秒以上。種ごとの判定は tests/difficulty.test.js）', go: () => { run(['tools/difficulty-audit.mjs'], 10); const d = read('difficulty-audit.json'); const bad = d.rows.filter((r) => r.stage <= 4 && r.hitSeeds > 1 && r.firstHit != null && r.firstHit < 10); return { pass: fresh(d) && bad.length === 0, detail: d.rows.filter((r) => r.stage <= 4).map((r) => `${r.stage}面 最初 ${r.firstHit}秒`).join('・') }; } },
  { id: 'tests', name: '共通コアの試験（決定性・でたらめな入力・判定）がすべて合格', go: () => { const files = execFileSync('sh', ['-c', 'ls tests/*.test.js'], { cwd: here, encoding: 'utf8' }).trim().split('\n'); const r = run(['--test', ...files], 10); return { pass: r.ok, detail: tail(r.out) }; } },
];

const results = [];
for (const g of gates) {
  let r;
  try { r = g.go(); } catch (e) { r = { pass: false, detail: String(e.message).slice(0, 200) }; }
  results.push({ id: g.id, name: g.name, pass: r.pass, detail: r.detail });
  console.log(`${r.pass ? '合格' : '不合格'}  ${g.name}  ${r.detail}`);
}
const pass = results.every((r) => r.pass);
writeFileSync(join(here, 'docs/core-gate.json'), JSON.stringify({ at: new Date().toISOString(), pass, seeds, rows, waza, results }, null, 1) + '\n');
console.log(pass ? 'ゲート合格' : 'ゲート不合格');
process.exit(pass ? 0 : 1);
