// 音の継ぎ目のプチッという音（344 回目）: モダン音源の効果音・くり返し音（ループ）・曲のバッファを直接読み、
// ①鳴り始めと鳴り終わりの値（0 から離れていると、再生の始まり・終わりでプチッと鳴る）②ループの継ぎ目（終わりの値と始めの値の差、傾きの差）
// ③曲のステムのくり返しの継ぎ目、を数で見る。耳の代わりではない
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 640, height: 480 } });
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.addInitScript(() => localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light', markers: false })));
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  const out = await page.evaluate(async () => {
    const A = __sky.audio; await A.unlock(); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const t0 = performance.now(); while (!A.modernReady && performance.now() - t0 < 180000) await sleep(500);
    const res = [];
    const check = (name, buf, loop) => { for (let ch = 0; ch < buf.numberOfChannels; ch++) { const x = buf.getChannelData(ch), n = x.length; let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(x[i]));
        const db = (v) => +(20 * Math.log10(Math.max(1e-9, v))).toFixed(1);
        const r = { name, ch, loop, sec: +(n / buf.sampleRate).toFixed(2), peak: db(peak), start: db(Math.abs(x[0])), end: db(Math.abs(x[n - 1])) };
        if (loop) { r.seam = db(Math.abs(x[n - 1] - x[0])); const d1 = x[n - 1] - x[n - 2], d0 = x[1] - x[0]; r.slope = db(Math.abs(d1 - d0)); }
        /* （バッファの中の段差を数える方法は、倍音の多い鐘・割れる音を誤って数えたのでやめた。344 回目） */
        res.push(r); } };
    for (const [n, list] of Object.entries(A.mbuf)) if (list && list[0]) check(n, list[0], n.startsWith('loop_'));
    for (const [n, b2] of Object.entries(A.mjingle || {})) if (b2 && b2.getChannelData) check('jingle_' + n, b2, false);
    for (const [n, v] of Object.entries(A.mvoice || {})) { const b2 = Array.isArray(v) ? v[0] : v; if (b2 && b2.getChannelData) check('voice_' + n, b2, false); }
    /* 曲: 各面の曲のステム（6 本）はバッファ全体をくり返すので、継ぎ目（終わり→始め）を調べる */
    for (const sn of (window.__SONGS || ['title', 'climb1', 'climb2', 'climb3', 'climb4', 'practice'])) { try { const so = await A.modernSong(sn); if (so && so.stems) for (const [k, b2] of Object.entries(so.stems)) if (b2) check('song_' + sn + '_' + k, b2, true); } catch (e) { res.push({ name: 'song_' + sn, err: String(e) }); } }
    return res; });
  const bad = out.filter((r) => r.start > -50 || r.end > -50 || (r.loop && (r.seam > -40 || r.slope > -50)) || !!r.err);
  console.log(`調べたバッファ ${new Set(out.map((r) => r.name)).size} 個・チャンネル ${out.length}。気になるもの ${bad.length}:`);
  for (const r of bad) console.log(JSON.stringify(r));
  await b.close(); })();
