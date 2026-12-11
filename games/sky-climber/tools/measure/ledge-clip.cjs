// ひとやすみ（バルコニー）の床板と手すりへのめり込み（221 回目）: 自動で登らせ、体の骨（腰・背骨・胸・首・頭・上腕・前腕・太もも・すね）の位置が
// 床板の箱（幅 1.9m・厚さ 0.16m・壁から 0.9m）や手すりの上の棒に、骨の太さを足した範囲で入っている tick を数える。床板の近く（上下 1.5m 以内）を通った tick を分母にする。
// あわせて、つかんでいる手と保持点のずれ（x・y）と奥行きのずれを、壁の保持点と床板の縁・手すり（z つき）に分けて数える。SHOT=1 で、床板を越える間を横から 8 コマ撮る（OUT のフォルダへ）
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const out = {};
  for (const idx of (process.env.IDX || '0,3').split(',').map(Number)) {
    const page = await b.newPage({ viewport: { width: 400, height: 500 } });
    await page.addInitScript(() => { localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light', markers: false })); localStorage.setItem('skyclimber-yk.v1.progress', JSON.stringify({ cleared: { b1: true, b2: true, b3: true } })); });
    const o = await mount(page); await page.goto(o + '/index.html');
    await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
    await page.evaluate((i) => { __sky.show('select'); __sky.startRun(i); }, idx);
    await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
    const r = await page.evaluate(async (shot) => {
      const { classicBot } = await import('./src/core/bot.js'); const g = __sky.game, bot = classicBot(g); __sky.onClear = () => {}; __sky.paused = true;
      const W = __sky.world, C = W.climber, B = C.B, T = W.camera.position.constructor, dt = 1 / 60, wp = (o) => o.getWorldPosition(new T());
      const R = { hips: 0.14, spine: 0.13, chest: 0.14, neck: 0.06, head: 0.11, upperL: 0.05, upperR: 0.05, foreL: 0.045, foreR: 0.045, thighL: 0.08, thighR: 0.08, shinL: 0.06, shinR: 0.06 };
      const gripBy = {}, situ = {}; let near = 0, clipSlab = 0, clipRail = 0, inFoot = 0; const worst = {}, railBy = {}, shots = []; let shotLedge = null, shotN = 0;
      for (let n = 0; n < 60 * 360 && g.state !== 'clear'; n++) { g.step({ classic: bot() }); const ev = g.takeEvents(); __sky.handleEvents(ev); g.run.lives = 9;
        const pose = __sky.capture(g); W.update(dt, g, { mode: 'flat', noPip: true, interp: pose, sinceHit: 9, idle: 0, markers: [] }); W.updateFlatCamera(dt, pose.body, {});
        if (g.state !== 'play') continue;
        for (const sd of ['L', 'R']) { const h = g.climber.hands[sd]; if (h.hold == null || h.reach) continue; const hp = g.b.holds[h.hold], hw = wp(B['hand' + sd]), gd = Math.hypot(hw.x - hp.x, hw.y - (hp.y - 0.092)), k = hp.z ? hp.kind + 'Z' : 'wall', q = (gripBy[k] ||= { n: 0, max: 0, over3: 0, zMax: 0 }); q.n++; q.max = Math.max(q.max, +gd.toFixed(3)); if (gd > 0.03) q.over3++; if (gd > (q.worst?.gd ?? 0)) { const o = g.climber.hands[sd === 'L' ? 'R' : 'L'], oh = o.hold != null ? g.b.holds[o.hold] : null, ld = g.b.ledges.reduce((m, q2) => Math.abs(q2.y - hp.y) < Math.abs(m.y - hp.y) ? q2 : m, g.b.ledges[0] || { y: 99, x: 0 }); q.worst = { gd: +gd.toFixed(3), kind: hp.kind, rel: [+(hp.x - (ld?.x ?? 0)).toFixed(2), +(hp.y - (ld?.y ?? 0)).toFixed(2)], other: oh ? oh.kind + (oh.z ? 'Z' : '') : o.reach ? 'reach' : 'free', zh: +(C.zh ?? 0).toFixed(2), handZ: +hw.z.toFixed(2), lift: +(C.lift?.length() ?? 0).toFixed(2), t: +(n / 60).toFixed(1) }; } q.zMax = Math.max(q.zMax, +Math.abs(hw.z - (hp.z ?? 0.08) - 0.045).toFixed(3)); }
        const l = g.b.ledges.find((q) => Math.abs(pose.body.y - q.y) < 1.5 && Math.abs(pose.body.x - q.x) < 1.3); if (!l) continue; near++;
        if (Math.abs(pose.body.x - l.x) < 0.95) inFoot++;
        let cs = false, cr = false;
        for (const [k, rad] of Object.entries(R)) { const p = wp(B[k]);
          /* 骨は関節の位置なので、太さ（rad）の球が箱に入るかで見る */
          const dx = Math.max(0, Math.abs(p.x - l.x) - 0.95), dy = Math.max(0, (l.y - 0.16) - p.y, p.y - l.y), dz = Math.max(0, -p.z, p.z - 0.9), d = Math.hypot(dx, dy, dz);
          if (d < rad * 0.7) { cs = true; worst[k] = (worst[k] || 0) + 1; }
          const ry = Math.hypot(p.y - (l.y + 0.72), p.z - 0.86); if (Math.abs(p.x - l.x) < 0.95 && ry < rad * 0.7 + 0.025) { cr = true; railBy[k] = (railBy[k] || 0) + 1; } }
        if (cs) clipSlab++; if (cr) clipRail++;
        if (cs) { const hk = ['L', 'R'].map((sd) => { const h = g.climber.hands[sd]; const hp = h.hold != null ? g.b.holds[h.hold] : h.reach ? g.b.holds[h.reach.to] : null; return hp ? (h.reach ? '>' : '') + hp.kind + (hp.z ? 'Z' : '') + (hp.y - l.y).toFixed(2) : '-'; }).join(' '); const key = hk + ' | ' + Object.entries(R).filter(([k, rad]) => { const p = wp(B[k]); const dx = Math.max(0, Math.abs(p.x - l.x) - 0.95), dy = Math.max(0, (l.y - 0.16) - p.y, p.y - l.y), dz = Math.max(0, -p.z, p.z - 0.9); return Math.hypot(dx, dy, dz) < rad * 0.7; }).map(([k]) => k).join(','); (situ[key] ||= { n: 0, rel: +(pose.body.y - l.y).toFixed(2), zh: +(C.zh ?? 0).toFixed(2), feet: ['L', 'R'].map((sd) => { const f = C.feet?.[sd]; return f?.target ? [+(f.target.y - l.y).toFixed(2), +f.target.z.toFixed(2)] : null; }) }).n++; }
        if (shot && shotN < 8 && Math.abs(pose.body.x - l.x) < 0.95 && pose.body.y > l.y - 0.8 && pose.body.y < l.y + 1.6 && n % 12 === 0) { const c = W.camera, p = pose.body; c.position.set(p.x + 2.6, p.y + 0.2, 1.9); c.lookAt(p.x, p.y - 0.3, 0.3); c.updateMatrixWorld(); W.renderer.render(W.scene, c); shots.push(W.renderer.domElement.toDataURL('image/jpeg', 0.8)); shotN++; }
      }
      return { stage: g.def.ja, nearTicks: near, inFootprintTicks: inFoot, slabClipTicks: clipSlab, railClipTicks: clipRail, byBone: worst, railBy, gripBy, situations: Object.fromEntries(Object.entries(situ).sort((a, b) => b[1].n - a[1].n).slice(0, 8)), shots };
    }, !!process.env.SHOT);
    if (process.env.SHOT) { const fs = require('fs'); r.shots.forEach((u, i) => fs.writeFileSync(`${process.env.OUT || __dirname}/ledge-${idx}-${i}.jpg`, Buffer.from(u.split(',')[1], 'base64'))); }
    delete r.shots; out[idx] = r; await page.close(); }
  console.log(JSON.stringify(out)); await b.close(); })();
