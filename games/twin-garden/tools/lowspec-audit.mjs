// 低スペック機での動きの点検（自動）。Chrome の CPU スロットリング（1・4・8 倍遅く）で 2D のページを動かし、
// fps が落ちても 自機の進む速さ・頭の飾りの揺れが静まるまでの時間・傾きのつんのめり が変わらないか（時間で動いているか）を測る。
// 使い方: 作品フォルダで node tools/lowspec-audit.mjs（ビルド済みの dist を使う。サーバーは立てずリクエストを差し替える）。結果は docs/lowspec-audit.json
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const browser = await chromium.launch();
const out = { at: new Date().toISOString(), runs: [] };
for (const rate of [1, 4, 8]) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.route('https://tg.test/**', (r) => {
    let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('https://tg.test/experiments/01-2d/'); await page.waitForTimeout(1500);
  await page.evaluate(() => window.__app.startGame('normal', 'arcade', 0)); await page.waitForTimeout(2500);
  const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await page.evaluate(() => { const g = window.__app.game; g.enemies.forEach((e) => { e.alive = false; }); g.lives = 99; g.red.x = g.red.px = 6; g.red.y = g.red.py = 9; g.blue.x = g.blue.px = 6; g.blue.y = g.blue.py = 12; });
  const log = await page.evaluate(async () => {
    const g = window.__app.game, r = window.__r2d, L = [];
    const rec = (ts) => L.push({ ts, x: g.red.x, wob: r.wob && r.wob.round ? r.wob.round.a : 0, lean: r.lean ? r.lean.round || 0 : 0, key: window.__k || '' });
    let on = true; const loop = (ts) => { rec(ts); if (on) requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    window.__k = 'D'; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', key: 'd' })); await wait(1200);
    window.__k = ''; window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyD', key: 'd' })); await wait(1600);
    on = false; return L;
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const mv = log.filter((q) => q.key === 'D'), st = log.slice(log.findIndex((q, i) => i > 0 && q.key === '' && log[i - 1].key === 'D'));
  const dts = log.slice(1).map((q, i) => q.ts - log[i].ts).sort((a, b) => a - b);
  // 頭の飾りの静まり: 改善 102 で春の風（最大 0.07rad）を足したので、0.02 ではなく「風の分＋0.02」以内に入るまで
  // 進む速さ: 押している間の中ほど（最初と最後の 0.2 秒を除く）
  const mid = mv.filter((q) => q.ts > mv[0].ts + 200 && q.ts < mv.at(-1).ts - 200);
  const speed = mid.length > 1 ? (mid.at(-1).x - mid[0].x) / ((mid.at(-1).ts - mid[0].ts) / 1000) : null;
  const settle = (key, th) => { const j = st.findIndex((q, i) => st.slice(i).every((p) => Math.abs(p[key]) < th)); return j < 0 ? null : Math.round(st[j].ts - st[0].ts); };
  out.runs.push({ cpuSlowdown: rate, frames: log.length, fps: +((log.length - 1) / ((log.at(-1).ts - log[0].ts) / 1000)).toFixed(1), frameMsP50: +dts[Math.floor(dts.length * 0.5)].toFixed(1), frameMsP95: +dts[Math.floor(dts.length * 0.95)].toFixed(1), speedUnitsPerSec: speed && +speed.toFixed(2), wobbleSettleMs: settle('wob', 0.09), leanSettleMs: settle('lean', 0.01), leanStopPeak: +Math.max(...st.slice(0, 20).map((q) => q.lean)).toFixed(3), errors: errs });
  console.log(JSON.stringify(out.runs.at(-1)));
  await ctx.close();
}
await browser.close();
const r1 = out.runs[0];
out.summary = { speedSpread: +(Math.max(...out.runs.map((r) => r.speedUnitsPerSec)) - Math.min(...out.runs.map((r) => r.speedUnitsPerSec))).toFixed(2), wobbleSettleDiffMs: out.runs.map((r) => (r.wobbleSettleMs ?? NaN) - (r1.wobbleSettleMs ?? NaN)), note: 'CPU を遅くすると fps は落ちるが、速さと揺れの静まる時間が同じなら動きは時間で決まっている' };
writeFileSync(join(here, 'docs/lowspec-audit.json'), JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify(out.summary));
