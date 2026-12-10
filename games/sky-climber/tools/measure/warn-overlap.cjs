// 予告音どうしの重なり: 自動で登らせ、鳴った予告音（opt.warn）の開始と長さをゲームの時間で記録し、
// 予告音が 2 つ以上・3 つ以上同時に鳴っている時間の割合と、0.3 秒以内に続けて始まった組を数える（190 回目）
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const out = {};
  for (const idx of (process.env.IDX || '1,2,3').split(',').map(Number)) {
    const page = await b.newPage({ viewport: { width: 320, height: 180 } });
    await page.addInitScript(() => { localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light' })); localStorage.setItem('skyclimber-yk.v1.progress', JSON.stringify({ cleared: { b1: true, b2: true, b3: true } })); });
    const o = await mount(page); await page.goto(o + '/index.html');
    await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
    await page.mouse.click(10, 10);
    await page.evaluate((i) => { __sky.show('select'); __sky.startRun(i); }, idx);
    await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
    out[idx] = await page.evaluate(async (VIEW) => {
      const { classicBot } = await import('./src/core/bot.js'); const g = __sky.game, bot = classicBot(g); __sky.onClear = () => {}; __sky.paused = true;
      const A = __sky.audio, W = __sky.world, dt = 1 / 60, log = []; const t0 = Date.now(); while (!A.ready && Date.now() - t0 < 20000) await new Promise((r) => setTimeout(r, 200));
      const orig = A.play.bind(A); const simLast = {}; let simT = 0; const realNow = () => simT;
      A.play = (n, opt = {}) => { if (!opt.warn) return null; const r = A.resolve(n, opt); if (!r.buf) return null; const key = (r.voice ? 'voice:' : 'sfx:') + r.key; const last = simLast[key];
        if (last != null && simT - last < (opt.minGap ?? 0.04)) return null; simLast[key] = simT; const e = { t: simT, n, d: r.buf.duration / ((r.rate || 1) * (opt.rate || 1)) };
        if (opt.pos && A.lpos) { const v = W.camera.position.clone().set(opt.pos.x, opt.pos.y, opt.pos.z).project(W.camera); e.ndc = v.x; let pan = null; const cp = A.ctx.createPanner.bind(A.ctx); const got = {}; A.ctx.createPanner = () => { pan = cp(); for (const k of ['X', 'Y', 'Z']) { const prm = pan['position' + k], f = prm.setValueAtTime.bind(prm); prm.setValueAtTime = (v, t) => { got[k] = v; return f(v, t); }; } return pan; }; orig(n, { ...opt, minGap: 0 }); A.ctx.createPanner = cp; if (pan) { const px = got.X - A.lpos.x, pz = got.Z - A.lpos.z; e.az = Math.atan2(px, -pz); e.dist = Math.hypot(px, got.Y - A.lpos.y, pz); e.dist0 = Math.hypot(opt.pos.x - A.lpos.x, opt.pos.y - A.lpos.y, opt.pos.z - A.lpos.z); } }
        log.push(e); return null; };
      let k = 0; while (g.state !== 'clear' && k++ < 60 * 240) { g.step({ classic: bot() }); __sky.handleEvents(g.takeEvents()); g.run.lives = 9; simT += dt; const pose = __sky.capture(g); W.update(dt, g, { mode: 'flat', noPip: true, interp: pose, sinceHit: 9, idle: 0, markers: [] }); W.updateFlatCamera(dt, pose.body, {}); A.setListener({ x: pose.body.x, y: pose.body.y + 0.3, z: 1.6 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 }, VIEW ? { x: pose.body.x, y: W.camera.position.y, z: W.camera.position.z } : null); }
      const T = simT; let two = 0, three = 0; const step = 0.01;
      for (let t = 0; t < T; t += step) { let c = 0; for (const e of log) if (t >= e.t && t < e.t + e.d) c++; if (c >= 2) two += step; if (c >= 3) three += step; }
      let close = 0; const pairs = {}; const s = log.slice().sort((a, b) => a.t - b.t); for (let i = 1; i < s.length; i++) if (s[i].t - s[i - 1].t < 0.3) { close++; const kk = [s[i - 1].n, s[i].n].sort().join('+'); pairs[kk] = (pairs[kk] || 0) + 1; }
      const sp = log.filter((e) => e.ndc != null && Math.abs(e.ndc) <= 1.2); const side = sp.filter((e) => Math.abs(e.ndc) > 0.15); const mism = side.filter((e) => Math.sign(e.ndc) !== Math.sign(e.az) && Math.abs(e.az) > 0.05).length;
      const tn = Math.tan(31 * Math.PI / 180) * W.camera.aspect, ratio = side.filter((e) => e.az != null).map((e) => e.az / Math.atan(e.ndc * tn)).sort((a, b) => a - b);
      const center = sp.filter((e) => Math.abs(e.ndc) <= 0.15).map((e) => Math.abs(e.az) * 180 / Math.PI).sort((a, b) => a - b);
      const distErr = Math.max(0, ...sp.filter((e) => e.dist != null && !isNaN(e.dist)).map((e) => Math.abs(e.dist - e.dist0))); const pan = { distErr: +distErr.toFixed(4), onScreen: sp.length, sideCount: side.length, sideMismatch: mism, centerAzP50deg: center.length ? +center[center.length >> 1].toFixed(1) : null, azToScreenP50: ratio.length ? +ratio[ratio.length >> 1].toFixed(2) : null, azToScreenMin: ratio.length ? +ratio[0].toFixed(2) : null, azToScreenMax: ratio.length ? +ratio[ratio.length - 1].toFixed(2) : null, centerAzMaxDeg: center.length ? +center[center.length - 1].toFixed(1) : null };
      const by = {}; for (const e of log) by[e.n] = (by[e.n] || 0) + 1;
      return { ready: A.ready, modern: !!A.modern, sec: +T.toFixed(1), warns: log.length, perMin: +(log.length / T * 60).toFixed(1), over2pct: +(two / T * 100).toFixed(1), over3pct: +(three / T * 100).toFixed(2), closePairs: close, pairs, pan, by, dur: Object.fromEntries(log.map((e) => [e.n, +e.d.toFixed(2)])) };
    }, process.env.VIEW !== '0');
    await page.close(); }
  console.log(JSON.stringify(out)); await b.close(); })();
