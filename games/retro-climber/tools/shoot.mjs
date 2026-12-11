// 鉄骨レスキュー — 採点用の撮影。dist をサーバーなしで headless Chromium に渡し（Playwright の route）、実際に操作して画面を撮る。
// 使い方（リポジトリのルートで先に GAME=retro-climber node tools/build-game.js）:
//   node games/retro-climber/tools/shoot.mjs [シーン名...]   → games/retro-climber/progress/shots/*.jpg と shots.json
// Playwright はコンテナに入っているもの（/opt/node-tools）を使う。リポジトリの依存には足さない。
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(here, 'dist');
const outDir = join(here, 'progress', 'shots');
const require = createRequire(import.meta.url);
const pw = require(existsSync('/opt/node-tools/node_modules/playwright') ? '/opt/node-tools/node_modules/playwright' : 'playwright');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const ORIGIN = 'https://retro-climber.test';
async function attach(page) {
  await page.route(ORIGIN + '/**', (route) => {
    let p = decodeURIComponent(new URL(route.request().url()).pathname); if (p.endsWith('/')) p += 'index.html';
    const f = join(dist, p);
    if (!existsSync(f) || statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[extname(f)] || 'application/octet-stream', body: readFileSync(f) });
  });
}
const waitPlay = async (page, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(() => window.__game.run && window.__game.run.g.phase === 'play')) return true; await page.waitForTimeout(500); } return false; };
// シーン: 名前 → 手順
const SCENES = {
  title: { q: '', run: async (p) => { await p.waitForTimeout(6000); } },
  tutorial: { q: '?start=tutorial', run: async (p) => { await waitPlay(p); await p.keyboard.down('ArrowRight'); await p.waitForTimeout(2500); await p.keyboard.up('ArrowRight'); } },
  stage1: { q: '?start=1&debug', run: async (p) => { await waitPlay(p); await p.waitForTimeout(6000); } },
  stage2: { q: '?start=2&debug', run: async (p) => { await waitPlay(p); await p.waitForTimeout(6000); } },
  stage3: { q: '?start=3&debug', run: async (p) => { await waitPlay(p); await p.waitForTimeout(6000);
    // 追従のカメラで上の階が画面の外になるとき、ゴンザ・ミナの方向の印が出ていること
    const edge = await p.evaluate(() => ['hud-edge-boss', 'hud-edge-cap'].map((id) => !document.getElementById(id).hidden));
    if (!edge.every(Boolean)) throw new Error('画面の外のゴンザ・ミナの印が出ていない: ' + JSON.stringify(edge)); } },
  stage5: { q: '?start=5&debug', run: async (p) => { await waitPlay(p); await p.waitForTimeout(6000); } },
  stage4: { q: '?start=4&debug', run: async (p) => { await waitPlay(p); await p.waitForTimeout(6000);
    if (await p.evaluate(() => window.__game.audio.climaxOn)) throw new Error('面の始まりなのに曲の盛り上げが入っている'); } },
  // 第4面の上の方（カメラが上がりきったとき）: 遠景の板の上端が映らず、空が続くか（遠景はカメラの 85% だけ動く）
  stage4top: { q: '?start=4&debug', run: async (p) => { await waitPlay(p);
    await p.evaluate(() => { const g = window.__game.run.g, pl = g.player; g.barrels.length = 0; if (g.boss) g.boss.timer = 1e9; pl.invT = 1e9;
      const q = g.stage.platforms.filter((o) => o.kind !== 'lift').sort((a, b) => Math.max(b.y0, b.y1) - Math.max(a.y0, a.y1))[1];
      pl.x = (q.x0 + q.x1) / 2; pl.y = q.y0 + (q.y1 - q.y0) * (pl.x - q.x0) / (q.x1 - q.x0) + 0.01; pl.plat = q.id; pl.state = 'ground'; pl.vy = 0; });
    await p.waitForTimeout(5000);
    // ゴールの 1 階下にいるので、曲の盛り上げ（audio.climax）が入っている
    if (!(await p.evaluate(() => window.__game.audio.climaxOn))) throw new Error('ゴールの 1 階下なのに曲の盛り上げが入っていない'); } },
  // 背の低い横長の画面（iPhone 横）の追従: 高さ約 8.5m に寄り、左右も追う
  iphoneland: { q: '?start=1&debug', w: 844, h: 390, dpr: 2, run: async (p) => { await waitPlay(p); await p.evaluate(() => { const g = window.__game.run.g; g.player.invT = 0; if (g.boss) g.boss.timer = 1e9; g.barrels.length = 0; });
    await p.keyboard.down('ArrowRight'); await p.waitForTimeout(1500); await p.keyboard.up('ArrowRight'); await p.waitForTimeout(1500);
    const vh = await p.evaluate(() => { const c = window.__game.cam; return c.top - c.bottom; });
    if (!(vh < 11.5)) throw new Error('iPhone 横の追従で寄っていない（見える高さ ' + vh.toFixed(1) + 'm）'); } },
  // 初めての人の導線: 保存のない状態でタイトルから決定（Enter）を 2 回押すだけでチュートリアルが始まる
  firstrun: { q: '', run: async (p) => { await p.waitForTimeout(3000);
    await p.keyboard.press('Enter'); await p.waitForTimeout(1200);
    const sel = await p.evaluate(() => (document.querySelector('#panel .sel, #panel [aria-selected="true"], #panel .selected') || {}).textContent || '');
    await p.screenshot({ path: join(outDir, 'firstrun-menu.jpg'), type: 'jpeg', quality: 78 });
    await p.keyboard.press('Enter');
    for (let i = 0; i < 80; i++) { if (await p.evaluate(() => window.__game.run && window.__game.run.g.stage.id === 'tutorial')) break; await p.waitForTimeout(250); }
    const st = await p.evaluate(() => window.__game.run && window.__game.run.g.stage.id);
    if (st !== 'tutorial') throw new Error('保存のない状態で決定 2 回でチュートリアルが始まらない（選択: ' + sel.trim() + '）');
    await p.waitForTimeout(2500); } },
  // 縦長の画面（iPhone 縦）: 画面の右の外から転がってくる樽を「樽 ▶」で知らせる
  edgebarrel: { q: '?start=1&debug', w: 390, h: 844, dpr: 2, run: async (p) => { await waitPlay(p);
    await p.evaluate(() => { const G = window.__game, g = G.run.g, pl = g.player; pl.invT = 1e9; if (g.boss) g.boss.timer = 1e9; g.barrels.length = 0;
      const q = g.stage.byId[pl.plat] || g.stage.platforms.find((o) => o.id === pl.plat);
      const x = Math.min(q.x1 - 0.3, pl.x + 8), dir = -1;
      g.barrels.push({ id: 'rT', x, y: q.y0 + (q.y1 - q.y0) * (x - q.x0) / (q.x1 - q.x0), vx: 0, vy: 0, plat: q.id, state: 'roll', dir, speed: g.diff.barrelSpeed, spin: 0, ladderSeen: {}, ladder: null, prevRel: 0, jumped: false, warn: 0 });
      G.speed(0.02); });
    await p.waitForTimeout(2500);
    const r = await p.evaluate(() => { const e = document.getElementById('hud-edge-barrel0'); return e && !e.hidden ? e.textContent : null; });
    if (r !== '樽 ▶') throw new Error('画面の右の外から来る樽の印が出ていない: ' + r); } },
  // 面の始まりの案内（READY の間）。撮影が遅いので READY の途中に留めて撮る
  ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => ['cue' + n, { q: `?start=${n}&debug`, run: async (p) => {
    for (let i = 0; i < 120; i++) { if (await p.evaluate(() => !!(window.__game.run && window.__game.run.g))) break; await p.waitForTimeout(250); }
    await p.evaluate(() => { setInterval(() => { const g = window.__game.run.g; g.phase = 'intro'; g.phaseT = 1.4; }, 16); });
    await p.waitForTimeout(3000); } }])),
  // 救出: 最後の装置の前で ④ を解除し、ミナが駆け寄る途中と、手を振る場面を撮る（等倍で拡大）
  ...Object.fromEntries([['rescue-run', 1.0], ['rescue-thanks', 2.6]].map(([name, sec]) => [name, { q: '?start=5&debug', w: 1920, h: 1080, dpr: 2, crop: { target: 'captive', w: 0.3, h: 0.3 }, run: async (p) => {
    await waitPlay(p, 90000);
    await p.evaluate(() => { const g = window.__game.run.g; g.player.invT = 99; if (g.boss) g.boss.timer = 1e9; g.barrels.length = 0; for (const d of g.devices) if (d.order < 4) d.done = true; g.nextDevice = 4;
      const d = g.devices.find((q) => q.order === 4), pl = g.player; pl.x = d.x - 0.3; pl.y = d.y; pl.plat = d.plat; pl.state = 'ground'; pl.vx = pl.vy = 0; pl.facing = 1; });
    await p.waitForTimeout(400); await p.keyboard.press('KeyF');
    for (let i = 0; i < 80; i++) { if (await p.evaluate(() => window.__game.run.g.phase === 'rescue')) break; await p.waitForTimeout(50); }
    // 救出の経過時間を指定の値で止める
    await p.evaluate((sec) => { setInterval(() => { const g = window.__game.run.g; if (g.phase === 'rescue') g.phaseT = sec; }, 8); }, sec);
    await p.waitForTimeout(1500); } }])),
  hammer: { q: '?start=1&debug', run: async (p) => { await waitPlay(p); await p.evaluate(() => { const g = window.__game.run.g; g.player.hammerT = 8; g.player.invT = 99; }); await p.keyboard.press('KeyF'); await p.waitForTimeout(120); } },
  closeup: { q: '?start=1&debug', w: 1920, h: 1080, dpr: 2, run: async (p) => { await waitPlay(p, 90000); await p.evaluate(() => window.__game.save.setSetting('camera2d', 'all')); await p.waitForTimeout(8000); }, crop: { x: 0.22, y: 0.06, w: 0.56, h: 0.3 } },
  hero: { q: '?start=1&debug', w: 1920, h: 1080, dpr: 2, run: async (p) => { await waitPlay(p, 90000); await p.evaluate(() => { window.__game.run.g.player.invT = 0; }); await p.waitForTimeout(6000); }, crop: { hero: true, w: 0.2, h: 0.17 } },
  // ぎりぎりの跳び越しの表示（倍率つきの跳び越しの点と「ぎりぎり +50」）
  close: { q: '?start=1&debug', w: 1920, h: 1080, dpr: 2, crop: { hero: true, w: 0.24, h: 0.24 }, run: async (p) => { await waitPlay(p, 90000);
    await p.evaluate(() => { const g = window.__game.run.g; g.player.invT = 0; g.barrels.length = 0; if (g.boss) g.boss.timer = 1e9; const x = g.player.x + 0.3, y = g.player.y; g.pops.push({ x, y: y + 0.8, n: 200, mult: 2, t: 0 }, { x, y: y + 1.35, n: 'ぎりぎり +50', mult: 1, t: 0 }); });
    await p.waitForTimeout(250); } },
  whiff: { q: '?start=1&debug', w: 1920, h: 1080, dpr: 2, crop: { hero: true, w: 0.24, h: 0.19 }, run: async (p) => {
    // 何もない所でハンマーを振る: 振り下ろしきった瞬間に床を打ち、小さな火花と土ぼこり、反動で跳ね返る
    await waitPlay(p, 90000);
    await p.evaluate(() => { const g = window.__game.run.g, pl = g.player; pl.hammerT = 8; pl.invT = 0; pl.facing = 1; g.barrels.length = 0; if (g.boss) g.boss.timer = 1e9; });
    await p.keyboard.down('KeyF');
    await p.evaluate(() => new Promise((ok) => { const t0 = performance.now(); const f = () => { const w = window.__game.world.hero.userData.whiffT || 0; if (w > 0 && w < 0.26 || performance.now() - t0 > 5000) { window.__game.hold(30); ok(); } else requestAnimationFrame(f); }; f(); }));
    await p.keyboard.up('KeyF');
    if (!(await p.evaluate(() => (window.__game.world.hero.userData.whiffT || 0) > 0))) throw new Error('空振りの反応が起きていない'); } },
  smash: { q: '?start=1&debug', w: 1920, h: 1080, dpr: 2, crop: { hero: true, w: 0.24, h: 0.19 }, run: async (p) => {
    await waitPlay(p, 90000);
    await p.evaluate(() => { const g = window.__game.run.g, pl = g.player; pl.hammerT = 8; pl.invT = 0; pl.facing = 1; g.barrels.length = 0; if (g.boss) g.boss.timer = 1e9;   /* 無敵だと点滅して写らないことがある */
      const L0 = g.stage.byId.L0, x = pl.x + 0.75, y = L0.y0 + (L0.y1 - L0.y0) * (x - L0.x0) / (L0.x1 - L0.x0);
      g.barrels.push({ id: 'shot', x, y, plat: 'L0', state: 'roll', dir: 0, speed: 0, spin: 0, ladderSeen: {}, prevRel: 0, jumped: false }); });
    await p.evaluate(() => { window.__shk = 0; const f = () => { window.__shk = Math.max(window.__shk, window.__game.shake); requestAnimationFrame(f); }; f(); });
    await p.keyboard.down('KeyF'); for (let i = 0; i < 40; i++) { if (await p.evaluate(() => !window.__game.run.g.barrels.some((b) => b.id === 'shot'))) break; await p.waitForTimeout(30); } await p.keyboard.up('KeyF');
    await p.waitForTimeout(250); console.log('smash shake max m', await p.evaluate(() => window.__shk));
    if (await p.evaluate(() => window.__game.run.g.stats.smashes) && !(await p.evaluate(() => window.__game.hitStops))) throw new Error('壊したのにヒットストップが起きていない');
    await p.waitForTimeout(60); } },
  teeter: { q: '?start=1&debug', w: 1920, h: 1080, dpr: 2, crop: { hero: true, w: 0.2, h: 0.2 }, run: async (p) => {
    await waitPlay(p, 90000);
    // 第 1 面 L1 の右端（14.6m。先は空）の 8cm 手前に右向きで立たせ、端でよろける動きを撮る
    await p.evaluate(() => { const g = window.__game.run.g, pl = g.player, L1 = g.stage.byId.L1; g.barrels.length = 0; if (g.boss) g.boss.timer = 1e9; pl.invT = 0;
      pl.x = L1.x1 - 0.08; pl.plat = 'L1'; pl.state = 'ground'; pl.vx = 0; pl.vy = 0; pl.facing = 1; pl.y = L1.y0 + (L1.y1 - L1.y0) * (pl.x - L1.x0) / (L1.x1 - L1.x0); });
    for (let i = 0; i < 60; i++) { await p.evaluate(() => { const g = window.__game.run.g; g.barrels.length = 0; }); await p.waitForTimeout(25); }
    for (let i = 0; i < 80 && !(await p.evaluate(() => window.__game.world.hero.userData.teeter)); i++) await p.waitForTimeout(50);   // 描画が遅いと姿勢の更新が遅れる
    if (!(await p.evaluate(() => window.__game.world.hero.userData.teeter))) throw new Error('端で止まったのによろけていない ' + JSON.stringify(await p.evaluate(() => { const g = window.__game.run.g, q = g.player; return { phase: g.phase, st: q.state, x: q.x, plat: q.plat, mv: q.moving, f: q.facing, sw: q.swingT, h: q.hammerT }; }))); } },
  ladderjump: { q: '?start=1&debug', w: 1920, h: 1080, dpr: 2, crop: { hero: true, w: 0.3, h: 0.3 }, run: async (p) => {
    await waitPlay(p, 90000);
    // はしごの途中に立たせ、→ を押しながらジャンプ（キー操作）で横へ跳び降りる技を撮る
    await p.evaluate(() => { const g = window.__game.run.g, pl = g.player, l = g.stage.ladders.find((q) => !q.broken); g.barrels.length = 0; if (g.boss) g.boss.timer = 1e9; pl.invT = 0;
      pl.state = 'climb'; pl.ladder = l; pl.x = l.x; pl.y = l.y0 + 0.3; pl.vx = 0; pl.vy = 0; window.__lj = { x0: pl.x, y0: pl.y }; });
    await p.waitForTimeout(400);
    await p.keyboard.down('ArrowRight'); await p.waitForTimeout(60); await p.keyboard.down('Space');   // 描画が遅いと短い押下はフレームの間に消えるので、状態が変わるまで押し続ける
    let st = null;
    for (let i = 0; i < 300; i++) { st = await p.evaluate(() => { const q = window.__game.run.g.player; return { s: q.state, dx: q.x - window.__lj.x0, dy: q.y - window.__lj.y0 }; }); if (st.s !== 'climb') await p.keyboard.up('Space'); if (st.s === 'air' && st.dx > 0.25) break; await p.waitForTimeout(20); }
    await p.keyboard.up('Space');
    await p.keyboard.up('ArrowRight');
    if (!st || st.s === 'climb') throw new Error('はしごから跳び降りていない ' + JSON.stringify(st));
    console.log('ladderjump', JSON.stringify(st)); } },
  mina: { q: '?start=1&debug', w: 1920, h: 1080, dpr: 2, crop: { target: 'captive', w: 0.16, h: 0.16 }, run: async (p) => { await waitPlay(p, 90000); await p.evaluate(() => window.__game.save.setSetting('camera2d', 'all')); await p.waitForTimeout(6000); for (let i = 0; i < 80; i++) { if (await p.evaluate(() => window.__game.world.captive.userData.bub.visible && (window.__game.speed(0.05), true))) break; await p.waitForTimeout(100); } await p.waitForTimeout(600); } },   // 「たすけて！」が出ている瞬間を撮る
  minaworry: { q: '?start=1&debug', w: 1920, h: 1080, dpr: 2, crop: { target: 'captive', w: 0.16, h: 0.16 }, run: async (p) => { await waitPlay(p, 90000); await p.evaluate(() => window.__game.save.setSetting('camera2d', 'all')); await p.waitForTimeout(3000); await p.evaluate(() => { window.__game.run.g.time = 0; }); for (let i = 0; i < 40; i++) { await p.waitForTimeout(150); if (await p.evaluate(() => window.__game.run.g.phase === 'dying')) break; } await p.waitForTimeout(700); } },
  hold: { q: '?start=1&debug', w: 1920, h: 1080, dpr: 2, crop: { hero: true, w: 0.2, h: 0.2 }, run: async (p) => {
    await waitPlay(p, 90000);
    await p.evaluate(() => { const g = window.__game.run.g; g.player.invT = 0; g.player.hammerT = 8; if (g.boss) g.boss.timer = 1e9; });
    await p.waitForTimeout(2500); } },
  swing: { q: '?start=1&debug', w: 1920, h: 1080, dpr: 2, crop: { hero: true, w: 0.2, h: 0.2 }, run: async (p) => {
    await waitPlay(p, 90000);
    await p.evaluate(() => { const g = window.__game.run.g; g.player.invT = 0; g.player.hammerT = 8; if (g.boss) g.boss.timer = 1e9; window.__game.renderer.setAnimationLoop(null); });
    // 時間を止めて、振りの途中（振り下ろし）の姿勢を 1 枚描く
    await p.evaluate(() => { const G = window.__game, g = G.run.g; g.player.swingT = 0.11; for (let i = 0; i < 30; i++) G.world.update(g, 1, 1 / 60, 10 + i / 60); g.player.swingT = 0.11; G.world.update(g, 1, 0.2, 11); G.renderer.render(G.world.root.parent.parent || G.world.root.parent, G.cam); });
    await p.waitForTimeout(300); } },
  smear: { q: '?start=1&debug', w: 1920, h: 1080, dpr: 2, crop: { hero: true, w: 0.2, h: 0.2 }, run: async (p) => {
    await waitPlay(p, 90000);
    await p.evaluate(() => { const g = window.__game.run.g; g.player.invT = 0; g.player.hammerT = 8; if (g.boss) g.boss.timer = 1e9; window.__game.renderer.setAnimationLoop(null); });
    // 構えたあと、振りを 1/60 秒ずつ進めて振り下ろしの途中（12 フレーム目）で止め、残像の帯を描く
    const n = await p.evaluate(() => { const G = window.__game, g = G.run.g; g.player.swingT = 0; for (let i = 0; i < 30; i++) G.world.update(g, 1, 1 / 60, 10 + i / 60);
      for (let i = 0; i < 12; i++) { g.player.swingT = 0.22 - i / 60; G.world.update(g, 1, 1 / 60, 10.5 + i / 60); }
      G.renderer.render(G.world.root.parent.parent || G.world.root.parent, G.cam); return G.world.trail.visible ? G.world.trail.userData.pts.length : 0; });
    if (n < 4) throw new Error('ハンマーの残像が出ていない ' + n);
    await p.waitForTimeout(300); } },
  airborne: { q: '?start=1&debug', w: 1920, h: 1080, dpr: 2, crop: { hero: true, w: 0.3, h: 0.3 }, run: async (p) => {
    await waitPlay(p, 90000);
    await p.evaluate(() => { const G = window.__game, g = G.run.g, pl = g.player; pl.invT = 0; if (g.boss) g.boss.timer = 1e9;
      // 主人公を空中に、樽を 1 段上から落とす（時間を止めて 1 枚描く）
      G.renderer.setAnimationLoop(null);
      pl.state = 'air'; pl.y += 0.9; pl.vy = 0.5;
      const x = pl.x + 1.6; g.barrels.push({ id: 'drop', x, y: 2.2, vx: 0, vy: -3, plat: null, state: 'fall', dir: -1, speed: 2.6, spin: 0, ladderSeen: {}, prevRel: 0, jumped: false });
      G.world.capture(g); G.world.capture(g); G.world.update(g, 1, 1 / 60, 20);
      G.renderer.render(G.world.root.parent.parent || G.world.root.parent, G.cam); });
    await p.waitForTimeout(300); } },
  belt: { q: '?start=2&debug', w: 1920, h: 1080, dpr: 1, run: async (p) => { await waitPlay(p, 90000); await p.evaluate(() => window.__game.save.setSetting('camera2d', 'all')); await p.waitForTimeout(5000); }, crop: { x: 0.22, y: 0.42, w: 0.56, h: 0.3 } },
  chars: { q: '', run: async (p) => { await p.waitForTimeout(5000); await p.evaluate(() => { const m = window.__game.menu(); m.items.find((i) => i.label === 'キャラクター紹介').act(); }); await p.waitForTimeout(3000); await p.evaluate(() => window.__game.charsTap('hero')); await p.waitForTimeout(900); } },
  mirror1: { q: '?start=1&debug&loop=2', run: async (p) => { await waitPlay(p); await p.waitForTimeout(5000); } },
  mirror2: { q: '?start=2&debug&loop=2', run: async (p) => { await waitPlay(p); await p.waitForTimeout(5000); } },
  mirror3: { q: '?start=3&debug&loop=2', run: async (p) => { await waitPlay(p); await p.waitForTimeout(6000); } },
  mirror4: { q: '?start=5&debug&loop=2', w: 1920, h: 1080, dpr: 2, crop: { hero: true, w: 0.3, h: 0.3 }, run: async (p) => { await waitPlay(p); await p.waitForTimeout(5000); } },
  loop2: { q: '?start=5&debug', run: async (p) => {
    // 第4面の救出（エンディング）から「2 周目へ」を選び、第1面が 2 周目の帯と速い樽で始まることを撮る
    await waitPlay(p, 90000);
    await p.evaluate(() => { window.__game.run.practice = false; window.__game.run.g.phase = 'ending'; });   // 面を選んで始めると練習扱い（2 周目は通しプレイだけ）なので外す
    for (let i = 0; i < 60; i++) { if (await p.evaluate(() => window.__game.screen === 'panel' && document.getElementById('panel-title').textContent === 'エンディング')) break; await p.waitForTimeout(250); }
    const label = await p.evaluate(() => { const b = [...document.querySelectorAll('#panel button, #panel li, #panel [data-i], #panel .item')].find((x) => x.textContent.includes('周目へ')); if (b) b.click(); return b && b.textContent; });
    if (!label) throw new Error('エンディングに「2 周目へ」がない');
    for (let i = 0; i < 60; i++) { if (await p.evaluate(() => window.__game.screen === 'play' && window.__game.run.g.stageIdx === 0)) break; await p.waitForTimeout(250); }
    await p.waitForTimeout(700);
    const st = await p.evaluate(() => { const g = window.__game.run.g; return { loop: g.loop, stage: g.stage.id, lives: g.lives, speed: g.diff.barrelSpeed, sub: document.getElementById('hud-stage-sub').textContent }; });
    if (st.loop !== 2 || st.stage !== 'girders') throw new Error('2 周目の第1面になっていない ' + JSON.stringify(st));
    console.log('loop2', label, JSON.stringify(st)); } },
  ending: { q: '?start=5&debug&calm&autoplay&speed=8', run: async (p) => { for (let i = 0; i < 240; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => window.__game.screen === 'panel' && document.getElementById('panel-title').textContent === 'エンディング')) break; } await p.waitForTimeout(2500); } },
  results: { q: '?start=5&debug&calm&autoplay&speed=8', run: async (p) => { for (let i = 0; i < 240; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => window.__game.screen === 'panel' && document.getElementById('panel-title').textContent === 'エンディング')) break; }
    await p.evaluate(() => window.__game.menu().items[0].act()); await p.waitForTimeout(1500); } },
  ladderwait: { q: '?start=1&debug', w: 1920, h: 1080, dpr: 2, crop: { hero: true, w: 0.3, h: 0.36 }, run: async (p) => {
    await waitPlay(p, 90000);
    await p.evaluate(() => { const G = window.__game, g = G.run.g, pl = g.player; if (g.boss) g.boss.timer = 1e9; pl.invT = 0;
      const l = g.stage.ladders.find((q) => q.lo === 'L0' && !q.broken), L0 = g.stage.byId.L0;
      pl.x = l.x - 1.2; pl.y = L0.y0 + (L0.y1 - L0.y0) * pl.x / 16; pl.plat = 'L0';
      G.renderer.setAnimationLoop(null);
      g.barrels.push({ id: 'lw', x: l.x, y: l.y1, plat: 'L1', state: 'ladderWait', waitT: 0.2, warn: 0.2, ladder: l, dir: 1, speed: 2.6, spin: 0, ladderSeen: {}, prevRel: 0, jumped: false });
      G.world.capture(g); G.world.capture(g); for (let i = 0; i < 4; i++) G.world.update(g, 1, 1 / 60, 30 + i * 0.013);
      G.renderer.render(G.world.root.parent.parent || G.world.root.parent, G.cam); });
    await p.waitForTimeout(300); } },
  // ロボが端で止まり、正面を通って向きを変えるところ（体の傾きの揺り戻し・目のきょろきょろ）
  botsmash: { q: '?start=5&debug', w: 1920, h: 1080, dpr: 2, crop: { target: 'bot', w: 0.34, h: 0.3 }, run: async (p) => { await waitPlay(p, 90000);
    // ロボの横にハンマーを持って立ち、打った 0.13 秒後（半球が飛んでいる途中）を撮る
    await p.evaluate(() => { const g = window.__game.run.g, pl = g.player; pl.invT = 1e9; if (g.boss) g.boss.timer = 1e9; g.barrels.length = 0; const b = g.bots[0]; b.pause = 9; b.dir = 1;
      const plat = g.stage.byId[pl.plat]; pl.hammerT = 8; pl.facing = 1; pl.y = b.y; pl.plat = b.plat || pl.plat; pl.x = b.x - 0.7; pl.state = 'ground'; });
    await p.keyboard.down('KeyF');
    await p.evaluate(() => new Promise((ok) => { const t0 = performance.now(); const f = () => { const o = window.__game.world.pool.get('bot0')?.obj, br = o?.userData.brk;
      if ((br && br.t > 0.13) || performance.now() - t0 > 5000) { window.__game.hold(30); ok(); } else requestAnimationFrame(f); }; f(); }));
    await p.keyboard.up('KeyF');
    if (!(await p.evaluate(() => { const o = window.__game.world.pool.get('bot0')?.obj; return !!(o && o.userData.brk && o.visible); }))) throw new Error('ロボが壊れる動きになっていない ' + JSON.stringify(await p.evaluate(() => { const g = window.__game.run.g; return { bot: g.bots[0], p: { x: g.player.x, y: g.player.y, plat: g.player.plat } }; }))); } },
  robot: { q: '?start=5&debug', w: 1920, h: 1080, dpr: 2, crop: { target: 'bot', w: 0.34, h: 0.3 }, run: async (p) => { await waitPlay(p, 90000);
    await p.evaluate(() => { const g = window.__game.run.g; g.player.invT = 1e9; if (g.boss) g.boss.timer = 1e9; g.barrels.length = 0; const b = g.bots[0]; b.x = b.b - 0.9; b.dir = 1; b.pause = 0; });
    // 画面の 1 フレームごとに見張り、正面近くまで回ったところで画面を止めて撮る（デバッグ専用の __game.hold。ヒットストップと同じ止め方）
    await p.evaluate(() => new Promise((ok) => { const t0 = performance.now(); const f = () => { const b = window.__game.run.g.bots[0], y = window.__game.world.pool.get('bot0')?.obj.userData.yaw;
      if (b.dir < 0) window.__game.speed(0.05);   // 端に着いたらスローにして回るところを捕まえる
      if ((b.dir < 0 && Math.abs(y) < 0.5) || performance.now() - t0 > 120000) { window.__game.hold(30); ok(); } else requestAnimationFrame(f); }; f(); }));
    if (!(await p.evaluate(() => Math.abs(window.__game.world.pool.get('bot0').obj.userData.yaw) < 0.8))) throw new Error('ロボが向き変えの途中で写っていない ' + JSON.stringify(await p.evaluate(() => { const b = window.__game.run.g.bots[0], o = window.__game.world.pool.get('bot0')?.obj; return { b, yaw: o?.userData.yaw }; }))); } },
  guide: { q: '?start=5&debug', w: 1920, h: 1080, dpr: 2, crop: { hero: true, w: 0.3, h: 0.3 }, run: async (p) => { await waitPlay(p, 90000); await p.evaluate(() => { const g = window.__game.run.g; g.player.invT = 0; g.bots.forEach((b) => (b.alive = false)); if (g.boss) g.boss.timer = 1e9; }); await p.waitForTimeout(2500); } },
  pullup: { q: '?start=1&debug', w: 1920, h: 1080, dpr: 2, crop: { hero: true, w: 0.22, h: 0.24 }, run: async (p) => {
    await waitPlay(p, 90000);
    await p.evaluate(() => { const G = window.__game, g = G.run.g, pl = g.player; if (g.boss) g.boss.timer = 1e9; pl.invT = 0;
      const l = g.stage.ladders.find((q) => q.lo === 'L0' && !q.broken); pl.x = l.x; pl.y = l.y1; pl.plat = 'L1'; pl.state = 'ground'; pl.pullT = 0.12; pl.facing = 1;
      G.renderer.setAnimationLoop(null); G.world.capture(g); G.world.capture(g); for (let i = 0; i < 3; i++) G.world.update(g, 1, 1 / 60, 40 + i / 60);
      G.renderer.render(G.world.root.parent.parent || G.world.root.parent, G.cam); });
    await p.waitForTimeout(300); } },
  throw: { q: '?start=1&debug', w: 1920, h: 1080, dpr: 2, crop: { x: 0.2, y: 0.05, w: 0.32, h: 0.34 }, run: async (p) => {
    await waitPlay(p, 90000); await p.evaluate(() => window.__game.save.setSetting('camera2d', 'all')); await p.waitForTimeout(7000);
    await p.evaluate(() => { const G = window.__game, g = G.run.g; G.renderer.setAnimationLoop(null);
      g.boss.state = 'throw'; g.boss.t = 0.16; for (let i = 0; i < 20; i++) G.world.update(g, 1, 1 / 60, 50 + i / 60);
      G.renderer.render(G.world.root.parent.parent || G.world.root.parent, G.cam); });
    await p.waitForTimeout(300); } },
  windup: { q: '?start=1&debug', w: 1920, h: 1080, dpr: 2, crop: { x: 0.2, y: 0.02, w: 0.32, h: 0.37 }, run: async (p) => {   // ゴンザの投げの溜め（体を反らせ、樽を頭の後ろへ）
    await waitPlay(p, 90000); await p.evaluate(() => window.__game.save.setSetting('camera2d', 'all')); await p.waitForTimeout(7000);
    await p.evaluate(() => { const G = window.__game, g = G.run.g; G.renderer.setAnimationLoop(null);
      g.boss.state = 'lift'; g.boss.t = 0.68; g.boss.timer = 99; for (let i = 0; i < 30; i++) G.world.update(g, 1, 1 / 60, 50 + i / 60);
      G.renderer.render(G.world.root.parent.parent || G.world.root.parent, G.cam); });
    await p.waitForTimeout(300); } },
  helppad: { q: '', run: async (p) => {
    await p.addInitScript(() => {}); await p.waitForTimeout(4000);
    await p.evaluate(() => { const btn = () => ({ pressed: false, value: 0 }); const pad = { id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e)', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, btn) };
      pad.buttons[13] = { pressed: true, value: 1 }; navigator.getGamepads = () => [pad]; setTimeout(() => { pad.buttons[13] = { pressed: false, value: 0 }; }, 600); });
    await p.waitForTimeout(1500);
    await p.evaluate(() => window.__game.menu().items.find((i) => i.label === '遊び方・操作').act()); await p.waitForTimeout(1200); } },
  full: { q: '?start=1&debug&calm&autoplay&speed=10', run: async (p) => { for (let i = 0; i < 560; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => window.__game.screen === 'panel' && document.getElementById('panel-title').textContent === 'エンディング')) break; }
    await p.evaluate(() => window.__game.menu().items[0].act()); await p.waitForTimeout(1500); } },
  pause: { q: '?start=1', run: async (p) => { await waitPlay(p); await p.keyboard.press('Escape'); await p.waitForTimeout(1500); } },
};
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCENES);
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const result = {};
for (const n of names) {
  const s = SCENES[n]; if (!s) { console.log('不明なシーン', n); continue; }
  const page = await browser.newPage({ viewport: { width: s.w || 1280, height: s.h || 720 }, deviceScaleFactor: s.dpr || 1 });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await attach(page);
  await page.goto(ORIGIN + '/' + s.q);
  await page.waitForTimeout(3000);
  await s.run(page);
  // 採点用の画面にはデバッグの計測表示（fps など）を写さない
  await page.evaluate(() => { for (const el of document.querySelectorAll('#hud-fps')) el.style.display = 'none'; });
  const vp = page.viewportSize();
  if (s.crop && (s.crop.hero || s.crop.target)) {
    // 主人公（または救出対象）の画面上の位置を中心に切り出す（カメラが追従しても真ん中に来る）
    const c = await page.evaluate((tg) => { const G = window.__game, h = tg === 'captive' ? G.world.captive : tg === 'giant' ? G.world.giant : tg === 'bot' ? G.world.pool.get('bot0').obj : G.world.hero;   /* 前は 'bot' を知らず主人公の所を切り抜いていた */ const v = h.position.clone(); v.y += 0.5; h.parent.localToWorld(v); v.project(G.cam); return [(v.x + 1) / 2, (1 - v.y) / 2]; }, s.crop.target || 'hero');
    s.crop.x = Math.max(0, Math.min(1 - s.crop.w, c[0] - s.crop.w / 2)); s.crop.y = Math.max(0, Math.min(1 - s.crop.h, c[1] - s.crop.h * 0.55));
  }
  const clip = s.crop ? { x: vp.width * s.crop.x, y: vp.height * s.crop.y, width: vp.width * s.crop.w, height: vp.height * s.crop.h } : undefined;
  const buf = await page.screenshot({ path: join(outDir, `${n}.jpg`), type: 'jpeg', quality: 78, clip, timeout: 120000 });
  // 見た目の指紋: 32×18 の明るさ（0〜255）。前回の撮影と比べ、大きく変わったシーンを知らせる（絵が壊れたら気づく）
  const sig = await page.evaluate(async (b64) => { const img = new Image(); img.src = 'data:image/jpeg;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = 32; c.height = 18; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 32, 18);
    const d = g.getImageData(0, 0, 32, 18).data, out = []; for (let i = 0; i < d.length; i += 4) out.push(Math.round(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114)); return out; }, buf.toString('base64'));
  let state = await page.evaluate(() => { const G = window.__game, r = G.run; return { screen: G.screen, ...(r ? { stage: r.g.stage.id, phase: r.g.phase, score: r.g.score } : {}), overlay: (window.__errors || []).length }; });
  // HUD と人物の重なり（画面上の位置）: 主人公・ゴンザ・ミナの体の箱を画面に写し、上の HUD の枠と重なる割合を測る。
  // ゴンザ・ミナが HUD の後ろに隠れるときは、端の印（▲ ゴンザ など）が出ているかも記録する
  const hud = await page.evaluate(() => {
    const G = window.__game, r = G.run; if (!r || G.screen !== 'play' || r.g.phase !== 'play' || !G.cam || G.vr.session) return null;
    const cam = G.cam, V = cam.position.constructor, W = innerWidth, H = innerHeight;
    const box = (x, y, w, h) => { const ps = [[x - w / 2, y], [x + w / 2, y + h]].map(([a, b]) => new V(a, b, 0).project(cam)); return { x0: (ps[0].x + 1) / 2 * W, x1: (ps[1].x + 1) / 2 * W, y0: (1 - ps[1].y) / 2 * H, y1: (1 - ps[0].y) / 2 * H }; };
    const cells = [...document.querySelectorAll('#hud .hud-cell, #hud .tag:not([hidden])')].map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0);
    const frac = (b) => { const area = Math.max(1, (b.x1 - b.x0) * (b.y1 - b.y0)); let o = 0; for (const c of cells) o += Math.max(0, Math.min(b.x1, c.right) - Math.max(b.x0, c.left)) * Math.max(0, Math.min(b.y1, c.bottom) - Math.max(b.y0, c.top)); return Math.round(Math.min(1, o / area) * 100); };
    const g = r.g, out = { hero: frac(box(g.player.x, g.player.y, 0.46, 0.95)) };
    if (g.boss) out.boss = frac(box(g.boss.x, g.boss.y, 2.0, 2.6)), out.bossMark = !document.getElementById('hud-edge-boss').hidden;
    // HUD の帯の暗い敷き（#hud::before）が HUD の下端まで届いているか（半分隠れた人物が HUD とまざらない）
    out.band = Math.round(parseFloat(getComputedStyle(document.getElementById('hud'), '::before').height) || 0); out.hudBottom = Math.round(Math.max(0, ...cells.map((c) => c.bottom)));
    if (g.captive) out.cap = frac(box(g.captive.x, g.captive.y, 0.5, 1.0)), out.capMark = !document.getElementById('hud-edge-cap').hidden;
    return out;
  });
  if (hud) state.hud = hud;
  if (hud && (hud.boss > 0 || hud.cap > 0) && hud.band < hud.hudBottom) errs.push(`HUD の帯の敷きが HUD の下端に届いていない（${hud.band}px < ${hud.hudBottom}px）`);
  let prevSig = null; try { prevSig = JSON.parse(readFileSync(join(outDir, 'shots.json'), 'utf8'))[n]?.sig || null; } catch {}
  // 前回との差: 明るさが 40 以上ちがう点の割合（%）。25% を超えたら「大きく変わった」
  const diff = prevSig && prevSig.length === sig.length ? Math.round(sig.filter((v, i) => Math.abs(v - prevSig[i]) >= 40).length / sig.length * 100) : null;
  result[n] = { ...state, errors: errs, at: new Date().toISOString(), sig, diffFromPrev: diff, bigChange: diff != null && diff > 25 };
  if (diff != null && diff > 25) console.log(`  ⚠ ${n}: 前回の撮影から ${diff}% 変わった（意図した変更か確認）`);
  console.log(n, JSON.stringify({ ...result[n], sig: undefined }));
  await page.close();
  // 1 シーンごとに記録（途中で止まっても撮れた分は残る）
  let prev0 = {}; try { prev0 = JSON.parse(readFileSync(join(outDir, 'shots.json'), 'utf8')); } catch {}
  writeFileSync(join(outDir, 'shots.json'), JSON.stringify({ ...prev0, [n]: result[n] }, null, 2));
}
await browser.close();
const file = join(outDir, 'shots.json');
let prev = {}; try { prev = JSON.parse(readFileSync(file, 'utf8')); } catch {}
writeFileSync(file, JSON.stringify({ ...prev, ...result }, null, 2));
