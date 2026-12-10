// 30 秒放置: 自動で少し登ってから入力をやめ、待機中の動き（見回し・休む足・呼吸・まばたき）の種類と間隔を数え、途中を 4 コマ撮る
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 480, height: 360 } });
  await page.addInitScript(() => { localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light' })); localStorage.setItem('skyclimber-yk.v1.progress', JSON.stringify({ cleared: { b1: true, b2: true, b3: true } })); });
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  await page.evaluate(() => { __sky.show('select'); __sky.startRun(0); });
  await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
  const r = await page.evaluate(async () => {
    const { classicBot } = await import('./src/core/bot.js'); const g = __sky.game, bot = classicBot(g); __sky.onClear = () => {}; __sky.paused = true;
    const W = __sky.world, C = W.climber, B = C.B, dt = 1 / 60, ev = [], shots = []; let idle = 0, n = 0, lastLook = null, lastRest = null, breathPk = 0, prevCh = 0, prevD = 0;
    const upd = () => { const pose = __sky.capture(g); W.update(dt, g, { mode: 'flat', noPip: true, interp: pose, sinceHit: 9, idle, markers: [] }); W.updateFlatCamera(dt, pose.body, {}); };
    for (; n < 600; n++) { g.step({ classic: bot() }); __sky.handleEvents(g.takeEvents()); g.run.lives = 9; upd(); }
    for (let k = 0; k < 600 && (g.climber.heldCount() < 2 || g.climber.hands.L.reach || g.climber.hands.R.reach); k++) { g.step({ classic: bot() }); __sky.handleEvents(g.takeEvents()); upd(); }
    const startY = g.climber.body.y;
    for (let i = 0; i < 1800; i++) { g.step({ classic: {} }); __sky.handleEvents(g.takeEvents()); idle += dt; upd(); const t = +(i * dt).toFixed(2);
      if (C.idleLook !== lastLook) { ev.push([t, 'look', C.idleLook ? 'away' : 'front']); lastLook = C.idleLook; }
      if ((C.restS || null) !== lastRest) { ev.push([t, 'restFoot', C.restS || 'none']); lastRest = C.restS || null; }
      const ch = B.chest.scale.z, d = ch - prevCh; if (prevD > 0 && d <= 0) breathPk++; prevD = d; prevCh = ch;
      if ([300, 700, 1100, 1500].includes(i)) { W.renderer.render(W.scene, W.camera); shots.push(W.renderer.domElement.toDataURL('image/png')); } }
    const kinds = {}; for (const e of ev) kinds[e[1] + ':' + e[2]] = (kinds[e[1] + ':' + e[2]] || 0) + 1;
    const looks = ev.filter((e) => e[1] === 'look').map((e) => e[0]), gaps = looks.slice(1).map((t, i) => +(t - looks[i]).toFixed(2));
    return { held: g.climber.heldCount(), movedM: +(g.climber.body.y - startY).toFixed(3), kinds, lookGap: { min: Math.min(...gaps), max: Math.max(...gaps) }, breathPerMin: +(breathPk * 2).toFixed(0), events: ev.slice(0, 30), shots };
  });
  const fs = require('fs'); r.shots.forEach((u, i) => fs.writeFileSync(`${process.env.OUT || __dirname}/idle-${i}.png`, Buffer.from(u.split(',')[1], 'base64'))); delete r.shots;
  console.log(JSON.stringify(r)); await b.close(); })();
