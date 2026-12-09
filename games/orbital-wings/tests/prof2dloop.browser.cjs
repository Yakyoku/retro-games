// 2D: 実際の描画の繰り返し（requestAnimationFrame）を CPU プロファイラで SEC 秒サンプリングし、関数ごと・ファイルごとの時間を集計する
// 画質「自動」が落ち着いてから（最初の 10 秒は測らない）。THR=CPU を何倍遅くするか（既定 2）、ST=面、音は外す（perf2dauto と同じ理由）
const { chromium } = require('playwright'); const route = require('./serve.cjs');
(async () => { const b = await chromium.launch(); const THR = +(process.env.THR || 2), SEC = +(process.env.SEC || 10), st = +(process.env.ST || 4);
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); await pg.addInitScript(() => { window.AudioContext = window.webkitAudioContext = undefined; });
  await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(800, 450); await pg.waitForTimeout(500);
  await pg.evaluate((q) => { __ow.settings.quality = q; __ow.renderer.applySettings(__ow.settings); }, process.env.Q || 'auto');
  const cdp = await ctx.newCDPSession(pg); await cdp.send('Emulation.setCPUThrottlingRate', { rate: THR });
  await pg.evaluate((st) => { __ow.startGame('main', st, 'normal'); const g = __ow.game; g.debug.invincible = true; g.debugFullPower(); const ot = g.tick.bind(g); g.tick = (i) => ot({ ...(i || {}), fire: true }); }, st);
  await pg.waitForTimeout(10000);
  const q = await pg.evaluate(() => `${__ow.renderer.qScale.toFixed(2)}${__ow.renderer.lite2 ? ' lite2' : ''}`);
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start');
  await pg.waitForTimeout(SEC * 1000);
  const { profile } = await cdp.send('Profiler.stop');
  const self = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n])); const cnt = new Map();
  for (const s of profile.samples) cnt.set(s, (cnt.get(s) || 0) + 1);
  const dt = (profile.endTime - profile.startTime) / 1000 / profile.samples.length;   // ms / 標本
  let total = 0; const file = new Map();
  for (const [id, c] of cnt) { const n = byId.get(id), f = n.callFrame, k = `${f.functionName || '(無名)'} ${f.url.split('/').slice(-2).join('/')}:${f.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + c * dt); total += c * dt;
    const fk = f.url ? f.url.split('/').slice(-2).join('/') : f.functionName; file.set(fk, (file.get(fk) || 0) + c * dt); }
  const per = (v) => (v / SEC).toFixed(1);    // 1 秒あたりの ms
  console.log(`第${st}面 CPU ${THR} 倍遅く 画質 ${q}: ${SEC} 秒で ${total.toFixed(0)}ms（1 秒あたり ms）`);
  console.log(' ファイル別:', [...file].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k} ${per(v)}`).join(' / '));
  console.log(' 関数別:'); for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, +(process.env.TOP || 25))) console.log(`  ${per(v).padStart(6)}  ${k}`);
  await b.close(); })();
