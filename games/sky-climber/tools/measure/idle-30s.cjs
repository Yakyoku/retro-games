// 30 秒放置: 自動で少し登ってから入力をやめ、待機中の動き（見回し・休む足・呼吸・まばたき）の種類と間隔を数え、途中を 4 コマ撮る
// IDLE_S=70 で長い放置（12 秒からの腕を振ってほぐす動き（202 回目）、20 秒からのあくびの回数・間隔・口の開きを数え、あくびの最中を 1 コマ撮る＝201 回目）
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 480, height: 360 } });
  await page.addInitScript(() => { localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light' })); localStorage.setItem('skyclimber-yk.v1.progress', JSON.stringify({ cleared: { b1: true, b2: true, b3: true } })); });
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  await page.evaluate(() => { __sky.show('select'); __sky.startRun(0); });
  await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
  const r = await page.evaluate(async (IDLE_S) => {
    const { classicBot } = await import('./src/core/bot.js'); const g = __sky.game, bot = classicBot(g); __sky.onClear = () => {}; __sky.paused = true;
    const W = __sky.world, C = W.climber, B = C.B, dt = 1 / 60, ev = [], shots = []; const IDLE_N = Math.round((IDLE_S || 30) * 60); let yawnOn = false, yawnShot = false, shakeOn = false, shakeShot = false, shakeHand = 0, handStep = 0, prevHand = null, jawMax = 0; let idle = 0, n = 0, lastLook = null, lastRest = null, breathPk = 0, prevCh = 0, prevD = 0;
    const upd = () => { const pose = __sky.capture(g); W.update(dt, g, { mode: 'flat', noPip: true, interp: pose, sinceHit: 9, idle, markers: [] }); W.updateFlatCamera(dt, pose.body, {}); };
    for (; n < 600; n++) { g.step({ classic: bot() }); __sky.handleEvents(g.takeEvents()); g.run.lives = 9; upd(); }
    for (let k = 0; k < 600 && (g.climber.heldCount() < 2 || g.climber.hands.L.reach || g.climber.hands.R.reach); k++) { g.step({ classic: bot() }); __sky.handleEvents(g.takeEvents()); upd(); }
    const startY = g.climber.body.y;
    for (let i = 0; i < IDLE_N; i++) { g.step({ classic: {} }); __sky.handleEvents(g.takeEvents()); idle += dt; upd(); const t = +(i * dt).toFixed(2);
      if (C.idleLook !== lastLook) { ev.push([t, 'look', C.idleLook ? 'away' : 'front']); lastLook = C.idleLook; }
      { const y = (C.yawnE || 0) > 0.05; if (y !== yawnOn) { ev.push([t, 'yawn', y ? 'start' : 'end']); yawnOn = y; } jawMax = Math.max(jawMax, C.expr.sp.jaw.x * (y ? 1 : 0));
        if (y && !yawnShot && C.yawnE > 0.99) { yawnShot = true; W.renderer.render(W.scene, W.camera); shots.push(W.renderer.domElement.toDataURL('image/png'));
          /* 顔は壁の側からしか見えないので、頭の横（少し壁の側）から 1 コマ撮る */ const cam = new W.camera.constructor(50, W.camera.aspect, 0.01, 50), hp = B.head.getWorldPosition(new (B.head.position.constructor)()); cam.position.set(hp.x + 0.42, hp.y + 0.1, Math.max(0.1, hp.z - 0.16)); cam.lookAt(hp.x, hp.y + 0.06, hp.z); cam.updateMatrixWorld(); W.renderer.render(W.scene, cam); shots.push(W.renderer.domElement.toDataURL('image/png')); } }
      { const y = (C.shakeK || 0) > 0.05; if (y !== shakeOn) { ev.push([t, 'shake', y ? 'start:' + C.shakeS : 'end']); shakeOn = y; }
        { const hp2 = B['hand' + (C.shakeS || 'L')].getWorldPosition(new (B.head.position.constructor)()); if (y && prevHand) handStep = Math.max(handStep, hp2.distanceTo(prevHand)); prevHand = y ? hp2 : null; }
        if (y && C.shakeK > 0.99) { const hp = B['hand' + C.shakeS].getWorldPosition(new (B.head.position.constructor)()); shakeHand = Math.max(shakeHand, g.climber.body.y - hp.y); }
        if (y && !shakeShot && C.shakeP > 1.4) { shakeShot = true; W.renderer.render(W.scene, W.camera); shots.push(W.renderer.domElement.toDataURL('image/png')); } }
      if ((C.restS || null) !== lastRest) { ev.push([t, 'restFoot', C.restS || 'none']); lastRest = C.restS || null; }
      const ch = B.chest.scale.z, d = ch - prevCh; if (prevD > 0 && d <= 0) breathPk++; prevD = d; prevCh = ch;
      if (IDLE_N <= 1800 && [300, 700, 1100, 1500].includes(i)) { W.renderer.render(W.scene, W.camera); shots.push(W.renderer.domElement.toDataURL('image/png')); } }
    const kinds = {}; for (const e of ev) kinds[e[1] + ':' + e[2]] = (kinds[e[1] + ':' + e[2]] || 0) + 1;
    const looks = ev.filter((e) => e[1] === 'look').map((e) => e[0]), gaps = looks.slice(1).map((t, i) => +(t - looks[i]).toFixed(2));
    const ys = ev.filter((e) => e[1] === 'yawn' && e[2] === 'start').map((e) => e[0]);
    const ss = ev.filter((e) => e[1] === 'shake' && String(e[2]).startsWith('start')).map((e) => [e[0], e[2]]);
    return { shake: { n: ss.length, starts: ss, handBelowBodyM: +shakeHand.toFixed(2), handStepMaxCm: +(handStep * 100).toFixed(1) }, yawn: { n: ys.length, first: ys[0] ?? null, gaps: ys.slice(1).map((t, i) => +(t - ys[i]).toFixed(1)), jawMax: +jawMax.toFixed(2) }, held: g.climber.heldCount(), movedM: +(g.climber.body.y - startY).toFixed(3), kinds, lookGap: { min: Math.min(...gaps), max: Math.max(...gaps) }, breathPerMin: +(breathPk / (IDLE_N * dt) * 60).toFixed(0), events: ev.slice(0, 30), shots };
  }, Number(process.env.IDLE_S || 30));
  const fs = require('fs'); r.shots.forEach((u, i) => fs.writeFileSync(`${process.env.OUT || __dirname}/idle-${i}.png`, Buffer.from(u.split(',')[1], 'base64'))); delete r.shots;
  console.log(JSON.stringify(r)); await b.close(); })();
