// 2D の遠景を層ごとに分けて描画時間を測る（GPU なし・1600×900・画質「高」）
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); pg.on('pageerror', (e) => console.log('ERR', e.message));
  await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(800, 450); await pg.waitForTimeout(500);
  await pg.evaluate(() => { __ow.settings.quality = 'high'; __ow.renderer.applySettings?.(__ow.settings); });
  for (const st of (process.env.ST || '4,7').split(',').map(Number)) {
    const r = await pg.evaluate(async (st) => {
      const { botInput } = await import('/shared/bot.js'); __ow.startGame('main', st, 'normal'); const g = __ow.game, R = __ow.renderer; g.debug.invincible = true; g.debugFullPower();
      for (let i = 0; i < 60 * 40; i++) { g.tick(botInput(g)); __ow.handleEvents(g.drainEvents()); }
      await new Promise((r) => setTimeout(r, 1500)); __ow.paused = true;
      const acc = {}, cnt = {}; const fl = () => R.ctx.getImageData(0, 0, 1, 1);
      const orig = R.bgList; R.bgList = function (list, cam, F) { for (const L of list) { const key = L.t + ':' + (L.name || L.id || (L.cv ? L.cv.width + 'x' + L.cv.height : '') + (L.add ? '+' : '') + (L.post ? 'p' : '')); fl(); const t = performance.now(); orig.call(this, [L], cam, F); fl(); acc[key] = (acc[key] || 0) + performance.now() - t; cnt[key] = (cnt[key] || 0) + 1; } };
      const N = 10; for (let i = 0; i < N; i++) { g.tick({ fire: true }); __ow.handleEvents(g.drainEvents()); R.render(g, 1, performance.now() / 1000); }
      delete R.bgList; __ow.paused = false;
      return Object.entries(acc).map(([k, v]) => [k, +(v / N).toFixed(2), cnt[k] / N]).sort((a, b) => b[1] - a[1]); }, st);
    console.log(st, JSON.stringify(r)); }
  await b.close(); })();
