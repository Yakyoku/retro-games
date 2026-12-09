// 文字のコントラストの自動点検（画面のわかりやすさ）: 2D 版のメニュー 7 つ・遊んでいる画面・一時停止を開き、
// 文字を持つ要素ごとに、画面の撮影から文字の外接箱のすぐ外側（2〜4px）の画素を背景として取り出し、
// 文字の色（getComputedStyle の color、親の opacity を掛けた不透明度で背景と混ぜる）との WCAG のコントラスト比を出す。
// 背景の画素ごとの比の中央値で判定する（下から 10% にすると、となりの残機の玉などの絵を背景と数えてしまった）。
// 基準: ふつうの文字 4.5、大きな文字（24px 以上か 18.66px 以上の太字）3。読みがな（rt）も 4.5。文字の縁どり（text-shadow）は数えない（厳しめ）。
// 使い方（作品フォルダで）: VARIANT=all node tools/build.js && node tools/contrast-audit.mjs → docs/contrast-audit.json
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const SIZES = [[375, 667, 'スマホ縦'], [1280, 800, 'PC']];
const MENUS = ['title', 'difficulty', 'practice', 'settings', 'keys', 'records', 'howto'];

async function measure(png) {
  const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
  const sx = img.width / innerWidth, sy = img.height / innerHeight;
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const L = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const visible = (el) => { const s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const chain = (el) => { let op = 1; for (let e = el; e && e !== document.documentElement; e = e.parentElement) { if (!visible(e)) return null; op *= +getComputedStyle(e).opacity; } return op; };
  const name = (el) => (el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).join('.') : '')) + '「' + el.textContent.trim().slice(0, 14) + '」';
  const out = []; let n = 0;
  // ほかの文字の箱（読みがなの下の漢字など）に入る画素は背景として数えない
  const textEls = [...document.querySelectorAll('body *')].filter((el) => !['SCRIPT', 'STYLE', 'CANVAS', 'svg'].includes(el.tagName) && [...el.childNodes].some((q) => q.nodeType === 3 && q.textContent.trim()));
  const rectOf = (el) => { const rg = document.createRange(); rg.selectNodeContents(el); return rg.getBoundingClientRect(); };
  const allRects = textEls.map((el) => ({ el, r: rectOf(el) }));
  // 背景を持ついちばん近い祖先（自分を含む）の内側に輪を収める（細い棒の中の数字の輪が棒の外へ出ないように）
  const bgBox = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const st = getComputedStyle(e), bc = st.backgroundColor.match(/[\d.]+/g); if ((bc && (bc[3] === undefined || +bc[3] > 0)) || st.backgroundImage !== 'none') { const b = e.getBoundingClientRect(), bw = parseFloat(st.borderLeftWidth) + 1; return { l: b.left + bw, t: b.top + bw, r: b.right - bw, b: b.bottom - bw }; } } return { l: 0, t: 0, r: innerWidth, b: innerHeight }; };
  for (const el of textEls) {
    const op = chain(el); if (op == null) continue;
    const st = getComputedStyle(el), m = st.color.match(/[\d.]+/g).map(Number), ca = (m[3] ?? 1) * op;
    const rg = document.createRange(); rg.selectNodeContents(el); const r = rg.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) continue; // 画面に全部入っている文字だけ（スクロールの外は撮れない）
    { let clipped = false; for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) { const st = getComputedStyle(e); if (/(auto|scroll|hidden)/.test(st.overflowY)) { const b = e.getBoundingClientRect(); if (r.top < b.top - 1 || r.bottom > b.bottom + 1) { clipped = true; break; } } } if (clipped) continue; } // スクロールの枠で途中が隠れている文字も数えない
    { const ex = Math.min(innerWidth - 1, Math.max(0, (r.left + r.right) / 2)), ey = Math.min(innerHeight - 1, Math.max(0, (r.top + r.bottom) / 2)), top = document.elementFromPoint(ex, ey); if (top && top !== el && !el.contains(top) && !top.contains(el) && getComputedStyle(top).pointerEvents !== 'none') continue; } // 上に別の画面（一時停止の幕など）が重なっている文字は数えない
    if (ca < 0.05) continue; // 透明な文字（グラデーションの塗りなど）は数えない
    // 背景は文字の外接箱のすぐ外側の輪（2〜4px 外）から取る。箱の中だと文字の縁のぼかした画素を背景と数えてしまう
    const bg = [], pad = [2, 3, 4];
    const bb = bgBox(el), others = allRects.filter((o) => o.el !== el && !o.el.contains(el) && !el.contains(o.el));
    const px = (X, Y) => { const cx = X / sx, cy = Y / sy; if (cx < bb.l || cx > bb.r || cy < bb.t || cy > bb.b) { X = Math.round(Math.min(bb.r, Math.max(bb.l, cx)) * sx); Y = Math.round(Math.min(bb.b, Math.max(bb.t, cy)) * sy); } if (others.some((o) => X / sx >= o.r.left - 1 && X / sx <= o.r.right + 1 && Y / sy >= o.r.top - 1 && Y / sy <= o.r.bottom + 1)) return; if (X < 0 || Y < 0 || X >= c.width || Y >= c.height) return; const q = x.getImageData(X, Y, 1, 1).data; const dist = Math.abs(q[0] - m[0]) + Math.abs(q[1] - m[1]) + Math.abs(q[2] - m[2]); if (dist > 60) bg.push([q[0], q[1], q[2]]); };
    for (const p of pad) { const L0 = Math.round((r.left - p) * sx), R0 = Math.round((r.right + p) * sx), T0 = Math.round((r.top - p) * sy), B0 = Math.round((r.bottom + p) * sy); const stp = Math.max(1, Math.floor((R0 - L0) / 40)); for (let X = L0; X <= R0; X += stp) { px(X, T0); px(X, B0); } const stq = Math.max(1, Math.floor((B0 - T0) / 12)); for (let Y = T0; Y <= B0; Y += stq) { px(L0, Y); px(R0, Y); } }
    if (bg.length < 8) continue; // 背景が見つからない（文字で埋まっている）ものは数えない
    n++;
    const rs = bg.map(([br, bgc, bb]) => { const tr = m[0] * ca + br * (1 - ca), tg = m[1] * ca + bgc * (1 - ca), tb = m[2] * ca + bb * (1 - ca); return ratio(L(tr, tg, tb), L(br, bgc, bb)); }).sort((a, b) => a - b);
    const low = rs[Math.floor(rs.length * 0.5)], fs = parseFloat(st.fontSize), bold = +st.fontWeight >= 700, large = fs >= 24 || (fs >= 18.66 && bold), need = large ? 3 : 4.5;
    if (low < need) out.push({ el: name(el), ratio: +low.toFixed(2), need, px: +fs.toFixed(1), color: st.color, shadow: st.textShadow !== 'none' });
  }
  return { texts: n, issues: out };
}

