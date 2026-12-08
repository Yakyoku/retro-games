// 自走 114: 攻撃の予告が見えるかを撮る（ギャラリーで敵の update を包み、cd や t を予告の外/中に固定して 2 枚ずつ撮る）。OUT は作業フォルダ
const pw = (await import(process.env.PW || '/opt/node-tools/node_modules/playwright/index.js')).default; const { chromium } = pw;
import fs from 'fs'; import path from 'path';
const DIST = process.env.DIST || new URL('../../../dist', import.meta.url).pathname; const OUT = process.env.OUT || '.';
const types = { '.html':'text/html', '.js':'text/javascript', '.json':'application/json', '.css':'text/css', '.png':'image/png', '.webmanifest':'application/json', '.svg':'image/svg+xml' };
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
await p.route('http://g/**', (r) => { const u = new URL(r.request().url()); let f = path.join(DIST, decodeURIComponent(u.pathname)); if (f.endsWith('/')) f += 'index.html';
  if (!fs.existsSync(f)) return r.fulfill({ status: 404 }); r.fulfill({ body: fs.readFileSync(f), contentType: types[path.extname(f)] || 'application/octet-stream' }); });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.waitForTimeout(4000); await p.mouse.click(480, 270); await p.waitForTimeout(3000);
await p.goto('http://g/gallery.html#nodule'); await p.waitForFunction(() => window.__gallery, null, { timeout: 60000 }); await p.waitForTimeout(2000);
const cases = [['nodule', 'cd', 80, 6], ['cannon', 'cd', 80, 10], ['hatcher', 'cd', 80, 6], ['bulwark', 't', 300, 1010]];
for (const [id, key, off, on] of cases) {
  await p.evaluate(async ([id, key]) => { window.__gallery.select(id); const { ENEMY } = await import('/shared/enemies.js'); const up = ENEMY[id].update; ENEMY[id].update = (e, s) => { up(e, s); e[key] = window.__V; }; }, [id, key]);
  for (const v of [off, on]) { await p.evaluate((v) => { window.__V = v; }, v); await p.waitForTimeout(1500); await p.screenshot({ path: OUT + `/gt_${id}_${v}.png`, clip: { x: 300, y: 120, width: 280, height: 300 } }); }
}
console.error('errs', errs.length, errs[0] || ''); await b.close();
