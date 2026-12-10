// きびしいブラウザーでの起動の点検（自動）。2D と 3D のページを、次の条件を 1 つずつ・全部まとめて入れて開き、
// 1 面を始めて 4 秒キーで動かし、一時停止・再開・設定の保存までを通して、例外（pageerror）と console.error を数える。
//   storage: localStorage の読み書きが例外（プライベートモードや保存の禁止）
//   noaudio: AudioContext / webkitAudioContext が無い
//   nopad:   navigator.getGamepads・vibrate が無い
//   nomotion: prefers-reduced-motion（動きを減らす設定）
//   all:     上の全部
// 結果 docs/robust-audit.json。使い方（作品フォルダで）: VARIANT=all node tools/build.js && node tools/robust-audit.mjs
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const INIT = {
  storage: () => { const bad = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); }, clear() {}, key() { return null; }, length: 0 }; Object.defineProperty(window, 'localStorage', { get: () => bad, configurable: true }); },
  noaudio: () => { delete window.AudioContext; delete window.webkitAudioContext; window.AudioContext = undefined; window.webkitAudioContext = undefined; },
  nopad: () => { Object.defineProperty(Navigator.prototype, 'getGamepads', { value: undefined, configurable: true }); Object.defineProperty(Navigator.prototype, 'vibrate', { value: undefined, configurable: true }); },
  nomotion: null,
};
const CASES = ['none', 'storage', 'noaudio', 'nopad', 'nomotion', 'all'];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const out = [];
for (const site of ['01-2d', '02-vr']) for (const cs of CASES) {
  const on = cs === 'all' ? Object.keys(INIT) : cs === 'none' ? [] : [cs];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: on.includes('nomotion') ? 'reduce' : 'no-preference' });
  for (const k of on) if (INIT[k]) await ctx.addInitScript(INIT[k]);
  await ctx.route('https://tg.test/**', (r) => {
    let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push('例外: ' + e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  let ok = false, moved = 0, phase = '';
  try {
    await page.goto(`https://tg.test/experiments/${site}/`); await page.waitForTimeout(2500);
    await page.mouse.click(640, 400); // 最初の操作（音の開始のきっかけ）
    await page.evaluate(() => window.__app.startGame('normal', 'arcade', 0)); await page.waitForTimeout(2500);
    // 始まりの帯（intro）が終わるまで待ってからキーを押す。3D はソフトウェア描画で 4fps ほどのうえ固定 tick の dt が 0.25 秒で打ち切られるので、
    // 2.5 秒待っても intro のことがあり、動いた量が 0〜2 とばらついて「動かない」と誤って出た（改善 164）
    for (let k = 0; k < 40 && (await page.evaluate(() => window.__app.game.phase)) !== 'play'; k++) await page.waitForTimeout(250);
    const x0 = await page.evaluate(() => window.__app.game.red.x);
    await page.keyboard.down('KeyD'); await page.waitForTimeout(1500); await page.keyboard.up('KeyD');
    moved = +(await page.evaluate(() => window.__app.game.red.x) - x0).toFixed(2);
    await page.evaluate(() => { window.__app.pause(); }); await page.waitForTimeout(400);
    await page.evaluate(() => { window.__app.resume(); }); await page.waitForTimeout(600);
    phase = await page.evaluate(() => window.__app.game && window.__app.game.phase);
    // 2D は動きを減らす設定が描画に伝わっているか（画面の揺れを止める）も見る。3D はソフトウェア描画で 4fps ほどなので動いた量は小さい
    const red = site === '01-2d' ? await page.evaluate(() => window.__r2d.reduced) : null;
    ok = moved > (site === '01-2d' ? 0.5 : 0.1) && phase === 'play' && (red === null || red === on.includes('nomotion'));
  } catch (e) { errs.push('点検の失敗: ' + e.message); }
  out.push({ site: site === '01-2d' ? '2D' : '3D', case: cs, ok, moved, phase, errs: [...new Set(errs)].slice(0, 6) });
  console.log(site, cs, ok ? 'OK' : 'NG', moved, phase, errs.length);
  await ctx.close();
}
await browser.close();
const issues = out.filter((o) => !o.ok || o.errs.length);
writeFileSync(join(here, 'docs/robust-audit.json'), JSON.stringify({ at: new Date().toISOString(), issues: issues.length, cases: out }, null, 1) + '\n');
console.log(`場面 ${out.length}・問題 ${issues.length} 件`);
for (const o of issues) console.log(' ', o.site, o.case, o.errs.join(' / '));
