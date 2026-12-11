// 実ビルドの画面を録る（CDP の画面配信で約 30 コマ/秒、PNG を時刻つきで書き出す）。タイトルのメニュー操作を指定でき、
// 練習（エリア選択）で好きなエリアから始めて、撃ちながら左右に動く自動操作の間を録る。
// MENU の 1 つを click:x:y にするとその位置をマウスで押す。move:x:y はマウスを動かすだけ、shot:名前 はその時点の画面を <出力>/名前.png に保存
// WAIT=キーの間隔ms（既定 400。取りこぼすなら 800）。POST=録画の後に送るキー（wait:ミリ秒、until:状態＝<html data-sr-flow> がその値（result・title など）になるまで待つ、blur/focus＝ウィンドウのフォーカス、hide/show＝タブを隠す・戻す も使える）
// 使い方: MENU="ArrowDown,ArrowDown,ArrowRight,ArrowRight,ArrowDown,ArrowRight,ArrowRight,ArrowUp,ArrowUp,ArrowUp,Enter" SEC=20 \
//          node tools/webgl-record.mjs <展開した dist> <出力フォルダ>   （上の例は 練習・エリア 3 の 2D）
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const { chromium } = createRequire(import.meta.url)('playwright');
const dist = path.resolve(process.argv[2] || 'dist'), outDir = path.resolve(process.argv[3] || 'record'); fs.mkdirSync(outDir, { recursive: true });
const menu = (process.env.MENU || 'Enter').split(',').filter(Boolean), sec = +(process.env.SEC || 20), idle = process.env.IDLE === '1';
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.wasm': 'application/wasm', '.data': 'application/octet-stream', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png' };
const serve = p => { p = decodeURIComponent(p.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(dist, p); if (!f.startsWith(dist) || !fs.existsSync(f)) return null; let b = fs.readFileSync(f), n = f; if (n.endsWith('.br')) { b = zlib.brotliDecompressSync(b); n = n.slice(0, -3); } return { status: 200, body: b, headers: { 'content-type': TYPES[path.extname(n)] || 'application/octet-stream' } }; };
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
const errors = []; page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
await page.route('https://r.x/**', r => { const s = serve(new URL(r.request().url()).pathname); return s ? r.fulfill(s) : r.fulfill({ status: 404, body: '' }); });
await page.goto('https://r.x/'); await page.waitForFunction(() => !!window.skywardUnity, null, { timeout: 180000 });
await page.click('#start'); await page.waitForTimeout(6000);   // タイトルのメニューが操作を受け付けるまで待つ
for (const [i, k] of menu.entries()) { if (i === menu.length - 1) await page.screenshot({ path: path.join(outDir, 'before-last-key.png') }); if (k.startsWith('move:')) { const [x, y] = k.slice(5).split(':').map(Number); await page.mouse.move(x, y, { steps: 8 }); } else if (k.startsWith('shot:')) { await page.screenshot({ path: path.join(outDir, k.slice(5) + '.png') }); } else if (k.startsWith('click:')) { const [x, y] = k.slice(6).split(':').map(Number); await page.mouse.click(x, y); } else await page.keyboard.press(k); await page.waitForTimeout(+(process.env.WAIT || 400)); }
await page.screenshot({ path: path.join(outDir, 'after-menu.png') });
await page.waitForTimeout(4000);
const cdp = await page.context().newCDPSession(page); let n = 0;
cdp.on('Page.screencastFrame', f => { fs.writeFileSync(path.join(outDir, `${String(n++).padStart(4, '0')}_${Math.round(f.metadata.timestamp * 1000)}.png`), Buffer.from(f.data, 'base64')); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1, maxWidth: 960, maxHeight: 600 });
// IDLE=1 なら操作しない（地上物の動きだけを見る）。既定は撃ちながら左右に動く
// DOM へ KeyboardEvent を送る方法は Unity に届かなかった（12/10 自機が動かず得点 0）→ Playwright の実キー入力で
const t0 = Date.now();
// 撃つキーは押しっぱなしにせず叩く（古いビルドは再出撃の直後に全部を離すまで動けなかった。Core/InputGate で直した）
if (!idle) { for (let i = 0; Date.now() - t0 < sec * 1000; i++) { if (process.env.STOP_AT && await page.evaluate(f => document.documentElement.dataset.srFlow === f, process.env.STOP_AT)) break; const d = (i % 8) < 4 ? 'ArrowLeft' : 'ArrowRight'; await page.keyboard.down(d); await page.keyboard.down('KeyZ'); await page.waitForTimeout(200); await page.keyboard.up(d); await page.keyboard.up('KeyZ'); if (i % 4 === 0) await page.keyboard.press('KeyX'); await page.waitForTimeout(50); } }
else await page.waitForTimeout(sec * 1000);
await cdp.send('Page.stopScreencast');
// POST=録画の後に送るキー（MENU と同じ書き方。結果の画面からタイトルへ戻ってハイスコアを見る、など）
const keyStep = async k => { if (k.startsWith('move:')) { const [x, y] = k.slice(5).split(':').map(Number); await page.mouse.move(x, y, { steps: 8 }); } else if (k.startsWith('shot:')) { await page.screenshot({ path: path.join(outDir, k.slice(5) + '.png') }); } else if (k.startsWith('click:')) { const [x, y] = k.slice(6).split(':').map(Number); await page.mouse.click(x, y); } else if (k.startsWith('wait:')) { await page.waitForTimeout(+k.slice(5)); }
  else if (k.startsWith('until:')) { await page.waitForFunction(f => document.documentElement.dataset.srFlow === f, k.slice(6), { timeout: 600000 }).catch(() => console.error('until: 時間切れ ' + k)); }
  else if (k === 'blur' || k === 'focus') { await page.evaluate(t => window.dispatchEvent(new Event(t)), k); }
  else if (k === 'hide' || k === 'show') { await page.evaluate(h => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => h ? 'hidden' : 'visible' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, k === 'hide'); }
  else await page.keyboard.press(k); await page.waitForTimeout(+(process.env.WAIT || 400)); };
for (const k of (process.env.POST || '').split(',').filter(Boolean)) await keyStep(k);
await browser.close();
console.log(JSON.stringify({ frames: n, errors }));
