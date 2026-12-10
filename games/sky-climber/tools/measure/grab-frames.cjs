// つかむ瞬間の余韻: 自動で登り、つかむたびに 40 tick（0.67 秒）の沈み（dip）・体の揺れ（roll）・頭の上下（体に対して）・カメラの沈みを記録し、
// 山の位置・収まるまでの tick・行き過ぎの回数を数える。8 回目のつかみの前後を 6 コマ撮る
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 360, height: 360 } });
  await page.addInitScript(() => { localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light', markers: false })); localStorage.setItem('skyclimber-yk.v1.progress', JSON.stringify({ cleared: { b1: true, b2: true, b3: true } })); });
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  await page.evaluate(() => { __sky.show('select'); __sky.startRun(0); });
  await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
  const r = await page.evaluate(async () => {
    const { classicBot } = await import('./src/core/bot.js'); const g = __sky.game, bot = classicBot(g); __sky.onClear = () => {}; __sky.paused = true;
    const W = __sky.world, C = W.climber, B = C.B, dt = 1 / 60, recs = [], shots = []; let cur = null, grabs = 0;
    for (let n = 0; n < 60 * 40 && g.state !== 'clear'; n++) { g.step({ classic: bot() }); const ev = g.takeEvents(); __sky.handleEvents(ev); g.run.lives = 9;
      const pose = __sky.capture(g); W.update(dt, g, { mode: 'flat', noPip: true, interp: pose, sinceHit: 9, idle: 0, markers: [] }); W.updateFlatCamera(dt, pose.body, {});
      const gr = ev.find((e) => e.type === 'grab'); if (gr && !cur) { grabs++; cur = { side: gr.side, k: 0, dip: [], roll: [], glove: [], cam: [], shoot: grabs === 8 }; }
      if (cur) { if (cur.k === 0) cur.h0 = B.head.getWorldPosition(B.hips.position.clone()).y - pose.body.y; cur.dip.push(C.sp.dip.x); cur.roll.push(C.sp.roll.x); cur.glove.push(B.head.getWorldPosition(B.hips.position.clone()).y - pose.body.y - cur.h0); cur.cam.push(W.camKickY || 0);
        if (cur.shoot && [0, 2, 4, 7, 11, 18].includes(cur.k)) { W.renderer.render(W.scene, W.camera); shots.push(W.renderer.domElement.toDataURL('image/png')); }
        if (++cur.k >= 40) { recs.push(cur); cur = null; } } }
    const an = (a) => { const pk = a.reduce((m, v, i) => (Math.abs(v) > Math.abs(a[m]) ? i : m), 0), P = Math.abs(a[pk]); let settle = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i]) > 0.1 * P) settle = i + 1; let sw = 0; for (let i = 1; i < a.length; i++) if (Math.sign(a[i]) !== Math.sign(a[i - 1]) && Math.abs(a[i]) > 0.1 * P) sw++; return { pk, P, settle, sw }; };
    const sum = (key) => { const rs = recs.map((x) => an(x[key])).filter((x) => x.P > 1e-4); const med = (f) => { const v = rs.map(f).sort((a, b) => a - b); return v[v.length >> 1]; }; return { n: rs.length, peakTick: med((x) => x.pk), settleTicks: med((x) => x.settle), overshoots: med((x) => x.sw), peak: rs.length ? +med((x) => x.P).toFixed(4) : 0 }; };
    return { grabs: recs.length, dip: sum('dip'), roll: sum('roll'), headBob: sum('glove'), cam: sum('cam'), shots };
  });
  const fs = require('fs'); r.shots.forEach((u, i) => fs.writeFileSync(`${process.env.OUT || __dirname}/grabf-${i}.png`, Buffer.from(u.split(',')[1], 'base64'))); delete r.shots;
  console.log(JSON.stringify(r)); await b.close(); })();
