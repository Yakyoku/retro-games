// 「動き」29 低スペック機での動き: CPU を 1 倍・4 倍・6 倍遅くして（Chrome の CPU 制限）、実際のゲームの描画ループのまま
// 上キーを 0.4 秒押して離す。描画のたびに、ゲームの時間（tick）・自機の傾き（ばね）・描画の間隔を記録し、自機のまわりを切り抜いて並べる。
// 傾きを「ゲームの時間」で並べた曲線が速さによらず同じなら、フレームが落ちても動きの速さ・形は変わらない。
// 使い方: （リポジトリのルートでビルド後）node tests/lowspec.browser.cjs <出力フォルダ>
const { chromium } = require('playwright'); const route = require('./serve.cjs'); const fs = require('fs'); const path = require('path');
const OUT = process.argv[2] || '.';
(async () => {
  const b = await chromium.launch(); const result = {};
  const sheet = { rows: [] };
  for (const rate of [1, 4, 6]) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }); await route(ctx, path.join(__dirname, '../../../dist'));
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
    await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(640, 360);
    await pg.waitForFunction(() => __ow.screen === 'title'); await pg.waitForTimeout(500);
    const cdp = await ctx.newCDPSession(pg); await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    await pg.evaluate(() => {
      __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true;
      const R = __ow.renderer, orig = R.render.bind(R);
      window.__rec = []; window.__crops = []; window.__mark = -1;
      R.render = function (gg, a, now) {
        const r = orig(gg, a, now); const G = __ow.game, p = G.player;
        const t = G.tickN + (a || 0);
        __rec.push({ wall: performance.now(), t, tilt: R.pv && R.pv.heft ? R.pv.heft.ht : 0, y: p.y });
        if (__mark >= 0 && t >= __mark && __crops.length < 40) {   // 押し始めから 40 フレーム分、自機のまわりを切り抜く
          const S = R.S, px = (p.x - R.cam) * S, py = (18 - p.y) * S, h = 1.6 * S, c = document.createElement('canvas'); c.width = 120; c.height = 120;
          c.getContext('2d').drawImage(R.canvas, px - h, py - h, h * 2, h * 2, 0, 0, 120, 120); __crops.push({ t: t - __mark, url: c.toDataURL('image/png') });
        }
        return r;
      };
    });
    await pg.waitForTimeout(2500);
    await pg.evaluate(() => { __mark = __ow.game.tickN; __rec.length = 0; });
    // 押す長さはゲームの時間で 24 tick（遅い時も同じ量だけ押す。12/10 から）
    await pg.keyboard.down('ArrowUp'); await pg.waitForFunction(() => __ow.game.tickN - __mark >= 24, null, { polling: 16, timeout: 20000 }); await pg.keyboard.up('ArrowUp'); await pg.waitForFunction(() => __ow.game.tickN - __mark >= 100, null, { timeout: 30000 });
    const { rec, crops } = await pg.evaluate(() => ({ rec: __rec, crops: __crops }));
    // ウォーカーの足（12/10）: ゲームを先へ進めて画面内のウォーカーを見つけ、描画ループのまま 6 tick ごと（ゲームの時間）に 10 コマ切り抜く
    const walk = await pg.evaluate(async () => {
      const g = __ow.game, R = __ow.renderer; __ow.paused = true;
      const ft = () => g.enemies.find((q) => q.type === 'walker' && !q.dead && q.anchor === 'f' && q.jump === 0 && q.crouch === 0 && q.y > 2.6 && q.x > g.camX + 10 && q.x < g.camX + 24);
      let w = null; for (let i = 0; i < 9000 && !(w = ft()); i++) { g.tick({ my: 0.1 }); __ow.handleEvents(g.drainEvents()); }
      if (!w) return null;
      const m0 = g.tickN, out = []; let next = 0; const orig = R.render;
      R.render = function (gg, a, now) { const r = orig.call(R, gg, a, now); const t = gg.tickN + (a || 0) - m0;
        if (t >= next && out.length < 10) { const S = R.S, px = (w.x - R.cam) * S, py = (18 - w.y + 0.2) * S, h = 1.3 * S, c = document.createElement('canvas'); c.width = 120; c.height = 120;
          c.getContext('2d').drawImage(R.canvas, px - h, py - h, h * 2, h * 2, 0, 0, 120, 120); out.push({ t: +t.toFixed(1), u: +(w.walk % 10).toFixed(2), url: c.toDataURL('image/png') }); next += 6; }
        return r; };
      __ow.paused = false; const t0 = performance.now();
      await new Promise((res) => { const chk = () => (out.length >= 10 || performance.now() - t0 > 20000 ? res() : setTimeout(chk, 50)); chk(); });
      R.render = orig; return out;
    });
    sheet.walk = sheet.walk || []; if (walk) sheet.walk.push({ rate, crops: walk });
    const iv = rec.slice(1).map((r, i) => r.wall - rec[i].wall).sort((x, y) => x - y);
    const q = (p) => +iv[Math.min(iv.length - 1, Math.floor(p * iv.length))].toFixed(1);
    const span = (rec[rec.length - 1].wall - rec[0].wall) / 1000, ticks = rec[rec.length - 1].t - rec[0].t;
    // 傾きを押し始めからのゲームの時間（tick）で 6 tick ごとに読む（前後の描画から補間）
    const t0 = rec[0].t, at = (T) => { for (let i = 1; i < rec.length; i++) if (rec[i].t - t0 >= T) { const A = rec[i - 1], B = rec[i], k = (T - (A.t - t0)) / Math.max(1e-6, B.t - A.t); return +(A.tilt + (B.tilt - A.tilt) * k).toFixed(3); } return null; };
    result['x' + rate] = { frames: rec.length, frameMs: { med: q(0.5), p95: q(0.95), max: q(1) }, ticksPerSec: +(ticks / span).toFixed(1), tiltByTick: [0, 6, 12, 18, 24, 30, 36, 42, 48, 54, 60, 72, 84].map((T) => [T, at(T)]), errors: errs };
    sheet.rows.push({ rate, crops: crops.filter((c, i) => i % Math.max(1, Math.floor(crops.length / 10)) === 0).slice(0, 10) });
    await ctx.close();
  }
  // 連続コマ（1 段 = 1 つの速さ。題はゲームの時間）
  const ctx = await b.newContext(); const pg = await ctx.newPage();
  const url = await pg.evaluate(async ([rows, walkRows]) => {
    const W = 130, H = 150, c = document.createElement('canvas'); c.width = W * 10; c.height = H * rows.length * 2; const x = c.getContext('2d'); x.fillStyle = '#111'; x.fillRect(0, 0, c.width, c.height);
    for (let r = 0; r < rows.length; r++) for (let i = 0; i < rows[r].crops.length; i++) { const im = new Image(); im.src = rows[r].crops[i].url; await im.decode(); x.drawImage(im, i * W + 5, r * H + 2, 120, 120); x.fillStyle = '#fff'; x.font = '13px sans-serif'; x.fillText(`CPU×${rows[r].rate} +${rows[r].crops[i].t.toFixed(1)}t`, i * W + 6, r * H + 140); }
    for (let r = 0; r < walkRows.length; r++) for (let i = 0; i < walkRows[r].crops.length; i++) { const cr = walkRows[r].crops[i], im = new Image(); im.src = cr.url; await im.decode(); const y0 = (rows.length + r) * H; x.drawImage(im, i * W + 5, y0 + 2, 120, 120); x.fillStyle = '#fff'; x.font = '13px sans-serif'; x.fillText(`足 ×${walkRows[r].rate} +${cr.t}t`, i * W + 6, y0 + 138); }
    return c.toDataURL();
  }, [sheet.rows, sheet.walk || []]);
  fs.writeFileSync(path.join(OUT, 'motion-lowspec.png'), Buffer.from(url.split(',')[1], 'base64'));
  fs.writeFileSync(path.join(OUT, 'lowspec.json'), JSON.stringify(result, null, 1) + '\n');
  console.log(JSON.stringify(result));
  await b.close();
})();
