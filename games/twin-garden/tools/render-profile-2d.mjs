// 2D の描画の時間の内訳（render2d の各メソッドの自分の時間〔呼んだ先を除く〕を performance.now で測る）
// フレームの間隔はこのコンテナ（4 コア・ソフトウェアの GPU）では絵の量に比例して 0.4 秒ほどの詰まりが出る。同じくらいの塗り・線の数の
// 何もしないページでも同じように詰まるので、作品の JS ではなく環境の描画の速さ（改善 161）。実機の fps は weekend
// 使い方: node tools/render-profile-2d.mjs [CPU を遅くする倍率=1]。結果 docs/render-profile-2d.json
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await ctx.route('https://tg.test/**', (r) => {
  let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
  r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
});
const rate = +(process.argv[2] || 1);
const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto('https://tg.test/experiments/01-2d/'); await page.waitForTimeout(1500);
if (rate > 1) { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate }); }
await page.evaluate(() => {
  const r = window.__r2d, P = Object.getPrototypeOf(r), st = [], prof = (window.__prof = { self: {}, calls: {}, frames: [] });
  for (const k of Object.getOwnPropertyNames(P)) {
    if (k === 'constructor' || typeof P[k] !== 'function') continue;
    const f = P[k];
    P[k] = function (...a) {
      const t0 = performance.now(); st.push(0);
      try { return f.apply(this, a); } finally {
        const dt = performance.now() - t0, child = st.pop();
        prof.self[k] = (prof.self[k] || 0) + dt - child; prof.calls[k] = (prof.calls[k] || 0) + 1;
        if (st.length) st[st.length - 1] += dt; else if (k === 'render') prof.frames.push(dt);
      }
    };
  }
});
// 1 フレーム全体（App.frame）・HUD（ui.hud）・共通コアの step と、requestAnimationFrame の間隔も測る（描画以外の重さを分ける）
await page.evaluate(() => {
  const app = window.__app, prof = window.__prof, wrap = (o, k, key) => { const f = o[k]; o[k] = function (...a) { const t0 = performance.now(); try { return f.apply(this, a); } finally { (prof[key] = prof[key] || []).push(performance.now() - t0); } }; };
  wrap(app, 'frame', 'whole'); wrap(app.ui, 'hud', 'hud');
  let last = 0; const tick = (t) => { if (last) (prof.gap = prof.gap || []).push(t - last); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
});
const rows = [];
for (const i of [0, 4, 8, 11]) {
  await page.evaluate((i) => window.__app.startGame('normal', 'arcade', i), i);
  await page.waitForTimeout(2500);
  await page.evaluate(() => { const p = window.__prof; p.self = {}; p.calls = {}; p.frames = []; p.whole = []; p.hud = []; p.gap = []; window.__app.game.lives = 99; });
  const keys = ['d', 'w', 'a', 's', 'ArrowLeft', 'ArrowUp'];
  for (let k = 0; k < 6; k++) { await page.keyboard.down(keys[k]); await page.waitForTimeout(500); await page.keyboard.up(keys[k]); }
  rows.push(await page.evaluate((i) => {
    const p = window.__prof, f = p.frames.slice().sort((a, b) => a - b), n = f.length || 1;
    const top = Object.entries(p.self).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => ({ fn: k, msPerFrame: +(v / n).toFixed(3), calls: Math.round(p.calls[k] / n) }));
    const avg = (a) => +((a || []).reduce((x, y) => x + y, 0) / Math.max(1, (a || []).length)).toFixed(2), pct = (a, q) => { const b = (a || []).slice().sort((x, y) => x - y); return +(b[Math.floor(b.length * q)] || 0).toFixed(1); };
    return { stage: i + 1, whole: avg(p.whole), hud: avg(p.hud), gap: avg(p.gap), gapP95: pct(p.gap, 0.95), frames: f.length, mean: +(f.reduce((a, b) => a + b, 0) / n).toFixed(2), p95: +(f[Math.floor(n * 0.95)] || 0).toFixed(2), top };
  }, i));
}
for (const r of rows) { console.log(`${String(r.stage).padStart(2)} 面: 描画 平均 ${r.mean}ms・p95 ${r.p95}ms／1 フレーム全体 ${r.whole}ms・HUD ${r.hud}ms／フレームの間隔 ${r.gap}ms（p95 ${r.gapP95}）（${r.frames} フレーム）`); for (const t of r.top) console.log(`    ${t.fn.padEnd(18)} ${t.msPerFrame}ms ×${t.calls}`); }
console.log('エラー', errs.length, errs.slice(0, 2));
writeFileSync(join(here, `docs/render-profile-2d${rate > 1 ? '-x' + rate : ''}.json`), JSON.stringify({ at: new Date().toISOString(), cpuRate: rate, rows, errors: errs }, null, 1) + '\n');
await browser.close();
