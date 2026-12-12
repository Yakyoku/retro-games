// 色の見分けやすさの自動点検（色覚の多様性）: 2D 版の 3 テーマ（春・夕暮れ・月夜）の面を描き、キャンバスの画素から
// 自機・敵・回収対象（キノコの子）・杭・背景の代表色（物の中心まわりの中央値）を取り、ふつうの見え方と
// 1 型（P）・2 型（D）・3 型（T）の色覚のシミュレーション（Machado 2009、強さ 1.0）で CIELAB の色差 ΔE を測る。
// 見分けたい組（敵とキノコの子・敵と背景・キノコの子と背景・赤と青・杭と背景）の最小 ΔE を出す。結果 docs/color-audit.json
// ΔE の目安: 10 未満は並べても見分けにくい、20 以上ははっきり違う。形（印・目・とげ）での区別はここでは数えない。
// 使い方（作品フォルダで）: VARIANT=all node tools/build.js && node tools/color-audit.mjs
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

import { lab, dE, hex } from './color-math.mjs';

// ── ページの中で画素を取る ──
function sample(r) {
  const g = window.__app.game, cv = document.querySelector('#view'), ctx = cv.getContext('2d');
  const bb = cv.getBoundingClientRect(), k = bb.width / 25.4, sx = cv.width / bb.width;
  const px = (p) => [((p.x + 0.7) * k) * sx, ((p.y + 0.7) * k) * sx];
  const img = ctx.getImageData(0, 0, cv.width, cv.height).data, W = cv.width;
  const med = (p, rad) => { const [cx, cy] = px(p), R = rad * k * sx, cs = [[], [], []];
    for (let y = Math.round(cy - R); y <= cy + R; y++) for (let x = Math.round(cx - R); x <= cx + R; x++) { if ((x - cx) ** 2 + (y - cy) ** 2 > R * R || x < 0 || y < 0 || x >= W || y >= cv.height) continue; const i = (y * W + x) * 4; for (let c = 0; c < 3; c++) cs[c].push(img[i + c]); }
    return cs.map((a) => a.sort((u, v) => u - v)[a.length >> 1]); };
  // 縁（物の外側の輪）の色: 中心の色が背景と似ていても、縁の明るさで見分けられるかを見る
  const ring = (p, r0, r1, dark = false) => { const [cx, cy] = px(p), A = r0 * k * sx, B = r1 * k * sx, cs = [[], [], []];
    for (let y = Math.round(cy - B); y <= cy + B; y++) for (let x = Math.round(cx - B); x <= cx + B; x++) { const d2 = (x - cx) ** 2 + (y - cy) ** 2; if (d2 > B * B || d2 < A * A || x < 0 || y < 0 || x >= W || y >= cv.height) continue; const i = (y * W + x) * 4; for (let c = 0; c < 3; c++) cs[c].push(img[i + c]); }
    // 輪の中の明るいほう 3 割の中央値（縁どりは細いので、輪全体の中央値だと芝や影に負ける）
    const idx = cs[0].map((_, i) => i).sort((i, j) => ((cs[0][j] + cs[1][j] + cs[2][j]) - (cs[0][i] + cs[1][i] + cs[2][i])) * (dark ? -1 : 1)).slice(0, Math.max(1, Math.round(cs[0].length * (dark ? 0.08 : 0.3))));
    return cs.map((a) => idx.map((i) => a[i]).sort((u, v) => u - v)[idx.length >> 1]); };
  const out = { red: [med(g.red, r)], blue: [med(g.blue, r)], enemy: [], mush: [], peg: [], bg: [], redEdge: [ring({ x: g.red.x, y: g.red.y - 0.06 }, 0.44, 0.54)], blueEdge: [ring({ x: g.blue.x, y: g.blue.y - 0.06 }, 0.42, 0.54)], pegEdge: g.pegs.map((p) => ring(p, 0.34, 0.39)) };
  for (const e of g.enemies) if (e.alive) out.enemy.push(med(e, r));
  for (const m of g.mush.filter((q) => q.alive).slice(0, 10)) out.mush.push(med({ x: m.x, y: m.y - 0.15 }, r * 0.8)); // かさ
  // かさの縁（上半分の楕円の縁どり。月夜は明るい縁なので明るいほう、ほかは暗いほう 3 割）。かさの中心は (x, y−0.075)、半径は横 0.375・縦 0.275 なので、その間の 0.29〜0.44 の輪の上半分を見る
  out.mushEdge = g.mush.filter((q) => q.alive).slice(0, 10).map((m) => ring({ x: m.x, y: m.y - 0.15 }, 0.3, 0.42, g.def.theme !== 'moon'));
  for (const p of g.pegs) out.peg.push(med(p, r * 0.6));
  const things = [g.red, g.blue, ...g.enemies, ...g.mush, ...g.pegs, ...(g.plants || [])];
  for (let y = 1.5; y < 17; y += 2.2) for (let x = 1.5; x < 23; x += 2.7) if (things.every((q) => Math.hypot(q.x - x, q.y - y) > 1.6)) out.bg.push(med({ x, y }, 0.3));
  return out;
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await ctx.route('https://tg.test/**', (r) => {
  let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
  r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
});
const page = await ctx.newPage();
await page.goto('https://tg.test/experiments/01-2d/'); await page.waitForTimeout(1500);
const PAIRS = [['enemy', 'mush', '敵とキノコの子'], ['enemy', 'bg', '敵と背景'], ['mush', 'bg', 'キノコの子と背景'], ['red', 'blue', '赤と青'], ['peg', 'bg', '杭と背景'], ['red', 'bg', '赤と背景'], ['blue', 'bg', '青と背景'], ['pegEdge', 'bg', '杭の縁と背景'], ['redEdge', 'bg', '赤の縁と背景'], ['blueEdge', 'bg', '青の縁と背景'], ['mushEdge', 'bg', 'キノコの子の縁と背景']];
// 見分けの組（本体と縁を合わせて見る。背景の色 1 つずつについて差の大きいほう、その中でいちばん近い背景）
const SEEN = [['見分け:赤と背景', ['red', 'redEdge'], 'bg'], ['見分け:青と背景', ['blue', 'blueEdge'], 'bg'], ['見分け:杭と背景', ['peg', 'pegEdge'], 'bg'], ['見分け:キノコの子と背景', ['mush', 'mushEdge'], 'bg'], ['見分け:敵と背景', ['enemy'], 'bg'], ['見分け:敵とキノコの子', ['enemy'], 'mush']];
const report = [];
for (const [st, theme] of [[0, '春'], [4, '夕暮れ'], [8, '月夜']]) {
  await page.evaluate((st) => window.__app.startGame('normal', 'arcade', st), st); await page.waitForTimeout(2800);
  const s = await page.evaluate(`(${sample})(0.32)`);
  for (const sim of ['normal', 'P', 'D', 'T']) for (const [a, b, label] of PAIRS) {
    let min = Infinity, pick = null;
    for (const ca of s[a]) for (const cb of s[b]) { const d = dE(lab(ca, sim), lab(cb, sim)); if (d < min) { min = d; pick = [hex(ca), hex(cb)]; } }
    if (pick) report.push({ theme, stage: st + 1, sim, pair: label, minDE: +min.toFixed(1), colors: pick });
  }
  for (const sim of ['normal', 'P', 'D', 'T']) for (const [label, parts, against] of SEEN) {
    const bgs = s[against] || []; if (!bgs.length || !parts.some((k) => (s[k] || []).length)) continue;
    let worst = Infinity;
    for (const cb of bgs) worst = Math.min(worst, Math.max(...parts.filter((k) => (s[k] || []).length).map((k) => Math.min(...s[k].map((ca) => dE(lab(ca, sim), lab(cb, sim)))))));
    report.push({ theme, stage: st + 1, sim, pair: label, seen: true, minDE: +worst.toFixed(1) });
  }
}
await browser.close();
writeFileSync(join(here, 'docs/color-audit.json'), JSON.stringify(report, null, 1) + '\n');
const SIM = { normal: 'ふつう', P: '1型', D: '2型', T: '3型' };
for (const th of ['春', '夕暮れ', '月夜']) {
  console.log(`── ${th}`);
  for (const [, , label] of PAIRS) console.log('  ' + label.padEnd(9, '　') + ' ' + ['normal', 'P', 'D', 'T'].map((sm) => { const r = report.find((q) => q.theme === th && q.sim === sm && q.pair === label); return `${SIM[sm]} ${r ? String(r.minDE).padStart(5) : '  -  '}${r && r.minDE < 10 ? '⚠' : ' '}`; }).join('  ') + (report.find((q) => q.theme === th && q.pair === label) ? '  ' + report.find((q) => q.theme === th && q.pair === label && q.sim === 'D').colors.join('/') : ''));
}
