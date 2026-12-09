// 住人が窓を閉めるときの手とガラス戸の下の桟の距離（閉まり具合 0〜1）
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 640, height: 480 } });
  await page.addInitScript(() => localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light', markers: false })));
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  const r = await page.evaluate(async () => { const A = __sky.audio; await A.unlock(); const t0 = performance.now(); while (!A.modernReady && performance.now() - t0 < 120000) await new Promise((r) => setTimeout(r, 500));
    const band = async (chs, sr) => { const n = chs[0].length, oc = new OfflineAudioContext(1, n, sr), b = oc.createBuffer(chs.length, n, sr); chs.forEach((c, i) => b.copyToChannel(c, i)); const s = oc.createBufferSource(); s.buffer = b;
      const hp = oc.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1000; const lp = oc.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4000; s.connect(hp); hp.connect(lp); lp.connect(oc.destination); s.start(); return (await oc.startRendering()).getChannelData(0); };
    const rms = (d, a = 0, b = d.length) => { let q = 0; for (let i = a; i < b; i++) q += d[i] * d[i]; return Math.sqrt(q / Math.max(1, b - a)); };
    const win = (d, sr) => { const w = Math.round(sr * 0.4), v = []; for (let i = 0; i + w <= d.length; i += w) v.push(rms(d, i, i + w)); v.sort((a, b) => a - b); return { p50: v[v.length >> 1], p90: v[Math.floor(v.length * 0.9)] }; };
    const voiceLvl = (d) => { const w = Math.round(sr0 * 0.05); let m = 0; for (let i = 0; i + w <= d.length; i += w) m = Math.max(m, rms(d, i, i + w)); return m; };   /* 50ms の最大（声の山） */
    const sr0 = A.ctx.sampleRate, out = { voices: Object.keys(A.mvoice) };
    const ms = await A.modernSong('climb1'); const stems = Object.values(ms.stems); const n = stems[0].length, mix = [new Float32Array(n), new Float32Array(n)];
    for (const s of stems) for (let c = 0; c < 2; c++) { const d = s.getChannelData(Math.min(c, s.numberOfChannels - 1)); for (let i = 0; i < n; i++) mix[c][i] += d[i]; }
    const mm = win(await band(mix, ms.stems[Object.keys(ms.stems)[0]].sampleRate), sr0);
    const rs = A.songBuffer('climb1'), rm = win(await band([rs.getChannelData(0)], rs.sampleRate), sr0);
    const res = {};
    for (const k of Object.keys(A.mvoice)) { const mv = voiceLvl(await band([A.mvoice[k].getChannelData(0)], sr0)), rv = voiceLvl(await band([A.buf['voice:' + k].getChannelData(0)], sr0));
      res[k] = { modern: +(20 * Math.log10(mv * 0.9 / (mm.p90 * 0.7 * 0.6))).toFixed(1), retro: +(20 * Math.log10(rv * 0.9 / (rm.p90 * 0.7 * 1.7))).toFixed(1) }; }
    out.snrDb = res; out.music = { modernP90: +mm.p90.toFixed(4), retroP90: +(rm.p90 * 1.7).toFixed(4) }; return out; });
  console.log(JSON.stringify(r)); await b.close(); })();
