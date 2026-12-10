// 実ビルドで「撃つ操作 → 音が鳴り始めるまで」の遅れを測る（ヘッドレス Chromium）。
// AudioBufferSourceNode.start を横取りして時刻を記録し、対空キーを押した時刻との差を取る。
// AudioContext の baseLatency・outputLatency（出力までの遅れの目安）も記録する。
// 使い方: node tools/webgl-audio-latency.mjs <展開した dist> <出力 JSON>   （RATE=4 で CPU を遅く）
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const { chromium } = createRequire(import.meta.url)('playwright');
const dist = path.resolve(process.argv[2] || 'dist'), out = path.resolve(process.argv[3] || 'audio-latency.json');
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.wasm': 'application/wasm', '.data': 'application/octet-stream', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png' };
const serve = p => { p = decodeURIComponent(p.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(dist, p); if (!f.startsWith(dist) || !fs.existsSync(f)) return null; let b = fs.readFileSync(f), n = f; if (n.endsWith('.br')) { b = zlib.brotliDecompressSync(b); n = n.slice(0, -3); } return { status: 200, body: b, headers: { 'content-type': TYPES[path.extname(n)] || 'application/octet-stream' } }; };
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
const errors = []; page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
await page.addInitScript(() => {
  window.__starts = []; window.__ctx = [];
  const s = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) { window.__starts.push({ t: performance.now(), when: a[0] || 0, now: this.context.currentTime, dur: this.buffer ? this.buffer.duration : 0 }); return s.apply(this, a); };
  const C = window.AudioContext; window.AudioContext = function (...a) { const c = new C(...a); window.__ctx.push(c); return c; }; window.AudioContext.prototype = C.prototype;
});
await page.route('https://a.x/**', r => { const s = serve(new URL(r.request().url()).pathname); return s ? r.fulfill(s) : r.fulfill({ status: 404, body: '' }); });
await page.goto('https://a.x/'); await page.waitForFunction(() => !!window.skywardUnity, null, { timeout: 180000 });
await page.click('#start'); await page.waitForTimeout(3000); await page.keyboard.press('Enter'); await page.waitForTimeout(5000);
const cdp = await page.context().newCDPSession(page); const rate = +(process.env.RATE || 1);
await cdp.send('Emulation.setCPUThrottlingRate', { rate });
// 対空キーを 0.6 秒おきに 25 回、短く押す。押した時刻から次の音の開始までを数える（押していない間の音は数えない）
const res = await page.evaluate(async () => {
  const c = document.getElementById('unity-canvas'); const send = (t, k) => c.dispatchEvent(new KeyboardEvent(t, { code: k, key: k, bubbles: true }));
  const lat = [], ahead = [];
  for (let i = 0; i < 25; i++) {
    await new Promise(r => setTimeout(r, 600 + Math.random() * 40));   // 描画フレームとの位相をずらす
    const n0 = window.__starts.length, t0 = performance.now(); send('keydown', 'KeyZ');
    await new Promise(r => setTimeout(r, 250)); send('keyup', 'KeyZ');
    // 対空の発射音（air_fire、長さ 0.075 秒）だけを数える。ほかの音（敵の発射・撃破）は混ぜない
    const first = window.__starts.slice(n0).find(s => s.t >= t0 && Math.abs(s.dur - 0.075) < 0.006);
    if (first) { lat.push(+(first.t - t0).toFixed(1)); ahead.push(+((first.when > 0 ? first.when - first.now : 0) * 1000).toFixed(1)); }
    // 押す前の 0.6 秒に発射音が鳴っていたら、押していないのに撃っている（自動連射など）ので記録
    window.__pre = (window.__pre || 0) + window.__starts.filter(s => s.t < t0 && s.t > t0 - 550 && Math.abs(s.dur - 0.075) < 0.006).length;
  }
  const durs = {}; window.__starts.forEach(s => { const k = s.dur.toFixed(3); durs[k] = (durs[k] || 0) + 1; });
  const ctx = window.__ctx[0];
  return { lat, aheadMs: ahead, presses: 25, baseLatency: ctx ? ctx.baseLatency : null, outputLatency: ctx ? ctx.outputLatency : null, sampleRate: ctx ? ctx.sampleRate : null, totalStarts: window.__starts.length, fireBeforePress: window.__pre || 0, durations: durs };
});
await browser.close();
const s = [...res.lat].sort((a, b) => b - a).reverse();
const result = { at: new Date().toISOString(), cpuRate: rate, ...res, heard: res.lat.length, p50ms: s[s.length >> 1], p90ms: s[Math.floor(s.length * 0.9)], maxms: s[s.length - 1], errors };
fs.writeFileSync(out, JSON.stringify(result, null, 2)); console.log(JSON.stringify(result));
