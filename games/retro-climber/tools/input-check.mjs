// 鉄骨レスキュー — 操作の数値の確認（headless Chromium。サーバーなし）。結果は progress/input-check.json
// 1) キーを押してから主人公が跳ぶまでの遅れ（論理の tick 数。1 tick = 1/60 秒）
// 2) タッチのボタン（ジャンプ・道具・ポーズ・スティック）が、iPad 11・iPhone 相当の縦横と大きさ 小／中／大 で
//    指で押せる大きさ（短い辺 44px 以上）・画面の中・互いに重ならないか・ボタンの文字 12px 以上・主人公が画面で 24px 以上の高さ
//    （iPhone 縦は「追従」で幅 10m だけを映して主人公を左右にも追う。幅全体だと主人公が約 20px と小さかった）
// 使い方（先に GAME=retro-climber VARIANT=all node tools/build-game.js）: node games/retro-climber/tools/input-check.mjs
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
const browser = await pw.chromium.launch();
async function open(url, opts = {}, init = null) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...opts });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (init) await page.addInitScript(init.fn, init.arg);
  await page.route(ORIGIN + '/**', (route) => {
    let p = decodeURIComponent(new URL(route.request().url()).pathname); if (p.endsWith('/')) p += 'index.html';
    const f = join(dist, p);
    if (!existsSync(f) || statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[extname(f)] || 'application/octet-stream', body: readFileSync(f) });
  });
  await page.goto(ORIGIN + url);
  return { page, ctx, errors };
}
const out = { at: new Date().toISOString(), latency: null, touch: [] };

// ---- 1) キー → 跳ぶまで
{
  const { page, ctx, errors } = await open('/?start=1&debug', {}, { fn: () => {
    window.__lat = []; let pend = null;
    import('/shared/config.js').then((m) => { window.__MOVE = m.MOVE; });
    addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.repeat && window.__game && window.__game.run) { const g = window.__game.run.g; (window.__presses = window.__presses || []).push({ tick: g.tick, state: g.player.state, phase: g.phase, missed: pend != null }); pend = g.tick; } }, true);
    const poll = () => { const G = window.__game; if (pend != null && G && G.run) { const p = G.run.g.player; if (p.state === 'air' && p.vy > 0 && window.__MOVE) {
      // 遅い描画では 1 フレームに何 tick も進むので、今の上向きの速さから「跳んでから何 tick たったか」を逆算して引く
      const M = window.__MOVE, since = Math.round((M.jumpV - p.vy) / (M.gravity / 60));
      window.__lat.push(G.run.g.tick - pend - since); pend = null; } } requestAnimationFrame(poll); };
    requestAnimationFrame(poll);
  } });
  for (let i = 0; i < 160; i++) { if (await page.evaluate(() => window.__game && window.__game.run && window.__game.run.g.phase === 'play')) break; await page.waitForTimeout(250); }
  await page.evaluate(() => { const g = window.__game.run.g; g.player.invT = 1e9; if (g.boss) g.boss.timer = 1e9; });
  // 遅い描画ではゲームの時間がゆっくり進むので、着地して 15 tick たってから押す（空中で押すと先行入力になり、遅れの測定にならない）
  const grounded = () => page.evaluate(() => { const g = window.__game.run.g; window.__gt = g.player.state === 'ground' ? (window.__gt ?? g.tick) : null; return window.__gt != null && g.tick - window.__gt >= 15; });
  for (let i = 0; i < 8; i++) {
    for (let k = 0; k < 80 && !(await grounded()); k++) await page.waitForTimeout(100);
    await page.keyboard.down('Space'); await page.waitForTimeout(90); await page.keyboard.up('Space'); await page.waitForTimeout(300);
  }
  await page.waitForTimeout(1500);
  const ticks = await page.evaluate(() => window.__lat);
  out.latency = { presses: 8, jumps: ticks.length, ticks, worstTicks: Math.max(...ticks), worstMs: Math.round(Math.max(...ticks) * 1000 / 60), errors };
  await ctx.close();
}

