// スプライトの初回生成による引っかかり: 面を通しで進めながら 6 tick ごとに描画し、1 回の描画の中で生成に使った時間を測る
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); pg.on('pageerror', (e) => console.log('ERR', e.message));
  await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(800, 450); await pg.waitForFunction(() => __ow.screen === 'title' && __ow.demo); await pg.waitForTimeout(1000);
  for (const st of (process.env.ST || '1,3,5,7').split(',').map(Number)) {
    const r = await pg.evaluate(async (st) => {
      const { botInput } = await import('/shared/bot.js'); __ow.startGame('practice', st, 'normal'); __ow.paused = true; const g = __ow.game, R = __ow.renderer; g.debug.invincible = true;
      const sp = R.sp, og = sp.get; let acc = 0, cnt = 0; if (!sp.__w) { sp.__w = 1; sp.get = function (key, w, h, paint, o) { if (this.map.has(key)) return this.map.get(key); const t = performance.now(); const v = og.call(this, key, w, h, paint, o); acc += performance.now() - t; cnt++; return v; }; sp.__r = () => { const a = [acc, cnt]; acc = 0; cnt = 0; return a; }; }
      const fr = []; let n = 0, total = 0, builds = 0;
      while (!g.bossDone && n < 60 * 400) { g.tick(botInput(g)); __ow.handleEvents(g.drainEvents()); n++; if (n % 6 === 0) { sp.__r(); R.render(g, 1, n / 60); const [a, c] = sp.__r(); if (c) { fr.push([n, +a.toFixed(1), c]); total += a; builds += c; } } }
      fr.sort((x, y) => y[1] - x[1]); __ow.paused = false;
      return { st, sec: n / 60 | 0, builds, totalMs: total | 0, over8: fr.filter((f) => f[1] > 8).length, over16: fr.filter((f) => f[1] > 16).length, worst: fr.slice(0, 5).map((f) => `${(f[0] / 60).toFixed(0)}s:${f[1]}ms/${f[2]}` ) }; }, st);
    console.log(JSON.stringify(r)); }
  await b.close(); })();
