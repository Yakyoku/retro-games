// 動き 14 番（自走 179）: 視線の計測。目で自機を見る敵（ノジュール・スティルター）を床・天井に置き、自機を 4 か所に置いて 1.2 秒後、
// 目のずれの向き（盤面）と自機への向きの角度差（°）を出す。使い方: 先にルートで build、作品フォルダで node tools/gaze.mjs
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


  const rows = [];
  for (const type of ['nodule', 'stilter']) for (const on of ['floor', 'ceil']) for (const [px, py] of [[3, 9], [30, 9], [16, 2], [16, 16]]) {
    const s = fresh(0, 70); s.player.x = px; s.player.y = py; s.player.enter = 0;
    const e = gc.spawnEnemy(s, { type, sx: 18, on, x: 0 }); e.quiet = true; e.cd = 1e9;
    let ang = null;
    run(s, 60, 1.2, null, (s) => { s.player.x = px; s.player.y = py; e.cd = 1e9; const m = W.enemyObjs.get(e.id); if (!m) return; const eye = m.obj.getObjectByProperty ? null : null; });
    const m = W.enemyObjs.get(e.id); if (!m) { rows.push([type, on, px, py, 'none']); continue; }
    // 目: 体の中で一番小さい球（目の材質）を探す代わりに、anim が動かす目（position が base からずれる）を探す
    let eyeObj = null; m.obj.traverse((o) => { if (o.isMesh && o.userData.eyeBase) eyeObj = o; });
    if (!eyeObj) { rows.push([type, on, 'noeye']); continue; }
    const base = eyeObj.userData.eyeBase.clone(); const p0 = eyeObj.parent.localToWorld(base.clone()), p1 = eyeObj.getWorldPosition(base.clone());
    const field = (v) => W.field.worldToLocal(v.clone());
    const a = field(p0), b = field(p1); const [ex, ey] = W.toField(m, 0, 0);
    const gx = b.x - a.x, gy = b.y - a.y, tx = px - ex, ty = py - ey;
    const diff = Math.abs(Math.atan2(gx * ty - gy * tx, gx * tx + gy * ty)) * 180 / Math.PI;
    rows.push([type, on, px, py, +diff.toFixed(0)]);
  }
  return rows;
}, FPS);
console.log(JSON.stringify(res)); await b.close();
