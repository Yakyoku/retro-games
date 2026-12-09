// 動き 7 番（自走 173）: 待機の計測。敵を種類ごとに出してその場に止め（位置を毎コマ戻す）、6 秒間の部品の位置・大きさの変化の幅（amp）と、
// 1〜4 秒ずらしたときのくり返しの度合い（repeatErr: 0 に近いほど機械的にくり返す）を出す。使い方: 作品フォルダで node tools/idle.mjs
// 「動き」の観点（2026-12-09）の計測。大画面版を headless Chromium で開き、アプリの描画ループを止めて、
// 自前のゲーム状態を step（60Hz の論理）＋ world.sync（描画側のアニメ）で 1 コマずつ進め、数値を記録する（描画はしないので速い）。
// 使い方（作品フォルダで、先にルートで build）: node tools/motion.mjs [FPS=60,120,30]  → 結果を JSON で標準出力
const pw = (await import(process.env.PW || '/opt/node-tools/node_modules/playwright/index.js')).default; const { chromium } = pw;
import fs from 'fs'; import path from 'path';
const DIST = process.env.DIST || new URL('../../../dist', import.meta.url).pathname;
const FPS = (process.env.FPS || '60,120,30').split(',').map(Number);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/json', '.svg': 'image/svg+xml' };
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
await p.route('http://g/**', (r) => { const u = new URL(r.request().url()); let f = path.join(DIST, decodeURIComponent(u.pathname)); if (f.endsWith('/')) f += 'index.html';
  if (!fs.existsSync(f)) return r.fulfill({ status: 404 }); r.fulfill({ body: fs.readFileSync(f), contentType: types[path.extname(f)] || 'application/octet-stream' }); });
// アプリの requestAnimationFrame を止められるようにする（止めている間は自前で world.sync を回す）
if (process.env.PUSH_KEEP) await p.addInitScript((v) => { globalThis.__PUSH_KEEP = v; }, process.env.PUSH_KEEP);
if (process.env.BAL_K) await p.addInitScript((v) => { globalThis.__BAL_K = v; }, process.env.BAL_K);
if (process.env.STEP_DEV) await p.addInitScript((v) => { globalThis.__STEP_DEV = v; }, process.env.STEP_DEV);
if (process.env.STIFF) await p.addInitScript((v) => { globalThis.__STIFF = v; }, process.env.STIFF);
if (process.env.JDBG) await p.addInitScript(() => { globalThis.__JDBG = 1; });
await p.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.__freeze = false;
  window.requestAnimationFrame = (cb) => raf((t) => { if (window.__freeze) window.requestAnimationFrame(cb); else cb(t); }); });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://g/experiments/01-bigscreen/?debug=1&inv');
await p.waitForFunction(() => window.__vb && window.__vb.world, null, { timeout: 90000 });
await p.waitForTimeout(3000);
await p.evaluate(() => { window.__freeze = true; });
await p.waitForTimeout(500);

const res = await p.evaluate(async (FPS) => {
  const gc = await import('/shared/game-core.js'); const { ENEMY } = await import('/shared/enemies.js');
  const W = window.__vb.world, DT = 1 / 60, out = {};
  const deg = (r) => r * 180 / Math.PI;
  // 自前の状態を fps で n コマ回す。each(s, frame, alpha) を毎コマ呼ぶ
  function run(s, fps, sec, inpFn, each) {
    const dt = 1 / fps; let acc = 0, f = 0;
    for (; f < sec * fps; f++) {
      acc += dt; while (acc >= DT - 1e-9) { gc.step(s, inpFn ? inpFn(s, f * dt) : {}); acc -= DT; s.events.length = 0; }
      const alpha = Math.max(0, Math.min(1, acc / DT)); W.sync(s, alpha, dt); each && each(s, f, alpha, dt);
    }
  }
  const fresh = (stage = 0, scroll = 0) => { const s = gc.createGame({ invincible: true, seed: 7 }); if (stage) gc.startStage(s, stage, 0, true); if (scroll) { s.scrollX = s.pscroll = scroll; } for (let k = 0; k < 60; k++) gc.step(s, {}); s.enemies = []; s.bullets = []; s.spawnIdx = s.stage.spawns.length; return s; };


  const THREE = window.__vb.THREE || null;
  const rows = {};
  for (const type of Object.keys(ENEMY)) { try {
    const s = fresh(0, 70); s.player.x = 3; s.player.y = 12;
    const on = ['stilter','nodule','cannon','vent','thistle','bulwark','hatcher','engine'].includes(type) ? 'floor' : undefined;
    const e = gc.spawnEnemy(s, { type, sx: 22, y: 8, on, x: 0 }); if (!e) { rows[type] = 'nospawn'; continue; }
    e.quiet = true; e.cd = 1e9; e.fireCd = 1e9;
    let x0 = null, y0 = null; const tr = []; let f0 = 0;
    run(s, 60, 7, null, (s, f) => {
      if (!s.enemies.includes(e)) return; if (x0 == null && f > 30) { x0 = e.x; y0 = e.y; }
      if (x0 != null) { e.x = e.px = x0; e.y = e.py = y0; e.vx = 0; e.vy = 0; }
      if (f < 90) return;
      const m = W.enemyObjs.get(e.id); if (!m) return; const root = m.obj; root.updateMatrixWorld(true);
      const inv = root.matrixWorld.clone().invert(); const pts = [];
      root.traverse((o) => { if (o.isMesh || o.isInstancedMesh) { const v = o.getWorldPosition(o.position.clone()).applyMatrix4(inv); pts.push(v.x, v.y, v.z, o.scale.x, o.scale.y); } });
      pts.push(root.rotation.z, root.scale.x, root.scale.y); tr.push(pts);
    });
    if (tr.length < 10) { rows[type] = 'gone ' + tr.length; continue; }
    const n = tr[0].length; let amp = 0, moving = 0;
    for (let i = 0; i < n; i++) { let lo = 1e9, hi = -1e9; for (const r of tr) { lo = Math.min(lo, r[i]); hi = Math.max(hi, r[i]); } amp = Math.max(amp, hi - lo); if (hi - lo > 0.005) moving++; }
    // 周期性: 信号を 1 本にまとめ、1〜4 秒ずらした差の最小（0 に近いほど機械的にくり返す）
    const sig = tr.map((r) => r.reduce((a, b) => a + b, 0)); let best = 1e9, bestLag = 0; const sd = Math.sqrt(sig.reduce((a, b) => a + (b - sig[0]) ** 2, 0) / sig.length) || 1e-9;
    for (let lag = 30; lag < 240; lag++) { let d = 0, c = 0; for (let i = 0; i + lag < sig.length; i++) { d += Math.abs(sig[i] - sig[i + lag]); c++; } d /= c; if (d < best) { best = d; bestLag = lag; } }
    rows[type] = { amp: +amp.toFixed(3), moving, parts: n, repeatErr: +(best / sd).toFixed(3), lag: bestLag };
  } catch (err) { rows[type] = 'err ' + err.message; } }
  return rows;
}, FPS);
console.log(JSON.stringify(res, null, 1)); await b.close();
