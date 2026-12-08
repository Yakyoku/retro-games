// 自走 122: 爆発に敵弾が埋もれないか。各面で敵弾 25 発を止めて置き、そのすぐ横で敵を同時に倒して直後（150ms）と 500ms を撮る。BT=bulwark で大型の機械（明るい爆発）。解析は tools/boomcover.py
// 自走 108: 実際の面の照明の中で、敵の輪郭の内側だけの色を測る（背景を含めない）。使い方: OUT=<scratchpad> [ST=0,1,2,3] node tools/incolor.mjs → python3 tools/incolor.py <OUT>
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
if (process.env.BT) await p.addInitScript((t) => { window.__BT = t; }, process.env.BT);
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://g/experiments/01-bigscreen/?debug=1&inv');
await p.waitForTimeout(4000); await p.mouse.click(480, 270); await p.waitForTimeout(3000);
for (let k = 0; k < 4; k++) { await p.keyboard.press('Enter'); await p.waitForTimeout(2500); }
await p.waitForFunction(() => window.__vb && window.__vb.game && window.__vb.game.tick > 10, null, { timeout: 90000 });
const STS = (process.env.ST || '0,1,2,3').split(',').map(Number); const out = {};
for (const st of STS) {
  await p.evaluate(async (st) => { const gc = await import('/shared/game-core.js'); gc.startStage(window.__vb.game, st, 0, true); }, st);
  await p.waitForTimeout(9000);
  const pos = await p.evaluate(async () => {
    const gc = await import('/shared/game-core.js'); const g = window.__vb.game;
    g.enemies = []; g.ebullets = []; g.shots = []; g.scrollSpeed = 0; g.player.x = 1.5; g.player.y = 9;
    const pos = [];
    for (let y = 4; y <= 14; y += 2.5) for (let x = 7; x <= 27; x += 5) { const b = gc.fireBullet(g, x, y, Math.PI, 0, 'orb'); if (b) { b.life = 1e9; pos.push([x, y]); } }
    return pos;
  });
  await p.waitForTimeout(2000);
  const r = await p.evaluate(() => { const r = document.getElementById('gl').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
  const clip = { x: r[0], y: r[1], width: r[2], height: r[3] };
  await p.screenshot({ path: OUT + `/bx${st}_0${process.env.BT||''}.png`, clip });
  await p.evaluate(async (pos) => { const gc = await import('/shared/game-core.js'); const g = window.__vb.game;
    for (const [x, y] of pos) { const e = gc.spawnEnemy(g, { type: process_type() }, 0, { x: x + 0.9, y: y + 0.4 }); gc.killEnemy(g, e); }
    function process_type() { return window.__BT || 'drifter'; } }, pos);
  for (const ms of [150, 500]) { await p.waitForTimeout(ms === 150 ? 150 : 350); await p.screenshot({ path: OUT + `/bx${st}_${ms}${process.env.BT||''}.png`, clip }); }
  await p.evaluate(() => { window.__vb.game.ebullets = []; });
  out[st] = pos; console.error('stage', st + 1, pos.length);
}
fs.writeFileSync(OUT + '/bx.json', JSON.stringify(out)); console.error('errs', errs.length, errs[0] || ''); await b.close();
