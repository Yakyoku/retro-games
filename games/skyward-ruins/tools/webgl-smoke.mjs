// Unity の WebGL ビルド（dist/）をヘッドレス Chromium で実際に動かし、
//   ・読み込みが最後まで進むか・コンソールのエラー（Unity の例外を含む）が 0 か
//   ・通常の速さと CPU を 4 倍・6 倍に絞った状態の fps（低スペック機の代わり）
// を記録する。サーバは立てず、Playwright の route でディスクの dist/ をそのまま返す（.br は Node で展開して返す）。
// 使い方: node games/skyward-ruins/tools/webgl-smoke.mjs <dist のパス> [出力 JSON]
// 結果は JSON と標準出力に出す。失敗しても終了コードは 0（CI の判定はせず記録だけ。人が結果を読む）。
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const { chromium } = createRequire(import.meta.url)('playwright');

const dist = path.resolve(process.argv[2] || 'dist');
const outPath = process.argv[3] || path.join(dist, '..', 'webgl-smoke.json');
fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
const ORIGIN = 'https://skyward.smoke';
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.wasm': 'application/wasm', '.data': 'application/octet-stream', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json' };
const result = { at: new Date().toISOString(), dist, loaded: false, started: false, errors: [], warnings: 0, phases: [] };

function serve(urlPath) {
  let p = decodeURIComponent(urlPath.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  let file = path.join(dist, p); if (!file.startsWith(dist) || !fs.existsSync(file)) return null;
  let body = fs.readFileSync(file), name = file;
  if (name.endsWith('.br')) { body = zlib.brotliDecompressSync(body); name = name.slice(0, -3); }
  else if (name.endsWith('.gz')) { body = zlib.gunzipSync(body); name = name.slice(0, -3); }
  return { status: 200, body, headers: { 'content-type': TYPES[path.extname(name)] || 'application/octet-stream', 'cache-control': 'no-store' } };
}

if (!fs.existsSync(path.join(dist, 'index.html'))) { result.errors.push('dist/index.html がありません'); finish(); }
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
await page.route(`${ORIGIN}/**`, route => { const r = serve(new URL(route.request().url()).pathname); return r ? route.fulfill(r) : route.fulfill({ status: 404, body: 'not found' }); });
page.on('console', m => { if (m.type() === 'error') result.errors.push(m.text().slice(0, 300)); else if (m.type() === 'warning') result.warnings++; });
page.on('pageerror', e => result.errors.push('pageerror: ' + String(e.message).slice(0, 300)));

try {
  await page.goto(`${ORIGIN}/`, { waitUntil: 'load', timeout: 60000 });
  const isUnity = await page.evaluate(() => !!document.getElementById('unity-canvas'));
  result.isUnity = isUnity;
  if (!isUnity) { result.errors.push('Unity の WebGL ビルドではありません（制作状況ページ）'); throw 0; }
  await page.waitForFunction(() => !!window.skywardUnity, null, { timeout: 180000 });
  result.loaded = true;
  await page.click('#start', { timeout: 10000 }); result.started = true;
  await page.waitForTimeout(3000);
  // タイトル → ゲーム開始（決定キー）。メニューの作りが変わっても、Enter と Z の両方を送る
  for (const k of ['Enter', 'KeyZ', 'Enter']) { await page.keyboard.press(k); await page.waitForTimeout(800); }
  const cdp = await page.context().newCDPSession(page);
  for (const [label, rate] of [['通常', 1], ['CPU 4 倍遅く', 4], ['CPU 6 倍遅く', 6]]) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    // 撃ちながら左右に動く（20 秒）。その間の描画フレームの間隔を数える
    const fpsP = page.evaluate(ms => new Promise(res => { const t = []; const t0 = performance.now(); (function f(now) { t.push(now); if (now - t0 < ms) requestAnimationFrame(f); else res(t); })(t0); }), 20000);
    const keys = page.evaluate(ms => new Promise(res => { const c = document.getElementById('unity-canvas'); let i = 0; const send = (type, code) => c.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
      const id = setInterval(() => { const dir = (i++ % 8) < 4 ? 'ArrowLeft' : 'ArrowRight'; send('keydown', 'KeyZ'); send('keydown', dir); setTimeout(() => { send('keyup', dir); }, 200); if (i % 5 === 0) { send('keydown', 'KeyX'); setTimeout(() => send('keyup', 'KeyX'), 100); } }, 250);
      setTimeout(() => { clearInterval(id); send('keyup', 'KeyZ'); res(); }, ms); }), 20000);
    const [t] = await Promise.all([fpsP, keys]);
    const gaps = t.slice(1).map((v, i) => v - t[i]).sort((a, b) => a - b);
    const avg = gaps.reduce((a, b) => a + b, 0) / Math.max(1, gaps.length);
    result.phases.push({ label, cpuRate: rate, frames: gaps.length, fpsAvg: +(1000 / avg).toFixed(1), frameMsP50: +gaps[gaps.length >> 1].toFixed(1), frameMsP95: +gaps[Math.floor(gaps.length * 0.95)].toFixed(1), frameMsMax: +gaps[gaps.length - 1].toFixed(1), over100ms: gaps.filter(g => g > 100).length });
    await page.screenshot({ path: outPath.replace(/\.json$/, `-cpu${rate}.png`) });
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
} catch (e) { if (e !== 0) result.errors.push('smoke: ' + String(e && e.message || e).slice(0, 300)); }
await browser.close();
finish();

function finish() {
  result.errorCount = result.errors.length;
  fs.writeFileSync(outPath, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}
