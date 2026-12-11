// 鉄骨レスキュー — 「最初の操作から音が出るか」を、自動再生を制限したブラウザー（iPad Safari・Quest Browser と同じ
// 「ユーザー操作がないと音を出せない」設定: --autoplay-policy=user-gesture-required）で確かめる。結果は progress/audio-unlock.json
// 1) 操作前は鳴っていない 2) キー 1 回 3) タッチ 1 回（iPad 相当） 4) ゲームパッドだけ → 案内が出る → クリックで鳴り、案内が消える
// 使い方（先に GAME=retro-climber VARIANT=all node tools/build-game.js）: node games/retro-climber/tools/audio-unlock.mjs
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(here, 'dist');
const require = createRequire(import.meta.url);
const pw = require(existsSync('/opt/node-tools/node_modules/playwright') ? '/opt/node-tools/node_modules/playwright' : 'playwright');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const ORIGIN = 'https://retro-climber.test';
// ヘッドレスの Chromium では自動再生制限のフラグが効かないので、iPad Safari と同じ規則をページ側で再現する:
// ユーザー操作の最中（navigator.userActivation.isActive）でなければ、AudioContext は止まったまま始まり、resume() も効かない
const POLICY = () => {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC || !navigator.userActivation) return;
  const active = () => navigator.userActivation.isActive;
  const realResume = AC.prototype.resume;
  AC.prototype.resume = function () { if (!active()) return Promise.reject(new DOMException('not allowed', 'NotAllowedError')); this.__ok = true; return realResume.call(this); };
  // 操作なしで作られた音は止める。重い機械では止めた後に音の装置が遅れて動き出すことがあるので、操作で再開されるまでは動き出しても止め直す
  window.AudioContext = class extends AC { constructor(...a) { super(...a); if (active()) { this.__ok = true; return; } this.suspend(); this.addEventListener('statechange', () => { if (this.state === 'running' && !this.__ok) this.suspend(); }); } };
};
const browser = await pw.chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
const state = (p) => p.evaluate(() => { const a = window.__game.audio; return { ctx: a.ctx ? a.ctx.state : 'none', hint: !document.getElementById('sound-hint').hidden }; });
async function open(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...opts });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(POLICY);
  await page.route(ORIGIN + '/**', (route) => {
    let p = decodeURIComponent(new URL(route.request().url()).pathname); if (p.endsWith('/')) p += 'index.html';
    const f = join(dist, p);
    if (!existsSync(f) || statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[extname(f)] || 'application/octet-stream', body: readFileSync(f) });
  });
  await page.goto(ORIGIN + '/'); await page.waitForTimeout(3500);
  return { page, ctx, errors };
}
const out = { at: new Date().toISOString(), policy: 'user-gesture-required（ページ側で再現）', cases: {} };
{ // キー
  const { page, ctx, errors } = await open();
  const before = await state(page); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(600);
  out.cases.key = { before, after: await state(page), errors }; await ctx.close();
}
{ // タッチ（iPad 相当）
  const { page, ctx, errors } = await open({ hasTouch: true, isMobile: true, viewport: { width: 1180, height: 820 } });
  const before = await state(page); await page.touchscreen.tap(590, 700); await page.waitForTimeout(600);
  out.cases.touch = { before, after: await state(page), errors }; await ctx.close();
}
{ // ゲームパッドだけ。Playwright の evaluate は「ユーザー操作」扱いになるので使わず、偽のパッドと状態の報告はページ側の初期化スクリプトで行う
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage(); const errors = []; let last = null; const seen = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { const t = m.text();  if (t.startsWith('[snd]')) { last = JSON.parse(t.slice(5)); seen.push(last); } });
  await page.addInitScript(POLICY);
  await page.addInitScript(() => {
    const btn = () => ({ pressed: false, value: 0 });
    const pad = { id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e)', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, btn) };
    navigator.getGamepads = () => [pad];
    // ゲームが立ち上がって（window.__game ができて）から 0.5 秒後に押す。前は読み込み開始から 3.5 秒後に固定で、読み込みが遅いと押したのを拾えなかった
    const press = () => { pad.buttons[13] = { pressed: true, value: 1 }; setTimeout(() => { pad.buttons[13] = btn(); }, 400); };
    const wait = setInterval(() => { if (window.__game && performance.now() > 3000) { clearInterval(wait); setTimeout(press, 500); } }, 50);   // 速いときもタイトルの入力が始まるまで（前と同じ 3.5 秒）は押さない
    setInterval(() => { const G = window.__game; if (!G) return; const a = G.audio; console.log('[snd]' + JSON.stringify({ t: Math.round(performance.now()), ctx: a.ctx ? a.ctx.state : 'none', hint: !document.getElementById('sound-hint').hidden })); }, 250);
  });
  await page.route(ORIGIN + '/**', (route) => {
    let p = decodeURIComponent(new URL(route.request().url()).pathname); if (p.endsWith('/')) p += 'index.html';
    const f = join(dist, p);
    if (!existsSync(f) || statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[extname(f)] || 'application/octet-stream', body: readFileSync(f) });
  });
  await page.goto(ORIGIN + '/'); for (let i = 0; i < 300 && !last; i++) await page.waitForTimeout(100);   // 立ち上がり（ページの [snd] の記録が届く）を待つ。重い機械では 3 秒を超える。page.evaluate は「ユーザー操作」扱いになるので使わない
  await page.waitForTimeout(300);
  while (last && last.t < 3000) await page.waitForTimeout(100);
  const before = last; await page.waitForTimeout(4000);
  const afterPad = last;
  await page.screenshot({ path: join(here, 'progress', 'shots', 'sound-hint.jpg'), type: 'jpeg', quality: 82 });   // 撮影は「操作」にならない
  await page.mouse.click(640, 690); await page.waitForTimeout(4000);
  out.cases.pad = { before, afterPad, afterClick: last, errors }; await ctx.close();
}
await browser.close();
const c = out.cases;
out.ok = c.key.before.ctx !== 'running' && c.key.after.ctx === 'running' && c.touch.after.ctx === 'running'
  && c.pad.afterPad.ctx !== 'running' && c.pad.afterPad.hint && c.pad.afterClick.ctx === 'running' && !c.pad.afterClick.hint
  && Object.values(c).every((v) => !v.errors.length);
writeFileSync(join(here, 'progress', 'audio-unlock.json'), JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify(out.cases), out.ok ? 'OK' : 'NG');
process.exit(out.ok ? 0 : 1);
