// 使い方（リポジトリのルートで dist を作ってから）:
//   DIST=$PWD/dist IWER=<iwer の build/iwer.js> node games/retro-digger/tools/browser/soak-vr.cjs 6
// Quest 3 の WebXR エミュレーター（IWER）で VR の通しプレイを続ける。左スティック（移動）・右スティック（向き）・
// トリガー（掘る／ポンプ）・頭の向きをでたらめに動かし、ゲームオーバー後も VR のメニューから自動で再挑戦する。
// 1 分ごとにメモリ・例外・場面の物体数・XR セッションの状態を記録。サーバーは立てない（serve.cjs が差し替えで dist を返す）
const { chromium } = require('playwright'); const serve = require('./serve.cjs'); const fs = require('fs');
const [,, minutes = '6'] = process.argv;
const IWER = fs.readFileSync(process.env.IWER, 'utf8');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  const ctx = await b.newContext({ viewport: { width: 960, height: 600 } });
  const origin = await serve(ctx, process.env.DIST);
  await ctx.addInitScript(IWER + '\n;window.__xrdev = new IWER.XRDevice(IWER.metaQuest3); window.__xrdev.installRuntime({forceInstall:true}); window.__xrdev.position.set(0, 1.6, 0);'
    + "\n;try { const s = JSON.parse(localStorage.getItem('retro-digger:save') || 'null') || { settings: {} }; s.settings = s.settings || {}; s.settings.tutorialDone = { '2d': true, '3d': true }; localStorage.setItem('retro-digger:save', JSON.stringify(s)); } catch {}");
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(origin + '/experiments/02-underground-3d/?debug=1'); await p.waitForTimeout(2500);
  await p.click('text=VR で始める'); await p.waitForTimeout(2500);
  const ev = (s) => p.evaluate(s);
  const t0 = Date.now(), end = t0 + (+minutes) * 60000; let nextSample = t0; const samples = [];
  let menus = 0, stages = new Set(), overs = 0;
  while (Date.now() < end) {
    const menu = await p.evaluate(() => { const v = window.__vr && window.__vr.vrMenu; return v && v.open ? v.items.map((x) => x.label) : null; });
    if (menu) {
      menus++; if (menu.some((l) => /新しく挑戦/.test(l))) overs++;
      await p.evaluate(() => { const v = window.__vr.vrMenu; let i = v.items.findIndex((x) => /次の面へ|新しく挑戦|続ける|通しプレイ/.test(x.label)); if (i < 0) i = v.items.findIndex((x) => !x.disabled && !/戻る|タイトル/.test(x.label)); v.activate(Math.max(0, i), 1); });
      await p.waitForTimeout(1500); continue;
    }
    const st = await p.evaluate(() => window.__game && window.__game() ? window.__game().stageIndex : -1); if (st >= 0) stages.add(st);
    const lx = (Math.random() * 2 - 1).toFixed(2), ly = (Math.random() * 2 - 1).toFixed(2), rx = Math.random() < 0.3 ? (Math.random() < 0.5 ? -1 : 1) : 0;
    const yaw = (Math.random() * 6.28).toFixed(2), trig = Math.random() < 0.6 ? 1 : 0;
    await ev(`__xrdev.controllers.left.updateAxes('thumbstick', ${lx}, ${ly}); __xrdev.controllers.right.updateAxes('thumbstick', ${rx}, 0); __xrdev.controllers.right.updateButtonValue('trigger', ${trig}); __xrdev.quaternion.setFromAxisAngle ? 0 : 0;`);
    await ev(`{ const q = __xrdev.quaternion; const h = ${yaw} / 2; q.set(0, Math.sin(h), 0, Math.cos(h)); __xrdev.controllers.right.quaternion.set(0, Math.sin(h), 0, Math.cos(h)); }`).catch(() => {});
    await p.waitForTimeout(600 + Math.random() * 900);
    await ev(`__xrdev.controllers.left.updateAxes('thumbstick', 0, 0); __xrdev.controllers.right.updateAxes('thumbstick', 0, 0); __xrdev.controllers.right.updateButtonValue('trigger', 0);`);
    if (Date.now() >= nextSample) {
      nextSample += 60000;
      await p.evaluate(() => { if (window.gc) window.gc(); }); // 測る前に GC（増え続けるかどうかだけを見る）
      const m = await p.evaluate(() => { const g = window.__game && window.__game(); const w = window.__world; let objs = null; if (w) { objs = 0; w.scene.traverse(() => objs++); }
        return { heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null, objs, xr: !!(window.__renderer && window.__renderer.xr.isPresenting), stage: g ? g.stageIndex : null, phase: g ? g.phase : null, score: g ? g.score.score : null, time: g ? +g.time.toFixed(1) : null }; });
      samples.push({ min: Math.round((Date.now() - t0) / 60000), ...m, errors: errs.length });
      console.log('vr', JSON.stringify(samples.at(-1)));
    }
  }
  console.log('vr DONE stages=' + [...stages].join(',') + ' menus=' + menus + ' gameovers=' + overs + ' errors=' + errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
})();
