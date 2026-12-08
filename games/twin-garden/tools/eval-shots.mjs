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
const log = [];
const shot = async (page, name) => { await page.screenshot({ path: join(out, name + '.png'), timeout: 120000 }); log.push(name); };
const toward = `(p,t)=>{const dx=t.x-p.x,dy=t.y-p.y,d=Math.hypot(dx,dy);return d<0.05?{x:0,y:0}:{x:dx/d,y:dy/d};}`;
// 指定の点まで自機を動かす（キー入力の代わりに入力源を足す）
const drive = (page, rt, bt) => page.evaluate(([rt, bt, tw]) => new Promise((res) => {
  const f = eval(tw), a = window.__app; const src = () => ({ r: rt ? f(a.game.red, rt) : { x: 0, y: 0 }, b: bt ? f(a.game.blue, bt) : { x: 0, y: 0 } });
  a.input.extra.push(src);
  const t0 = performance.now();
  const chk = () => { const g = a.game; const ok = (p, t) => !t || Math.hypot(p.x - t.x, p.y - t.y) < 0.06; if ((ok(g.red, rt) && ok(g.blue, bt)) || performance.now() - t0 > 15000 || g.phase !== 'play') { a.input.extra.splice(a.input.extra.indexOf(src), 1); res(); } else requestAnimationFrame(chk); };
  chk();
}), [rt, bt, toward]);

