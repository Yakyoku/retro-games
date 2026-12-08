// 自走 119: 自機の輪郭の内側と周りの背景の差を各面・3 つの高さで撮る（材質を赤紫にした版で輪郭の型）。解析は tools/bulletcontrast.py と同じ Lab の差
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
await p.goto('http://g/experiments/01-bigscreen/?debug=1&inv');
await p.waitForTimeout(4000); await p.mouse.click(480, 270); await p.waitForTimeout(3000);
for (let k = 0; k < 4; k++) { await p.keyboard.press('Enter'); await p.waitForTimeout(2500); }
await p.waitForFunction(() => window.__vb && window.__vb.game && window.__vb.game.tick > 10, null, { timeout: 90000 });
// 自機の輪郭の内側と周りの背景の差を、各面・3 つの高さで測る
const out = {};
for (const st of [0, 1, 2, 3]) {
  await p.evaluate(async (st) => { const gc = await import('/shared/game-core.js'); gc.startStage(window.__vb.game, st, 0, true); }, st);
  await p.waitForTimeout(9000);
  await p.evaluate(() => { const g = window.__vb.game; g.enemies = []; g.ebullets = []; g.scrollSpeed = 0; });
  const r = await p.evaluate(() => { const r = document.getElementById('gl').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
  const clip = { x: r[0], y: r[1], width: r[2], height: r[3] };
  out[st] = [];
  for (const [x, y] of [[8, 4.5], [8, 9], [8, 13.5]]) {
    await p.evaluate(([x, y]) => { const pl = window.__vb.game.player; pl.x = pl.px = x; pl.y = pl.py = y; pl.inv = 0; }, [x, y]);
    await p.waitForTimeout(1500);
    await p.screenshot({ path: OUT + `/pl${st}_${y}a.png`, clip });
    await p.evaluate(() => { window.__sw = []; window.__vb.world.player.obj.traverse((o) => { if (!o.material) return; window.__sw.push([o, o.material, o.visible]); if (o.material.emissive) { const w = o.material.clone(); w.color.set(0); w.emissive.set(0xff00ff); w.emissiveIntensity = 0.45; w.map = null; w.emissiveMap = null; o.material = w; } else o.visible = false; }); });
    await p.waitForTimeout(800);
    await p.screenshot({ path: OUT + `/pl${st}_${y}b.png`, clip });
    await p.evaluate(() => { for (const [o, m, v] of window.__sw) { o.material = m; o.visible = v; } });
    out[st].push([x, y]);
  }
  console.error('stage', st + 1);
}
fs.writeFileSync(OUT + '/pl.json', JSON.stringify(out)); console.error('errs', errs.length, errs[0] || ''); await b.close();
