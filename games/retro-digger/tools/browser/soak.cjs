// 使い方（リポジトリのルートで dist を作ってから）: DIST=$PWD/games/retro-digger/dist NODE_PATH=$(npm root -g) node games/retro-digger/tools/browser/soak.cjs 2d 10
// 事前導入の Playwright と Chromium を使う。サーバーは立てず、serve.cjs が Playwright のリクエスト差し替えで dist を返す
// 実ブラウザで 10 分の連続プレイ（実際のキー入力をでたらめに流す）。1 分ごとにメモリ・例外・物体数を記録
const { chromium } = require('playwright'); const serve = require('./serve.cjs');
const [,, mode, minutes = '10'] = process.argv;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  const ctx = await b.newContext({ viewport: { width: 960, height: 600 } });
  const origin = await serve(ctx, process.env.DIST);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const url = mode === '2d' ? '/experiments/01-arcade-2d/?debug=1' : '/experiments/02-underground-3d/?debug=1';
  await p.goto(origin + url); await p.waitForTimeout(3000); await p.mouse.click(5, 5);
  const startPractice = async () => { await p.evaluate(() => { const b = [...document.querySelectorAll('.menu-item')].find((x) => x.textContent.includes('通しプレイ')); b && b.click(); }); };
  // 初回のチュートリアルは設定で済ませた扱いにする
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('retro-digger:save') || 'null'); if (s) { s.settings.tutorialDone = { '2d': true, '3d': true }; localStorage.setItem('retro-digger:save', JSON.stringify(s)); } });
  await p.reload(); await p.waitForTimeout(3000); await p.mouse.click(5, 5);
  await startPractice();
  const keys = mode === '2d' ? ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] : ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
  const t0 = Date.now(), end = t0 + (+minutes) * 60000; let nextSample = t0; const samples = [];
  let stages = 0, overs = 0, lastStage = -1;
  while (Date.now() < end) {
    // メニューが開いていれば先頭寄りの項目を選ぶ（次の面へ・新しく挑戦する）
    const menuOpen = await p.evaluate(() => !document.querySelector('.menu-layer').hidden);
    if (menuOpen) {
      const t = await p.evaluate(() => document.querySelector('.menu-title') && document.querySelector('.menu-title').textContent);
      if (/ゲームオーバー/.test(t)) overs++;
      await p.evaluate(() => { const items = [...document.querySelectorAll('.menu-item')]; const b = items.find((x) => /次の面へ|新しく挑戦|続ける|通しプレイ/.test(x.textContent)) || items[0]; b.click(); });
      await p.waitForTimeout(800); continue;
    }
    const st = await p.evaluate(() => window.__game && window.__game() ? window.__game().stageIndex : -1);
    if (st !== lastStage) { stages++; lastStage = st; }
    if (mode === '3d') await p.evaluate(() => window.__look && window.__look(Math.random() * 6.28, -0.1));
    const k = keys[Math.floor(Math.random() * 4)];
    await p.keyboard.down(k); if (Math.random() < 0.5) await p.keyboard.down('Space');
    await p.waitForTimeout(250 + Math.random() * 600);
    await p.keyboard.up(k); await p.keyboard.up('Space');
    if (Date.now() >= nextSample) {
      nextSample += 60000;
      const m = await p.evaluate(() => { const g = window.__game && window.__game(); const w = window.__world; let objs = null; if (w) { objs = 0; w.scene.traverse(() => objs++); } return { heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null, objs, stage: g ? g.stageIndex : null, phase: g ? g.phase : null, score: g ? g.score.score : null }; });
      samples.push({ min: Math.round((Date.now() - t0) / 60000), ...m, errors: errs.length });
      console.log(mode, JSON.stringify(samples.at(-1)));
    }
  }
  console.log(mode, 'DONE stagesSeen=' + stages + ' gameovers=' + overs + ' errors=' + errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
})();
