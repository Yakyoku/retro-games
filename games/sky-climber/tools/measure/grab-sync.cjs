// つかむ音と手の接触のずれ: 自動で登らせ、手が保持点（つかむ位置）から 1cm 以内に初めて入った tick と、そのつかみのつかむ音を鳴らした tick の差を数える（161 回目から音は画面の手が着いた tick で先に鳴る）
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const out = {};
  for (const idx of (process.env.IDX || '0,1').split(',').map(Number)) {
    const page = await b.newPage({ viewport: { width: 480, height: 270 } });
    await page.addInitScript(() => { localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light' })); localStorage.setItem('skyclimber-yk.v1.progress', JSON.stringify({ cleared: { b1: true, b2: true, b3: true } })); });
    const o = await mount(page); await page.goto(o + '/index.html');
    await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
    await page.evaluate((i) => { __sky.show('select'); __sky.startRun(i); }, idx);
    await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
    out[idx] = await page.evaluate(async () => {
      const { classicBot } = await import('./src/core/bot.js'); const g = __sky.game, bot = classicBot(g); __sky.onClear = () => {}; __sky.paused = true;
      const W = __sky.world, C = W.climber, B = C.B, T = W.camera.position.constructor, dt = 1 / 60, wp = (o) => o.getWorldPosition(new T());
      let n = 0; const sndAt = {}; let sndCount = 0; { const A = __sky.audio; A.play = (nm, o = {}) => { if (nm === 'grab') { sndAt[o.side] = n; sndCount++; } return null; }; }
      const pend = {}, diffs = [], far = [];
      while (g.state !== 'clear' && n++ < 60 * 360) {
        const inp = bot(); g.step({ classic: inp }); const ev = g.takeEvents(); __sky.handleEvents(ev); g.run.lives = 9; __sky.sinceHit = (__sky.sinceHit ?? 9) + dt; __sky.idle = 0;
        const pose = __sky.capture(g); W.update(dt, g, { mode: 'flat', noPip: true, interp: pose, sinceHit: __sky.sinceHit, idle: 0, markers: [] }); W.updateFlatCamera(dt, pose.body, {});
        for (const e of ev) { if (e.type === 'reach') { sndAt[e.side] = null; pend[e.side] = { hold: e.to ?? g.climber.hands[e.side].reach?.to, contact: null, sound: null }; }
          if (e.type === 'grab' && pend[e.side]) { pend[e.side].sound = sndAt[e.side] ?? null; pend[e.side].hold = e.hold; } }
        for (const s of ['L', 'R']) { const p = pend[s]; if (!p || p.hold == null) continue; const hp = g.b.holds[p.hold], hw = wp(B['hand' + s]);
          const d = Math.hypot(hw.x - hp.x, hw.y - (hp.y - 0.092)); if (p.contact == null && d < 0.01) p.contact = n;
          if (p.sound != null && (p.contact != null || n - p.sound > 30)) { if (p.contact != null) diffs.push(p.contact - p.sound); else far.push(+d.toFixed(3)); delete pend[s]; } }
      }
      const cnt = {}; for (const d of diffs) cnt[d] = (cnt[d] || 0) + 1; const abs = diffs.map(Math.abs).sort((a, b) => a - b);
      return { stage: g.def.ja, grabSounds: sndCount, grabs: diffs.length + far.length, contactMinusSoundTicks: cnt, within1: diffs.filter((d) => Math.abs(d) <= 1).length, p95: abs[Math.floor(abs.length * 0.95)], max: abs[abs.length - 1], neverWithin1cm: far.length, farSample: far.slice(0, 8) };
    });
    await page.close(); }
  console.log(JSON.stringify(out)); await b.close(); })();