// ---- 2) タッチのボタンの大きさと配置
const DEVICES = [['iPad 11 横', 1194, 834], ['iPad 11 縦', 834, 1194], ['iPhone 横', 844, 390], ['iPhone 縦', 390, 844]];
for (const [name, w, h] of DEVICES) for (const size of ['s', 'm', 'l']) for (const swap of [false, true]) {
  const { page, ctx, errors } = await open('/?start=1', { viewport: { width: w, height: h }, hasTouch: true, isMobile: true }, { fn: ([sz, sw]) => {
    try { const k = 'retro-climber:save'; const d = JSON.parse(localStorage.getItem(k) || 'null'); if (!d) { localStorage.setItem('__pending', JSON.stringify([sz, sw])); } } catch { /* 無視 */ }
    window.__touchSet = [sz, sw];
  }, arg: [size, swap] });
  for (let i = 0; i < 120; i++) { if (await page.evaluate(() => !!(window.__game && window.__game.save))) break; await page.waitForTimeout(250); }
  await page.evaluate(([sz, sw]) => { const s = window.__game.save; s.setSetting('touchSize', sz); s.setSetting('touchSwap', sw); }, [size, swap]);
  await page.reload();
  for (let i = 0; i < 160; i++) { if (await page.evaluate(() => window.__game && window.__game.run && window.__game.run.g.phase === 'play')) break; await page.waitForTimeout(250); }
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => {
    const ids = ['t-jump', 't-act', 't-pause', 't-stick'];
    const rects = Object.fromEntries(ids.map((id) => { const b = document.getElementById(id).getBoundingClientRect(); return [id, { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }]; }));
    const shown = getComputedStyle(document.getElementById('touch')).display !== 'none';
    // 上の HUD（得点・残りなど）の枠: ボタンがこれに重なると表示が読めない
    const hud = [...document.querySelectorAll('#hud .hud-cell')].map((e) => { const b = e.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; }).filter((b) => b.w > 0);
    // ボタンの中の文字の大きさ（px）と、主人公が画面に映る高さ（px。主人公の背 0.95m × 1m あたりの px）
    const fonts = [...document.querySelectorAll('#touch .t-btn, #touch .t-btn small')].filter((e) => e.textContent.trim()).map((e) => parseFloat(getComputedStyle(e).fontSize));
    const c = window.__game.cam; const heroPx = Math.round(0.95 * innerWidth / (c.right - c.left));
    return { rects, hud, shown, vw: innerWidth, vh: innerHeight, minFont: Math.min(...fonts), heroPx };
  });
  const R = Object.values(r.rects);
  const minSide = Math.min(...R.map((b) => Math.min(b.w, b.h)));
  const inside = R.every((b) => b.x >= 0 && b.y >= 0 && b.x + b.w <= r.vw && b.y + b.h <= r.vh);
  const ov = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const ks = Object.keys(r.rects); let overlap = [];
  for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) if (ov(r.rects[ks[i]], r.rects[ks[j]])) overlap.push(`${ks[i]}×${ks[j]}`);
  for (const k of ks) r.hud.forEach((hb, i) => { if (ov(r.rects[k], hb)) overlap.push(`${k}×HUD${i}`); });
  if (name === 'iPhone 縦' && size === 's' && !swap) await page.screenshot({ path: join(here, 'progress', 'shots', 'touch-iphone-port.jpg'), type: 'jpeg', quality: 82 });   // いちばん小さい場合を目で確認
  out.touch.push({ device: name, size, swap, shown: r.shown, minSide, minFont: r.minFont, heroPx: r.heroPx, inside, overlap, rects: r.rects, errors });
  await ctx.close();
}
await browser.close();
out.ok = out.latency.jumps === out.latency.presses && out.latency.worstTicks <= 2 && !out.latency.errors.length
  && out.touch.every((t) => t.shown && t.minSide >= 44 && t.minFont >= 12 && t.heroPx >= (t.device === 'iPhone 横' ? 30 : 24) && t.inside && !t.overlap.length && !t.errors.length);
writeFileSync(join(here, 'progress', 'input-check.json'), JSON.stringify(out, null, 1) + '\n');
console.log('遅れ', JSON.stringify(out.latency.ticks), `最悪 ${out.latency.worstTicks} tick（${out.latency.worstMs}ms）`);
for (const t of out.touch) console.log(t.device, t.size, t.swap ? '入替' : '', `文字 ${t.minFont}px 主人公 ${t.heroPx}px`);
for (const t of out.touch) if (!(t.shown && t.minSide >= 44 && t.minFont >= 12 && t.heroPx >= (t.device === 'iPhone 横' ? 30 : 24) && t.inside && !t.overlap.length)) console.log('NG', t.device, t.size, t.swap ? '左右入替' : '', `最小 ${t.minSide}px`, t.inside ? '' : '画面外', t.overlap.join(','), t.shown ? '' : '非表示');
console.log(out.ok ? 'OK' : 'NG');
process.exit(out.ok ? 0 : 1);
