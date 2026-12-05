// AEGIS RELAY — ブラウザで実際に出ている音の大きさを測る（曲 4 曲と ARC の声・主な効果音。サーバーは立てない）
// 使い方: node tools/sound-live.js     （Playwright と Chromium が入っている環境で。約 1 分半）
// 測り方: 出口の直前に測定器（AnalyserNode）をはさみ、40ms ごとの RMS を集める。曲は効果音を消して 10 秒、声・効果音は曲を消して 1 回ずつ。
// 見るもの: ①4 曲の大きさ（中央値）の差が小さいこと ②声が曲にうもれないこと（声の大きい所 − 曲の中央値。遊んでいる間は、声に合わせて曲が下がる仕組みが別にはたらく）③どれも割れないこと
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.txt': 'text/plain' };
export const SONGS = ['stageA', 'stageB', 'stageC', 'stageD'], VOICES = ['partnerFree', 'dock', 'arcCheer', 'arcGuard'];
export const LIMITS = { songSpread: 3, voiceOver: -1, peak: -3 }; // 曲どうしの差 3dB 以内／声の大きい所は曲の中央値より 1dB 以上は小さくならない（声の間は曲が下がる仕組みが別にある）／最大値は −3dB 以下

export async function measure() {
  let chromium; try { ({ chromium } = require('playwright')); } catch { throw new Error('Playwright が見つかりません（この計測はブラウザを使います）'); }
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-sound-'));
  execFileSync(process.execPath, [path.join(here, 'build.js')], { env: { ...process.env, AEGIS_DIST: dist, VARIANT: '2d' }, stdio: 'ignore' });
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  try {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.route('https://aegis.test/**', (r) => { let p = decodeURIComponent(new URL(r.request().url()).pathname); if (p.endsWith('/')) p += 'index.html'; const f = path.join(dist, p); if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: 'nf' }); r.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' } }); });
    await ctx.addInitScript(() => { const oc = AudioNode.prototype.connect; window.__an = null;
      AudioNode.prototype.connect = function (dst, ...r) { if (dst instanceof AudioDestinationNode && !window.__an) { const a = this.context.createAnalyser(); a.fftSize = 2048; window.__an = a; oc.call(this, a); } return oc.call(this, dst, ...r); };
      window.__lv = []; setInterval(() => { const a = window.__an; if (!a) return; const d = new Float32Array(2048); a.getFloatTimeDomainData(d); let s = 0, pk = 0; for (const v of d) { s += v * v; if (Math.abs(v) > pk) pk = Math.abs(v); } window.__lv.push([Math.sqrt(s / d.length), pk, window.__tag || '']); }, 40); });
    const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    await p.goto('https://aegis.test/play2d/?debug=1&inv'); await p.waitForTimeout(4500);
    for (let i = 0; i < 3 && await p.evaluate(() => window.__app.screen) !== 'play'; i++) { await p.keyboard.press('Enter'); await p.waitForTimeout(1500); }
    await p.waitForTimeout(3000); await p.evaluate(() => { window.__audio.setVolumes({ se: 0 }); });
    for (const n of SONGS) { await p.evaluate((n) => { window.__tag = ''; window.__audio.playMusic(n, null, { skipIntro: true }); }, n); await p.waitForTimeout(1500); await p.evaluate((n) => { window.__tag = n; }, n); await p.waitForTimeout(10000); }
    await p.evaluate(() => { window.__tag = ''; window.__audio.setVolumes({ se: 1, bgm: 0 }); }); await p.waitForTimeout(1500);
    for (const n of VOICES) { await p.evaluate((n) => { window.__tag = n; window.__audio.se(n, {}); }, n); await p.waitForTimeout(1200); await p.evaluate(() => { window.__tag = ''; }); await p.waitForTimeout(600); }
    const lv = await p.evaluate(() => window.__lv), by = {}; for (const [r, pk, t] of lv) if (t) (by[t] = by[t] || []).push([r, pk]);
    const db = (v) => Math.round(200 * Math.log10(Math.max(1e-6, v))) / 10;
    const rows = {}; for (const [t, a] of Object.entries(by)) { const rs = a.map((x) => x[0]).sort((x, y) => x - y); rows[t] = { med: db(rs[rs.length >> 1]), top: db(rs[Math.floor(rs.length * 0.95)]), peak: db(Math.max(...a.map((x) => x[1]))) }; }
    const meds = SONGS.map((n) => rows[n]?.med ?? -120), songMed = meds.reduce((s, v) => s + v, 0) / meds.length;
    const out = { rows, errors, songSpread: Math.round((Math.max(...meds) - Math.min(...meds)) * 10) / 10, voiceOver: Math.round((Math.min(...VOICES.map((n) => rows[n]?.top ?? -120)) - songMed) * 10) / 10, peak: Math.max(...Object.values(rows).map((r) => r.peak)) };
    out.ok = !errors.length && out.songSpread <= LIMITS.songSpread && out.voiceOver >= LIMITS.voiceOver && out.peak <= LIMITS.peak;
    return out;
  } finally { await b.close(); fs.rmSync(dist, { recursive: true, force: true }); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const r = await measure();
  for (const [t, v] of Object.entries(r.rows)) console.log(`${t.padEnd(12)} 中央値 ${String(v.med).padStart(6)}dB  大きい所 ${String(v.top).padStart(6)}dB  最大 ${String(v.peak).padStart(6)}dB`);
  console.log(`曲どうしの差 ${r.songSpread}dB（上限 ${LIMITS.songSpread}）／声 − 曲 ${r.voiceOver}dB（下限 ${LIMITS.voiceOver}）／最大 ${r.peak}dB（上限 ${LIMITS.peak}）`);
  if (r.errors.length) console.log('エラー: ' + r.errors.join(' / '));
  console.log(r.ok ? 'OK' : 'NG'); process.exit(r.ok ? 0 : 1);
}
