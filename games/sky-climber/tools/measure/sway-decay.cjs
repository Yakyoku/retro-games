// 揺れ物の減衰: 主人公を一定の速さで動かしてから急に止め、チョークバッグ・はちまきの端が止まるまでの時間を測る
// 217 回目: クイックドロー（上の節 qdA・qdZ、下の節 qd2Z）を追加
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 480, height: 270 } });
  await page.addInitScript(() => { localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light' })); });
  const o = await mount(page); await page.goto(o + '/index.html');
  await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  await page.evaluate(() => { __sky.show('select'); __sky.startRun(0); });
  await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
  const r = await page.evaluate(async () => { __sky.paused = true; const C = __sky.world.climber, B = C.B; let last = null; const orig = C.update.bind(C); C.update = (dt, st) => { last = st; return orig(dt, st); };
    while (!last) await new Promise((r) => setTimeout(r, 50)); C.update = orig;
    const base = JSON.parse(JSON.stringify({ body: last.body, hands: last.hands })), dt = 1 / 60;
    const test = (vx, vy) => { const rec = []; const st = { ...last, wind: 1e-9, expr: 'calm', look: null, mode: 'climb' };
      for (let i = 0; i < 300; i++) { const moving = i < 90, k = Math.min(i, 90) * dt; const off = (o) => ({ ...o, x: o.x + vx * k, y: o.y + vy * k });
        st.body = { ...base.body, ...off(base.body) }; st.hands = { L: off(base.hands.L), R: off(base.hands.R) }; if (st.feet) st.feet = undefined;
        orig(dt, st); const tl = C.tails[0]; rec.push({ moving, bag: [B.bag.rotation.x, B.bag.rotation.z], tail: [tl.t.rotation.x, tl.t.rotation.z, tl.j.rotation.x], qd: C.qd ? [C.qd[1].p1.rotation.x, C.qd[1].p1.rotation.z, C.qd[1].p2.rotation.z] : [0, 0, 0] }); }
      const after = rec.slice(90), fin = after[after.length - 1], res = {};
      const chan = { bagX: (r) => r.bag[0], bagZ: (r) => r.bag[1], tailA: (r) => r.tail[0], tailZ: (r) => r.tail[1], tailB: (r) => r.tail[2], qdA: (r) => r.qd[0], qdZ: (r) => r.qd[1], qd2Z: (r) => r.qd[2] };
      for (const [n, f] of Object.entries(chan)) { const dev = after.map((r) => f(r) - f(fin)); const peak = Math.max(...dev.map(Math.abs)); const atStop = Math.abs(f(rec[89]) - f(fin));
        let settle = 0; for (let i = 0; i < dev.length; i++) if (Math.abs(dev[i]) > Math.max(0.1 * peak, 0.005)) settle = (i + 1) * dt;
        let swings = 0; for (let i = 1; i < dev.length; i++) if (Math.sign(dev[i]) !== Math.sign(dev[i - 1]) && Math.abs(dev[i]) > 0.005) swings++;
        res[n] = { deg: +(peak * 57.3).toFixed(1), settleS: +settle.toFixed(2), swings }; }
      return res; };
    return { up: test(0, 0.6), side: test(0.6, 0) }; });
  console.log(JSON.stringify(r)); await b.close(); })();
