// 実ビルドの 2D で、矢印キーを押してから自機が画面上で動き出すまでの時間と、動き出し・止まりの速さの変化を測る。
// CDP の画面配信（Page.startScreencast）で描画されたフレームを時刻つきで受け取り、自機（画面下の白い機体）の横位置を画像から読む。
// 使い方: node tools/webgl-move-latency.mjs <展開した dist> <出力 JSON> → python3 tools/move-latency-measure.py <出力 JSON>
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const dist = path.resolve(process.argv[2] || 'dist'), out = path.resolve(process.argv[3] || 'move-latency.json');
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.wasm': 'application/wasm', '.data': 'application/octet-stream', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png' };
const serve = p => { p = decodeURIComponent(p.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(dist, p); if (!f.startsWith(dist) || !fs.existsSync(f)) return null; let b = fs.readFileSync(f), n = f; if (n.endsWith('.br')) { b = zlib.brotliDecompressSync(b); n = n.slice(0, -3); } return { status: 200, body: b, headers: { 'content-type': TYPES[path.extname(n)] || 'application/octet-stream' } }; };
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
await page.route('https://m.x/**', r => { const s = serve(new URL(r.request().url()).pathname); return s ? r.fulfill(s) : r.fulfill({ status: 404, body: '' }); });
await page.goto('https://m.x/'); await page.waitForFunction(() => !!window.skywardUnity, null, { timeout: 180000 });
await page.click('#start'); await page.waitForTimeout(3000); await page.keyboard.press('Enter'); await page.waitForTimeout(5000);
const cdp = await page.context().newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', async f => { frames.push({ ts: f.metadata.timestamp * 1000, data: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1, maxWidth: 960, maxHeight: 600 });
await page.waitForTimeout(1500);
// 右を 0.6 秒押して離す → 0.8 秒待つ → 左を 0.6 秒、を 4 回。押した時刻はページの時計（Date.now）で記録
const marks = await page.evaluate(async () => {
  const c = document.getElementById('unity-canvas'); const send = (t, k) => c.dispatchEvent(new KeyboardEvent(t, { code: k, key: k, bubbles: true }));
  const m = []; const wait = ms => new Promise(r => setTimeout(r, ms));
  // 較正用の印：押している間だけ左上の小さな四角を白くする（DOM の変化が画面配信に届くまでの遅れ＝計測側の遅れを差し引くため）
  const mark = document.createElement('div'); mark.style.cssText = 'position:fixed;left:0;top:0;width:16px;height:16px;background:#000;z-index:99999'; document.body.appendChild(mark);
  for (let i = 0; i < 4; i++) for (const k of ['ArrowRight', 'ArrowLeft']) { await wait(800 + Math.random() * 40); m.push({ k, down: Date.now() }); mark.style.background = '#fff'; send('keydown', k); await wait(600); m[m.length - 1].up = Date.now(); mark.style.background = '#000'; send('keyup', k); }
  await wait(800); return m;
});
await cdp.send('Page.stopScreencast'); await browser.close();
// フレームの画像と時刻を書き出す（自機の位置の読み取りと集計は tools/move-latency-measure.py）
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out.replace(/\.json$/, '-raw.json'), JSON.stringify({ marks, frames: frames.map(f => ({ ts: f.ts })) }));
fs.mkdirSync(out.replace(/\.json$/, '-frames'), { recursive: true });
frames.forEach((f, i) => fs.writeFileSync(path.join(out.replace(/\.json$/, '-frames'), `${String(i).padStart(4, '0')}_${Math.round(f.ts)}.png`), Buffer.from(f.data, 'base64')));
console.log(JSON.stringify({ frames: frames.length, marks: marks.length }));
