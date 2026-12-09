// UI（自走 166）: HUD の文字と、その後ろのゲーム画面の明るさのコントラスト比（WCAG 1.4.3）。OUT=<作業フォルダ> node tools/hudcontrast.mjs → python3 tools/hudcontrast.py <OUT>
// 各面で 6 秒進めてから、HUD を出した画面と HUD を隠した画面を撮り、HUD の文字の要素ごとに位置・文字色（不透明度込み）・文字の大きさを JSON に残す
const pw = (await import(process.env.PW || '/opt/node-tools/node_modules/playwright/index.js')).default; const { chromium } = pw;
import fs from 'fs'; import path from 'path';
const DIST = process.env.DIST || new URL('../../../dist', import.meta.url).pathname; // ルートで build-game.js を回した dist
const OUT = process.env.OUT || '.'; // 画像と JSON の置き場所（scratchpad を推奨）
const types = { '.html':'text/html', '.js':'text/javascript', '.json':'application/json', '.css':'text/css', '.png':'image/png', '.webmanifest':'application/json', '.svg':'image/svg+xml' };
const STAGES_ONLY = (process.env.ST || '0,1,2,3').split(',').map(Number);
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
await p.route('http://g/**', (r) => { const u = new URL(r.request().url()); let f = path.join(DIST, decodeURIComponent(u.pathname)); if (f.endsWith('/')) f += 'index.html';
  if (!fs.existsSync(f)) return r.fulfill({ status: 404 }); r.fulfill({ body: fs.readFileSync(f), contentType: types[path.extname(f)] || 'application/octet-stream' }); });
if (process.env.REV) await p.addInitScript(() => { window.__rev = true; }); // 置き場所の順番を逆に（位置の偏りの確認）
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://g/experiments/01-bigscreen/?inv');
await p.waitForTimeout(4000); await p.mouse.click(480, 270); await p.waitForTimeout(3000);
for (let k = 0; k < 4; k++) { await p.keyboard.press('Enter'); await p.waitForTimeout(2500); }
await p.waitForFunction(() => window.__vb && window.__vb.game && window.__vb.game.tick > 10, null, { timeout: 90000 });
const VW = +(process.env.VW || 960), VH = +(process.env.VH || 540);
const out = [];
for (const st of STAGES_ONLY) {
  await p.evaluate(async (st) => { const gc = await import('/shared/game-core.js'); const g = window.__vb.game; gc.startStage(g, st, 0, true); }, st);
  await p.waitForTimeout(9000);
  await p.evaluate(() => { const g = window.__vb.game; window.__keepFlash = g.flash; });
  await p.screenshot({ path: path.join(OUT, `hud${st}.png`) });
  const els = await p.evaluate(() => {
    const res = [];
    for (const el of document.querySelectorAll('#hud *')) {
      if ([...el.childNodes].every((n) => n.nodeType !== 3 || !n.textContent.trim())) continue; // 文字を直に持つ要素だけ
      const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      let op = 1; for (let e = el; e; e = e.parentElement) op *= +getComputedStyle(e).opacity; if (op < 0.05) continue;
      res.push({ id: el.id || el.className || el.tagName, text: el.textContent.trim().slice(0, 24), x: r.x, y: r.y, w: r.width, h: r.height, color: cs.color, op, size: parseFloat(cs.fontSize), weight: +cs.fontWeight || 400, shadow: cs.textShadow });
    }
    return res;
  });
  await p.evaluate(() => { document.getElementById('hud').style.visibility = 'hidden'; });
  await p.waitForTimeout(150);
  await p.screenshot({ path: path.join(OUT, `bg${st}.png`) });
  await p.evaluate(() => { document.getElementById('hud').style.visibility = ''; });
  out.push({ stage: st, els });
}
fs.writeFileSync(path.join(OUT, 'hud.json'), JSON.stringify(out));
console.error('errs', errs.length, errs[0] || ''); await b.close();
