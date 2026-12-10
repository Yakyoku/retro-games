// メニューの流れの点検（自動）。2D と 3D のページで、メニュー 10 種（タイトル・難しさ・練習・設定・キー設定・記録・遊び方・
// 一時停止・ゲームオーバー・結果）を 1 つずつ開き、項目を 1 つずつ押した後と「戻る」（Escape）の後の状態を調べる。
//   - 画面（screen）とメニュー（menuId）の組が正しいか（title なら game が無い、play ならメニューが隠れて game がある、など）
//   - メニューの表示（DOM / VR の板）と app.menuDef が一致し、選んでいる項目が範囲の中か
//   - 戻るの行き先が def.back どおりか（一時停止は再開）
//   - キー設定の受付中に、マウスや指でほかの項目を押しても受付が残らないか
//   - 例外（pageerror）と console.error
// 外のサイトへのリンクと VR の出入りは押さない。結果 docs/menu-flow-audit.json。
// 使い方（作品フォルダで）: VARIANT=all node tools/build.js && node tools/menu-flow-audit.mjs
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const MENUS = ['title', 'difficulty', 'practice', 'settings', 'keys', 'records', 'howto', 'pause', 'pauseSettings', 'gameover', 'result'];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const report = { at: new Date().toISOString(), sites: {} };
let problems = 0;
for (const site of ['01-2d', '02-vr']) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.route('https://tg.test/**', (r) => {
    let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push('例外: ' + e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(`https://tg.test/experiments/${site}/`);
  await page.waitForFunction(() => window.__app && window.__app.menuDef, null, { timeout: 30000 });
  await page.mouse.click(640, 400);
  // ページの中の道具: 状態の写し・点検・メニューを開く
  await page.evaluate(() => {
    const app = window.__app;
    window.__mf = {
      snap() {
        const el = document.getElementById('menu');
        return { screen: app.screen, menuId: app.menuId, game: !!app.game, phase: app.game?.phase || null, mode: app.game?.mode || null,
          focus: app.focus, n: app.menuDef?.items.length ?? 0, capturing: app.capturing || null, inputCapture: !!app.input.capture,
          domShown: el ? !el.hidden : null, domItems: el ? el.querySelectorAll('[role^=menuitem]').length : null };
      },
      check(s) {
        const p = [];
        if (s.screen === 'title' && s.game) p.push('タイトルなのにゲームが残っている');
        if (s.screen === 'play') { if (!s.game) p.push('遊ぶ画面なのにゲームが無い'); if (s.domShown) p.push('遊ぶ画面でメニューが出たまま'); }
        if (s.screen !== 'play') {
          if (s.domShown === false) p.push(`${s.screen} の画面でメニューが隠れている`);
          if (s.domShown && s.domItems !== s.n) p.push(`表示の項目 ${s.domItems} と定義 ${s.n} が違う`);
          if (!(s.focus >= 0 && s.focus < s.n)) p.push(`選んでいる項目 ${s.focus} が範囲の外（${s.n}）`);
        }
        if (s.screen === 'pause' && !s.game) p.push('一時停止なのにゲームが無い');
        if (s.screen === 'menu' && !s.game) p.push('結果の画面なのにゲームが無い');
        if (!!s.capturing !== s.inputCapture) p.push('キー設定の受付の表示と入力の受付が食い違う');
        if (s.capturing && s.menuId !== 'keys') p.push(`キー設定の受付が ${s.menuId} のメニューで残っている`);
        return p;
      },
      async open(id) {
        if (app.input.capture) { app.input.capture = null; app.capturing = null; }
        app.toTitle();
        if (['title', 'difficulty', 'practice', 'settings', 'keys', 'records', 'howto'].includes(id)) { if (id !== 'title') app.openMenu(id); return; }
        if (id === 'pause' || id === 'pauseSettings') { app.startGame('normal'); app.pause(); if (id === 'pauseSettings') app.activate(app.menuDef.items.findIndex((it) => /設定/.test(it.label))); return; }
        app.startGame(id === 'result' ? 'practice' : 'normal', id === 'result' ? 'lesson' : 'arcade');
        const g = app.game;
        g.result = { score: 1234, stage: 1, stats: { captures: 3, bestMult: 1.5, chests: 0, bonuses: 0, waza: { cross: 2 }, bestChain: 1, bestCatch: 2 } };
        g.phase = id === 'result' ? 'complete' : 'gameover';
        app.lastResultTitle = id === 'result' ? 'クリア！' : 'ゲームオーバー';
        app.screen = 'menu'; app.openMenu(id);
      },
    };
  });
  const rows = [];
  for (const id of MENUS) {
    await page.evaluate((id) => window.__mf.open(id), id);
    const def = await page.evaluate(() => ({ id: __app.menuId, back: __app.menuDef.back, labels: __app.menuDef.items.map((it) => it.label),
      outside: __app.menuDef.items.map((it) => /location\.href|enterVR|exitVR/.test(String(it.act || ''))) }));
    const before = await page.evaluate(() => __mf.snap());
    const p0 = await page.evaluate((s) => __mf.check(s), before);
    rows.push({ menu: id, step: '開く', state: before, problems: p0 });
    // 戻る（Escape）
    await page.evaluate((id) => window.__mf.open(id), id);
    await page.keyboard.press('Escape');
    // メニューのコマンドは描画のたびに取り出される（3D は 4fps ほど）。取り出されて 1 回処理されるまで待つ
    await page.waitForFunction(() => __app.input.queue.length === 0, null, { timeout: 10000 }); await page.waitForTimeout(50);
    const sb = await page.evaluate(() => __mf.snap());
    const pb = await page.evaluate((s) => __mf.check(s), sb);
    if (def.back === 'resume' && sb.screen !== 'play') pb.push(`戻るで再開しない（${sb.screen}）`);
    else if (def.back && def.back !== 'resume' && sb.menuId !== def.back) pb.push(`戻るの行き先 ${sb.menuId}（定義は ${def.back}）`);
    else if (!def.back && sb.menuId !== def.id) pb.push(`戻るの無いメニューで ${sb.menuId} へ動いた`);
    rows.push({ menu: id, step: '戻る', state: sb, problems: pb });
    for (let i = 0; i < def.labels.length; i++) {
      const lab = def.labels[i];
      if (def.outside[i]) { rows.push({ menu: id, step: lab, skipped: '外のサイトか VR の出入り' }); continue; }
      await page.evaluate((id) => window.__mf.open(id), id);
      // 項目を指（クリック）で押す。DOM の項目があればそれを、無ければ activate
      const clicked = await page.evaluate((i) => {
        const el = document.querySelectorAll('#menu [role^=menuitem]')[i];
        if (el && !document.getElementById('menu').hidden) { el.click(); return 'click'; }
        __app.activate(i); return 'activate';
      }, i);
      await page.waitForTimeout(60);
      let s = await page.evaluate(() => __mf.snap());
      const p = await page.evaluate((s) => __mf.check(s), s);
      // キー設定の受付中に、ほかの項目（戻る）を指で押す
      if (id === 'keys' && s.capturing) {
        const last = def.labels.length - 1;
        await page.evaluate((i) => { const el = document.querySelectorAll('#menu [role^=menuitem]')[i]; if (el) el.click(); else __app.activate(i); }, last);
        await page.waitForTimeout(60);
        const s2 = await page.evaluate(() => __mf.snap());
        const p2 = await page.evaluate((s) => __mf.check(s), s2);
        if (s2.capturing || s2.inputCapture) p2.push('受付中に「戻る」を押しても受付が残る');
        rows.push({ menu: id, step: lab + ' → 戻る', state: s2, problems: p2 });
        // 受付が残っていたら次の項目の点検を汚さないように片付ける
        await page.evaluate(() => { if (__app.input.capture) __app.input.capture(null); });
      }
      rows.push({ menu: id, step: lab, how: clicked, state: s, problems: p });
    }
  }
  const bad = rows.filter((r) => r.problems && r.problems.length);
  problems += bad.length + errs.length;
  report.sites[site] = { checked: rows.filter((r) => !r.skipped).length, skipped: rows.filter((r) => r.skipped).length, problems: bad.map((r) => ({ menu: r.menu, step: r.step, problems: r.problems })), errors: errs };
  console.log(site, '点検', report.sites[site].checked, '省いた', report.sites[site].skipped, '問題', bad.length, 'エラー', errs.length);
  for (const r of bad) console.log('  ', r.menu, '/', r.step, ':', r.problems.join('、'));
  for (const e of errs.slice(0, 5)) console.log('  ', e);
  await ctx.close();
}
await browser.close();
report.problems = problems;
writeFileSync(join(here, 'docs/menu-flow-audit.json'), JSON.stringify(report, null, 2) + '\n');
process.exit(problems ? 1 : 0);
