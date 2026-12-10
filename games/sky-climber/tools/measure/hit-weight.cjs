// 落下物の重さと当たり方で（壁にぶら下がった姿勢から）反応がどう変わるか: 同じ姿勢から impulse を与え、1 秒間の頭の沈み・腰の押され・当たった手の弾かれを測る（1/60 秒刻みで直接 update）
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 480, height: 270 } });
  await page.addInitScript(() => localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light' })));
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  await page.evaluate(() => { __sky.show('select'); __sky.startRun(0); });
  await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
  const r = await page.evaluate(async () => { __sky.paused = true; const C = __sky.world.climber, B = C.B;
    let last = null; const orig = C.update.bind(C); C.update = (dt, st) => { last = st; return orig(dt, st); };
    while (!last) await new Promise((r) => setTimeout(r, 50)); C.update = orig; /* 壁にぶら下がった姿勢を組み立てる: 体の高さ 3m、両手で 0.55m 上の保持点をつかむ（足は壁の足場を自動で探す） */
    const bx = last.body.x, base = { body: { ...last.body, y: 3.0 }, hands: { L: { ...last.hands.L, x: bx - 0.3, y: 3.55, held: true, reach: false, curl: 0.9 }, R: { ...last.hands.R, x: bx + 0.3, y: 3.55, held: true, reach: false, curl: 0.9 } } }, dt = 1 / 60, out = {};
    const wp = (o) => o.getWorldPosition(B.hips.position.clone());
    const run = (info) => { if (C.kick) { C.kick.L.x.set(0, 0, 0); C.kick.L.v.set(0, 0, 0); C.kick.R.x.set(0, 0, 0); C.kick.R.v.set(0, 0, 0); } const st = { ...last, body: { ...base.body }, hands: { L: { ...base.hands.L }, R: { ...base.hands.R } }, expr: 'calm', look: null, mode: 'climb', feet: undefined };
      for (let i = 0; i < 120; i++) orig(dt, st); const h0 = wp(B.head), p0 = wp(B.hips), w0 = wp(B.handR);
      C.impulse('hit', 'R', info); if (info.target === 'R') { st.hands.R = { ...st.hands.R, held: false, curl: 0.35 }; }
      let dip = 0, push = 0, hand = 0; let kick = 0; for (let i = 0; i < 60; i++) { orig(dt, st); if (C.kick) kick = Math.max(kick, C.kick.R.x.length()); dip = Math.min(dip, wp(B.head).y - h0.y); push = Math.max(push, wp(B.hips).distanceTo(p0)); hand = Math.max(hand, wp(B.handR).distanceTo(w0)); }
      return { headDipCm: +(dip * 100).toFixed(1), hipPushCm: +(push * 100).toFixed(1), handMoveCm: +(hand * 100).toFixed(1), kickCm: +(kick * 100).toFixed(1) }; };   /* kickCm: 当たった手のはじかれ（見た目の手の目標に足すずれ）の最大（210 回目） */
    for (const it of ['pot', 'bucket', 'bottle', 'can']) out['drop/' + it + '/body'] = run({ kind: 'drop', from: 'up', item: it, target: 'body' });
    out['drop/pot/handR'] = run({ kind: 'drop', from: 'up', item: 'pot', target: 'R' }); out['drop/can/handR'] = run({ kind: 'drop', from: 'up', item: 'can', target: 'R' });
    out['bird/handR'] = run({ kind: 'bird', from: 'left', target: 'R' }); out['crane/handR'] = run({ kind: 'crane', from: 'left', target: 'R' }); out['neon/handR'] = run({ kind: 'neon', from: 'left', target: 'R' });   /* 210 回目: 手のはじかれを物ごとに */ out['bird/body'] = run({ kind: 'bird', from: 'left', target: 'body' });
    out.pose = { bodyY: base.body.y, handY: 3.55, handR: wp(B.handR).toArray().map((v) => +v.toFixed(2)) }; return out; });
  for (const [k, v] of Object.entries(r)) console.log(k, JSON.stringify(v)); await b.close(); })();
