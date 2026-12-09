// AEGIS RELAY — 効果音と画面のできごとのずれを測る（サーバーは立てない。Playwright の通信の差し替えで読む）
// 使い方: node tools/avsync.js [秒]     （既定 30 秒。Playwright と Chromium が入っている環境で）
// 測り方: 2D 版を無敵のデバッグで遊ばせ（自機は左右に動きながら撃ちつづける）、
//   ①盤面のできごと（撃破・被弾など）を描画側が受け取ったコマ番号 ②同じできごとの効果音（audio.se）が呼ばれたコマ番号
//   ③効果音の鳴り始めの予定時刻と AudioContext の現在時刻の差（後ろへずれた音がないか） ④出力の遅れ（baseLatency＋outputLatency）を集める。
// 合格: 効果音の 95% 以上が絵と同じコマで鳴り始めの予定がずれず、出力の遅れが 50ms 以下（人が気づくずれの目安 45〜80ms より小さい）。
// 耳で聞いたずれ（スピーカー・Bluetooth の遅れ）はここでは測れない（data.json の weekend）。
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.txt': 'text/plain', '.jpg': 'image/jpeg' };
const SECS = Number(process.argv[2]) || 30;

let chromium; try { ({ chromium } = require('playwright')); } catch { console.error('[avsync] Playwright が見つかりません'); process.exit(1); }
const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-avsync-'));
execFileSync(process.execPath, [path.join(here, 'build.js')], { env: { ...process.env, AEGIS_DIST: dist, VARIANT: '2d' }, stdio: 'ignore' });
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
let ok = false;
try {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route('https://aegis.test/**', (r) => { let p = decodeURIComponent(new URL(r.request().url()).pathname); if (p.endsWith('/')) p += 'index.html'; const f = path.join(dist, p); if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || 'application/octet-stream' }); });
  await ctx.addInitScript(() => { window.__fr = 0; const tick = () => { window.__fr++; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    window.__st = []; for (const C of [AudioBufferSourceNode, OscillatorNode, AudioScheduledSourceNode]) { if (!Object.prototype.hasOwnProperty.call(C.prototype, 'start')) continue; const os = C.prototype.start; C.prototype.start = function (when = 0, ...r) { if (window.__inSe) window.__st.push(when === 0 ? 0 : when - this.context.currentTime), window.__stn = (window.__stn || []).concat([[window.__inSe, +(when - this.context.currentTime).toFixed(4)]]); return os.call(this, when, ...r); }; } });
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('https://aegis.test/play2d/?debug=1&inv'); await p.waitForTimeout(3500);
  await p.evaluate(() => window.__app.select(0)); await p.waitForTimeout(1500);
  await p.evaluate(() => { const A = window.__audio, R = window.__renderer; window.__ev = []; window.__se = [];
    const se0 = A.se.bind(A); A.se = (n, a) => { window.__inSe = n; try { window.__se.push([window.__fr, n]); return se0(n, a); } finally { window.__inSe = false; } };
    const on0 = R.onEvents.bind(R); R.onEvents = (evs, g) => { for (const e of evs) window.__ev.push([window.__fr, e.t]); return on0(evs, g); }; });
  await p.keyboard.down('Space');
  const t0 = Date.now(); while (Date.now() - t0 < SECS * 1000) { await p.evaluate(() => { const g = window.__app.game; g.player.x = Math.sin(performance.now() / 900) * 80; if (g.mode === 'over') window.__app.select(0); }); await p.waitForTimeout(300); }
  const r = await p.evaluate(() => { const c = window.__audio.ctx; return { ev: window.__ev, se: window.__se, st: window.__st, lat: c ? ((c.baseLatency || 0) + (c.outputLatency || 0)) * 1000 : null, state: c && c.state }; });
  // できごとと効果音を対応づける（sound-map.js と同じ表）
  const { EVENT_SE } = await import(path.join(here, '../shared/sound-map.js'));
  let pairs = 0, same = 0, worst = 0; const used = new Set();
  for (const [f, t] of r.ev) { if (!EVENT_SE[t]) continue; let best = null; for (let i = 0; i < r.se.length; i++) { if (used.has(i)) continue; const [sf] = r.se[i]; if (Math.abs(sf - f) <= 3 && (best === null || Math.abs(sf - f) < Math.abs(r.se[best][0] - f))) best = i; } if (best === null) continue; used.add(best); pairs++; const d = Math.abs(r.se[best][0] - f); if (d === 0) same++; worst = Math.max(worst, d); }
  const late = r.st.filter((v) => v > 0.001).length; // 負（予定が現在時刻より前）は、すぐ鳴る（音の時計が 1 区切り 2.9ms 進んだだけ）ので遅れではない
  const sameRate = pairs ? same / pairs : 0;
  ok = !errors.length && pairs >= 10 && sameRate >= 0.95 && late === 0 && r.lat !== null && r.lat <= 50;
  console.log(`[avsync] できごと ${r.ev.length}・効果音の呼び出し ${r.se.length}・対応した組 ${pairs}`);
  console.log(`[avsync] 絵と同じコマで鳴らした割合 ${(sameRate * 100).toFixed(1)}%（いちばん離れた組 ${worst} コマ）・鳴り始めを後ろへずらした音 ${late}/${r.st.length} 件・出力の遅れ ${r.lat === null ? '不明' : r.lat.toFixed(1) + 'ms'}（${r.state}）`);
  if (errors.length) console.log('[avsync] 例外', errors);
  if (process.env.AV_DEBUG) console.log(JSON.stringify(await p.evaluate(() => (window.__stn || []).filter((v) => Math.abs(v[1]) > 0.001))));
} finally { await b.close(); fs.rmSync(dist, { recursive: true, force: true }); }
console.log(ok ? '[avsync] OK' : '[avsync] NG'); process.exit(ok ? 0 : 1);
