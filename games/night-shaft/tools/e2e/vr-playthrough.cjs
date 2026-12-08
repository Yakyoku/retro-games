// VR 版の通しプレイ（画面で遊ぶ版）。自動操縦（shared/core/autopilot.js）の判断を、VR の操作（W で前進・A/D で横・↑↓ でかご・E で操作・射撃）につないで遊ばせ、
// 12 秒ごとに撮影する。木箱は奥の壁ぎわへよけて通る。ローカルにサーバーは立てない（要求の横取り）。
// 使い方（リポジトリのルートで）: GAME=night-shaft VARIANT=vr node tools/build-game.js && node games/night-shaft/tools/e2e/vr-playthrough.cjs <撮影先> [ステージ] [撮影回数]
const { chromium } = require('playwright');
const path = require('path');
const { serveDist } = require(path.join(__dirname, '..', 'pw-serve.cjs'));
const DIST = path.join(__dirname, '..', '..', '..', '..', 'dist');
const OUT = process.argv[2]; const ST = +(process.argv[3] || 1);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 960, height: 540 } });
  const o = await serveDist(ctx, DIST); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(o + '/'); await pg.waitForTimeout(1500); await pg.click('#btn-flat'); await pg.waitForTimeout(800);
  await pg.evaluate(async (st) => {
    const { Autopilot } = await import(location.origin + '/shared/core/autopilot.js');
    window.__ns.startRun(st, 'normal'); await new Promise(r => setTimeout(r, 500));
    const g = window.__ns.game; g.opts.invincible = true; const bot = new Autopilot(g, { shoot: true });
    const key = (code, down) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true }));
    const held = new Set(); const set = (code, on) => { if (on && !held.has(code)) { held.add(code); key(code, true); } else if (!on && held.has(code)) { held.delete(code); key(code, false); } };
    let lastUp = 0;
    window.__msgs = []; const m = document.querySelector('#fmsg'); if (m) new MutationObserver(() => { if (!m.hidden) window.__msgs.push(Math.round(g.time) + ':' + m.textContent.slice(0, 60)); }).observe(m, { childList: true, subtree: true, attributes: true });
    setInterval(() => {
      if (window.__ns.state !== 'play') return;
      const inp = bot.input(); const p = g.player; const inCar = p.support && p.support.kind === 'car';
      // 2D の自動操縦は木箱をジャンプで越えようとする。VR にジャンプは無いので、その向きへ歩いて（壁ぎわへよけて）越える
      const dir = inp.right ? 1 : inp.left ? -1 : inp.jump ? (p.face || 1) : 0;
      if (dir) window.__ns.setYaw(dir > 0 ? -Math.PI / 2 : Math.PI / 2, -0.05);
      set('KeyW', !!dir);
      // 木箱（遮蔽物）が進む先 1.3m 以内にあれば、奥の壁ぎわ（z<-0.9）へよけて通る。無ければ中央へ戻る
      const f = g.playerFloor; const ahead = dir && g.byFloor[f].covers.some((c) => (c.x - p.x) * dir > -0.6 && (c.x - p.x) * dir < c.w / 2 + 1.3);
      const wantZ = ahead ? -1.15 : 0; const dz = wantZ - (p.z || 0);
      const toNeg = dz < -0.12, toPos = dz > 0.12;
      // +x 向きでは右が +z、-x 向きでは右が -z
      const face = dir || (p.face || 1);
      set('KeyA', (toNeg && face > 0) || (toPos && face < 0)); set('KeyD', (toPos && face > 0) || (toNeg && face < 0));
      set('ArrowUp', inCar && !!inp.up); set('ArrowDown', inCar && !!inp.down);
      if ((inp.up || inp.down) && !inCar && performance.now() - lastUp > 400) { lastUp = performance.now(); g.vrInteract(); } // 照準を合わせない自動操縦なので、E の代わりに足元の操作を直接呼ぶ
      if (inp.fire) window.__ns.fire();
    }, 50);
  }, ST);
  console.log("started"); for (let i = 0; i < +(process.argv[4] || 5); i++) { await pg.waitForTimeout(12000);
    const s = await pg.evaluate(() => { const g = window.__ns.game; return { st: window.__ns.state, ph: g.phase, t: Math.round(g.time), f: g.playerFloor, docs: g.docsGot, x: +g.player.x.toFixed(1), z: +(g.player.z || 0).toFixed(2) }; });
    console.log(i, JSON.stringify(s)); await pg.screenshot({ path: `${OUT}/b${ST}-${String(i).padStart(2, '0')}.png` });
    if (s.ph === 'clear' || s.st !== 'play') break; }
  console.log('msgs', JSON.stringify([...new Set(await pg.evaluate(() => window.__msgs))].slice(0, 30)));
  console.log('errors', JSON.stringify(errs.slice(0, 5))); await b.close();
})();
