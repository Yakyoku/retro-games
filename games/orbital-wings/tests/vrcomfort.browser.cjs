// 「動き」16 カメラから見た動き（VR の酔いにくさ）: 実機なしで、VR の描画の道（render3d.js の xrMode）で
// 視野全体が動く・光る量を 1 フレームごとに測る。R.vrSim = true で VR と同じ設定にして描く（頭の動きは無し）。
// 測るもの（Meta の VR 快適性の指針・WCAG 2.3.1 の「1 秒に 3 回を超える閃光」を目安に）:
//  - 星空の回転（度/秒）: 頭の動きと関係なく視野全体が回ると、いちばん酔いやすい（回転のベクション）
//  - 漂う粒の流れの速さ（m/秒）と加速度（m/秒²）: VR の箱の縮尺（1.8/32 m/単位）で換算
//  - 視野全体の明るさの跳び: 空のドームの色の輝度＋半球光の強さ。0.1 を超えて上がった回数（1 秒あたり）と最大の跳び
// 場面: 1 面のボス戦（フェーズ移行）→ 撃破の大爆発 → 面クリアのワープ。比べるため vrSim=false（通常画面）も測る。
// 使い方: （リポジトリのルートでビルド後）node tests/vrcomfort.browser.cjs <出力 json>
const { chromium } = require('playwright'); const route = require('./serve.cjs'); const fs = require('fs'); const path = require('path');
const OUT = process.argv[2];
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 640, height: 360 } }); await route(ctx, path.join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto('https://ow.test/3d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(1000); await pg.mouse.click(320, 180);
  await pg.waitForFunction(() => __ow.screen === 'title'); await pg.waitForTimeout(1500);
  const out = {};
  for (const vr of [true, false]) {
    out[vr ? 'vr' : 'flat'] = await pg.evaluate(async (vr) => {
      const R = __ow.renderer; R.vrSim = vr; let t = (R.lastNow || 0) + 1;
      const U = R.envU || R.env?.U || null;
      const rows = [];
      const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
      const rec = (scene) => {
        const E = R.env, u = E?.U || U;
        rows.push({ scene, starRot: u ? u.uStarRot.value : 0, sprX: E ? E.sprX : 0, dome: E?.dome ? lum(E.dome.material.color) : 0, hemi: R.hemi.intensity,
          glow: (R.flashE ?? R.flashA) * 0.3 * R.fxScale(), flash: u ? lum({ r: u.uFlash.value.x ?? u.uFlash.value.r, g: u.uFlash.value.y ?? u.uFlash.value.g, b: u.uFlash.value.z ?? u.uFlash.value.b }) : 0 });
      };
      const step = (n, inp, scene) => { const g = __ow.game; for (let i = 0; i < n; i++) { g.tick(inp); __ow.handleEvents(g.drainEvents()); t += 1 / 60; R.render(__ow.game, 1, t); rec(scene); } };
      __ow.startGame('practice', 1, 'normal'); const g = __ow.game; g.debug.invincible = true; g.debugFullPower?.(); __ow.paused = true;
      step(120, { fire: true }, '道中');
      g.debugSkipToBoss(); for (let i = 0; i < 4000 && !g.boss; i++) { g.tick({}); g.drainEvents(); }
      step(120, { fire: true }, 'ボス戦');
      g.emit({ t: 'phase', n: 2 }); step(60, {}, 'フェーズ移行');
      g.debugKillBoss(); step(260, {}, 'ボス撃破');
      for (let i = 0; i < 600 && g.state !== 'stageclear'; i++) step(1, {}, 'ボス撃破');
      step(360, {}, '面クリア');
      R.vrSim = false;
      return { rows, hasU: !!(R.env && R.env.U) };
    }, vr);
  }
  const SC = 1.8 / 32, res = { note: 'VR の縮尺 1.8/32 m/単位。星の回転は星ごとの係数の最大 0.7 で換算', errors: errs };
  for (const [k, { rows, hasU }] of Object.entries(out)) {
    const by = {};
    for (let i = 2; i < rows.length; i++) {
      const r = rows[i], p = rows[i - 1], q = rows[i - 2]; if (r.scene !== p.scene) continue;
      const S = (by[r.scene] ||= { frames: 0, starDegPerSec: 0, driftMps: 0, accelMps2: 0, lumJumpMax: 0, lumRises: 0, glowMax: 0 });
      S.frames++;
      S.starDegPerSec = Math.max(S.starDegPerSec, Math.abs(r.starRot - p.starRot) * 60 * 0.7 * 180 / Math.PI);
      const v1 = (r.sprX - p.sprX) * 60 * SC, v0 = (p.sprX - q.sprX) * 60 * SC;
      S.driftMps = Math.max(S.driftMps, Math.abs(v1)); S.accelMps2 = Math.max(S.accelMps2, Math.abs(v1 - v0) * 60);
      const L1 = r.dome + r.hemi * 0.25 + r.glow, L0 = p.dome + p.hemi * 0.25 + p.glow;
      S.lumJumpMax = Math.max(S.lumJumpMax, L1 - L0); if (L1 - L0 > 0.1) S.lumRises++;
      S.glowMax = Math.max(S.glowMax, r.glow);
    }
    for (const S of Object.values(by)) { S.lumRisesPerSec = +(S.lumRises / (S.frames / 60)).toFixed(2); for (const n in S) if (typeof S[n] === 'number') S[n] = +S[n].toFixed(3); }
    res[k] = { hasU, scenes: by };
  }
  const s = JSON.stringify(res, null, 1); if (OUT) fs.writeFileSync(OUT, s + '\n'); console.log(s);
  await b.close();
})();
