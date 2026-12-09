// 2D: 自機の「画面に描いた位置」が最新の tick の位置からどれだけ遅れているか（tick 単位）と、
// スクロールに対して自機が画面上で震えていないか（画面上の x の揺れ）を、最新の位置で描く（既定）／従来の補間（__owPlayerLatest=false）で比べる
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(640, 360); await pg.waitForFunction(() => __ow.screen === 'title'); await pg.waitForTimeout(800);
  for (const latest of [false, true, false, true]) {
    await pg.evaluate((latest) => { window.__owPlayerLatest = latest; __ow.startGame('main', 1, 'easy'); __ow.game.debug.invincible = true; window.__fr = []; const R = __ow.renderer;
      const f = () => { const g = __ow.game; if (g && g.state === 'play') { const p = g.player; __fr.push([p.y, p.py, R.py, R.px - R.cam, g.tickN]); } if (__fr.length < 2000) requestAnimationFrame(f); }; requestAnimationFrame(f); }, latest);
    await pg.waitForTimeout(2500);
    // 上下に動かし続ける（各 300ms）
    for (let i = 0; i < 6; i++) { const k = i % 2 ? 'ArrowDown' : 'ArrowUp'; await pg.keyboard.down(k); await pg.waitForTimeout(300); await pg.keyboard.up(k); }
    const r = await pg.evaluate(() => { const lag = [], sx = []; for (const [y, py, dy, scrX] of __fr) { const v = y - py; if (Math.abs(v) > 0.05) lag.push((y - dy) / v); sx.push(scrX); }
      // 画面上の x: 隣り合うフレームの差（自機が止まっている時は 0 に近いほどよい）
      const d = []; for (let i = 1; i < sx.length; i++) d.push(Math.abs(sx[i] - sx[i - 1])); d.sort((a, b) => a - b);
      const avg = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
      return { frames: __fr.length, lagTicks: +avg(lag).toFixed(2), lagMax: +Math.max(...lag).toFixed(2), scrXjitterMed: +d[d.length >> 1].toFixed(4), scrXjitterP95: +d[Math.floor(d.length * 0.95)].toFixed(4) }; });
    console.log(latest ? 'latest' : 'interp', JSON.stringify(r)); }
  console.log(errs.join(';') || 'no errors'); await b.close(); })();
