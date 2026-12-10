// 落下中のカメラ（208 回目）: 自動で少し登ってから落下を起こし、落下の間のカメラの下への先読み・注視点と体の高さの差・カメラの速さと加速度を記録する。
// 落ちきる瞬間（暗転の直前）を 1 コマ撮る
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
      const W = __sky.world, dt = 1 / 60; const step = (inp) => { g.step({ classic: inp }); __sky.handleEvents(g.takeEvents()); g.run.lives = 9; const pose = __sky.capture(g); W.update(dt, g, { mode: 'flat', noPip: true, interp: pose, sinceHit: 9, idle: 0, markers: [] }); W.updateFlatCamera(dt, pose.body, {}); };
      const falls = []; let shot = null;
      for (let f = 0; f < 3; f++) { for (let k = 0; k < 600; k++) step(bot());
        const rec = { lead: [], lookMinusBody: [], v: [], a: [] }; let pc = null, pv = null; g.startFall();
        for (let k = 0; k < 90 && g.state === 'fall'; k++) { step({}); const cp = W.camera.position.clone(); rec.lead.push(W.camLead.y); rec.lookMinusBody.push(W.camLook.y - g.climber.body.y);
          if (pc) { const v = cp.clone().sub(pc).divideScalar(dt); rec.v.push(v.length()); if (pv) rec.a.push(v.distanceTo(pv) / dt); pv = v; } pc = cp;
          if (!shot && f === 0 && g.stateT > 0.8) { W.renderer.render(W.scene, W.camera); shot = W.renderer.domElement.toDataURL('image/jpeg', 0.85); } }
        for (let k = 0; k < 200 && g.state !== 'play'; k++) step({});
        const mx = (a) => +Math.max(...a).toFixed(2), mn = (a) => +Math.min(...a).toFixed(2);
        falls.push({ leadMin: mn(rec.lead), leadEnd: +rec.lead[rec.lead.length - 1].toFixed(2), lookMinusBodyEnd: +rec.lookMinusBody[rec.lookMinusBody.length - 1].toFixed(2), vMax: mx(rec.v), aMax: mx(rec.a) }); }
      return { falls, shot };
    });
    if (out[idx].shot) require('fs').writeFileSync(`${process.env.OUT || __dirname}/fall-cam-${idx}.jpg`, Buffer.from(out[idx].shot.split(',')[1], 'base64')); delete out[idx].shot;
    console.log(idx, JSON.stringify(out[idx])); await page.close(); }
  await b.close(); })();
