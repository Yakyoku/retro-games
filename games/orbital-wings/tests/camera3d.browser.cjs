// 「動き」16 カメラから見た動き（3D 通常画面）: 1 フレームごとにカメラの向き（四元数）と位置を記録し、
// 角速度（度/秒）・揺れの大きさ（単位）・視野角の変化を出す。場面: 1 面の道中（撃って爆発させる）と、ボス撃破の大爆発（揺れ 2.4 秒）。
// VR はカメラを頭の動きに任せ、揺れ・カメラの移動をしない（render3d.js の !xrOn）。
// 使い方: （リポジトリのルートでビルド後）node tests/camera3d.browser.cjs <出力 json>。GPU なしは swiftshader で描く（数分）
const { chromium } = require('playwright'); const route = require('./serve.cjs'); const fs = require('fs'); const path = require('path');
const OUT = process.argv[2];
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 960, height: 540 } }); await route(ctx, path.join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto('https://ow.test/3d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(1000); await pg.mouse.click(480, 270);
  await pg.waitForFunction(() => __ow.screen === 'title'); await pg.waitForTimeout(1500);
  const res = await pg.evaluate(async () => {
    const R = __ow.renderer; let t = (R.lastNow || 0) + 1;
    const rows = [];
    const rec = (scene) => { const c = R.camera; rows.push({ scene, q: c.quaternion.toArray(), p: c.position.toArray(), fov: c.fov, base: R.camBase ? R.camBase.toArray() : null }); };
    const step = (n, inp, scene, each) => { const g = __ow.game; for (let i = 0; i < n; i++) { if (each) each(i); g.tick(typeof inp === 'function' ? inp(i) : inp); __ow.handleEvents(g.drainEvents()); t += 1 / 60; R.render(g, 1, t); rec(scene); } };
    __ow.startGame('practice', 1, 'normal'); const g = __ow.game; g.debug.invincible = true; g.debugFullPower?.(); __ow.paused = true;
    step(360, (i) => ({ my: Math.sin(i / 30) * 0.9, fire: true, missile: true }), '道中');
    g.debugSkipToBoss(); for (let i = 0; i < 4000 && !g.boss; i++) { g.tick({}); g.drainEvents(); }
    step(60, { fire: true }, 'ボス戦');
    g.debugKillBoss(); step(240, {}, 'ボス撃破');
    return rows;
  });
  // 集計
  const ang = (a, b) => { const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]); return 2 * Math.acos(Math.min(1, d)) * 180 / Math.PI; };
  const stat = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))]; return { n: a.length, med: +q(0.5).toFixed(4), p95: +q(0.95).toFixed(4), max: +s[s.length - 1].toFixed(4) }; };
  const by = {};
  for (let i = 1; i < res.length; i++) {
    const r = res[i], p = res[i - 1], S = (by[r.scene] ||= { degPerSec: [], shake: [], fovChange: 0, frames: 0, over90: 0 });
    const w = ang(r.q, p.q) * 60; S.degPerSec.push(w); if (w >= 90) S.over90++;
    if (r.base) S.shake.push(Math.hypot(r.p[0] - r.base[0], r.p[1] - r.base[1], r.p[2] - r.base[2]));
    // 揺れのなめらかさ（12/10）: 揺れている間の 1 フレームの跳びと、続く 2 フレームの動きの向きの相関（1 = 流れる、−1 = 行ったり来たり）
    if (r.base && p.base && i > 1) { const q = res[i - 2]; const ox = (z) => [z.p[0] - z.base[0], z.p[1] - z.base[1]]; if (q.base) { const a = ox(q), b = ox(p), c = ox(r);
      const ax = b[0] - a[0], ay = b[1] - a[1], bx = c[0] - b[0], by2 = c[1] - b[1], m = Math.hypot(ax, ay) * Math.hypot(bx, by2);
      if (Math.hypot(...c) > 0.01 && m > 1e-9) { (S.jump ||= []).push(Math.hypot(bx, by2)); (S.corr ||= []).push((ax * bx + ay * by2) / m); } } }
    if (r.fov !== p.fov) S.fovChange++; S.frames++;
  }
  const out = { frames: res.length, scenes: Object.fromEntries(Object.entries(by).map(([k, S]) => [k, { frames: S.frames, angularDegPerSec: stat(S.degPerSec), over90DegPerSec: S.over90, shakeUnits: stat(S.shake), shakeJump: S.jump ? stat(S.jump) : null, shakeStepCorr: S.corr ? +(S.corr.reduce((x, y) => x + y, 0) / S.corr.length).toFixed(3) : null, fovChanges: S.fovChange }])), errors: errs };
  const s = JSON.stringify(out, null, 1); if (OUT) fs.writeFileSync(OUT, s + '\n'); console.log(s);
  await b.close();
})();
