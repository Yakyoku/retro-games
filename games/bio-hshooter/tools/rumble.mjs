// 自走 127: 大画面版で疑似ゲームパッド（vibrationActuator を記録）を差し込み、大型の敵の撃破・アイテム・溜め撃ち Lv5 の振動を確かめる。node tools/rumble.mjs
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
await p.addInitScript(() => { window.__rum = []; let pressed = false; window.__padPress = (v) => { pressed = v; };
  const act = { playEffect: (t, o) => { window.__rum.push([t, o.strongMagnitude, o.weakMagnitude, o.duration]); return Promise.resolve('complete'); } };
  navigator.getGamepads = () => [{ id: 'fake', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 3 && pressed, value: i === 3 && pressed ? 1 : 0 })), vibrationActuator: act }]; });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://g/experiments/01-bigscreen/?debug=1&inv');
await p.waitForTimeout(4000); await p.mouse.click(480, 270); await p.waitForTimeout(3000);
for (let k = 0; k < 4; k++) { await p.keyboard.press('Enter'); await p.waitForTimeout(2500); }
await p.waitForFunction(() => window.__vb && window.__vb.game && window.__vb.game.tick > 10, null, { timeout: 90000 });
await p.evaluate(() => window.__padPress(true)); await p.waitForTimeout(1500); await p.evaluate(() => window.__padPress(false)); await p.waitForTimeout(800);
const r = await p.evaluate(async () => { const gc = await import('/shared/game-core.js'); const g = window.__vb.game; window.__rum.length = 0;
  const e = gc.spawnEnemy(g, { type: 'bulwark', x: 0, sx: 20, y: 9, on: null }, 0, { x: 20, y: 9 }); gc.killEnemy(g, e);
  g.events.push({ t: 'sfx', id: 'powerUp' }, { t: 'sfx', id: 'burst', lv: 5 });
  await new Promise((r) => setTimeout(r, 1500)); return window.__rum.slice(); });
console.error('rumble', JSON.stringify(r));
console.error('errs', errs.length, errs[0] || ''); await b.close();
