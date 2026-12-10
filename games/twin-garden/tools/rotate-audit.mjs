// 画面の回転の点検（自動）。2D の遊ぶ画面で 1024×768→768×1024・375×667→667×375・667×375→375×667 に回し、
//   canvas と描画バッファ・HUD が新しい画面に合うか、回した後に左右 2 本の指で赤は左・青は右へ動くか、指を置いたまま回ったら 2 人とも止まるか、例外がないかを調べる。
//   3D の画面も同じ 3 通りに回し、カメラの縦横比が描画先に合うか・描画先が HUD の下から画面いっぱいか・盤の四隅が画面に入るか。
//   結果 docs/rotate-audit.json。使い方（作品フォルダで）: VARIANT=all node tools/build.js && node tools/rotate-audit.mjs
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import('/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const browser = await chromium.launch();
const out = []; let bad = 0;
for (const [a, b] of [[[1024, 768], [768, 1024]], [[375, 667], [667, 375]], [[667, 375], [375, 667]]]) {
  const ctx = await browser.newContext({ viewport: { width: a[0], height: a[1] }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await ctx.route('https://tg.test/**', (r) => {
    let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('https://tg.test/experiments/01-2d/'); await page.waitForTimeout(1500);
  await page.evaluate(() => window.__app.startGame('normal', 'arcade', 0)); await page.waitForTimeout(2500);
  const info = () => page.evaluate(() => { const c = document.querySelector('canvas'); const r = c.getBoundingClientRect(); const h = document.getElementById('hud')?.getBoundingClientRect(); return { vw: innerWidth, vh: innerHeight, canvas: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)], buf: [c.width, c.height], hud: h && [Math.round(h.x), Math.round(h.y), Math.round(h.width), Math.round(h.height)], screen: window.__app.screen }; });
  const before = await info();
  await page.setViewportSize({ width: b[0], height: b[1] }); await page.waitForTimeout(800);
  const after = await info();
  // 回転後、左の指で赤を動かす
  await page.evaluate(() => window.__app.startGame('normal', 'arcade', 0)); await page.waitForTimeout(1800);
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p) => ({ x: p.x, y: p.y, id: p.id, radiusX: 8, radiusY: 8, force: 1 })) });
  const pos = () => page.evaluate(() => { const g = window.__app.game; return [g.red.x, g.red.y, g.blue.x, g.blue.y]; });
  const W = b[0], H = b[1], D = Math.min(W, H) * 0.12;
  const L = { id: 1, x: W * 0.22, y: H * 0.62 }, R = { id: 2, x: W * 0.78, y: H * 0.62 };
  const p0 = await pos(); await touch('touchStart', [L, R]);
  for (let i = 1; i <= 6; i++) { await touch('touchMove', [{ ...L, x: L.x - D * i / 6 }, { ...R, x: R.x + D * i / 6 }]); await page.waitForTimeout(40); }
  await page.waitForTimeout(250); const p1 = await pos();
  // 指を置いたまま回った（screen.orientation の change）→ 2 本とも離した扱いで 2 人とも止まる
  await page.evaluate(() => screen.orientation.dispatchEvent(new Event('change'))); await page.waitForTimeout(150);
  const q0 = await pos(); await page.waitForTimeout(300); const q1 = await pos(); await touch('touchEnd', []);
  const held = +Math.hypot(q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2], q1[3] - q0[3]).toFixed(3);
  const r = { from: a, to: b, before, after, redDx: +(p1[0] - p0[0]).toFixed(2), blueDx: +(p1[2] - p0[2]).toFixed(2), movedAfterRotateHeld: held, errs, problems: [] };
  const c = after.canvas;
  if (c[0] < 0 || c[1] < 0 || c[0] + c[2] > b[0] + 1 || c[1] + c[3] > b[1] + 1) r.problems.push('盤が画面の外');
  if (after.hud && Math.abs(after.hud[2] - b[0]) > 1) r.problems.push('HUD の幅が合わない');
  if (after.hud && c[1] < after.hud[1] + after.hud[3]) r.problems.push('盤が HUD の下');
  if (Math.abs(after.buf[0] / c[2] - 2) > 0.05) r.problems.push('描画バッファが画面に合わない');
  if (!(r.redDx < -0.5 && r.blueDx > 0.5)) r.problems.push('回した後の指で動かない');
  if (held > 0.02) r.problems.push('指を置いたまま回すと動き続ける');
  if (errs.length) r.problems.push('例外');
  bad += r.problems.length; out.push(r); console.log(JSON.stringify(r));
  await ctx.close();
}
// 3D（画面の 3D）: 回した後にカメラの縦横比が描画先に合い、盤の四隅が画面に入るか
for (const [a, b] of [[[1024, 768], [768, 1024]], [[375, 667], [667, 375]], [[667, 375], [375, 667]]]) {
  const ctx = await browser.newContext({ viewport: { width: a[0], height: a[1] }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  await ctx.route('https://tg.test/**', (r) => {
    let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('https://tg.test/experiments/02-vr/'); await page.waitForTimeout(2500);
  await page.evaluate(() => window.__app.startGame('normal', 'arcade', 0)); await page.waitForTimeout(2500);
  await page.setViewportSize({ width: b[0], height: b[1] }); await page.waitForTimeout(2500);
  const m = await page.evaluate(() => {
    const r3 = window.__r3, cam = r3.camera, c = window.__renderer.domElement, rc = c.getBoundingClientRect();
    const hud = document.getElementById('hud')?.getBoundingClientRect();
    r3.garden.updateMatrixWorld(true); cam.updateMatrixWorld(true);
    const V = cam.position.constructor; let minX = 1, maxX = -1, minY = 1, maxY = -1;
    for (const [x, y] of [[0, 0], [24, 0], [0, 18], [24, 18]]) {
      const v = r3.garden.localToWorld(new V(x - 12, 0, y - 9)).project(cam);
      minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
    }
    return { aspect: +cam.aspect.toFixed(4), cssAspect: +(rc.width / rc.height).toFixed(4), canvas: [Math.round(rc.x), Math.round(rc.y), Math.round(rc.width), Math.round(rc.height)], hudBottom: hud ? Math.round(hud.bottom) : 0, ndc: [minX, maxX, minY, maxY].map((q) => +q.toFixed(3)), screen: window.__app.screen };
  });
  const r = { view: '3d', from: a, to: b, ...m, errs, problems: [] };
  if (Math.abs(m.aspect - m.cssAspect) > 0.01) r.problems.push('3D: カメラの縦横比が画面に合わない');
  if (Math.abs(m.canvas[2] - b[0]) > 1 || Math.abs(m.canvas[1] + m.canvas[3] - b[1]) > 1) r.problems.push('3D: 描画先が画面に合わない');
  if (m.canvas[1] < m.hudBottom - 1) r.problems.push('3D: 描画先が HUD の下');
  if (m.ndc[0] < -1 || m.ndc[1] > 1 || m.ndc[2] < -1 || m.ndc[3] > 1) r.problems.push('3D: 盤の角が画面の外');
  if (errs.length) r.problems.push('例外');
  bad += r.problems.length; out.push(r); console.log(JSON.stringify(r));
  await ctx.close();
}
await browser.close();
writeFileSync(join(here, 'docs/rotate-audit.json'), JSON.stringify({ at: new Date().toISOString(), problems: bad, cases: out }, null, 2) + '\n');
console.log('問題', bad);
process.exit(bad ? 1 : 0);
