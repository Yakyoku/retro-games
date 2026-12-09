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
const cctx = await browser.newContext({ viewport: { width: 640, height: 480 }, deviceScaleFactor: 2 });
await route(cctx);
const cp = await cctx.newPage(); const errs = []; cp.on('pageerror', (e) => errs.push(String(e)));
await cp.goto('https://tg.test/experiments/01-2d/'); await cp.waitForTimeout(1500);
await cp.evaluate(() => window.__app.startGame('normal', 'arcade', 4));
await cp.waitForFunction(() => window.__app.game.phase === 'play', null, { timeout: 15000 });
await cp.evaluate(() => { const g = window.__app.game; g.enemies.forEach((e) => { e.alive = false; }); });
const cv = await cp.$('#view'); const bb = await cv.boundingBox(); const k = bb.width / 25.4;
const P = await cp.evaluate(() => { const g = window.__app.game; return { r: { x: g.red.x, y: g.red.y }, b: { x: g.blue.x, y: g.blue.y } }; });
const clip = { x: bb.x + ((P.r.x + P.b.x) / 2 + 0.7 - 4) * k, y: bb.y + (P.r.y + 0.7 - 1.7) * k, width: 8 * k, height: 3 * k };
for (const el of [0.06, 0.12, 0.18, 0.24, 0.3]) {
  await cp.evaluate((el) => { const r = window.__r2d; r.joy = { cheer: { A: 0.06, L: 0.1, H: 0.28, squash: 0.15, stretch: 0.12, land: 0.16 }, sec: 0.3, happy: 0.9, big: false, turns: 1 }; Object.defineProperty(r.mood, 'happy', { get: () => 0.9 - el, set() {}, configurable: true }); }, el);
  await cp.waitForTimeout(120);
  await cp.screenshot({ path: join(out, `spin-${el}.png`), clip });
}
console.log(JSON.stringify({ errs }));
await browser.close();
