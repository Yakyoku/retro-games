// 2D の見た目の大きさ（「動き」観点 17 の根拠）: ビルド済みの dist を headless Chromium で開き、
// render2d の描画関数で 1 体ずつ透明なキャンバスに描いて、不透明な画素（α 200 以上＝半透明の影は数えない）の外接箱を盤の単位で測る。
// 3D の値（docs/motion/sizes-3d.json）と並べ、アカネに対する比と大きさの順が 2D・3D でそろっているかを見る。結果 docs/motion/sizes-2d.json。
// 使い方（作品フォルダで）: VARIANT=all node tools/build.js && node tools/size-audit-2d.mjs
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 640, height: 420 } });
await ctx.route('https://tg.test/**', (r) => {
  let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
  r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
});
const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto('https://tg.test/experiments/01-2d/'); await page.waitForTimeout(1500);
const sizes = await page.evaluate(() => {
  const r = window.__r2d, S = 100, W = 400;
  const measure = (draw) => {
    const c = document.createElement('canvas'); c.width = W; c.height = W; const x = c.getContext('2d');
    x.translate(W / 2, W / 2); x.scale(S, S); draw(x);
    const d = x.getImageData(0, 0, W, W).data; let x0 = W, x1 = -1, y0 = W, y1 = -1;
    for (let y = 0; y < W; y++) for (let i = 0; i < W; i++) if (d[(y * W + i) * 4 + 3] >= 200) { x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return x1 < 0 ? null : { w: +((x1 - x0 + 1) / S).toFixed(2), h: +((y1 - y0 + 1) / S).toFixed(2) };
  };
  const dt0 = r.lastDt; r.lastDt = 1e-9; r.faceSt = {}; r._threat = null; r._idle = null; r.mood.happy = 0; r.mood.phew = 0; r.mood.puzzle = 0;
  const still = { x: 0, y: 0, px: 0, py: 0 };
  const out = {
    red: measure((x) => r.drawRed(x, { x: 0, y: 0 }, still, 0, false, false, 'normal')),
    blue: measure((x) => r.drawBlue(x, { x: 0, y: 0 }, still, 0, false, false, 'normal')),
    mush: measure((x) => r.drawMush(x, { x: 0, y: 0 }, { id: 0, x: 0, y: 0 }, 0, { d: 99, lx: 0, happy: true })),
    beetle: measure((x) => r.drawBeetle(x, { x: 0, y: 0 }, 0, 0, 0)),
    burr: measure((x) => r.drawBurr(x, { x: 0, y: 0 }, 0, 0, 0)),
  };
  r.lastDt = dt0; r.faceSt = {};
  return out;
});
// 3D の足あと（上から見た長さ）: 2D のトゲムシは上から見た絵なので、3D の高さではなく前後の長さと比べる。1 面で向きを 0 にして外接箱の x・z を測る
const page3 = await ctx.newPage(); page3.on('pageerror', (e) => errs.push('3d: ' + e.message));
await page3.goto('https://tg.test/experiments/02-vr/'); await page3.waitForTimeout(4000);
await page3.evaluate(() => window.__app.startGame('normal', 'arcade', 0));
await page3.waitForFunction(() => window.__app.game.phase === 'play', null, { timeout: 150000 });
const foot3d = await page3.evaluate(() => {
  const r3 = window.__r3, s = r3.s, g = window.__app.game;
  const foot = (o) => { const ry = o.rotation.y; o.rotation.y = 0; o.updateMatrixWorld(true); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; o.traverse((m) => { if (!m.isMesh || !m.visible || (m.material && m.material.transparent && m.material.opacity < 0.6)) return; m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox, e = m.matrixWorld.elements; for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) { const wx = e[0] * x + e[4] * y + e[8] * z + e[12], wz = e[2] * x + e[6] * y + e[10] * z + e[14]; x0 = Math.min(x0, wx); x1 = Math.max(x1, wx); z0 = Math.min(z0, wz); z1 = Math.max(z1, wz); } }); o.rotation.y = ry; o.updateMatrixWorld(true); return { w: +((x1 - x0) / s).toFixed(2), l: +((z1 - z0) / s).toFixed(2) }; };
  const pi = g.enemies.findIndex((e) => e.kind === 'patrol');
  return { beetle: pi >= 0 ? foot(r3.enemies[pi]) : null };
});
await page3.close();
const s3 = JSON.parse(readFileSync(join(here, 'docs/motion/sizes-3d.json'), 'utf8')).heights;
const names = { red: 'アカネ', blue: 'ソラ', mush: 'キノコの子', beetle: 'トゲムシ', burr: 'イガ火' };
// 2D は上から見た絵なので「縦の長さ（画面の上下）」を 3D の高さと比べる
const flat = { beetle: foot3d.beetle ? foot3d.beetle.l : null }; // 上から見た絵は 3D の前後の長さと比べる
const rows = Object.keys(names).map((k) => ({ name: names[k], w2d: sizes[k]?.w ?? null, h2d: sizes[k]?.h ?? null, h3d: s3[k] ?? null, view2d: flat[k] != null ? '上から（3D は前後の長さ ' + flat[k] + ' と比べる）' : '正面', ratioToRed2d: sizes[k] ? +(sizes[k].h / sizes.red.h).toFixed(2) : null, ratioToRed3d: (flat[k] ?? s3[k]) ? +((flat[k] ?? s3[k]) / s3.red).toFixed(2) : null }));
const order = (key) => rows.filter((q) => q[key] != null).sort((a, b) => b[key] - a[key]).map((q) => q.name).join(' ＞ ');
const res = { at: new Date().toISOString(), foot3d, rows, order2d: order('ratioToRed2d'), order3d: order('ratioToRed3d'), maxRatioGap: +Math.max(...rows.filter((q) => q.ratioToRed2d != null && q.ratioToRed3d != null).map((q) => Math.abs(q.ratioToRed2d - q.ratioToRed3d))).toFixed(2), errs,
  note: '2D は 1 単位 100px のキャンバスに描いた不透明な画素の外接箱（α 200 以上。半透明の影は除く）。アカネに対する比が 2D と 3D でどれだけ違うか（maxRatioGap）と、大きさの順' };
writeFileSync(join(here, 'docs/motion/sizes-2d.json'), JSON.stringify(res, null, 1) + '\n');
console.log(JSON.stringify(res, null, 1));
await browser.close();
