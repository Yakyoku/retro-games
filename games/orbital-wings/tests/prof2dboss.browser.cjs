// 2D: ボス戦（ROAD=1 なら道中）の 1 フレームの内訳（各処理の前後で描画を確定させて測る。GPU なし・1600×900）。ST=面 N=場面の数
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(800, 450); await pg.waitForTimeout(500);
  await pg.evaluate(() => { __ow.settings.quality = 'high'; __ow.renderer.applySettings?.(__ow.settings); });
  for (const st of (process.env.ST || '4').split(',').map(Number)) { const r = await pg.evaluate(async ([st, N, FNS, ROAD, HIDE]) => { const { botInput } = await import('/shared/bot.js'); __ow.startGame('main', st, 'normal'); const g = __ow.game, R = __ow.renderer; g.debug.invincible = true; g.debugFullPower();
    let i = 0; for (; i < 60 * 400 && !ROAD && !(g.boss && !g.boss.dead); i++) { g.tick(botInput(g)); __ow.handleEvents(g.drainEvents()); }
    for (let j = 0; j < 60 * 4; j++) { g.tick(botInput(g)); __ow.handleEvents(g.drainEvents()); }
    await new Promise((r) => setTimeout(r, 1500)); __ow.paused = true;
    const c = R.ctx, flush = () => { c.getImageData(0, 0, 1, 1); R._farCtx?.getImageData(0, 0, 1, 1); }, T = {};
    const wrap = (o, name, key) => { const f = o[name]; o[name] = function (...a) { flush(); const t = performance.now(); const v = f.apply(this, a); flush(); T[key] = (T[key] || 0) + performance.now() - t; return v; }; };
    for (const n of (FNS ? FNS.split(',') : ['drawSky', 'drawFar', 'drawTerrain', 'drawEnemy', 'drawFront', 'updateBossBoom', 'drawEdge'])) if (R[n]) wrap(R, n, n);
    { const f = R.fx.draw; R.fx.draw = function (cx, pass, ...a) { flush(); const t = performance.now(); const v = f.call(this, cx, pass, ...a); flush(); const k = 'fx' + pass; T[k] = (T[k] || 0) + performance.now() - t; return v; }; }
    const AR = { n0: 0, n1: 0, a0: 0, a1: 0, big: 0 }; R._fxArea = AR;
    let tot = 0, frames = 0;
    for (let s = 0; s < N; s++) { let gone = false; for (let k = 0; k < (ROAD ? 600 : 120) && !gone; k++) { g.tick(botInput(g)); if (__ow.game !== g) { gone = true; break; } __ow.handleEvents(g.drainEvents()); gone = !ROAD && !(g.boss && !g.boss.dead); } if (gone) break;
      for (let k = 0; k < 5; k++) { const f = R.fx, sav = HIDE ? f.ty.slice() : null; if (HIDE) for (let j = 0; j < f.n; j++) if (f.ty[j] === HIDE) f.ty[j] = 9; flush(); const t = performance.now(); R.render(g, 1, performance.now() / 1000); flush(); tot += performance.now() - t; frames++; if (sav) f.ty.set(sav); } }
    const out = { st, frames, total: +(tot / frames).toFixed(2) }; let sum = 0; for (const k in T) { out[k] = +(T[k] / frames).toFixed(2); sum += T[k]; } out.rest = +((tot - sum) / frames).toFixed(2); __ow.paused = false; return out; }, [st, +process.env.N || 6, process.env.FNS, !!process.env.ROAD, +process.env.HIDE || 0]); console.log(JSON.stringify(r)); }
  await b.close(); })();
