// 視線が手より先に行き先へ向くか（202 回目）: 自動で登らせ、手を伸ばし始めた tick に、頭の向き（主人公の headFwd）と
// 頭から伸ばす先の保持点への向きの角度を測る。伸ばし始めの 0.6 秒前〜0.6 秒後で、角度がはじめて 15° 以内になった時刻（負なら手より先）も数える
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
      const W = __sky.world, C = W.climber, B = C.B, dt = 1 / 60, T = W.camera.position.constructor; const hist = []; const reaches = [];
      let k = 0; while (g.state !== 'clear' && k++ < 60 * 300) { g.step({ classic: bot() }); const ev = g.takeEvents(); __sky.handleEvents(ev); g.run.lives = 9; const pose = __sky.capture(g);
        W.update(dt, g, { mode: 'flat', noPip: true, interp: pose, sinceHit: 9, idle: 0, markers: [] }); W.updateFlatCamera(dt, pose.body, {});
        const hp = B.head.getWorldPosition(new T()); hist.push({ t: g.time, hp, f: C.headFwd ? C.headFwd.clone() : null, hq: B.head.getWorldQuaternion(new (B.head.quaternion.constructor)()), cq: B.chest.getWorldQuaternion(new (B.head.quaternion.constructor)()) });
        for (const e of ev) if (e.type === 'reach' && g.state === 'play') { const r = g.climber.hands[e.side].reach; const th = r && g.b.holds[r.to]; if (th) reaches.push({ i: hist.length - 1, x: th.x, y: th.y }); } }
      const ang = (h, r) => { if (!h.f) return 180; const d = new T(r.x, r.y + 0.1, 0.05).sub(h.hp).normalize(); return Math.acos(Math.max(-1, Math.min(1, d.dot(h.f)))) * 180 / Math.PI; };
      const at0 = [], lead = []; for (const r of reaches) { at0.push(ang(hist[r.i], r)); let first = null; for (let j = Math.max(0, r.i - 36); j <= Math.min(hist.length - 1, r.i + 36); j++) if (ang(hist[j], r) <= 15) { first = +(hist[j].t - hist[r.i].t).toFixed(3); break; } lead.push(first); }
      /* 頭と胸の回り始めの順番: 伸ばし始めの 0.6 秒前からの回転量が、その窓（±0.6 秒）での最大の半分に届いた時刻を頭・胸それぞれで出し、胸 − 頭（正なら頭が先） */
      const order = []; for (const r of reaches) { const j0 = r.i - 36, j1 = r.i + 36; if (j0 < 0 || j1 >= hist.length) continue; const half = (key) => { let mx = 0; for (let j = j0; j <= j1; j++) mx = Math.max(mx, hist[j][key].angleTo(hist[j0][key])); if (mx < 0.05) return null; for (let j = j0; j <= j1; j++) if (hist[j][key].angleTo(hist[j0][key]) >= mx / 2) return hist[j].t; return null; }; const h = half('hq'), c = half('cq'); if (h != null && c != null) order.push(+(c - h).toFixed(3)); }
      const q = (a, p) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2) : null; };
      return { reaches: reaches.length, angAtStart: { p50: q(at0, 0.5), p90: q(at0, 0.9) }, within15AtStart: +(at0.filter((a) => a <= 15).length / Math.max(1, at0.length)).toFixed(2), firstWithin15: { p25: q(lead, 0.25), p50: q(lead, 0.5), p75: q(lead, 0.75), never: lead.filter((x) => x == null).length, before: lead.filter((x) => x != null && x < 0).length }, chestAfterHead: { n: order.length, p25: q(order, 0.25), p50: q(order, 0.5), p75: q(order, 0.75), headFirst: +(order.filter((x) => x > 0).length / Math.max(1, order.length)).toFixed(2) } };
    });
    console.log(idx, JSON.stringify(out[idx])); await page.close(); }
  await b.close(); })();
