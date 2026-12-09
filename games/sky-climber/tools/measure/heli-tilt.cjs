// 屋上のヘリ: 前へ寄って上がる間の加速度と機体の傾きを 1/60 秒ごとに記録し、真横から 4 コマ撮る
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 640, height: 360 } }); const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript(() => localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light' })));
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  await page.evaluate(() => { __sky.show('select'); __sky.startRun(0); });
  await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
  const r = await page.evaluate(() => { __sky.paused = true; const W = __sky.world, H = W.heli, G = H.group, dt = 1 / 60; const rec = [], shots = []; let pz = G.position.z, py = G.position.y, pvz = 0, pvy = 0;
    for (let i = 0; i < 180; i++) { const t = (i + 1) * dt; W.heliLift = t - dt; /* world.update の屋上の部分だけ同じ式で動かす */
      const ss = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * u * (u * (u * 6 - 15) + 10); };   /* 始めと終わりで加速度も 0 */ const up = t - 1.2, rise = up <= 0 ? 0 : up < 0.6 ? up * up / 1.2 : up - 0.3;
      G.position.y = __sky.game.top + 1.0 + rise * 1.6; G.position.z = -5.5 + ss(0, 1.7, t) * 3.84; H.update(dt, 1);
      const vz = (G.position.z - pz) / dt, vy = (G.position.y - py) / dt, az = (vz - pvz) / dt, ay = (vy - pvy) / dt; pz = G.position.z; py = G.position.y; pvz = vz; pvy = vy;
      rec.push({ t: +t.toFixed(2), vz: +vz.toFixed(2), az: +az.toFixed(2), ay: +ay.toFixed(2), pitchDeg: +(H.pitch * 57.3).toFixed(1) });
      if ([20, 60, 95, 150].includes(i)) { const cam = W.camera.clone(); cam.fov = 40; cam.aspect = 640 / 360; const p = G.position; cam.position.set(p.x + 12, p.y + 1, p.z); cam.lookAt(p.x, p.y, p.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); W.renderer.render(W.scene, cam); shots.push([t, W.renderer.domElement.toDataURL('image/png')]); } }
    const maxA = Math.max(...rec.slice(1).map((x) => Math.hypot(x.az, x.ay))); const pk = rec.reduce((a, x) => (x.pitchDeg > a.pitchDeg ? x : a)), pn = rec.reduce((a, x) => (x.pitchDeg < a.pitchDeg ? x : a));
    return { maxAccel: +maxA.toFixed(2), noseDownMax: pk, noseUpMax: pn, sample: rec.filter((x, i) => i % 15 === 0), shots }; });
  const fs = require('fs'); r.shots.forEach(([t, u], i) => fs.writeFileSync(`${process.env.OUT || __dirname}/heli-${i}.png`, Buffer.from(u.split(',')[1], 'base64'))); delete r.shots;
  console.log(JSON.stringify({ ...r, errs })); await b.close(); })();
