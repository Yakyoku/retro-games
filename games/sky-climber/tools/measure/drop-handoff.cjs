// 落とす人の手と落下物の受け渡し: 自動で登り、落下物ごとに「予告のあいだ物と住人の手（近い方）の距離」と
// 「手を離す瞬間（予告→落下の切り替え）に物が 1 tick で跳ぶ量」を記録する
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
const ST = +(process.env.STAGE || 0);
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 360, height: 360 } });
  await page.addInitScript(() => { localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light', markers: false })); localStorage.setItem('skyclimber-yk.v1.progress', JSON.stringify({ cleared: { b1: true, b2: true, b3: true } })); });
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  await page.evaluate((st) => { __sky.show('select'); __sky.startRun(st); }, ST);
  await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
  const r = await page.evaluate(async () => {
    const THREE = await import('three'); const { classicBot } = await import('./src/core/bot.js'); const { WIN } = await import('./src/core/stages.js'); const outside = [], whoOut = {}; const g = __sky.game, bot = classicBot(g); __sky.onClear = () => {}; __sky.paused = true;
    const W = __sky.world, dt = 1 / 60, rec = new Map(), shots = [], wp = (o) => o.getWorldPosition(new THREE.Vector3());
    for (let n = 0; n < 60 * 60 && g.state !== 'clear'; n++) { g.step({ classic: bot() }); const ev = g.takeEvents(); __sky.handleEvents(ev); g.run.lives = 9;
      const pose = __sky.capture(g); W.update(dt, g, { mode: 'flat', noPip: true, interp: pose, sinceHit: 9, idle: 0, markers: [] }); W.updateFlatCamera(dt, pose.body, {});
      for (const it of g.hz.items) { const m = W.items.get(it.id); if (!m) continue; const R = rec.get(it.id) || { warn: [], jump: null, prev: null, prevPhase: null }; rec.set(it.id, R);
        const p = m.getWorldPosition(new THREE.Vector3());
        if (it.phase === 'warn') { let best = 9; for (const rm of W.residents) if (rm.group.visible) for (const S of ['L', 'R']) best = Math.min(best, wp(rm.B['hand' + S]).distanceTo(p)); R.warn.push(best); { const w = g.b.windows[it.win], sill = w.y + WIN.y0 - 0.0625; /* 窓台（building.js: 高さ 6.5cm・中心 y0−0.03）の下面。窓台の中は見えない */ for (const rm of W.residents) if (rm.group.visible && Math.abs(rm.group.position.x - w.x) < 0.5 && Math.abs(rm.group.position.y - sill) < 0.5) { let lo = 0, who = ''; rm.group.updateMatrixWorld(true); rm.group.traverse((o) => { if (!o.isMesh || !o.visible || !o.geometry?.attributes?.position) return; const a = o.geometry.attributes.position, v = new THREE.Vector3(); for (let j = 0; j < a.count; j += 7) { v.fromBufferAttribute(a, j); if (o.isSkinnedMesh) { o.applyBoneTransform(j, v); if (v.lengthSq() < 1e-10) continue; } v.applyMatrix4(o.matrixWorld); if (v.z > 0 && v.y < sill) if (sill - v.y > lo) { lo = sill - v.y; who = o.geometry.type; } } }); outside.push(lo); if (lo > 0.02) whoOut[who] = (whoOut[who] || 0) + 1; } } if (shots.length < 3 && rec.size === 1 && [0.9, 0.25, 0.03].some((v) => Math.abs(it.t - v) < 0.009)) { const cam = new THREE.PerspectiveCamera(40, 1, 0.05, 50); cam.position.set(p.x + 0.9, p.y + 0.2, 2.2); cam.lookAt(p.x, p.y - 0.1, 0); W.renderer.render(W.scene, cam); shots.push(W.renderer.domElement.toDataURL('image/png')); } }
        if (R.prevPhase === 'warn' && it.phase === 'fall') R.jump = +p.distanceTo(R.prev).toFixed(3);
        R.prev = p; R.prevPhase = it.phase; } }
    const all = [...rec.values()].filter((x) => x.warn.length), q = (a, k) => { const v = a.slice().sort((x, y) => x - y); return v.length ? +v[Math.min(v.length - 1, Math.floor(v.length * k))].toFixed(3) : null; };
    const hand = all.map((x) => q(x.warn, 0.5)), last = all.map((x) => +x.warn[x.warn.length - 1].toFixed(3)), jumps = all.map((x) => x.jump).filter((x) => x != null);
    return { shots, belowSillOutP50: q(outside, 0.5), belowSillOutMax: q(outside, 1), whoOut, drops: all.length, handToItemP50: q(hand, 0.5), handToItemMax: q(hand, 1), atReleaseP50: q(last, 0.5), atReleaseMax: q(last, 1), releaseJumpP50: q(jumps, 0.5), releaseJumpMax: q(jumps, 1) };
  });
  (r.shots || []).forEach((u, i) => require('fs').writeFileSync(`${process.env.OUT || __dirname}/drop-${i}.png`, Buffer.from(u.split(',')[1], 'base64'))); delete r.shots;
  console.log(JSON.stringify(r)); await b.close(); })();
