// 自弾と敵弾の見分け: 各面で敵弾（丸）と自弾（線）を 1.6u 離して並べ、止めて撮る（tools/shotpair.py で縁の色の Lab 差を通常・2 型・1 型で）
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
    g.enemies = []; g.ebullets = []; g.scrollSpeed = 0; g.player.x = 1.5; g.player.y = 9;
    const pos = [];
    g.shots = []; let id = 9e6;
    for (let y = 4; y <= 14; y += 2.5) for (let x = 7; x <= 27; x += 5) { const b = gc.fireBullet(g, x, y, Math.PI, 0, 'orb'); if (b) b.life = 1e9; g.shots.push({ kind: 'pel', owner: 'p', x: x + 1.6, y, px: x + 1.6, py: y, vx: 0, vy: 0, dmg: 0, r: 0.22, id: id++, t: 0, hits: null }); pos.push([x, y]); }
    return pos;
  });
  await p.waitForTimeout(2500);
  const r = await p.evaluate(() => { const r = document.getElementById('gl').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
  const clip = { x: r[0], y: r[1], width: r[2], height: r[3] };
  const alive = await p.evaluate(() => [window.__vb.game.ebullets.length, window.__vb.game.shots.length]); console.error('alive', alive);
  await p.screenshot({ path: OUT + `/ps${st}a.png`, clip });
  await p.evaluate(() => { window.__vb.game.ebullets = []; window.__vb.game.shots = []; });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: OUT + `/ps${st}b.png`, clip });
  out[st] = pos; console.error('stage', st + 1, pos.length);
}
fs.writeFileSync(OUT + '/ps.json', JSON.stringify(out)); console.error('errs', errs.length, errs[0] || ''); await b.close();
