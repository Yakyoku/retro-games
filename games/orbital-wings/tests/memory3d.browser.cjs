// 3D 版: 7 面を 2 周進めながら描画し、面ごとに GC 後のヒープと three.js の資源数（形状・テクスチャー・プログラム）を記録
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--js-flags=--expose-gc', '--enable-precise-memory-info'] }); const ctx = await b.newContext({ viewport: { width: 960, height: 540 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); pg.on('pageerror', (e) => console.log('ERR', e.message));
  await pg.goto('https://ow.test/3d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(1500); await pg.mouse.click(480, 270); await pg.waitForFunction(() => __ow.screen === 'title' && __ow.demo); await pg.waitForTimeout(4000);
  for (let lap = 1; lap <= 2; lap++) { const row = [];
    for (let st = 1; st <= 7; st++) {
      row.push(await pg.evaluate(async (st) => {
        const { botInput } = await import('/shared/bot.js'); __ow.startGame('practice', st, 'normal'); __ow.paused = true; const g = __ow.game, R = __ow.renderer; g.debug.invincible = true; g.debugFullPower();
        let n = 0, maxCalls = 0, maxTri = 0; while (!g.bossDone && n < 60 * 400) { g.tick(botInput(g)); __ow.handleEvents(g.drainEvents()); n++; if (n % 20 === 0) { R.render(g, 1, n / 60); const i = R.renderer.info.render; maxCalls = Math.max(maxCalls, i.calls); maxTri = Math.max(maxTri, i.triangles); } }
        gc(); await new Promise((r) => setTimeout(r, 50)); gc(); const m = R.renderer.info.memory;
        return { st, heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1), geo: m.geometries, tex: m.textures, prog: R.renderer.info.programs.length, calls: maxCalls, tri: maxTri };
      }, st)); console.log('lap', lap, JSON.stringify(row[row.length - 1])); }
  }
  await b.close(); })();
