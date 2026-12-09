// 読みがなの点検（自動）。2D と 3D（画面の DOM）のページで、メニュー 7・遊ぶ画面・一時停止・結果・全 12 面と練習・ボーナスの始まりの帯を開き、
// 見えている文字のうち <ruby> の外にある漢字（＝読みがなのない漢字）を数える。あわせて canvas の fillText を包み（VR の板 vrui は読みがなを
// 上に描くので、漢字のかたまりのすぐ後に読みがなを描いているかで見る）、盤の上に描く文字（キャンバスには読みがなを付けられないので ひらがな だけの決まり）に漢字が無いかも見る。
// 静的な試験（tests/text.test.js）は面の説明などの元の文だけを見るので、こちらは実際に画面に出た文字を見る。
// 結果 docs/ruby-audit.json。使い方（作品フォルダで）: VARIANT=all node tools/build.js && node tools/ruby-audit.mjs
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const MENUS = ['title', 'difficulty', 'practice', 'settings', 'keys', 'records', 'howto'];
const KANJI = /[一-鿿々]/;
// 見えている文字のうち、ruby の外（rt も除く）にある漢字を集める
function scan() {
  const visible = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false; } const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const p = n.parentElement; if (!p || ['SCRIPT', 'STYLE'].includes(p.tagName) || p.closest('rt')) continue;
    if (!KANJI_RE.test(n.textContent) || !visible(p)) continue;
    const rb = p.closest('ruby'); if (rb && rb.querySelector('rt') && rb.querySelector('rt').textContent.trim()) continue;
    out.push({ text: n.textContent.trim().slice(0, 30), where: (p.closest('[id]') || p).id || p.tagName.toLowerCase() });
  }
  const cv = (window.__cvText || []).filter((t) => KANJI_RE.test(t)); window.__cvText = [];
  // VR の板: rubyText は本文のかたまりを左寄せで描き、読みがながあればすぐ後に中央寄せのかなで描く。
  // 漢字を含む左寄せのかたまりの次が中央寄せのかなでなければ、読みがなのない漢字。中央寄せの漢字はいつも読みがなのない漢字
  const vr = window.__vrText || [], bare = [];
  for (let i = 0; i < vr.length; i++) { const e = vr[i]; if (!KANJI_RE.test(e.t)) continue; const nx = vr[i + 1]; if (e.a !== 'left' || !nx || nx.a !== 'center' || KANJI_RE.test(nx.t)) bare.push(e.t); }
  window.__vrText = [];
  return { dom: out, canvas: [...new Set(cv)], vr: [...new Set(bare)], vrN: vr.length };
}
const INIT = () => { window.__cvText = []; window.__vrText = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { if (/vrui\.js/.test(new Error().stack)) { if (window.__vrText.length < 20000) window.__vrText.push({ t: String(t), a: this.textAlign }); } else if (window.__cvText.length < 4000) window.__cvText.push(String(t)); /* VR の板（vrui）は読みがなを上に描くので別に見る */ return f.call(this, t, ...a); }; };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const report = []; const errs = [];
for (const site of ['01-2d', '02-vr']) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(INIT);
  await ctx.route('https://tg.test/**', (r) => {
    let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
  });
  const page = await ctx.newPage(); page.on('pageerror', (e) => errs.push(site + ': ' + e.message));
  await page.goto(`https://tg.test/experiments/${site}/`); await page.waitForTimeout(site === '02-vr' ? 4000 : 1500);
  await page.evaluate(`window.KANJI_RE = ${KANJI}`);
  const S = site === '01-2d' ? '2D' : '3D', wait = site === '02-vr' ? 1500 : 500;
  // 3D は VR の HUD・お知らせの板を VR の外では描かないので、ここで描かせてから見る
  const take = async (sc) => { await page.evaluate(() => { const a = window.__app; if (window.__vrui && a.game) { window.__vrui.hud.key = null; window.__vrui.hud(a.game, ''); } }); const r = await page.evaluate(`(${scan})()`); report.push({ site: S, scene: sc, ...r }); };
  if (site === '02-vr') { // 点検そのものの確かめ: 読みのない「漢字」だけを見つけ、読みのある「[漢字|かんじ]」は見逃すこと
    const self = await page.evaluate(async (scanSrc) => { const { rubyText } = await import('/experiments/02-vr/vrui.js'); window.__vrText = []; const g = document.createElement('canvas').getContext('2d'); rubyText(g, 'てすと漢字', 0, 50, 30); rubyText(g, '[読|よ]み', 0, 90, 30); return (0, eval)('(' + scanSrc + ')')().vr; }, String(scan));
    report.push({ site: S, scene: '点検の確かめ', dom: [], canvas: [], vr: [], selfTest: self });
    if (self.join() !== 'てすと漢字') errs.push('点検の確かめに失敗: ' + JSON.stringify(self));
  }
  for (const m of MENUS) { await page.evaluate((m) => window.__app.openMenu(m), m); await page.waitForTimeout(300); await take('メニュー:' + m); }
  // 全 12 面の始まりの帯（面の名前と説明）
  for (let s = 0; s < 12; s++) { await page.evaluate((s) => window.__app.startGame('normal', 'arcade', s), s); await page.waitForTimeout(wait); await take(`${s + 1}面の始まり`); }
  await page.waitForTimeout(2500); await take('遊ぶ画面（12面）');
  // お知らせの帯の場面（ミス・クリア・ボーナスの終わり・ゲームオーバー・全面クリア）。phaseT を大きくして止める
  for (const [ph, extra] of [['miss', { lastMiss: { cause: 'enemy' }, lives: 2 }], ['miss', { lastMiss: { cause: 'energy' }, lives: 2 }], ['clear', { stars: 2 }], ['gameover', {}], ['complete', {}]]) {
    await page.evaluate(({ ph, extra }) => { const g = window.__app.game; Object.assign(g, extra); g.phase = ph; g.phaseT = 99999; if (window.__vrui) window.__vrui.ban.key = null; }, { ph, extra });
    await page.waitForTimeout(wait); await take(`お知らせ:${ph}${extra.lastMiss ? '・' + extra.lastMiss.cause : ''}`);
  }
  await page.evaluate(() => window.__app.pause()); await page.waitForTimeout(300); await take('一時停止');
  const lessons = await page.evaluate(() => window.__app.store && (window.__lessonsN = 4));
  for (let l = 0; l < 4; l++) { const ok = await page.evaluate((l) => { const a = window.__app; if (!a.startLesson) return false; a.startLesson(l); return true; }, l); if (!ok) break; await page.waitForTimeout(wait + 800); await take(`練習${l + 1}`); }
  await page.evaluate(() => { const a = window.__app; a.lastNewRecord = true; a.lastResultTitle = 'クリア！'; if (!a.game) a.startGame('normal', 'arcade', 0); a.game.result = { score: 123450, stage: 12, stats: { captures: 38, bestMult: 1.75, chests: 3, bonuses: 2, waza: { cross: 3, corner: 1 }, bestChain: 3, bestCatch: 8 } }; a.openMenu('result'); });
  await page.waitForTimeout(300); await take('結果');
  void lessons;
  await ctx.close();
}
// 保存できない端末のお知らせ（タイトルの下）も見る
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => { const bad = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() {}, clear() {}, key() { return null; }, length: 0 }; Object.defineProperty(window, 'localStorage', { get: () => bad, configurable: true }); });
  await ctx.route('https://tg.test/**', (r) => {
    let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
  });
  const page = await ctx.newPage(); page.on('pageerror', (e) => errs.push('保存なし: ' + e.message));
  await page.goto('https://tg.test/experiments/01-2d/'); await page.waitForTimeout(1500);
  await page.evaluate(`window.KANJI_RE = ${KANJI}`);
  const r = await page.evaluate(`(${scan})()`); const note = await page.evaluate(() => (document.querySelector('.note') || {}).textContent || '');
  report.push({ site: '2D', scene: '保存できない端末のタイトル', note, ...r });
  await ctx.close();
}
await browser.close();
const issues = report.filter((r) => r.dom.length || r.canvas.length || (r.vr && r.vr.length));
writeFileSync(join(here, 'docs/ruby-audit.json'), JSON.stringify({ at: new Date().toISOString(), scenes: report.length, issues: issues.length, errors: errs, report }, null, 1) + '\n');
console.log(`場面 ${report.length}・読みのない漢字がある場面 ${issues.length}・エラー ${errs.length}`);
for (const r of issues) console.log(' ', r.site, r.scene, 'DOM:', r.dom.map((d) => d.text + '(' + d.where + ')').join(' / '), r.canvas.length ? 'キャンバス: ' + r.canvas.join(' / ') : '', r.vr && r.vr.length ? 'VR の板: ' + r.vr.join(' / ') : '');
for (const e of errs) console.log(' ', e);
