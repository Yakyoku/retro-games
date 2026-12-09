// （起動部分は tools/motion.mjs と同じ）「動き」の観点（2026-12-09）の計測。大画面版を headless Chromium で開き、アプリの描画ループを止めて、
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
if (process.env.FLASH_GAP) await p.addInitScript((v) => { globalThis.__FLASH_GAP = v; }, process.env.FLASH_GAP);
if (process.env.STIFF) await p.addInitScript((v) => { globalThis.__STIFF = v; }, process.env.STIFF);
await p.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.__freeze = false;
  window.requestAnimationFrame = (cb) => raf((t) => { if (window.__freeze) window.requestAnimationFrame(cb); else cb(t); }); });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://g/experiments/01-bigscreen/?debug=1&inv');
await p.waitForFunction(() => window.__vb && window.__vb.world, null, { timeout: 90000 });
await p.waitForTimeout(3000);
await p.evaluate(() => { window.__freeze = true; });
await p.waitForTimeout(500);


// 光の点滅の安全（光と演出、自走 165）: 画面全体と 4 分割の各ブロック（各 25%）の平均の相対輝度をコマごとに測り、
// WCAG 2.3.1 の一般閃光のしきい値（明るさの差 0.1 以上の向きの反対な変化の組＝1 回の閃光、暗い側が 0.8 未満）で 1 秒あたりの回数を数える（3 回以下が合格）。
// 場面: 各面で稲妻（atmosphere の nextBolt=0）、ボス撃破の閃光（s.flash=20）、溜め撃ち Lv5 の爆発、大きな爆発 3 つ。60fps・描画は本番と同じ composer（ブルームあり）
const res = await p.evaluate(async () => {
  const gc = await import('/shared/game-core.js');
  const V = window.__vb, W = V.world, R = V.renderer, DT = 1 / 60, out = [];
  const cv = document.createElement('canvas'); cv.width = 160; cv.height = 90; const cx = cv.getContext('2d', { willReadFrequently: true });
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const LUT = new Float32Array(256).map((_, i) => lin(i));
  function measure() { cx.drawImage(R.domElement, 0, 0, 160, 90); const d = cx.getImageData(0, 0, 160, 90).data; const q = [0, 0, 0, 0]; let all = 0;
    for (let y = 0; y < 90; y++) for (let x = 0; x < 160; x++) { const i = (y * 160 + x) * 4, L = 0.2126 * LUT[d[i]] + 0.7152 * LUT[d[i + 1]] + 0.0722 * LUT[d[i + 2]]; all += L; q[(y < 45 ? 0 : 2) + (x < 80 ? 0 : 1)] += L; }
    return [all / 14400, ...q.map((v) => v / 3600)]; }
  function flashes(series) { // 変化の山と谷を拾い、差 0.1 以上の向きの反対な変化の組を数える。どの 1 秒の窓でも最多の回数
    const ev = []; let ref = series[0], dir = 0, refI = 0;
    for (let i = 1; i < series.length; i++) { const v = series[i];
      if (dir >= 0 && v > ref) { ref = v; refI = i; dir = 1; } else if (dir <= 0 && v < ref) { ref = v; refI = i; dir = -1; }
      if (dir === 1 && ref - v >= 0.1 && Math.min(ref, v) < 0.8) { ev.push(refI); dir = -1; ref = v; } else if (dir === -1 && v - ref >= 0.1 && Math.min(ref, v) < 0.8) { ev.push(refI); dir = 1; ref = v; } }
    let best = 0; for (let i = 0; i < ev.length; i++) { let n = 0; for (let j = i; j < ev.length && ev[j] - ev[i] < 60; j++) n++; best = Math.max(best, Math.floor(n / 2)); }
    return best; }
  async function scene(name, stage, sec, act) {
    const s = gc.createGame({ invincible: true, seed: 7 }); if (stage) gc.startStage(s, stage, 0, true); for (let k = 0; k < 60; k++) gc.step(s, {});
    s.events.length = 0; let flashV = 0, acc = 0; const ser = [[], [], [], [], []];
    W.atmos.nextBolt = 99; W.atmos.flash = 0; // 場面の外の稲妻（6〜14 秒おきの乱数）が混ざらないように止める
    for (let f = 0; f < sec * 60; f++) {
      s.enemies.length = 0; s.ebullets.length = 0; act(s, f, W); if (W.atmos.nextBolt > 50) W.atmos.nextBolt = 99; acc += DT; // 敵と弾は出さない（無敵の自機に当たった敵の爆発が混ざる） while (acc >= DT - 1e-9) { gc.step(s, {}); acc -= DT; W.handle(s.events); s.events.length = 0; }
      W.sync(s, 1, DT);
      flashV = Math.max((s.flash || 0) / 20, flashV * Math.exp(-3.2 * DT)); R.toneMappingExposure = 1.05 + flashV * 0.85;
      if (V.opts.bloom && V.composer) V.composer.render(); else { R.setRenderTarget(null); R.render(V.scene, V.camera); }
      const m = measure(); for (let k = 0; k < 5; k++) ser[k].push(m[k]);
      if (f % 20 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    const peak = ser.map((a) => Math.max(...a)), lo = ser.map((a) => Math.min(...a));
    out.push({ name, stage, flashesAll: flashes(ser[0]), flashesQuad: Math.max(...ser.slice(1).map(flashes)), maxL: +Math.max(...peak).toFixed(3), minL: +Math.min(...lo).toFixed(4), meanL: +(ser[0].reduce((a, b) => a + b, 0) / ser[0].length).toFixed(4),
      maxStep: +Math.max(...ser.slice(1).map((a) => Math.max(...a.slice(1).map((v, i) => Math.abs(v - a[i])))))
        .toFixed(3) });
  }
  for (const st of [0, 1, 2, 3]) await scene('稲妻', st, 2, (s, f, W) => { if (f === 10) W.atmos.nextBolt = 0; });
  await scene('ボス撃破の閃光', 0, 2, (s, f) => { if (f === 10) { s.flash = 20; s.shake = 1; } });
  await scene('大きな爆発 3 つ', 1, 2, (s, f, W) => { if (f === 10 || f === 18 || f === 26) W.handle([{ t: "fx", k: "boom", x: 12 + f / 4, y: 9, s: 2.6, big: true }]); });
  await scene('連鎖の爆発 8 つ（0.1 秒おき）', 1, 2.5, (s, f, W) => { if (f >= 10 && f < 58 && (f - 10) % 6 === 0) { const k = (f - 10) / 6; W.handle([{ t: 'fx', k: 'boom', x: 8 + k * 2.5, y: 6 + (k % 3) * 3, s: 2.4, big: true }]); } });
  await scene('連鎖の爆発 8 つ（第 3 面）', 2, 2.5, (s, f, W) => { if (f >= 10 && f < 58 && (f - 10) % 6 === 0) { const k = (f - 10) / 6; W.handle([{ t: 'fx', k: 'boom', x: 8 + k * 2.5, y: 6 + (k % 3) * 3, s: 2.4, big: true }]); } });
  return out;
});
console.log(JSON.stringify(res, null, 1));
console.error('errs', errs.length, errs.slice(0, 3).join(' | '));
await b.close();
