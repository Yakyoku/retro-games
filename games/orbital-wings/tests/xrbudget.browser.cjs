// 「性能・安定性」VR（Quest 3）の描画の量を実機なしで測る: R.vrSim = true（VR と同じ設定）で全 7 面を自動操縦で
// 頭からボス撃破まで進め、3 tick に 1 回描いて、1 回の描画の描画呼び出し数・三角形数（renderer.info）と、描画の JS の時間を記録する。
// VR は左右の目で 2 回描く（three.js はマルチビューを使わない）ので、2 倍して Meta の Quest 3 の目安と比べる:
//   （時間はソフトウェアの GPU の待ちを除いた JS の時間）描画呼び出し 200〜300（混んだ場面の目安）、三角形 130 万〜180 万（Quest 3 / 3S）。72Hz の 1 フレーム 13.9ms。
// 使い方: （リポジトリのルートでビルド後）node tests/xrbudget.browser.cjs <出力 json>
const { chromium } = require('playwright'); const route = require('./serve.cjs'); const fs = require('fs'); const path = require('path');
const OUT = process.argv[2];
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 480, height: 270 } }); await route(ctx, path.join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto('https://ow.test/3d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(1000); await pg.mouse.click(240, 135);
  await pg.waitForFunction(() => __ow.screen === 'title'); await pg.waitForTimeout(1500);
  const res = { budget: { callsStereo: 200, trisStereo: 1300000, frameMs72: 13.9 }, stages: {}, errors: errs };
  for (const st of (process.env.ONLY || '1,2,3,4,5,6,7').split(',').map(Number)) {
    res.stages[st] = await pg.evaluate(async (st) => {
      const { botInput } = await import('/shared/bot.js');
      const R = __ow.renderer; R.vrSim = true; let t = (R.lastNow || 0) + 1;
      __ow.startGame('practice', st, 'normal'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
      const rows = [], spikes = []; let progs = R.renderer.info.programs.length;
      R.renderer.info.autoReset = false;
      const gl = R.renderer.getContext();
      // ソフトウェアの GPU は描くのが遅く、間を空けずに描かせると命令がたまって投げる側が待たされる（実機にはない待ち）。毎回先に描き終わるのを待ってから、ゲームの JS の時間だけを測る
      const frame = (scene) => { t += 1 / 20; gl.finish(); R.renderer.info.reset(); const a = performance.now(); R.render(g, 1, t); const ms = performance.now() - a; const i = R.renderer.info.render; rows.push([scene, i.calls, i.triangles, ms]); const np = R.renderer.info.programs.length; if (ms > 50 || np > progs) spikes.push({ scene, frame: rows.length, ms: Math.round(ms), newPrograms: np - progs, names: R.renderer.info.programs.slice(progs).map((p) => p.name + ':' + String(p.cacheKey).slice(0, 60)), programs: np, tick: g.stageTick, boss: !!g.boss }); progs = np; };
      const run = (n, scene, inp) => { for (let k = 0; k < n; k++) { g.tick(inp ? inp() : botInput(g)); __ow.handleEvents(g.drainEvents()); if (k % 3 === 2) frame(scene); } };
      let n = 0; while (!g.boss && n < 9000) { run(3, '道中'); n += 3; }
      run(900, 'ボス戦'); g.debugKillBoss?.(); run(300, '撃破', () => ({}));
      R.vrSim = false; R.renderer.info.autoReset = true;
      const S = {};
      for (const [sc, c, tr, ms] of rows) { const s = (S[sc] ||= { frames: 0, callsMax: 0, trisMax: 0, ms: [] }); s.frames++; s.callsMax = Math.max(s.callsMax, c); s.trisMax = Math.max(s.trisMax, tr); s.ms.push(ms); }
      for (const s of Object.values(S)) if (s.ms) { const a = s.ms.sort((x, y) => x - y); s.msMed = +a[a.length >> 1].toFixed(1); s.msP99 = +a[Math.floor(a.length * 0.99)].toFixed(1); delete s.ms; s.callsStereo = s.callsMax * 2; s.trisStereo = s.trisMax * 2; }
      S.spikes = spikes; return S;
    }, st);
    console.log(st, JSON.stringify(res.stages[st]));
  }
  if (OUT) fs.writeFileSync(OUT, JSON.stringify(res, null, 1) + '\n');
  await b.close();
})();
