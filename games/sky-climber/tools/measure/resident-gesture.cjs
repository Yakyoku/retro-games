// 住人のしぐさ: おやじ・おばちゃんを予告（lean）と窓を閉める（close）で撮る（2×2 の 4 コマ）
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 400, height: 360 } }); const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript(() => localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light', markers: false })));
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  await page.evaluate(() => { __sky.show('select'); __sky.startRun(0); });
  await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
  const shots = []; const info = [];
  for (const idx of [0, 1]) for (const mode of ['lean', 'close']) {
    const r = await page.evaluate(([idx, mode]) => { __sky.paused = true; const W = __sky.world, g = __sky.game; W.update = () => {}; W.updateFlatCamera = () => {};
      const w = g.b.windows.find((q) => q.y > 2 && Math.abs(q.x) < 3), T = W.camera.position.constructor, rm = W.residents[idx], c = 0.5;
      W.bv.updateSashes((i) => (g.b.windows[i] === w && mode === 'close' ? c : 0), true); W.residents.forEach((x) => (x.group.visible = false)); W.climber.group.visible = false; rm.group.visible = true;
      for (let i = 0; i < 100; i++) { const bot = w.y + 0.62 + (1 - c) * 1.4 + 0.02;
        if (mode === 'close') { rm.group.position.set(w.x, w.y + 0.42 + Math.max(0, 0.6 - c) * 0.65, -0.2); rm.update(1 / 60, 'close', c, { L: new T(w.x - 0.28, bot, -0.02), R: new T(w.x + 0.28, bot, -0.02) }); }
        else { rm.group.position.set(w.x, w.y + 0.62 - 0.25, 0.02); rm.update(1 / 60, 'lean', 0); } }
      W.camera.position.set(w.x + 0.5, w.y + 1.3, 2.3); W.camera.lookAt(w.x, w.y + 1.25, 0); W.camera.updateMatrixWorld(); W.renderer.render(W.scene, W.camera);
      return { kind: rm.kind, mode, gesture: rm.gesture, url: W.renderer.domElement.toDataURL('image/png') }; }, [idx, mode]);
    shots.push(r.url); delete r.url; info.push(r); }
  const fs = require('fs'); shots.forEach((u, i) => fs.writeFileSync(`${process.env.OUT || __dirname}/gesture-${i}.png`, Buffer.from(u.split(',')[1], 'base64')));
  console.log(JSON.stringify({ info, errs })); await b.close(); })();
