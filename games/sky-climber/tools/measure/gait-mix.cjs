// 通行人の歩き方の違い: 種類ごとの速さ・歩数・弾み・脚の振りから求めた歩幅（足が滑らないか）を記録し、歩道を低い位置から撮る
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 800, height: 450 } }); const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript(() => localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'high' })));
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  await page.evaluate(() => { __sky.show('select'); __sky.startRun(0); });
  await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
  const r = await page.evaluate(() => { __sky.paused = true; const W = __sky.world, C = W.city, cam0 = W.camera.getWorldPosition(W.camera.position.clone());
    const st = {}; const ph0 = C.peopleState.map((p) => p.ph); const x0 = C.peopleState.map((p) => p.x);
    for (let i = 0; i < 120; i++) C.update(1 / 60, cam0);
    C.peopleState.forEach((p, i) => { const g = p.gait || 'walk'; const s = st[g] = st[g] || { n: 0, speed: 0, stepsPerS: 0, bob: p.bobA, legA: p.legA, lean: p.lean, strideFromLeg: +(2 * 0.78 * Math.sin(p.legA)).toFixed(2), stride: p.stride };
      if (p.stop > 0 || p.s < 0.99) return; s.n++; s.speed += Math.abs(p.v); s.stepsPerS += (p.ph - ph0[i]) / Math.PI / 2; });
    for (const g in st) { const s = st[g]; if (s.n) { s.speed = +(s.speed / s.n).toFixed(2); s.stepsPerS = +(s.stepsPerS / s.n).toFixed(2); } }
    /* 歩道を低い位置から撮る（走る人とお年寄りが入る場所を選ぶ） */
    const run = C.peopleState.find((p) => p.gait === 'run' && p.z > 20), cam = W.camera.clone(); cam.fov = 35; cam.aspect = 800 / 450;
    cam.position.set(run.x - Math.sign(run.v) * 1, 1.4, run.z + 7); cam.lookAt(run.x + Math.sign(run.v) * 2, 0.9, run.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); W.renderer.render(W.scene, cam);
    return { st, url: W.renderer.domElement.toDataURL('image/png') }; });
  require('fs').writeFileSync(`${process.env.OUT || __dirname}/gait.png`, Buffer.from(r.url.split(',')[1], 'base64')); delete r.url;
  console.log(JSON.stringify({ ...r, errs })); await b.close(); })();
