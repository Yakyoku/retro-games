const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(640, 360); await pg.waitForFunction(() => __ow.screen === 'title' && __ow.demo); await pg.waitForTimeout(1000);
  await pg.evaluate(() => { __ow.startGame('main', 1, 'easy'); __ow.game.debug.invincible = true; window.__fr = []; const f = () => { const g = __ow.game; if (g) __fr.push([performance.now(), g.tickN, g.player.y]); requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await pg.waitForTimeout(1500);
  // 入力の遅れ: キーを押した時刻から、自機の位置が変わったフレームまで
  const lat = [];
  for (let i = 0; i < 12; i++) { const key = i % 2 ? 'ArrowDown' : 'ArrowUp';
    const t0 = await pg.evaluate(() => { window.__mark = __fr.length; window.__y0 = __ow.game.player.y; return performance.now(); });
    await pg.keyboard.down(key); await pg.waitForTimeout(140 + i * 7); await pg.keyboard.up(key);
    lat.push(await pg.evaluate(() => { const y0 = __fr[__mark - 1][2]; for (let k = __mark; k < __fr.length; k++) if (__fr[k][2] !== y0) return { frames: k - __mark + 1, ms: +(__fr[k][0] - __fr[__mark - 1][0]).toFixed(1) }; return null; }));
    await pg.waitForTimeout(120); }
  const ft = await pg.evaluate(() => { const d = []; for (let k = __fr.length - 60; k < __fr.length; k++) d.push(__fr[k][0] - __fr[k - 1][0]); return +(d.reduce((a, b) => a + b) / d.length).toFixed(1); });
  console.log('frame ms', ft, 'latency', JSON.stringify(lat));
  // ヒットストップ: ミスの瞬間に tick が止まるフレーム数（設定: 標準 / なし）
  for (const fx of ['full', 'weak', 'off']) {
    const r = await pg.evaluate(async (fx) => { __ow.settings.fx = fx; const g = __ow.game; g.debug.invincible = false; g.lives = 9; g.player.invuln = 0; const m = __fr.length; g.playerHit('test');
      await new Promise((r) => setTimeout(r, 700)); let best = 0, run = 0, ms = 0, t0 = 0; for (let k = m + 1; k < __fr.length; k++) { if (__fr[k][1] === __fr[k - 1][1]) { if (!run) t0 = __fr[k - 1][0]; run++; if (run > best) { best = run; ms = __fr[k][0] - t0; } } else run = 0; } g.debug.invincible = true; return { fx, stallFrames: best, ms: Math.round(ms), hs: __ow.hitstop }; }, fx);
    console.log(JSON.stringify(r)); await pg.waitForTimeout(2500); }
  console.log(errs.join(';') || 'no errors'); await b.close(); })();