const browser = await chromium.launch();
const report = [];
for (const [w, h, label] of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  await ctx.route('https://tg.test/**', (r) => {
    let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('https://tg.test/experiments/01-2d/'); await page.waitForTimeout(1200);
  const scene = async (nm) => { const png = (await page.screenshot()).toString('base64'); const r = await page.evaluate(`(${measure})(${JSON.stringify(png)})`); report.push({ size: label, w, h, scene: nm, ...r }); };
  for (const m of MENUS) { await page.evaluate((m) => window.__app.openMenu(m), m); await page.waitForTimeout(900); /* メニューの出てくる動き（不透明度）が終わるまで待つ */ await scene(`メニュー:${m}`); }
  await page.evaluate(() => window.__app.startGame('normal', 'arcade', 0)); await page.waitForTimeout(2600);
  await scene('遊んでいる画面');
  for (const st of [5, 9]) { await page.evaluate((s) => window.__app.startGame('normal', 'arcade', s - 1), st); await page.waitForTimeout(2600); await scene(`遊んでいる画面（${st} 面）`); }
  await page.evaluate(() => window.__app.pause()); await page.waitForTimeout(900);
  await scene('一時停止');
  if (errs.length) report.push({ size: label, scene: 'エラー', texts: 0, issues: errs.map((e) => ({ el: '例外 ' + e })) });
  await ctx.close();
}
await browser.close();
writeFileSync(join(here, 'docs/contrast-audit.json'), JSON.stringify(report, null, 1) + '\n');
const n = report.reduce((a, r) => a + r.issues.length, 0), t = report.reduce((a, r) => a + r.texts, 0);
for (const r of report) for (const i of r.issues) console.log(`${r.size} ${r.scene}: ${i.el} 比 ${i.ratio}（基準 ${i.need}・${i.px}px・${i.color}${i.shadow ? '・縁どりあり' : ''}）`);
console.log(`点検 ${report.length} 場面・文字 ${t}・問題 ${n} 件`);
