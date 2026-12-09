// 低スペック機の代わり: Chromium の CPU 制限（1・4・6 倍遅く）で第3ビルを自動操縦 15 秒ずつ遊び、fps・画質の自動切り替え・床に着いた足のずれを測る。
// 先に GAME=night-shaft VARIANT=2d node tools/build-game.js（リポジトリのルートで）。ローカルサーバーは立てない（Playwright の要求横取り）
const { chromium } = require('playwright');
const { serveDist } = require(require('path').join(__dirname, '..', 'pw-serve.cjs'));
(async () => { const b = await chromium.launch(); const out = {};
  for (const rate of (process.env.RATES || '1,4,6').split(',').map(Number)) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 }); const o = await serveDist(ctx, require('path').join(__dirname, '..', '..', '..', '..', 'dist')); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    const cdp = await ctx.newCDPSession(pg); await pg.goto(o + '/'); await pg.waitForTimeout(1500); await pg.mouse.click(5, 5);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    const r = await pg.evaluate(async (dur) => { const { Autopilot } = await import(location.origin + '/shared/core/autopilot.js');
      window.__ns.save.data.seenBrief = true; window.__ns.save.data.settings && (window.__ns.save.data.settings.quality = 'auto'); window.__ns.startRun(2, 'normal'); await new Promise(r => setTimeout(r, 300));
      const g = window.__ns.game; g.player.invuln = 1e9; g.opts.invincible = true; const bot = new Autopilot(g, { shoot: true }); const orig = g.step.bind(g); g.step = (dt) => orig(dt, bot.input());
      const R = window.__ns.R; const od = R.draw.bind(R); const rows = []; let lastT = performance.now(); const gt0 = g.time;
      R.draw = (gm, t, dt, op) => { od(gm, t, dt, op); const now = performance.now(); const A = R.anims.get('p'); const p = g.player; if (A && A.lastPose) { const f = Math.sign(A.faceV || 1) * Math.max(0.22, Math.abs(A.faceV || 1)); rows.push({ w: now - lastT, y: p.y, st: p.state, feet: A.lastPose.legs.map((L) => [p.x + f * (L.heel[0] + L.toe[0]) / 2, Math.min(L.heel[1], L.toe[1])]) }); } lastT = now; };
      window.__ns.resetFrames(); const w0 = performance.now(); window.__tierAt = []; let lt = window.__ns.autoTier; const iv = setInterval(() => { const a = window.__ns.autoTier; if (a !== lt) { window.__tierAt.push([a, +((performance.now() - w0) / 1000).toFixed(1)]); lt = a; } }, 100); await new Promise(r => setTimeout(r, dur)); const wall = (performance.now() - w0) / 1000;
      let slip = 0, n = 0; for (let i = 1; i < rows.length; i++) { const a = rows[i - 1], c = rows[i]; if (a.st !== 'play' || c.st !== 'play' || Math.abs(a.y - c.y) > 1e-4) continue; c.feet.forEach((F, j) => { const q = a.feet[j]; if (F[1] < 0.003 && q[1] < 0.003) { n++; slip = Math.max(slip, Math.abs(F[0] - q[0])); } }); }
      const ws = rows.map((r) => r.w).sort((x, y) => x - y); const q = (k) => ws[Math.floor(ws.length * k)] || 0;
      return { frames: rows.length, fpsMedian: +(1000 / q(0.5)).toFixed(1), frameMsP95: +q(0.95).toFixed(1), drawMs: window.__ns.frameStats(), autoTier: window.__ns.autoTier, lowFx: !!R.lowFx, gameSecPerWallSec: +((g.time - gt0) / wall).toFixed(2), plantedFootFrames: n, plantedFootSlipMaxCm: +(slip * 100).toFixed(2), tierAt: window.__tierAt }; }, 15000);
    out['x' + rate] = { ...r, errors: errs.length }; await ctx.close(); }
  console.log(JSON.stringify(out, null, 1)); await b.close(); })();
