// ゲームパッドのエミュレーション: スティックの傾きごとの自機の速さ（遊びの範囲・斜めの速さ・ドリフト）
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  await ctx.addInitScript(() => { const pad = { id: 'Xbox Wireless Controller (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: null }; window.__pad = pad; navigator.getGamepads = () => [pad, null, null, null]; });
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  for (const v of (process.env.V || '2d').split(',')) {
  await pg.goto('https://ow.test/' + v + '/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(640, 360); await pg.waitForFunction(() => __ow.screen === 'title' && __ow.demo); await pg.waitForTimeout(v === '3d' ? 3500 : 1000);
  await pg.evaluate(() => { __ow.startGame('main', 1, 'easy'); __ow.game.debug.invincible = true; }); await pg.waitForTimeout(2500);
  const rows = [];
  for (const [ax, ay] of [[0, 0], [0.08, 0.05], [0.14, 0], [0.2, 0], [0.5, 0], [1, 0], [0, -1], [0.7071, -0.7071], [1, -1], [0.03, -1]]) {
    rows.push(await pg.evaluate(async ([ax, ay]) => { const g = __ow.game, p = g.player; p.x = g.camX + 8; p.y = 9; __pad.axes[0] = 0; __pad.axes[1] = 0; await new Promise((r) => setTimeout(r, 150));
      p.x = g.camX + 8; p.y = 9; const t0 = g.tickN, x0 = p.x - g.camX, y0 = p.y; __pad.axes[0] = ax; __pad.axes[1] = ay; await new Promise((r) => setTimeout(r, 500)); const n = g.tickN - t0, dx = (p.x - g.camX - x0) / n * 60, dy = (p.y - y0) / n * 60; __pad.axes[0] = 0; __pad.axes[1] = 0;
      return { stick: [ax, ay], vx: +dx.toFixed(2), vy: +dy.toFixed(2), speed: +Math.hypot(dx, dy).toFixed(2) }; }, [ax, ay])); }
  console.log(v, 'device', await pg.evaluate(() => __ow.input.lastDevice)); for (const r of rows) console.log(' ', JSON.stringify(r)); }
  console.log(errs.join(';') || 'no errors'); await b.close(); })();
