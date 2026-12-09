// 2D: 遅い端末の模擬（CPU を THR 倍遅くする。Chrome の CPU 絞り）で、画質「自動」が描画の解像度を下げてフレーム時間を守れるかを見る（1600×900）
// 実際のゲームの描画の繰り返し（requestAnimationFrame）で、無敵・全装備の自機が撃ち続けたまま ST 面を SEC 秒進め、
// （自動操縦は計算が重く、実際の遊びには無い処理なので使わない。BOT=1 で使う）
// 1 秒ごとのフレーム間隔の平均と画質の倍率を記録する。最初の 8 秒（調整中）を除いた区間の「1 秒平均の最大」と、20ms を超えた秒の割合を出す
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch(); const THR = +(process.env.THR || 4), SEC = +(process.env.SEC || 40);
  for (const st of (process.env.ST || '1,4,7').split(',').map(Number)) {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
    const pg = await ctx.newPage(); const errs = [], warns = []; pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => { if (m.type() === 'warning' && /ScriptProcessor/.test(m.text())) warns.push('sp'); });
    // この計測環境ではリクエストの差し替えのため AudioWorklet が読めず、音源がメインスレッド（ScriptProcessor）に落ちる。公開版では落ちないので、
    // 既定では AudioContext を止めて音の計算を外す（SOUND=1 で鳴らしたまま測る）
    if (!process.env.SOUND) await pg.addInitScript(() => { window.AudioContext = window.webkitAudioContext = undefined; });
    await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(800, 450); await pg.waitForTimeout(500);
    await pg.evaluate(() => { __ow.settings.quality = 'auto'; __ow.renderer.applySettings(__ow.settings); });
    const cdp = await ctx.newCDPSession(pg); await cdp.send('Emulation.setCPUThrottlingRate', { rate: THR });
    const rows = await pg.evaluate(async ([st, SEC, BOT]) => { const { botInput } = await import('/shared/bot.js');
      __ow.startGame('main', st, 'normal'); const g = __ow.game, R = __ow.renderer; g.debug.invincible = true; g.debugFullPower();
      // 入力を差し替える（ゲームの tick に渡す入力を毎回作り直す）
      const ot = g.tick.bind(g); g.tick = (inp) => ot({ ...(inp || {}), ...(BOT ? botInput(g) : { fire: true }) });
      const out = []; let last = performance.now(), acc = [], t0 = last;
      await new Promise((res) => { const f = (now) => { acc.push(now - last); last = now;
        if (now - t0 >= (out.length + 1) * 1000) { const avg = acc.reduce((a, c) => a + c, 0) / acc.length; out.push({ s: out.length + 1, ms: +avg.toFixed(1), q: +R.qScale.toFixed(2) + (R.lite2 ? 'L' : ''), bw: R.bw }); acc = []; }
        if (out.length >= SEC || __ow.game !== g) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
      return out; }, [st, SEC, !!process.env.BOT]);
    const tail = rows.slice(8), mx = Math.max(...tail.map((r) => r.ms)), over = tail.filter((r) => r.ms > 20).length;
    console.log(`第${st}面 CPU ${THR} 倍遅く${process.env.SOUND ? '（音あり' + (warns.length ? '・ScriptProcessor' : '') + '）' : '（音なし）'}: 9 秒目以降の 1 秒平均の最大 ${mx}ms・20ms 超え ${over}/${tail.length} 秒・画質の倍率 ${rows[0].q}→${rows[rows.length - 1].q}（最低 ${Math.min(...rows.map((r) => parseFloat(r.q)))}）`, errs.join(';') || '');
    console.log('  ', rows.map((r) => `${r.ms}@${r.q}`).join(' '));
    await ctx.close(); }
  await b.close(); })();
