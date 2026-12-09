// AEGIS RELAY — 2D の「JavaScript 側」の重さの計測（125 回目。サーバーは立てない。Playwright と Chromium が要る）
// 使い方: node tools/frames2d.js [--throttle 4]
// --throttle N: CPU を N 倍遅くして（低スペック機の見立て。N100 ≒ 4）測る。合格は JavaScript が時間の 25% 以下（残りを描画に回せる）。
//   1 コマあたりの時間も出すが、コンテナはソフトウェア描画でコマ数が実機より少ないので参考（合否に使わない）
// コンテナはソフトウェア描画なので、drawImage などの描画命令（ネイティブ）の時間は実機の GPU と比べられない。
// そこで CPU プロファイラーで「描画命令をのぞいた JavaScript だけの時間」を、ふつうの飛行・コアの撃破・エリアの切り替えの 3 場面で測る。
// 見るもの: どの関数も 1 場面（9 秒）で合計 400ms（約 4.4%）を超えない／JavaScript 全体で 1 場面 1500ms（約 17%）を超えない。
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.txt': 'text/plain' };
const TH = (() => { const i = process.argv.indexOf('--throttle'); return i > 0 ? Number(process.argv[i + 1]) || 4 : 1; })();
export const LIMITS = { fnMs: 400 * TH, jsMs: 1500 * TH, windowMs: 9000, share: 0.25 };
const NATIVE = (n) => !n.callFrame.url || /^\(/.test(n.callFrame.functionName); // URL のない関数＝描画命令などのネイティブ、(idle)・(program)・(garbage collector)

const { chromium } = require('playwright');
const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-frames-'));
execFileSync(process.execPath, [path.join(here, 'build.js')], { env: { ...process.env, AEGIS_DIST: dist, VARIANT: 'all' }, stdio: 'ignore' });
const b = await chromium.launch(); let ng = 0;
try {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await ctx.route('https://aegis.test/**', (r) => { let p = decodeURIComponent(new URL(r.request().url()).pathname); if (p.endsWith('/')) p += 'index.html'; const f = path.join(dist, p); if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: 'nf' }); r.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' } }); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('https://aegis.test/play2d/?debug=1&inv'); await p.waitForTimeout(2500); await p.evaluate(() => __app.select(0)); await p.waitForTimeout(3000);
  const cdp = await ctx.newCDPSession(p); if (TH > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: TH });
  await p.evaluate(() => { window.__fc = 0; const f = () => { window.__fc++; requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
  const scenes = [['ふつうの飛行', null], ['コアへ近づいて撃破', () => { const g = __app.game; g.scroll = g.def.coreWy - 60; }], ['つぎのエリア', null]];
  for (const [name, fn] of scenes) {
    if (fn) { await p.evaluate(fn); await p.waitForTimeout(3000); } // 盤面を飛ばした直後は地形の帯をまとめて焼くので（実際のプレイでは起きない）、落ち着いてから測る
    const fc0 = await p.evaluate(() => window.__fc); await cdp.send('Profiler.start'); await p.waitForTimeout(LIMITS.windowMs);
    const { profile } = await cdp.send('Profiler.stop'); const byId = new Map(profile.nodes.map((n) => [n.id, n])), self = new Map(); let js = 0;
    profile.samples.forEach((id, i) => { const n = byId.get(id), d = (profile.timeDeltas[i] || 0) / 1000; if (NATIVE(n)) return; js += d; const k = `${n.callFrame.functionName || '(無名)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + d); });
    const frames = Math.max(1, (await p.evaluate(() => window.__fc)) - fc0), perF = js / frames;
    const top = [...self].sort((a, c) => c[1] - a[1]).slice(0, 3), bad = js > LIMITS.jsMs || (top[0] && top[0][1] > LIMITS.fnMs) || (TH > 1 && js / LIMITS.windowMs > LIMITS.share); if (bad) ng++;
    console.log(`${bad ? 'NG' : 'ok'} ${name}${TH > 1 ? `（CPU ${TH} 倍遅く）` : ''}: JavaScript ${js.toFixed(0)}ms / ${LIMITS.windowMs}ms・描いたコマ ${frames}・時間の ${(js / LIMITS.windowMs * 100).toFixed(1)}%・1 コマ ${perF.toFixed(2)}ms（参考）　多い順 ${top.map(([k, v]) => `${k} ${v.toFixed(0)}ms`).join('、')}`);
  }
  if (errs.length) { ng++; console.log('NG ページの例外', errs.slice(0, 3)); }
} finally { await b.close(); fs.rmSync(dist, { recursive: true, force: true }); }
console.log(ng ? `[frames2d] NG ${ng}` : '[frames2d] OK（描画命令をのぞいた JavaScript は軽い）');
process.exit(ng ? 1 : 0);
