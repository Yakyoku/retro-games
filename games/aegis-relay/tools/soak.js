// AEGIS RELAY — 連続動作の確認（サーバーは立てない。Playwright と Chromium が入っている環境で）
// 使い方: node tools/soak.js [2d|3d] [秒数（既定 2d=120／3d=75）]
// やること: 無敵で自動連射のまま遊ばせつづけ、とちゅうで ①画面の回転（縦 ↔ 横）②タブの切り替え（かくす → もどす）をはさむ。
// 見るもの: エラーが出ない／もどったあともゲームが進む／長いフレームがない（2D）／メモリ・DOM・描画プログラムが増えつづけない。
// 3D はソフトウェア描画で遅いので、フレームの長さは見ない（それは perf3d.js）。
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.txt': 'text/plain' };
// 長いフレーム: 回転・タブ切り替えの直後 1.5 秒をのぞいて 120ms 以上が 0 回／ヒープ: 後半の増え方が 6MB まで／DOM: 後半に 40 個まで／プログラム: 後半に増えない
export const LIMITS = { slowMs: 120, slowCount: 0, heapGrowMB: 6, domGrow: 40, programsGrow: 0 };

export async function soak(mode = '2d', seconds) {
  let chromium; try { ({ chromium } = require('playwright')); } catch { throw new Error('Playwright が見つかりません（この確認はブラウザを使います）'); }
  const is3d = mode === '3d'; const T = seconds || (is3d ? 75 : 120);
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-soak-'));
  execFileSync(process.execPath, [path.join(here, 'build.js')], { env: { ...process.env, AEGIS_DIST: dist, VARIANT: 'all' }, stdio: 'ignore' });
  const land = is3d ? { width: 480, height: 270 } : { width: 1280, height: 720 }, port = is3d ? { width: 270, height: 480 } : { width: 720, height: 1280 };
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--js-flags=--expose-gc', ...(is3d ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : [])] });
  try {
    const ctx = await b.newContext({ viewport: land, deviceScaleFactor: 1 });
    await ctx.route('https://aegis.test/**', (r) => { let p = decodeURIComponent(new URL(r.request().url()).pathname); if (p.endsWith('/')) p += 'index.html'; const f = path.join(dist, p); if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: 'nf' }); r.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' } }); });
    await ctx.addInitScript(() => { window.__fr = []; window.__quiet = 0; let last = performance.now(); const tick = () => { const n = performance.now(); if (n - last > 60 && n > window.__quiet) window.__fr.push([Math.round(last), Math.round(n - last)]); last = n; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`https://aegis.test/${is3d ? 'play3d' : 'play2d'}/?debug=1&inv`, { timeout: 120000 }); await p.waitForTimeout(is3d ? 9000 : 3000);
    await p.evaluate(() => window.__app.select(0)); await p.waitForTimeout(is3d ? 4000 : 1000);
    await p.evaluate(() => { window.__app.game.flags.autofire = true; });
    const quiet = () => p.evaluate(() => { window.__quiet = performance.now() + 1500; });
    const state = () => p.evaluate((is3d) => { if (window.gc) window.gc(); const g = window.__app.game, r = is3d && window.__renderer3; return { screen: window.__app.screen, area: g ? g.area : -1, scroll: g ? Math.round(g.scroll) : -1, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 104857.6) / 10 : 0, dom: document.getElementsByTagName('*').length, programs: r ? r.info.programs.length : 0, geometries: r ? r.info.memory.geometries : 0, textures: r ? r.info.memory.textures : 0 }; }, is3d);
    const hide = (h) => p.evaluate((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, h);
    const out = { mode, seconds: T, errors, steps: [], samples: [] };
    const t0 = Date.now(); let n = 0, did = { rot: false, back: false, tab: false };
    while ((Date.now() - t0) / 1000 < T) {
      const el = (Date.now() - t0) / 1000;
      await p.evaluate((n) => { if (window.__input && window.__input.ext) window.__input.ext.mx = Math.sin(n * 0.7) * 0.8; }, n++);
      if (!did.rot && el > T * 0.2) { did.rot = true; await quiet(); await p.setViewportSize(port); await p.waitForTimeout(2500); const s = await state(); const c = await p.evaluate(() => { const cv = document.querySelector('canvas'), r = cv.getBoundingClientRect(); return r.width > 50 && r.height > 50 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; }); out.steps.push({ step: '縦にする', ok: c && s.screen === 'play', screen: s.screen }); }
      if (!did.back && el > T * 0.3) { did.back = true; await quiet(); await p.setViewportSize(land); await p.waitForTimeout(1500); const s = await state(); out.steps.push({ step: '横にもどす', ok: s.screen === 'play', screen: s.screen }); }
      if (!did.tab && el > T * 0.4) { did.tab = true; await hide(true); await p.waitForTimeout(600); const s1 = await state(); await p.waitForTimeout(2400); const s2 = await state(); await hide(false); await quiet(); await p.waitForTimeout(300);
        if (await p.evaluate(() => window.__app.screen === 'pause')) await p.evaluate(() => window.__app.select(0)); await quiet(); await p.waitForTimeout(2500); const s3 = await state(); await p.waitForTimeout(2500); const s4 = await state();
        out.steps.push({ step: 'タブをかくす（一時停止して進まない）', ok: s1.screen === 'pause' && s2.scroll === s1.scroll, screen: s1.screen });
        out.steps.push({ step: 'タブをもどす（つづきから進む）', ok: s3.screen === 'play' && (s4.scroll !== s3.scroll || s4.area !== s3.area), screen: s3.screen }); }
      await p.waitForTimeout(3000);
      if (el > T * 0.5) out.samples.push({ t: Math.round(el), ...(await state()) });
    }
    const a = out.samples[0], z = out.samples[out.samples.length - 1];
    out.slow = (await p.evaluate(() => window.__fr)).filter((f) => f[0] > 6000 && f[1] >= LIMITS.slowMs).map((f) => f[1]);
    return finish(out, a, z, is3d);
  } finally { await b.close(); fs.rmSync(dist, { recursive: true, force: true }); }
}
function finish(out, a, z, is3d) {
  out.heapGrowMB = Math.round((z.heapMB - a.heapMB) * 10) / 10; out.domGrow = z.dom - a.dom; out.programsGrow = z.programs - a.programs; out.from = a; out.to = z;
  out.ok = !out.errors.length && out.steps.length === 4 && out.steps.every((s) => s.ok) && (is3d || out.slow.length <= LIMITS.slowCount) && out.heapGrowMB <= LIMITS.heapGrowMB && out.domGrow <= LIMITS.domGrow && out.programsGrow <= LIMITS.programsGrow && z.screen === 'play';
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const mode = process.argv[2] === '3d' ? '3d' : '2d'; const r = await soak(mode, +(process.argv[3] || 0));
  console.log(`${mode.toUpperCase()} 版を ${r.seconds} 秒つづけて動かした`);
  for (const s of r.steps) console.log(`${s.ok ? 'OK' : 'NG'}  ${s.step}（画面: ${s.screen}）`);
  console.log(`後半（${r.from.t} 秒 → ${r.to.t} 秒）: エリア ${r.from.area + 1} → ${r.to.area + 1}／ヒープ ${r.from.heapMB}MB → ${r.to.heapMB}MB（${r.heapGrowMB >= 0 ? '+' : ''}${r.heapGrowMB}／上限 +${LIMITS.heapGrowMB}）／DOM ${r.from.dom} → ${r.to.dom}（上限 +${LIMITS.domGrow}）`);
  if (mode === '3d') console.log(`描画プログラム ${r.from.programs} → ${r.to.programs}（上限 +${LIMITS.programsGrow}）／形 ${r.from.geometries} → ${r.to.geometries}／テクスチャ ${r.from.textures} → ${r.to.textures}`);
  else console.log(`${LIMITS.slowMs}ms 以上のフレーム: ${r.slow.length} 回${r.slow.length ? '（' + r.slow.join(', ') + 'ms）' : ''}（回転・タブ切り替えの直後 1.5 秒はのぞく／上限 ${LIMITS.slowCount} 回）`);
  if (r.errors.length) console.log('エラー: ' + r.errors.join(' / '));
  console.log(r.ok ? 'OK' : 'NG');
  process.exit(r.ok ? 0 : 1);
}
