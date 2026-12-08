// 使い方（リポジトリのルートで dist を作ってから）: DIST=$PWD/dist [OUT=<撮影の保存先>] node games/retro-digger/tools/browser/kbd.cjs
// キーボードだけでメニューを総点検する（2D・3D × スマホ横・スマホ縦・1920×1080）。全項目を ↓ でたどり、選択中の項目が画面内にあるか・
// 選択の印（枠・背景）が他の項目と違うか、各サブメニュー（練習・記録・操作方法・設定・キャラクター紹介）に入って Esc でタイトルに戻るかを調べる。
// ヘッドレスの 3D は毎秒 1 コマほどで CSS の切り替えアニメーションが進まないため、点検中はアニメーションを切る。
const { chromium } = require('playwright'); const serve = require('./serve.cjs');
const VIEWS = [[568, 320], [390, 844], [1920, 1080]];
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); const issues = []; const rows = [];
  for (const app of (process.env.APPS || '01-arcade-2d,02-underground-3d').split(',')) for (const [w, h] of VIEWS) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } }); const origin = await serve(ctx, process.env.DIST);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(() => { try { localStorage.setItem('retro-digger:save', JSON.stringify({ settings: { tutorialDone: { '2d': true, '3d': true } } })); } catch {} });
    await p.goto(origin + `/experiments/${app}/?debug=1`); await p.waitForTimeout(app.includes('3d') ? 2500 : 1200);
    await p.addStyleTag({ content: '*{transition:none !important}' });
    const state = () => p.evaluate(() => {
      const t = document.querySelector('.menu-title'); const items = [...document.querySelectorAll('.menu-item')];
      const f = document.querySelector('.menu-item.focus'); const r = f && f.getBoundingClientRect();
      const vis = r && r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1;
      const o = items.find((x) => x !== f); const cf = f && getComputedStyle(f), co = o && getComputedStyle(o);
      const marked = f && o ? (cf.borderColor !== co.borderColor || cf.backgroundColor !== co.backgroundColor || cf.outlineStyle !== co.outlineStyle || cf.boxShadow !== co.boxShadow) : true;
      return { title: t ? t.textContent.trim() : '', n: items.length, label: f ? f.textContent.trim().slice(0, 16) : null, vis, marked };
    });
    const s0 = await state(); const titleName = s0.title; let checked = 0;
    const walk = async (where) => { const s = await state(); for (let k = 0; k < s.n + 1; k++) { const st = await state(); checked++;
        if (!st.label) issues.push(`${app} ${w}×${h} ${where}: 選択中の項目が無い`); else if (!st.vis) issues.push(`${app} ${w}×${h} ${where}: 「${st.label}」が画面外`); else if (!st.marked) issues.push(`${app} ${w}×${h} ${where}: 選択の印が無い`);
        await p.keyboard.press('ArrowDown'); await p.waitForTimeout(60); } };
    await walk('タイトル');
    const subs = await p.evaluate(() => [...document.querySelectorAll('.menu-item')].map((x) => x.textContent.trim()));
    for (const name of subs) {
      if (!/^(練習|記録難易度|操作方法|設定|キャラクター)/.test(name)) continue;
      // タイトルに戻ってから矢印でその項目へ
      for (let k = 0; k < 20; k++) { const st = await state(); if (st.label && name.startsWith(st.label)) break; await p.keyboard.press('ArrowDown'); await p.waitForTimeout(40); }
      await p.keyboard.press('Enter'); await p.waitForTimeout(500);
      const sub = await state(); await walk(sub.title || name);
      if (w === 568 && /設定/.test(name) && process.env.OUT) await p.screenshot({ path: `${process.env.OUT}/${app}-settings-568.png` });
      await p.keyboard.press('Escape'); await p.waitForTimeout(500);
      const back = await state(); if (back.title !== titleName) { issues.push(`${app} ${w}×${h} ${sub.title}: Esc でタイトルに戻らない（${back.title}）`); await p.goto(origin + `/experiments/${app}/?debug=1`); await p.waitForTimeout(2000); }
    }
    rows.push({ app, 画面: `${w}×${h}`, 調べた選択: checked, 例外: errs.length }); await ctx.close();
  }
  console.table(rows); console.log(issues.length ? issues.join('\n') : '問題なし'); await b.close();
})();
