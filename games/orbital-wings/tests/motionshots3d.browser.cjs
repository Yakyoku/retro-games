// 「動き」の根拠の連続コマ（3D）: 自機の傾き・機首、ピコの表情の移り変わり、ボスの目の追い方、面ごとの爆発の流れ方
// 使い方: （リポジトリのルートでビルド後）node tests/motionshots3d.browser.cjs <出力フォルダ>。GPU なしは swiftshader で描く（遅い）
const { chromium } = require('playwright'); const route = require('./serve.cjs'); const fs = require('fs'); const path = require('path');
const OUT = process.argv[2] || '.';
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }); await route(ctx, path.join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto('https://ow.test/3d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(1000); await pg.mouse.click(640, 360);
  await pg.waitForFunction(() => __ow.screen === 'title' && __ow.demo); await pg.waitForTimeout(3000);
  await pg.evaluate(() => {
    window.__t = 0;
    window.__step = (n, inp = {}, each) => { const g = __ow.game, R = __ow.renderer; if (__t < (R.lastNow || 0)) __t = R.lastNow || 0; for (let i = 0; i < n; i++) { if (each) each(i); g.tick(typeof inp === 'function' ? inp(i) : inp); __ow.handleEvents(g.drainEvents()); __t += 1 / 60; R.render(g, 1, __t); } };
    window.__run = (n, inp = {}) => { const g = __ow.game; for (let i = 0; i < n; i++) { g.tick(inp); __ow.handleEvents(g.drainEvents()); } };
    // ルールの座標 → 画面の座標（3D の対応: lx = x - cam - 16, ly = y - 9, lz = -z）
    window.__proj = (x, y, z = 0) => { const R = __ow.renderer, cam = R.camera; cam.updateMatrixWorld(); const v = [x - R.cam - 16, y - 9, -z, 1];
      const mul = (m, v) => [0, 1, 2, 3].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r] * v[3]); const c = mul(cam.projectionMatrix.elements, mul(cam.matrixWorldInverse.elements, v)); const bb = document.querySelector('canvas').getBoundingClientRect();
      return { x: bb.left + (c[0] / c[3] * 0.5 + 0.5) * bb.width, y: bb.top + (0.5 - c[1] / c[3] * 0.5) * bb.height }; };
    window.__sheet = { cv: null };
    window.__newSheet = (cols, rows, w, h) => { const c = document.createElement('canvas'); c.width = cols * w; c.height = rows * (h + 24); const x = c.getContext('2d'); x.fillStyle = '#111'; x.fillRect(0, 0, c.width, c.height); __sheet = { c, x, w, h, cols, n: 0 }; };
    window.__put = async (b64, label) => { const s = __sheet, img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const i = s.n++, cx = (i % s.cols) * s.w, cy = Math.floor(i / s.cols) * (s.h + 24); s.x.drawImage(img, cx, cy, s.w, s.h); s.x.fillStyle = '#fff'; s.x.font = '14px sans-serif'; s.x.fillText(label, cx + 5, cy + s.h + 17); };
  });
  const snap = async (label, wx, wy, w, h) => { const r = await pg.evaluate(([x, y]) => __proj(x, y), [wx, wy]); const buf = await pg.screenshot({ timeout: 120000, clip: { x: Math.max(0, r.x - w / 2), y: Math.max(0, r.y - h / 2), width: w, height: h } }); await pg.evaluate(([b, l]) => __put(b, l), [buf.toString('base64'), label]); };
  const save = async (name) => { const url = await pg.evaluate(() => __sheet.c.toDataURL()); fs.writeFileSync(path.join(OUT, name), Buffer.from(url.split(',')[1], 'base64')); console.log('wrote', name); };
  const P = () => pg.evaluate(() => { const p = __ow.game.player; return [p.x, p.y]; });

  // A. 自機: 上へ押して離す（傾き・戻り）と、前へ押して離す（機首の上下）
  await pg.evaluate(() => { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; __run(200); g.player.y = 6; __step(40); });
  await pg.evaluate(() => __newSheet(8, 2, 170, 120));
  for (let k = 0; k < 8; k++) { const [x, y] = await P(); await snap(`${k < 4 ? '上' : '離す'} ${k * 4}t`, x, y, 170, 120); await pg.evaluate((k) => __step(4, k < 3 ? { my: 1 } : {}), k); }
  await pg.evaluate(() => { __step(60); __ow.game.player.x = __ow.game.camX + 6; __step(10); });
  for (let k = 0; k < 8; k++) { const [x, y] = await P(); await snap(`${k < 3 ? '前' : '離す'} ${k * 4}t`, x, y, 170, 120); await pg.evaluate((k) => __step(4, k < 3 ? { mx: 1 } : {}), k); }
  await save('motion3d-ship.png');

  // B. ピコ: うれしい（大）の移り変わり（3 フレームごと）
  await pg.evaluate(() => { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; g.debugFullPower(); __ow.paused = true; __run(160); __step(60, (i) => ({ my: i < 30 ? 0.5 : -0.5 })); __step(30); });
  await pg.evaluate(() => __newSheet(8, 1, 150, 120));
  const O = () => pg.evaluate(() => { const g = __ow.game, o = g.optionPos(0); return [o.x, o.y]; });
  await pg.evaluate(() => { const R = __ow.renderer; R.picoMood = { m: 'happy', k: 1, until: __t + 0.9, at: __t }; });
  for (let k = 0; k < 8; k++) { const [x, y] = await O(); await snap(`うれしい ${k < 5 ? k * 3 : 54 + (k - 5) * 6}f`, x, y, 150, 120); await pg.evaluate((k) => __step(k === 4 ? 42 : k < 4 ? 3 : 6), k); }
  await save('motion3d-pico.png');

  // C. 2 面のボスの目: 上へ動く自機を追う（4 tick ごと）
  await pg.evaluate(() => { __ow.startGame('practice', 2, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; g.debugSkipToBoss(); for (let i = 0; i < 4000 && !g.boss; i++) __run(1); __run(300); g.player.y = 4; __step(30, {}, () => { g.boss.open = 1; }); });
  await pg.evaluate(() => __newSheet(8, 1, 170, 150));
  const B = () => pg.evaluate(() => { const b = __ow.game.boss; return [b.x - 0.2, b.y]; });
  for (let k = 0; k < 8; k++) { const [x, y] = await B(); const py = await pg.evaluate(() => __ow.game.player.y.toFixed(1)); await snap(`上へ ${k * 5}t 自機y=${py}`, x, y, 170, 150); await pg.evaluate(() => __step(5, { my: 1 }, () => { __ow.game.boss.open = 1; })); }
  await save('motion3d-gaze.png');

  // D. 面ごとの空気: 同じ爆発（中）を 1・4・6・7 面で、0.25 秒ごと
  await pg.evaluate(() => __newSheet(3, 3, 220, 170));
  for (const st of [1, 6, 7]) {
    await pg.evaluate((st) => { __ow.startGame('practice', st, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; __run(30); g.enemies.length = 0; __step(2); __ow.renderer.pn = 0; window.__ex = [g.camX + 20, 10]; __ow.renderer.explode(__ex[0], __ex[1], 0, 'm', 'dart'); }, st);
    for (let k = 0; k < 3; k++) { const [x, y] = await pg.evaluate(() => __ex); const nm = await pg.evaluate(() => __ow.renderer.med?.name || ''); await snap(`${st}面 ${nm} +${k * 20}t`, x, y - 0.5, 220, 170); await pg.evaluate(() => __step(20, {}, () => { __ow.game.enemies.length = 0; })); }
  }
  await save('motion3d-medium.png');
  console.log(errs.join(';') || 'no errors'); await b.close();
})();
