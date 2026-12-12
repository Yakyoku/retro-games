// 鉄骨レスキュー — 画面の点検（2026-12-12 追加。「画面の流れ」が 3 回の改善で上がらなかったため、目で探すのをやめ、全画面を機械で測る）。
// タイトル・モード・設定・遊び方・キャラクター紹介・チュートリアル・プレイ・ポーズを、PC 横・iPhone 縦・iPhone 横で開き、
//   ① 文字が画面の外にはみ出していないか ② ボタン・行の中で文字が切れていないか（scrollWidth）③ 文字が 12px 以上か
//   ④ 画面の上下に真っ黒な帯（描画の届かない所）がないか（撮影の明るさで行ごとに測る）
// を調べ、progress/ui-audit.json に書く。問題があれば終了コード 1。dist をサーバーなしで headless Chromium に渡す（shoot.mjs と同じ）。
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
const VIEWS = [['PC 横', 1280, 720], ['iPhone 縦', 390, 844], ['iPhone 横', 844, 390]];
const act = (label) => (l) => { const m = window.__game.menu(); m.items.find((i) => i.label === l).act(); };
const SCREENS = {
  title: async (p) => {},
  mode: async (p) => { await p.evaluate(act(), '2Dで遊ぶ'); },
  settings: async (p) => { await p.evaluate(act(), '設定'); },
  help: async (p) => { await p.evaluate(act(), '遊び方・操作'); },
  chars: async (p) => { await p.evaluate(act(), 'キャラクター紹介'); await p.waitForTimeout(1500); },
  tutorial: async (p) => { await p.evaluate(() => window.__game.start({ stage: 'tutorial', practice: true })); await waitPlay(p); },
  play: async (p) => { await p.evaluate(() => window.__game.start()); await waitPlay(p); await p.waitForTimeout(1500); },
  pause: async (p) => { await p.evaluate(() => window.__game.start()); await waitPlay(p); await p.keyboard.press('Escape'); },
};
async function waitPlay(p) { for (let i = 0; i < 240; i++) { if (await p.evaluate(() => window.__game.run && window.__game.run.g.phase === 'play')) return; await p.waitForTimeout(250); } }