// ── 2D ──
for (const [vw, vh, tag] of [[1280, 800, '2d']]) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
  await route(ctx);
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('https://tg.test/experiments/01-2d/'); await page.waitForTimeout(1500);
  await shot(page, `${tag}-01-title`);
  await page.evaluate(() => window.__app.startGame('normal', 'arcade', 0)); await page.waitForTimeout(400);
  await shot(page, `${tag}-02-intro`);
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__app.game.enemies.forEach((e) => { e.alive = false; }));
  await drive(page, { x: 1, y: 0.3 }, null);
  await shot(page, `${tag}-03-wrapped`);
  await drive(page, null, { x: 23, y: 0.3 });
  await page.waitForTimeout(120);
  await shot(page, `${tag}-04-capture`);
  await page.waitForTimeout(900);
  // 宝: 大きい囲みのヒント → 小さく囲んで宝箱 → 宝
  await page.evaluate(() => { const g = window.__app.game, t = g.treasure; const sq = (s) => [{ x: t.x - s, y: t.y - s }, { x: t.x + s, y: t.y - s }, { x: t.x + s, y: t.y + s }, { x: t.x - s, y: t.y + s }]; const ev = [];
    const keep = g.detectLoops; g.detectLoops = () => { g.detectLoops = keep; return [sq(3.5)]; }; });
  await page.waitForTimeout(150); await shot(page, `${tag}-05-hint`);
  await page.evaluate(() => { const g = window.__app.game, t = g.treasure; const keep = g.detectLoops; g.detectLoops = () => { g.detectLoops = keep; return [[{ x: t.x - 1, y: t.y - 1 }, { x: t.x + 1, y: t.y - 1 }, { x: t.x + 1, y: t.y + 1 }, { x: t.x - 1, y: t.y + 1 }]]; }; });
  await page.waitForTimeout(1500); await shot(page, `${tag}-06-chest-gems`);
  await page.evaluate(() => { const g = window.__app.game; g.energy = 149.5; const p = g.plants[0]; p.grow = 2; const keep = g.detectLoops; g.detectLoops = () => { g.detectLoops = keep; return [[{ x: p.x - 0.6, y: p.y - 0.6 }, { x: p.x + 0.6, y: p.y - 0.6 }, { x: p.x + 0.6, y: p.y + 0.6 }, { x: p.x - 0.6, y: p.y + 0.6 }]]; }; });
  await page.waitForTimeout(500); await shot(page, `${tag}-07-power`);
  // ミス
  await page.evaluate(() => { const g = window.__app.game; g.powerT = 0; g.invulnT = 0; g.enemies[0].alive = true; const e = g.enemies[0]; const keep = g.moveEnemies; g.moveEnemies = () => { e.x = g.red.x; e.y = g.red.y; g.moveEnemies = keep; }; });
  await page.waitForTimeout(250); await shot(page, `${tag}-08-miss`);
  // ボーナス（記憶）
  await page.evaluate(() => { const g = window.__app.game; g.loadBonus('memory'); });
  await page.waitForTimeout(2600); await shot(page, `${tag}-09-bonus-memory`);
  // テーマ違いの面
  for (const i of [5, 10]) { await page.evaluate((i) => window.__app.startGame('normal', 'arcade', i), i); await page.waitForTimeout(1600); await shot(page, `${tag}-10-stage${i + 1}`); }
  {
    const cctx = await browser.newContext({ viewport: { width: 640, height: 480 }, deviceScaleFactor: 2 }); // 近接は小さな画面を 2 倍で
    await route(cctx);
    const cp = await cctx.newPage();
    await cp.goto('https://tg.test/experiments/01-2d/'); await cp.waitForTimeout(1500);
  // キャラクターの近接（ふだん・笑顔・びっくり）
  await cp.evaluate(() => window.__app.startGame('normal', 'arcade', 4)); await cp.waitForTimeout(1500);
  const cv = await cp.$('#view'); const bb = await cv.boundingBox();
  const k = bb.width / 25.4;
  const clip = (p, s = 3) => ({ x: bb.x + (p.x + 0.7 - s / 2) * k, y: bb.y + (p.y + 0.7 - s / 2) * k, width: s * k, height: s * k });
  const pos = () => cp.evaluate(() => { const g = window.__app.game; g.enemies.forEach((e) => { e.alive = false; }); return { r: { x: g.red.x, y: g.red.y }, b: { x: g.blue.x, y: g.blue.y } }; });
  let P = await pos();
  await cp.screenshot({ timeout: 120000, path: join(out, `${tag}-11-close-pair.png`), clip: { ...clip({ x: (P.r.x + P.b.x) / 2, y: P.r.y }, 8), height: 3 * k, y: bb.y + (P.r.y + 0.7 - 1.5) * k } });
  // 笑顔: 捕獲の直後
  await cp.evaluate(() => { const g = window.__app.game, m = g.mush[0]; const keep = g.detectLoops; g.detectLoops = () => { g.detectLoops = keep; return [[{ x: m.x - 0.6, y: m.y - 0.6 }, { x: m.x + 0.6, y: m.y - 0.6 }, { x: m.x + 0.6, y: m.y + 0.6 }, { x: m.x - 0.6, y: m.y + 0.6 }]]; }; });
  await cp.waitForTimeout(200);
  P = await pos();
  await cp.screenshot({ timeout: 120000, path: join(out, `${tag}-11-close-happy.png`), clip: { ...clip({ x: (P.r.x + P.b.x) / 2, y: P.r.y }, 8), height: 3 * k, y: bb.y + (P.r.y + 0.7 - 1.5) * k } });
  // びっくり: キノコの子のそばへ赤を寄せる
  const m0 = await cp.evaluate(() => { const g = window.__app.game; const m = g.mush.find((x) => x.alive); g.red.x = g.red.px = m.x - 1.2; g.red.y = g.red.py = m.y; return { x: m.x, y: m.y }; });
  await cp.waitForTimeout(250);
  await cp.screenshot({ timeout: 120000, path: join(out, `${tag}-11-close-scared.png`), clip: clip({ x: m0.x - 0.5, y: m0.y }, 3.5) });
  // 待ちぼうけ: 2 人とも止めておくと、4 秒で相手を見る → 7 秒でアカネがあくび（撮影が遅いので経過時間は固定して撮る）
  const pinIdle = (v) => cp.evaluate((v) => Object.defineProperty(window.__r2d, 'idleT', { get: () => v, set() {}, configurable: true }), v);
  await cp.evaluate(() => { const g = window.__app.game; g.red.x = g.red.px = g.blue.x - 3; g.red.y = g.red.py = g.blue.py = g.blue.y; });
  await pinIdle(5); await cp.waitForTimeout(100); P = await pos();
  await cp.screenshot({ timeout: 120000, path: join(out, `${tag}-11-close-idle-look.png`), clip: { ...clip({ x: (P.r.x + P.b.x) / 2, y: P.r.y }, 6), height: 3 * k, y: bb.y + (P.r.y + 0.7 - 1.5) * k } });
  await pinIdle(7.65); await cp.waitForTimeout(100);
  await cp.screenshot({ timeout: 120000, path: join(out, `${tag}-11-close-idle-yawn.png`), clip: { ...clip({ x: (P.r.x + P.b.x) / 2, y: P.r.y }, 6), height: 3 * k, y: bb.y + (P.r.y + 0.7 - 1.5) * k } });
    await cctx.close();
  }
  log.push('closeups');
  if (errs.length) log.push('2D errors: ' + errs.join(' | '));
  await ctx.close();
}
// ── 3D／VR ──
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await route(ctx);
  const iw = process.env.IWER_JS && existsSync(process.env.IWER_JS) ? readFileSync(process.env.IWER_JS, 'utf8') : null;
  if (iw) await ctx.addInitScript({ content: iw + ';window.__xrd=new IWER.XRDevice(IWER.metaQuest3);window.__xrd.installRuntime({forceInstall:true});' });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('https://tg.test/experiments/02-vr/'); await page.waitForTimeout(3000);
  await page.evaluate(() => window.__app.startGame('normal', 'arcade', 4)); await page.waitForTimeout(2500);
  await shot(page, 'vr-01-desktop3d');
  // 近くから（カメラを庭に寄せる）
  await page.evaluate(() => { const r3 = window.__r3, g = window.__app.game, s = r3.s, c = r3.garden.position; const p = g.red; const x = c.x + (p.x - 12) * s, z = c.z + (p.y - 9) * s; r3.camera.position.set(x + 0.05, c.y + 0.06, z + 0.09); r3.camera.lookAt(x, c.y + 0.012, z); r3.__freeze = true; });
  await page.evaluate(() => { const r3 = window.__r3; const orig = r3.fitCamera.bind(r3); r3.fitCamera = () => {}; });
  await page.waitForTimeout(500); await shot(page, 'vr-02-close');
  // キノコの子の近接（ふだん → 自機が近いときの驚き顔）
  const mushCam = (near) => page.evaluate((near) => { const r3 = window.__r3, g = window.__app.game, s = r3.s, c = r3.garden.position; const m = g.mush.find((q) => q.alive); for (const p of [g.red, g.blue]) { p.x = p.px = m.x + (near ? 1.2 : 7); p.y = p.py = m.y + (p === g.red ? 1.5 : -1.5); } const x = c.x + (m.x - 12) * s, z = c.z + (m.y - 9) * s; r3.camera.position.set(x + 0.03, c.y + 0.05, z + 0.08); r3.camera.lookAt(x, c.y + 0.01, z); }, near);
  await page.evaluate(() => { window.__app.pause(); document.querySelectorAll('.menu,.banner').forEach((e) => { e.style.visibility = 'hidden'; }); });
  await mushCam(false); await page.waitForTimeout(400); await shot(page, 'vr-02b-mush-calm');
  await mushCam(true); await page.waitForTimeout(400); await shot(page, 'vr-02c-mush-scared');
  // イガ火（追跡型）の近接（ふだん → 自機が近いときの怒り顔）。6 面で、顔をカメラ（+z）へ向けて止める
  await page.evaluate(() => { window.__app.resume(); window.__app.startGame('normal', 'arcade', 5); }); await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__app.pause(); document.querySelectorAll('.menu,.banner').forEach((e) => { e.style.visibility = 'hidden'; }); });
  const burrCam = (near) => page.evaluate((near) => { const r3 = window.__r3, g = window.__app.game, s = r3.s, c = r3.garden.position; const e = g.enemies.find((q) => q.kind === 'chaser'); e.x = e.px = 12; e.y = e.py = 9; e.h = Math.PI / 2; for (const p of [g.red, g.blue]) { p.x = p.px = e.x + (p === g.red ? 1.8 : -1.8); p.y = p.py = e.y + (near ? 1.5 : 8); } const x = c.x, z = c.z; r3.camera.position.set(x, c.y + 0.04, z + 0.1); r3.camera.lookAt(x, c.y + 0.012, z); }, near);
  await burrCam(false); await page.waitForTimeout(400); await shot(page, 'vr-02d-burr-calm');
  await burrCam(true); await page.waitForTimeout(400); await shot(page, 'vr-02e-burr-mad');
  // 待ちぼうけ（2 人を止めて経過時間を固定）: 相手のほうを向く → アカネのあくび
  const idleCam = (v) => page.evaluate((v) => { const r3 = window.__r3, g = window.__app.game, s = r3.s, c = r3.garden.position; g.enemies.forEach((e) => { e.x = e.px = 2; e.y = e.py = 2; }); g.red.x = g.red.px = 10.6; g.blue.x = g.blue.px = 13.4; g.red.y = g.red.py = g.blue.y = g.blue.py = 12; Object.defineProperty(r3, 'idleT', { get: () => v, set() {}, configurable: true }); const z = c.z + 3 * s; r3.camera.position.set(c.x, c.y + 0.05, z + 0.11); r3.camera.lookAt(c.x, c.y + 0.012, z); }, v);
  await idleCam(5); await page.waitForTimeout(1500); await shot(page, 'vr-02f-idle-look');
  await idleCam(7.65); await page.waitForTimeout(400); await shot(page, 'vr-02g-idle-yawn');
  await page.evaluate(() => { document.querySelectorAll('.menu,.banner').forEach((e) => { e.style.visibility = ''; }); window.__app.resume(); });
  if (iw) {
    await page.evaluate(() => window.__app.pause()); await page.waitForTimeout(300);
    await page.click('.mi[data-i="0"]').catch(() => {});
    await page.evaluate(() => window.__app.enterVR()); await page.waitForTimeout(2500);
    await page.evaluate(() => { window.__app.resume(); const a = -0.22; window.__xrd.quaternion.set(Math.sin(a), 0, 0, Math.cos(a)); });
    await page.waitForTimeout(1500); await shot(page, 'vr-03-xr-table');
  }
  if (errs.length) log.push('VR errors: ' + errs.join(' | '));
  await ctx.close();
}
await browser.close();
console.log(log.join('\n'));
