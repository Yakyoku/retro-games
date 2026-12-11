// 予告音が曲に埋もれていないか（264 回目）: ふだんのゲームの流れ（曲を下げる・空間の距離・残響込み）のまま、自動操作で実時間に登らせる。
// 出力（マスターの後ろ）を録り、予告音（opt.warn）が鳴った瞬間の 0.4 秒の大きさ（K 特性）と、その直前 0.4 秒の大きさの差（LU）を測る。
// 差が小さい＝曲の上にほとんど出ていない。耳の代わりではない
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const out = {};
  for (const mode of (process.env.MODES || 'vr,retrovr').split(',')) for (const idx of (process.env.IDX || '0,1,2,3').split(',').map(Number)) {
    const page = await b.newPage({ viewport: { width: 320, height: 180 } }); page.on('pageerror', (e) => console.log('ERR', e.message));
    await page.addInitScript((m) => { localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light', audioMode: m })); localStorage.setItem('skyclimber-yk.v1.progress', JSON.stringify({ cleared: { b1: true, b2: true, b3: true } })); }, mode);
    const o = await mount(page); await page.goto(o + '/index.html');
    await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
    await page.mouse.click(5, 5);
    await page.evaluate(async () => { const A = __sky.audio; await A.unlock(); const t0 = performance.now(); while (A.modern && !A.modernReady && performance.now() - t0 < 180000) await new Promise((r) => setTimeout(r, 500)); });
    await page.evaluate((i) => { __sky.show('select'); __sky.startRun(i); }, idx);
    await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
    out[mode + ':' + idx] = await page.evaluate(async (SEC) => {
      const { classicBot } = await import('./src/core/bot.js'); const app = __sky, A = app.audio, c = A.ctx, fs = c.sampleRate, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const g = app.game, bot = classicBot(g); app.buildInput = () => ({ classic: bot() }); app.onClear = () => {};
      const sp = c.createScriptProcessor(4096, 2, 2), sink = c.createGain(); sink.gain.value = 0; sp.connect(sink); sink.connect(c.destination); A.master.connect(sp);
      const L = [], R = []; let start = null; sp.onaudioprocess = (e) => { if (start == null) start = e.playbackTime; L.push(new Float32Array(e.inputBuffer.getChannelData(0))); R.push(new Float32Array(e.inputBuffer.getChannelData(1))); };
      const log = []; const orig = A.play.bind(A); A.play = (n, opt = {}) => { const r = orig(n, opt); if (opt.warn && r !== null) log.push({ n, t: c.currentTime }); return r; };
      const w0 = performance.now(); while (performance.now() - w0 < SEC * 1000 && g.state !== 'clear') { g.run.lives = 9; await sleep(250); }
      sp.disconnect(); A.master.disconnect(sp);
      const cat = (a) => { const n = a.reduce((s, x) => s + x.length, 0), r = new Float32Array(n); let o = 0; for (const x of a) { r.set(x, o); o += x.length; } return r; };
      const hs = (G, Q, fc) => { const A_ = 10 ** (G / 40), w = 2 * Math.PI * fc / fs, cs = Math.cos(w), al = Math.sin(w) / (2 * Q), s = 2 * Math.sqrt(A_) * al, a0 = (A_ + 1) - (A_ - 1) * cs + s; return [A_ * ((A_ + 1) + (A_ - 1) * cs + s) / a0, -2 * A_ * ((A_ - 1) + (A_ + 1) * cs) / a0, A_ * ((A_ + 1) + (A_ - 1) * cs - s) / a0, 2 * ((A_ - 1) - (A_ + 1) * cs) / a0, ((A_ + 1) - (A_ - 1) * cs - s) / a0]; };
      const hp = (Q, fc) => { const w = 2 * Math.PI * fc / fs, cs = Math.cos(w), al = Math.sin(w) / (2 * Q), a0 = 1 + al; return [(1 + cs) / 2 / a0, -(1 + cs) / a0, (1 + cs) / 2 / a0, -2 * cs / a0, (1 - al) / a0]; };
      const filt = (x, [b0, b1, b2, a1, a2]) => { const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; };
      const K1 = hs(4.0, 0.7071752369554193, 1681.9744509555319), K2 = hp(0.5003270373253953, 38.13547087613982);
      const kl = filt(filt(cat(L), K1), K2), kr = filt(filt(cat(R), K1), K2), win = Math.round(0.4 * fs);
      const lk = (i0) => { i0 = Math.max(0, Math.min(kl.length - win, i0)); let a = 0; for (let i = i0; i < i0 + win; i++) a += kl[i] * kl[i] + kr[i] * kr[i]; return -0.691 + 10 * Math.log10(a / win + 1e-12); };
      const by = {}; for (const e of log) { const i = Math.round((e.t - start) * fs); if (i < win) continue; const before = lk(i - Math.round(0.5 * fs)), after = lk(i); (by[e.n] = by[e.n] || []).push(+(after - before).toFixed(1)); }
      const sum = {}; for (const [k, v] of Object.entries(by)) { const s = v.slice().sort((a, b) => a - b); sum[k] = { n: s.length, median: s[s.length >> 1], under1: s.filter((x) => x < 1).length, min: s[0] }; }
      return { modern: !!A.modern, sec: +((performance.now() - w0) / 1000).toFixed(0), meters: Math.round(g.maxMeters), sum };
    }, +(process.env.SEC || 90));
    await page.close(); console.error(mode, idx, JSON.stringify(out[mode + ':' + idx])); }
  console.log(JSON.stringify(out)); await b.close(); })();
