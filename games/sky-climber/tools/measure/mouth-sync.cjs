// 掛け声の音量の包絡と口の開き（jaw）の相関。声ごとに、包絡に合わせる新方式と従来の開閉（sin）を比べる
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 640, height: 480 } });
  await page.addInitScript(() => localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light', markers: false })));
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  const r = await page.evaluate(async () => { const A = __sky.audio; await A.unlock(); const t0 = performance.now(); while (!A.modernReady && performance.now() - t0 < 120000) await new Promise((r) => setTimeout(r, 500));
    const C = __sky.world.climber, E = C.expr, dt = 1 / 60, out = {};
    const corr = (a, b) => { const n = Math.min(a.length, b.length); let ma = 0, mb = 0; for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n; let sab = 0, sa = 0, sb = 0; for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; } return sab / Math.sqrt(sa * sb + 1e-12); };
    for (const k of ['yoisho', 'itte', 'are', 'ganbare', 'yatta', 'wa']) { const it = A.play(k, { gain: 0.001 }); if (!it || !it.env) { out[k] = 'no env'; continue; }
      const env = it.env, run = (useEnv) => { E.env = null; E.talk = 0; for (let i = 0; i < 60; i++) E.update(dt, {}, C.face); E.say(env.length / 60, useEnv ? env : null, 1); const jaw = []; for (let i = 0; i < env.length; i++) { E.update(dt, {}, C.face); jaw.push(E.sp.jaw.x); } return jaw; };
      const best = (jaw) => { let bc = -2, bl = 0; for (let l = 0; l <= 4; l++) { const c = corr(env.slice(0, env.length - l), jaw.slice(l)); if (c > bc) { bc = c; bl = l; } } return { r: +bc.toFixed(2), lagTicks: bl }; };
      const jn = run(true), jo = run(false);
      out[k] = { frames: env.length, envelope: best(jn), old: best(jo), jawMaxAtLoud: +Math.max(...jn).toFixed(2), jawAtQuiet: +Math.min(...jn.slice(3)).toFixed(2) }; }
    return out; });
  console.log(JSON.stringify(r)); await b.close(); })();
