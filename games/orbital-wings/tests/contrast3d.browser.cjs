// 3D 版（通常画面）: 全 7 面で敵弾の中心と周囲の背景の明るさの比（WCAG のコントラスト比）を画面の画素から測る（2D 版 contrast2d と同じ測り方）
const { chromium } = require('playwright'); const route = require('./serve.cjs'); const path = require('path');
const DIST = process.env.DIST || path.join(__dirname, '../../../dist');
(async () => { const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] }); const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }); await route(ctx, DIST);
  const pg = await ctx.newPage(); pg.on('pageerror', (e) => console.log('ERR', e.message));
  await pg.goto('https://ow.test/3d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(1500); await pg.mouse.click(640, 360); await pg.waitForFunction(() => __ow.screen === 'title'); await pg.waitForTimeout(2000); if (process.env.SHOT) await pg.evaluate(() => { window.__SHOT = 1; }); await pg.evaluate(([s, n]) => { if (s) window.__STEP = +s; if (n) window.__N = +n; }, [process.env.STEP, process.env.N]);
  for (const st of (process.env.ST || '1,2,3,4,5,6,7').split(',').map(Number)) {
    const r = await pg.evaluate(async (st) => { const { botInput } = await import('/shared/bot.js'); __ow.startGame('practice', st, 'arcade'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
      const R = __ow.renderer, cv = R.renderer ? R.renderer.domElement : [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
      const off = document.createElement('canvas'), c2 = off.getContext('2d', { willReadFrequently: true }); const V = new R.camera.position.constructor();
      const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      const out = [], byKind = {}; let worst = null, frames = 0;
      // 実際の遊びと同じく 1 tick ごとに描く区間（測る直前の 40 tick）だけ効果を流す。それ以外は効果の出来事を捨てる（描かずに溜めると爆発の光が積み重なって画面が白く飛ぶため）
      const STEP = +(window.__STEP || 150), WARM = Math.min(40, STEP - 1); let vt = 1000;
      for (let n = 1; n <= +(window.__N || 9000) && !g.over; n++) { g.tick(botInput(g)); const ev = g.drainEvents(); vt += 1 / 60;
        if (n % STEP >= STEP - WARM) { __ow.handleEvents(ev); R.render(g, 1, vt); } else __ow.handleEvents(ev.filter((e) => e.t === 'music' || e.t === 'stageclear' || e.t === 'bossdown'));
        if (n % STEP || !g.ebullets.length) continue;
        if (R.shakeA !== undefined) R.shakeA = 0; if (R.fx) { R.fx.flashA = 0; R.fx.shakeA = 0; if (R.fx.shakeT !== undefined) R.fx.shakeT = 0; }
        R.render(g, 1, vt); const W = off.width = cv.width, H = off.height = cv.height; c2.drawImage(cv, 0, 0); const im = c2.getImageData(0, 0, W, H).data; frames++;
        const L = (x, y) => { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= W || y >= H) return -1; const i = (y * W + x) * 4; return 0.2126 * lin(im[i]) + 0.7152 * lin(im[i + 1]) + 0.0722 * lin(im[i + 2]); };
        const P = (x, y, z) => { V.set(x, y, z).project(R.camera); return [(V.x + 1) / 2 * W, (1 - V.y) / 2 * H]; };
        const HW = 16, HH = 9;
        for (const q of g.ebullets) { if (q.kind === 'beam' || q.x < g.camX + 0.6 || q.x > g.camX + 31.4 || q.y < 0.4 || q.y > 17.6) continue; /* 遊び場の外（3D では枠で切られて描かれない）の弾は除く */ const wx = q.x - g.camX - HW, wy = q.y - HH, wz = -(q.z || 0); const [sx, sy] = P(wx, wy, wz), [ex] = P(wx + (q.r || 0.25), wy, wz), rp = Math.max(2, Math.abs(ex - sx));
          if (sx < rp * 4 || sy < rp * 4 || sx > W - rp * 4 || sy > H - rp * 4) continue;
          if (g.ebullets.some((o) => o !== q && Math.abs(o.x - q.x) < q.r * 2.5 && Math.abs(o.y - q.y) < q.r * 2.5)) continue;
          let c = 0, dm = 9; const R1 = Math.ceil(rp * 1.4); for (let dy = -R1; dy <= R1; dy++) for (let dx = -R1; dx <= R1; dx++) { const d2 = dx * dx + dy * dy; if (d2 > R1 * R1) continue; const v = L(sx + dx, sy + dy); if (v < 0) continue; if (d2 <= rp * rp * 1.21 && v > c) c = v; if (v < dm) dm = v; }
          const ring = []; for (let a = 0; a < 32; a++) { const v = L(sx + Math.cos(a / 32 * 6.283) * rp * 3.4, sy + Math.sin(a / 32 * 6.283) * rp * 3.4); if (v >= 0) ring.push(v); } ring.sort((a, b) => a - b);
          const bg = ring[ring.length >> 1], crL = (c + 0.05) / (bg + 0.05), crD = (bg + 0.05) / (dm + 0.05), cr = Math.max(crL, crD), kind = q.kind || 'normal'; out.push(cr); (byKind[kind] || (byKind[kind] = [])).push(cr);
          if (!worst || cr < worst.cr) { worst = { cr: +cr.toFixed(2), c: +c.toFixed(3), dark: +dm.toFixed(3), bg: +bg.toFixed(3), n, kind, boss: !!g.boss, sx: sx | 0, sy: sy | 0, rp: +rp.toFixed(1) }; if (window.__SHOT) { c2.strokeStyle = '#00ff00'; c2.lineWidth = 2; c2.beginPath(); c2.arc(sx, sy, rp * 3.4, 0, 6.283); c2.stroke(); window.__shot = off.toDataURL('image/png'); c2.drawImage(cv, 0, 0); } } } }
      __ow.paused = false; out.sort((a, b) => a - b); const pc = (p) => out.length ? +out[Math.floor(out.length * p)].toFixed(2) : null;
      return { frames, n: out.length, min: pc(0), p05: pc(0.05), p50: pc(0.5), below3: out.filter((v) => v < 3).length, kinds: Object.fromEntries(Object.entries(byKind).map(([k, v]) => [k, [v.length, +Math.min(...v).toFixed(2)]])), worst }; }, st);
    console.log('stage', st, JSON.stringify(r)); if (process.env.SHOT) { const d = await pg.evaluate(() => window.__shot); if (d) require('fs').writeFileSync(path.join(process.env.SHOT, `c3d-${st}.png`), Buffer.from(d.split(',')[1], 'base64')); } }
  await b.close(); })();
