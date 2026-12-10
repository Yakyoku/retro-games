// つかむ瞬間の余韻を単独で測る: 壁にぶら下がった姿勢で impulse('grab') だけを与え、1 秒間の沈み・体の揺れ・頭の上下の山・収まるまでの tick・行き過ぎの回数を数える
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 480, height: 270 } });
  await page.addInitScript(() => localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light' })));
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  await page.evaluate(() => { __sky.show('select'); __sky.startRun(0); });
  await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
  const r = await page.evaluate(async () => { __sky.paused = true; const C = __sky.world.climber, B = C.B;
    let last = null; const orig = C.update.bind(C); C.update = (dt, st) => { last = st; return orig(dt, st); };
    while (!last) await new Promise((r) => setTimeout(r, 50)); C.update = orig; /* 壁にぶら下がった姿勢を組み立てる: 体の高さ 3m、両手で 0.42m 上の保持点をつかむ（ゲームの両手保持の標準）（足は壁の足場を自動で探す） */
    const bx = last.body.x, base = { body: { ...last.body, y: 3.0 }, hands: { L: { ...last.hands.L, x: bx - 0.3, y: 3.42, held: true, reach: false, curl: 0.9 }, R: { ...last.hands.R, x: bx + 0.3, y: 3.42, held: true, reach: false, curl: 0.9 } } }, dt = 1 / 60, out = {};
    const wp = (o) => o.getWorldPosition(B.hips.position.clone());
    const run = (side) => { const st = { ...last, body: { ...base.body }, hands: { L: { ...base.hands.L }, R: { ...base.hands.R } }, expr: 'calm', look: null, mode: 'climb', feet: undefined };
      for (let i = 0; i < 120; i++) orig(dt, st); const h0 = wp(B.head), p0 = wp(B.hips); C.impulse('grab', side); const d = [], rl = [], hy = [], cy = [];
      for (let i = 0; i < 60; i++) { orig(dt, st); d.push(C.sp.dip.x); rl.push(C.sp.roll.x); hy.push(wp(B.head).y - h0.y); cy.push(C.catchY || 0); }
      const an = (a) => { const pk = a.reduce((m, v, i) => (Math.abs(v) > Math.abs(a[m]) ? i : m), 0), P = Math.abs(a[pk]); let settle = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i]) > 0.1 * P) settle = i + 1; let sw = 0; for (let i = 1; i < a.length; i++) if (Math.sign(a[i]) !== Math.sign(a[i - 1]) && Math.abs(a[i]) > 0.1 * P) sw++; return { peakTick: pk, settleTicks: settle, overshoots: sw, peak: +P.toFixed(4) }; };
      return { catchCm: { ...an(cy), peakCm: +(Math.max(...cy.map(Math.abs)) * 100).toFixed(2) }, dip: an(d), roll: an(rl), headY: { ...an(hy), peakCm: +(Math.max(...hy.map(Math.abs)) * 100).toFixed(1) } }; };
    out.L = run('L'); out.R = run('R');
    out.pose = { bodyY: base.body.y, handY: 3.42, handR: wp(B.handR).toArray().map((v) => +v.toFixed(2)) }; return out; });
  for (const [k, v] of Object.entries(r)) console.log(k, JSON.stringify(v)); await b.close(); })();
