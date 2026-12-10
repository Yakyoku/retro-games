// 実ビルドを CPU 4 倍遅くして撃ちながら 15 秒遊ばせ、Chrome の CPU プロファイラで時間の内訳を出す
// （ネイティブ＝描画など・wasm＝ゲーム本体・WebGL 呼び出し・音・GC・ほかの JS）。引っかかりの原因の当たりを付ける。
// 使い方: node tools/webgl-profile.mjs <展開した dist> <出力 JSON>   （RATE=6 で遅さを変える。SYMBOLS=<*.symbols.json> で wasm の関数名を引く＝CI の成果物 skyward-ruins-webgl-symbols）
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const { chromium } = createRequire(import.meta.url)('playwright');
const dist = process.argv[2], out = process.argv[3];
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.wasm': 'application/wasm', '.data': 'application/octet-stream', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png' };
const serve = p => { p = decodeURIComponent(p.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(dist, p); if (!fs.existsSync(f)) return null; let b = fs.readFileSync(f), n = f; if (n.endsWith('.br')) { b = zlib.brotliDecompressSync(b); n = n.slice(0, -3); } return { status: 200, body: b, headers: { 'content-type': TYPES[path.extname(n)] || 'application/octet-stream' } }; };
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
await page.route('https://t.x/**', r => { const s = serve(new URL(r.request().url()).pathname); return s ? r.fulfill(s) : r.fulfill({ status: 404, body: '' }); });
await page.goto('https://t.x/'); await page.waitForFunction(() => !!window.skywardUnity, null, { timeout: 180000 });
await page.click('#start'); await page.waitForTimeout(3000); await page.keyboard.press('Enter'); await page.waitForTimeout(4000);
const cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: +(process.env.RATE || 4) });
await page.evaluate(() => { const c = document.getElementById('unity-canvas'); let i = 0; const send = (t, k) => c.dispatchEvent(new KeyboardEvent(t, { code: k, key: k, bubbles: true }));
  setInterval(() => { const d = (i++ % 8) < 4 ? 'ArrowLeft' : 'ArrowRight'; send('keydown', 'KeyZ'); send('keydown', d); setTimeout(() => send('keyup', d), 200); if (i % 5 === 0) { send('keydown', 'KeyX'); setTimeout(() => send('keyup', 'KeyX'), 100); } }, 250); });
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 }); await cdp.send('Profiler.start');
await page.waitForTimeout(15000);
const { profile } = await cdp.send('Profiler.stop');
const byId = {}; profile.nodes.forEach(n => byId[n.id] = n); const cnt = {}; profile.samples.forEach(id => cnt[id] = (cnt[id] || 0) + 1);
const gl = /^(bufferSubData|bindBuffer|drawElements|drawArrays|bindTexture|invalidateFramebuffer|fenceSync|uniform|vertexAttrib|useProgram|texSubImage|clientWaitSync|deleteSync|bindVertexArray|enable|disable|viewport|clear|blend|depth|colorMask|bindFramebuffer|scissor|activeTexture|bufferData|drawBuffers|cullFace|frontFace|stencil|getError|_gl)/;
const cat = {}; let tot = 0;
for (const [id, c] of Object.entries(cnt)) { const n = byId[id].callFrame.functionName; let k;
  if (n === '(program)') k = 'ネイティブ（描画など）'; else if (n === '(idle)') k = '待ち'; else if (n === '(garbage collector)') k = 'GC';
  else if (/^wasm-function|js-to-wasm|wasm-to-js/.test(n)) k = 'wasm（ゲーム本体）'; else if (gl.test(n)) k = 'WebGL 呼び出し';
  else if (/createBufferSource|AudioBuffer|connect|Gain/i.test(n)) k = '音'; else k = 'ほかの JS';
  cat[k] = (cat[k] || 0) + c; tot += c; }
// wasm の関数ごとの時間（上位 20）。関数名のファイルがあれば名前に置き換える
let names = {}; if (process.env.SYMBOLS) { let t = fs.readFileSync(process.env.SYMBOLS); if (process.env.SYMBOLS.endsWith('.br')) t = zlib.brotliDecompressSync(t); names = JSON.parse(t); }
const wf = {}; for (const [id, c] of Object.entries(cnt)) { const n = byId[id].callFrame.functionName; const m = /^wasm-function\[(\d+)\]$/.exec(n); if (m) wf[m[1]] = (wf[m[1]] || 0) + c; }
const topWasm = Object.entries(wf).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([i, c]) => ({ fn: names[i] || 'wasm-function[' + i + ']', percent: +(c / Math.max(1, Object.values(cnt).reduce((a, b) => a + b, 0)) * 100).toFixed(2) }));
const share = Object.fromEntries(Object.entries(cat).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, +(v / tot * 100).toFixed(1)]));
fs.writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), cpuRate: +(process.env.RATE || 4), seconds: +((profile.endTime - profile.startTime) / 1e6).toFixed(1), samples: tot, sharePercent: share, topWasm }, null, 2));
console.log(JSON.stringify(share));
await browser.close();
