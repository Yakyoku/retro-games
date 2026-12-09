// 遠くのカモメの群れを横から撮る（ゲームのカメラとは別のカメラで描いて、その場で画像を取り出す）
const { mount, launch } = require('./serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 800, height: 450 } }); const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript(() => localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'high' })));
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  await page.evaluate(() => { __sky.show('select'); __sky.startRun(0); });
  await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
  const info = []; for (const T of [Number(process.env.T1 || 10), Number(process.env.T2 || 23)]) {
    const r = await page.evaluate((T) => { __sky.paused = true; const W = __sky.world, C = W.city; C.t = T - 1 / 60; C.update(1 / 60, W.camera.getWorldPosition(W.camera.position.clone()));
      const m = new W.camera.matrixWorld.constructor(), p = W.camera.position.clone(), q = W.camera.quaternion.clone(), s = W.camera.position.clone(); C.flock.getMatrixAt(0, m); m.decompose(p, q, s);
      const cam = W.camera.clone(); cam.fov = 30; cam.aspect = 800 / 450; cam.position.set(p.x - 14, p.y + 4, p.z + 40); cam.lookAt(p.x - 12, p.y, p.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      W.renderer.render(W.scene, cam); const url = W.renderer.domElement.toDataURL('image/png'); return { url, lead: [p.x, p.y, p.z].map((v) => +v.toFixed(1)), t: C.t }; }, T);
    require('fs').writeFileSync(`${process.env.OUT || __dirname}/flock-${T}.png`, Buffer.from(r.url.split(',')[1], 'base64')); delete r.url; info.push(r); }
  console.log(JSON.stringify({ info, errs })); await b.close(); })();
