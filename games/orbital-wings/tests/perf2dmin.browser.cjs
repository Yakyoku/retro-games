// 2D: 1 面を通しで進めながら 0.5 秒ごとに同じフレームを REP 回（既定 9）描き、その最小値をそのフレームの描画時間とする（GPU なし・1600×900）
// この環境は同じ場面でも ±7ms 揺れる（ほかの処理に待たされる分）。最小値は待たされた分を除いた「描画そのものの時間」に近い。
// 全場面の最小値の最大（＝最悪の場面）が 20ms 以下かを見る。ST=面（既定 1〜7）、TOP=表示する件数
// 9 回続けて描いても、0.2 秒ほどまとめて待たされる時間帯は除けない。ゲームの進み方は毎回同じなので、OUT=ファイル名 で行を書き出し、
// 2 回以上の結果を tools/perfmerge.js で同じ時刻ごとに小さい方をとって合わせる（場所による重さは両方の回に出る）
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(800, 450); await pg.waitForTimeout(500);
  await pg.evaluate(() => { __ow.settings.quality = 'high'; __ow.renderer.applySettings?.(__ow.settings); });
  for (const st of (process.env.ST || '1,2,3,4,5,6,7').split(',').map(Number)) { const rows = await pg.evaluate(async ([st, REP]) => { const { botInput } = await import('/shared/bot.js'); __ow.startGame('main', st, 'normal'); const g = __ow.game, R = __ow.renderer; g.debug.invincible = true; g.debugFullPower();
      await new Promise((r) => setTimeout(r, 1500)); __ow.paused = true; const c = R.ctx, flush = () => c.getImageData(0, 0, 1, 1); const out = [];
      const fxn = () => R.fx.n;
      for (let s = 0; s < 400 && __ow.game === g && g.state !== 'clear'; s++) { for (let i = 0; i < 30; i++) { if (__ow.game !== g) break; g.tick(botInput(g)); __ow.handleEvents(g.drainEvents()); }
        if (__ow.game !== g) break; const ts = []; for (let k = 0; k < REP; k++) { flush(); const t = performance.now(); R.render(g, 1, performance.now() / 1000); flush(); ts.push(performance.now() - t); } ts.sort((a, b) => a - b);
        out.push({ t: +(s * 0.5).toFixed(1), ms: +ts[0].toFixed(1), med: +ts[REP >> 1].toFixed(1), en: g.enemies.length, eb: g.ebullets.length, sh: g.shots.length, fx: fxn(), flash: +R.fx.flashA.toFixed(2), shake: +R.fx.shakeA.toFixed(2), warn: +Math.max(0, R.warnT).toFixed(1), boss: !!(g.boss && !g.boss.dead), x: +g.camX.toFixed(0) }); }
      __ow.paused = false; return out; }, [st, +process.env.REP || 9]);
    if (process.env.OUT) require('fs').writeFileSync(`${process.env.OUT}-s${st}.json`, JSON.stringify(rows));
    const ms = rows.map((r) => r.ms).sort((a, b) => a - b), q = (p) => ms[Math.floor(p * (ms.length - 1))];
    console.log(`第${st}面 n=${rows.length} 最小値の 中央 ${q(0.5)} 90% ${q(0.9)} 最大 ${q(1)} ／ 中央値の最大 ${Math.max(...rows.map((r) => r.med))}`);
    const corr = (k) => { const xs = rows.map((r) => +r[k]), ys = rows.map((r) => r.ms), mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length; let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < xs.length; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; } return +(sxy / Math.sqrt(sxx * syy || 1)).toFixed(2); };
    console.log(' 相関', JSON.stringify(Object.fromEntries(['en', 'eb', 'sh', 'fx', 'flash', 'shake', 'warn', 'boss', 'x'].map((k) => [k, corr(k)]))));
    for (const r of [...rows].sort((a, b) => b.ms - a.ms).slice(0, +process.env.TOP || 8)) console.log(' ', JSON.stringify(r)); }
  await b.close(); })();
