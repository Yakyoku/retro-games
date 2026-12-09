// 2D: ゲーム自身の 1 フレームの処理時間（requestAnimationFrame の 1 回＝ app.frame の中の時間）を全面で測る（1600×900・画質「高」固定）
// これまでの描画後に getImageData で待つ計測は、この環境で GPU の代わりをするソフトウェアのラスタ化と読み戻しまで含んでいた（実機では GPU がする）。
// ここではメインスレッドでゲームがする仕事（ルール・描画命令・HUD）だけを測る。面を早く進めるため、測る範囲の外（フレームの合間）で
// ゲームを FF tick 余分に進める（既定 2 ＝ 3 倍速）。無敵・全装備・撃ち続け。ST=面、SEC=面ごとの秒数、THR=CPU を何倍遅くするか
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch(); const SEC = +(process.env.SEC || 60), THR = +(process.env.THR || 1), FF = +(process.env.FF ?? 2);
  for (const st of (process.env.ST || '1,2,3,4,5,6,7').split(',').map(Number)) {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
    const pg = await ctx.newPage(); await pg.addInitScript(() => { window.AudioContext = window.webkitAudioContext = undefined; });
    await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(800, 450); await pg.waitForTimeout(500);
    await pg.evaluate((q) => { __ow.settings.quality = q; __ow.renderer.applySettings(__ow.settings); }, process.env.Q || 'high');
    if (THR > 1) { const cdp = await ctx.newCDPSession(pg); await cdp.send('Emulation.setCPUThrottlingRate', { rate: THR }); }
    const r = await pg.evaluate(async ([st, SEC, FF]) => {
      __ow.startGame('main', st, 'normal'); const g = __ow.game; g.debug.invincible = true; g.debugFullPower();
      const ot = g.tick.bind(g); g.tick = (i) => ot({ ...(i || {}), fire: true });
      const of = __ow.frame.bind(__ow), ts = [], spikes = []; let worst = { ms: 0 };
      let heap = performance.memory ? performance.memory.usedJSHeapSize : 0;
      __ow.frame = (t) => { const a = performance.now(); of(t); const h1 = performance.memory ? performance.memory.usedJSHeapSize : 0, dh = (h1 - heap) / 1048576; heap = h1; const d = performance.now() - a; ts.push(d); if (ts.length > 60 && d > 20) { const G = __ow.game || g; spikes.push(`${d.toFixed(0)}ms 面${G.stage?.id} x${Math.round(G.camX)} ヒープ${dh >= 0 ? '+' : ''}${dh.toFixed(1)}MB ${G.state}${G.boss && !G.boss.dead ? ' ボス' + (G.boss.st || '') : ''}`); } if (ts.length > 60 && d > worst.ms) worst = { ms: +d.toFixed(1), x: Math.round(g.camX), boss: !!(g.boss && !g.boss.dead), en: g.enemies.length, eb: g.ebullets.length }; };
      const ff = setInterval(() => { if (__ow.game !== g || g.bossDone) return; for (let i = 0; i < FF; i++) { g.tick({ fire: true }); __ow.handleEvents(g.drainEvents()); } }, 16);
      await new Promise((res) => setTimeout(res, SEC * 1000)); clearInterval(ff); __ow.frame = of;
      const s = ts.slice(60).sort((a, b) => a - b), q = (p) => +s[Math.floor(p * (s.length - 1))].toFixed(1);
      return { st, frames: s.length, med: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1), over20: s.filter((v) => v > 20).length, worst, endX: Math.round(g.camX), len: g.stage.length, boss: !!g.boss, done: !!g.bossDone, spikes };
    }, [st, SEC, FF]);
    console.log(JSON.stringify(r)); await ctx.close(); }
  await b.close(); })();
