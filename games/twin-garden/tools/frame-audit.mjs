// 画面の中に収まるか（「動き」観点 16 の根拠）: ビルド済みの dist を headless Chromium で開き、5 つの画面の大きさで
// 自機 2 人を盤の四隅と中央に置き（ばね草の跳ねの高さ 0.7 も足す）、見えている絵の外接箱が画面の中にあって HUD に隠れないかを数える。
// 2D は render2d の cssRect（跳ねは shared/anim/frame.js の capLift を通した高さ）（盤 → CSS px）と、size-audit-2d で測った絵の大きさ（横 1.1・縦 1.24、足もとが中心から 0.3 下）。
// 3D は見えている部品の外接箱の 8 点を camera で投影する（同じフレームの中で計算するのでカメラとずれない）。
// 使い方（作品フォルダで）: VARIANT=all node tools/build.js && node tools/frame-audit.mjs   → docs/motion/frame-audit.json
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const SIZES = [[375, 667, 'スマホ縦'], [667, 375, 'スマホ横'], [1024, 768, 'iPad 横'], [1280, 800, 'PC'], [1920, 1080, 'テレビ']];
const SPOTS = [[0.35, 0.35, '左上'], [23.65, 0.35, '右上'], [0.35, 17.65, '左下'], [23.65, 17.65, '右下'], [12, 9, '中央']];
const HOP = 0.7;
const browser = await chromium.launch();
const res = { at: new Date().toISOString(), cases: [], problems: [], errs: [] };
for (const v of ['2d', '3d']) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 600 } });
  await ctx.route('https://tg.test/**', (r) => {
    let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
  });
  const page = await ctx.newPage(); page.on('pageerror', (e) => res.errs.push(v + ': ' + e.message));
  await page.goto(`https://tg.test/experiments/${v === '2d' ? '01-2d' : '02-vr'}/`); await page.waitForTimeout(v === '2d' ? 1500 : 4000);
  await page.evaluate(() => window.__app.startGame('normal', 'arcade', 0));
  await page.waitForFunction(() => window.__app.game.phase === 'play', null, { timeout: 150000 });
  if (v === '2d') await page.evaluate(async () => { window.__capLift = (await import('/shared/anim/frame.js')).capLift; }); // 2D が実際に使う跳ねの上限
  await page.evaluate(() => { const g = window.__app.game; g.enemies.forEach((e) => { e.alive = false; }); g.lives = 99; });
  for (const [w, h, label] of SIZES) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(v === '2d' ? 400 : 1500);
    for (const [x, y, spot] of SPOTS) {
      const box = await page.evaluate(({ v, x, y, HOP }) => {
        const g = window.__app.game; for (const p of [g.red, g.blue]) { p.x = x; p.y = y; p.px = x; p.py = y; }
        const hud = document.getElementById('hud'), hr = hud && !hud.hidden ? hud.getBoundingClientRect() : null;
        let b;
        if (v === '2d') {
          const r = window.__r2d.cssRect, F = 0.7, cx = r.x + (x + F) * r.k, cy = r.y + (y + F) * r.k, L = window.__capLift ? window.__capLift(HOP, y) : HOP;
          b = { x0: cx - 0.55 * r.k, x1: cx + 0.55 * r.k, y0: cy + (0.3 - 1.24 - L) * r.k, y1: cy + 0.3 * r.k };
        } else {
          const r3 = window.__r3, o = r3.red, cam = r3.camera, cv = document.querySelector('canvas').getBoundingClientRect();
          o.position.set(x - 12, HOP, y - 9); o.updateMatrixWorld(true); cam.updateMatrixWorld(true);
          let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const V = new (o.position.constructor)();
          o.traverse((m) => { if (!m.isMesh || !m.visible) return; m.geometry.computeBoundingBox(); const bb = m.geometry.boundingBox; for (const a of [bb.min.x, bb.max.x]) for (const bq of [bb.min.y, bb.max.y]) for (const c of [bb.min.z, bb.max.z]) { V.set(a, bq, c).applyMatrix4(m.matrixWorld).project(cam); const sx = cv.x + (V.x + 1) / 2 * cv.width, sy = cv.y + (1 - V.y) / 2 * cv.height; x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy); } });
          o.position.y = 0; o.updateMatrixWorld(true);
          b = { x0, x1, y0, y1, canvas: { x: cv.x, y: cv.y, w: cv.width, h: cv.height } };
        }
        const W = innerWidth, H = innerHeight;
        const out = b.x0 < 0 || b.y0 < 0 || b.x1 > W || b.y1 > H;
        const underHud = hr ? b.x1 > hr.left && b.x0 < hr.right && b.y1 > hr.top && b.y0 < hr.bottom : false;
        const r = (n) => Math.round(n);
        return { box: [r(b.x0), r(b.y0), r(b.x1), r(b.y1)], hud: hr ? [r(hr.left), r(hr.top), r(hr.right), r(hr.bottom)] : null, out, underHud, margin: r(Math.min(b.x0, b.y0 - (hr && b.x1 > hr.left && b.x0 < hr.right && hr.bottom <= b.y0 + 1 ? hr.bottom : 0), W - b.x1, H - b.y1)) };
      }, { v, x, y, HOP });
      const c = { variant: v, size: `${w}×${h}`, label, spot, ...box };
      res.cases.push(c);
      if (c.out || c.underHud) res.problems.push(c);
    }
  }
  await ctx.close();
}
res.summary = { cases: res.cases.length, problems: res.problems.length, minMarginPx: Math.min(...res.cases.map((c) => c.margin)) };
res.note = '自機（跳ねの高さ 0.7 を足した絵）が盤の四隅と中央のどこにいても、5 つの画面の大きさで画面の外に出ず HUD に隠れないか。margin は画面の端（上は HUD の下端）までのいちばん近い余り（px）';
writeFileSync(join(here, 'docs/motion/frame-audit.json'), JSON.stringify(res, null, 1) + '\n');
console.log(JSON.stringify({ summary: res.summary, problems: res.problems, errs: res.errs }));
await browser.close();
