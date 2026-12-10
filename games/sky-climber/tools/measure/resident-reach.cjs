// 窓を閉める住人の手と、ガラス戸の下の桟の距離: 住人を 1 人だけ窓の奥に置き、閉まり具合 k を 0→1 へ 3 秒かけて動かしながら、
// 桟をつかむ手（両手・おばちゃんは右手だけ）と桟（窓棒を使う間は棒の持ち手）の距離を 0.1 刻みで記録する。棒の先と桟の距離・棒の先の 1 tick の最大移動も（world.js の useRes と同じ位置の式）
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 360, height: 360 } });
  await page.addInitScript(() => { localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light', markers: false })); });
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  await page.evaluate(() => { __sky.show('select'); __sky.startRun(0); });
  await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
  const r = await page.evaluate(async () => { const THREE = await import('three'); const { WIN } = await import('./src/core/stages.js'); __sky.paused = true;
    const W = __sky.world, out = {}, shots = []; const pops = {}; const g = __sky.game, wi = g.b.windows.findIndex((w) => w.y > 4 && Math.abs(w.x) < 2), WW = g.b.windows[wi];
    for (const rm of W.residents.slice(0, 2)) { const rows = [];
      for (let n = 0, k = 0; n <= 180; n++, k = n / 180) { const wx = WW.x, fy = WW.y, bot = fy + WIN.y0 + (1 - k) * (WIN.y1 - WIN.y0 - 0.08) + 0.02;
        const grip = { L: new THREE.Vector3(wx - 0.28, bot, -0.02), R: new THREE.Vector3(wx + 0.28, bot, -0.02) };
        rm.group.visible = true; rm.group.position.set(wx, fy + WIN.y0 - 0.2 + Math.max(0, 0.6 - k) * 0.65, -0.2); rm.group.rotation.y = 0; rm.update(1 / 60, 'close', k, grip); rm.group.updateMatrixWorld(true);
        { const P = (pops[rm.kind] ||= { prev: null, maxStep: 0, visTicks: 0 }), tp = rm.poleTipNow; if (tp) { P.visTicks++; if (P.prev) P.maxStep = Math.max(P.maxStep, tp.distanceTo(P.prev)); P.prev = tp.clone(); } else P.prev = null; }
        if (rm.kind === 'oyaji' && [18, 54, 108].includes(n)) { W.bv.updateSashes((j) => (j === wi ? k : 0), true); const cam = new THREE.PerspectiveCamera(40, 1, 0.05, 50); cam.position.set(wx + 0.6, fy + 1.4, 2.4); cam.lookAt(wx, fy + 1.35, 0); W.renderer.render(W.scene, cam); shots.push(W.renderer.domElement.toDataURL('image/png')); }
        if (n % 18 === 0) { const d = {}; for (const S of ['L', 'R']) { if (rm.kind !== 'oyaji' && S === 'L') continue; const hb = rm.B['hand' + S]; const eg = (rm.effGrip && rm.effGrip[S]) || grip[S]; d[S] = +hb.getWorldPosition(new THREE.Vector3()).distanceTo(eg).toFixed(3); }
          rows.push({ k: +k.toFixed(1), d, pole: rm.poleOn, tipToRail: rm.poleOn ? +rm.poleTip.distanceTo(grip.R).toFixed(3) : null }); } }
      out[rm.kind] = rows; }
    for (const k in pops) delete pops[k].prev; out.poleTip = pops; out.shots = shots; return out; });
  (r.shots || []).forEach((u, i) => require('fs').writeFileSync(`${process.env.OUT || __dirname}/resreach-${i}.png`, Buffer.from(u.split(',')[1], 'base64'))); delete r.shots;
  console.log(JSON.stringify(r)); await b.close(); })();
