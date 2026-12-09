// 評価用の撮影: ビルド済みの dist を headless Chromium で開き、実際に操作して各場面を撮る（サーバーは立てない）。
// 使い方（作品フォルダで）: VARIANT=all node tools/build.js && node tools/eval-shots.mjs <出力フォルダ>
//   Playwright はコンテナの /opt/node-tools のものを使う。VR の撮影には IWER（npm i iwer@2）を
//   環境変数 IWER_JS（iwer.min.js のパス）で渡す。無ければ VR の XR 場面は飛ばす。
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const out = process.argv[2] || join(here, 'dist-shots');
mkdirSync(out, { recursive: true });
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
async function route(ctx) {
  await ctx.route('https://tg.test/**', (r) => {
    let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
  });
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const els = [0.02, 0.08, 0.2, 0.3, 0.45, 0.55, 0.9, 1.55];
const setMiss = (el) => { const g = window.__app.game; Object.defineProperty(g, 'phase', { get: () => 'miss', set: () => {}, configurable: true }); g.phaseLen = 96; Object.defineProperty(g, 'phaseT', { get: () => 96 - el * 60, set: () => {}, configurable: true }); };
{ const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }); await route(ctx);
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('crash', () => console.log('CRASH'));
  await page.goto('https://tg.test/experiments/02-vr/'); await page.waitForTimeout(3000);
  await page.evaluate(() => window.__app.startGame('normal', 'arcade', 0)); await page.waitForTimeout(3000);
  await page.evaluate(() => { window.__app.pause(); document.querySelectorAll('.menu,.banner').forEach((e) => { e.style.visibility = 'hidden'; }); window.__r3.fitCamera = () => {}; });
  for (const [i, el] of els.entries()) {
    await page.evaluate(`(${setMiss})(${el})`);
    await page.evaluate(() => { const r3 = window.__r3, g = window.__app.game; const sc = r3.s, c = r3.garden.position, p = g.red; const x = c.x + (p.x - 12) * sc, z = c.z + (p.y - 9) * sc; r3.camera.position.set(x, c.y + 0.7 * sc, z + 3.4 * sc); r3.camera.lookAt(x, c.y + 0.55 * sc, z); });
    await page.waitForTimeout(900);
    await page.evaluate(() => { window.__r3.red.visible = true; });
    await page.screenshot({ path: `${out}/miss3d-${i}.png`, clip: { x: 440, y: 150, width: 400, height: 500 } });
    console.log('shot', i);
  }
  console.log('3d', errs); await ctx.close(); }
await browser.close();
