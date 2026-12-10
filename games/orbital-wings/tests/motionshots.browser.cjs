// 「動き」の根拠の連続コマ（2D）: 歩く敵の 1 歩・跳ぶ〜着地、自機の傾き、面クリアの回転、ピコの表情
// 使い方: （リポジトリのルートでビルド後）node tests/motionshots.browser.cjs <出力フォルダ>
const { chromium } = require('playwright'); const route = require('./serve.cjs'); const fs = require('fs'); const path = require('path');
const OUT = process.argv[2] || '.';
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }); await route(ctx, path.join(__dirname, '../../../dist'));
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto('https://ow.test/2d/'); await pg.waitForFunction(() => typeof __ow === 'object'); await pg.waitForTimeout(800); await pg.mouse.click(640, 360);
  await pg.waitForFunction(() => __ow.screen === 'title' && __ow.demo); await pg.waitForTimeout(800);
  await pg.evaluate(async () => {
    const { VIEW_H } = await import('/shared/config.js');
    // 盤面の (wx, wy) を中心に幅 w 単位を切り抜いて、シートの 1 コマに描く
    window.__sheet = (cols, rows, cell = 220) => { const c = document.createElement('canvas'); c.width = cols * cell; c.height = rows * (cell + 26); const x = c.getContext('2d'); x.fillStyle = '#111'; x.fillRect(0, 0, c.width, c.height); return { c, x, cell, n: 0, cols }; };
    window.__snap = (sh, label, wx, wy, w, now) => {
      const R = __ow.renderer, g = __ow.game; R.render(g, 1, now ?? (R.lastNow + 1 / 60));
      const S = R.S, px = (wx - R.cam) * S, py = (VIEW_H - wy) * S, half = w * S / 2;
      const i = sh.n++, cx = (i % sh.cols) * sh.cell, cy = Math.floor(i / sh.cols) * (sh.cell + 26);
      sh.x.drawImage(R.canvas, px - half, py - half, half * 2, half * 2, cx, cy, sh.cell, sh.cell);
      sh.x.fillStyle = '#fff'; sh.x.font = '15px sans-serif'; sh.x.fillText(label, cx + 6, cy + sh.cell + 18);
    };
    // 1 tick ごとに描画も進める（ばね・待機など、描画の時間で動くものを撮る時）
    window.__runR = (n, inp = {}) => { const g = __ow.game, R = __ow.renderer; for (let i = 0; i < n; i++) { g.tick(typeof inp === 'function' ? inp(i) : inp); __ow.handleEvents(g.drainEvents()); R.render(g, 1, R.lastNow + 1 / 60); } };
    window.__run = (n, inp = {}) => { const g = __ow.game; for (let i = 0; i < n; i++) { g.tick(typeof inp === 'function' ? inp(i) : inp); __ow.handleEvents(g.drainEvents()); } };
  });
  const save = async (name, js) => { if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) return; const url = await pg.evaluate(js); fs.writeFileSync(path.join(OUT, name), Buffer.from(url.split(',')[1], 'base64')); console.log('wrote', name); };

  // A. 歩く敵の 1 歩（3 tick ごと 10 コマ）と、跳ぶ〜着地（4 tick ごと 10 コマ）
  await save('motion-walker.png', async () => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    const find = () => g.enemies.find((e) => e.type === 'walker' && !e.dead && e.anchor === 'f' && e.x > g.camX + 6 && e.x < g.camX + 26);
    let e = null; for (let i = 0; i < 9000 && !(e = find()); i++) __run(1, { my: 0.2 });
    const sh = __sheet(10, 3, 200);
    // 歩き: 跳ぶ直前でない時から
    for (let i = 0; i < 400 && (e.crouch > 0 || e.jump > 0 || e.land > 0 || Math.abs(e.vx) < 0.04); i++) __run(1);
    for (let k = 0; k < 10; k++) { __snap(sh, `歩き +${k * 2}t`, e.x, e.y - 0.1, 3.2); __runR(2); }
    const fc = () => g.enemies.find((q) => q.type === 'walker' && !q.dead && q.anchor === 'f' && q.crouch === 11 && q.y > 2.6 && q.x > g.camX + 5 && q.x < g.camX + 27);
    let j = null; for (let i = 0; i < 9000 && !(j = fc()); i++) __run(1, { my: 0.2 });
    const cy = j.y + 1.0;
    for (let k = 0; k < 10; k++) { __snap(sh, `${j.crouch > 0 ? 'ため' : j.jump > 0 ? '空中' : j.land > 0 ? '着地' : '歩き'} +${k * 8}t`, j.x, cy, 4.6); __runR(8); }
    // 振り向き: 左へ歩いているウォーカーの右側へ自機を移して、向きを変えさせる（3 tick ごと）
    const ft = () => g.enemies.find((q) => q.type === 'walker' && !q.dead && q.anchor === 'f' && q.jump === 0 && q.crouch === 0 && q.y > 2.6 && q.vx < -0.04 && q.x > g.camX + 8 && q.x < g.camX + 20);
    let tq = null; for (let i = 0; i < 12000 && !(tq = ft()); i++) __run(1, { my: 0.1 });
    if (tq) { g.player.x = tq.x + 5; for (let i = 0; i < 60 && tq.vx < -0.008; i++) __run(1, () => { g.player.x = Math.max(g.player.x, tq.x + 3); return {}; }); const cy2 = tq.y - 0.1; for (let k = 0; k < 10; k++) { __snap(sh, `振り向き +${k * 3}t`, tq.x, cy2, 3.4); __runR(3, () => { g.player.x = Math.max(g.player.x, tq.x + 3); return {}; }); } }
    return sh.c.toDataURL();
  });
  // A2. 着地の比べ撮り: 平らな所の着地と段差を落ちた着地（沈み込みは落ちる速さに比例、shared/sway.js landSquash）を、着地の 2 tick 前から 2 tick ごとに並べる
  await save('motion-land-compare.png', async () => {
    const hits = [];
    for (let st = 1; st <= 7 && hits.length < 400; st++) { __ow.startGame('practice', st, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; const V = new Map();
      for (let n = 0; n < 60 * 120 && !g.boss; n++) { __run(1, { my: Math.sin(n / 50) * 0.5 });
        for (const e of g.enemies) { if (e.type !== 'walker' || e.dead || e.anchor !== 'f') continue; if (e.jump > 0) V.set(e.id, Math.abs(e.vyj || 0) * 60); else if (e.land === 12 && V.has(e.id)) { const ok = e.x > g.camX + 5 && e.x < g.camX + 27; if (ok) hits.push({ st, n, id: e.id, v: V.get(e.id), y: e.y }); V.delete(e.id); } } } }
    hits.sort((a, b) => a.v - b.v); const flat = hits.find((h) => h.v > 8.5 && h.v < 9.5) || hits[Math.floor(hits.length / 2)], drop = hits[hits.length - 1];
    const rows = [[flat, `平ら ${flat.v.toFixed(0)}/秒`], [drop, `段差 ${drop.v.toFixed(0)}/秒`]]; const sh = __sheet(10, 2, 170);
    for (const [h, name] of rows) { __ow.startGame('practice', h.st, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
      for (let n = 0; n < h.n - 30; n++) __run(1, { my: Math.sin(n / 50) * 0.5 }); const e = g.enemies.find((q) => q.id === h.id);
      for (let n = h.n - 30; n < h.n - 3; n++) __runR(1, { my: Math.sin(n / 50) * 0.5 });
      const gy = h.y; let nn = h.n - 3;
      for (let k = 0; k < 10; k++) { __snap(sh, `${name} ${e.jump > 0 ? '空中' : e.land > 0 ? '着地' + (13 - e.land) : ''}`, e.x, gy + 0.1, 2.4); for (let q = 0; q < 2; q++, nn++) __runR(1, { my: Math.sin(nn / 50) * 0.5 }); } }
    window.__landInfo = { n: hits.length, flat: +flat.v.toFixed(1), drop: +drop.v.toFixed(1) };
    return sh.c.toDataURL();
  });
  console.log('land', JSON.stringify(await pg.evaluate(() => window.__landInfo || null)));
  // A3. 跳ぶ瞬間（1 tick ごと）: 蹴り出しの最初の 2 tick は足を地面に残し、体だけが先に上がる（shared/gait.js TAKEOFF_HOLD）
  await save('motion-takeoff.png', async () => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    const fc = () => g.enemies.find((q) => q.type === 'walker' && !q.dead && q.anchor === 'f' && q.crouch === 4 && q.y > 2.6 && q.x > g.camX + 5 && q.x < g.camX + 27);
    let j = null; for (let i = 0; i < 9000 && !(j = fc()); i++) __runR(1, { my: 0.2 });
    const sh = __sheet(10, 1, 170), cy = j.y + 0.2, cx = j.x;
    for (let k = 0; k < 10; k++) { g.ebullets.length = 0; __snap(sh, `${j.crouch > 0 ? 'ため' : j.jump > 0 ? '跳ぶ' + j.jump : ''}`, cx, cy, 2.6); __runR(1, { my: 0.2 }); }
    return sh.c.toDataURL();
  });
  // A4. 止まる→切り返す（4 tick ごと）: 歩くウォーカーの後ろへ自機を回し、減速して止まる間の胴の前のめりの戻り・揺れ返し（shared/sway.js walkerSway）
  await save('motion-walker-stop.png', async () => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    const ft = () => g.enemies.find((q) => q.type === 'walker' && !q.dead && q.anchor === 'f' && q.jump === 0 && q.crouch === 0 && q.y > 2.6 && q.vx < -0.05 && q.x > g.camX + 8 && q.x < g.camX + 20);
    let w = null; for (let i = 0; i < 12000 && !(w = ft()); i++) __runR(1, { my: 0.1 }); if (!w) return null;
    const sh = __sheet(8, 2, 170); g.player.x = w.x + 5; const keep = () => { g.ebullets.length = 0; g.player.x = Math.max(g.player.x, w.x + 3); return {}; };
    for (let k = 0; k < 16; k++) { __snap(sh, `${k * 4}t 速さ ${(w.vx * 60).toFixed(1)}`, w.x, w.y - 0.1, 2.8); __runR(4, keep); }
    return sh.c.toDataURL();
  });
  // A5. 落ちた岩が床へ戻る時（shared/sway.js ROCK_IMPACT）: 1 段目 小さい岩、2 段目 大きい岩。床に着く 2 tick 前から 3 tick ごと（砂ぼこり・揺れが大きさで違う）
  await save('motion-rock-impact.png', async () => {
    // 1 回のゲームの中で、床に着く 4 tick 前の岩（下へ落ちていて床が近い）を見つけたら、そこから描画しながら 3 tick ごとに撮る（大きさごとに 1 回）
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; const sh = __sheet(8, 2, 190), hits = {};
    const near = () => g.enemies.find((e) => e.type === 'rock' && !e.dead && e.vy < 0 && e.t > 20 && !hits[e.big ? 'm' : 's'] && e.x > g.camX + 6 && e.x < g.camX + 26 && e.y + e.vy * 4 < g.floorAt(e.x) + e.r * 0.5 && e.y + e.vy * 3 >= g.floorAt(e.x) + e.r * 0.5 && !g.enemies.some((v) => v.type === 'vent' && Math.abs(v.x - e.x) < 3.5));   // 噴火口の近くは噴煙で見えないので外す
    for (let n = 0; n < 60 * 150 && !(hits.s && hits.m); n++) {
      const r = near(); if (r) { const sz = r.big ? 'm' : 's'; hits[sz] = 1; const cx = r.x, cy = g.floorAt(r.x) + 1.0;
        for (let k = 0; k < 8; k++) { __snap(sh, `${sz === 'm' ? '大きい岩' : '小さい岩'} ${k * 3 - 4 >= 0 ? '+' : ''}${k * 3 - 4}t`, cx, cy, 4.2); __runR(3, { my: 0.1 }); }
        if (sz === 'm' && sh.n === 8) { /* 大きい岩が先なら 1 段目に入る */ }
      } else __run(1, { my: Math.sin(n / 50) * 0.5 }); }
    window.__rockInfo = { s: !!hits.s, m: !!hits.m };
    return sh.c.toDataURL();
  });
  console.log('rock', JSON.stringify(await pg.evaluate(() => window.__rockInfo || null)));
  // A6. 粘体と小石（shared/sway.js blobJelly）: 1 段目 粘体（自機を上下させて向きを変えさせる。動く向きへ伸び、止まるとゆっくり揺れる）、2 段目 小石（硬く回るだけ）。4 tick ごと
  await save('motion-jelly.png', async () => {
    const sh = __sheet(10, 2, 170);
    for (const [st, type, lab] of [[6, 'blob', '粘体'], [3, 'pebble', '小石']]) {
      __ow.startGame('practice', st, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
      const ft = () => g.enemies.find((q) => q.type === type && !q.dead && !q.small && q.x > g.camX + 12 && q.x < g.camX + 24);
      let e = null; for (let i = 0; i < 30000 && !(e = ft()); i++) __run(1, { my: Math.sin(i / 50) * 0.5 }); if (!e) continue;
      __runR(4, {}); const py0 = g.player.y;
      for (let k = 0; k < 10; k++) { __snap(sh, `${lab} +${k * 4}t`, e.x, e.y, 3.2); __runR(4, (i) => { g.ebullets.length = 0; return { my: k < 4 ? 1 : 0 }; }); }
    }
    return sh.c.toDataURL();
  });
  // A7. 面クリアの回転を毎フレーム描いて（1 tick ごと）、炎の長さ・回る速さを記録する。シートは 4 tick ごと 16 コマ（腹の絵は 64〜76t）
  await save('motion-roll-frames.png', async () => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    g.debugSkipToBoss(); for (let i = 0; i < 4000 && !g.boss; i++) __run(1); __run(200); g.debugKillBoss();
    for (let i = 0; i < 4000 && g.state !== 'stageclear'; i++) __run(1);
    while (g.clearTimer < 36) __run(1);
    const sh = __sheet(8, 2, 170), p = g.player, y0 = p.y, R = __ow.renderer, rows = [];
    for (let t = 36; t <= 104; t++) { __runR(1); const st = R.pv; rows.push([g.clearTimer, +(st.flameL || 0).toFixed(3), +(st.rollRate || 0).toFixed(3)]);
      if ((g.clearTimer - 40) % 4 === 0 && sh.n < 16) __snap(sh, `${g.clearTimer}t 炎${(st.flameL || 0).toFixed(2)}`, p.x, y0, 3); }
    window.__rollRows = rows; return sh.c.toDataURL();
  });
  { const rows = await pg.evaluate(() => window.__rollRows || []); if (rows.length) fs.writeFileSync(path.join(OUT, 'roll-flame.json'), JSON.stringify(rows)); }
  // B. 自機の傾き: 上へ 14 tick 押して離す（2 tick ごと）
  await save('motion-ship-tilt.png', async () => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; __run(120);
    const sh = __sheet(10, 2, 160); const p = g.player;
    for (let k = 0; k < 10; k++) { __snap(sh, `${k < 6 ? '上' : '離す'} ${k * 3}t`, p.x, p.y, 3); __runR(3, k < 6 ? { my: 1 } : {}); }
    __runR(60); p.x = g.camX + 6;
    // 2 段目: 前へ 12 tick 押して離す（加減速で機首が上下する）。横の位置は自機に合わせて切り抜く
    for (let k = 0; k < 10; k++) { __snap(sh, `${k < 4 ? '前' : '離す'} ${k * 3}t`, p.x, p.y, 3); __runR(3, k < 4 ? { mx: 1 } : {}); }
    return sh.c.toDataURL();
  });
  // C. 面クリアの回転（6 tick ごと）
  await save('motion-ship-roll.png', async () => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    g.debugSkipToBoss(); for (let i = 0; i < 4000 && !g.boss; i++) __run(1); __run(200); g.debugKillBoss();
    for (let i = 0; i < 4000 && g.state !== 'stageclear'; i++) __run(1);
    while (g.clearTimer < 28) __run(1);
    // ため（28〜40）→ 回転（40〜100）→ 余韻（100〜114）を 7 tick ごと 13 コマ。縦の位置は最初のコマに固定して切り抜く（沈み・浮きが見える）
    const sh = __sheet(13, 1, 150); const p = g.player, y0 = p.y;
    for (let k = 0; k < 13; k++) { __snap(sh, `${g.clearTimer}t`, p.x, y0, 3); __run(7); }
    return sh.c.toDataURL();
  });
  // D. ピコの表情: ふつう・まばたき・撃つ・うれしい・びっくり
  await save('motion-pico.png', async () => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; g.debugFullPower(); __ow.paused = true;
    __run(160, (i) => ({ my: i < 80 ? 0.6 : -0.6 })); __run(40);
    const R = __ow.renderer, sh = __sheet(10, 3, 170), h = () => { const o = g.history[12] || [4, g.player.y]; return [g.camX + o[0], o[1]]; };
    let t0 = Math.ceil(R.lastNow * 0.31) / 0.31 + 0.2;
    // 描画を 1/60 秒ずつ進める（表情は描画の時間で移るので、飛ばさずに進める）
    let t = t0; const adv = (n) => { for (let k = 0; k < n; k++) { t += 1 / 60; R.render(g, 1, t); } };
    R.picoMood = null; adv(30); __snap(sh, 'ふつう', ...h(), 2.2, t);
    { const { blink } = await import('/shared/idle.js'); for (let k = 0; k < 900 && !blink(structuredClone(R.picoBl[0]), t + 1 / 60, 1); k++) adv(1); __snap(sh, 'まばたき', ...h(), 2.2, t + 1 / 60); t += 1 / 60; adv(30); }
    R.picoMood = { m: 'happy', k: 0.6, until: t + 0.9 }; adv(20); __snap(sh, 'うれしい（小）', ...h(), 2.2, t + 1 / 60); t += 1 / 60; adv(50);
    R.picoMood = { m: 'happy', k: 1, until: t + 0.9 }; adv(20); __snap(sh, 'うれしい（大）', ...h(), 2.2, t + 1 / 60); t += 1 / 60; adv(50);
    R.picoMood = { m: 'wow', k: 1, until: t + 0.7 }; adv(20); __snap(sh, 'びっくり', ...h(), 2.2, t + 1 / 60); t += 1 / 60; adv(60);
    // 移り変わり: うれしい（大）・びっくりを 3 フレームごと（出る → 残る → 戻る）
    for (const [m, nm, hold] of [['happy', 'うれしい', 0.9], ['wow', 'びっくり', 0.7]]) {
      R.picoMood = { m, k: 1, until: t + hold }; const t1 = t;
      for (let k = 0; k < 10; k++) { const fr = Math.round((t - t1) * 60); __snap(sh, `${nm} ${fr}f`, ...h(), 2.2, t + 1 / 60); t += 1 / 60; adv(k < 5 ? 2 : k === 5 ? Math.round((hold - 0.3) * 60) : 5); }
      R.picoMood = null; adv(40);
    }
    R.picoMood = null; for (let k = 0; k < 12; k++) { g.player.fireCd = 0; g.tick({ fire: true }); __ow.handleEvents(g.drainEvents()); t += 1 / 60; R.render(g, 1, t); } __snap(sh, '撃つ（細め）', ...h(), 2.2, t + 1 / 60);
    return sh.c.toDataURL();
  });
  // E. 自機の待機（止めて 0.5 秒ごと 12 コマ）: 浮遊と翼の揺れ
  await save('motion-ship-idle.png', async () => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; __run(200);
    const R = __ow.renderer, sh = __sheet(12, 1, 150), p = g.player; let t = R.lastNow;
    for (let i = 0; i < 60; i++) { __run(1); t += 1 / 60; R.render(g, 1, t); }
    for (let k = 0; k < 12; k++) { t += 1 / 60; __snap(sh, `${(k * 0.5 + 1).toFixed(1)}秒`, p.x, p.y, 2.6, t); for (let i = 0; i < 29; i++) { __run(1); t += 1 / 60; R.render(g, 1, t); } }
    return sh.c.toDataURL();
  });
  // E2. 周りを見るしぐさ（shared/idle.js GLANCE）: 止まった自機の右上に敵を 1 機止めておき、0.1 秒ごと 24 コマ（題は機首の向きの足し分 rad）
  await save('motion-glance.png', async () => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; __run(200, () => { g.ebullets.length = 0; return {}; });
    const R = __ow.renderer, sh = __sheet(12, 2, 150), p = g.player; p.y = 6;
    const e = g.enemies.find((q) => !q.dead && !q.boss && !q.anchor) || null; const pin = () => { g.ebullets.length = 0; for (const q of g.enemies) if (q !== e) q.dead = true; if (e) { e.x = e.px = p.x + 6; e.y = e.py = p.y + 4; e.vx = 0; e.vy = 0; e.hp = 99; } return {}; };
    for (let i = 0; i < 60; i++) __runR(1, pin);
    // 最初の「見る」が始まるまで進める（最長 10 秒）
    for (let i = 0; i < 600; i++) { __runR(1, pin); const id = (R.pv || {}).idle; if (id && id.glT >= 0) break; }
    for (let k = 0; k < 24; k++) { const id = (R.pv || {}).idle; __snap(sh, `+${(k * 0.1).toFixed(1)}秒 ${id && id.glT >= 0 ? '見る' : ''}`, p.x + 0.3, p.y, 2.6); for (let i = 0; i < 6; i++) __runR(1, pin); }
    return sh.c.toDataURL();
  });
  // F. 引き返す編隊（小型機の重なり）: 上段は離す処理なし、下段はあり（同じ場面を同じ乱数でやり直す）
  await save('motion-crowd.png', async () => {
    const { CROWD } = await import('/shared/crowd.js'); const keep = CROWD.max; const sh = __sheet(6, 2, 220);
    for (const on of [0, 1]) {
      CROWD.max = on ? keep : 0;
      __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; g.player.y = 9;
      const ok = () => { const ds = g.enemies.filter((e) => e.type === 'dart' && e.pat === 'swoop' && e.phase === 2 && !e.dead); return ds.length >= 3 ? ds : null; };
      let ds = null; for (let i = 0; i < 20000 && !(ds = ok()); i++) __run(1, { my: (9 - g.player.y) * 0.3 });
      if (!ds) break;
      for (let k = 0; k < 6; k++) { const cx = ds.reduce((a, e) => a + e.x, 0) / ds.length, cy = ds.reduce((a, e) => a + e.y, 0) / ds.length; __snap(sh, `${on ? 'あり' : 'なし'} +${k * 5}t`, cx, cy, 6); __run(5, { my: (9 - g.player.y) * 0.3 }); }
    }
    CROWD.max = keep; return sh.c.toDataURL();
  });
  // F2. 道をゆずる: 前の機に追いつきそうなダートは噴射を絞って待つ（shared/crowd.js WAIT）。上段 = いま、下段 = 絞らない場合（同じ瞬間）
  await save('motion-crowd-wait.png', async () => {
    const { separate, WAIT } = await import('/shared/crowd.js'); const sh = __sheet(6, 2, 200), top = [], bot = [];
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    const V = (e) => e._v || (e._v = {}); let e = null;
    for (let i = 0; i < 30000 && !e; i++) { __run(1, { my: Math.sin(i / 50) * 0.5 }); separate(g.enemies, V, 1 / 60); e = g.enemies.find((q) => q.type === 'dart' && !q.dead && q._v && q._v.wait > 0.6 && q.x > g.camX + 4 && q.x < g.camX + 28); }
    if (!e) return sh.c.toDataURL();
    for (let i = 0; i < 6; i++) e.dead ? null : (() => { const w = e._v.wait; __snap(sh, `待つ w=${w.toFixed(2)} +${i * 3}t`, e.x - 0.4, e.y, 2.4); top.push(sh.n - 1);
      const kr = WAIT.rate, kt = WAIT.types; WAIT.rate = 1e9; WAIT.types = {}; __snap(sh, `絞らない +${i * 3}t`, e.x - 0.4, e.y, 2.4); WAIT.rate = kr; WAIT.types = kt; e._v.wait = w;
      for (let k = 0; k < 3; k++) { __run(1, { my: 0 }); separate(g.enemies, V, 1 / 60); } })();
    // 並べ替え: 上段に「待つ」、下段に「絞らない」
    const c = document.createElement('canvas'); c.width = sh.c.width; c.height = sh.c.height; const x = c.getContext('2d'); x.fillStyle = '#111'; x.fillRect(0, 0, c.width, c.height);
    const cell = (i) => [(i % sh.cols) * sh.cell, Math.floor(i / sh.cols) * (sh.cell + 26)];
    for (let k = 0; k < sh.n; k++) { const [sx, sy] = cell(k), j = (k % 2) * 6 + (k >> 1), [dx, dy] = cell(j); x.drawImage(sh.c, sx, sy, sh.cell, sh.cell + 26, dx, dy, sh.cell, sh.cell + 26); }
    return c.toDataURL();
  });
  // F3. 顔のない敵の気持ち（shared/mood.js）: 1 段目 = ふだん、2 段目 = ため（いきり: 乗り出す・バイザーが強く光る）、3 段目 = 撃たれた直後から（おびえ: 縮こまる・アンテナが垂れる）。3 tick ごと
  await save('motion-walker-mood.png', async () => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; const sh = __sheet(6, 3, 200);
    const find = (c) => g.enemies.find((e) => e.type === 'walker' && !e.dead && e.anchor === 'f' && e.x > g.camX + 6 && e.x < g.camX + 26 && c(e));
    const lab = (e, s) => { const m = e._v && e._v.md; return `${s} 怖${m ? m.fear.toFixed(2) : '-'} 怒${m ? m.rage.toFixed(2) : '-'}`; };
    let e = null; for (let i = 0; i < 9000 && !(e = find((q) => !(q.crouch > 0) && !(q.jump > 0) && q.hp === 2)); i++) __run(1, { my: 0.2 });
    __runR(20); for (let k = 0; k < 6; k++) { __snap(sh, lab(e, 'ふだん'), e.x, e.y + 0.1, 3); __runR(3); }
    while (sh.n < 6) __snap(sh, '-', 0, 0, 1);
    let j = null; for (let i = 0; i < 9000 && !(j = find((q) => q.crouch === 11 && q.hp === 2)); i++) __runR(1, { my: 0.2 });
    for (let k = 0; k < 6; k++) { __snap(sh, lab(j, j.crouch > 0 ? 'ため' : '跳ぶ'), j.x, j.y + 0.1, 3); __runR(2); }
    let h = null; for (let i = 0; i < 9000 && !(h = find((q) => !(q.crouch > 0) && !(q.jump > 0) && q.hp === 2)); i++) __runR(1, { my: 0.2 });
    __runR(10); h.hitVx = 0.5; h.hitVy = 0; g.damage(h, 1, 0, h.x, h.y, h.z); h.hp = Math.max(1, h.hp);
    for (let k = 0; k < 6; k++) { __snap(sh, lab(h, '撃たれた +' + k * 4 + 't'), h.x, h.y + 0.1, 3); __runR(4); }
    return sh.c.toDataURL();
  });
  // F4. 砲台の気持ち（shared/mood.js turretMood）: 1 段目 = 撃つ前 30 tick から（いきり: 核の灯が強まり砲身が出る）、2 段目 = 撃たれた直後から（おびえ: 砲身が引っ込み狙いが震え灯が瞬く）。緑の線 = 砲台の中心
  await save('motion-turret-mood.png', async () => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; const sh = __sheet(6, 2, 180);
    const ttf = (e) => { const iv = g.fireInterval(e.rate ?? 120); return iv - (e.t + e.id * 17) % iv; };
    const find = () => g.enemies.find((e) => e.type === 'turret' && !e.dead && e.hp >= 2 && e.x > g.camX + 8 && e.x < g.camX + 24 && ttf(e) === 40);
    let e = null; for (let i = 0; i < 20000 && !(e = find()); i++) __run(1, { my: 0.05 });
    if (!e) return sh.c.toDataURL();
    const lab = (s) => { const m = e._v && e._v.tm; return `${s} 怖${m ? m.fear.toFixed(2) : '-'} 怒${m ? m.rage.toFixed(2) : '-'}`; };
    const cross = () => { const i = sh.n - 1, cx = (i % sh.cols) * sh.cell + sh.cell / 2, cy = Math.floor(i / sh.cols) * (sh.cell + 26) + sh.cell / 2; sh.x.strokeStyle = '#00ff88'; sh.x.lineWidth = 1; sh.x.beginPath(); sh.x.moveTo(cx - 60, cy); sh.x.lineTo(cx + 60, cy); sh.x.moveTo(cx, cy - 60); sh.x.lineTo(cx, cy + 60); sh.x.stroke(); };
    __runR(10);
    for (let k = 0; k < 6; k++) { __snap(sh, lab(`前${ttf(e)}t`), e.x, e.y, 2.6); cross(); __runR(6); g.ebullets.length = 0; }
    __runR(20); g.ebullets.length = 0; e.hitVx = 0.5; e.hitVy = 0; g.damage(e, 1, 0, e.x, e.y, e.z); e.hp = Math.max(1, e.hp);
    for (let k = 0; k < 6; k++) { __runR(k === 0 ? 2 : 5); g.ebullets.length = 0; __snap(sh, lab(`被弾+${k === 0 ? 2 : 2 + k * 5}t`), e.x, e.y, 2.6); cross(); }
    return sh.c.toDataURL();
  });
  // F5. ボスの部位に当たった向きのひるみ（shared/react.js bossFlinch）: 5 面のヒドラ。1 段目 = 中心より上の部位を右向きの弾で、2 段目 = 下の部位を同じ向きで。2 tick ごと（緑の線 = ボスの中心の水平）
  await save('motion-boss-flinch.png', async () => {
    // 1・2 段目 = 上の部位／下の部位を右向きの弾で撃った後のコマ。3・4 段目 = 同じコマと「ひるみを止めた同じ瞬間」との差（変わった画素を桃色）。
    // 弾・火花などの効果で変わる分を除くため、比べる相手は同じ瞬間を bossFlinch を止めて描いたもの。差の画素数と、ボスの縁が動いた最大の画素（等倍 1280×720）を書く
    const { BOSS_FLINCH } = await import('/shared/react.js'); const keepP = { ...BOSS_FLINCH };
    const sh = __sheet(6, 4, 220), stats = [];
    __ow.startGame('practice', 5, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; g.debugSkipToBoss();
    for (let i = 0; i < 9000 && !(g.boss && g.boss.st !== 'enter'); i++) __run(1);
    const B = g.boss; if (!B) return sh.c.toDataURL(); __runR(30);
    const R = __ow.renderer, ok = (q) => q.alive && !q.armor && q.hp > 1 && (!q.isOpen || q.isOpen(B));
    const grab = () => { const c = R.canvas, x = c.getContext('2d'); return x.getImageData(0, 0, c.width, c.height); };
    const diffs = [];
    for (const top of [true, false]) {
      const ps = B.parts.map((q, i) => [q, i]).filter(([q]) => ok(q)).sort((a, b) => top ? b[0].y - a[0].y : a[0].y - b[0].y); if (!ps.length) continue;
      const [q, idx] = ps[0], cx = B.x, cy = B.y;
      B.hitVx = 0.5; B.hitVy = 0; g.damage(B, 2, idx, q.x, q.y, q.z); g.ebullets.length = 0;
      for (let k = 0; k < 6; k++) {
        __runR(k === 0 ? 1 : 2); g.ebullets.length = 0;
        const now = R.lastNow, a = grab();
        // 同じ瞬間をひるみなしで描き直す（時間は進めない）
        Object.assign(BOSS_FLINCH, { push: 0, torque: 0, maxPush: 0, maxRot: 0 }); const v = B._v && B._v.bf, sv = v && { ...v }; if (v) { v.dx = 0; v.dy = 0; v.rot = 0; }
        R.render(g, 1, now); const b0 = grab(); Object.assign(BOSS_FLINCH, keepP); if (v) Object.assign(v, sv);
        R.render(g, 1, now);
        __snap(sh, `${top ? '上' : '下'}の部位 +${k === 0 ? 1 : 1 + k * 2}t`, cx, cy, 9, now);
        let n = 0; const d = new ImageData(a.width, a.height);
        for (let i = 0; i < a.data.length; i += 4) { const dd = Math.abs(a.data[i] - b0.data[i]) + Math.abs(a.data[i + 1] - b0.data[i + 1]) + Math.abs(a.data[i + 2] - b0.data[i + 2]); if (dd > 60) { n++; d.data[i] = 255; d.data[i + 1] = 60; d.data[i + 2] = 200; d.data[i + 3] = 255; } else { const l = (a.data[i] + a.data[i + 1] + a.data[i + 2]) / 9; d.data[i] = d.data[i + 1] = d.data[i + 2] = l; d.data[i + 3] = 255; } }
        diffs.push({ d, n, cx, cy, lab: `差 ${top ? '上' : '下'} +${k === 0 ? 1 : 1 + k * 2}t ${n}px` });
        const bf = v ? { dx: +(v.dx * v.k0).toFixed(3), dy: +(v.dy * v.k0).toFixed(3), rotDeg: +(v.rot * v.k0 * 180 / Math.PI).toFixed(2) } : null; stats.push({ top, k, changed: n, bf });
      }
      __runR(40); g.ebullets.length = 0;
    }
    // 差の画像をシートの 3・4 段目へ
    const S = R.S, tmp = document.createElement('canvas');
    for (const q of diffs) { tmp.width = q.d.width; tmp.height = q.d.height; tmp.getContext('2d').putImageData(q.d, 0, 0);
      const px = (q.cx - R.cam) * S, py = ((R.canvas.height / S) - q.cy) * S, half = 9 * S / 2, i = sh.n++, ccx = (i % sh.cols) * sh.cell, ccy = Math.floor(i / sh.cols) * (sh.cell + 26);
      sh.x.drawImage(tmp, px - half, py - half, half * 2, half * 2, ccx, ccy, sh.cell, sh.cell); sh.x.fillStyle = '#fff'; sh.x.font = '13px sans-serif'; sh.x.fillText(q.lab, ccx + 6, ccy + sh.cell + 18); }
    window.__bfStats = stats;
    return sh.c.toDataURL();
  });
  { const st = await pg.evaluate(() => window.__bfStats || null); if (st) { fs.writeFileSync(path.join(OUT, 'boss-flinch-diff.json'), JSON.stringify(st, null, 1)); console.log('boss-flinch-diff', JSON.stringify(st.map((r) => r.changed))); } }
  // F6. 崩れが爆発の光の下でどれだけ見えているか（shared/react.js crumble）: ウォーカーを右向きの弾で倒した後の 1〜5 フレームで、
  // 「崩れあり」と「同じ瞬間を崩れなしで描いたもの」の差の画素数を、倒す前のウォーカーの見える画素数（いる／いないの差）と比べる。
  // 1 段目 = ふつう、2 段目 = 差（桃色 = 崩れで見えている画素）。爆発の効果を止めた場合も数だけ出す
  await save('motion-crumble-visible.png', async () => {
    const sh = __sheet(5, 2, 200), R = __ow.renderer, res = {};
    const grab = () => R.canvas.getContext('2d').getImageData(0, 0, R.canvas.width, R.canvas.height);
    const diff = (a, b, box) => { let n = 0; const d = new ImageData(a.width, a.height); for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) { const i = (y * a.width + x) * 4; const dd = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]); const inb = x >= box[0] && x < box[2] && y >= box[1] && y < box[3]; if (dd > 60 && inb) { n++; d.data[i] = 255; d.data[i + 1] = 60; d.data[i + 2] = 200; } else { const l = (a.data[i] + a.data[i + 1] + a.data[i + 2]) / 9; d.data[i] = d.data[i + 1] = d.data[i + 2] = l; } d.data[i + 3] = 255; } return { n, d }; };
    for (const nofx of [false, true]) {
      __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
      const find = () => g.enemies.find((e) => e.type === 'walker' && !e.dead && e.anchor === 'f' && !(e.jump > 0) && e.x > g.camX + 8 && e.x < g.camX + 24);
      let e = null; for (let i = 0; i < 9000 && !(e = find()); i++) __run(1, { my: 0.2 }); __runR(4);
      const S = R.S, cvH = R.canvas.height / S, box = [Math.floor((e.x - 2.5 - R.cam) * S), Math.floor((cvH - e.y - 2.5) * S), Math.ceil((e.x + 2.5 - R.cam) * S), Math.ceil((cvH - e.y + 2.5) * S)];
      // 倒す前: ウォーカーの見える画素（いる／いないの差）
      let now = R.lastNow; R.render(g, 1, now); const a0 = grab(); const keepDead = e.dead; e.dead = true; R.render(g, 1, now); const b0 = grab(); e.dead = keepDead; R.render(g, 1, now);
      const base = diff(a0, b0, box).n;
      if (nofx) { R.fx._ex = R.fx.explode; R.fx.explode = () => {}; R.fx._fl = R.fx.flash; R.fx.flash = () => {}; }
      e.hitVx = 0.5; e.hitVy = 0; g.kill(e); const rows = [];
      for (let k = 1; k <= 5; k++) {
        __runR(1); now = R.lastNow; const a = grab(); const W = R.wrecks; R.wrecks = []; R.render(g, 1, now); const b = grab(); R.wrecks = W.map((w) => ({ ...w, t: w.t - 0 })); R.render(g, 1, now);
        const q = diff(a, b, box); rows.push(+(q.n / (base || 1)).toFixed(3));
        if (!nofx) { __snap(sh, `+${k}t`, e.x, e.y, 5, now); }
        if (!nofx) { const tmp = document.createElement('canvas'); tmp.width = q.d.width; tmp.height = q.d.height; tmp.getContext('2d').putImageData(q.d, 0, 0); window.__cvTmp = (window.__cvTmp || []); window.__cvTmp.push({ tmp, x: e.x, y: e.y, lab: `差 +${k}t ${Math.round(q.n / (base || 1) * 100)}%` }); }
      }
      if (nofx) { R.fx.explode = R.fx._ex; R.fx.flash = R.fx._fl; }
      res[nofx ? 'noFx' : 'normal'] = { basePixels: base, visibleRatioByFrame: rows };
    }
    const S = R.S, cvH = R.canvas.height / S;
    for (const q of window.__cvTmp || []) { const px = (q.x - R.cam) * S, py = (cvH - q.y) * S, half = 2.5 * S, i = sh.n++, cx = (i % sh.cols) * sh.cell, cy = Math.floor(i / sh.cols) * (sh.cell + 26); sh.x.drawImage(q.tmp, px - half, py - half, half * 2, half * 2, cx, cy, sh.cell, sh.cell); sh.x.fillStyle = '#fff'; sh.x.font = '14px sans-serif'; sh.x.fillText(q.lab, cx + 6, cy + sh.cell + 18); }
    window.__crumbleVis = res; return sh.c.toDataURL();
  });
  { const st = await pg.evaluate(() => window.__crumbleVis || null); if (st) { fs.writeFileSync(path.join(OUT, 'crumble-visible.json'), JSON.stringify(st, null, 1)); console.log('crumble-visible', JSON.stringify(st)); } }
  // F7. 坂の歩幅（shared/gait.js SLOPE_UP/SLOPE_DOWN）: 1 段目 = 平らな所、2 段目 = 上り坂を歩くウォーカー（3 tick ごと）。各コマに坂の傾きと歩幅の割合
  await save('motion-slope-stride.png', async () => {
    const sh = __sheet(8, 2, 180);
    for (const want of ['flat', 'up']) {
      let got = null;
      for (const stg of [1, 3, 5, 2, 4, 6, 7]) {
        __ow.startGame('practice', stg, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
        const ok = (e) => { if (e.type !== 'walker' || e.dead || e.anchor !== 'f' || e.jump > 0 || e.crouch > 0 || e.x < g.camX + 6 || e.x > g.camX + 26 || Math.abs(e.vx) < 0.04) return false;
          const sv = Math.sign(e.vx), sl = (g.floorAt(e.x + sv * 0.6) - g.floorAt(e.x - sv * 0.6)) / 1.2; return want === 'flat' ? Math.abs(sl) < 0.02 : sl > 0.35; };
        for (let i = 0; i < 20000 && !(got = g.enemies.find(ok)); i++) __run(1, { my: 0.2 });
        if (got) break;
      }
      if (!got) { for (let k = 0; k < 8; k++) __snap(sh, '見つからない', 0, 0, 1); continue; }
      const e = got; __ow.renderer.fx.clear(); __runR(6); __ow.renderer.fx.clear(); __runR(1);
      for (let k = 0; k < 8; k++) { const v = e._v || {}; __snap(sh, `${want === 'up' ? '上り' : '平ら'} 傾${(v.slope || 0).toFixed(2)} 幅${Math.round((v.as || 1) * 100)}%`, e.x, e.y - 0.3, 3.4); __runR(3); }
    }
    return sh.c.toDataURL();
  });
  // F8. ダートの気持ち（shared/mood.js dartMood）: 1 段目 = 自機へまっすぐ向かう時（いきり: 目が強く光り噴射が伸びる）、2 段目 = 自機の弾がかすめた直後（おびえ: 翼がばたつき目が弱まる）。2 tick ごと
  await save('motion-dart-mood.png', async () => {
    const sh = __sheet(6, 2, 180);
    for (const want of ['rage', 'fear']) {
      let e = null;
      for (const stg of [1, 2, 3, 4]) {
        __ow.startGame('practice', stg, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
        for (let i = 0; i < 6000 && !e; i++) { __runR(1, { my: Math.sin(i / 50) * 0.5, fire: want === 'fear' }); e = g.enemies.find((q) => q.type === 'dart' && !q.dead && q._v && q._v.dm && q._v.dm[want] > (want === 'fear' ? 0.85 : 0.5) && q.x > g.camX + 3 && q.x < g.camX + 29); }
        if (e) break;
      }
      if (!e) { for (let k = 0; k < 6; k++) __snap(sh, '見つからない', 0, 0, 1); continue; }
      if (want === 'fear') { e.hp = 99; __ow.game.shots.length = 0; }   // 撮影のためだけに撃ち落とされないようにする（かすめた後の動きを見る）
      for (let k = 0; k < 6; k++) { const m = e._v.dm; __snap(sh, `${want === 'fear' ? 'かすめた' : '向かう'} 怖${m.fear.toFixed(2)} 怒${m.rage.toFixed(2)}`, e.x, e.y, 2.2); __runR(2, { my: 0 }); if (e.dead) break; }
      while (sh.n % 6) __snap(sh, '（撃墜）', 0, 0, 1);
    }
    return sh.c.toDataURL();
  });
  // G. 当たった向きのひるみ（正面の弾・斜め上からのミサイル。1 tick ごと）と、倒した時の破片の向き
  await save('motion-hit.png', async () => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    const fnd = () => g.enemies.find((e) => !e.dead && !e.boss && e.hp >= 2 && e.r <= 0.9 && !e.anchor && e.x > g.camX + 10 && e.x < g.camX + 26 && e.y > 3 && e.y < 15);
    let e = null; for (let i = 0; i < 20000 && !(e = fnd()); i++) __run(1, { my: 0.05 });
    const sh = __sheet(8, 3, 180), x0 = e.x, y0 = e.y, freeze = () => { e.x = e.px = x0; e.y = e.py = y0; e.vx = 0; e.vy = 0; };
    const hit = (vx, vy) => { e.hitVx = vx; e.hitVy = vy; g.damage(e, 1, 0, e.x, e.y, e.z); e.hp = Math.max(e.hp, 2); };
    const lab = (s, k) => `${s} +${k}t`;
    const cross = () => { const i = sh.n - 1, cx = (i % sh.cols) * sh.cell + sh.cell / 2, cy = Math.floor(i / sh.cols) * (sh.cell + 26) + sh.cell / 2; sh.x.strokeStyle = '#00ff88'; sh.x.lineWidth = 1; sh.x.beginPath(); sh.x.moveTo(cx - 70, cy); sh.x.lineTo(cx + 70, cy); sh.x.moveTo(cx, cy - 70); sh.x.lineTo(cx, cy + 70); sh.x.stroke(); };   // 緑の十字 = ルールの位置
    for (const [nm, vx, vy] of [['正面の弾', 0.5, 0], ['ミサイル', 0.3, -0.5]]) { hit(vx, vy); for (let k = 0; k < 8; k++) { freeze(); __snap(sh, lab(nm, k), x0, y0, 2.4); cross(); g.tick({}); __ow.handleEvents(g.drainEvents()); } }
    e.hitVx = 0.5; e.hitVy = 0; freeze(); g.kill(e); __ow.handleEvents(g.drainEvents());
    for (let k = 0; k < 8; k++) { __snap(sh, `撃破（右へ） +${k * 3}t`, x0 + 1, y0, 5); __run(3); }
    return sh.c.toDataURL();
  });
  // G2. 中型以上ののけぞり（shared/react.js FLINCH.tilt）: 半径 0.7 以上の敵に正面の弾が当たった瞬間から 1 tick ごと（緑の線 = 水平）
  await save('motion-hit-tilt.png', async () => {
    const sh = __sheet(8, 2, 180);
    for (const st of [1, 2, 3, 4, 5, 6, 7]) {
      if (sh.n >= 16) break;
      __ow.startGame('practice', st, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
      const fnd = () => g.enemies.find((e) => !e.dead && !e.boss && e.r >= 0.7 && e.hp >= 2 && !e.anchor && e.x > g.camX + 10 && e.x < g.camX + 26 && e.y > 3 && e.y < 15 && e.type !== 'tentacle');
      let e = null; for (let i = 0; i < 20000 && !(e = fnd()); i++) __run(1, { my: 0.05 });
      if (!e) continue;
      __runR(2, {}); const x0 = e.x, y0 = e.y, freeze = () => { e.x = e.px = x0; e.y = e.py = y0; e.vx = 0; e.vy = 0; };
      e.hitVx = 0.5; e.hitVy = 0; g.damage(e, 1, 0, e.x, e.y, e.z); e.hp = Math.max(e.hp, 2);
      for (let k = 0; k < 8; k++) { freeze(); g.ebullets.length = 0; __snap(sh, `${e.type}${e.anchor ? '（地面）' : ''} +${k}t`, x0, y0, e.r * 3.4); const i = sh.n - 1, cx = (i % sh.cols) * sh.cell, cy = Math.floor(i / sh.cols) * (sh.cell + 26) + sh.cell / 2; sh.x.strokeStyle = '#00ff88'; sh.x.lineWidth = 1; sh.x.beginPath(); sh.x.moveTo(cx, cy); sh.x.lineTo(cx + sh.cell, cy); sh.x.stroke(); g.tick({}); __ow.handleEvents(g.drainEvents()); }
    }
    return sh.c.toDataURL();
  });
  // H. 面ごとの空気: 同じ爆発（中・機械）を各面で起こし、0.25 秒ごとに撮る（破片と煙の流れ方の違い）
  await save('motion-medium.png', async () => {
    const sh = __sheet(5, 7, 170);
    for (let st = 1; st <= 7; st++) {
      __ow.startGame('practice', st, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; __run(30);
      const R = __ow.renderer; R.render(g, 1, R.lastNow + 1 / 60); R.fx.n = 0; g.enemies.length = 0; g.eshots && (g.eshots.length = 0);
      const x = g.camX + 20, y = 10; R.fx.explode(x, y, 'm', 'machine', false, 0, 0);
      for (let k = 0; k < 5; k++) { __snap(sh, `${st}面 ${R.fx.med.name} +${k * 15}t`, x, y - 0.5, 7); for (let i = 0; i < 15; i++) { g.enemies.length = 0; g.tick({}); g.drainEvents(); R.render(g, 1, R.lastNow + 1 / 60); } }
    }
    return sh.c.toDataURL();
  });
  // I. 視線: 2 面のボスの目が自機を追う（自機を上下に動かし、4 tick ごと 10 コマ。上段は上へ、下段は下へ一気に移した時）
  await save('motion-gaze.png', async () => {
    __ow.startGame('practice', 2, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    g.debugSkipToBoss(); for (let i = 0; i < 4000 && !g.boss; i++) __run(1); const b = g.boss;
    for (let i = 0; i < 6000 && !((b.open || 0) > 0.9); i++) __runR(1, { my: 0 });
    const sh = __sheet(10, 2, 170), eye = b.parts[6], p = g.player;
    const ex = () => eye.x ?? (b.x + (eye.ox || 0)), ey = () => eye.y ?? (b.y + (eye.oy || 0));
    p.y = 4; __runR(30, () => { b.open = 1; return {}; });
    for (let k = 0; k < 10; k++) { __snap(sh, `上へ ${k * 4}t（自機 y=${p.y.toFixed(1)}）`, b.x - 0.2, b.y, 4.2); __runR(4, () => { b.open = 1; return { my: 1 }; }); }
    p.y = 15; __runR(40, () => { b.open = 1; return {}; }); p.y = 3;
    for (let k = 0; k < 10; k++) { __snap(sh, `下へ飛んだ後 ${k * 2}t`, b.x - 0.2, b.y, 4.2); __runR(2, () => { b.open = 1; return {}; }); }
    return sh.c.toDataURL();
  });
  // J. ピコの目の注目先: 近くにカプセルを置く → 取る → 敵が近づく（4 tick ごと）
  await save('motion-pico-look.png', async () => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; g.debugFullPower(); __ow.paused = true;
    __run(160, (i) => ({ my: i < 80 ? 0.6 : -0.6 })); __run(40); g.enemies.length = 0; g.capsules.length = 0;
    const R = __ow.renderer, sh = __sheet(10, 1, 170), h = () => { const o = g.optionPos(0); return [o.x, o.y]; };
    R.picoBl = []; R.picoFace = []; R.picoGz = [];   // 前の撮影で時間を飛ばした状態を消す
    // 緑の線 = カプセルのある向き（コマの中心 = ピコ）
    const mark = () => { const c = g.capsules[0]; if (!c) return; const [x, y] = h(), i = sh.n - 1, cx = (i % sh.cols) * sh.cell + sh.cell / 2, cy = Math.floor(i / sh.cols) * (sh.cell + 26) + sh.cell / 2, a = Math.atan2(c.y - y, c.x - x); sh.x.strokeStyle = '#00ff88'; sh.x.lineWidth = 2; sh.x.beginPath(); sh.x.moveTo(cx + Math.cos(a) * 45, cy - Math.sin(a) * 45); sh.x.lineTo(cx + Math.cos(a) * 80, cy - Math.sin(a) * 80); sh.x.stroke(); };
    const [ox, oy] = h(); g.capsules.push({ id: 99999, x: ox + 1.2, y: oy + 2.2, z: 0, px: ox + 1.2, py: oy + 2.2, pz: 0, t: 0 });
    for (let k = 0; k < 5; k++) { { __snap(sh, `カプセル（右上） ${k * 4}t`, ...h(), 1.6); mark(); } __runR(4, () => { g.enemies.length = 0; return {}; }); }
    g.capsules.length = 0; const [qx, qy] = h();
    for (let k = 0; k < 5; k++) { if (!g.capsules.length) { g.capsules.push({ id: 99998, x: qx + 0.5, y: qy - 2.4, z: 0, px: qx + 0.5, py: qy - 2.4, pz: 0, t: 0 }); } { __snap(sh, `カプセル（下） ${k * 4}t`, ...h(), 1.6); mark(); } __runR(4, () => { g.enemies.length = 0; return {}; }); }
    return sh.c.toDataURL();
  });
  // K. 揺れ物のばね（shared/sway.js tipSway）: 1 段目 ピコの光の尾（自機を上へ 1 秒動かして止める、3 tick ごと）、
  //    2 段目 触手の先端（先端がいちばん速く動く場面から 4 tick ごと。緑の十字が当たり判定の中心）
  await save('motion-tip-sway.png', async () => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; g.debugFullPower(); __ow.paused = true;
    const R = __ow.renderer; __runR(160, (i) => ({ my: i < 80 ? 0.6 : -0.6 })); __runR(60, () => { g.enemies.length = 0; return {}; });
    g.player.y = 5; __runR(40, () => { g.enemies.length = 0; return {}; });
    const sh = __sheet(10, 2, 170), h = () => { const o = g.optionPos(0); return [o.x, o.y]; };
    __runR(45, () => { g.enemies.length = 0; return { my: 1 }; });
    for (let k = 0; k < 10; k++) { const [x, y] = h(); __snap(sh, `${k < 3 ? '上' : '止める'} ${k * 3}t`, x - 0.3, y, 2.2); __runR(3, () => { g.enemies.length = 0; return k < 2 ? { my: 1 } : {}; }); }
    __ow.startGame('practice', 5, 'easy'); const g2 = __ow.game; g2.debug.invincible = true; __ow.paused = true;
    const vis = () => g2.enemies.find((e) => e.type === 'tentacle' && !e.dead && e.root.x > g2.camX + 8 && e.root.x < g2.camX + 26);
    let t = null; for (let i = 0; i < 12000 && !(t = vis()); i++) __run(1, { my: 0.3 });
    // 先端の速さが大きい時を探す（描画も進めてばねを温める）
    let best = 0; for (let i = 0; i < 400; i++) { const x0 = t.x, y0 = t.y; __runR(1, { my: Math.sin(i / 20) }); const sp = Math.hypot(t.x - x0, t.y - y0); if (sp > 0.045 && i > 60) break; if (t.dead || t.root.x < g2.camX + 4) break; }
    const mark = (wx, wy, cxw, cyw, w) => { const i = sh.n - 1, S = sh.cell / w, cx = (i % sh.cols) * sh.cell + sh.cell / 2 + (wx - cxw) * S, cy = Math.floor(i / sh.cols) * (sh.cell + 26) + sh.cell / 2 - (wy - cyw) * S; sh.x.strokeStyle = '#3f6'; sh.x.lineWidth = 2; sh.x.beginPath(); sh.x.moveTo(cx - 7, cy); sh.x.lineTo(cx + 7, cy); sh.x.moveTo(cx, cy - 7); sh.x.lineTo(cx, cy + 7); sh.x.stroke(); };
    const cx0 = t.x, cy0 = t.y;
    for (let k = 0; k < 10; k++) { __snap(sh, `触手の先 +${k * 4}t`, cx0, cy0, 3.4); mark(t.x, t.y, cx0, cy0, 3.4); __runR(4, (i) => ({ my: Math.sin((k * 4 + i) / 20) })); }
    return sh.c.toDataURL();
  });
  // L. ウォーカーのバイザーの光が自機を追う（shared/gaze.js visorLook）: 自機を上 → 下へ一気に移す（4 tick ごと。題の矢印は自機の向き）
  await save('motion-visor.png', async () => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
    const ft = () => g.enemies.find((q) => q.type === 'walker' && !q.dead && q.anchor === 'f' && q.jump === 0 && q.crouch === 0 && q.y > 2.6 && q.x > g.camX + 14 && q.x < g.camX + 24);
    let w = null; for (let i = 0; i < 12000 && !(w = ft()); i++) __run(1, { my: 0.1 });
    const sh = __sheet(10, 3, 170), p = g.player, R = __ow.renderer;
    const arrow = () => { const a = Math.atan2(p.y - w.y, p.x - w.x); return ['→', '↗', '↑', '↖', '←', '↙', '↓', '↘'][((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8]; };
    p.x = w.x - 3; p.y = w.y + 6; __runR(40, () => ({}));
    for (let k = 0; k < 10; k++) { if (k === 2) { p.y = Math.max(0.6, w.y - 2.5); } __snap(sh, `${k < 2 ? '自機 上' : '下へ移した後'} ${arrow()} ${k * 4}t`, w.x - 0.3, w.y + 0.3, 1.6); __runR(4, () => { p.x = w.x - 3; return {}; }); }
    p.y = w.y + 1; for (let k = 0; k < 10; k++) { if (k === 2) { p.x = w.x + 6; } __snap(sh, `${k < 2 ? '自機 前' : '後ろへ移した後'} ${arrow()} ${k * 4}t`, w.x - 0.3, w.y + 0.3, 1.6); __runR(4, () => { if (k >= 2) p.x = w.x + 6; else p.x = w.x - 3; return {}; }); }
    // 3 段目: 3 面の石像の目の芯の光（自機を上 → 下へ）
    __ow.startGame('practice', 3, 'easy'); const g3 = __ow.game; g3.debug.invincible = true; __ow.paused = true;
    const fh = () => g3.enemies.find((q) => q.type === 'stonehead' && !q.dead && q.anchor !== 'c' && q.x > g3.camX + 16 && q.x < g3.camX + 26);
    let hd = null; for (let i = 0; i < 12000 && !(hd = fh()); i++) __run(1, { my: 0.1 });
    const p3 = g3.player, hx = hd.x - 0.6, hy = hd.y + 1.0;
    const ar3 = () => { const a = Math.atan2(p3.y - hy, p3.x - hx); return ['→', '↗', '↑', '↖', '←', '↙', '↓', '↘'][((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8]; };
    p3.x = hx - 4; p3.y = hy + 5; __runR(40, () => { p3.x = hd.x - 4.6; return {}; });
    for (let k = 0; k < 10; k++) { if (k === 2) p3.y = Math.max(0.8, hy - 4); __snap(sh, `石像 ${k < 2 ? '自機 上' : '下へ移した後'} ${ar3()} ${k * 4}t`, hd.x - 0.6, hd.y + 1.0, 1.8); __runR(4, () => { p3.x = hd.x - 4.6; return {}; }); }
    return sh.c.toDataURL();
  });
  // M. 撃破の崩れ（shared/react.js crumble）: 倒した瞬間から 1 フレームごと。1 段目 ウォーカー（右向きの弾）、
  //    2 段目 同じ場面を爆発の効果なしで（崩れだけ）、3 段目 岩をミサイル（右下 −60 度）で倒した時を効果なしで
  await save('motion-crumble.png', async () => {
    const sh = __sheet(8, 3, 170);
    const shoot = async (type, hvx, hvy, nofx, label) => {
      __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; const R = __ow.renderer;
      const ft = () => g.enemies.find((q) => q.type === type && !q.dead && !q.delay && q.x > g.camX + 12 && q.x < g.camX + 24 && (type !== 'walker' || (q.jump === 0 && q.anchor === 'f')) && (type !== 'rock' || (q.y > 5 && q.y < 13)));
      let e = null; for (let i = 0; i < 14000 && !(e = ft()); i++) __run(1, { my: 0.1 });
      __runR(2); R.fx.clear(); const cx = e.x + 0.3, cy = e.y;
      __snap(sh, `${label} 前`, cx, cy, 3.4);
      e.hitVx = hvx; e.hitVy = hvy; g.kill(e); __ow.handleEvents(g.drainEvents());
      for (let k = 0; k < 7; k++) { if (nofx) R.fx.clear(); __snap(sh, `${label} +${k + 1}f`, cx, cy, 3.4); }
    };
    await shoot('walker', 30, 0, false, 'ウォーカー');
    await shoot('walker', 30, 0, true, '崩れだけ');
    await shoot('rock', 15, -26, true, '岩 ミサイル');
    return sh.c.toDataURL();
  });
  // P. ピコがカプセルを見つけた瞬間の見開き（shared/gaze.js FOUND）: ピコの右上にカプセルを置いた瞬間から 2 tick ごと（題は目の大きさの倍率）
  await save('motion-found.png', async () => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; g.debugFullPower(); __ow.paused = true; const R = __ow.renderer;
    const clear = () => { g.enemies.length = 0; g.ebullets.length = 0; g.capsules.length = 0; return {}; };
    __runR(160, clear); __runR(60, () => (clear(), { mx: 1 })); __runR(40, clear);
    const sh = __sheet(10, 1, 170), o = () => g.optionPos(0);
    __snap(sh, '前 ×1.00', o().x, o().y, 1.2);
    g.dropCapsule(o().x + 3, o().y + 2, 0);
    for (let k = 0; k < 9; k++) { __runR(2, () => { g.enemies.length = 0; g.ebullets.length = 0; return {}; }); const b = (R.picoGz && R.picoGz[0] && R.picoGz[0].fs !== undefined) ? 1 + (s => s < 0.06 ? 0.25 * s / 0.06 : Math.max(0, 0.25 * (1 - (s - 0.06) / 0.4)))(R.picoGz[0].fs) : 1; __snap(sh, `+${(k + 1) * 2}t ×${b.toFixed(2)}`, o().x, o().y, 1.2); }
    return sh.c.toDataURL();
  });
  // N. ボスの怒りの移り変わり（shared/face.js angerLevel）: 体力を 1/3 未満にした瞬間から 3 tick ごと。1 段目 2 面の番人の目、2 段目 5 面のヒドラの目
  await save('motion-anger.png', async () => {
    const sh = __sheet(9, 2, 170);
    for (const [st, ox, oy, lab] of [[2, -0.2, 0, '番人'], [5, -1.4, 0, 'ヒドラ']]) {
      __ow.startGame('practice', st, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true;
      g.debugSkipToBoss(); for (let i = 0; i < 4000 && !g.boss; i++) __run(1); const b = g.boss;
      const opened = () => st === 2 ? (b.open || 0) > 0.9 : true;
      for (let i = 0; i < 6000 && (b.st === 'enter' || !opened()); i++) __runR(1, {});
      const keep = () => { if (st === 2) b.open = 1; else b.eye = 1; g.ebullets.length = 0; return {}; };
      g.player.y = b.y; __runR(30, keep);
      __snap(sh, `${lab} 前`, b.x + ox, b.y + oy, 3.2);
      const parts = b.parts || []; const ratio = 0.3; if (b.maxHp) b.hp = Math.floor(b.maxHp * ratio); for (const q of parts) if (q.maxHp) q.hp = Math.max(1, Math.floor(q.maxHp * ratio));
      for (let k = 0; k < 8; k++) { __runR(3, keep); __snap(sh, `${lab} 怒り +${(k + 1) * 3}t`, b.x + ox, b.y + oy, 3.2); }
    }
    return sh.c.toDataURL();
  });
  // O. 強い出来事で押される（shared/sway.js shipKick）: 1 段目 スピードアップを取った瞬間から、2 段目 シールドで弾を受けた瞬間から（2 tick ごと。白い十字がルールの位置）
  await save('motion-kick.png', async () => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; const p = g.player, R = __ow.renderer;
    __runR(150, () => { g.enemies.length = 0; g.ebullets.length = 0; return {}; }); p.y = 9;
    __runR(30, () => { g.enemies.length = 0; g.ebullets.length = 0; return {}; });
    const sh = __sheet(10, 2, 160);
    const mark = () => { const i = sh.n - 1, cx = (i % sh.cols) * sh.cell + sh.cell / 2, cy = Math.floor(i / sh.cols) * (sh.cell + 26) + sh.cell / 2; sh.x.strokeStyle = '#fff'; sh.x.lineWidth = 1.5; sh.x.beginPath(); sh.x.moveTo(cx - 8, cy); sh.x.lineTo(cx + 8, cy); sh.x.moveTo(cx, cy - 8); sh.x.lineTo(cx, cy + 8); sh.x.stroke(); };
    for (const [ev, lab] of [[{ t: 'powerup', item: 'SPEED' }, 'スピードアップ'], [{ t: 'shieldhit', left: 3 }, 'シールド']]) {
      __snap(sh, `${lab} 前`, p.x, p.y, 2.6); mark();
      __ow.handleEvents([ev]);
      for (let k = 1; k < 10; k++) { __runR(2, () => { g.enemies.length = 0; g.ebullets.length = 0; return {}; }); __snap(sh, `${lab} +${k * 2}t`, p.x, p.y, 2.6); mark(); }
      __runR(60, () => { g.enemies.length = 0; g.ebullets.length = 0; return {}; });
    }
    return sh.c.toDataURL();
  });
  // P. 機首の上下（shared/sway.js shipHeft、pitchK）: 前へ 12 tick 押して離す（2 tick ごと）。白い横線がルールの高さ（弾はここから真っすぐ出る）
  await save('motion-pitch.png', async () => {
    __ow.startGame('practice', 1, 'easy'); const g = __ow.game; g.debug.invincible = true; __ow.paused = true; const p = g.player;
    const clr = (inp) => () => { g.enemies.length = 0; g.ebullets.length = 0; return inp; };
    __runR(150, clr({})); p.y = 9; p.x = g.camX + 5; __runR(40, clr({}));
    const sh = __sheet(10, 2, 160);
    const line = () => { const i = sh.n - 1, cx = (i % sh.cols) * sh.cell, cy = Math.floor(i / sh.cols) * (sh.cell + 26) + sh.cell / 2; sh.x.strokeStyle = 'rgba(255,255,255,0.8)'; sh.x.lineWidth = 1; sh.x.beginPath(); sh.x.moveTo(cx + 4, cy); sh.x.lineTo(cx + sh.cell - 4, cy); sh.x.stroke(); };
    for (let k = 0; k < 20; k++) { __snap(sh, `${k < 6 ? '前' : '離す'} ${k * 2}t`, p.x, p.y, 2.6); line(); __runR(2, clr(k < 6 ? { mx: 1, fire: true } : { fire: true })); }
    return sh.c.toDataURL();
  });
  console.log(errs.join(';') || 'no errors'); await b.close();
})();
