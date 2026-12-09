// 低スペック機での 3D の傾きの点検（自動）。Chrome の CPU スロットリング（1・4 倍遅く）で 3D のページを動かし、
// 右へ 2 秒進んで止めたときの体の前傾（scene の leanX、ばね k 60・c 9）を毎フレーム記録する。
// fps が落ちても 進む間の前傾・止まった後の揺り戻し・静まるまでの時間 が変わらないか（時間で動いているか）を見る。
// コンテナの 3D は swiftshader で 1 倍でも数 fps なので、静まるまでの時間の分解能は 1 フレームの長さ（frameMsP50）まで。
// 使い方: 作品フォルダで node tools/lowspec-audit-3d.mjs（ビルド済みの dist）。結果は docs/lowspec-audit-3d.json
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const browser = await chromium.launch();
const out = { at: new Date().toISOString(), runs: [] };
for (const rate of [1, 4]) {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 500 } });
  await ctx.route('https://tg.test/**', (r) => {
    let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('https://tg.test/experiments/02-vr/'); await page.waitForTimeout(4000);
  await page.evaluate(() => window.__app.startGame('normal', 'arcade', 0));
  await page.waitForFunction(() => window.__app.game.phase === 'play', null, { timeout: 150000 });
  await page.evaluate(() => { const g = window.__app.game; g.enemies.forEach((e) => { e.alive = false; }); g.lives = 99; g.red.x = g.red.px = 4; g.red.y = g.red.py = 9; g.blue.x = g.blue.px = 4; g.blue.y = g.blue.py = 13; });
  const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  const log = await page.evaluate(async () => {
    const r3 = window.__r3, g = window.__app.game, L = [];
    const rec = (ts) => { const u = r3.red.userData; L.push({ ts, x: g.red.x, lean: u.leanX ? u.leanX.a : 0, key: window.__k || '' }); };
    let on = true; const loop = (ts) => { rec(ts); if (on) requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    await wait(800);
    window.__k = 'D'; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', key: 'd' })); await wait(2000);
    window.__k = ''; window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyD', key: 'd' })); await wait(3000);
    on = false; return L;
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const mv = log.filter((q) => q.key === 'D'), i0 = log.findIndex((q, i) => i > 0 && q.key === '' && log[i - 1].key === 'D'), st = log.slice(i0);
  const dts = log.slice(1).map((q, i) => q.ts - log[i].ts).sort((a, b) => a - b);
  const late = mv.filter((q) => q.ts > mv[0].ts + 1000);
  const j = st.findIndex((q, i) => st.slice(i).every((p) => Math.abs(p.lean) < 0.01));
  out.runs.push({ cpuSlowdown: rate, frames: log.length, fps: +((log.length - 1) / ((log.at(-1).ts - log[0].ts) / 1000)).toFixed(2), frameMsP50: Math.round(dts[Math.floor(dts.length * 0.5)]), leanMoving: late.length ? +(late.reduce((s, q) => s + q.lean, 0) / late.length).toFixed(3) : null, stopPeak: +Math.max(...st.slice(0, 8).map((q) => q.lean)).toFixed(3), stopOvershoot: +Math.min(...st.map((q) => q.lean)).toFixed(3), settleMs: j < 0 ? null : Math.round(st[j].ts - st[0].ts), series: log.map((q) => [Math.round(q.ts - log[0].ts), q.key, +q.lean.toFixed(3)]), errs });
  console.log(JSON.stringify({ ...out.runs.at(-1), series: undefined }));
  await ctx.close();
}
await browser.close();
out.note = '前傾の目標は速さ×0.035（最大 0.2rad）。stepWobble は 1/120 秒刻みで進める（1 回の dt は 0.25 秒まで）ので、fps が落ちても同じ時間で動く。fps の低い記録では揺り戻しの谷がフレームの間に落ちて浅く見えることがある';
writeFileSync(join(here, 'docs/lowspec-audit-3d.json'), JSON.stringify(out, null, 1) + '\n');
