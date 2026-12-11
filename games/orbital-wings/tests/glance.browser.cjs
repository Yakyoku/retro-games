// 「一目で読めるか」を人の目の代わりに数える（2D、実際のゲームの画面の大きさ 1280×720 のまま）。
// 同じ瞬間を「気持ち・待つ姿勢あり」と「なし」で描き比べ（shared/mood.js MOOD_TEST・shared/crowd.js WAIT）、敵のまわりの画素の違いを数える。
// ものさし: ①敵の画素（背景だけの絵と 32/255 以上違う画素）のうち、気持ちで色が 32 以上変わる画素の割合 ②ふだんの動き（同じ敵の 3 tick 後の絵。背景は除く）で 32 以上変わる画素の割合に対する倍率（変わる画素の広さどうしを比べる。色の変化と形の変化を同じ物差しで数えるため）。
//   倍率が 1 を超える = 気持ちの変化が、ふだんの動き（歩く・翼を振る）の変化より大きく、目立つ。
// 使い方: （リポジトリのルートでビルド後）node tests/glance.browser.cjs <出力フォルダ>  → glance.json と glance.png
const { chromium } = require('playwright'); const route = require('./serve.cjs'); const fs = require('fs'); const path = require('path');
const OUT = process.argv[2] || '.';
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }); await route(ctx, path.join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(640, 360);
  await pg.waitForFunction(() => __ow.screen === 'title' && __ow.demo); await pg.waitForTimeout(800);
  const res = await pg.evaluate(async () => {
    const { VIEW_H } = await import('/shared/config.js'); const { MOOD_TEST } = await import('/shared/mood.js'); const { WAIT } = await import('/shared/crowd.js');
    const run = (n, inp = {}) => { const g = __ow.game; for (let i = 0; i < n; i++) { g.tick(typeof inp === 'function' ? inp(i) : inp); __ow.handleEvents(g.drainEvents()); } };
    const runR = (n, inp = {}) => { const g = __ow.game, R = __ow.renderer; for (let i = 0; i < n; i++) { g.tick(typeof inp === 'function' ? inp(i) : inp); __ow.handleEvents(g.drainEvents()); R.render(g, 1, R.lastNow + 1 / 60); } };
    // 盤面の (wx, wy) を中心に幅 w 単位を、画面の画素のまま切り抜く
    const grab = (wx, wy, w, now) => { const R = __ow.renderer, g = __ow.game; R.render(g, 1, now); const S = R.S, n = Math.round(w * S), x0 = Math.round((wx - R.cam) * S - n / 2), y0 = Math.round((VIEW_H - wy) * S - n / 2);
      const c = document.createElement('canvas'); c.width = c.height = n; c.getContext('2d').drawImage(R.canvas, x0, y0, n, n, 0, 0, n, n); return c; };
    const px = (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    // 敵だけの画素: 敵を描かない絵（背景だけ）との違いが 32 以上の画素（背景のスクロールを数えないため）
    const hide = (e, f) => { const d = e.delay; e.delay = 1; try { return f(); } finally { e.delay = d; } };
    const dpx = (A, B, i) => Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2]));
    const mask = (a, bg) => { const A = px(a), B = px(bg), m = new Uint8Array(A.length / 4); for (let i = 0; i < A.length; i += 4) m[i / 4] = dpx(A, B, i) >= 32 ? 1 : 0; return m; };
    const or = (a, b) => a.map((v, i) => v | b[i]);
    const only = (a, m) => { const c = document.createElement('canvas'); c.width = a.width; c.height = a.height; const x = c.getContext('2d'), im = x.createImageData(a.width, a.height), A = px(a); for (let i = 0; i < A.length; i += 4) if (m[i / 4]) { im.data[i] = A[i]; im.data[i + 1] = A[i + 1]; im.data[i + 2] = A[i + 2]; im.data[i + 3] = 255; } x.putImageData(im, 0, 0); return c; };
    // 違い: 敵の画素（m）の中で、どれかの色が 32 以上違う画素の割合（敵の大きさに対して）
    const diff = (a, b, m) => { const A = px(a), B = px(b); let s = 0, over = 0, n = 0; for (let i = 0; i < A.length; i += 4) { if (!m[i / 4]) continue; n++; const d = dpx(A, B, i); s += d; if (d >= 32) over++; } return { mean: s / (n || 1), area: over / (n || 1), px: over, body: n }; };
    const heat = (a, b) => { const c = document.createElement('canvas'); c.width = a.width; c.height = a.height; const x = c.getContext('2d'), im = x.createImageData(a.width, a.height), A = px(a), B = px(b);
      for (let i = 0; i < A.length; i += 4) { const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])); im.data[i] = d >= 32 ? 255 : d * 4; im.data[i + 1] = d >= 32 ? 220 : d * 2; im.data[i + 2] = 40; im.data[i + 3] = 255; } x.putImageData(im, 0, 0); return c; };
    const rows = [], out = {};
    // 1 つの場面: k コマ（3 tick ごと）で「あり」「なし」「なしの 3 tick 後」を撮る
    const measure = (key, label, e, w, toggle, step) => {
      const R = __ow.renderer, r = { key, label, frames: [] }; const pics = [];
      for (let k = 0; k < 4 && !e.dead; k++) {
        const now = R.lastNow + 1 / 60, wx = e.x, wy = e.y;
        const on = grab(wx, wy, w, now); toggle(true); const off = grab(wx, wy, w, now); const bg = hide(e, () => grab(wx, wy, w, now)); toggle(false);
        const mv = step(); const n2 = R.lastNow + 1 / 60; toggle(true); const off2 = grab(e.x, e.y, w, n2); const bg2 = hide(e, () => grab(e.x, e.y, w, n2)); toggle(false);   // ふだんの動き: 3 tick 後（気持ちなし同士）
        const mOn = mask(on, bg), mOff = mask(off, bg), mOff2 = mask(off2, bg2), body = or(mOn, mOff);
        const dm = diff(on, off, body), dn = diff(only(off, mOff), only(off2, mOff2), or(mOff, mOff2)); r.frames.push({ mood: +dm.mean.toFixed(2), area: +dm.area.toFixed(3), px: dm.px, body: dm.body, base: +dn.mean.toFixed(2), baseArea: +dn.area.toFixed(3), v: mv });
        pics.push([on, off, heat(on, off)]);
      }
      const avg = (f) => r.frames.length ? r.frames.reduce((s, q) => s + f(q), 0) / r.frames.length : 0;
      r.mood = +avg((q) => q.mood).toFixed(2); r.area = +avg((q) => q.area).toFixed(3); r.px = Math.round(avg((q) => q.px)); r.base = +avg((q) => q.base).toFixed(2); r.baseArea = +avg((q) => q.baseArea).toFixed(3); r.body = Math.round(avg((q) => q.body)); r.ratio = +(r.area / (r.baseArea || 1e-6)).toFixed(2); r.meanRatio = +(r.mood / (r.base || 1e-6)).toFixed(2);
      r.cropPx = pics[0] ? pics[0][0].width : 0; out[key] = r; rows.push([label, pics, r]);
    };
    const offMood = (v) => { MOOD_TEST.off = v; };
    // ウォーカー: おびえ（撃たれた直後）・いきり（跳ぶ前のため）
    { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
      const find = (c) => g.enemies.find((e) => e.type === 'walker' && !e.dead && e.anchor === 'f' && e.x > g.camX + 6 && e.x < g.camX + 26 && c(e));
      let j = null; for (let i = 0; i < 9000 && !(j = find((q) => q.crouch === 11 && q.hp === 2)); i++) runR(1, { my: 0.2 });
      if (j) { runR(1); measure('walkerRage', 'ウォーカー いきり（ため）', j, 3, offMood, () => { runR(3, { my: 0.2 }); return +(j._v.md.rage).toFixed(2); }); }
      // 歩いていて自機が前にいる時のいきり（ためではない、ふだんの歩きの中で）
      let n = null; for (let i = 0; i < 9000 && !(n = find((q) => !(q.crouch > 0) && !(q.jump > 0) && q._v && q._v.md && q._v.md.rage > 0.4)); i++) runR(1, () => { const w = g.enemies.find((q) => q.type === 'walker' && !q.dead && q.anchor === 'f' && q.x > g.camX + 8); if (w) g.player.x = w.x + (w.vx >= 0 ? 2 : -2); return { my: 0 }; });
      if (n) measure('walkerRageNear', 'ウォーカー いきり（歩いて自機が前に）', n, 3, offMood, () => { runR(3, () => { g.player.x = n.x + (n.vx >= 0 ? 2 : -2); g.ebullets.length = 0; return {}; }); return +(n._v.md.rage).toFixed(2); });
      let h = null; for (let i = 0; i < 9000 && !(h = find((q) => !(q.crouch > 0) && !(q.jump > 0) && q.hp === 2)); i++) runR(1, { my: 0.2 });
      if (h) { runR(10); h.hitVx = 0.5; h.hitVy = 0; g.damage(h, 1, 0, h.x, h.y, h.z); h.hp = Math.max(1, h.hp); runR(2); measure('walkerFear', 'ウォーカー おびえ（撃たれた直後）', h, 3, offMood, () => { runR(3, { my: 0.2 }); return +(h._v.md.fear).toFixed(2); }); } }
    // 砲台: いきり（撃つ前）・おびえ（撃たれた直後）
    { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
      const ttf = (e) => { const iv = g.fireInterval(e.rate ?? 120); return iv - (e.t + e.id * 17) % iv; };
      let e = null; for (let i = 0; i < 20000 && !(e = g.enemies.find((q) => q.type === 'turret' && !q.dead && q.hp >= 2 && q.x > g.camX + 8 && q.x < g.camX + 24 && ttf(q) === 16)); i++) run(1, { my: 0.05 });
      if (e) { runR(2); g.ebullets.length = 0; measure('turretRage', '砲台 いきり（撃つ前）', e, 2.6, offMood, () => { runR(3); g.ebullets.length = 0; return +(e._v.tm.rage).toFixed(2); });
        runR(30); g.ebullets.length = 0; e.hitVx = 0.5; e.hitVy = 0; g.damage(e, 1, 0, e.x, e.y, e.z); e.hp = Math.max(1, e.hp); runR(2); g.ebullets.length = 0;
        measure('turretFear', '砲台 おびえ（撃たれた直後）', e, 2.6, offMood, () => { runR(3); g.ebullets.length = 0; return +(e._v.tm.fear).toFixed(2); }); } }
    // ダート: いきり（向かう）・おびえ（弾がかすめた）
    for (const want of ['rage', 'fear']) { let e = null;
      for (const stg of [1, 2, 3, 4]) { __ow.startGame('practice', stg, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
        for (let i = 0; i < 6000 && !e; i++) { runR(1, { my: Math.sin(i / 50) * 0.5, fire: want === 'fear' }); e = g.enemies.find((q) => q.type === 'dart' && !q.dead && q._v && q._v.dm && q._v.dm[want] > (want === 'fear' ? 0.85 : 0.5) && q.x > g.camX + 3 && q.x < g.camX + 29); }
        if (e) break; }
      if (!e) continue; if (want === 'fear') { e.hp = 99; __ow.game.shots.length = 0; }
      measure(want === 'fear' ? 'dartFear' : 'dartRage', want === 'fear' ? 'ダート おびえ（弾がかすめた）' : 'ダート いきり（向かう）', e, 2.2, offMood, () => { runR(3, { my: 0 }); return +(e._v.dm[want]).toFixed(2); }); }
    // 群衆: 前の機に追いつきそうで「待つ」（機首を上げ・空気ブレーキ・噴射を絞る）
    { const { separate } = await import('/shared/crowd.js'); __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; const V = (e) => e._v || (e._v = {}); let e = null;
      for (let i = 0; i < 30000 && !e; i++) { run(1, { my: Math.sin(i / 50) * 0.5 }); separate(g.enemies, V, 1 / 60); e = g.enemies.find((q) => q.type === 'dart' && !q.dead && q._v && q._v.wait > 0.6 && q.x > g.camX + 4 && q.x < g.camX + 28); }
      if (e) { let saved = null; const offWait = (v) => { if (v) { saved = [WAIT.rate, WAIT.types, g.enemies.map((q) => [q, q._v && q._v.wait])]; WAIT.rate = 1e9; WAIT.types = {}; for (const q of g.enemies) if (q._v) q._v.wait = 0; } else if (saved) { [WAIT.rate, WAIT.types] = saved; for (const [q, w] of saved[2]) if (q._v) q._v.wait = w; } };
        measure('crowdWait', '群衆 待つ（機首を上げ・ブレーキ）', e, 2.4, offWait, () => { for (let k = 0; k < 3; k++) { run(1, { my: 0 }); separate(g.enemies, V, 1 / 60); } return +(e._v.wait).toFixed(2); }); } }
    // シート: 1 行 = 1 場面。最初の 3 コマの「あり／なし／違い」を 3 倍で
    const Z = 3, cell = 140, sh = document.createElement('canvas'); sh.width = cell * 9; sh.height = rows.length * (cell + 22); const x = sh.getContext('2d'); x.fillStyle = '#111'; x.fillRect(0, 0, sh.width, sh.height); x.imageSmoothingEnabled = false;
    rows.forEach(([label, pics, r], i) => { const y = i * (cell + 22); pics.slice(0, 3).forEach((p, k) => p.forEach((c, j) => { const s = Math.min(cell, c.width * Z); x.drawImage(c, (k * 3 + j) * cell + (cell - s) / 2, y + (cell - s) / 2, s, s); }));
      x.fillStyle = '#fff'; x.font = '14px sans-serif'; x.fillText(`${label}  敵の画素の ${(r.area * 100).toFixed(0)}% が変わる（${r.px}px）  ふだんの動きの ${r.ratio} 倍   [あり｜なし｜違い]×3`, 6, y + cell + 16); });
    out.sheet = sh.toDataURL(); return out;
  });
  fs.writeFileSync(path.join(OUT, 'glance.png'), Buffer.from(res.sheet.split(',')[1], 'base64')); delete res.sheet;
  fs.writeFileSync(path.join(OUT, 'glance.json'), JSON.stringify(res, null, 1));
  for (const [k, r] of Object.entries(res)) console.log(k, r.label, '敵の画素', r.body, '気持ちで変わる', r.area, r.px, 'ふだんの動き', r.baseArea, '倍率', r.ratio);
  console.log(errs.length ? 'errors: ' + errs.join(' | ') : 'no errors'); await b.close();
})();
