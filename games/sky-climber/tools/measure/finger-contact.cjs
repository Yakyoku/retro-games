// 指先と保持点の表面の距離: 自動で登り、つかんで 6 tick 以上たった手について 6 tick ごとに、
// 4 本の指先（第 3 関節の先）から建物の面まで 26 方向へ光線を出して最も近い面の距離を測る。めり込み（裏面に先に当たる）も数える
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
const ST = +(process.env.STAGE || 0);
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 360, height: 360 } });
  await page.addInitScript(() => { localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light', markers: false })); localStorage.setItem('skyclimber-yk.v1.progress', JSON.stringify({ cleared: { b1: true, b2: true, b3: true } })); });
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  await page.evaluate((st) => { __sky.show('select'); __sky.startRun(st); }, ST);
  await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
  const r = await page.evaluate(async (SHOT) => {
    const THREE = await import('three'); const { classicBot } = await import('./src/core/bot.js'); const g = __sky.game, bot = classicBot(g); __sky.onClear = () => {}; __sky.paused = true;
    const W = __sky.world, C = W.climber, B = C.B, dt = 1 / 60; let bld = null; W.scene.traverse((x) => { if (x.name === 'building' && !bld) bld = x; });
    const dirs = []; for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) dirs.push(new THREE.Vector3(x, y, z).normalize());
    const shots = {}; const rc = new THREE.Raycaster(); rc.far = 0.3; const since = { L: 0, R: 0 }, out = [], names = ['index', 'middle', 'ring', 'pinky'];
    const tip = (n, S) => { const GB = C.gloves[S].bones, a = GB[n + '2'], c = GB[n + '3']; if (!a || !c) return null; const pa = a.getWorldPosition(new THREE.Vector3()), pc = c.getWorldPosition(new THREE.Vector3()); return pc.clone().add(pc.clone().sub(pa).multiplyScalar(0.9)); };
    const keys = Object.keys(C.gloves.L.bones);
    for (let n = 0; n < 60 * 50 && g.state !== 'clear'; n++) { g.step({ classic: bot() }); const ev = g.takeEvents(); __sky.handleEvents(ev); g.run.lives = 9;
      const pose = __sky.capture(g); W.update(dt, g, { mode: 'flat', noPip: true, interp: pose, sinceHit: 9, idle: 0, markers: [] }); W.updateFlatCamera(dt, pose.body, {});
      for (const S of ['L', 'R']) { since[S] = g.climber.hands[S].hold != null ? since[S] + 1 : 0; }
      if (n % 6) continue; W.scene.updateMatrixWorld(true);
      for (const S of ['L', 'R']) { if (since[S] < 6) continue; const h = pose.hands[S], ho = g.b.holds ? g.b.holds[g.climber.hands[S].hold] : null; h.kind = ho ? ho.kind : '';
        for (const f of names) { const p = tip(f, S); if (!p) continue; let best = 1, back = false;
          for (const d of dirs) { rc.set(p, d); const hit = rc.intersectObject(bld, true)[0]; if (hit && hit.distance < best) { best = hit.distance; back = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).dot(d) > 0 : false; } }
          if (SHOT && !shots[h.kind] && f === 'middle' && Object.keys(shots).length < 4) { const cam = new THREE.PerspectiveCamera(35, 1, 0.01, 10); cam.position.set(h.x + (S==='L'?-0.35:0.35), h.y + 0.15, 0.45); cam.lookAt(h.x, h.y - 0.03, 0.05); W.renderer.render(W.scene, cam); shots[h.kind] = W.renderer.domElement.toDataURL('image/png'); }
          out.push({ S, f, d: best, back, o: [p.x - h.x, p.y - h.y, p.z], hp: Math.hypot(p.x - h.x, p.y - h.y), kind: h.kind || '' }); } } }
    const q = (a, k) => { const v = a.slice().sort((x, y) => x - y); return v.length ? +v[Math.min(v.length - 1, Math.floor(v.length * k))].toFixed(4) : null; };
    const ds = out.map((x) => x.d), hp = out.map((x) => x.hp);
    const offs = {}; for (const [k, v] of (W.gripCache || new Map())) { const ho = g.b.holds[+k.slice(1)]; (offs[ho.kind] ||= []).push(v); } const offByKind = Object.fromEntries(Object.entries(offs).map(([k, a]) => [k, ['x', 'y', 'z'].map((c) => q(a.map((v) => v[c]), 0.5)).concat([a.length, a.filter((v) => v.length() === 0).length])]));
    return { shots, offByKind, keys, n: out.length, surf: { p50: q(ds, 0.5), p95: q(ds, 0.95), max: q(ds, 1), over1cm: ds.filter((d) => d > 0.01).length, inside: out.filter((x) => x.back).length }, toHold: { p50: q(hp, 0.5), p95: q(hp, 0.95) },
      byKind: Object.fromEntries([...new Set(out.map((x) => x.kind))].map((k) => [k, q(out.filter((x) => x.kind === k).map((x) => x.d), 0.5)])), tipOff: Object.fromEntries(['L', 'R'].map((S) => [S, [0, 1, 2].map((k) => q(out.filter((x) => x.S === S && x.f === 'middle').map((x) => x.o[k]), 0.5))])), byFinger: Object.fromEntries(names.map((f) => [f, q(out.filter((x) => x.f === f).map((x) => x.d), 0.5)])) };
  }, !!process.env.SHOT);
  if (r.shots) { for (const [k, u] of Object.entries(r.shots)) require('fs').writeFileSync((process.env.OUT || __dirname) + '/finger-' + k + '.png', Buffer.from(u.split(',')[1], 'base64')); } delete r.shots;
  console.log(JSON.stringify(r)); await b.close(); })();
