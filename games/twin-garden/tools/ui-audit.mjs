// 画面のわかりやすさの自動点検: 2D 版のメニュー・HUD・一時停止を、スマホ〜テレビの 5 つの画面の大きさで開き、
// 文字が小さすぎないか・画面の外にはみ出していないか（スクロールできる枠の中は除く）・横に切れていないか・
// 文字どうしが重なっていないか・読みがな（ruby）の字が小さすぎないかを測る。結果 docs/ui-audit.json
// 使い方（作品フォルダで）: VARIANT=all node tools/build.js && node tools/ui-audit.mjs
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const SIZES = [[375, 667, 'スマホ縦'], [667, 375, 'スマホ横'], [1024, 768, 'iPad 横'], [1280, 800, 'PC'], [1920, 1080, 'テレビ']];
const MENUS = ['title', 'difficulty', 'practice', 'settings', 'keys', 'records', 'howto'];
// 基準: ふつうの文字 12px・読みがな 8px 以上（audit の中に書く。ブラウザーで実行するため）。テレビの遊んでいる画面だけ HUD の文字 22px 以上

function audit(tv = false) {
  const MIN_PX = tv ? 22 : 12, MIN_RT = 8; // テレビ（1920×1080）の遊んでいる画面は離れて見るので 22px 以上
  const vw = innerWidth, vh = innerHeight, out = [];
  const visible = (el) => { const s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const chainVisible = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) if (!visible(e)) return false; return true; };
  const scroller = (el) => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if (/(auto|scroll)/.test(s.overflowY + s.overflowX) && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1)) return e; } return null; };
  const name = (el) => (el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '')) + '「' + el.textContent.trim().slice(0, 16) + '」';
  // 文字を直接持つ要素
  const texts = [...document.querySelectorAll('body *')].filter((el) => !['SCRIPT', 'STYLE', 'CANVAS'].includes(el.tagName) && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && chainVisible(el));
  const boxes = [];
  for (const el of texts) {
    const fs = parseFloat(getComputedStyle(el).fontSize), isRt = el.tagName === 'RT';
    if (fs < (isRt ? MIN_RT : MIN_PX)) out.push({ kind: isRt ? '読みがなが小さい' : tv ? 'テレビで文字が小さい' : '文字が小さい', el: name(isRt ? el.parentElement : el), px: +fs.toFixed(1) });
    const rg = document.createRange(); rg.selectNodeContents(el); const r = rg.getBoundingClientRect();
    if (!r.width) continue;
    const sc = scroller(el);
    if (!sc && (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1)) out.push({ kind: '画面の外', el: name(el), rect: [r.left, r.top, r.right, r.bottom].map(Math.round) });
    if (sc) { const b = sc.getBoundingClientRect(); if (r.left < b.left - 1 || r.right > b.right + 1) out.push({ kind: '枠から横にはみ出す', el: name(el) }); }
    // 重なりはその要素の直下の文字だけで比べる（ruby の箱には読みがなのはみ出しが入り、隣の文字と重なって見えるため）
    if (!isRt && !sc) { let u = null; for (const n of el.childNodes) { if (n.nodeType !== 3 || !n.textContent.trim()) continue; const q = document.createRange(); q.selectNodeContents(n); const b = q.getBoundingClientRect(); if (!b.width) continue; u = u ? { left: Math.min(u.left, b.left), right: Math.max(u.right, b.right), top: Math.min(u.top, b.top), bottom: Math.max(u.bottom, b.bottom) } : { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; } if (u && el.tagName === 'RUBY') { const e = el.getBoundingClientRect(); u.left = Math.max(u.left, e.left); u.right = Math.min(u.right, e.right); } if (u) boxes.push({ el, r: u }); }
    // ruby の本文の文字の範囲は ruby の箱より 4px ほど左右に広く出る（Chromium）ので、ruby の箱の内側に切る
  }
  // 横に切れている（overflow: hidden で中身が広い）
  for (const el of document.querySelectorAll('body *')) { if (!chainVisible(el)) continue; const s = getComputedStyle(el); if (s.overflowX === 'hidden' && el.scrollWidth > el.clientWidth + 2 && el.textContent.trim() && s.textOverflow !== 'ellipsis') out.push({ kind: '横に切れている', el: name(el), over: el.scrollWidth - el.clientWidth }); }
  // 縦に切れている（overflow: hidden の枠より文字の行が高い）
  for (const el of texts) { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) { const st = getComputedStyle(e); if (st.overflowY === 'hidden' || st.overflow === 'hidden') { const rg = document.createRange(); rg.selectNodeContents(el); const r = rg.getBoundingClientRect(), b = e.getBoundingClientRect(); if (r.height && (r.top < b.top - 1.5 || r.bottom > b.bottom + 1.5)) out.push({ kind: '縦に切れている', el: name(el), over: +Math.max(b.top - r.top, r.bottom - b.bottom).toFixed(1) }); break; } } }
  // 短いことば（読みがなを除いて 6 字以下）が途中で折り返している。文字そのもの（読みがな以外のテキスト）の行の位置で数える
  for (const el of document.querySelectorAll('.hud-k, .hud-row > span, .thint span')) {
    if (!chainVisible(el)) continue;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), lines = new Set(); let txt = '';
    for (let n; (n = walker.nextNode());) { if (n.parentElement.closest('rt') || !n.textContent.trim()) continue; txt += n.textContent.trim(); for (let k = 0; k < n.textContent.length; k++) { if (!n.textContent[k].trim()) continue; const rg = document.createRange(); rg.setStart(n, k); rg.setEnd(n, k + 1); const q = rg.getBoundingClientRect(); if (q.width) lines.add(Math.round(q.bottom / (q.height * 0.6))); } }
    if (txt && txt.length <= 6 && lines.size > 1) out.push({ kind: '短いことばが折り返す', el: name(el) });
  }
  // 1 字だけの行（文の最後の 1 字や句読点だけが次の行に落ちる）。読みがなを除いた文字の下端で行を分ける
  for (const el of document.querySelectorAll('p, h1, h2, li')) {
    if (!chainVisible(el)) continue;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), ch = [];
    for (let n; (n = walker.nextNode());) { if (n.parentElement.closest('rt')) continue; for (let k = 0; k < n.textContent.length; k++) { const c = n.textContent[k]; if (!c.trim()) continue; const rg = document.createRange(); rg.setStart(n, k); rg.setEnd(n, k + 1); const q = rg.getBoundingClientRect(); if (q.width) ch.push({ c, b: q.bottom, h: q.height }); } }
    if (ch.length < 4) continue;
    const rows = []; for (const q of ch) { const r = rows.find((r) => Math.abs(r.b - q.b) < q.h * 0.5); if (r) r.n.push(q.c); else rows.push({ b: q.b, n: [q.c] }); }
    if (rows.length > 1 && rows.some((r) => r.n.filter((c) => !/[。、！？!?）」・…]/.test(c)).length <= 1)) out.push({ kind: '1字だけの行', el: name(el) + '「' + rows.map((r) => r.n.join('')).join('／') + '」' });
  }
  // 小さな部品（残機の玉など）が縦に積み重なる: 同じ行のはずの兄弟が 2 段以上
  for (const row of document.querySelectorAll('.hud-row > span:not(.hud-k)')) { if (!chainVisible(row)) continue; const kids = [...row.children].filter((k) => k.getBoundingClientRect().width); if (kids.length > 1 && new Set(kids.map((k) => Math.round(k.getBoundingClientRect().top))).size > 1) out.push({ kind: '部品が折り返す', el: name(row) }); }
  // 文字どうしの重なり（親子は除く・4px 以上）
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j]; if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
    const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), oy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (ox > 4 && oy > 4) out.push({ kind: '文字が重なる', el: name(a.el) + ' × ' + name(b.el) });
  }
  return { texts: texts.length, issues: out };
}

