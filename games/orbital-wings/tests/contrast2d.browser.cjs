// 2D 版: 全 7 面で敵弾の中心と周囲の背景の明るさの比（WCAG のコントラスト比）を画面の画素から測る
const { chromium } = require('playwright'); const route = require('./serve.cjs'); const path = require('path');
const DIST = process.env.DIST || path.join(__dirname, '../../../dist');
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }); await route(ctx, DIST);
  const pg = await ctx.newPage(); pg.on('pageerror', (e) => console.log('ERR', e.message));
  await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(640, 360); await pg.waitForFunction(() => __ow.screen === 'title' && __ow.demo); await pg.waitForTimeout(1000);
  for (const st of [1, 2, 3, 4, 5, 6, 7]) {
    const r = await pg.evaluate(async (st) => { const { botInput } = await import('/shared/bot.js'); __ow.startGame('practice', st, 'arcade'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
      const cv = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0], c2 = cv.getContext('2d'), R = __ow.renderer;
      const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      const out = [], byKind = {}; let worst = null;
      for (let n = 1; n <= 16000 && !g.over; n++) { g.tick(botInput(g)); __ow.handleEvents(g.drainEvents());
        if (n % 90 || !g.ebullets.length) continue;
        R.fx.shakeA = 0; R.fx.flashA = 0; R.render(g, 1, performance.now()); const S = R.S, W = cv.width, H = cv.height, im = c2.getImageData(0, 0, W, H).data;
        const L = (x, y) => { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= W || y >= H) return -1; const i = (y * W + x) * 4; return 0.2126 * lin(im[i]) + 0.7152 * lin(im[i + 1]) + 0.0722 * lin(im[i + 2]); };
        for (const q of g.ebullets) { const sx = (q.x - g.camX) * S, sy = (18 - q.y) * S, rr = Math.max(4, (q.r || 0.25) * S); if (sx < rr * 4 || sy < rr * 4 || sx > W - rr * 4 || sy > H - rr * 4) continue;
          if (g.ebullets.some((o) => o !== q && Math.abs(o.x - q.x) < q.r * 2.5 && Math.abs(o.y - q.y) < q.r * 2.5)) continue;   // 発射直後で重なっている弾は除く（発射口の光と重なるため）
          const rp = (q.r || 0.25) * S; let c = 0, dm = 9; const R1 = Math.ceil(rp * 1.4); for (let dy = -R1; dy <= R1; dy++) for (let dx = -R1; dx <= R1; dx++) { const d2 = dx * dx + dy * dy; if (d2 > R1 * R1) continue; const v = L(sx + dx, sy + dy); if (v < 0) continue; if (d2 <= rp * rp * 1.21 && v > c) c = v; if (v < dm) dm = v; }
          const ring = []; for (let a = 0; a < 32; a++) { const v = L(sx + Math.cos(a / 32 * 6.283) * rp * 3.4, sy + Math.sin(a / 32 * 6.283) * rp * 3.4); if (v >= 0) ring.push(v); } ring.sort((a, b) => a - b);
          const bg = ring[ring.length >> 1], crL = (c + 0.05) / (bg + 0.05), crD = (bg + 0.05) / (dm + 0.05), cr = Math.max(crL, crD), kind = q.kind || 'normal'; out.push(cr); (byKind[kind] || (byKind[kind] = [])).push(cr);
          if (!worst || cr < worst.cr) worst = { cr: +cr.toFixed(2), c: +c.toFixed(3), dark: +dm.toFixed(3), bg: +bg.toFixed(3), n, kind, boss: !!g.boss }; } }
      __ow.paused = false; out.sort((a, b) => a - b); const pc = (p) => out.length ? +out[Math.floor(out.length * p)].toFixed(2) : null;
      return { n: out.length, min: pc(0), p05: pc(0.05), p50: pc(0.5), below3: out.filter((v) => v < 3).length, kinds: Object.fromEntries(Object.entries(byKind).map(([k, v]) => [k, [v.length, +Math.min(...v).toFixed(2)]])), worst }; }, st);
    console.log('stage', st, JSON.stringify(r)); }
  await b.close(); })();
