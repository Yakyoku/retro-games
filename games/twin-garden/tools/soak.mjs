// 長時間の自動プレイ試験: ビルド済み dist を headless Chromium で開き、ランダムな操作で実時間 N 分遊び続ける（サーバーは立てない）。
// ゲームオーバーや最終結果になったら次のゲームを始める。30 秒ごとに JS ヒープ・DOM ノード数・（3D は）描画の資源数を記録し、
// 最初と最後の差（増え続けていないか）と、ページのエラーを docs/soak-<版>.json に書く。
// 使い方（作品フォルダで）: node tools/soak.mjs 2d|vr <分> [advance]
//   advance を付けると、2.5 秒ごとに本物の捕獲の道で 1 体ずつ捕まえ（閉じ方 4 種を順に）、15 秒ごとに残りを消して面クリアを起こし、面の移り変わり（盤の作り直し）を多く通す
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const variant = process.argv[2] || '2d', minutes = +(process.argv[3] || 5), advance = process.argv[4] === 'advance';
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await ctx.route('https://tg.test/**', (r) => { let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html'); if (!existsSync(f)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } }); });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await page.goto(`https://tg.test/experiments/${variant === 'vr' ? '02-vr' : '01-2d'}/`); await page.waitForTimeout(2500);
await page.evaluate((advance) => {
  const a = window.__app; let v = { r: { x: 0, y: 0 }, b: { x: 0, y: 0 } }, next = 0; window.__soak = { games: 0, stages: 0, captures: 0, misses: 0 };
  a.input.extra.push(() => { const now = performance.now(); if (now > next) { next = now + 300 + Math.random() * 900; const d = () => ({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1 }); v = Math.random() < 0.15 ? { r: { x: 0, y: 0 }, b: { x: 0, y: 0 } } : { r: d(), b: d() }; } return v; });
  const start = () => { window.__soak.games++; a.startGame(['easy', 'normal', 'hard'][window.__soak.games % 3], 'arcade', (window.__soak.games * 5) % 12); };
  start();
  setInterval(() => { const g = a.game; if (!g || a.screen !== 'play' || ['gameover', 'ending', 'final'].includes(g.phase)) { if (a.screen !== 'play' || !g || g.phase === 'gameover' || g.phase === 'final') start(); } }, 1000);
  a.on((w) => { if (w === 'end') setTimeout(start, 500); });
  if (advance) {
    // 本物の捕獲の道（captureIn → capture・chain・corner のイベント → 音・お別れの動き・わざの数え方）を通す:
    // 2.5 秒ごとに残っている回収対象の 1 体を小さな四角で囲んだ輪を、detectLoops の結果として 1 回だけ差し込む。閉じ方は 4 種を順に
    const HOW = ['cross', 'edge', 'corner', 'meet']; let k = 0;
    setInterval(() => {
      const g = a.game; if (!g || g.phase !== 'play' || g.kind === 'bonus') return;
      if (!g.__soakPatched) { const orig = g.detectLoops; g.detectLoops = function () { if (this.__force) { const p = this.__force; this.__force = null; return [p]; } return orig.call(this); }; const em = g.emit; g.emit = function (type, d) { if (type === 'huddle') window.__soak.huddles = (window.__soak.huddles || 0) + 1; if (type === 'untangle') window.__soak.untangles = (window.__soak.untangles || 0) + 1; return em.call(this, type, d); }; g.__soakPatched = true; }
      const m = g.mush.find((q) => q.alive); if (!m) return;
      const s = 0.9, poly = [{ x: m.x - s, y: m.y - s }, { x: m.x + s, y: m.y - s }, { x: m.x + s, y: m.y + s }, { x: m.x - s, y: m.y + s }];
      poly.how = HOW[k++ % 4]; if (poly.how === 'corner') poly.corner = { x: m.x, y: m.y };
      g.__force = poly; window.__soak.captures++;
    }, 2500);
    // ほどく（untangle）はでたらめな動きではまず起きないので、7 秒ごとに 1 回、ラインを直線に戻して本物と同じイベントを出す（描画・音の道を通す。n は 1 と 2 を交互に）
    let u = 0;
    setInterval(() => { const g = a.game; if (!g || g.phase !== 'play') return; g.rope.reset(); g.emit('untangle', { x: g.red.x, y: g.red.y, n: 1 + (u++ % 2) }); }, 7000);
    // それでも終わらない面（敵に囲まれるなど）は 15 秒ごとに回収対象を減らして面の移り変わり（盤の作り直し）を多く通す。
    // 4 匹以上いれば 3 匹だけ残す（なかまよび → 2.5 秒ごとの捕獲で面クリア、の道も通す）、3 匹以下なら全部消す
    setInterval(() => { const g = a.game; if (g && g.phase === 'play' && g.kind !== 'bonus') { const alive = g.mush.filter((m) => m.alive); (alive.length > 3 ? alive.slice(3) : alive).forEach((m) => { m.alive = false; }); window.__soak.stages++; } }, 15000);
  }
}, advance);
const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable');
const samples = [];
const sample = async (t) => {
  await page.evaluate(() => window.gc && window.gc());
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
  const extra = await page.evaluate(() => { const r = window.__renderer; return { soak: { ...window.__soak }, phase: window.__app.game?.phase, stage: window.__app.game?.def?.number, gl: r ? { geo: r.info.memory.geometries, tex: r.info.memory.textures, calls: r.info.render.calls } : null }; });
  samples.push({ t, heapMB: +(m.JSHeapUsedSize / 1048576).toFixed(2), nodes: m.Nodes, listeners: m.JSEventListeners, ...extra });
  console.log(JSON.stringify(samples.at(-1)));
};
const t0 = Date.now();
await sample(0);
while (Date.now() - t0 < minutes * 60000) { await page.waitForTimeout(30000); await sample(Math.round((Date.now() - t0) / 1000)); }
const first = samples[1] || samples[0], last = samples.at(-1);
const report = { variant, minutes, advance, at: new Date().toISOString(), errors: errs.slice(0, 20), errorCount: errs.length, heapMB: { first: first.heapMB, last: last.heapMB, max: Math.max(...samples.map((s) => s.heapMB)) }, nodes: { first: first.nodes, last: last.nodes }, gl: { first: first.gl, last: last.gl }, games: last.soak.games, stages: last.soak.stages, captures: last.soak.captures, huddles: last.soak.huddles || 0, untangles: last.soak.untangles || 0, samples };
writeFileSync(join(here, `docs/soak-${variant}${advance ? '-advance' : ''}.json`), JSON.stringify(report, null, 1));
console.log('DONE', JSON.stringify({ errors: report.errorCount, heap: report.heapMB, nodes: report.nodes, gl: report.gl, games: report.games, stages: report.stages, captures: report.captures, huddles: report.huddles, untangles: report.untangles }));
await browser.close();
