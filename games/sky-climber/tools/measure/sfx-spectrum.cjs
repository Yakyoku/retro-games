// 効果音の音の高さの釣り合い（339 回目）: モダン音源で作った効果音のバッファを直接読み、帯域ごとのエネルギーの割合（〜500Hz・500〜2k・2k〜6k・6k〜）と
// 重心の周波数（スペクトル重心）を数で見る。耳に刺さりやすい 6kHz より上が、ほかの割れる音・つかむ音よりとび抜けて多い音を探すための道具。耳の代わりではない
// 使い方（作品フォルダで）: SERVE=<serve-src.cjs> IDX=.. node tools/measure/sfx-spectrum.cjs
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
const NAMES = (process.env.NAMES || '').split(',').filter(Boolean);
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 640, height: 480 } });
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.addInitScript(() => localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light', markers: false })));
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  const out = await page.evaluate(async (NAMES) => {
    const A = __sky.audio; await A.unlock(); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const t0 = performance.now(); while (!A.modernReady && performance.now() - t0 < 180000) await sleep(500);
    const names = NAMES.length ? NAMES : Object.keys(A.mbuf).filter((n) => !n.startsWith('loop_'));
    const fft = (re, im) => { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
      for (let len = 2; len <= n; len <<= 1) { const ang = -2 * Math.PI / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const c = Math.cos(ang * k), s = Math.sin(ang * k), a = i + k, bb = i + k + len / 2;
        const tr = re[bb] * c - im[bb] * s, ti = re[bb] * s + im[bb] * c; re[bb] = re[a] - tr; im[bb] = im[a] - ti; re[a] += tr; im[a] += ti; } } };
    const res = {};
    for (const n of names) { const list = A.mbuf[n]; if (!list || !list[0]) continue; const buf = list[0], fs = buf.sampleRate, x = buf.getChannelData(0), N = 2048; const band = [0, 0, 0, 0]; let num = 0, den = 0;
      for (let s = 0; s + N <= x.length; s += N / 2) { const re = new Float32Array(N), im = new Float32Array(N); for (let i = 0; i < N; i++) re[i] = x[s + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1))); fft(re, im);
        for (let k = 1; k < N / 2; k++) { const f = k * fs / N, p = re[k] * re[k] + im[k] * im[k]; band[f < 500 ? 0 : f < 2000 ? 1 : f < 6000 ? 2 : 3] += p; num += f * p; den += p; } }
      const tot = band.reduce((a, v) => a + v, 0) || 1; res[n] = { low: +(band[0] / tot * 100).toFixed(0), mid: +(band[1] / tot * 100).toFixed(0), hmid: +(band[2] / tot * 100).toFixed(0), high: +(band[3] / tot * 100).toFixed(0), centroid: Math.round(num / (den || 1)) }; }
    return res; }, NAMES);
  for (const [n, r] of Object.entries(out)) console.log(n.padEnd(16), `〜500:${String(r.low).padStart(3)}%  〜2k:${String(r.mid).padStart(3)}%  〜6k:${String(r.hmid).padStart(3)}%  6k〜:${String(r.high).padStart(3)}%  重心 ${r.centroid}Hz`);
  await b.close(); })();
