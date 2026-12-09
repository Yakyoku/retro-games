// 住人が窓を閉めるときの手とガラス戸の下の桟の距離（閉まり具合 0〜1）
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 640, height: 480 } });
  await page.addInitScript(() => localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light', markers: false })));
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  await page.evaluate(() => { __sky.show('select'); __sky.startRun(0); });
  await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
  const r = await page.evaluate(async () => { __sky.paused = true; const W = __sky.world, cm = W.climber, B = cm.B, T = cm.group.position.constructor, out = {};
    const raf = () => new Promise((res) => requestAnimationFrame(res));
    for (let i = 0; i < 60; i++) await raf();
    const cases = [['drop', 'up'], ['bird', 'left'], ['bird', 'right'], ['crane', 'left'], ['gondola', 'right'], ['neon', 'down']];
    for (const [kind, from] of cases) {
      for (let i = 0; i < 90; i++) await raf();
      const h0 = B.head.getWorldPosition(new T()), p0 = B.hips.getWorldPosition(new T()), q0 = B.head.getWorldQuaternion(cm.group.quaternion.clone()); let ang = 0;
      cm.impulse('hit', 'R', { kind, from }); let mx = { hx: 0, hy: 0, hz: 0, px: 0, py: 0 }, prev = null, jit = 0;
      const t0 = performance.now();
      while (performance.now() - t0 < 1200) { await raf(); const h = B.head.getWorldPosition(new T()).sub(h0), p = B.hips.getWorldPosition(new T()).sub(p0);
        for (const [k, v] of [['hx', h.x], ['hy', h.y], ['hz', h.z], ['px', p.x], ['py', p.y]]) if (Math.abs(v) > Math.abs(mx[k])) mx[k] = v;
        ang = Math.max(ang, B.head.getWorldQuaternion(cm.group.quaternion.clone()).angleTo(q0)); if (prev) jit += Math.abs(h.x - prev.x); prev = h; }
      out[kind + '/' + from] = Object.fromEntries(Object.entries(mx).map(([k, v]) => [k, Math.round(v * 100)]).concat([['headPathCm', Math.round(jit * 100)], ['headDeg', Math.round(ang * 57.3)]])); }
    return out; });
  for (const [k, v] of Object.entries(r)) console.log(k, JSON.stringify(v)); await b.close(); })();
