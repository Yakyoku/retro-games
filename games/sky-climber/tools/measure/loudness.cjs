// 音の大きさ（263 回目）: 実際の出力（マスターの後）を録って、ITU-R BS.1770 の K 特性・ゲート付きラウドネス（LUFS）と最大の値（サンプルの山）を測る。
// 曲ごと・音源（モダン／レトロ）ごとに、曲の大きさがそろっているか、効果音と曲の差がどれくらいかを数で見る。耳の代わりではない
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
const SONGS = (process.env.SONGS || 'title,climb1,climb2,climb3,climb4,practice,clear1,gameover').split(',');
const MODES = (process.env.MODES || 'vr,retrovr').split(',');
const SFX = (process.env.SFX || 'grab,reach,hit,fall,warn,clear').split(',').filter(Boolean);
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 640, height: 480 } });
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.addInitScript(() => localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light', markers: false })));
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  const out = await page.evaluate(async ({ SONGS, MODES, SFX, SEC }) => {
    const A = __sky.audio; await A.unlock(); const c = A.ctx, fs = c.sampleRate, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const t0 = performance.now(); while (!A.modernReady && performance.now() - t0 < 180000) await sleep(500);
    /* 録音: マスターの後ろに ScriptProcessor をつなぐ（出力には混ぜない） */
    const sp = c.createScriptProcessor(4096, 2, 2), sink = c.createGain(); sink.gain.value = 0; sp.connect(sink); sink.connect(c.destination); A.master.connect(sp);
    let rec = null; sp.onaudioprocess = (e) => { if (rec) { rec.L.push(new Float32Array(e.inputBuffer.getChannelData(0))); rec.R.push(new Float32Array(e.inputBuffer.getChannelData(1))); } };
    const kcoef = () => { const hs = (G, Q, fc) => { const A_ = 10 ** (G / 40), w = 2 * Math.PI * fc / fs, cs = Math.cos(w), al = Math.sin(w) / (2 * Q), s = 2 * Math.sqrt(A_) * al;
        const a0 = (A_ + 1) - (A_ - 1) * cs + s; return [A_ * ((A_ + 1) + (A_ - 1) * cs + s) / a0, -2 * A_ * ((A_ - 1) + (A_ + 1) * cs) / a0, A_ * ((A_ + 1) + (A_ - 1) * cs - s) / a0, 2 * ((A_ - 1) - (A_ + 1) * cs) / a0, ((A_ + 1) - (A_ - 1) * cs - s) / a0]; };
      const hp = (Q, fc) => { const w = 2 * Math.PI * fc / fs, cs = Math.cos(w), al = Math.sin(w) / (2 * Q), a0 = 1 + al; return [(1 + cs) / 2 / a0, -(1 + cs) / a0, (1 + cs) / 2 / a0, -2 * cs / a0, (1 - al) / a0]; };
      return [hs(4.0, 0.7071752369554193, 1681.9744509555319), hp(0.5003270373253953, 38.13547087613982)]; };
    const K = kcoef(), filt = (x, [b0, b1, b2, a1, a2]) => { const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; };
    const cat = (arr) => { const n = arr.reduce((a, x) => a + x.length, 0), r = new Float32Array(n); let o = 0; for (const x of arr) { r.set(x, o); o += x.length; } return r; };
    const measure = (L, R) => { let peak = 0; for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
      const kl = filt(filt(L, K[0]), K[1]), kr = filt(filt(R, K[0]), K[1]), blk = Math.round(0.4 * fs), hop = Math.round(0.1 * fs), ms = [];
      for (let s = 0; s + blk <= kl.length; s += hop) { let a = 0; for (let i = s; i < s + blk; i++) a += kl[i] * kl[i] + kr[i] * kr[i]; ms.push(a / blk); }
      const lk = (m) => -0.691 + 10 * Math.log10(m); const g1 = ms.filter((m) => lk(m) > -70); if (!g1.length) return { lufs: null, peakDb: +(20 * Math.log10(peak || 1e-9)).toFixed(1) };
      const rel = lk(g1.reduce((a, m) => a + m, 0) / g1.length) - 10, g2 = g1.filter((m) => lk(m) > rel);
      const mom = Math.max(...ms.map(lk));
      return { lufs: +lk(g2.reduce((a, m) => a + m, 0) / g2.length).toFixed(1), maxMomentary: +mom.toFixed(1), peakDb: +(20 * Math.log10(peak || 1e-9)).toFixed(1), sec: +(L.length / fs).toFixed(1) }; };
    const grab = async (sec) => { rec = { L: [], R: [] }; await sleep(sec * 1000); const r = rec; rec = null; return measure(cat(r.L), cat(r.R)); };
    const res = {};
    for (const m of MODES) { A.setMode(m); await sleep(500); res[m] = { songs: {}, sfx: {} };
      for (const s of SONGS) { A.stopMusic(0.01); await sleep(300); A.music(s, { loop: /^climb|practice/.test(s) }); A.setIntensity?.({ height01: 0.5, danger: false, oneHand: false, lives: 3, loops: {} });
        const w0 = performance.now(); while (A.msongPending && performance.now() - w0 < 120000) await sleep(200); await sleep(600);
        res[m].songs[s] = await grab(+SEC); }
      A.stopMusic(0.01); await sleep(800);
      for (const f of SFX) { rec = { L: [], R: [] }; { const [fn, it] = f.split(":"); A.play(fn, it ? { item: it } : {}); } await sleep(1600);   /* 339 回目: 「dropBreak:bottle」のように品物を指定できる */ const r = rec; rec = null; res[m].sfx[f] = measure(cat(r.L), cat(r.R)); await sleep(200); } }
    return { fs, res };
  }, { SONGS, MODES, SFX, SEC: process.env.SEC || 12 });
  console.log(JSON.stringify(out)); await b.close(); })();
