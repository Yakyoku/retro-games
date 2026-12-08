// 2D: 1 面を通しで進めながら 0.5 秒ごとに 1 フレームを測り、重い場面と中身（敵・敵弾・自弾・効果の数・ボス）を並べる（GPU なし・1600×900）
// 最悪の場面がなぜ重いかを、場面の中身との相関で探す。ST=面、TOP=表示する件数
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(800, 450); await pg.waitForTimeout(500);
  await pg.evaluate(() => { __ow.settings.quality = 'high'; __ow.renderer.applySettings?.(__ow.settings); });
  for (const st of (process.env.ST || '2,4').split(',').map(Number)) { const rows = await pg.evaluate(async (st) => { const { botInput } = await import('/shared/bot.js'); __ow.startGame('main', st, 'normal'); const g = __ow.game, R = __ow.renderer; g.debug.invincible = true; g.debugFullPower();
      await new Promise((r) => setTimeout(r, 1500)); __ow.paused = true; const c = R.ctx, flush = () => c.getImageData(0, 0, 1, 1); const out = [];
      const fxn = () => R.fx.n;
      for (let s = 0; s < 400 && __ow.game === g && g.state !== 'clear'; s++) { for (let i = 0; i < 30; i++) { if (__ow.game !== g) break; g.tick(botInput(g)); __ow.handleEvents(g.drainEvents()); }
        if (__ow.game !== g) break; const ts = []; for (let k = 0; k < 3; k++) { flush(); const t = performance.now(); R.render(g, 1, performance.now() / 1000); flush(); ts.push(performance.now() - t); } ts.sort((a, b) => a - b);
        out.push({ t: +(s * 0.5).toFixed(1), ms: +ts[1].toFixed(1), en: g.enemies.length, eb: g.ebullets.length, sh: g.shots.length, fx: fxn(), flash: +R.fx.flashA.toFixed(2), shake: +R.fx.shakeA.toFixed(2), warn: +Math.max(0, R.warnT).toFixed(1), boss: !!(g.boss && !g.boss.dead), x: +g.camX.toFixed(0) }); }
      __ow.paused = false; return out; }, st);
    const ms = rows.map((r) => r.ms).sort((a, b) => a - b), q = (p) => ms[Math.floor(p * (ms.length - 1))];
    console.log(`第${st}面 n=${rows.length} 中央 ${q(0.5)} 90% ${q(0.9)} 最大 ${q(1)}`);
    const corr = (k) => { const xs = rows.map((r) => +r[k]), ys = rows.map((r) => r.ms), mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length; let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < xs.length; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; } return +(sxy / Math.sqrt(sxx * syy || 1)).toFixed(2); };
    console.log(' 相関', JSON.stringify(Object.fromEntries(['en', 'eb', 'sh', 'fx', 'flash', 'shake', 'warn', 'boss', 'x'].map((k) => [k, corr(k)]))));
    for (const r of [...rows].sort((a, b) => b.ms - a.ms).slice(0, +process.env.TOP || 8)) console.log(' ', JSON.stringify(r)); }
  await b.close(); })();
