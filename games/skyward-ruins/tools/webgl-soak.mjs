// Unity の WebGL ビルドを長く遊ばせ、メモリが増え続けないか・エラーが出ないかを調べる（耐久の確認）。
// 撃ちながら左右に動き、ゲームオーバーでタイトル・結果に戻ったら始め直す（タイトル⇔ゲームの往復を何度も起こす）。
// 15 秒ごとに WebAssembly のメモリ・JS のヒープ・DOM の数・ゲームの状態を記録する。
// 使い方: SOAK_MIN=6 node tools/webgl-soak.mjs <展開した dist> <出力 JSON>
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const { chromium } = createRequire(import.meta.url)('playwright');

const dist = path.resolve(process.argv[2] || 'dist');
const outPath = path.resolve(process.argv[3] || 'webgl-soak.json'); fs.mkdirSync(path.dirname(outPath), { recursive: true });
const minutes = +(process.env.SOAK_MIN || 6);
const ORIGIN = 'https://skyward.soak';
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.wasm': 'application/wasm', '.data': 'application/octet-stream', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json' };
function serve(urlPath) {
  let p = decodeURIComponent(urlPath.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const file = path.join(dist, p); if (!file.startsWith(dist) || !fs.existsSync(file)) return null;
  let body = fs.readFileSync(file), name = file;
  if (name.endsWith('.br')) { body = zlib.brotliDecompressSync(body); name = name.slice(0, -3); }
  return { status: 200, body, headers: { 'content-type': TYPES[path.extname(name)] || 'application/octet-stream' } };
}
const result = { at: new Date().toISOString(), minutes, errors: [], samples: [], restarts: 0, flowChanges: 0 };
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
await page.route(`${ORIGIN}/**`, route => { const r = serve(new URL(route.request().url()).pathname); return r ? route.fulfill(r) : route.fulfill({ status: 404, body: '' }); });
page.on('console', m => { if (m.type() === 'error') result.errors.push(m.text().slice(0, 300)); });
page.on('pageerror', e => result.errors.push('pageerror: ' + String(e.message).slice(0, 300)));
const cdp = await page.context().newCDPSession(page);
try {
  await page.goto(`${ORIGIN}/`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => !!window.skywardUnity, null, { timeout: 180000 });
  await page.click('#start', { timeout: 10000 }); await page.waitForTimeout(3000);
  await page.keyboard.press('Enter'); await page.waitForTimeout(3000);
  // ページの中で撃ちながら左右に動き続ける（Playwright の往復を挟まず、時間どおりに入力する）
  await page.evaluate(() => { const c = document.getElementById('unity-canvas'); let i = 0; const send = (type, code) => c.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
    window.__soakKeys = setInterval(() => { const dir = (i++ % 8) < 4 ? 'ArrowLeft' : 'ArrowRight'; send('keydown', 'KeyZ'); send('keydown', dir); setTimeout(() => send('keyup', dir), 200); if (i % 5 === 0) { send('keydown', 'KeyX'); setTimeout(() => send('keyup', 'KeyX'), 100); } }, 250); });
  const t0 = Date.now(); let lastFlow = null, nextSample = 0;
  while (Date.now() - t0 < minutes * 60000) {
    const flow = await page.evaluate(() => document.documentElement.getAttribute('data-sr-flow'));
    if (flow !== lastFlow) { result.flowChanges++; lastFlow = flow; }
    // 状態を知らせない古いビルドでは、10 秒ごとに決定キーを送ってタイトル・結果から始め直す（遊んでいる間の決定キーは何もしない）
    if (flow === null && (Date.now() - t0) % 10000 < 1100) { result.restarts++; await page.keyboard.press('Enter'); }
    if (flow === 'title' || flow === 'result') { result.restarts++; await page.keyboard.press('Enter'); await page.waitForTimeout(flow === 'title' ? 3000 : 1200); }
    if (Date.now() - t0 >= nextSample) {
      nextSample += 15000;
      const heap = await cdp.send('Runtime.getHeapUsage');
      const m = await page.evaluate(() => { const M = window.skywardUnity && window.skywardUnity.Module; const buf = M && (M.HEAP8 || (M.wasmMemory && M.wasmMemory.buffer)); return { wasmMB: buf ? +((buf.byteLength || buf.length) / 1048576).toFixed(1) : null, dom: document.getElementsByTagName('*').length }; });
      result.samples.push({ sec: Math.round((Date.now() - t0) / 1000), flow, wasmMB: m.wasmMB, jsHeapMB: +(heap.usedSize / 1048576).toFixed(1), dom: m.dom, errors: result.errors.length });
      console.log(JSON.stringify(result.samples[result.samples.length - 1]));
    }
    await page.waitForTimeout(1000);
  }
  await page.screenshot({ path: outPath.replace(/\.json$/, '.png') });
} catch (e) { result.errors.push('soak: ' + String(e && e.message || e).slice(0, 300)); }
await browser.close();
const s = result.samples, half = s.slice(Math.floor(s.length / 2));
// 後半の JS ヒープの傾き（MB/分）：前半は読み込み直後の増え方が混ざるので後半で見る
if (half.length > 2) { const a = half[0], b = half[half.length - 1]; result.jsHeapSlopeMBperMin = +((b.jsHeapMB - a.jsHeapMB) / ((b.sec - a.sec) / 60)).toFixed(2); result.wasmGrowMB = +(b.wasmMB - s[0].wasmMB).toFixed(1); }
result.errorCount = result.errors.length;
fs.writeFileSync(outPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ restarts: result.restarts, flowChanges: result.flowChanges, jsHeapSlopeMBperMin: result.jsHeapSlopeMBperMin, wasmGrowMB: result.wasmGrowMB, errorCount: result.errorCount }));
process.exit(0);
