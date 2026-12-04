// 長時間プレイでメモリが増え続けないか: 7 面を 3 周（ゲーム内 60 分超）描画しながら進め、面ごとに GC 後のヒープ・スプライト数・粒子数を記録
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch({ args: ['--js-flags=--expose-gc', '--enable-precise-memory-info'] }); const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); pg.on('pageerror', (e) => console.log('ERR', e.message));
  await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(800, 450); await pg.waitForFunction(() => __ow.screen === 'title' && __ow.demo); await pg.waitForTimeout(1000);
  for (let lap = 1; lap <= 3; lap++) { const row = [];
    for (let st = 1; st <= 7; st++) {
      row.push(await pg.evaluate(async (st) => {
        const { botInput } = await import('/shared/bot.js'); __ow.startGame('practice', st, 'normal'); __ow.paused = true; const g = __ow.game, R = __ow.renderer; g.debug.invincible = true; g.debugFullPower();
        let n = 0; while (!g.bossDone && n < 60 * 400) { g.tick(botInput(g)); __ow.handleEvents(g.drainEvents()); n++; if (n % 6 === 0) R.render(g, 1, n / 60); }
        gc(); await new Promise((r) => setTimeout(r, 50)); gc();
        return { st, sec: n / 60 | 0, heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1), sprites: R.sp.map.size, parts: (R.parts || []).length, canv: document.querySelectorAll('canvas').length };
      }, st)); }
    console.log('lap', lap, 'min', (row.reduce((a, r) => a + r.sec, 0) / 60).toFixed(0), 'heapMB', row.map((r) => r.heapMB).join(' '), 'sprites', row.map((r) => r.sprites).join(' '), 'parts', row.map((r) => r.parts).join(' ')); }
  await b.close(); })();
