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
  // RATES=1,4,4,6 のように指定すると同じ遅さを何度も測れる（ぶれの大きさを見る）
  const rates = (process.env.RATES || '1,4,6').split(',').map(Number);
  for (const [pi, rate] of rates.entries()) { const label = rate === 1 ? '通常' : `CPU ${rate} 倍遅く`;
    // ゲームが <html data-sr-flow> で状態を知らせるビルドなら、遊んでいない（タイトル・結果）ときは始め直してから測る
    const flowNow = () => page.evaluate(() => document.documentElement.getAttribute('data-sr-flow'));
    for (let tries = 0; tries < 12; tries++) {
      const f = await flowNow();
      if (f === null || f === 'playing') break;
      await page.keyboard.press(f === 'paused' ? 'Escape' : 'Enter'); await page.waitForTimeout(f === 'title' ? 2500 : 900);
    }
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    // 撃ちながら左右に動く（20 秒）。その間の描画フレームの間隔を数える
    const fpsP = page.evaluate(ms => new Promise(res => { const t = [], fl = []; const t0 = performance.now(); const el = document.documentElement; (function f(now) { t.push(now); fl.push(el.getAttribute('data-sr-flow')); if (now - t0 < ms) requestAnimationFrame(f); else res({ t, fl }); })(t0); }), 20000);
    const keys = page.evaluate(ms => new Promise(res => { const c = document.getElementById('unity-canvas'); let i = 0; const send = (type, code) => c.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
      const id = setInterval(() => { const dir = (i++ % 8) < 4 ? 'ArrowLeft' : 'ArrowRight'; send('keydown', 'KeyZ'); send('keydown', dir); setTimeout(() => { send('keyup', dir); }, 200); if (i % 5 === 0) { send('keydown', 'KeyX'); setTimeout(() => send('keyup', 'KeyX'), 100); } }, 250);
      setTimeout(() => { clearInterval(id); send('keyup', 'KeyZ'); res(); }, ms); }), 20000);
    const [{ t, fl }] = await Promise.all([fpsP, keys]);
    // 状態が分かるビルドでは、遊んでいるフレームだけを数える（タイトルの 3D 背景や結果画面を混ぜない）
    const known = fl.some(x => x !== null);
    const use = i => !known || (fl[i] === 'playing' && fl[i + 1] === 'playing');
    const raw = t.slice(1).map((v, i) => use(i) ? v - t[i] : -1);
    const flows = {}; fl.forEach(x => { flows[x || '不明'] = (flows[x || '不明'] || 0) + 1; });
    // 引っかかり（100ms 超）がいつ起きたか：区間の始めからの秒と、2 秒ごとの回数
    const hitchAt = [], per2s = new Array(10).fill(0);
    raw.forEach((g, i) => { if (g > 100) { const sec = (t[i + 1] - t[0]) / 1000; hitchAt.push([+sec.toFixed(2), Math.round(g)]); per2s[Math.min(9, Math.floor(sec / 2))]++; } });
    const gaps = raw.filter(g => g >= 0).sort((a, b) => a - b);
    if (!gaps.length) { result.phases.push({ label, cpuRate: rate, frames: 0, flows }); continue; }
    const avg = gaps.reduce((a, b) => a + b, 0) / Math.max(1, gaps.length);
    result.phases.push({ label, cpuRate: rate, frames: gaps.length, fpsAvg: +(1000 / avg).toFixed(1), frameMsP50: +gaps[gaps.length >> 1].toFixed(1), frameMsP95: +gaps[Math.floor(gaps.length * 0.95)].toFixed(1), frameMsMax: +gaps[gaps.length - 1].toFixed(1), over100ms: gaps.filter(g => g > 100).length, hitchPer2s: per2s, hitchAt: hitchAt.slice(0, 80), flows, playingOnly: known });
    await page.screenshot({ path: outPath.replace(/\.json$/, (rates.indexOf(rate) === pi ? `-cpu${rate}.png` : `-cpu${rate}-${pi}.png`)) });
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
