// tests/perf2dmin.browser.cjs を OUT= で 2 回以上走らせた結果を、同じ時刻（t）ごとに最小値で合わせ、面ごとの最悪の場面を出す
//   node tools/perfmerge.js 面 ファイル接頭辞1 ファイル接頭辞2 ...
import fs from 'node:fs';
const [st, ...pre] = process.argv.slice(2);
const runs = pre.map((p) => JSON.parse(fs.readFileSync(`${p}-s${st}.json`, 'utf8')));
const by = new Map();
for (const rows of runs) for (const r of rows) { const o = by.get(r.t); if (!o || r.ms < o.ms) by.set(r.t, { ...r, n: (o?.n || 0) + 1 }); else o.n++; }
const all = [...by.values()].filter((r) => r.n === runs.length).sort((a, b) => b.ms - a.ms);
const ms = all.map((r) => r.ms).sort((a, b) => a - b), q = (p) => ms[Math.floor(p * (ms.length - 1))];
console.log(`第${st}面 ${runs.length} 回を合わせた ${all.length} 場面: 中央 ${q(0.5)} 90% ${q(0.9)} 最大 ${q(1)}`);
for (const r of all.slice(0, +(process.env.TOP || 5))) console.log(' ', JSON.stringify({ t: r.t, ms: r.ms, x: r.x, en: r.en, fx: r.fx, boss: r.boss }));
