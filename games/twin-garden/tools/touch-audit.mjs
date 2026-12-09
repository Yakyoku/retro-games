// タッチ操作の点検（自動）。スマホ（375×667 縦・667×375 横）とタブレット（1024×768）の 2D の画面で、CDP の Input.dispatchTouchEvent で本物の指の動きを送り、
//   1. 左の指だけ上へ → 赤だけが上へ動く ・2. 右の指だけ上へ → 青だけが上へ動く（2 人が近づくと「くっつく」が起きるので離れる向きだけ）
//   3. 左右 2 本の指を同時に外へ → 2 人とも動く ・4. 2 本のうち左だけ離す → 青は動き続け、赤は止まる
//      （CDP の touchMove は一部の指だけ離せないので、左の指の pointerup はページの中で送る。指の ID は pointerdown を聞いて取る）
//   5. 一時停止のボタンを押す → 一時停止の画面になる（指の位置が画面の中か・ボタンが指で押せる大きさ 44px 以上か も）
// を調べる。結果 docs/touch-audit.json。使い方（作品フォルダで）: VARIANT=all node tools/build.js && node tools/touch-audit.mjs
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const browser = await chromium.launch();
const out = [];
for (const [w, h] of [[375, 667], [667, 375], [1024, 768]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await ctx.route('https://tg.test/**', (r) => {
    let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('https://tg.test/experiments/01-2d/'); await page.waitForTimeout(1500);
  await page.evaluate(() => window.__app.startGame('normal', 'arcade', 0)); await page.waitForTimeout(2500);
  await page.evaluate(() => { window.__pids = []; addEventListener('pointerdown', (e) => window.__pids.push({ id: e.pointerId, x: e.clientX }), true); });
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p) => ({ x: p.x, y: p.y, id: p.id, radiusX: 8, radiusY: 8, force: 1 })) });
  const pos = () => page.evaluate(() => { const g = window.__app.game; return { r: [g.red.x, g.red.y], b: [g.blue.x, g.blue.y], screen: window.__app.screen }; });
  const L = { id: 1, x: w * 0.22, y: h * 0.62 }, R = { id: 2, x: w * 0.78, y: h * 0.62 }, D = Math.min(w, h) * 0.12;
  const moved = (a, b) => ({ r: +Math.hypot(b.r[0] - a.r[0], b.r[1] - a.r[1]).toFixed(2), b: +Math.hypot(b.b[0] - a.b[0], b.b[1] - a.b[1]).toFixed(2), rdy: +(b.r[1] - a.r[1]).toFixed(2), bdy: +(b.b[1] - a.b[1]).toFixed(2), rdx: +(b.r[0] - a.r[0]).toFixed(2), bdx: +(b.b[0] - a.b[0]).toFixed(2) });
  const steps = async (fn, n = 6) => { for (let i = 1; i <= n; i++) { await fn(i / n); await page.waitForTimeout(40); } };
  // 毎回 1 面を始め直す（前の動きで敵に当たってミスになると、2 人とも出発点へ戻り入力も止まるため）
  const fresh = async () => { await page.evaluate(() => window.__app.startGame('normal', 'arcade', 0)); await page.waitForTimeout(1800); };
  const res = {}, p = [];
  // 1. 左の指だけ上へ
  await fresh(); let a = await pos(); await touch('touchStart', [L]); await steps((k) => touch('touchMove', [{ ...L, y: L.y - D * k }])); await page.waitForTimeout(100);
  let b = await pos(); await touch('touchEnd', []); res.leftOnly = moved(a, b);
  if (!(res.leftOnly.rdy < -0.5 && res.leftOnly.b < 0.05)) p.push(`左の指: 赤 ${res.leftOnly.rdy}・青 ${res.leftOnly.b}`);
  await page.waitForTimeout(300);
  // 2. 右の指だけ上へ
  await fresh(); a = await pos(); await touch('touchStart', [R]); await steps((k) => touch('touchMove', [{ ...R, y: R.y - D * k }])); await page.waitForTimeout(100);
  b = await pos(); await touch('touchEnd', []); res.rightOnly = moved(a, b);
  if (!(res.rightOnly.bdy < -0.5 && res.rightOnly.r < 0.05)) p.push(`右の指: 青 ${res.rightOnly.bdy}・赤 ${res.rightOnly.r}`);
  await page.waitForTimeout(300);
  // 3. 2 本同時に外へ（赤は左・青は右） → 4. 左だけ離す
  await fresh(); await page.evaluate(() => { window.__pids.length = 0; });
  a = await pos(); await touch('touchStart', [L, R]);
  await steps((k) => touch('touchMove', [{ ...L, x: L.x - D * k }, { ...R, x: R.x + D * k }]), 6); await page.waitForTimeout(250);
  b = await pos(); res.both = moved(a, b);
  if (!(res.both.rdx < -0.5 && res.both.bdx > 0.5)) p.push(`2 本同時: 赤 ${res.both.rdx}・青 ${res.both.bdx}`);
  await page.evaluate(() => { const l = window.__pids.find((q) => q.x < innerWidth / 2); if (l) dispatchEvent(new PointerEvent('pointerup', { pointerId: l.id, pointerType: 'touch', bubbles: true })); });
  const c = await pos(); await page.waitForTimeout(250); const d = await pos(); res.afterLift = moved(c, d);
  await touch('touchEnd', []);
  if (!(res.afterLift.b > 0.5 && res.afterLift.r < 0.05)) p.push(`左を離した後: 赤 ${res.afterLift.r}・青 ${res.afterLift.b}`);
  await page.waitForTimeout(300);
  res.phases = (await pos()).screen;
  // 5. 一時停止のボタン
  const btn = await page.evaluate(() => { const e = document.getElementById('ts-pause'); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, vis: getComputedStyle(e).display !== 'none' && r.width > 0 }; });
  res.pauseBtn = { w: Math.round(btn.w), h: Math.round(btn.h) };
  if (!btn.vis) p.push('一時停止のボタンが見えない');
  else {
    if (btn.w < 44 || btn.h < 44) p.push(`一時停止のボタンが小さい ${Math.round(btn.w)}×${Math.round(btn.h)}`);
    await touch('touchStart', [{ id: 3, x: btn.x, y: btn.y }]); await touch('touchEnd', []); await page.waitForTimeout(400);
    res.afterPause = (await pos()).screen; if (res.afterPause !== 'pause') p.push(`一時停止のボタンで画面が ${res.afterPause}`);
  }
  out.push({ w, h, problems: p, errs, ...res });
  console.log(`${w}×${h}`, p.length ? p.join(' / ') : 'OK', JSON.stringify(res), errs.length);
  await ctx.close();
}
await browser.close();
const issues = out.reduce((n, o) => n + o.problems.length + o.errs.length, 0);
writeFileSync(join(here, 'docs/touch-audit.json'), JSON.stringify({ at: new Date().toISOString(), issues, cases: out }, null, 1) + '\n');
console.log(`画面 ${out.length}・問題 ${issues} 件`);
