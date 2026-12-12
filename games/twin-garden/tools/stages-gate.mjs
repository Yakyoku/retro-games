// ステージの 10 点の条件（12/12 の 3 回ルールで立て直し）: 人の通し遊びの感想ではなく、Claude が毎回測れる合格基準をまとめて判定する。
// 使い方（作品フォルダで）: node tools/stages-gate.mjs [種の数=3]
// 結果 docs/stages-gate.json。どれか 1 つでも不合格なら終了コード 1。
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runStage } from './par-bot.mjs';
import { STAGES } from '../shared/core/stages.js';
import { parSec } from '../shared/core/game.js';

const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const seeds = +(process.argv[2] || 3);
const start = Date.now();
const med = (a) => { const b = a.filter((x) => x != null).sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null; };
const plain = (s) => String(s || '').replace(/\[([^|\]]+)\|[^\]]+\]/g, '$1');

const rows = STAGES.map((def, i) => {
  const secs = Array.from({ length: seeds }, (_, s) => runStage(i, 1000 + s * 77).sec);
  const m = med(secs);
  return { stage: def.number, cleared: secs.filter((x) => x != null).length, med: m && +m.toFixed(1), ratio: m ? +(parSec(def) / m).toFixed(2) : 0 };
});
// 面の中身の数（テーマ 4 面ごとのまとまりで比べる）
const feat = (d) => ({ chase: d.chase.length, mush: d.mush.length, pegs: d.pegs.length, gimmick: ['stream', 'spring', 'bloom'].filter((k) => d[k] && d[k].length) });
const groups = [0, 1, 2].map((g) => STAGES.slice(g * 4, g * 4 + 4));
const key = (d) => d.pegs.map((p) => `${p.x},${p.y}`).sort().join(' ');

execFileSync(process.execPath, ['tools/difficulty-audit.mjs'], { cwd: here, timeout: 600000, stdio: 'ignore' });
const diff = JSON.parse(readFileSync(join(here, 'docs/difficulty-audit.json'), 'utf8'));
const gm = (f) => [0, 1, 2].map((g) => med(diff.rows.filter((r) => Math.ceil(r.stage / 4) === g + 1).map(f)));

const gates = [
  { id: 'clear', name: `全 12 面がボット ${seeds} 通りともクリアできる`, go: () => ({ pass: rows.every((r) => r.cleared === seeds), detail: rows.filter((r) => r.cleared < seeds).map((r) => `${r.stage}面`).join('・') || '全部' }) },
  { id: 'par', name: '星 3 つの目標時間が全面でボットの中央値の 1.9 倍以上', go: () => { const w = Math.min(...rows.map((r) => r.ratio)); return { pass: w >= 1.9, detail: `最小 ${w} 倍` }; } },
  { id: 'unique', name: '12 面とも杭の配置・名前・説明が他の面と重ならない', go: () => { const n = (f) => new Set(STAGES.map(f)).size; return { pass: n(key) === 12 && n((d) => plain(d.name)) === 12 && n((d) => plain(d.tip)) === 12, detail: `配置 ${n(key)}・名前 ${n((d) => plain(d.name))}・説明 ${n((d) => plain(d.tip))}` }; } },
  { id: 'new', name: 'テーマが変わるたびに新しいもの（仕掛け・追ってくる敵・数）が増える', go: () => { const f = groups.map((g) => g.map(feat)); const ok = [1, 2].every((g) => { const a = f[g - 1], b = f[g]; const newG = b.some((x) => x.gimmick.some((k) => !a.some((y) => y.gimmick.includes(k)))); return newG && Math.min(...b.map((x) => x.chase)) > Math.max(...a.map((x) => x.chase)) && Math.min(...b.map((x) => x.mush)) > Math.max(...a.map((x) => x.mush)); }); return { pass: ok, detail: f.map((g, i) => `${i * 4 + 1}〜${i * 4 + 4}面: 追う敵 ${g[0].chase}・数 ${g[0].mush}・仕掛け ${[...new Set(g.flatMap((x) => x.gimmick))].join('/') || 'なし'}`).join('　') }; } },
  { id: 'ramp', name: '敵の圧（敵が近い時間の割合・合図の回数の中央値）がテーマごとに上がる', go: () => { const near = gm((r) => r.near), dz = gm((r) => r.danger); return { pass: Date.parse(diff.at) >= start - 1000 && near[0] < near[1] && near[1] < near[2] && dz[0] < dz[1] && dz[1] < dz[2], detail: `近い ${near.map((x) => (x * 100).toFixed(1) + '%').join('→')}・合図 ${dz.join('→')}/分` }; } },
  { id: 'onramp', name: '1〜4 面は不注意でもすぐ（10 秒以内）には当たらない（種ごとは tests/difficulty.test.js）', go: () => { const bad = diff.rows.filter((r) => r.stage <= 4 && r.hitSeeds > 1 && r.firstHit != null && r.firstHit < 10); return { pass: bad.length === 0, detail: diff.rows.filter((r) => r.stage <= 4).map((r) => `${r.stage}面 ${r.firstHit ?? 'なし'}`).join('・') }; } },
  { id: 'tests', name: '面の試験（par・difficulty・core〔ボットで解ける・流れ・ばね草・月光花〕・fuzz・crowd）が合格', go: () => { try { execFileSync(process.execPath, ['--test', 'tests/par.test.js', 'tests/difficulty.test.js', 'tests/core.test.js', 'tests/fuzz.test.js', 'tests/crowd.test.js'], { cwd: here, timeout: 600000, stdio: 'ignore' }); return { pass: true, detail: '合格' }; } catch { return { pass: false, detail: '不合格' }; } } },
];

const results = gates.map((g) => { let r; try { r = g.go(); } catch (e) { r = { pass: false, detail: String(e.message).slice(0, 200) }; } console.log(`${r.pass ? '合格' : '不合格'}  ${g.name}  ${r.detail}`); return { id: g.id, name: g.name, ...r }; });
const pass = results.every((r) => r.pass);
writeFileSync(join(here, 'docs/stages-gate.json'), JSON.stringify({ at: new Date().toISOString(), pass, seeds, rows, results }, null, 1) + '\n');
console.log(pass ? 'ゲート合格' : 'ゲート不合格');
process.exit(pass ? 0 : 1);