const browser = await chromium.launch();
const report = [];
for (const [w, h, label] of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 1100, isMobile: w < 700 });
  await ctx.route('https://tg.test/**', (r) => {
    let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('https://tg.test/experiments/01-2d/'); await page.waitForTimeout(1200);
  const scenes = [];
  for (const m of MENUS) { await page.evaluate((m) => window.__app.openMenu(m), m); await page.waitForTimeout(150); scenes.push([`メニュー:${m}`, await page.evaluate(`(${audit})()`)]); }
  await page.evaluate(() => window.__app.startGame('normal', 'arcade', 0)); await page.waitForTimeout(2600);
  scenes.push(['遊んでいる画面', await page.evaluate(`(${audit})(${w >= 1600})`)]);
  await page.evaluate(() => window.__app.pause()); await page.waitForTimeout(200);
  scenes.push(['一時停止', await page.evaluate(`(${audit})()`)]);
  // 結果の画面（いちばん長い行の組み合わせ: わざ・いちどに・つぎは。新記録つき）
  for (const [sc, waza] of [['結果（わざ 1 つ）', { corner: 1 }], ['結果（わざなし）', {}]]) {
    await page.evaluate((waza) => { const a = window.__app; a.lastNewRecord = true; a.lastResultTitle = 'クリア！'; a.game.result = { score: 123450, stage: 12, stats: { captures: 38, bestMult: 1.75, chests: 3, bonuses: 2, waza, bestChain: 1, bestCatch: Object.keys(waza).length ? 8 : 0 } }; a.openMenu('result'); }, waza);
    await page.waitForTimeout(150); scenes.push([sc, await page.evaluate(`(${audit})()`)]);
  }
  // お知らせの帯の長い場面（練習 4 つ・星 2 つのクリア＋補足＋ボーナスへ・ボーナスの始まり）。帯は毎フレーム描き直されるので、差し替えと点検を同じ同期処理で行う
  await page.evaluate(() => window.__app.startGame('normal', 'arcade', 0)); await page.waitForTimeout(1500);
  const BAN = [...[0, 1, 2, 3].map((i) => [`帯:練習${i + 1}`, `{ phase: 'intro', def: LESSONS[${i}] }`]),
    ['帯:クリア（星 2・ボーナスへ）', `{ phase: 'clear', def: STAGES[11], stars: 2, stageTicks: 12000, stageMisses: 1, pendingBonus: true }`],
    ['帯:ボーナス', `{ phase: 'bonusIntro', bonus: { def: { name: '記憶の宝', ruby: 'きおくのたから', tip: '[光|ひか]った[場所|ばしょ]を[覚|おぼ]えて[囲|かこ]もう' } } }`]];
  await page.evaluate(async () => { const m = await import('/shared/core/stages.js'); window.__ST = m; });
  for (const [sc, o] of BAN) scenes.push([sc, await page.evaluate(`(() => { const { STAGES, LESSONS } = window.__ST; const a = window.__app; a.ui.banner(Object.assign(Object.create(a.game), ${o})); return (${audit})(); })()`)]);
  for (const [sc, r] of scenes) report.push({ size: label, w, h, scene: sc, texts: r.texts, issues: r.issues });
  if (errs.length) report.push({ size: label, scene: 'エラー', issues: errs.map((e) => ({ kind: '例外', el: e })) });
  await ctx.close();
}
await browser.close();
writeFileSync(join(here, 'docs/ui-audit.json'), JSON.stringify(report, null, 1) + '\n');
const n = report.reduce((a, r) => a + r.issues.length, 0);
for (const r of report) for (const i of r.issues) console.log(`${r.size}（${r.w}×${r.h}） ${r.scene}: ${i.kind} ${i.el}${i.px ? ' ' + i.px + 'px' : ''}${i.rect ? ' ' + i.rect.join(',') : ''}`);
console.log(`点検 ${report.length} 場面・問題 ${n} 件`);
