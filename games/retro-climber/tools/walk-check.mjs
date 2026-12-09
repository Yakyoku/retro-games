// 鉄骨レスキュー — 歩行の足滑りの測定。headless Chromium で主人公のモデルを実際の歩き（3m/s・論理と同じ位相の進み方）で動かし、
// 地面に着いている足（一番低い位置から 3cm 以内）のワールド座標 x がどれだけ動くか（滑り）を測る。
// 使い方（ビルド後）: node games/retro-climber/tools/walk-check.mjs → progress/walk-check.json
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const here = join(dirname(fileURLToPath(import.meta.url)), '..'), dist = join(here, 'dist');
const require = createRequire(import.meta.url);
const pw = require(existsSync('/opt/node-tools/node_modules/playwright') ? '/opt/node-tools/node_modules/playwright' : 'playwright');
const O = 'https://retro-climber.test';
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); const page = await b.newPage();
await page.route(O + '/**', (r) => { let p = new URL(r.request().url()).pathname; if (p.endsWith('/')) p += 'index.html'; const f = join(dist, p); if (!existsSync(f) || statSync(f).isDirectory()) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, contentType: { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json' }[extname(f)] || 'application/octet-stream', body: readFileSync(f) }); });
await page.goto(O + '/build-info.json'); if (process.env.K) await page.evaluate((k) => { window.__K = k; }, +process.env.K);
await page.addScriptTag({ type: 'importmap', content: JSON.stringify({ imports: { three: '/vendor/three/three.module.js', 'three/addons/': '/vendor/three/addons/' } }) });
const res = await page.evaluate(async () => {
  const THREE = await import('three');
  const { makeHero, poseHero } = await import('/shared/render/models.js');
  const h = makeHero(); const sc = new THREE.Scene(); sc.add(h);
  const dt = 1 / 120, speed = 3.0, K = window.__K || 5.4;   // 論理と同じ: walkPhase += dt × 速さ × 5.8
  let x = 0, ph = 0; const feet = [[], []];
  h.rotation.y = Math.PI / 2;   // 真横（+x）へ向けて測る
  for (let i = 0; i < 360; i++) {
    x += speed * dt; ph += dt * speed * K;
    h.position.x = x;
    poseHero(h, { state: 'ground', vy: 0, moving: true, walkPhase: ph, climbPhase: 0, hammer: 0, swingT: 0, landT: 0, facing: 1 }, dt);
    h.updateMatrixWorld(true);
    if (i < 120) continue;   // 姿勢が落ち着くまで
    // 足裏の 7 点（かかと→つま先）の世界座標。転がる足では地面に触れている点がかかと→つま先へ移るので、
    // 「滑り」は地面に触れている点（いちばん低い点）そのものが前のフレームから横に動いた量で測る（足の中心の動きではない）
    h.userData.legs.forEach((l, k) => { const pts = []; for (let q = 0; q < 7; q++) { const v = new THREE.Vector3(0, -0.09, -0.075 + q * 0.22 / 6); l.ft.localToWorld(v); pts.push([v.x, v.y]); } feet[k].push(pts); });
  }
  const out = [];
  for (const f of feet) {
    const minY = Math.min(...f.flatMap((pts) => pts.map((q) => q[1])));
    let run = 0, worst = 0, runs = 0, n = 0, inRun = 0;
    for (let i = 1; i < f.length; i++) {
      let lo = 0; f[i].forEach((q, j) => { if (q[1] < f[i][lo][1]) lo = j; });
      const touching = f[i][lo][1] - minY < 0.01;
      if (touching) { n++; run += Math.abs(f[i][lo][0] - f[i - 1][lo][0]); inRun++; } else { if (inRun > 2) { worst = Math.max(worst, run); runs++; } run = 0; inRun = 0; }
    }
    if (inRun > 2) { worst = Math.max(worst, run); runs++; }
    out.push({ stancePeriods: runs, worstSlideCm: +(worst * 100).toFixed(1), stanceShare: +(n / f.length).toFixed(2) });
  }
  return out;
});
await b.close();
writeFileSync(join(here, 'progress', 'walk-check.json'), JSON.stringify({ at: new Date().toISOString(), note: '3m/s で歩くときの接地中の足の滑り（cm、地面に触れている足裏の点の横の動き。かかと→つま先へ転がる分は含まない）', feet: res }, null, 1));
console.log(JSON.stringify(res));
