// 3D の重さの測定: 全 12 面で遊ぶ画面になってから約 1.5 秒、renderer.info から 1 フレームあたりの描画の呼び出し（影の描画を含む）と三角形の数、
// 見えているメッシュ・Sprite の数を数える。Quest 3 は両目を描くので画面の値のおよそ 2 倍になる（multiview が無いとき）。
// 結果は docs/drawcall-audit.json。node tools/drawcall-audit.mjs（ビルド済みの dist を使う）
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
export const LIMITS = { calls: 400 }; // 画面の 1 フレーム（影を含む）の上限の目安。両目で 800
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await ctx.route('https://tg.test/**', (r) => {
  let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
  r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
});
const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto('https://tg.test/experiments/02-vr/'); await page.waitForTimeout(4000);
const rows = [];
for (let i = 0; i < 12; i++) {
  rows.push(await page.evaluate(async (i) => {
    const app = window.__app, R = window.__renderer, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    app.startGame('normal', 'arcade', i);
    for (let k = 0; k < 200 && app.game.phase !== 'play'; k++) await wait(50);
    await wait(1200);
    R.info.autoReset = false; R.info.reset(); const f0 = R.info.render.frame; await wait(1500);
    const f = Math.max(R.info.render.frame - f0, 1), calls = Math.round(R.info.render.calls / f), tris = Math.round(R.info.render.triangles / f);
    R.info.autoReset = true;
    const vis = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    let meshes = 0; window.__r3.scene.traverse((o) => { if ((o.isMesh || o.isSprite || o.isPoints) && vis(o)) meshes++; });
    return { stage: i + 1, frames: f, calls, tris, meshes };
  }, i));
}
const worst = Math.max(...rows.map((r) => r.calls));
for (const r of rows) console.log(`${String(r.stage).padStart(2)} 面: 呼び出し ${r.calls}/フレーム・三角形 ${r.tris}・見えている部品 ${r.meshes}（${r.frames} フレーム）`);
console.log(`いちばん多い面 ${worst}/フレーム（目安 ${LIMITS.calls}）・エラー ${errs.length}`);
writeFileSync(join(here, 'docs/drawcall-audit.json'), JSON.stringify({ at: new Date().toISOString(), limits: LIMITS, worst, rows, errors: errs }, null, 1) + '\n');
await browser.close();
