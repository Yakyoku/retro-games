// 「動き」の根拠の連続コマ（3D・拡大）: カメラの setViewOffset で対象のまわりだけを画面いっぱいに描く（切り抜きより細かく写る）。
// ピコの表情、2 面のボスの目の向き、面ごとの爆発、ウォーカーの振り向き（足の踏み替え）を撮る。
// 使い方: （リポジトリのルートでビルド後）node tests/motionshots3dzoom.browser.cjs <出力フォルダ>。GPU なしは swiftshader で描く（10 分ほど）
const { chromium } = require('playwright'); const route = require('./serve.cjs'); const fs = require('fs'); const path = require('path');
const OUT = process.argv[2] || '.';
const W = 960, H = 540;
const ONLY = process.env.ONLY || '', want = (k) => !ONLY || ONLY.split(',').includes(k);   // ONLY=medium,walker で一部だけ撮る
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H } }); await route(ctx, path.join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto('https://ow.test/3d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(1000); await pg.mouse.click(W / 2, H / 2);
  await pg.waitForFunction(() => __ow.screen === 'title'); await pg.waitForTimeout(1500);
  await pg.evaluate(() => {
    // ページ自身の描画ループ（本当の時刻）を止める。撮影は __step で 1 tick ずつ描くので、割り込まれると時間が前後して表情・怒りの時間がずれる（12/10）
    window.requestAnimationFrame = () => 0;
    window.__t = 0;
    window.__step = (n, inp = {}, each) => { const g = __ow.game, R = __ow.renderer; if (__t < (R.lastNow || 0)) __t = R.lastNow || 0; for (let i = 0; i < n; i++) { if (each) each(i); g.tick(typeof inp === 'function' ? inp(i) : inp); __ow.handleEvents(g.drainEvents()); __t += 1 / 60; R.render(g, 1, __t); } };
    window.__run = (n, inp = {}) => { const g = __ow.game; for (let i = 0; i < n; i++) { g.tick(typeof inp === 'function' ? inp(i) : inp); __ow.handleEvents(g.drainEvents()); } };
    // ルールの座標 → 画面（描画バッファ）の座標
    window.__zoomTo = (x, y, z, zoom) => {
      const R = __ow.renderer, cam = R.camera; cam.clearViewOffset(); cam.updateMatrixWorld();
      const v = [x - R.cam - 16, y - 9, -z, 1], mul = (m, v) => [0, 1, 2, 3].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r] * v[3]);
      const c = mul(cam.projectionMatrix.elements, mul(cam.matrixWorldInverse.elements, v)), cv = R.renderer.domElement, BW = cv.width, BH = cv.height;
      const px = (c[0] / c[3] * 0.5 + 0.5) * BW, py = (0.5 - c[1] / c[3] * 0.5) * BH, cw = BW / zoom, ch = BH / zoom;
      cam.setViewOffset(BW, BH, px - cw / 2, py - ch / 2, cw, ch);
    };
    window.__unzoom = () => __ow.renderer.camera.clearViewOffset();
    window.__newSheet = (cols, rows, w, h) => { const c = document.createElement('canvas'); c.width = cols * w; c.height = rows * (h + 24); const x = c.getContext('2d'); x.fillStyle = '#111'; x.fillRect(0, 0, c.width, c.height); window.__sheet = { c, x, w, h, cols, n: 0 }; };
    window.__put = async (b64, label) => { const s = __sheet, img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const i = s.n++, cx = (i % s.cols) * s.w, cy = Math.floor(i / s.cols) * (s.h + 24); s.x.drawImage(img, cx, cy, s.w, s.h); s.x.fillStyle = '#fff'; s.x.font = '14px sans-serif'; s.x.fillText(label, cx + 5, cy + s.h + 17); };
  });
  // 1 コマ: 対象へ寄せて（時間は進めずに）描き直し、画面全体を撮って縮小して並べる
  const snap = async (label, getXYZ, zoom) => {
    await pg.evaluate(([src, zoom]) => { const [x, y, z] = (0, eval)(src)(); __zoomTo(x, y, z, zoom); const R = __ow.renderer; R.render(__ow.game, 1, __t); }, [getXYZ, zoom]);
    const cv = await pg.$('canvas'); const buf = await cv.screenshot({ timeout: 180000 });
    await pg.evaluate(([b, l]) => __put(b, l), [buf.toString('base64'), label]); await pg.evaluate(() => __unzoom());
  };
  const save = async (name) => { const url = await pg.evaluate(() => __sheet.c.toDataURL()); fs.writeFileSync(path.join(OUT, name), Buffer.from(url.split(',')[1], 'base64')); console.log('wrote', name); };
  const t0 = Date.now(), log = (m) => console.log(((Date.now() - t0) / 1000).toFixed(0) + 's', m);

  if (want('pico')) {
  // A. ピコ: うれしい（大）の移り変わり（3 フレームごと → 後半は 6 フレームごと）
  await pg.evaluate(() => { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; g.debugFullPower(); __ow.paused = true; __run(160); __step(40, (i) => ({ my: i < 20 ? 0.5 : -0.5 })); __step(20); const R = __ow.renderer; R.picoMood = { m: 'happy', k: 1, until: __t + 0.9, at: __t }; });
  await pg.evaluate(() => __newSheet(8, 1, 192, 108));
  const OPT = '() => { const o = __ow.game.optionPos(0); return [o.x, o.y, o.z || 0]; }';
  for (let k = 0; k < 8; k++) { const hv = await pg.evaluate(() => { const f = __ow.renderer.picoFace; return f && f[0] ? (f[0].h || 0).toFixed(2) : '-'; }); await snap(`ピコ うれしい ${[0, 3, 6, 9, 12, 54, 60, 66][k]}f h=${hv}`, OPT, 14); await pg.evaluate((k) => __step([3, 3, 3, 3, 42, 6, 6, 6][k], () => { __ow.game.enemies.length = 0; return {}; }), k); }
  await save('motion3dz-pico.png'); log('pico');
  }

  if (want('gaze')) {
  // B. 2 面のボスの目: 自機を上へ動かして追う → 下へ一気に移す（5 tick ごと）
  await pg.evaluate(() => { __ow.startGame('practice', 2, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; g.debugSkipToBoss(); for (let i = 0; i < 4000 && !g.boss; i++) __run(1); __run(300); g.player.y = 4; __step(20, {}, () => { g.boss.open = 1; g.ebullets.length = 0; }); });
  await pg.evaluate(() => __newSheet(8, 1, 192, 108));
  const BOSS = '() => { const b = __ow.game.boss; return [b.x - 0.2, b.y, b.z || 0]; }';
  for (let k = 0; k < 8; k++) { if (k === 4) await pg.evaluate(() => { __ow.game.player.y = 2; }); const py = await pg.evaluate(() => __ow.game.player.y.toFixed(1)); await snap(`番人の目 自機y=${py}`, BOSS, 4.5); await pg.evaluate((k) => __step(5, k < 4 ? { my: 1 } : {}, () => { __ow.game.boss.open = 1; __ow.game.ebullets.length = 0; }), k); }
  await save('motion3dz-gaze.png'); log('gaze');
  }

  if (want('anger')) {
  // E. 2 面の番人の目の怒り（shared/face.js angerLevel、3D も 0.35 秒で色を混ぜる）: 体力を 1/3 未満にした瞬間から 3 tick ごと
  await pg.evaluate(() => { __ow.startGame('practice', 2, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; g.debugSkipToBoss(); for (let i = 0; i < 4000 && !g.boss; i++) __run(1); const b = g.boss; for (let i = 0; i < 6000 && (b.st === 'enter' || (b.open || 0) < 0.9); i++) __run(1); g.player.y = b.y; __step(30, {}, () => { b.open = 1; g.ebullets.length = 0; }); });
  await pg.evaluate(() => __newSheet(9, 1, 192, 108));
  const BOSS2 = '() => { const b = __ow.game.boss; return [b.x - 0.2, b.y, b.z || 0]; }';
  await snap('番人 前', BOSS2, 3.5);
  await pg.evaluate(() => { const b = __ow.game.boss; const r = 0.3; if (b.maxHp) b.hp = Math.floor(b.maxHp * r); for (const q of b.parts || []) if (q.maxHp) q.hp = Math.max(1, Math.floor(q.maxHp * r)); });
  for (let k = 0; k < 8; k++) { await pg.evaluate(() => __step(3, {}, () => { __ow.game.boss.open = 1; __ow.game.ebullets.length = 0; })); await snap(`怒り +${(k + 1) * 3}t`, BOSS2, 3.5); }
  await save('motion3dz-anger.png'); log('anger');
  }

  if (want('visor')) {
  // F. ウォーカーのバイザーの光・3 面の石像の目の芯の光が自機を追う（shared/gaze.js visorLook）: 自機を上 → 下へ一気に移す（4 tick ごと）
  await pg.evaluate(() => __newSheet(10, 2, 192, 108));
  await pg.evaluate(() => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    const ft = () => g.enemies.find((q) => q.type === 'walker' && !q.dead && q.anchor === 'f' && q.jump === 0 && q.crouch === 0 && q.y > 2.6 && q.x > g.camX + 14 && q.x < g.camX + 24);
    let w = null; for (let i = 0; i < 12000 && !(w = ft()); i++) __run(1, { my: 0.1 }); window.__w = w; const p = g.player;
    p.x = w.x - 3; p.y = w.y + 6; __step(40, () => { g.ebullets.length = 0; return {}; });
  });
  const WV = '() => [__w.x - 0.3, __w.y + 0.3, __w.z || 0]';
  for (let k = 0; k < 10; k++) {
    if (k === 2) await pg.evaluate(() => { __ow.game.player.y = Math.max(0.6, __w.y - 2.5); });
    await snap(`ウォーカー ${k < 2 ? '自機 上' : '下へ移した後'} ${k * 4}t`, WV, 9);
    await pg.evaluate(() => __step(4, () => { const g = __ow.game; g.player.x = __w.x - 3; g.ebullets.length = 0; return {}; }));
  }
  await pg.evaluate(() => {
    __ow.startGame('practice', 3, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    const fh = () => g.enemies.find((q) => q.type === 'stonehead' && !q.dead && q.anchor !== 'c' && q.x > g.camX + 16 && q.x < g.camX + 26);
    let hd = null; for (let i = 0; i < 12000 && !(hd = fh()); i++) __run(1, { my: 0.1 }); window.__h = hd; const p = g.player;
    p.x = hd.x - 4.6; p.y = hd.y + 6; __step(40, () => { p.x = hd.x - 4.6; g.ebullets.length = 0; return {}; });
  });
  const HV = '() => [__h.x - 0.6, __h.y + 1.0, __h.z || 0]';
  for (let k = 0; k < 10; k++) {
    if (k === 2) await pg.evaluate(() => { __ow.game.player.y = Math.max(0.8, __h.y - 3); });
    await snap(`石像 ${k < 2 ? '自機 上' : '下へ移した後'} ${k * 4}t`, HV, 8);
    await pg.evaluate(() => __step(4, () => { const g = __ow.game; g.player.x = __h.x - 4.6; g.ebullets.length = 0; return {}; }));
  }
  await save('motion3dz-visor.png'); log('visor');
  }

  if (want('found')) {
  // G. 3D のピコがカプセルを見る・見つけた瞬間の見開き: ピコの右上 → 右下にカプセルを置く（2 tick ごと）
  await pg.evaluate(() => { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; g.debugFullPower(); __ow.paused = true; const clr = () => { g.enemies.length = 0; g.ebullets.length = 0; g.capsules.length = 0; return {}; }; __run(160, clr); __step(60, () => (clr(), { mx: 1 })); __step(40, clr); });
  await pg.evaluate(() => __newSheet(10, 2, 192, 108));
  const OP = '() => { const o = __ow.game.optionPos(0); return [o.x, o.y, o.z || 0]; }';
  for (const [dy, lab] of [[2, '右上'], [-2, '右下']]) {
    await pg.evaluate(() => { __ow.game.capsules.length = 0; __step(30, () => { const g = __ow.game; g.enemies.length = 0; g.ebullets.length = 0; return {}; }); });
    await snap(`${lab} 前`, OP, 12);
    await pg.evaluate((dy) => { const g = __ow.game, o = g.optionPos(0); g.dropCapsule(o.x + 3, o.y + dy, 0); }, dy);
    for (let k = 0; k < 9; k++) { await pg.evaluate(() => __step(2, () => { const g = __ow.game; g.enemies.length = 0; g.ebullets.length = 0; return {}; })); const b = await pg.evaluate(() => { const s = __ow.renderer.picoGz?.[0]?.fs; return s === undefined ? 1 : 1 + (s < 0.06 ? 0.25 * s / 0.06 : Math.max(0, 0.25 * (1 - (s - 0.06) / 0.4))); }); await snap(`${lab} +${(k + 1) * 2}t ×${b.toFixed(2)}`, OP, 12); }
  }
  await save('motion3dz-found.png'); log('found');
  }

  if (want('tilt')) {
  // H. 中型以上ののけぞり（shared/react.js FLINCH.tilt、部品をまとめて傾ける）: 正面の弾が当たった瞬間から 1 tick ごと
  await pg.evaluate(() => __newSheet(8, 1, 192, 108));
  const found = await pg.evaluate(() => {
    for (const st of [1, 2, 3, 4, 5, 6, 7]) {
      __ow.startGame('practice', st, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
      const fnd = () => g.enemies.find((e) => !e.dead && !e.boss && e.r >= 0.7 && e.hp >= 2 && !e.anchor && e.x > g.camX + 10 && e.x < g.camX + 26 && e.y > 3 && e.y < 15 && e.type !== 'tentacle' && e.type !== 'rock');
      let e = null; for (let i = 0; i < 20000 && !(e = fnd()); i++) __run(1, { my: 0.05 });
      if (!e) continue;
      __step(2); window.__te = e; window.__t0 = [e.x, e.y]; e.hitVx = 0.5; e.hitVy = 0; g.damage(e, 1, 0, e.x, e.y, e.z); e.hp = Math.max(e.hp, 2); return e.type;
    }
    return null;
  });
  if (found) {
    const TE = '() => [__t0[0], __t0[1], __te.z || 0]';
    for (let k = 0; k < 8; k++) { await pg.evaluate(() => { const e = __te; e.x = e.px = __t0[0]; e.y = e.py = __t0[1]; e.vx = 0; e.vy = 0; __ow.game.ebullets.length = 0; }); await snap(`${found} +${k}t`, TE, 7); await pg.evaluate(() => __step(1, {}, () => { const e = __te; e.x = e.px = __t0[0]; e.y = e.py = __t0[1]; e.vx = 0; e.vy = 0; })); }
    await save('motion3dz-tilt.png'); log('tilt ' + found);
  }
  }

  if (want('sway')) {
  // I. 揺れ物（shared/sway.js tipSway）: 1 段目 ピコの光の尾（上へ 20 tick 動いて止める、3 tick ごと）、2 段目 5 面の触手の先（4 tick ごと）
  await pg.evaluate(() => __newSheet(8, 2, 192, 108));
  await pg.evaluate(() => { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; g.debugFullPower(); __ow.paused = true; const clr = () => { g.enemies.length = 0; g.ebullets.length = 0; return {}; }; __run(160, clr); __step(60, () => (clr(), { mx: 1 })); g.player.y = 6; __step(40, clr); });
  const OPS = '() => { const o = __ow.game.optionPos(0); return [o.x - 0.8, o.y, o.z || 0]; }';
  // ピコは自機の通った跡を遅れて追うので、自機を 24 tick 上へ動かしてからピコが動き出す所を撮る
  await pg.evaluate(() => __step(12, () => { const g = __ow.game; g.enemies.length = 0; g.ebullets.length = 0; return { my: 1 }; }));
  for (let k = 0; k < 8; k++) { await snap(`ピコの尾 ${k < 4 ? '上へ' : '止めた後'} +${k * 4}t`, OPS, 10); await pg.evaluate((k) => __step(4, () => { const g = __ow.game; g.enemies.length = 0; g.ebullets.length = 0; return k < 3 ? { my: 1 } : {}; }), k); }
  const ok = await pg.evaluate(() => { __ow.startGame('practice', 5, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; const ft = () => g.enemies.find((e) => e.type === 'tentacle' && !e.dead && e.x > g.camX + 12 && e.x < g.camX + 24); let t = null; for (let i = 0; i < 20000 && !(t = ft()); i++) __run(1, { my: 0.05 }); if (!t) return false; window.__tt = t; __step(20, () => { g.ebullets.length = 0; return {}; }); return true; });
  if (ok) { const TT = '() => [__tt.x, __tt.y, __tt.z || 0]'; for (let k = 0; k < 8; k++) { await snap(`触手の先 +${k * 4}t`, TT, 5); await pg.evaluate(() => __step(4, () => { __ow.game.ebullets.length = 0; return {}; })); } }
  await save('motion3dz-sway.png'); log('sway');
  }

  if (want('idle')) {
  // J. 3D の自機の待機（浮遊・翼の揺れ・周りを見る）: 止めた自機の右上に敵を 1 機止めて、0.2 秒ごと 16 コマ
  await pg.evaluate(() => __newSheet(8, 2, 192, 108));
  await pg.evaluate(() => { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; const p = g.player; __run(200, () => { g.ebullets.length = 0; return {}; }); p.y = 6;
    const e = g.enemies.find((q) => !q.dead && !q.boss && !q.anchor); window.__pin = () => { g.ebullets.length = 0; for (const q of g.enemies) if (q !== e) q.dead = true; if (e) { e.x = e.px = p.x + 6; e.y = e.py = p.y + 4; e.vx = 0; e.vy = 0; e.hp = 99; } return {}; };
    __step(60, __pin); const R = __ow.renderer; for (let i = 0; i < 600; i++) { __step(1, __pin); const id = R.idleSt; if (id && id.glT >= 0) break; } });
  const PL = '() => { const p = __ow.game.player; return [p.x, p.y, p.z || 0]; }';
  for (let k = 0; k < 16; k++) { const lab = await pg.evaluate(() => { const id = __ow.renderer.idleSt; return id && id.glT >= 0 ? '見る' : ''; }); await snap(`待機 +${(k * 0.2).toFixed(1)}秒 ${lab}`, PL, 6); await pg.evaluate(() => __step(12, __pin)); }
  await save('motion3dz-idle.png'); log('idle');
  }

  if (want('wait')) {
  // R. 3D の「待つ」（shared/crowd.js brakePose）: 1 段目 = 前の機に追いつきそうで待つ（機首を上げ、翼の先から空気の筋・噴射を絞る）、2 段目 = 同じ場面で絞らない場合。3 tick ごと
  await pg.evaluate(() => __newSheet(6, 2, 320, 180));
  const ok = await pg.evaluate(async () => { const { WAIT } = await import('/shared/crowd.js'); window.__W = WAIT; __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    let e = null; for (let i = 0; i < 30000 && !e; i++) { __step(1, { my: Math.sin(i / 50) * 0.5 }); e = g.enemies.find((q) => q.type === 'dart' && !q.dead && q._v3 && q._v3.wait > 0.6 && q.x > g.camX + 4 && q.x < g.camX + 28); }
    window.__we = e; return !!e; });
  if (ok) { const WE = '() => [__we.x - 0.4, __we.y, __we.z || 0]';
    for (let k = 0; k < 6; k++) { const w = await pg.evaluate(() => __we._v3.wait); await snap(`待つ w=${w.toFixed(2)} +${k * 3}t`, WE, 12);
      await pg.evaluate(() => { window.__kr = [__W.rate, __W.types]; __W.rate = 1e9; __W.types = {}; window.__kw = __ow.game.enemies.map((q) => [q, q._v3 && q._v3.wait]); for (const q of __ow.game.enemies) if (q._v3) q._v3.wait = 0; });   // 描画は separate を通らないので全機の wait を 0 にして比べる
      await snap(`絞らない +${k * 3}t`, WE, 12);
      await pg.evaluate(() => { [__W.rate, __W.types] = __kr; for (const [q, w] of __kw) if (q._v3) q._v3.wait = w; __step(3, { my: 0 }); }); }
    await save('motion3dz-wait.png'); log('wait'); }
  }

  if (want('roll')) {
  // N. 3D の面クリアの回転（ため 28〜40t → 回転 40〜100t → 余韻 100〜114t、shared/sway.js rollPhases）: 7 tick ごと 12 コマ、縦は最初のコマに固定（沈み・浮きが見える）
  await pg.evaluate(() => __newSheet(4, 3, 384, 216));
  const ok = await pg.evaluate(() => { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    g.debugSkipToBoss(); for (let i = 0; i < 4000 && !g.boss; i++) __run(1); __run(200); g.debugKillBoss();
    for (let i = 0; i < 4000 && g.state !== 'stageclear'; i++) __run(1); if (g.state !== 'stageclear') return false;
    while (g.clearTimer < 27) __run(1); __step(1); window.__ry = g.player.y; return true; });
  if (ok) { const RW = '() => [__ow.game.player.x, __ry, __ow.game.player.z || 0]';
    for (let k = 0; k < 12; k++) { const lab = await pg.evaluate(() => { const c = __ow.game.clearTimer; return `${c}t ${c < 40 ? 'ため' : c < 100 ? '回転' : c < 114 ? '余韻' : ''}`; }); await snap(lab, RW, 7); await pg.evaluate(() => __step(7)); }
    await save('motion3dz-roll.png'); }
  }

  if (want('turnfeet')) {
  // O. 3D の振り向きを足元へ寄せて（14 倍）3 tick ごと: 接地した足は地面に残り、1 本ずつ踏み替える（shared/gait.js）
  await pg.evaluate(() => __newSheet(4, 3, 384, 216));
  const ok = await pg.evaluate(() => { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    const ft = () => g.enemies.find((q) => q.type === 'walker' && !q.dead && q.anchor === 'f' && q.jump === 0 && q.crouch === 0 && q.y > 2.6 && Math.abs(q.z || 0) < 1 && q.vx < -0.05 && q.x > g.camX + 12 && q.x < g.camX + 22);
    let w = null; for (let n = 0; n < 30000 && !(w = ft()); n++) __run(1, { my: 0.1 }); if (!w) return false; window.__tw = w; __step(6, { my: 0.1 }); g.player.x = w.x + 5;
    for (let i = 0; i < 40 && w.vx < -0.012; i++) __step(1, () => { g.ebullets.length = 0; g.player.x = Math.max(g.player.x, w.x + 3); return {}; }); window.__tx = w.x; window.__ty = w.y; return true; });
  if (ok) { const TW = '() => [__tx, __ty - 0.55, __tw.z || 0]';
    for (let k = 0; k < 12; k++) { await snap(`振り向き +${k * 3}t`, TW, 13); await pg.evaluate(() => __step(3, () => { const g = __ow.game; g.ebullets.length = 0; g.player.x = Math.max(g.player.x, __tw.x + 3); return {}; })); }
    await save('motion3dz-turnfeet.png'); }
  }

  if (want('heft')) {
  // P. 3D の機首の上下と押される動き（shared/sway.js shipHeft・shipKick）: 1 段目 前へ 12 tick 押して離す、2 段目 スピードアップを取った瞬間から、3 段目 シールドで弾を受けた瞬間から（2 tick ごと）。カメラはルールの位置に固定
  await pg.evaluate(() => __newSheet(6, 3, 320, 180));
  await pg.evaluate(() => { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    window.__clr = (inp) => () => { g.enemies.length = 0; g.ebullets.length = 0; return inp; }; __step(150, __clr({})); g.player.y = 9; g.player.x = g.camX + 6; __step(40, __clr({})); });
  const PW = '() => { const p = __ow.game.player; return [p.x, p.y, p.z || 0]; }';
  for (let k = 0; k < 6; k++) { await snap(`${k < 3 ? '前' : '離す'} ${k * 4}t`, PW, 9); await pg.evaluate((k) => __step(4, __clr(k < 3 ? { mx: 1 } : {})), k); }
  await pg.evaluate(() => __step(60, __clr({})));
  for (const [ev, lab] of [[{ t: 'powerup', item: 'SPEED' }, 'スピード'], [{ t: 'shieldhit', left: 3 }, 'シールド']]) {
    await snap(`${lab} 前`, PW, 9); await pg.evaluate((ev) => __ow.handleEvents([ev]), ev);
    for (let k = 1; k < 6; k++) { await pg.evaluate(() => __step(2, __clr({}))); await snap(`${lab} +${k * 2}t`, PW, 9); }
    await pg.evaluate(() => __step(60, __clr({})));
  }
  await save('motion3dz-heft.png');
  }

  if (want('jog')) {
  // Q. 3D のウォーカーの小走り（shared/gait.js DUTY 0.42: 両足が浮く瞬間がある）: 2 tick ごと 12 コマ、体に合わせて寄せる
  await pg.evaluate(() => __newSheet(4, 3, 384, 216));
  const ok = await pg.evaluate(() => { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    const ft = () => g.enemies.find((q) => q.type === 'walker' && !q.dead && q.anchor === 'f' && q.jump === 0 && q.crouch === 0 && (q.land || 0) === 0 && q.y > 2.6 && Math.abs(q.z || 0) < 1 && Math.abs(q.vx) > 0.05 && q.x > g.camX + 12 && q.x < g.camX + 22 && (q.t + q.id * 7) % 150 < 100);
    let w = null; for (let n = 0; n < 30000 && !(w = ft()); n++) __run(1, { my: 0.1 }); if (!w) return false; window.__jg = w; __step(2, { my: 0.1 }); return true; });
  if (ok) { const JG = '() => [__jg.x, __jg.y - 0.3, __jg.z || 0]';
    for (let k = 0; k < 12; k++) { await snap(`小走り +${k * 2}t`, JG, 10); await pg.evaluate(() => __step(2, () => { __ow.game.ebullets.length = 0; return { my: 0.1 }; })); }
    await save('motion3dz-jog.png'); }
  }

  if (want('swoop')) {
  // R. 3D の引き返す編隊の帰り（帰る高さ・速さを 1 機ずつずらす＋見た目の押し離し shared/crowd.js）: 5 tick ごと 8 コマ、編隊の真ん中に寄せる
  await pg.evaluate(() => __newSheet(4, 2, 384, 216));
  const ok = await pg.evaluate(() => { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; g.player.y = 9;
    const f = () => { const ds = g.enemies.filter((e) => e.type === 'dart' && e.pat === 'swoop' && e.phase === 2 && !e.dead); return ds.length >= 3 ? ds : null; };
    let ds = null; for (let i = 0; i < 20000 && !(ds = f()); i++) __run(1, { my: (9 - g.player.y) * 0.3 }); if (!ds) return false; window.__ds = ds; __step(1, { my: 0 }); return true; });
  if (ok) { const DS = '() => { const d = __ds.filter((e) => !e.dead); return [d.reduce((a, e) => a + e.x, 0) / d.length, d.reduce((a, e) => a + e.y, 0) / d.length, 0]; }';
    for (let k = 0; k < 8; k++) { await snap(`帰り +${k * 5}t`, DS, 3.2); await pg.evaluate(() => __step(5, () => { const g = __ow.game; g.ebullets.length = 0; return { my: (9 - g.player.y) * 0.3 }; })); }
    await save('motion3dz-swoop.png'); }
  }

  if (want('takeoff')) {
  // L. 3D の跳ぶ瞬間（1 tick ごと）: 蹴り出しの最初の 2 tick は足を地面に残す（shared/gait.js TAKEOFF_HOLD）
  await pg.evaluate(() => __newSheet(5, 2, 384, 216));
  const ok = await pg.evaluate(() => { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    const ft = () => g.enemies.find((q) => q.type === 'walker' && !q.dead && q.anchor === 'f' && q.crouch === 5 && q.y > 2.6 && Math.abs(q.z || 0) < 1 && q.x > g.camX + 14 && q.x < g.camX + 24 && Math.abs(q.y - g.player.y) > 3);
    let w = null; for (let n = 0; n < 30000 && !(w = ft()); n++) __run(1, { my: 0.1 }); if (!w) return false; window.__jw = w; window.__jy = w.y; __step(1, { my: 0.1 }); return true; });
  if (ok) { const JW = '() => [__jw.x, __jy + 0.1, __jw.z || 0]';
    for (let k = 0; k < 10; k++) { const lab = await pg.evaluate(() => { const w = __jw; return w.crouch > 0 ? 'ため' : w.jump > 0 ? '跳ぶ' + w.jump : ''; }); await snap(lab, JW, 9); await pg.evaluate(() => __step(1, () => { __ow.game.ebullets.length = 0; return { my: 0.1 }; })); }
    await save('motion3dz-takeoff.png'); }
  }

  if (want('stop')) {
  // M. 3D のウォーカーが止まる→切り返す（4 tick ごと）: 胴の前のめりが戻り、止まると反対へ揺れ返す（shared/sway.js walkerSway）
  await pg.evaluate(() => __newSheet(4, 3, 384, 216));
  const ok = await pg.evaluate(() => { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    const ft = () => g.enemies.find((q) => q.type === 'walker' && !q.dead && q.anchor === 'f' && q.jump === 0 && q.crouch === 0 && q.y > 2.6 && Math.abs(q.z || 0) < 1 && q.vx < -0.05 && q.x > g.camX + 12 && q.x < g.camX + 22);
    let w = null; for (let n = 0; n < 30000 && !(w = ft()); n++) __run(1, { my: 0.1 }); if (!w) return false; window.__sw = w; __step(10, { my: 0.1 }); g.player.x = w.x + 5; return true; });
  if (ok) { const SW = '() => [__sw.x, __sw.y + 0.1, __sw.z || 0]';
    for (let k = 0; k < 12; k++) { const lab = await pg.evaluate(() => `${(__sw.vx * 60).toFixed(1)}/秒`); await snap(`${k * 4}t 速さ ${lab}`, SW, 9); await pg.evaluate(() => __step(4, () => { const g = __ow.game; g.ebullets.length = 0; g.player.x = Math.max(g.player.x, __sw.x + 3); return {}; })); }
    await save('motion3dz-stop.png'); }
  }

  if (want('mood')) {
  // N. 3D のウォーカーの気持ち（shared/mood.js、2D と同じ式）: 1 段目 ふだん、2 段目 ため（いきり: 乗り出す・バイザーが強く光る）、3 段目 撃たれた直後から（おびえ: 腰を落とす・反る・震える）
  await pg.evaluate(() => __newSheet(4, 3, 384, 216));
  const ok = await pg.evaluate(() => { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    const ft = (c) => g.enemies.find((q) => q.type === 'walker' && !q.dead && q.anchor === 'f' && q.y > 2.6 && Math.abs(q.z || 0) < 1 && q.x > g.camX + 10 && q.x < g.camX + 22 && c(q));
    let w = null; for (let n = 0; n < 30000 && !(w = ft((q) => q.jump === 0 && !(q.crouch > 0) && q.hp === 2)); n++) __run(1, { my: 0.1 }); if (!w) return false; window.__mw = w; g.player.x = w.x - 14; return true; });
  if (ok) { const MW = '() => [__mw.x, __mw.y + 0.1, __mw.z || 0]', keep = '() => { const g = __ow.game; g.ebullets.length = 0; g.player.x = __mw.x - 14; }';
    await pg.evaluate(() => __step(12, {}));
    for (let k = 0; k < 4; k++) { await snap(`ふだん +${k * 3}t`, MW, 6); await pg.evaluate(() => __step(3, () => { const g = __ow.game; g.ebullets.length = 0; g.player.x = __mw.x - 14; return {}; })); }
    const ok2 = await pg.evaluate(() => { const g = __ow.game; for (let n = 0; n < 3000 && !(__mw.crouch === 11); n++) { __step(1, {}); g.ebullets.length = 0; g.player.x = __mw.x + 4 * (__mw.vx >= 0 ? 1 : -1); if (__mw.dead) return false; } return __mw.crouch === 11; });
    if (ok2) for (let k = 0; k < 4; k++) { await snap(`ため +${k * 3}t`, MW, 6); await pg.evaluate(() => __step(3, () => { __ow.game.ebullets.length = 0; return {}; })); }
    await pg.evaluate(() => { const g = __ow.game; for (let n = 0; n < 600 && (__mw.jump > 0 || __mw.crouch > 0); n++) __step(1, {}); __step(30, () => { g.ebullets.length = 0; g.player.x = __mw.x - 14; return {}; }); __mw.hitVx = 0.5; __mw.hitVy = 0; g.damage(__mw, 1, 0, __mw.x, __mw.y, __mw.z); __mw.hp = Math.max(1, __mw.hp); });
    for (let k = 0; k < 4; k++) { await pg.evaluate((k) => __step(k === 0 ? 2 : 5, () => { __ow.game.ebullets.length = 0; return {}; }), k); await snap(`撃たれた +${k === 0 ? 2 : 2 + k * 5}t`, MW, 6); }
    await save('motion3dz-mood.png'); }
  }

  if (want('crumble')) {
  // O. 3D の撃破の崩れ（shared/react.js crumble）: 中型以上を右向きの弾で倒した瞬間から 1 tick ごと。弾の向きへ押され・傾き・縮んで 5 フレームで消える。
  // （爆発を止めた 2 段目も試したが、前の場面の火・輪が残って比べにならないので 1 段だけ）
  await pg.evaluate(() => __newSheet(6, 1, 256, 144));
  for (const nofx of [false]) {
    const ok = await pg.evaluate((nofx) => { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
      const ft = () => g.enemies.find((q) => q.type === 'walker' && !q.dead && q.anchor === 'f' && q.jump === 0 && q.y > 2.6 && Math.abs(q.z || 0) < 1 && q.x > g.camX + 10 && q.x < g.camX + 22);
      let w = null; for (let n = 0; n < 30000 && !(w = ft()); n++) __run(1, { my: 0.1 }); if (!w) return false; __step(6, {});
      window.__cw = { x: w.x, y: w.y, z: w.z || 0 }; const R = __ow.renderer;
      if (nofx) { const P = Object.getPrototypeOf(R).fxEvent; R.fxEvent = function (ev, gg) { if (ev.t !== 'explode') P.call(this, ev, gg); }; }
      w.hitVx = 0.5; w.hitVy = 0; g.kill(w); return true; }, nofx);
    if (!ok) continue;
    const CW = '() => [__cw.x, __cw.y + 0.1, __cw.z]';
    for (let k = 0; k < 6; k++) { await snap(`${nofx ? '爆発なし' : 'ふつう'} +${k}t`, CW, 10); await pg.evaluate(() => __step(1, {})); }
    await pg.evaluate(() => { delete __ow.renderer.fxEvent; });
  }
  await save('motion3dz-crumble.png');
  }

  if (want('crumblevis')) {
  // P. 3D の崩れが爆発の光の下でどれだけ見えているか（2D の motion-crumble-visible と同じ計り方）: ウォーカーを倒した後の 1〜5 フレームで、
  // 「崩れあり」と「同じ瞬間を崩れなしで描いたもの」の差の画素を、倒す前のウォーカーの見える画素（いる／いないの差）と比べる。寄せた画面（zoom 6）で数える
  const res = await pg.evaluate(() => { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; const R = __ow.renderer;
    const ft = () => g.enemies.find((q) => q.type === 'walker' && !q.dead && q.anchor === 'f' && q.jump === 0 && q.y > 2.6 && Math.abs(q.z || 0) < 1 && q.x > g.camX + 10 && q.x < g.camX + 22);
    let w = null; for (let n = 0; n < 30000 && !(w = ft()); n++) __run(1, { my: 0.1 }); if (!w) return null; __step(6, {});
    const X = w.x, Y = w.y + 0.1, Z = w.z || 0, cv = R.renderer.domElement, tmp = document.createElement('canvas'); tmp.width = cv.width; tmp.height = cv.height; const tx = tmp.getContext('2d', { willReadFrequently: true });
    const shot = () => { __zoomTo(X, Y, Z, 6); R.render(g, 1, __t); tx.drawImage(cv, 0, 0); const d = tx.getImageData(0, 0, tmp.width, tmp.height); __unzoom(); return d; };
    const diff = (a, b) => { let n = 0; for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 60) n++; return n; };
    const a0 = shot(); w.dead = true; const b0 = shot(); w.dead = false; const base = diff(a0, b0);
    w.hitVx = 0.5; w.hitVy = 0; g.kill(w); const rows = [];
    for (let k = 1; k <= 5; k++) { __step(1, {}); const a = shot(); const W = R.wrecks; R.wrecks = []; const b = shot(); R.wrecks = W; rows.push(+(diff(a, b) / (base || 1)).toFixed(3)); }
    return { basePixels: base, visibleRatioByFrame: rows }; });
  log('crumblevis ' + JSON.stringify(res)); if (res) fs.writeFileSync(path.join(OUT, 'crumble-visible-3d.json'), JSON.stringify(res, null, 1) + '\n');
  }

  if (want('jump')) {
  // K. 3D のウォーカーの着地（沈み込みは落ちる速さに比例、shared/sway.js landSquash）: 同じ場面を 2 回流し、1 回目で着地の tick を測って 2 回目は着地の 10 tick 前から 2 tick ごと 16 コマ
  await pg.evaluate(() => __newSheet(8, 2, 192, 108));
  const plan = await pg.evaluate(() => { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    const ft = () => g.enemies.find((q) => q.type === 'walker' && !q.dead && q.anchor === 'f' && q.crouch > 0 && q.y > 2.6 && Math.abs(q.z || 0) < 1 && q.x > g.camX + 10 && q.x < g.camX + 22);
    let w = null, n = 0; for (; n < 30000 && !(w = ft()); n++) __run(1, { my: 0.1 }); if (!w) return null;
    let m = 0; for (; m < 600 && !(w.land === 12); m++) __run(1, { my: 0.1 }); return { id: w.id, n, m, vy: w.vyj }; });
  if (plan && plan.m < 600) {
    await pg.evaluate((P) => { __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; for (let i = 0; i < P.n + P.m - 10; i++) __run(1, { my: 0.1 }); window.__jw = g.enemies.find((q) => q.id === P.id); __step(1, { my: 0.1 }); }, plan);
    const JW = '() => [__jw.x, __jw.y + 0.6, __jw.z || 0]';
    for (let k = 0; k < 16; k++) { const lab = await pg.evaluate(() => { const w = __jw; return w.jump > 0 ? '空中' : w.land > 0 ? '着地' : ''; }); await snap(`${lab} ${k * 2 - 9 >= 0 ? '+' : ''}${k * 2 - 9}t`, JW, 4.5); await pg.evaluate(() => __step(2, () => { __ow.game.ebullets.length = 0; return { my: 0.1 }; })); }
    await save('motion3dz-jump.png'); log('jump ' + JSON.stringify(plan)); }
  }

  if (want('medium')) {
  // C. 面ごとの空気: 同じ爆発（中）を 1・4・6・7 面で、20 tick ごと
  await pg.evaluate(() => __newSheet(4, 4, 192, 108));
  for (const st of [1, 4, 6, 7]) {
    await pg.evaluate((st) => { __ow.startGame('practice', st, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; __run(30); g.enemies.length = 0; __step(2, () => { g.enemies.length = 0; return {}; }); window.__ex = [g.camX + 20, 10, 0]; __ow.renderer.explode(__ex[0], __ex[1], 0, 'm', 'dart', undefined, 0, 0); }, st);
    for (let k = 0; k < 4; k++) { const nm = await pg.evaluate(() => __ow.renderer.med?.name || ''); await snap(`${st}面 ${nm} +${k * 20}t`, '() => __ex', 3); await pg.evaluate(() => __step(20, () => { __ow.game.enemies.length = 0; __ow.game.ebullets.length = 0; return {}; })); }
  }
  await save('motion3dz-medium.png'); log('medium');
  }

  if (want('walker')) {
  // D. ウォーカーの振り向き（足の踏み替え）: 左へ歩くウォーカーの右へ自機を置いて向きを変えさせる（3 tick ごと）
  const found = await pg.evaluate(() => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    const ft = () => g.enemies.find((q) => q.type === 'walker' && !q.dead && q.anchor === 'f' && q.jump === 0 && q.crouch === 0 && q.vx < -0.04 && q.x > g.camX + 8 && q.x < g.camX + 22);
    let w = null; for (let i = 0; i < 12000 && !(w = ft()); i++) __run(1, { my: 0.1 });
    if (!w) return false; window.__w = w; __step(6, () => { g.player.x = w.x - 6; return {}; }); g.player.x = w.x + 5; return true;
  });
  if (found) {
    await pg.evaluate(() => __newSheet(5, 2, 192, 108));
    const WK = "() => [__w.x, __w.y - 0.4, __w.z || 0]";
    for (let k = 0; k < 10; k++) { await snap(`振り向き +${k * 3}t`, WK, 9); await pg.evaluate(() => __step(3, () => { const g = __ow.game; g.player.x = Math.max(g.player.x, __w.x + 3); return {}; })); }
    await save('motion3dz-walker.png'); log('walker');
  }
  }
  console.log(errs.join(';') || 'no errors'); await b.close();
})();
