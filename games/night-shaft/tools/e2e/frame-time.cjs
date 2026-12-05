// フレーム時間の自動計測（2D）。ビルド済みの dist をローカルサーバー無しで開き（要求の横取り）、
// タイトル背景の自動演技（敵あり・第1ビル）を 10 秒ずつ、画面の大きさを変えて計測する。
// 使い方（リポジトリのルートで）: GAME=night-shaft VARIANT=2d node tools/build-game.js && node games/night-shaft/tools/e2e/frame-time.cjs [上限の倍率]
// ヘッドレスの Chromium はソフトウェア描画なので実機より遅い。上限は「悪化を見つける」ための目安。
const path = require('path');
const { chromium } = require('playwright');
const { serveDist } = require(path.join(__dirname, '..', 'pw-serve.cjs'));
const SCALE = Number(process.argv[2] || 1); // 上限の倍率
// 上限は 2026-12-05 のヘッドレス計測値（後処理と空の軽量化の後: FHD 14.7 / HD 8.6 / スマホ 21 ms）の約 1.3 倍。HD は実機の目標 14ms と同じ
const BUDGETS = { FHD: 20, HD: 14, 'スマホ横': 28 };
const DIST = path.join(__dirname, '..', '..', '..', '..', 'dist');
(async () => {
  const b = await chromium.launch(); let bad = 0; const rows = [];
  for (const [name, vp, dpr] of [['FHD', { width: 1920, height: 1080 }, 1], ['HD', { width: 1280, height: 720 }, 1], ['スマホ横', { width: 844, height: 390 }, 3]]) {
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: dpr });
    const o = await serveDist(ctx, DIST); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
    await pg.goto(o + '/?quality=auto'); await pg.waitForTimeout(2500);
    await pg.evaluate(() => window.__ns.resetFrames()); await pg.waitForTimeout(10000);
    const s = await pg.evaluate(() => ({ ...window.__ns.frameStats(), tier: window.__ns.autoTier }));
    const BUDGET = BUDGETS[name] * SCALE; const ok = s.p95 <= BUDGET && !errs.length; if (!ok) bad++;
    rows.push(`${ok ? 'OK ' : 'NG '} ${name.padEnd(5)} ${vp.width}x${vp.height}@${dpr}  frames ${s.n}  p50 ${s.p50.toFixed(2)}ms  p95 ${s.p95.toFixed(2)}ms  max ${s.max.toFixed(1)}ms  上限 ${BUDGET}ms  自動調整 ${s.tier}${errs.length ? '  errors ' + errs.slice(0, 2).join(' / ') : ''}`);
    await ctx.close();
  }
  console.log(rows.join('\n')); console.log(`p95: ${bad ? bad + ' 件が上限超過' : 'すべて上限以内'}`);
  await b.close(); process.exit(bad ? 1 : 0);
})();
