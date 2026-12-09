// 住人が窓を閉めるときの手とガラス戸の下の桟の距離（閉まり具合 0〜1）
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 640, height: 480 } });
  await page.addInitScript(() => localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light', markers: false })));
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  await page.evaluate(() => { __sky.show('select'); __sky.startRun(0); });
  await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
  const r = await page.evaluate(() => { __sky.paused = true; const W = __sky.world; W.update = () => {}; const out = {};
    for (const idx of [0, 1]) { const rm = W.residents[idx]; rm.group.visible = true; const B = rm.B;
      for (let i = 0; i < 120; i++) rm.update(1 / 60, 'idle');
      /* lean へ切り替えて胸の角度が 90% に届くまでの時間、その後 3 秒の頭の左右ゆれの幅と往復回数 */
      let t90 = null, cmax = 0, hs = [], prev = 0, zc = 0;
      for (let i = 0; i < 240; i++) { rm.update(1 / 60, 'lean'); const c = B.chest.rotation.x; cmax = Math.max(cmax, c); if (t90 == null && c > 0.9 * 0.45 * (rm.kind === 'oyaji' ? 1.2 : 0.8)) t90 = (i + 1) / 60; }
      for (let i = 0; i < 180; i++) { rm.update(1 / 60, 'lean'); const h = B.head.rotation.x; hs.push(h); }
      const m = hs.reduce((a, b) => a + b, 0) / hs.length; hs.forEach((h, i) => { if (i && (h - m) * (hs[i - 1] - m) < 0) zc++; });
      out[rm.kind] = { t90, chestMax: +cmax.toFixed(3), headAmp: +(Math.max(...hs) - Math.min(...hs)).toFixed(3), headCyclesPerSec: +(zc / 2 / 3).toFixed(1) }; }
    return out; });
  console.log(JSON.stringify(r)); await b.close(); })();
