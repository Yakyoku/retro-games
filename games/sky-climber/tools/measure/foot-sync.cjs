// 足を置く音と足の着地のずれ（219 回目）: 自動で登らせ、踏みかえ中の足の骨が足場の目標から 1cm 以内に初めて入った tick と、その一歩の足音を鳴らした tick の差を数える。
// あわせて足音の回数（1 分あたり）と、同じ足で 0.09 秒以内に二重に鳴った回数を数える
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const out = {};
  for (const idx of (process.env.IDX || '0,3').split(',').map(Number)) {
    const page = await b.newPage({ viewport: { width: 480, height: 270 } });
    await page.addInitScript(() => { localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light' })); localStorage.setItem('skyclimber-yk.v1.progress', JSON.stringify({ cleared: { b1: true, b2: true, b3: true } })); });
    const o = await mount(page); await page.goto(o + '/index.html');
    await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
    await page.evaluate((i) => { __sky.show('select'); __sky.startRun(i); }, idx);
    await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
    out[idx] = await page.evaluate(async () => {
      const { classicBot } = await import('./src/core/bot.js'); const g = __sky.game, bot = classicBot(g); __sky.onClear = () => {}; __sky.paused = true;
      const W = __sky.world, C = W.climber, B = C.B, T = W.camera.position.constructor, dt = 1 / 60, wp = (o) => o.getWorldPosition(new T());
      let n = 0, nSnd = 0; const snd = []; { const A = __sky.audio; A.play = (nm, o = {}) => { if (nm === 'foot') { snd.push({ n, side: o.side }); nSnd++; } return null; }; }
      const st = { L: { moving: false, contact: null }, R: { moving: false, contact: null } }, contacts = [];
      while (g.state !== 'clear' && n++ < 60 * 360) {
        const inp = bot(); g.step({ classic: inp }); const ev = g.takeEvents(); __sky.handleEvents(ev); g.run.lives = 9; __sky.sinceHit = (__sky.sinceHit ?? 9) + dt; __sky.idle = 0;
        const pose = __sky.capture(g); W.update(dt, g, { mode: 'flat', noPip: true, interp: pose, sinceHit: __sky.sinceHit, idle: 0, markers: [] }); W.updateFlatCamera(dt, pose.body, {});
        for (const s of ['L', 'R']) { const f = C.feet && C.feet[s]; if (!f || !f.target) continue; const q = st[s];
          if (f.t < 0.5 && !f.dangle && f.from.distanceTo(f.target) > 0.05) q.moving = true;
          if (q.moving) { const fw = wp(B['foot' + s]), d = fw.distanceTo(f.target); if (d < 0.01) { contacts.push({ n, side: s }); q.moving = false; } } }
      }
      /* 一歩ごとに、同じ足の着地にいちばん近い足音を探す（±10 tick 以内） */
      const diffs = [], used = new Set(); let unmatched = 0;
      for (const c of contacts) { let best = null; for (let i = 0; i < snd.length; i++) { const s = snd[i]; if (s.side !== c.side || used.has(i) || Math.abs(s.n - c.n) > 10) continue; if (!best || Math.abs(s.n - c.n) < Math.abs(snd[best].n - c.n)) best = i; } if (best == null) { unmatched++; continue; } used.add(best); diffs.push(c.n - snd[best].n); }
      let dbl = 0; for (const sd of ['L', 'R']) { const a = snd.filter((s) => s.side === sd); for (let i = 1; i < a.length; i++) if (a[i].n - a[i - 1].n < 6) dbl++; }
      const cnt = {}; for (const d of diffs) cnt[d] = (cnt[d] || 0) + 1; const abs = diffs.map(Math.abs).sort((a, b) => a - b);
      return { stage: g.def.ja, seconds: +(n / 60).toFixed(1), footSounds: nSnd, perMin: +(nSnd / (n / 3600)).toFixed(1), contacts: contacts.length, matched: diffs.length, soundWithoutContact: nSnd - diffs.length, contactWithoutSound: unmatched,
        contactMinusSoundTicks: cnt, within1: diffs.filter((d) => Math.abs(d) <= 1).length, max: abs[abs.length - 1], doubleUnder0p1s: dbl };
    });
    await page.close(); }
  console.log(JSON.stringify(out)); await b.close(); })();
