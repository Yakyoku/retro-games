// 使い方（リポジトリのルートで dist を作ってから）: DIST=$PWD/dist OUT=<保存先> node games/retro-digger/tools/browser/luma3d.cjs
// 3D の各面（練習 1〜6）の開始直後の画面を撮り、明るさの平均・暗すぎ（<20）・白飛び（>245）・コントラスト（標準偏差）を出す。
// 面ごとの明るさの釣り合いを数字で見る（照明・霧・地層の色を変えたら測り直す）。
const { chromium } = require('playwright'); const serve = require('./serve.cjs');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 960, height: 540 } }); const origin = await serve(ctx, process.env.DIST);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { try { localStorage.setItem('retro-digger:save', JSON.stringify({ settings: { tutorialDone: { '2d': true, '3d': true } } })); } catch {} });
  for (let st = 1; st <= 6; st++) {
    await p.goto(origin + '/experiments/02-underground-3d/?debug=1'); await p.waitForTimeout(3000);
    await p.evaluate(() => { const b = [...document.querySelectorAll('.menu-item')].find((x) => x.textContent.includes('練習')); b && b.click(); });
    await p.waitForTimeout(700); await p.evaluate((st) => { const b = [...document.querySelectorAll('.menu-item')].find((x) => x.textContent.trim().startsWith(st + '.')); b && b.click(); }, st);
    await p.waitForTimeout(5000);
    const buf = await p.screenshot(); if (process.env.OUT) require('fs').writeFileSync(`${process.env.OUT}/luma3d-${st}.png`, buf);
    const r = await p.evaluate(async (b64) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      const y0 = Math.round(img.height * 0.12), y1 = Math.round(img.height * 0.85), w = Math.round(img.width * 0.8);
      const d = x.getImageData(0, y0, w, y1 - y0).data; let n = 0, s = 0, s2 = 0, dark = 0, clip = 0;
      for (let i = 0; i < d.length; i += 4) { const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; n++; s += l; s2 += l * l; if (l < 20) dark++; if (l > 245) clip++; }
      const m = s / n; return { 平均: Math.round(m), 暗すぎ: (dark / n * 100).toFixed(0) + '%', 白飛び: (clip / n * 100).toFixed(1) + '%', 標準偏差: Math.round(Math.sqrt(s2 / n - m * m)) };
    }, buf.toString('base64'));
    console.log('面', st, JSON.stringify(r));
  }
  console.log('errors', errs.length, errs.slice(0, 2).join('|')); await b.close();
})();
