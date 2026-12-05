// AEGIS RELAY — 3D 版の「引っかかり」を毎回同じ条件で測る（480×270・等倍・ソフトウェア描画・サーバーは立てない）
// 使い方: node tools/perf3d.js [はじめのエリア 0〜7]     （Playwright と Chromium が入っている環境で）
// 測るもの: ①描画プログラムの数（タイトル → プレイ開始 → コア撃破 → 次のエリア。途中で増えると、その瞬間に引っかかる）
//           ②フレームの長さ（コアの前のふだんの中央値と、コアを倒してから 8 秒間のいちばん長いフレーム）
// ソフトウェア描画なので絶対値は実機よりずっと遅い。見るのは「増えていないか」「ふだんの何倍か」。
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.txt': 'text/plain' };
export const LIMITS = { programsGrow: 0, longest: 4.5 }; // プログラムは増えない／いちばん長いフレームはふだんの 4.5 倍まで

export async function measure(area = 0) {
  let chromium; try { ({ chromium } = require('playwright')); } catch { throw new Error('Playwright が見つかりません（この計測はブラウザを使います）'); }
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-perf-'));
  execFileSync(process.execPath, [path.join(here, 'build.js')], { env: { ...process.env, AEGIS_DIST: dist, VARIANT: 'all' }, stdio: 'ignore' });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const ctx = await b.newContext({ viewport: { width: 480, height: 270 }, deviceScaleFactor: 1 });
    await ctx.route('https://aegis.test/**', (r) => { let p = decodeURIComponent(new URL(r.request().url()).pathname); if (p.endsWith('/')) p += 'index.html'; const f = path.join(dist, p); if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: 'nf' }); r.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' } }); });
    const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`https://aegis.test/play3d/?debug=1&inv&area=${area}`, { timeout: 120000 }); await p.waitForTimeout(9000);
    const progs = () => p.evaluate(() => window.__renderer3.info.programs.length);
    const out = { area, programs: { title: await progs() }, errors };
    await p.evaluate(() => window.__app.select(0)); await p.waitForTimeout(5000); out.programs.play = await progs();
    await p.evaluate(() => { const g = window.__app.game, a0 = g.area; g.flags.autofire = true; g.scroll = g.def.coreWy - 150; g.waveIdx = g.def.waves.length;
      const ft = window.__ft = []; let last = performance.now(), killAt = 0, seen = false;
      const tick = () => { const now = performance.now(), g2 = window.__app.game, c = g2 && [...g2.ground.values()].find((o) => o.type === 'core'); if (c) seen = true; if (c && !c.dead) { g2.player.x = c.x; if (window.__arm) c.hp = Math.min(c.hp, 1); } if (!killAt && seen && g2 && g2.area !== a0) killAt = now; ft.push([now - last, killAt ? now - killAt : -1]); last = now; window.__seen = seen; requestAnimationFrame(tick); };
      requestAnimationFrame(tick); });
    for (let i = 0; i < 60; i++) { await p.waitForTimeout(700); if (await p.evaluate(() => !!window.__seen && [...window.__app.game.ground.values()].some((o) => o.type === 'core' && o.y > 60))) break; }
    await p.waitForTimeout(5000); await p.evaluate(() => { window.__arm = true; window.__mark = window.__ft.length; });
    for (let i = 0; i < 40; i++) { await p.waitForTimeout(500); if (await p.evaluate(() => window.__ft[window.__ft.length - 1][1] > 0)) break; }
    out.programs.coreKill = await progs(); await p.waitForTimeout(8500); out.programs.nextArea = await progs();
    Object.assign(out, await p.evaluate(() => { const ft = window.__ft, m = window.__mark, base = ft.slice(Math.max(0, m - 40), m).map((f) => f[0]).sort((x, y) => x - y), after = ft.filter((f) => f[1] >= 0 && f[1] < 8000); const worst = after.reduce((w, f) => (f[0] > w[0] ? f : w), [0, 0]); return { switched: after.length > 0, baseMs: Math.round(base[base.length >> 1] || 0), longestMs: Math.round(worst[0]), longestAtMs: Math.round(worst[1]) }; }));
    out.ratio = out.baseMs ? Math.round(out.longestMs / out.baseMs * 100) / 100 : null;
    out.programsGrow = Math.max(out.programs.play, out.programs.coreKill, out.programs.nextArea) - out.programs.title;
    out.ok = out.switched && !errors.length && out.programsGrow <= LIMITS.programsGrow && out.ratio !== null && out.ratio <= LIMITS.longest;
    return out;
  } finally { await b.close(); fs.rmSync(dist, { recursive: true, force: true }); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const r = await measure(+(process.argv[2] || 0));
  console.log(`はじめのエリア ${r.area + 1}`);
  console.log(`描画プログラム: タイトル ${r.programs.title} → プレイ ${r.programs.play} → コア撃破 ${r.programs.coreKill} → 次のエリア ${r.programs.nextArea}（増えた数 ${r.programsGrow}／上限 ${LIMITS.programsGrow}）`);
  console.log(`フレーム: ふだんの中央値 ${r.baseMs}ms／コアを倒してから 8 秒間のいちばん長いフレーム ${r.longestMs}ms（${r.longestAtMs}ms 後、ふだんの ${r.ratio} 倍／上限 ${LIMITS.longest} 倍）`);
  if (r.errors.length) console.log('エラー: ' + r.errors.join(' / '));
  console.log(r.ok ? 'OK' : r.switched ? 'NG（上限をこえた）' : 'NG（次のエリアまで進めなかった）');
  process.exit(r.ok ? 0 : 1);
}
