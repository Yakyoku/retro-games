// 2D: 半解像度の遠景に描く帯を描く大きさで焼く（__owStripExact）あり／なしで、面ごとに同じ場面のフレーム時間を比べる（GPU なし・1600×900）
// 焼き直しが要るので、旗を切り替えるたびに面を最初から始め直す（同じ入力で同じ場面になる）。N=場面の数
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch(); const N = +process.env.N || 6; const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(800, 450); await pg.waitForTimeout(500);
  await pg.evaluate(() => { __ow.settings.quality = 'high'; __ow.renderer.applySettings?.(__ow.settings); });
  for (const st of (process.env.ST || '1,2,3,4,5,6,7').split(',').map(Number)) { const res = {};
    for (const flag of [false, true, false, true]) { const r = await pg.evaluate(async ([st, N, flag]) => { const { botInput } = await import('/shared/bot.js'); window.__owStripExact = flag; __ow.startGame('main', st, 'normal'); const g = __ow.game, R = __ow.renderer; g.debug.invincible = true; g.debugFullPower();
      for (let i = 0; i < 60 * 15; i++) { g.tick(botInput(g)); __ow.handleEvents(g.drainEvents()); } await new Promise((r) => setTimeout(r, 1500)); __ow.paused = true;
      const c = R.ctx, flush = () => c.getImageData(0, 0, 1, 1); const out = [];
      for (let s = 0; s < N; s++) { for (let i = 0; i < 60 * 9; i++) { if (__ow.game !== g) break; g.tick(botInput(g)); __ow.handleEvents(g.drainEvents().filter((e) => e.type === 'music' || e.type === 'stage')); }
        const ts = []; for (let k = 0; k < 7; k++) { flush(); const t = performance.now(); R.render(g, 1, performance.now() / 1000); flush(); ts.push(performance.now() - t); } ts.sort((a, b) => a - b); out.push(ts[3]); }
      __ow.paused = false; return out; }, [st, N, flag]); (res[flag] = res[flag] || []).push(...r); }
    const avg = (a) => +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1), worst = (a) => +Math.max(...a).toFixed(1);
    console.log(JSON.stringify({ st, off: avg(res.false), on: avg(res.true), offWorst: worst(res.false), onWorst: worst(res.true) })); }
  await b.close(); })();
