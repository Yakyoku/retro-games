// タッチ操作のエミュレーション: 設定「タッチのスティック」小・標準・大で、指の移動量と入力の強さ・自機の移動を測る
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); pg.on('pageerror', (e) => console.log('ERR', e.message));
  await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.touchscreen.tap(590, 410); await pg.waitForFunction(() => __ow.screen === 'title' && __ow.demo); await pg.waitForTimeout(1000);
  await pg.evaluate(() => { __ow.startGame('practice', 1, 'easy'); __ow.game.debug.invincible = true; }); await pg.waitForTimeout(1500);
  const cdp = await ctx.newCDPSession(pg); const tp = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  for (const k of ['s', 'm', 'l']) {
    await pg.evaluate(async (k) => { const S = await import('/shared/save.js'); (S.Save || S.default || S).setSetting('touchStick', k); __ow.settings = (S.Save || S.default || S).settings; __ow.applySettings(); }, k);
    const row = [];
    await tp('touchStart', 250, 500); await pg.waitForTimeout(80);
    for (const d of [20, 40, 60, 90]) { await tp('touchMove', 250 + d, 500); await pg.waitForTimeout(80); row.push(d + 'px→' + (await pg.evaluate(() => __ow.input.touch.mx)).toFixed(2)); }
    const size = await pg.evaluate(() => Math.round(document.querySelector('.tstick').getBoundingClientRect().width));
    const x0 = await pg.evaluate(() => __ow.game.player.x - __ow.game.camX); await pg.waitForTimeout(600); const x1 = await pg.evaluate(() => __ow.game.player.x - __ow.game.camX);
    if (k !== 'm') await pg.screenshot({ path: `touch-${k}.png` });
    await tp('touchEnd'); await pg.waitForTimeout(300);
    console.log(k, 'stick', size + 'px', row.join('  '), 'ship moved', (x1 - x0).toFixed(2)); }
  await b.close(); })();
