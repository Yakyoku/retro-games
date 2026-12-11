// 安定性の 10 点の条件（12/12 の 3 回ルールで立て直し）: 人の実機確認ではなく、Claude が毎回測れる合格基準をまとめて判定する。
// 使い方（作品フォルダで。先にルートで GAME=twin-garden VARIANT=all node tools/build-game.js）:
//   node tools/stability-gate.mjs [soakの分=4]
// 結果 docs/stability-gate.json。どれか 1 つでも不合格なら終了コード 1。
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const soakMin = String(+(process.argv[2] || 4));
const start = Date.now();
const read = (f) => JSON.parse(readFileSync(join(here, 'docs', f), 'utf8'));
const fresh = (d) => Date.parse(d.at) >= start - 1000;

function run(args, timeoutMin) {
  try {
    const out = execFileSync(process.execPath, args, { cwd: here, timeout: timeoutMin * 60000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { ok: true, tail: out.trim().split('\n').slice(-3).join(' / ') };
  } catch (e) {
    return { ok: false, tail: String(e.stdout || e.message).trim().split('\n').slice(-3).join(' / ') };
  }
}

const gates = [
  { id: 'tests', name: '単体試験がすべて合格', go: () => { const r = run(['--test', ...listTests()], 10); return { pass: r.ok, detail: r.tail }; } },
  { id: 'check', name: 'tools/check.js（構文・コメントの飲み込み・ファイル）', go: () => { const r = run(['tools/check.js'], 3); return { pass: r.ok && /OK/.test(r.tail), detail: r.tail }; } },
  { id: 'robust', name: '保存なし・音なし・パッドなし・動きを減らす で 2D／3D とも例外 0 で遊べる', go: () => { run(['tools/robust-audit.mjs'], 10); const d = read('robust-audit.json'); return { pass: fresh(d) && d.issues === 0, detail: `場面 ${d.cases.length}・問題 ${d.issues}` }; } },
  { id: 'menu', name: 'メニュー全項目を押した後・戻った後の画面に食い違い 0', go: () => { run(['tools/menu-flow-audit.mjs'], 12); const d = read('menu-flow-audit.json'); const s = Object.values(d.sites); return { pass: fresh(d) && d.problems === 0 && s.every((x) => x.errors.length === 0), detail: s.map((x) => x.checked).join('＋') + ` 場面・問題 ${d.problems}` }; } },
  { id: 'drawcall', name: '3D の描画の呼び出し 全 12 面で 400／フレーム以下', go: () => { run(['tools/drawcall-audit.mjs'], 10); const d = read('drawcall-audit.json'); return { pass: fresh(d) && d.worst <= d.limits.calls && d.errors.length === 0, detail: `最大 ${d.worst}` }; } },
  { id: 'perf', name: '共通コアの 1 tick の p99 が 0.5ms 以下', go: () => { run(['tools/perf-audit.mjs'], 5); const d = read('perf-audit.json'); return { pass: fresh(d) && d.ok, detail: `p99 最大 ${d.worstP99Ms}ms` }; } },
  ...['2d', 'vr'].map((v) => ({ id: 'soak-' + v, name: `${v === '2d' ? '2D' : '3D'} の連続自動プレイ ${soakMin} 分（捕獲・面の切り替えあり）で例外 0・資源が増え続けない`, go: () => {
    run(['tools/soak.mjs', v, soakMin, 'advance'], +soakMin + 4);
    const d = read(`soak-${v}-advance.json`);
    const heapOk = d.heapMB.last <= d.heapMB.first * 1.6 + 1;
    const geoOk = !d.gl.first || d.gl.last.geo <= d.gl.first.geo * 1.25 + 10;
    return { pass: fresh(d) && d.errorCount === 0 && heapOk && geoOk && d.captures > 0, detail: `例外 ${d.errorCount}・ヒープ ${d.heapMB.first}→${d.heapMB.last}MB` + (d.gl.first ? `・ジオメトリ ${d.gl.first.geo}→${d.gl.last.geo}` : '') + `・捕獲 ${d.captures}・面 ${d.stages}` };
  } })),
];

function listTests() {
  return execFileSync('sh', ['-c', 'ls tests/*.test.js'], { cwd: here, encoding: 'utf8' }).trim().split('\n');
}

const results = [];
for (const g of gates) {
  const t0 = Date.now();
  let r;
  try { r = g.go(); } catch (e) { r = { pass: false, detail: String(e.message).slice(0, 200) }; }
  results.push({ id: g.id, name: g.name, pass: r.pass, detail: r.detail, sec: Math.round((Date.now() - t0) / 1000) });
  console.log(`${r.pass ? '合格' : '不合格'}  ${g.name}  ${r.detail}`);
}
const pass = results.every((r) => r.pass);
writeFileSync(join(here, 'docs/stability-gate.json'), JSON.stringify({ at: new Date().toISOString(), pass, soakMin: +soakMin, results }, null, 1) + '\n');
console.log(pass ? 'ゲート合格' : 'ゲート不合格');
process.exit(pass ? 0 : 1);
