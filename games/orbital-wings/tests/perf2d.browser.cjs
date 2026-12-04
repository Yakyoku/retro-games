// 2D の 1 フレームの描画時間（ラスタ込み: 各区間の後に 1px 読み出して確定させる）。GPU なしの目安
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); pg.on('pageerror', (e) => console.log('ERR', e.message));
  await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(800, 450); await pg.waitForTimeout(500);
  await pg.evaluate(() => { __ow.settings.quality = 'high'; __ow.renderer.applySettings?.(__ow.settings); });
  for (const st of (process.env.ST || '1,4,5,7').split(',').map(Number)) {
    const r = await pg.evaluate(async (st) => {
      const { botInput } = await import('/shared/bot.js'); __ow.startGame('main', st, 'normal'); const g = __ow.game, R = __ow.renderer; g.debug.invincible = true; g.debugFullPower();
      for (let i = 0; i < 60 * 40; i++) { g.tick(botInput(g)); __ow.handleEvents(g.drainEvents()); }
      await new Promise((r) => setTimeout(r, 1500));   // 焼き込みを待つ
      __ow.paused = true;
      const c = R.ctx, flush = () => c.getImageData(0, 0, 1, 1);
      const acc = {}; const P = Object.getPrototypeOf(R);
      const wrap = (n) => { const f = R[n]; if (!f) return; R[n] = function (...a) { flush(); const t = performance.now(); const v = f.apply(this, a); flush(); acc[n] = (acc[n] || 0) + performance.now() - t; return v; }; };
      ['drawSky', 'drawFar', 'drawTerrain', 'drawFront'].forEach(wrap);
      const N = 12, ts = [];
      for (let i = 0; i < N; i++) { g.tick({ fire: true }); __ow.handleEvents(g.drainEvents()); flush(); const t = performance.now(); R.render(g, 1, performance.now() / 1000); flush(); ts.push(performance.now() - t); }
      for (const n of ['drawSky', 'drawFar', 'drawTerrain', 'drawFront']) delete R[n];
      ts.sort((a, b) => a - b); const o = { st, frame: +ts[N >> 1].toFixed(1), min: +ts[0].toFixed(1), buf: R.canvas ? R.canvas.width + 'x' + R.canvas.height : '' };
      for (const k in acc) o[k] = +(acc[k] / N).toFixed(1); o.rest = +(o.frame - Object.keys(acc).reduce((a, k) => a + acc[k] / N, 0)).toFixed(1); __ow.paused = false; return o; }, st);
    console.log(JSON.stringify(r));
  }
  await b.close(); })();
