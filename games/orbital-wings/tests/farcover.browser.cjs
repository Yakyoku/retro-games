// 2D: 地形に隠れるとして遠景を省いた行に、画面の塗り残し（前のフレームの残り）が出ないかを全 7 面で調べる
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); pg.on('pageerror', (e) => console.log('ERR', e.message)); await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(800, 450); await pg.waitForTimeout(500);
  for (const st of [1,2,3,4,5,6,7]) { const r = await pg.evaluate(async (st) => { const { botInput } = await import('/shared/bot.js'); __ow.startGame('main', st, 'normal'); const g = __ow.game, R = __ow.renderer; g.debug.invincible = true; g.debugFullPower(); __ow.paused = true;
    const c = R.ctx, W = R.canvas.width, H = R.canvas.height; const out = []; let culled = 0, n = 0, bad = 0;
    for (let i = 0; i < 60 * 200 && g.state !== 'stageclear'; i++) { g.tick(botInput(g)); __ow.handleEvents(g.drainEvents()); if (i % 240) continue;
      R.render(g, 1, i / 60); c.setTransform(1,0,0,1,0,0); c.fillStyle = '#ff00ff'; c.fillRect(0, 0, W, H); if (i % 480 === 0) R.fx.shake(1); R.render(g, 1, i / 60 + 1 / 60);
      const rows = R.farRows(R.stageCache.F); n++; culled += (rows[0] + H - rows[1]) / H;
      const D = c.getImageData(0, 0, W, H).data; let m = 0; for (let k = 0; k < D.length; k += 16) if (D[k] > 240 && D[k + 1] < 20 && D[k + 2] > 240) m++; if (m) { bad++; out.push([i, rows, m]); } }
    __ow.paused = false; return { st, frames: n, culledPct: +(culled / n * 100).toFixed(1), bad, out: out.slice(0, 4) }; }, st); console.log(JSON.stringify(r)); }
  await b.close(); })();
