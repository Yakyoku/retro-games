// 2D: ボス戦の全面の塗り（背景を沈める・警告の赤・照り返し）を遠景バッファで行う（__owMoodFar）あり／なしで、ボス戦の 1 フレームを比べる（GPU なし・1600×900）
// ST=面（カンマ区切り） N=場面の数 STEP=場面の間の秒数。ボスが現れるまで自動操縦で進めてから測る
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(800, 450); await pg.waitForTimeout(500);
  await pg.evaluate(() => { __ow.settings.quality = 'high'; __ow.renderer.applySettings?.(__ow.settings); });
  const N = +process.env.N || 8, STEP = +process.env.STEP || 2;
  for (const st of (process.env.ST || '1,2,3,4,5,6,7').split(',').map(Number)) { const r = await pg.evaluate(async ([st, N, STEP]) => { const { botInput } = await import('/shared/bot.js'); __ow.startGame('main', st, 'normal'); const g = __ow.game, R = __ow.renderer; g.debug.invincible = true; g.debugFullPower();
    let i = 0; for (; i < 60 * 400 && !(g.boss && !g.boss.dead); i++) { g.tick(botInput(g)); __ow.handleEvents(g.drainEvents()); }
    for (let j = 0; j < 60 * 4; j++) { g.tick(botInput(g)); __ow.handleEvents(g.drainEvents()); }
    await new Promise((r) => setTimeout(r, 1500)); __ow.paused = true;
    const c = R.ctx, flush = () => c.getImageData(0, 0, 1, 1); const on = [], off = []; let moods = 0;
    for (let s = 0; s < N; s++) { for (let k = 0; k < 60 * STEP; k++) { g.tick(botInput(g)); __ow.handleEvents(g.drainEvents()); }
      if (!(g.boss && !g.boss.dead)) break; moods++;
      for (const flag of [false, true, false, true]) { window.__owMoodFar = flag; const ts = []; for (let k = 0; k < 5; k++) { flush(); const t = performance.now(); R.render(g, 1, performance.now() / 1000); flush(); ts.push(performance.now() - t); } ts.sort((a, b) => a - b); (flag ? on : off).push(ts[2]); } }
    delete window.__owMoodFar; __ow.paused = false; const avg = (a) => +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2), worst = (a) => +Math.max(...a).toFixed(1);
    return { st, bossAt: +(i / 60).toFixed(0), scenes: moods, full: avg(off), half: avg(on), fullWorst: worst(off), halfWorst: worst(on) }; }, [st, N, STEP]); console.log(JSON.stringify(r)); }
  await b.close(); })();
