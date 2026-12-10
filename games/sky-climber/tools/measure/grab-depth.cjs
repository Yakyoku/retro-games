// 受け止めの深さと伸ばした距離（209 回目）: 自動で登らせ、つかむたびに伸ばした距離（見た目の手が動いた距離）と、
// その後 0.5 秒の体の沈み（主人公の catchY の最小）を記録し、距離の区分ごとの沈みの平均を出す
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const out = {};
  for (const idx of (process.env.IDX || '0,1').split(',').map(Number)) {
    const page = await b.newPage({ viewport: { width: 320, height: 180 } });
    await page.addInitScript(() => { localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light' })); localStorage.setItem('skyclimber-yk.v1.progress', JSON.stringify({ cleared: { b1: true, b2: true, b3: true } })); });
    const o = await mount(page); await page.goto(o + '/index.html');
    await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
    await page.evaluate((i) => { __sky.show('select'); __sky.startRun(i); }, idx);
    await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
    out[idx] = await page.evaluate(async () => {
      const { classicBot } = await import('./src/core/bot.js'); const g = __sky.game, bot = classicBot(g); __sky.onClear = () => {}; __sky.paused = true;
      const W = __sky.world, C = W.climber, dt = 1 / 60, rec = []; let cur = null;
      let k = 0; while (g.state !== 'clear' && k++ < 60 * 300) { g.step({ classic: bot() }); const ev = g.takeEvents(); __sky.handleEvents(ev); g.run.lives = 9; const pose = __sky.capture(g);
        W.update(dt, g, { mode: 'flat', noPip: true, interp: pose, sinceHit: 9, idle: 0, markers: [] }); W.updateFlatCamera(dt, pose.body, {});
        if (cur) { cur.min = Math.min(cur.min, C.catchY || 0); if (++cur.n >= 30) { rec.push(cur); cur = null; } }
        if (ev.some((e) => e.type === 'grab') && C.lastCatch && g.state === 'play') { if (cur) rec.push(cur); cur = { d: C.lastCatch.dist, min: 0, n: 0 }; } }
      const bins = [[0, 0.35], [0.35, 0.55], [0.55, 0.75], [0.75, 9]].map(([a, b2]) => { const r = rec.filter((x) => x.d >= a && x.d < b2); return { range: a + '-' + (b2 > 5 ? '' : b2), n: r.length, dipCm: r.length ? +(-r.reduce((s, x) => s + x.min, 0) / r.length * 100).toFixed(2) : null }; });
      const ds = rec.map((x) => x.d).sort((a, b2) => a - b2);
      return { grabs: rec.length, distP10: +(ds[Math.floor(ds.length * 0.1)] || 0).toFixed(2), distP50: +(ds[ds.length >> 1] || 0).toFixed(2), distP90: +(ds[Math.floor(ds.length * 0.9)] || 0).toFixed(2), bins };
    });
    console.log(idx, JSON.stringify(out[idx])); await page.close(); }
  await b.close(); })();
