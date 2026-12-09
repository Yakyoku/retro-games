// 動き 20 番（自走 155）: SEED の表情（平常・喜・怒・哀・驚・怖）を 1 枚ずつ撮り、表情の強さ（mood）を出す。OUT=<フォルダ> node tools/faces.mjs → face-*.png
const pw = (await import(process.env.PW || '/opt/node-tools/node_modules/playwright/index.js')).default; const { chromium } = pw;
import fs from 'fs'; import path from 'path';
const DIST = process.env.DIST || new URL('../../../dist', import.meta.url).pathname;
const FPS = (process.env.FPS || '60,120,30').split(',').map(Number);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/json', '.svg': 'image/svg+xml' };
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 320, height: 320 } });
await p.route('http://g/**', (r) => { const u = new URL(r.request().url()); let f = path.join(DIST, decodeURIComponent(u.pathname)); if (f.endsWith('/')) f += 'index.html';
  if (!fs.existsSync(f)) return r.fulfill({ status: 404 }); r.fulfill({ body: fs.readFileSync(f), contentType: types[path.extname(f)] || 'application/octet-stream' }); });
// アプリの requestAnimationFrame を止められるようにする（止めている間は自前で world.sync を回す）
await p.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.__freeze = false;
  window.requestAnimationFrame = (cb) => raf((t) => { if (window.__freeze) window.requestAnimationFrame(cb); else cb(t); }); });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://g/experiments/01-bigscreen/?debug=1&inv');
await p.waitForFunction(() => window.__vb && window.__vb.world, null, { timeout: 90000 });
await p.waitForTimeout(3000);
await p.evaluate(() => { window.__freeze = true; });
await p.waitForTimeout(500);

// 表情ごとに SEED を真正面・近くから撮る（app の描画ループを止め、World だけを別のシーンで描く）
const OUT = process.env.OUT || '.';
const CASES = [['normal', {}], ['joy', { nod: 0.12 }], ['angry', { state: 'free', t: 1.2 }], ['sad', { state: 'free', t: 5.5 }], ['surprise', { wide: 0.05 }], ['fear', { danger: 1 }]];
const moods = {};
await p.evaluate(() => { for (const el of document.querySelectorAll('body *')) if (el.tagName !== 'CANVAS' && !el.querySelector('canvas')) el.style.visibility = 'hidden'; });
for (const [name, c] of CASES) {
  const mood = await p.evaluate(async ([name, c]) => {
    const THREE = await import('three'); const gc = await import('/shared/game-core.js');
    const W = window.__vb.world, R = window.__vb.renderer;
    const s = gc.createGame({ invincible: true, seed: 7 }); for (let k = 0; k < 60; k++) gc.step(s, {}); s.enemies = []; s.bullets = [];
    s.pod = { x: 16, y: 9, state: 'front', level: 1, color: 'P', vx: 0, vy: 0 };
    for (let k = 0; k < 150; k++) W.sync(s, 1, 1 / 60); const P = W.pod, real = P.anim; // 前の表情を 2.5 秒の平常で消す
    // 状態の履歴を作る: 装着（front）→ 状態 c.state。うなずき・見開きはその秒数だけ進めた所
    const steps = Math.round(((c.t ?? c.nod ?? c.wide ?? 0.6)) * 60);
    if (c.wide != null) { s.pod.state = 'launch'; }
    if (c.state) s.pod.state = c.state;
    if (c.nod != null) { s.pod.state = 'enter'; W.sync(s, 1, 1 / 60); s.pod.state = 'front'; }
    P.anim = function (pod, t, a, dt, ctx) { if (c.danger != null) ctx.danger = c.danger; return real.call(this, pod, t, a, dt, ctx); };
    for (let k = 0; k < Math.max(1, steps); k++) { s.pod.x = 16; s.pod.y = 9; W.sync(s, 1, 1 / 60); }
    P.anim = real;
    const cv = R.domElement; const cam = new THREE.PerspectiveCamera(30, cv.width / cv.height, 0.1, 100); cam.position.set(16, 9, 5.5); cam.lookAt(16, 9, 0);
    const sc = new THREE.Scene(); const parent = W.root.parent; sc.add(W.root); sc.add(new THREE.AmbientLight(0xffffff, 0.6));
    R.setRenderTarget(null); R.render(sc, cam); if (parent) parent.add(W.root);
    return P.mood;
  }, [name, c]);
  moods[name] = mood;
  await p.locator('canvas').first().screenshot({ path: `${OUT}/face-${name}.png` });
}
console.log(JSON.stringify(moods));
console.error('errs', errs.length, errs.slice(0, 3).join(' | '));
await b.close();