const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const out = { at: new Date().toISOString(), cases: [] };
for (const [vname, w, h] of VIEWS) for (const [sname, go] of Object.entries(SCREENS)) {
  if (process.env.UI_AUDIT_ONLY && !process.env.UI_AUDIT_ONLY.split(',').includes(`${vname}:${sname}`)) continue;
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.route(ORIGIN + '/**', (route) => {
    let q = decodeURIComponent(new URL(route.request().url()).pathname); if (q.endsWith('/')) q += 'index.html';
    const f = join(dist, q);
    if (!existsSync(f) || statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[extname(f)] || 'application/octet-stream', body: readFileSync(f) });
  });
  await page.goto(ORIGIN + '/?debug');
  for (let i = 0; i < 120; i++) { if (await page.evaluate(() => !!(window.__game && window.__game.menu()))) break; await page.waitForTimeout(250); }
  await page.waitForTimeout(1500);
  await go(page);
  await page.waitForTimeout(1500);
  await page.evaluate(() => { for (const el of document.querySelectorAll('#hud-fps')) el.style.display = 'none'; });
  const r = await page.evaluate(() => {
    const W = innerWidth, H = innerHeight, issues = [];
    const vis = (e) => { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && !e.closest('[hidden]'); };
    // 文字を直接持つ要素
    const texts = [...document.body.querySelectorAll('*')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && vis(e) && !e.closest('canvas'));
    let minFont = 99, minFontText = '';
    for (const e of texts) {
      const b = e.getBoundingClientRect(), t = e.textContent.trim().slice(0, 24), fs = parseFloat(getComputedStyle(e).fontSize);
      if (fs < minFont) { minFont = fs; minFontText = t; }
      const sc = e.closest('.panel-box'); const inScroll = sc && sc.scrollHeight > sc.clientHeight + 2 && ['auto', 'scroll'].includes(getComputedStyle(sc).overflowY);   // スクロールする箱の中は、下の「選んだ行が見えるか」で確かめる
      if (!inScroll && (b.left < -1 || b.top < -1 || b.right > W + 1 || b.bottom > H + 1)) issues.push(`画面の外: 「${t}」(${Math.round(b.left)},${Math.round(b.top)}〜${Math.round(b.right)},${Math.round(b.bottom)})`);
      if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX !== 'visible') issues.push(`文字が切れる: 「${t}」(${e.scrollWidth}>${e.clientWidth})`);
    }
    // ボタン・行は、中の文字の幅が枠を超えていないか（overflow: visible でもはみ出しは見える）
    for (const e of document.querySelectorAll('.menu-item, button, .hud-cell, .tag, .edge-mark')) if (vis(e) && e.scrollWidth > e.clientWidth + 2) issues.push(`枠からはみ出す: 「${e.textContent.trim().slice(0, 24)}」(${e.scrollWidth}>${e.clientWidth})`);
    // HUD どうしの重なり（得点の枠・札・端の印）
    const hb = [...document.querySelectorAll('#hud .hud-cell, #hud .tag, #hud .edge-mark')].filter(vis).map((e) => [e.textContent.trim().slice(0, 12), e.getBoundingClientRect()]);
    for (let i = 0; i < hb.length; i++) for (let j = i + 1; j < hb.length; j++) { const [ta, a] = hb[i], [tb, b] = hb[j]; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) issues.push(`HUD が重なる: 「${ta}」と「${tb}」`); }
    if (minFont < 12) issues.push(`文字が小さい: ${minFont}px 「${minFontText}」`);
    // パネルが縦に収まらずスクロールが要るか（要るなら、スクロールできるか）
    for (const e of document.querySelectorAll('.panel, #panel, #title-screen')) if (vis(e) && e.scrollHeight > e.clientHeight + 2 && !['auto', 'scroll'].includes(getComputedStyle(e).overflowY)) issues.push(`パネルが縦に収まらず、スクロールもできない (${e.scrollHeight}>${e.clientHeight})`);
    return { issues, minFont: Math.round(minFont * 10) / 10 };
  });
  // スクロールする箱のメニュー: ↓ で最後の行まで選んでいき、選んだ行がいつも画面の中に見えるか
  const nav = await page.evaluate(() => { const box = document.querySelector('#panel:not([hidden]) .panel-box'); return box && box.scrollHeight > box.clientHeight + 2 ? document.querySelectorAll('#panel-menu li, #panel li').length : 0; });
  for (let i = 0; i < nav - 1; i++) {
    await page.keyboard.press('ArrowDown'); await page.waitForTimeout(60);
    const v = await page.evaluate(() => { const s = document.querySelector('#panel li.sel'); if (!s) return null; const b = s.getBoundingClientRect(); return b.top >= -1 && b.bottom <= innerHeight + 1 ? null : s.textContent.trim().slice(0, 20); });
    if (v) { r.issues.push(`↓ で選んだ行が画面の外: 「${v}」`); break; }
  }
  // 上下の真っ黒な帯: 撮影を 64 列に縮め、行ごとの平均の明るさが 6 未満の行が上・下から何 % 続くか
  const buf = await page.screenshot({ type: 'png', timeout: 120000 });
  const band = await page.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const H = 200, c = document.createElement('canvas'); c.width = 64; c.height = H; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 64, H);
    // 行の 40% 以上が真っ黒（明るさ 6 未満）なら黒い行とみなす（真ん中に案内の枠などがあっても、左右が黒なら帯として数える）
    const d = g.getImageData(0, 0, 64, H).data, black = (y) => { let n = 0; for (let x = 0; x < 64; x++) { const i = (y * 64 + x) * 4; if (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114 < 6) n++; } return n >= 64 * 0.4; };
    let top = 0; while (top < H && black(top)) top++; let bot = 0; while (bot < H && black(H - 1 - bot)) bot++;
    return { top: Math.round(top / H * 100), bottom: Math.round(bot / H * 100) };
  }, buf.toString('base64'));
  if (process.env.UI_AUDIT_SHOTS) writeFileSync(join(process.env.UI_AUDIT_SHOTS, `${vname.replace(/\s/g, '')}-${sname}.png`), buf);   // 目で確かめたいときだけ撮影を残す
  if (band.top >= 3) r.issues.push(`上に黒い帯 ${band.top}%`);
  if (band.bottom >= 3) r.issues.push(`下に黒い帯 ${band.bottom}%`);
  if (errors.length) r.issues.push(...errors.map((e) => '例外: ' + e));
  out.cases.push({ view: vname, screen: sname, ...r, band });
  console.log(r.issues.length ? '×' : '○', vname, sname, `文字 ${r.minFont}px`, `黒帯 上${band.top}% 下${band.bottom}%`, r.issues.join(' ／ '));
  await page.close();
}
await browser.close();
out.ok = out.cases.every((c) => !c.issues.length);
writeFileSync(join(here, 'progress', 'ui-audit.json'), JSON.stringify(out, null, 1) + '\n');
console.log(out.ok ? '画面の点検 OK' : `画面の点検 NG（${out.cases.filter((c) => c.issues.length).length} 件）`);
process.exit(out.ok ? 0 : 1);
