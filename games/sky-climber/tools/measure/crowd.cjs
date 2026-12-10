// 歩行者のすれ違い（横の間隔）・立ち止まり、2 人連れの並び方と話す向き（211 回目）を 60 秒数える
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 640, height: 480 } });
  await page.addInitScript(() => localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light', markers: false })));
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  await page.evaluate(() => { __sky.show('select'); __sky.startRun(0); });
  await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
  const r = await page.evaluate(() => { __sky.paused = true; const W = __sky.world, C = W.city; W.update = () => {}; const ps = C.peopleState, n = C.nPeople, cam = W.camera;
    let minPass = 9, overlaps = 0, passes = 0, stopFrames = 0, frames = 0, maxTurn = 0; const near = new Map();
    const pr = { n: 0, dx: 0, dzMin: 9, dzMax: 0, vDiff: 0, talkFrames: 0, frames: 0 }; for (let f = 0; f < 60 * 60; f++) { C.update(1 / 60, cam); frames++;
      for (let i = 0; i < n; i++) { const p = ps[i]; if (p.pairOf == null) continue; const L = ps[p.pairOf]; pr.frames++; pr.dx = Math.max(pr.dx, Math.abs(p.x - L.x)); const dz = Math.abs((p.z + (p.dz || 0)) - (L.z + (L.dz || 0))); pr.dzMin = Math.min(pr.dzMin, dz); pr.dzMax = Math.max(pr.dzMax, dz); pr.vDiff = Math.max(pr.vDiff, Math.abs(p.v * p.s - L.v * L.s)); if ((p.talkS || 0) > 0.5) pr.talkFrames++; }
      for (let i = 0; i < n; i++) { const p = ps[i]; if (p.s < 0.2) stopFrames++;
        for (let j = i + 1; j < n; j++) { const o = ps[j]; if (o.v * p.v > 0 || Math.abs(o.z - p.z) > 0.9) continue; const dx = Math.abs(o.x - p.x);
          if (dx < 0.4) { const d = Math.abs((o.z + (o.dz || 0)) - (p.z + (p.dz || 0))); const k = i + ',' + j; near.set(k, Math.min(near.get(k) ?? 9, d)); } } } }
    for (const d of near.values()) { passes++; minPass = Math.min(minPass, d); if (d < 0.45) overlaps++; }
    pr.n = ps.filter((p) => p.pairOf != null).length; return { pairs: { n: pr.n, maxDxCm: Math.round(pr.dx * 100), dzCm: [Math.round(pr.dzMin * 100), Math.round(pr.dzMax * 100)], maxSpeedDiff: +pr.vDiff.toFixed(3), talkShare: +(pr.talkFrames / Math.max(1, pr.frames)).toFixed(2) }, n, passes, overlapsUnder45cm: overlaps, minLateralCm: Math.round(minPass * 100), stoppedShare: +(stopFrames / frames / n).toFixed(3) }; });
  console.log(JSON.stringify(r)); await b.close(); })();
