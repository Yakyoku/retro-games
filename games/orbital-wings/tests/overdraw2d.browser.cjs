// 2D: 1 フレームで塗る画素の量（drawImage・fillRect・fill の描き先の面積、変換後）を数える。実時間の計測は揺れが ±7ms あるので、揺れない目安として使う
// FINE=1 で遠景の部品（bgStrip・bgFog など）ごとに分ける
// 結果は「画面何枚ぶんか」（全解像度の画面 1 枚 = 1.0、半分解像度の遠景バッファは 1/4 として数える）。ST=面、T=秒
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(800, 450); await pg.waitForTimeout(500);
  await pg.evaluate(() => { __ow.settings.quality = 'high'; __ow.renderer.applySettings?.(__ow.settings); });
  for (const st of (process.env.ST || '1,2,3,4,5,6,7').split(',').map(Number)) { const r = await pg.evaluate(async ([st, T, FINE]) => { const { botInput } = await import('/shared/bot.js'); __ow.startGame('main', st, 'normal'); const g = __ow.game, R = __ow.renderer; g.debug.invincible = true; g.debugFullPower();
      await new Promise((r) => setTimeout(r, 1500)); __ow.paused = true;
      for (let i = 0; i < T * 60 && __ow.game === g; i++) { g.tick(botInput(g)); __ow.handleEvents(g.drainEvents()); }
      for (let k = 0; k < 3; k++) R.render(g, 1, 50 + k / 60);
      const P = CanvasRenderingContext2D.prototype, sav = { di: P.drawImage, fr: P.fillRect, fi: P.fill }, main = R.ctx.canvas, full = main.width * main.height; const acc = {}; let tag = 'other';
      const add = (c, w, h) => { const m = c.getTransform(), a = Math.abs(w * h * (m.a * m.d - m.b * m.c)); const cw = c.canvas.width * c.canvas.height; const k = c.canvas === main ? 1 : (cw < full * 0.4 ? 0.25 : 1); if (c.canvas !== main && c.canvas !== R._farCtx?.canvas) return; const area = Math.min(a, cw * 1.0); acc[tag] = (acc[tag] || 0) + area / cw * k * (c.globalAlpha > 0 ? 1 : 0); };
      P.drawImage = function (...a) { const n = a.length; const w = n >= 9 ? a[7] : n >= 5 ? a[3] : a[0].width, h = n >= 9 ? a[8] : n >= 5 ? a[4] : a[0].height; add(this, w, h); return sav.di.apply(this, a); };
      P.fillRect = function (x, y, w, h) { add(this, w, h); return sav.fr.apply(this, arguments); };
      P.fill = function () { add(this, VIEW_W_GUESS, 0); return sav.fi.apply(this, arguments); };
      var VIEW_W_GUESS = 0;
      const wrap = (o, m, t) => { const f = o[m]; if (!f) return; o[m] = function (...a) { const p = tag; tag = t; try { return f.apply(this, a); } finally { tag = p; } }; return () => { o[m] = f; }; };
      const bgm = Object.getOwnPropertyNames(Object.getPrototypeOf(R)).filter((m) => /^bg[A-Z]/.test(m) && m !== 'bgList' && m !== 'bgPump').concat(['farMood', 'drawFarUpscale']);
      const un = ['drawSky', 'drawFar', 'drawTerrain', 'drawFront', 'drawEdge', ...(FINE ? bgm : [])].map((m) => wrap(R, m, m));
      const C = R.stageCache, un2 = C.layers.map((L, i) => { const t = `far${i}:${L.t}${L.par ?? ''}`; const bs = R.bgStrip; return null; });
      const bgList = R.bgList; R.bgList = function (layers, ...rest) { const self = this; const orig = self.bgStrip; return bgList.call(this, layers, ...rest); };
      R.render(g, 1, 50.1);
      P.drawImage = sav.di; P.fillRect = sav.fr; P.fill = sav.fi; delete R.bgList; un.forEach((u) => u && u());
      let tot = 0; for (const k in acc) { acc[k] = +acc[k].toFixed(2); tot += acc[k]; } __ow.paused = false; return { st, total: +tot.toFixed(2), ...acc }; }, [st, +process.env.T || 60, !!process.env.FINE]);
    console.log(JSON.stringify(r)); }
  await b.close(); })();
