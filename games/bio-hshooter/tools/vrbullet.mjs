// 自走 123: Quest 3 版（02-vr-quest3 の平面プレビュー #flat、同じ World・ブルームなし）で、各面の背景の上に止めた敵弾 54 発を撮る。OUT=<作業フォルダ> node tools/vrbullet.mjs → python3 tools/vrbullet.py <OUT>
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
await p.goto('http://g/experiments/02-vr-quest3/?debug=1&inv');
await p.waitForTimeout(4000); await p.click('#flat'); await p.waitForTimeout(3000);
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
    for (let y = 2; y <= 16; y += 2.8) for (let x = 6; x <= 30; x += 3) { const kind = ((x + y) | 0) % 3 === 0 ? 'needle' : 'orb'; const b = gc.fireBullet(g, x, y, Math.PI, 0, kind); if (b) { b.life = 1e9; pos.push([x, y, kind]); } }
    return pos;
  });
  await p.waitForTimeout(2500);
  const r = await p.evaluate(() => { const r = document.getElementById('gl').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
  const clip = { x: r[0], y: r[1], width: r[2], height: r[3] };
  const alive = await p.evaluate(() => window.__vb.game.ebullets.filter((b) => !b.dead).map((b) => [b.x, b.y, b.kind]));
  await p.screenshot({ path: OUT + `/vb${st}a.png`, clip });
  await p.evaluate(() => { window.__vb.game.ebullets = []; });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: OUT + `/vb${st}b.png`, clip });
  out[st] = alive; console.error('stage', st + 1, pos.length);
}
fs.writeFileSync(OUT + '/vb.json', JSON.stringify(out)); console.error('errs', errs.length, errs[0] || ''); await b.close();
