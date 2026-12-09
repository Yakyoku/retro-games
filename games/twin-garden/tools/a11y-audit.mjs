// 読み上げ（スクリーンリーダー）の点検（自動）。2D のページでメニュー 7 つと遊ぶ画面を開き、Playwright の ariaSnapshot（アクセシビリティ木）と DOM から
//   ・メニューの dialog と menu に名前（見出し）があるか ・項目が menuitem / menuitemcheckbox で名前があるか
//   ・選んでいる項目が 1 つだけ aria-current で、本当のフォーカスもそこにあるか（↓ を押した後も追いかけるか）
//   ・読みがな（rt）が aria-hidden で、漢字と二重に読み上げられないか ・オン／オフの項目の aria-checked が表示と合うか ・お知らせの帯が role=status（読み上げられる）か ・盤の canvas に名前があるか
// を調べる。結果 docs/a11y-audit.json。使い方（作品フォルダで）: VARIANT=all node tools/build.js && node tools/a11y-audit.mjs
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await ctx.route('https://tg.test/**', (r) => {
  let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
  r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
});
const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto('https://tg.test/experiments/01-2d/'); await page.waitForTimeout(1500);
const MENUS = ['title', 'difficulty', 'practice', 'settings', 'howto', 'records'];
const inspect = () => {
  const P = document.querySelector('#menu .panel'), ul = P && P.querySelector('[role=menu]'), items = [...(P ? P.querySelectorAll('.mi') : [])];
  const name = (el) => { if (!el) return ''; const id = el.getAttribute('aria-labelledby'); const t = id ? document.getElementById(id) : el; return t ? t.textContent.trim() : ''; };
  const cur = items.filter((li) => li.getAttribute('aria-current') === 'true');
  return {
    dialog: P ? P.getAttribute('role') : null, dialogName: name(P), menuName: name(ul),
    items: items.map((li) => ({ role: li.getAttribute('role'), name: li.textContent.trim().slice(0, 30), checked: li.getAttribute('aria-checked'), value: (li.querySelector('.mv') || {}).textContent || '' })),
    rtShown: [...(P ? P.querySelectorAll('rt') : [])].filter((r) => r.getAttribute('aria-hidden') !== 'true').length, // 読みがなが読み上げで二重にならないか
    current: cur.length, focusOnCurrent: cur.length === 1 && document.activeElement === cur[0], focusIdx: items.indexOf(document.activeElement),
  };
};
const report = [];
const check = (where, s) => {
  const p = [];
  if (s.dialog !== 'dialog' || !s.dialogName) p.push('dialog に名前がない');
  if (!s.menuName) p.push('menu に名前がない');
  if (s.rtShown) p.push(`読みがな ${s.rtShown} 個が読み上げに出る（漢字と二重）`);
  s.items.forEach((it, i) => { if (!/^menuitem/.test(it.role || '')) p.push(`項目 ${i} の role が ${it.role}`); if (!it.name) p.push(`項目 ${i} に名前がない`); if (it.role === 'menuitemcheckbox' && String(it.value === 'オン') !== it.checked) p.push(`項目 ${i} の aria-checked ${it.checked} と表示 ${it.value} が合わない`); });
  if (s.items.length && !s.focusOnCurrent) p.push(`選んでいる項目 ${s.current} 個・フォーカス ${s.focusIdx}`);
  report.push({ where, items: s.items.length, problems: p });
};
for (const id of MENUS) {
  await page.evaluate((id) => { const a = window.__app; a.openMenu(id); }, id); await page.waitForTimeout(250);
  check(id, await page.evaluate(inspect));
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(150); // ↓ の後もフォーカスが追いかけるか
  const s2 = await page.evaluate(inspect); check(id + ' ↓', s2);
}
// 遊ぶ画面 → 一時停止
await page.evaluate(() => window.__app.startGame('normal', 'arcade', 0)); await page.waitForTimeout(1500);
const play = await page.evaluate(() => ({ canvas: document.querySelector('canvas').getAttribute('aria-label'), banner: document.getElementById('banner').getAttribute('role'), live: document.getElementById('banner').getAttribute('aria-live'), hud: document.getElementById('hud').getAttribute('aria-label') }));
report.push({ where: 'play', problems: [!play.canvas && '盤の canvas に名前がない', play.banner !== 'status' && 'お知らせの帯が status でない', !play.hud && 'HUD に名前がない'].filter(Boolean) });
await page.evaluate(() => window.__app.pause()); await page.waitForTimeout(250);
check('pause', await page.evaluate(inspect));
const snap = await page.locator('#menu').ariaSnapshot();
await browser.close();
const issues = report.filter((r) => r.problems.length);
writeFileSync(join(here, 'docs/a11y-audit.json'), JSON.stringify({ at: new Date().toISOString(), issues: issues.length, errs, report, pauseSnapshot: snap.split('\n').slice(0, 40) }, null, 1) + '\n');
console.log(`場面 ${report.length}・問題 ${issues.length} 件・エラー ${errs.length}`);
for (const r of issues) console.log(' ', r.where, r.problems.slice(0, 4).join(' / '));
console.log(snap.split('\n').slice(0, 14).join('\n'));
