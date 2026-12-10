// 動き 12 番（自走 177）: 自機の連続のコマを撮る。止まる→前へ→上へ→左下へ→離す の 2 秒を 60fps で回し、3 コマごとに自機のまわり 180×140 を PNG に（OUT、既定は一時フォルダ）。
// 使い方: 先にルートで build、作品フォルダで node tools/film.mjs。並べて目で見る（傾き・機首・噴射炎・光の帯のつながり）
const pw = (await import('/opt/node-tools/node_modules/playwright/index.js')).default; const { chromium } = pw;
import fs from 'fs'; import path from 'path';
const DIST = process.env.DIST || new URL('../../../dist', import.meta.url).pathname, OUT = process.env.OUT || (await import('os')).tmpdir() + '/voidbloom-film'; fs.mkdirSync(OUT, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/json' };
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
await p.route('http://g/**', (r) => { const u = new URL(r.request().url()); let f = path.join(DIST, decodeURIComponent(u.pathname)); if (f.endsWith('/')) f += 'index.html';
  if (!fs.existsSync(f)) return r.fulfill({ status: 404 }); r.fulfill({ body: fs.readFileSync(f), contentType: types[path.extname(f)] || 'application/octet-stream' }); });
await p.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.__freeze = false; window.requestAnimationFrame = (cb) => raf((t) => { if (window.__freeze) window.requestAnimationFrame(cb); else cb(t); }); });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://g/experiments/01-bigscreen/?debug=1&inv');
await p.waitForFunction(() => window.__vb && window.__vb.world, null, { timeout: 90000 }); await p.waitForTimeout(3000);
await p.evaluate(async () => { window.__plan = (t) => t < 0.3 ? {} : t < 0.7 ? { x: 1 } : t < 1.1 ? { y: 1 } : t < 1.5 ? { x: -1, y: -1 } : {}; window.__freeze = true; const gc = await import('/shared/game-core.js'); const V = window.__vb;
  const s = gc.createGame({ invincible: true, seed: 3 }); for (let k = 0; k < 60; k++) gc.step(s, {}); s.enemies = []; s.ebullets = []; s.spawnIdx = 1e9; s.player.enter = 0; s.player.x = 9; s.player.y = 9;
  window.__fs = { s, gc, f: 0, acc: 0 }; for (const el of document.body.querySelectorAll('*')) if (el.tagName !== 'CANVAS' && !el.contains(document.querySelector('canvas'))) el.style.visibility = 'hidden'; });
const N = 120; const plan = (t) => t < 0.3 ? {} : t < 0.7 ? { x: 1 } : t < 1.1 ? { y: 1 } : t < 1.5 ? { x: -1, y: -1 } : {};
for (let f = 0; f < N; f++) {
  const r = await p.evaluate((f) => { const F = window.__fs, V = window.__vb, DT = 1 / 60, t = f / 60, pl = window.__plan(t);
    F.acc += 1 / 60; while (F.acc >= DT - 1e-9) { F.gc.step(F.s, pl); F.acc -= DT; F.s.events.length = 0; F.s.enemies = []; F.s.ebullets = []; }
    V.world.sync(F.s, Math.max(0, Math.min(1, F.acc / DT)), 1 / 60); V.renderer.render(V.scene, V.camera);
    const o = V.world.player.obj, v = o.getWorldPosition(o.position.clone()).project(V.camera), c = V.renderer.domElement.getBoundingClientRect();
    return [c.left + (v.x + 1) / 2 * c.width, c.top + (1 - v.y) / 2 * c.height]; }, f);
  if (f % 3 === 1) await p.screenshot({ path: `${OUT}/f${String(f).padStart(3, '0')}.png`, clip: { x: Math.max(0, r[0] - 90), y: Math.max(0, r[1] - 70), width: 180, height: 140 } });
  if (f === 0) await p.evaluate(() => {});
}
console.log('errs', errs.length, errs.slice(0, 3));
await b.close();
