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
const res = {};
for (const [v, rate] of [['02-vr', 1], ['02-vr', 4], ['01-2d', 8]]) {
  const cctx = await browser.newContext({ viewport: { width: 640, height: 480 } });
  await route(cctx);
  const cp = await cctx.newPage(); const errs = []; cp.on('pageerror', (e) => errs.push(String(e)));
  await cp.goto(`https://tg.test/experiments/${v}/`); await cp.waitForFunction(() => window.__app && (window.__r3 || window.__r2d), null, { timeout: 60000 });
  await cp.evaluate(() => window.__app.startGame('normal', 'arcade', 1));
  await cp.waitForFunction(() => window.__app.game.phase === 'play', null, { timeout: 90000 });
  const cdp = await cctx.newCDPSession(cp); await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await cp.keyboard.down('KeyD');
  const L = await cp.evaluate((v) => new Promise((ok) => { const g = window.__app.game, L = []; let t0 = null; const f = (ts) => { t0 ??= ts;
    let bd = null, rd = null; if (v === '02-vr') { const r3 = window.__r3; const i = g.enemies.findIndex((e) => e.kind === 'patrol'); bd = r3.enemies[i].userData.gait?.dph; rd = r3.red.userData.persSt?.dph; } else { const r = window.__r2d; const e = g.enemies.find((e) => e.kind === 'patrol'); bd = r.gaits?.get(e.id)?.dph; rd = r.persSt?.round?.dph; }
    L.push({ ts, bd, rd, x: g.red.x }); if (ts - t0 < 3000) requestAnimationFrame(f); else ok(L); }; requestAnimationFrame(f); }), v);
  await cp.keyboard.up('KeyD');
  const fade = (d) => (!(d > 0.22) ? 1 : Math.max(0, 1 - (d - 0.22) / 0.2));
  const dts = L.slice(1).map((r, i) => r.ts - L[i].ts).sort((a, b) => a - b);
  const bds = L.map((r) => r.bd).filter((x) => x > 0), rds = L.map((r) => r.rd).filter((x) => x > 0);
  res[`${v}@${rate}x`] = { frames: L.length, fps: +(1000 / dts[Math.floor(dts.length / 2)]).toFixed(1), beetleCyclesPerFrame: bds.length ? +Math.max(...bds).toFixed(2) : null, beetleFade: bds.length ? +fade(Math.max(...bds)).toFixed(2) : null, akaneCyclesPerFrame: rds.length ? +Math.max(...rds).toFixed(2) : null, akaneFade: rds.length ? +fade(Math.max(...rds)).toFixed(2) : null, errs };
  await cctx.close();
}
console.log(JSON.stringify(res));
await browser.close();
