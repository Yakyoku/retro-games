// 耳の代わりの音の点検（数値による。耳で聞いた評価ではない）。headless Chromium の OfflineAudioContext で書き出して測る。
// 使い方（作品フォルダで、dist をビルドしてから）: node tools/audio-analyze.mjs   → docs/audio-analysis.json
//  1. ループのつなぎ目: 曲を 2 周書き出し、つなぎ目の直前の無音の長さ（間延び）、前後 20ms の音の大きさの段差、波形の飛び（プチッという音のもと）を測る
//  2. 小さなスピーカー: 300Hz より下はスマホ・タブレット・Quest の内蔵スピーカーでほぼ鳴らない。曲の音の何 % が 300Hz 以上に残るか
//  3. 埋もれ: 効果音のいちばん強い帯域で、効果音が曲（いちばん大きいところ）より何 dB 上にいるか。大事な効果音は曲を下げる（DUCK）ので、その分を足した値も出す
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const browser = await chromium.launch();
const ctx = await browser.newContext();
await ctx.route('https://tg.test/**', (r) => {
  let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
  r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
});
const page = await ctx.newPage();
await page.goto('https://tg.test/progress.html');
const res = await page.evaluate(async () => {
  const { Audio, DUCK } = await import('/shared/audio/audio.js');
  const { SONGS } = await import('/shared/audio/songs.js');
  const SR = 44100, BANDS = [[20, 300], [300, 1000], [1000, 3000], [3000, 8000], [8000, 20000]];
  // 帯域ごとの音の強さ（窓をずらしながらの FFT の平均）
  function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let len = 2; len <= n; len <<= 1) { const a = (-2 * Math.PI) / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k), xr = re[i + k + len / 2] * c - im[i + k + len / 2] * s, xi = re[i + k + len / 2] * s + im[i + k + len / 2] * c; re[i + k + len / 2] = re[i + k] - xr; im[i + k + len / 2] = im[i + k] - xi; re[i + k] += xr; im[i + k] += xi; } } }
  function bands(d, mode = 'mean') {
    const N = 4096, out = BANDS.map(() => 0), win = []; let frames = 0;
    for (let i = 0; i < N; i++) win.push(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    const peak = BANDS.map(() => 0);
    for (let o = 0; o + N <= d.length; o += N / 2) {
      const re = new Float64Array(N), im = new Float64Array(N);
      for (let i = 0; i < N; i++) re[i] = d[o + i] * win[i];
      fft(re, im); const e = BANDS.map(() => 0);
      for (let k = 1; k < N / 2; k++) { const f = (k * SR) / N, p = re[k] * re[k] + im[k] * im[k]; const b = BANDS.findIndex(([lo, hi]) => f >= lo && f < hi); if (b >= 0) e[b] += p; }
      e.forEach((v, b) => { out[b] += v; peak[b] = Math.max(peak[b], v); }); frames++;
    }
    return mode === 'peak' ? peak : out.map((v) => v / Math.max(1, frames));
  }
  const dB = (x) => +(10 * Math.log10(x + 1e-20)).toFixed(1);
  const songs = {}, music = {};
  for (const [name, s] of Object.entries(SONGS)) {
    const loops = s.loop ? 2 : 1;
    const r = await Audio.measureSong(name, { loops, raw: true });
    const d = r.data, b = bands(d), tot = b.reduce((x, y) => x + y, 0);
    const row = { loop: !!s.loop, above300: +(1 - b[0] / tot).toFixed(3) };
    if (s.loop) {
      const at = Math.round((r.start + r.loopSec) * SR), w = Math.round(0.02 * SR);
      const rms = (a, z) => { let q = 0; for (let i = a; i < z; i++) q += d[i] * d[i]; return Math.sqrt(q / (z - a)); };
      const before = rms(at - w, at), after = rms(at, at + w);
      let jump = 0; for (let i = at - 64; i < at + 64; i++) jump = Math.max(jump, Math.abs(d[i + 1] - d[i]));
      let typ = 0, cnt = 0; for (let i = SR; i < d.length - 1; i += 97) { typ += Math.abs(d[i + 1] - d[i]); cnt++; }
      let gap = 0; for (let i = at - 1; i > at - SR && Math.abs(d[i]) < 1e-4; i--) gap++;
      row.seamGapMs = Math.round((gap / SR) * 1000);
      row.seamStepDb = before < 1e-6 ? null : +(20 * Math.log10((after + 1e-9) / (before + 1e-9))).toFixed(1);
      row.seamJumpRatio = +(jump / (typ / cnt + 1e-9)).toFixed(1);
    }
    songs[name] = row; music[name] = bands(d, 'peak');
  }
  const sfx = {};
  for (const n of ['move', 'ok', 'wrap', 'unwrap', 'capture', 'empty', 'plant', 'power', 'hint', 'chest', 'gem', 'hit', 'bonusHit', 'warn', 'spring', 'danger', 'aim']) {
    const r = await Audio.measureSfx(n, n === 'capture' ? 3 : 3, 44100, true);
    const b = bands(r.data, 'peak'), k = b.indexOf(Math.max(...b));
    const worst = Object.entries(music).filter(([m]) => SONGS[m].loop).map(([m, mb]) => [m, dB(b[k]) - dB(mb[k])]).sort((x, y) => x[1] - y[1])[0];
    const duckDb = DUCK && DUCK[n] ? -20 * Math.log10(DUCK[n]) : 0;
    sfx[n] = { band: BANDS[k].join('-') + 'Hz', overMusicDb: +worst[1].toFixed(1), duckDb: +duckDb.toFixed(1), withDuckDb: +(worst[1] + duckDb).toFixed(1), worstSong: worst[0] };
  }
  return { songs, sfx };
});
await browser.close();
writeFileSync(join(here, 'docs/audio-analysis.json'), JSON.stringify({ at: new Date().toISOString(), note: '数値による点検（耳で聞いた評価ではない）', ...res }, null, 2) + '\n');
console.table(res.songs); console.table(res.sfx);
