// 2D: 遠景・前景の帯を透明でない区画だけ描く（__owStripSpans）あり／なしで、面ごとに場面の 1 フレームを比べる（GPU なし・1600×900）。N=場面の数
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch(); const N = +process.env.N || 10; const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(800, 450); await pg.waitForTimeout(500);
  await pg.evaluate(() => { __ow.settings.quality = 'high'; __ow.renderer.applySettings?.(__ow.settings); });
  for (const st of (process.env.ST || '1,2,3,4,5,6,7').split(',').map(Number)) { const r = await pg.evaluate(async ([st, N]) => { const { botInput } = await import('/shared/bot.js'); __ow.startGame('main', st, 'normal'); const g = __ow.game, R = __ow.renderer; g.debug.invincible = true; g.debugFullPower();
    for (let i = 0; i < 60 * 15; i++) { g.tick(botInput(g)); __ow.handleEvents(g.drainEvents()); } await new Promise((r) => setTimeout(r, 1500)); __ow.paused = true;
    const c = R.ctx, flush = () => c.getImageData(0, 0, 1, 1); const on = [], off = [];
    for (let s = 0; s < N; s++) { for (let i = 0; i < 60 * 9; i++) { g.tick(botInput(g)); __ow.handleEvents(g.drainEvents()); }
      for (const flag of [false, true, false, true]) { window.__owStripSpans = flag; const ts = []; for (let k = 0; k < 5; k++) { flush(); const t = performance.now(); R.render(g, 1, performance.now() / 1000); flush(); ts.push(performance.now() - t); } ts.sort((a, b) => a - b); (flag ? on : off).push(ts[2]); } }
    delete window.__owStripSpans; __ow.paused = false; const avg = (a) => +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1), worst = (a) => +Math.max(...a).toFixed(1);
    return { st, off: avg(off), on: avg(on), offWorst: worst(off), onWorst: worst(on) }; }, [st, N]); console.log(JSON.stringify(r)); }
  await b.close(); })();
