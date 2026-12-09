// 2D: 重い地点（ST 面の T 秒）まで進め、描画の部品・遠景の層を 1 つずつ外して 1 フレームの時間がどれだけ減るかを測る（GPU なし・1600×900）
// WALK=1 で途中も描きながら進める（通しの計測と同じ条件）、REAL=1 で実時間の now、ONLY=1 で基準の時間だけ
// Q=low などで画質、THR=4 で CPU を 4 倍遅くした状態（遅い端末の模擬）で測る
// 区間ごとの計測は後回しの描画が付け替わって当てにならないので、外した時の 1 フレーム全体の差で判断する
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(800, 450); await pg.waitForTimeout(500);
  await pg.evaluate((q) => { __ow.settings.quality = q; __ow.renderer.applySettings?.(__ow.settings); }, process.env.Q || 'high');
  if (process.env.THR) { const cdp = await ctx.newCDPSession(pg); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +process.env.THR }); }
  const r = await pg.evaluate(async ([st, T, WALK, REAL, ONLY]) => { const { botInput } = await import('/shared/bot.js'); __ow.startGame('main', st, 'normal'); const g = __ow.game, R = __ow.renderer; g.debug.invincible = true; g.debugFullPower();
    await new Promise((r) => setTimeout(r, 1500)); __ow.paused = true;
    for (let i = 0; i < T * 60; i++) { g.tick(botInput(g)); __ow.handleEvents(g.drainEvents()); if (WALK && i % 30 === 29) for (let k = 0; k < 3; k++) R.render(g, 1, performance.now() / 1000); }
    const c = R.ctx, flush = () => c.getImageData(0, 0, 1, 1);
    const meas = () => { const ts = []; for (let k = 0; k < 9; k++) { flush(); const t = performance.now(); R.render(g, 1, REAL ? performance.now() / 1000 : 50 + k / 60); flush(); ts.push(performance.now() - t); } ts.sort((a, b) => a - b); return ts[4]; };
    meas(); const base = () => meas(); const out = { x: +g.camX.toFixed(1), base: +base().toFixed(1) };
    if (ONLY) { out.base2 = +meas().toFixed(1); __ow.paused = false; return out; }
    for (const m of ['drawSky', 'drawFar', 'drawTerrain', 'drawEnemy', 'drawFront', 'drawEdge']) { const own = R.hasOwnProperty(m), sav = R[m]; R[m] = () => {}; out[m] = +(out.base - meas()).toFixed(1); if (own) R[m] = sav; else delete R[m]; }
    const C = R.stageCache; const layers = C.layers.slice();
    out.layers = layers.map((L, i) => { C.layers = layers.filter((_, j) => j !== i); const d = out.base - meas(); C.layers = layers; return `${i}:${L.t}${L.par ?? ''}${L.y0 != null ? '[' + L.y0 + '-' + L.y1 + ']' : ''}=${d.toFixed(1)}`; });
    const fr = C.front.slice(); out.front = fr.map((L, i) => { C.front = fr.filter((_, j) => j !== i); const d = out.base - meas(); C.front = fr; return `${i}:${L.t}${L.par ?? ''}=${d.toFixed(1)}`; });
    out.base2 = +meas().toFixed(1); __ow.paused = false; return out; }, [+process.env.ST || 4, +process.env.T || 138, !!process.env.WALK, !!process.env.REAL, !!process.env.ONLY]);
  console.log(JSON.stringify(r, null, 1)); await b.close(); })();
