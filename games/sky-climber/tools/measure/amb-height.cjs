// 環境音の大きさと高さ: 自動で登らせ、ゲームと同じく毎 tick updateAmbient(体の高さ) を呼び、
// 環境音（街・風・高所の風切り）の音量の目標（setTargetAtTime）を記録して、時定数どおりに追わせた実際の音量の
// 1 秒あたりの dB 変化（最大・99%。0.0012＝風切りの最大の 1% より小さい所は数えない）と、1m あたりの dB の傾きの最大・傾きの折れ（上限・下限での急な止まり）を出す（199 回目）
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const out = {};
  for (const idx of (process.env.IDX || '0,3').split(',').map(Number)) {
    const page = await b.newPage({ viewport: { width: 320, height: 180 } });
    await page.addInitScript(() => { localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light' })); localStorage.setItem('skyclimber-yk.v1.progress', JSON.stringify({ cleared: { b1: true, b2: true, b3: true } })); });
    const o = await mount(page); await page.goto(o + '/index.html');
    await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
    await page.mouse.click(10, 10);
    await page.evaluate((i) => { __sky.show('select'); __sky.startRun(i); }, idx);
    await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
    out[idx] = await page.evaluate(async () => {
      const { classicBot } = await import('./src/core/bot.js'); const g = __sky.game, bot = classicBot(g); __sky.onClear = () => {}; __sky.paused = true;
      const A = __sky.audio, dt = 1 / 60; const t0 = Date.now(); while (!(A.ambNodes) && Date.now() - t0 < 20000) await new Promise((r) => setTimeout(r, 200));
      const n = A.ambNodes; if (!n) return { err: 'no ambient' };
      const keys = ['traffic', 'wind', 'whistle'].filter((k) => n[k]); const tgt = {}, tau = {};
      for (const k of keys) { const prm = n[k].g.gain, f = prm.setTargetAtTime.bind(prm); prm.setTargetAtTime = (v, t, c) => { tgt[k] = v; tau[k] = c; return f(v, t, c); }; }
      const cur = {}, rate = {}, alts = [];
      let k = 0; while (g.state !== 'clear' && k++ < 60 * 300) { g.step({ classic: bot() }); __sky.handleEvents(g.takeEvents()); g.run.lives = 9; const by = g.climber.body.y; A.updateAmbient(by); alts.push(by);
        for (const q of keys) { if (cur[q] == null) cur[q] = tgt[q]; const prev = cur[q]; cur[q] += (tgt[q] - cur[q]) * (1 - Math.exp(-dt / tau[q])); if (prev > 0.0012 && cur[q] > 0.0012) (rate[q] ||= []).push(Math.abs(20 * Math.log10(cur[q] / prev)) / dt); } }
      const qq = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2) : null; };
      /* 高さに対する曲線そのもの（0〜80m を 0.1m 刻み）: 1m あたりの dB の傾きの最大と、傾きの変わり方（折れ）の最大 */
      const curve = {}; for (const q of keys) { let mx = 0, kink = 0, prev = null; const val = (a) => { A.updateAmbient(a); return tgt[q]; };
        for (let a = 0; a <= 80; a += 0.1) { const v0 = val(a), v1 = val(a + 0.1); if (v0 < 0.0012 || v1 < 0.0012) { prev = null; continue; } const s = (20 * Math.log10(v1 / v0)) / 0.1; mx = Math.max(mx, Math.abs(s)); if (prev != null) kink = Math.max(kink, Math.abs(s - prev) / 0.1); prev = s; }
        curve[q] = { maxDbPerM: +mx.toFixed(2), maxKink: +kink.toFixed(2), at0: +val(0).toFixed(3), at26: +val(26).toFixed(3), at60: +val(60).toFixed(3) }; }
      return { theme: n.theme, climbM: +(Math.max(...alts) - alts[0]).toFixed(1), dbPerSec: Object.fromEntries(keys.map((q) => [q, { p99: qq(rate[q] || [], 0.99), max: qq(rate[q] || [], 1) }])), curve };
    });
    console.log(idx, JSON.stringify(out[idx])); await page.close(); }
  await b.close(); })();
