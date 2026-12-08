// WebGL の読み込みページ（WebGLTemplates/SkywardRuins）を Unity と同じように #if と {{{ }}} を外して Chromium で開き、
// スマホ縦横・PC で「制作注記」と「はじめる」ボタンがスクロールなしで見えるかを確かめる。画像は tools/preview/template-*.png。
// 使い方: node tools/template-fit.mjs
import { createRequire } from 'module'; import fs from 'fs'; import os from 'os'; import path from 'path'; import { fileURLToPath } from 'url';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, '../unity/SkywardRuins/Assets/WebGLTemplates/SkywardRuins');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tpl-')); fs.cpSync(src, tmp, { recursive: true });
let html = fs.readFileSync(path.join(tmp, 'index.html'), 'utf8').replace(/^\s*#(if|endif|else).*\n/gm, '').replace(/\{\{\{\s*(\w+)\s*\}\}\}/g, (_, k) => (k === 'PRODUCT_NAME' ? 'Skyward Ruins' : 'Build.' + k.toLowerCase()));
fs.writeFileSync(path.join(tmp, 'index.html'), html);
const b = await chromium.launch(); let bad = 0;
for (const [n, opt] of [['iPhone13-land', devices['iPhone 13 landscape']], ['SE-land', devices['iPhone SE landscape']], ['iPhone13', devices['iPhone 13']], ['SE', devices['iPhone SE']], ['pc', { viewport: { width: 1280, height: 720 } }]]) {
  const c = await b.newContext(opt); const p = await c.newPage(); await p.goto('file://' + path.join(tmp, 'index.html')); await p.waitForTimeout(600);
  await p.evaluate(() => { document.getElementById('start').hidden = false; document.getElementById('retry').hidden = true; document.getElementById('status').textContent = '準備ができました。'; document.getElementById('progress').classList.remove('error'); });
  const m = await p.evaluate(() => ({ view: innerHeight, start: document.getElementById('start').getBoundingClientRect().bottom, notice: document.querySelector('.notice').getBoundingClientRect().bottom, sw: document.documentElement.scrollWidth, vw: innerWidth }));
  const ok = m.start <= m.view && m.notice <= m.view && m.sw <= m.vw; if (!ok) bad++;
  console.log(`${ok ? 'OK' : 'NG'}  ${n}: 画面の高さ ${m.view}、注記の下端 ${m.notice.toFixed(0)}、はじめるの下端 ${m.start.toFixed(0)}${m.sw > m.vw ? '、横にはみ出す' : ''}`);
  await p.screenshot({ path: path.join(here, 'preview', `template-${n}.png`) }); await c.close();
}
await b.close(); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(bad ? 1 : 0);
