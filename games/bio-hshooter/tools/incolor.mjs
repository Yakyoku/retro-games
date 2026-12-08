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
const out = {};
for (const st of STAGES_ONLY) {
  const info = await p.evaluate(async (st) => {
    const gc = await import('/shared/game-core.js'); const { ENEMY } = await import('/shared/enemies.js'); const { STAGES } = await import('/shared/stages.js');
    const g = window.__vb.game; gc.startStage(g, st, 0, true);
    const used = [...new Set(STAGES[st].spawns.map((s) => s.type))].filter((t) => ENEMY[t]);
    window.__used = used; return used;
  }, st);
  await p.waitForTimeout(9000); // 面の入りを過ぎて照明が落ち着くまで
  const slots = await p.evaluate(async () => {
    const gc = await import('/shared/game-core.js'); const { ENEMY } = await import('/shared/enemies.js');
    const g = window.__vb.game; g.enemies = []; g.bullets = []; g.scrollSpeed = 0; /* 自走 110: 2 枚の撮影の間に地形が動いて敵を隠さないよう、スクロールを止める */ g.player.x = 1.5; g.player.y = 1.5;
    window.__saveUpd = window.__saveUpd || {}; for (const t in ENEMY) { window.__saveUpd[t] = window.__saveUpd[t] || ENEMY[t].update; ENEMY[t].update = () => {}; }
    const pos = []; for (const y of [13.5, 9, 4.5]) for (const x of [5.5, 11, 16.5, 22, 27]) pos.push([x, y]); /* 自走 110: 右上の角（29.5, 14.5）は周辺減光で暗く、そこに置いた敵がいつも最も暗く出ていた */ if (window.__rev) window.__used.reverse();
    const slots = [];
    window.__used.slice(0, 15).forEach((t, i) => { const [x, y] = pos[i]; const e = gc.spawnEnemy(g, { type: t, x: 0, sx: x, y, drop: null, on: null }, 0, { x, y }); e.x = x; e.y = y; e.anchored = false; e.quiet = true; slots.push([t, x, y]); });
    return slots;
  });
  await p.waitForTimeout(3000);
  const rect = await p.evaluate(() => { const r = document.getElementById('gl').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
  const shotA = await p.screenshot({ clip: { x: rect[0], y: rect[1], width: rect[2], height: rect[3] } });
  await p.evaluate(() => {
    window.__swap = [];
    for (const [, m] of window.__vb.world.enemyObjs) m.obj.traverse((o) => { if (!o.material) return; window.__swap.push([o, o.material, o.visible]);
      if (o.material.emissive) { const w = o.material.clone(); w.color.set(0); w.emissive.set(0xff00ff); w.emissiveIntensity = 0.45; w.map = null; w.emissiveMap = null; o.material = w; } else o.visible = false; });
  });
  await p.waitForTimeout(800);
  const shotB = await p.screenshot({ clip: { x: rect[0], y: rect[1], width: rect[2], height: rect[3] } });
  await p.evaluate(() => { for (const [o, m, v] of window.__swap) { o.material = m; o.visible = v; } });
  fs.writeFileSync(OUT + `/ig${st}a.png`, shotA); fs.writeFileSync(OUT + `/ig${st}b.png`, shotB);
  out[st] = { slots, rect };
  console.error('stage', st + 1, slots.map((s) => s[0]).join(' '));
}
await p.evaluate(async () => { const { ENEMY } = await import('/shared/enemies.js'); for (const t in window.__saveUpd) ENEMY[t].update = window.__saveUpd[t]; });
fs.writeFileSync(OUT + '/ingame.json', JSON.stringify(out)); console.error('errs', errs.length, errs.slice(0, 3).join(' | '));
await b.close();
