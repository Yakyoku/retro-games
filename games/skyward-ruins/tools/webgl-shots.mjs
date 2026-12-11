// Unity の WebGL ビルド（CI の成果物 skyward-ruins-webgl を展開したもの）を、ヘッドレス Chromium で
// 画面ごとに操作して撮影する。サーバは立てず、Playwright の route でディスクのファイルを返す（.br は展開）。
// 使い方: node tools/webgl-shots.mjs <展開した dist> <出力フォルダ> [幅x高さ]
// 撮る場面：タイトル、設定、3D のプレイ（開始直後・数秒後）、一時停止。各場面で fps とコンソールのエラーも記録。
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const { chromium } = createRequire(import.meta.url)('playwright');

const dist = path.resolve(process.argv[2] || 'dist');
const out = path.resolve(process.argv[3] || 'shots'); fs.mkdirSync(out, { recursive: true });
const [vw, vh] = (process.argv[4] || '960x600').split('x').map(Number);
const ORIGIN = 'https://skyward.shots';
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.wasm': 'application/wasm', '.data': 'application/octet-stream', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png' };
function serve(p) {
  p = decodeURIComponent(p.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const file = path.join(dist, p); if (!file.startsWith(dist) || !fs.existsSync(file)) return null;
  let body = fs.readFileSync(file), name = file;
  if (name.endsWith('.br')) { body = zlib.brotliDecompressSync(body); name = name.slice(0, -3); }
  return { status: 200, body, headers: { 'content-type': TYPES[path.extname(name)] || 'application/octet-stream' } };
}

// 場面ごとの手順。key は Playwright のキー名、wait はミリ秒、shot は撮影名
const scenes = {
  title: [{ shot: 'title' }],
  // 設定はタイトルのメニューの 6 行目（↓ 5 回）。12/11 まで ↓ 6 回でハイスコアを撮っていた
  settings: [{ key: 'ArrowDown', n: 5 }, { key: 'Enter' }, { wait: 800 }, { shot: 'settings' }],
  play3d: [{ key: 'ArrowDown' }, { wait: 500 }, { shot: 'before3d' }, { key: 'Enter' }, { wait: 4000 }, { shot: 'play3d-start' }, { fire: 6000 }, { shot: 'play3d-6s' }, { fps: 8000, label: '3D 通常' }, { key: 'Escape' }, { wait: 800 }, { shot: 'pause3d' }],
  settingsP: [{ key: 'ArrowDown', n: 5 }, { wait: 300 }, { key: 'Enter' }, { wait: 800 }, { shot: 'set-0' }, { key: 'ArrowDown', n: 6 }, { wait: 300 }, { shot: 'set-6' }, { key: 'ArrowDown', n: 6 }, { wait: 300 }, { shot: 'set-12' }, { key: 'ArrowDown', n: 6 }, { wait: 300 }, { shot: 'set-18' }],
  menu: [{ key: 'ArrowDown' }, { wait: 500 }, { shot: 'menu-down1' }, { key: 'ArrowDown' }, { wait: 500 }, { shot: 'menu-down2' }],
  // タッチ（スマホ縦 390×844 の座標。対空ボタンは右下の上、対地はその左下、左 55% が移動の領域）
  touch2d: [{ tap: [195, 332] }, { wait: 4000 }, { shot: 'touch2d-start' }, { touchPlay: 5000 }, { shot: 'touch2d-5s' }],
  // 連続撮影（動きの確認用）：撃ちながら左右に動き、burst.every ミリ秒ごとに n 枚撮る → 並べて見る
  strip2d: [{ key: 'Enter' }, { wait: 4000 }, { fire: 9000 }, { burst: { n: 16, every: 120, name: 'strip2d' } }],
  strip3d: [{ key: 'ArrowDown' }, { wait: 500 }, { key: 'Enter' }, { wait: 4000 }, { fire: 9000 }, { burst: { n: 16, every: 150, name: 'strip3d' } }],
  // WebXR の確認（偽の navigator.xr：immersive-vr に対応と答え、requestSession は記録して断る）。
  // タイトルの VR 開始 → 断られたときの案内、設定に VR 専用の行が出るかを撮る
  xr: [{ shot: 'xr-title' }, { key: 'ArrowDown', n: 4 }, { wait: 300 }, { shot: 'xr-menu-vr' }, { key: 'Enter' }, { wait: 1500 }, { shot: 'xr-after-request' }, { xrlog: 1 },
       { key: 'ArrowDown' }, { wait: 300 }, { key: 'Enter' }, { wait: 800 }, { key: 'ArrowDown', n: 12 }, { wait: 300 }, { shot: 'xr-settings-12' }, { key: 'ArrowDown', n: 6 }, { wait: 300 }, { shot: 'xr-settings-18' }],
  // 偽の XRSession を受け入れて VR に入る：タイトル（VR 中）→ VR で遊ぶ → プレイ中 → 一時停止。描画フレーム数とエラーを記録
  xrvr: [{ key: 'ArrowDown', n: 4 }, { wait: 300 }, { key: 'Enter' }, { wait: 3000 }, { shot: 'xrvr-title' }, { xrlog: 1 }, { key: 'Enter' }, { wait: 5000 }, { shot: 'xrvr-play' }, { fps: 5000, label: 'VR（偽）' }, { key: 'Escape' }, { wait: 800 }, { shot: 'xrvr-pause' }, { xrlog: 1 }],
  // 偽のコントローラーで VR の操作：左スティックで右→左に動き、右トリガーで対空を撃つ（得点が増えるか）
  xrvrpad: [{ key: 'ArrowDown', n: 4 }, { wait: 300 }, { key: 'Enter' }, { wait: 3000 }, { shot: 'pad-vrtitle' }, { key: 'Enter' }, { wait: 5000 }, { padsOn: 1 }, { wait: 500 }, { shot: 'pad-start' },
    { pad: { hand: 'left', axes: [0, 0, 1, 0] } }, { wait: 2500 }, { shot: 'pad-right' }, { pad: { hand: 'left', axes: [0, 0, -1, 0] } }, { wait: 2500 }, { shot: 'pad-left' }, { pad: { hand: 'left', axes: [0, 0, 0, 0] } },
    { pad: { hand: 'right', button: 0, value: 1 } }, { wait: 6000 }, { shot: 'pad-fire' }, { pad: { hand: 'right', button: 0, value: 0 } }, { xrlog: 1 }],
  // タッチのボタンの大きさ・位置（画面の大きさと DSF＝端末の画素比を変えて撮る）：キーで開始 → 移動の領域を 1 回触ってタッチ表示にする
  touchfit: [{ key: 'Enter' }, { wait: 4000 }, { tap: 'move' }, { wait: 600 }, { shot: 'touchfit' }],
  play2d: [{ key: 'Enter' }, { wait: 4000 }, { fire: 6000 }, { shot: 'play2d-6s' }, { fps: 8000, label: '2D 通常' }],
};
const which = (process.env.SCENES || Object.keys(scenes).join(',')).split(',');
const report = { at: new Date().toISOString(), viewport: `${vw}x${vh}`, scenes: {} };
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
for (const name of which) {
  const r = { errors: [], fps: [] }; report.scenes[name] = r;
  const touchScene = name.startsWith('touch');
  const page = await browser.newPage({ viewport: { width: vw, height: vh }, hasTouch: touchScene, isMobile: touchScene, deviceScaleFactor: +(process.env.DSF || 1) });
  await page.route(`${ORIGIN}/**`, route => { const s = serve(new URL(route.request().url()).pathname); return s ? route.fulfill(s) : route.fulfill({ status: 404, body: '' }); });
  page.on('console', m => { if (m.type() === 'error') r.errors.push(m.text().slice(0, 300)); });
  if (name.startsWith('xr')) await page.addInitScript(accept => {
    window.__xrCalls = []; window.__xrAccept = accept;
    const xr = { isSessionSupported: m => { window.__xrCalls.push('isSessionSupported:' + m); return Promise.resolve(m === 'immersive-vr'); },
      requestSession: (m, o) => { window.__xrCalls.push('requestSession:' + m + ':' + JSON.stringify(o || {}));
        if (!window.__xrAccept) return Promise.reject(new DOMException('テスト用：VR は開けません', 'NotSupportedError'));
        // 偽の XRSession：左右の目（各 800×800、横並び）の姿勢を毎フレーム返す。頭は高さ 1.6m・正面向きで止まっている
        const W = 800, H = 800, f = 1 / Math.tan(Math.PI / 4), n = 0.1, fa = 1000;
        const proj = new Float32Array([f, 0, 0, 0, 0, f, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, 2 * fa * n / (n - fa), 0]);
        const view = (eye, x) => ({ eye, projectionMatrix: proj, transform: { matrix: new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, x,1.6,0,1]), position: { x, y: 1.6, z: 0, w: 1 }, orientation: { x: 0, y: 0, z: 0, w: 1 } } });
        const handlers = {};
        // 偽のコントローラー（xr-standard：buttons[0]=トリガー 1=グリップ 4=A/X 5=B/Y、axes[2],[3]=スティック）。値は __xrPad をテストから書き換える
        const pad = () => ({ axes: [0, 0, 0, 0], buttons: Array.from({ length: 6 }, () => ({ pressed: false, touched: false, value: 0 })) });
        window.__xrPad = { left: pad(), right: pad() };
        const src = h => ({ handedness: h, targetRayMode: 'tracked-pointer', profiles: ['oculus-touch-v3'], gripSpace: { h, k: 'grip' }, targetRaySpace: { h, k: 'ray' }, get gamepad() { return window.__xrPad[h]; } });
        // コントローラーの光線はメニューを指すと選択が動くので、テストから __xrPadsOn を立てた時だけ見せる
        const inputs = [src('left'), src('right')];
        const session = { renderState: {}, get inputSources() { return window.__xrPadsOn ? inputs : []; }, visibilityState: 'visible', enabledFeatures: ['local-floor'],
          updateRenderState(o) { Object.assign(this.renderState, o); },
          addEventListener(t, h) { (handlers[t] = handlers[t] || []).push(h); }, removeEventListener() {},
          requestReferenceSpace: t => { window.__xrCalls.push('requestReferenceSpace:' + t); return Promise.resolve({ type: t }); },
          requestAnimationFrame: cb => requestAnimationFrame(t => { window.__xrFrames = (window.__xrFrames || 0) + 1; cb(t, frame); }),
          cancelAnimationFrame: id => cancelAnimationFrame(id),
          end() { window.__xrCalls.push('end'); (handlers.end || []).forEach(h => h({ session })); return Promise.resolve(); } };
        const frame = { session, getViewerPose: () => ({ views: [view('left', -0.032), view('right', 0.032)], transform: view('none', 0).transform }), getPose: sp => sp && sp.h ? { transform: { position: { x: sp.h === 'left' ? -0.2 : 0.2, y: 1.1, z: -0.35, w: 1 }, orientation: { x: 0, y: 0, z: 0, w: 1 }, matrix: new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, sp.h === 'left' ? -0.2 : 0.2,1.1,-0.35,1]) } } : null };
        window.XRWebGLLayer = class { constructor() { this.framebuffer = null; this.framebufferWidth = 2 * W; this.framebufferHeight = H; }
          getViewport(v) { return { x: v.eye === 'right' ? W : 0, y: 0, width: W, height: H }; } static getNativeFramebufferScaleFactor() { return 1; } };
        window.__xrSession = session;
        return Promise.resolve(session); },
      addEventListener() {}, removeEventListener() {} };
    Object.defineProperty(navigator, 'xr', { value: xr, configurable: true });
  }, name.startsWith('xrvr'));
  page.on('pageerror', e => r.errors.push('pageerror: ' + String(e.message).slice(0, 300)));
  try {
    await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.skywardUnity, null, { timeout: 180000 });
    if (touchScene) await page.tap('#start'); else await page.click('#start');
    await page.waitForTimeout(3500);
    const cdp = touchScene ? await page.context().newCDPSession(page) : null;
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p[0], y: p[1], id: i })) });
    for (const st of scenes[name]) {
      if (st.key) for (let i = 0; i < (st.n || 1); i++) { await page.keyboard.press(st.key); await page.waitForTimeout(250); }
      if (st.wait) await page.waitForTimeout(st.wait);
      if (st.tap === 'move') st.tap = [vw * 0.2, vh * 0.5];
      if (st.tap) { await touch('touchStart', [st.tap]); await page.waitForTimeout(120); await touch('touchEnd', []); await page.waitForTimeout(300); }
      if (st.touchPlay) { // 左手で移動の指を左右に動かしながら、右手で対空ボタンを押し続ける（2 本指）
        const air = [vw - 75, vh - 165];
        for (let t = 0; t <= st.touchPlay; t += 100) { const dx = Math.sin(t / 600) * 50; await touch(t === 0 ? 'touchStart' : 'touchMove', [[110 + dx, vh - 250], air]); await page.waitForTimeout(100); }
        await page.screenshot({ path: path.join(out, 'touch-holding.png') });
        await touch('touchEnd', []);
      }
      if (st.shot) await page.screenshot({ path: path.join(out, st.shot + '.png') });
      if (st.fire) { // 撃ちながら左右に動く
        await page.keyboard.down('KeyZ');
        for (let t = 0; t < st.fire; t += 500) { const k = (t / 500) % 4 < 2 ? 'ArrowLeft' : 'ArrowRight'; await page.keyboard.down(k); await page.waitForTimeout(300); await page.keyboard.up(k); await page.waitForTimeout(200); }
        await page.keyboard.up('KeyZ');
      }
      if (st.padsOn) await page.evaluate(() => { window.__xrPadsOn = true; });
      if (st.pad) await page.evaluate(p => { const g = window.__xrPad[p.hand]; if (p.axes) g.axes = p.axes; if (p.button !== undefined) { const b = g.buttons[p.button]; b.value = p.value; b.pressed = p.value > 0.5; b.touched = p.value > 0; } }, st.pad);
      if (st.xrlog) { r.xrCalls = await page.evaluate(() => window.__xrCalls || []); r.xrFrames = await page.evaluate(() => window.__xrFrames || 0); r.flow = await page.evaluate(() => document.documentElement.getAttribute('data-sr-flow')); }
      if (st.burst) { // 撮る間も撃ち続け、左右に切り返す（傾き・旋回・爆発の流れを見る）
        const b = st.burst; await page.keyboard.down('KeyZ');
        for (let i = 0; i < b.n; i++) {
          const k = Math.floor(i / 4) % 2 ? 'ArrowRight' : 'ArrowLeft'; await page.keyboard.down(k);
          const t0 = Date.now(); await page.screenshot({ path: path.join(out, `${b.name}-${String(i).padStart(2, '0')}.png`) });
          await page.waitForTimeout(Math.max(0, b.every - (Date.now() - t0))); await page.keyboard.up(k);
        }
        await page.keyboard.up('KeyZ');
      }
      if (st.fps) {
        const t = await page.evaluate(ms => new Promise(res => { const a = []; const t0 = performance.now(); (function f(n) { a.push(n); if (n - t0 < ms) requestAnimationFrame(f); else res(a); })(t0); }), st.fps);
        const g = t.slice(1).map((v, i) => v - t[i]).sort((x, y) => x - y);
        r.fps.push({ label: st.label, fpsAvg: +(1000 * g.length / (t[t.length - 1] - t[0])).toFixed(1), p95: +g[Math.floor(g.length * 0.95)].toFixed(1), max: +g[g.length - 1].toFixed(1) });
      }
    }
  } catch (e) { r.errors.push('shots: ' + String(e.message || e).slice(0, 300)); }
  await page.close();
}
await browser.close();
fs.writeFileSync(path.join(out, 'shots.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
