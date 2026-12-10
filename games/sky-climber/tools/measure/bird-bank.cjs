// 近くのカモメの曲がり方（向き・傾き・翼の先）と、上下の速さと滑空の関係（207 回目: glideWhenUp / glideWhenDown）
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 640, height: 480 } });
  await page.addInitScript(() => localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light', markers: false })));
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  await page.evaluate(() => { __sky.show('select'); __sky.startRun(0); });
  await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
  const r = await page.evaluate(async () => { const g = __sky.game, W = __sky.world, hz = g.hz, b = g.b; hz.birdT = 999;
    const P = g.climber.body; const bd = { id: 999, dir: 1, x: -(b.halfW + 2.9), y: P.y + 0.5, z: 0.42, phase: 'fly', t: 0, flap: 0 };
    hz.birds.length = 0; hz.birds.push(bd);
    const bm = W.birds[0], T = bm.group.position.constructor, rows = [];
    const tips = () => { const o = {}; bm.group.updateMatrixWorld(true); for (const S of ['L', 'R']) { const bn = Object.keys(bm.B).filter((k) => k.includes('wing') && k.endsWith(S)).sort().pop(); o[S] = bn ? bm.B[bn].getWorldPosition(new T()) : null; } return o; };
    for (let i = 0; i < 160 && hz.birds.includes(bd); i++) { await new Promise((res) => requestAnimationFrame(res)); hz.birdT = 999; { const yN = bm.group.position.y; bm.vyB = bm.yB != null ? (bm.vyB || 0) * 0.8 + (yN - bm.yB) * 60 * 0.2 : 0; bm.yB = yN; }
      { const t = tips(); rows.push({ x: +bm.group.position.x.toFixed(2), z: +bm.group.position.z.toFixed(2), yawDeg: +(bm.yaw0 * 57.3).toFixed(0), yr: +(bm.yawRate||0).toFixed(2), bankDeg: +(bm.bank * 57.3).toFixed(0), tipDy: t.L && t.R ? +(t.L.y - t.R.y).toFixed(2) : null, tipLz: t.L ? +t.L.z.toFixed(2) : null, tipRz: t.R ? +t.R.z.toFixed(2) : null, vy: +(bm.vyB || 0).toFixed(2), glide: +bm.glide.x.toFixed(2) }); } }
    const up = rows.filter((r) => r.vy > 0.15), dn = rows.filter((r) => r.vy < -0.2), avg = (a) => a.length ? +(a.reduce((s, r) => s + r.glide, 0) / a.length).toFixed(2) : null;
    return { glideWhenUp: avg(up), glideWhenDown: avg(dn), nUp: up.length, nDown: dn.length, px: P.x, wings: Object.keys(bm.B).filter((k) => k.includes('wing')), rows: rows.filter((_, i) => i % 5 === 0) }; });
  console.log(JSON.stringify(r)); await b.close(); })();
