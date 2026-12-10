// 合図→鳴り始めの時間をブラウザの AudioContext の時刻で測る（項目 25 足音）。
// 仕組み: audio.onHeard を置くと sfx に probe 番号が付き、音源が「その音を書き始めた区切り」の時刻を返す。
// 遅れ = (書き始めの時刻 − 合図の時刻) + baseLatency + outputLatency。絵の遅れ（合図の tick を描いたフレームの表示まで）と比べる。
// 使い方: node tests/audiolatency.browser.cjs [出力.json] [backend=auto|script]
const { chromium } = require('playwright'); const route = require('./serve.cjs'); const fs = require('fs');
(async () => {
  const out = process.argv[2], force = process.argv[3] || 'auto';
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }); await route(ctx, require('path').join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => { if (/audio/.test(m.text())) errs.push(m.text()); });
  // AudioWorklet はまとめた文字列を blob URL で読ませる（差し替えが効かないため）
  const src = require('./workletbundle.cjs')(require('path').join(__dirname, '../shared/audio'));
  if (force !== 'script') await pg.addInitScript((src) => {
    const W = window.AudioWorklet; if (!W) return; const orig = W.prototype.addModule;
    W.prototype.addModule = function (url, o) { return /worklet\.js/.test(String(url)) ? orig.call(this, URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), o) : orig.call(this, url, o); };
  }, src);
  if (force === 'script') await pg.addInitScript(() => { try { Object.defineProperty(window, 'AudioWorkletNode', { value: undefined }); } catch { } });
  await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(640, 360);
  await pg.waitForFunction(() => __ow.audio && __ow.audio.ctx && __ow.audio.ctx.state === 'running' && __ow.audio.node, null, { timeout: 15000 });
  const r = await pg.evaluate(async () => {
    const A = __ow.audio, ac = A.ctx, cues = new Map(), rows = [];
    let frameT = 0; const fr = () => { frameT = performance.now(); requestAnimationFrame(fr); }; requestAnimationFrame(fr);
    A.onCue = (m, t, p) => cues.set(m.probe, { name: m.name, t, p, tick: __ow.game ? __ow.game.tickN : -1 });
    A.onHeard = (m) => { const c = cues.get(m.probe); if (!c) return; cues.delete(m.probe); c.heard = m.t; c.hp = performance.now(); rows.push(c); };
    __ow.startGame('main', 1, 'easy'); __ow.game.debug.invincible = true;
    // 着地の足音が出る場面を作る: 歩く敵を画面内に置いて跳ばせる（見た目の確認ではなく合図を出すため）
    await new Promise((res) => setTimeout(res, 1500));
    const t0 = performance.now();
    while (performance.now() - t0 < 9000 && rows.filter((x) => x.name === 'walker_land').length < 12) {
      A.sfx('walker_land', { pan: 0 });   // 実際の合図と同じ経路（app.sfx → audio.sfx）
      await new Promise((res) => setTimeout(res, 130 + Math.random() * 90));
    }
    await new Promise((res) => setTimeout(res, 400));
    return { load: A.load, backend: A.backend, sampleRate: ac.sampleRate, baseLatency: ac.baseLatency || 0, outputLatency: ac.outputLatency || 0, rows };
  });
  const lat = r.baseLatency + r.outputLatency;
  const d = r.rows.map((x) => ({ name: x.name, renderMs: +((x.heard - x.t) * 1000).toFixed(2), rtMs: +(x.hp - x.p).toFixed(2), totalMs: +((x.heard - x.t + lat) * 1000).toFixed(2) }));
  const tot = d.map((x) => x.totalMs).sort((a, b) => a - b), ren = d.map((x) => x.renderMs).sort((a, b) => a - b);
  const q = (a, p) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : null;
  const res = { load: r.load, backend: r.backend, sampleRate: r.sampleRate, baseLatencyMs: +(r.baseLatency * 1000).toFixed(2), outputLatencyMs: +(r.outputLatency * 1000).toFixed(2), n: d.length,
    renderMs: { min: ren[0], med: q(ren, 0.5), max: ren[ren.length - 1] }, totalMs: { min: tot[0], med: q(tot, 0.5), p90: q(tot, 0.9), max: tot[tot.length - 1] },
    frameMs: 1000 / 60, verdict: '', errors: errs };
  // 絵は合図の tick を描いたフレームが次の表示で出る（およそ 1 フレーム 16.7ms 遅れ）。音がそれより 1 フレーム以上遅れなければ「揃っている」
  // 絵は合図の tick を描いたフレームが次の表示で出る（少なくとも 1 フレーム遅れ）。音の遅れから 1 フレームを引いた「絵との差」を、
  // 放送の音ずれの目安（ITU-R BT.1359: 音の遅れが 45ms を超えると気づき始め、125ms を超えると気づく）と比べる
  const rt = d.map((x) => x.rtMs).sort((a, b) => a - b); res.roundTripMs = { med: q(rt, 0.5), max: rt[rt.length - 1] };
  res.lagVsPictureMs = { med: +(res.totalMs.med - res.frameMs).toFixed(1), p90: +(res.totalMs.p90 - res.frameMs).toFixed(1), max: +(res.totalMs.max - res.frameMs).toFixed(1) };
  res.verdict = res.lagVsPictureMs.p90 <= 45 && res.lagVsPictureMs.max <= 125 ? 'ok' : 'late';
  console.log(JSON.stringify(res));
  if (out) fs.writeFileSync(out, JSON.stringify(res, null, 2) + '\n');
  await b.close();
})();
