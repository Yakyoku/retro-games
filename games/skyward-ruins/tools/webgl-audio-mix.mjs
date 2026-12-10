// 実ビルドを撃ちながら遊ばせ、ブラウザが実際に出す音（全部の音が混ざった最終出力）の大きさを測る。
// AudioContext の destination へのつなぎを横取りして、途中に測定用の AnalyserNode を挟む（音そのものは変えない）。
// 50ms ごとに最大振幅（ピーク）と RMS を取り、音割れ（|x| ≥ 0.99）の回数と、聞こえの大きさの推移を記録する。
// 使い方: node tools/webgl-audio-mix.mjs <展開した dist> <出力 JSON>   （SEC=40 で長さ）
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const { chromium } = createRequire(import.meta.url)('playwright');
const dist = path.resolve(process.argv[2] || 'dist'), out = path.resolve(process.argv[3] || 'audio-mix.json'), sec = +(process.env.SEC || 40);
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.wasm': 'application/wasm', '.data': 'application/octet-stream', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png' };
const serve = p => { p = decodeURIComponent(p.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(dist, p); if (!f.startsWith(dist) || !fs.existsSync(f)) return null; let b = fs.readFileSync(f), n = f; if (n.endsWith('.br')) { b = zlib.brotliDecompressSync(b); n = n.slice(0, -3); } return { status: 200, body: b, headers: { 'content-type': TYPES[path.extname(n)] || 'application/octet-stream' } }; };
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
await page.addInitScript(() => {
  window.__mix = { buses: [] };
  const conn = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dst, ...rest) {
    if (dst instanceof AudioDestinationNode && !this.__isBus) {
      const ctx = dst.context; let bus = window.__mix.buses.find(b => b.ctx === ctx);
      if (!bus) { const g = ctx.createGain(); g.__isBus = true; const an = ctx.createAnalyser(); an.fftSize = 2048; an.__isBus = true; conn.call(g, an); conn.call(g, dst); bus = { ctx, g, an }; window.__mix.buses.push(bus); }
      return conn.call(this, bus.g, ...rest);
    }
    return conn.call(this, dst, ...rest);
  };
});
await page.route('https://s.x/**', r => { const s = serve(new URL(r.request().url()).pathname); return s ? r.fulfill(s) : r.fulfill({ status: 404, body: '' }); });
await page.goto('https://s.x/'); await page.waitForFunction(() => !!window.skywardUnity, null, { timeout: 180000 });
await page.click('#start'); await page.waitForTimeout(3000); await page.keyboard.press('Enter'); await page.waitForTimeout(2000);
const res = await page.evaluate(async sec => {
  const c = document.getElementById('unity-canvas'); let i = 0; const send = (t, k) => c.dispatchEvent(new KeyboardEvent(t, { code: k, key: k, bubbles: true }));
  const keys = setInterval(() => { const d = (i++ % 8) < 4 ? 'ArrowLeft' : 'ArrowRight'; send('keydown', 'KeyZ'); send('keydown', d); setTimeout(() => send('keyup', d), 200); if (i % 5 === 0) { send('keydown', 'KeyX'); setTimeout(() => send('keyup', 'KeyX'), 100); } }, 250);
  const samples = []; const buf = new Float32Array(2048);
  const t0 = performance.now();
  while (performance.now() - t0 < sec * 1000) {
    await new Promise(r => setTimeout(r, 50));
    const bus = window.__mix.buses[0]; if (!bus) continue;
    bus.an.getFloatTimeDomainData(buf); let pk = 0, ss = 0, clip = 0;
    for (const v of buf) { const a = Math.abs(v); if (a > pk) pk = a; ss += v * v; if (a >= 0.99) clip++; }
    samples.push({ t: +((performance.now() - t0) / 1000).toFixed(2), peak: pk, rms: Math.sqrt(ss / buf.length), clip, state: bus.ctx.state });
  }
  clearInterval(keys); send('keyup', 'KeyZ');
  return { buses: window.__mix.buses.length, samples };
}, sec);
await browser.close();
const s = res.samples.filter(x => x.state === 'running'), db = v => v > 0 ? +(20 * Math.log10(v)).toFixed(1) : -120;
const peaks = s.map(x => x.peak).sort((a, b) => a - b), rmss = s.map(x => x.rms).sort((a, b) => a - b);
const result = { at: new Date().toISOString(), seconds: sec, buses: res.buses, windows: s.length, silentWindows: s.filter(x => x.peak < 0.001).length,
  peakMaxDb: db(peaks[peaks.length - 1] || 0), peakP95Db: db(peaks[Math.floor(peaks.length * 0.95)] || 0), clippedWindows: s.filter(x => x.clip > 0).length, clippedSamples: s.reduce((a, x) => a + x.clip, 0),
  rmsMedianDb: db(rmss[rmss.length >> 1] || 0), rmsP95Db: db(rmss[Math.floor(rmss.length * 0.95)] || 0),
  timeline: s.filter((_, i) => i % 10 === 0).map(x => [x.t, db(x.peak), db(x.rms)]) };
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify(result, null, 2));
const { timeline, ...short } = result; console.log(JSON.stringify(short));
