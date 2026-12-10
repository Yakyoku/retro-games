// 「動き」の計測に、足を置いてからかかとを下ろしきるまでの tick 数を足したもの
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
const fs = require('fs');
(async () => { const b = await launch(); const out = {};
  for (const idx of (process.env.IDX || '0,1').split(',').map(Number)) {
    const page = await b.newPage({ viewport: { width: 480, height: 270 } });
    await page.addInitScript((fs) => { globalThis.__FS = fs; }, Number(process.env.FS || 1));
    await page.addInitScript(() => { localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light' })); localStorage.setItem('skyclimber-yk.v1.progress', JSON.stringify({ cleared: { b1: true, b2: true, b3: true } })); });
    const o = await mount(page); await page.goto(o + '/index.html');
    await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
    await page.evaluate((i) => { __sky.show('select'); __sky.startRun(i); }, idx);
    await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
    out[idx] = await page.evaluate(async () => {
      const { classicBot } = await import('./src/core/bot.js'); const g = __sky.game, bot = classicBot(g); __sky.onClear = () => {}; __sky.paused = true;
      const W = __sky.world, C = W.climber, B = C.B, T = W.camera.position.constructor; const dt = 1 / 60;
      const wp = (o) => o.getWorldPosition(new T());
      const names = Object.keys(B); let prev = null, prev2 = null, prev3 = null; const accs = []; const jumps = []; const grip = []; const footErr = []; const exprLog = []; let lastExpr = null; const blinks = []; let blinkOpen = true, blinkStart = 0;
      const hits = []; const gbad = []; const win = []; const gdx = [], gdy = [], gdz = []; const hbad = []; const lat = []; const headAng = []; let prevHeadQ = null; const camV = []; let prevCam = null; const ys = []; const reachT = []; let pendIn = {}; const handPrev = {};
      let n = 0; let prevPose = __sky.capture(g);
      const blinkIdx = C.r.morph.blinkL;
      while (g.state !== 'clear' && n++ < 60 * 360) {
        const inp = bot(); g.step({ classic: inp }); const ev = g.takeEvents(); __sky.handleEvents(ev); g.run.lives = 9; __sky.sinceHit = (__sky.sinceHit ?? 9) + dt; __sky.idle = 0;
        const pose = __sky.capture(g);
        const FS = globalThis.__FS || 1; if (n % FS) continue; const dtR = dt * FS;   /* 描画は FS tick に 1 回（2 なら 30fps） */
        W.update(dtR, g, { mode: 'flat', noPip: true, interp: pose, sinceHit: __sky.sinceHit, idle: 0, markers: [] }); W.updateFlatCamera(dtR, pose.body, {});
        const t = g.time;
        { const C2 = W.climber; globalThis.__toe = globalThis.__toe || { land: [], rest: [], pt: {} }; for (const S of ['L', 'R']) { const f = C2.feet[S]; const rel = wp(B['toe' + S]).y - wp(B['foot' + S]).y; const pt = globalThis.__toe.pt[S];
          if (pt != null && pt < 1 && f.t >= 1 && !f.dangle) globalThis.__toe.land.push(rel); else if (f.t >= 1 && pt >= 1 && !f.dangle && Math.random() < 0.05) globalThis.__toe.rest.push(rel); globalThis.__toe.pt[S] = f.t; } }
        { const hL = g.climber.hands.L, hR = g.climber.hands.R; const one = (hL.reach ? 1 : 0) + (hR.reach ? 1 : 0) === 1; if (one && g.state === 'play') { const sg = hR.reach ? 1 : -1, sm = wp(B.upperL).add(wp(B.upperR)).multiplyScalar(0.5); (globalThis.__diag = globalThis.__diag || []).push((wp(B.hips).x - sm.x) * sg); } }
        for (const e of ev) { if (e.type === 'hit') hits.push({ t, side: e.side, kind: e.kind, x: e.x, bx: g.climber.body.x, startHip: wp(B.hips).toArray() }); if (e.type === 'reach') { pendIn[e.side] = { t, p: wp(B['hand' + e.side]) }; } }
        for (const s of ['L', 'R']) { const pi = pendIn[s]; if (pi && !pi.done) { const d = wp(B['hand' + s]).distanceTo(pi.p); if (d > 0.01) { lat.push(+(t - pi.t).toFixed(3)); pi.done = true; } } }
        // 骨の 1 tick 移動（体全体の移動を引いた相対）
        const hipW = wp(B.hips); const cur = {}, curW = {}; for (const k of names) { curW[k] = wp(B[k]); cur[k] = curW[k].clone().sub(hipW); }
        if (globalThis.__w3) { const [p1, p2, p3] = globalThis.__w3; for (const k of names) { const j = Math.hypot(curW[k].x - 3 * p1[k].x + 3 * p2[k].x - p3[k].x, curW[k].y - 3 * p1[k].y + 3 * p2[k].y - p3[k].y, curW[k].z - 3 * p1[k].z + 3 * p2[k].z - p3[k].z); if (j > 0.01 && g.state === 'play') { /* 世界座標の 3 階差（198 回目）: 腰からの位置で数えると、保持点に止まっている手も腰の動きで数えられるため並べて見る */ const J = (globalThis.__jw = globalThis.__jw || {}); J[k] = (J[k] || 0) + 1; J._all = (J._all || 0) + 1; } } }
        globalThis.__w3 = globalThis.__w3 ? [curW, globalThis.__w3[0], globalThis.__w3[1]] : null; if (!globalThis.__w3) globalThis.__w3i = (globalThis.__w3i || []).concat([curW]); if (!globalThis.__w3 && globalThis.__w3i.length >= 3) { const a = globalThis.__w3i; globalThis.__w3 = [a[2], a[1], a[0]]; }
        if (prev && prev2 && prev3 && g.state === 'play') { for (const k of names) { const j = Math.hypot(cur[k].x - 3 * prev[k].x + 3 * prev2[k].x - prev3[k].x, cur[k].y - 3 * prev[k].y + 3 * prev2[k].y - prev3[k].y, cur[k].z - 3 * prev[k].z + 3 * prev2[k].z - prev3[k].z); if (j > 0.01) { const J = (globalThis.__jk = globalThis.__jk || {}); J[k] = (J[k] || 0) + 1; J._all = (J._all || 0) + 1; } } }   /* 加速度の変わり目（3 階差 1cm 超＝速さが約 0.6m/秒 以上急に変わる）。腰からの位置で数える（194 回目） */
        if (prev && prev2 && g.state === 'play') { for (const k of names) { const a = Math.hypot(cur[k].x - 2 * prev[k].x + prev2[k].x, cur[k].y - 2 * prev[k].y + prev2[k].y, cur[k].z - 2 * prev[k].z + prev2[k].z); if (a > 0.015) { /* 加速度の跳ね: 1 tick の 2 階差が 1.5cm 超（約 54m/s²）。速い手の伸ばしそのものは数えず、速さの急な変わり目だけを数える（192 回目） */ const A = (globalThis.__acc = globalThis.__acc || {}); A[k] = (A[k] || 0) + 1; } } }
        if (prev && g.state === 'play') { let mx = 0, mk = ''; for (const k of names) { const d = cur[k].distanceTo(prev[k]); if (d > mx) { mx = d; mk = k; } } jumps.push([mx, mk, +t.toFixed(2), g.climber.hands.L.hold != null, g.climber.hands.R.hold != null, !!g.climber.hands.L.reach, !!g.climber.hands.R.reach, +(C.lift ? C.lift.length() : 0).toFixed(2), /shin|foot|toe/.test(mk) ? (() => { const S = mk.slice(-1), f = C.feet[S]; return { dang: f.dangle, ft: +f.t.toFixed(2), pos: f.pos.toArray().map((v) => +v.toFixed(2)), tgt: f.target.toArray().map((v) => +v.toFixed(2)), thigh: wp(B['thigh' + S]).toArray().map((v) => +v.toFixed(2)), knee: wp(B['shin' + S]).toArray().map((v) => +v.toFixed(2)) }; })() : null]);
          if (prev2) { let ma = 0, mak = ''; for (const k of names) { const a = cur[k].clone().sub(prev[k]).sub(prev[k].clone().sub(prev2[k])).length(); if (a > ma) { ma = a; mak = k; } } accs.push([ma, mak]); if (ma > 0.03 && mak.startsWith('fore')) { const S = mak.slice(-1), h = g.climber.hands[S], up = cur['upper' + S], hd = cur['hand' + S]; const ext = up.distanceTo(hd) / (W.climber.lenArm[0] + W.climber.lenArm[1]); (globalThis.__sp = globalThis.__sp || []).push({ a: +ma.toFixed(3), ext: +ext.toFixed(2), held: h.hold != null, reach: !!h.reach, nheld: (g.climber.hands.L.hold != null) + (g.climber.hands.R.hold != null), handA: +cur['hand' + S].clone().sub(prev['hand' + S]).sub(prev['hand' + S].clone().sub(prev2['hand' + S])).length().toFixed(3), upA: +up.clone().sub(prev['upper' + S]).sub(prev['upper' + S].clone().sub(prev2['upper' + S])).length().toFixed(3) }); } } }
        prev3 = prev2; prev2 = prev; prev = cur;
        // つかんでいる手と保持点の距離
        if (g.state === 'play') for (const s of ['L', 'R']) { const h = g.climber.hands[s]; if (h.hold == null || h.reach) continue; const hp = g.b.holds[h.hold]; const hw = wp(B['hand' + s]); const go = (__sky.world.gripOff && __sky.world.gripOff[s]) || { x: 0, y: 0 }; const gd = Math.hypot(hw.x - hp.x - go.x, hw.y - (hp.y + go.y - 0.092)); grip.push(gd); gdx.push(hw.x - hp.x - go.x); gdy.push(hw.y - (hp.y + go.y - 0.092)); gdz.push(hw.z); if (gd > 0.02 && gbad.length < 40) gbad.push({ lift: +(W.climber.lift ? W.climber.lift.length() : 0).toFixed(3), fixS: +(W.climber.fixS ? W.climber.fixS.length() : 0).toFixed(3), nheld: (g.climber.hands.L.hold != null) + (g.climber.hands.R.hold != null), armRatio: +(wp(B['upper' + s]).distanceTo(new hw.constructor(hp.x, hp.y - 0.092, 0.125)) / (W.climber.lenArm[0] + W.climber.lenArm[1])).toFixed(2), other: (g.climber.hands[s === 'L' ? 'R' : 'L'].hold != null),  t: +t.toFixed(2), s, gd: +gd.toFixed(2), hold: [hp.x, hp.y], ip: [pose.hands[s].x, pose.hands[s].y], body: [+pose.body.x.toFixed(2), +pose.body.y.toFixed(2)], hw: [+hw.x.toFixed(2), +hw.y.toFixed(2)], sh: wp(B['upper' + s]).toArray().map((v) => +v.toFixed(2)), st: g.state }); }
        // かかとを下ろす時間: 壁の足場に置いた（f.t が 1 になった）tick から、足の傾きが置いたあとの値の 90% まで戻るまで
        { const H = globalThis.__heel = globalThis.__heel || { pend: {}, res: [], prevT: {} }; for (const s of ['L', 'R']) { const f = C.feet[s], onW = !!(f.target && !f.dangle) && f.tilt != null;
          if (H.prevT[s] != null && H.prevT[s] < 1 && f.t >= 1 && onW) H.pend[s] = { t0: n, a0: f.tilt, min: f.tilt };
          const p = H.pend[s]; if (p) { p.min = Math.min(p.min, f.tilt); const fin = 0.25; if (Math.abs(f.tilt - fin) < 0.1 * Math.abs(fin - p.a0) || f.t < 1) { if (f.t >= 1) H.res.push({ ticks: n - p.t0, from: +p.a0.toFixed(2) }); delete H.pend[s]; } } H.prevT[s] = f.t; } }
        // 足と足場
        if (g.state === 'play') for (const s of ['L', 'R']) { const f = C.feet[s]; if (f.t >= 1 && f.target && !f.dangle) footErr.push(wp(B['foot' + s]).distanceTo(f.target)); }
        // 表情
        const exn = W.exprCur || 'calm'; const exRaw = (() => { const st = g.state; if (st === 'fall' || st === 'grace') return 'fall'; if (__sky.sinceHit < 0.7) return 'surprise'; if (st === 'mantle' || st === 'clear') return 'joy'; if (g.climber.hands.L.reach || g.climber.hands.R.reach) return 'reach'; if (g.climber.heldCount() === 1) return 'strain'; return 'calm'; })();
        if (exRaw !== globalThis.__lr) { globalThis.__rawN = (globalThis.__rawN || 0) + 1; globalThis.__lr = exRaw; }
        if (exn !== lastExpr) { exprLog.push([+t.toFixed(2), exn]); lastExpr = exn; }
        const bl = C.r.mesh.morphTargetInfluences[blinkIdx]; if (blinkOpen && bl > 0.7) { blinkOpen = false; blinks.push({ t, dur: 0 }); blinkStart = t; } else if (!blinkOpen && bl < 0.3) { blinkOpen = true; blinks[blinks.length - 1].dur = +(t - blinkStart).toFixed(3); }
        const hq = B.head.getWorldQuaternion(new (B.head.quaternion.constructor)()); if (prevHeadQ) { const a = hq.angleTo(prevHeadQ) / dtR * 180 / Math.PI; headAng.push(a); if (a > 1000 && hbad.length < 12) hbad.push({ t: +t.toFixed(2), a: Math.round(a), expr: lastExpr, look: C.sp.look.x ? C.sp.look.x.toArray().map((v) => +v.toFixed(2)) : null, head: wp(B.head).toArray().map((v) => +v.toFixed(2)) }); } prevHeadQ = hq;
        const cp = W.camera.position.clone(); if (prevCam) { const vv = cp.clone().sub(prevCam).divideScalar(dtR); camV.push(vv.length()); if (globalThis.__pv) (globalThis.__ca = globalThis.__ca || []).push(vv.distanceTo(globalThis.__pv) / dtR); globalThis.__pv = vv; } prevCam = cp; if (g.state === 'play') (globalThis.__ld = globalThis.__ld || []).push(W.camLead ? W.camLead.y : 0);
        ys.push([t, g.climber.body.y]); if (t > 25.55 && t < 25.85) win.push([+t.toFixed(2), +(C.lift.x).toFixed(3), +(C.lift.y).toFixed(3), +(C.fixS ? C.fixS.x : 0).toFixed(3), +(C.fixS ? C.fixS.y : 0).toFixed(3), +hipW.x.toFixed(3), +hipW.y.toFixed(3), +pose.body.y.toFixed(3), +pose.hands.L.y.toFixed(2), +pose.hands.R.y.toFixed(2)]);
      }
      const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(4) : null; };
      const jm = jumps.map((j) => j[0]); const big = jumps.filter((j) => j[0] > 0.05); const bigBy = {}; for (const [d, k] of big) bigBy[k] = (bigBy[k] || 0) + 1;
      const bi = blinks.slice(1).map((x, i) => x.t - blinks[i].t);
      const dur = g.time; const climbV = (g.climber.body.y - ys[0][1]) / dur;
      // 片手保持中の 1 m 上がる区間ごとの速さ
      const dg = (globalThis.__diag || []).slice().sort((a, b) => a - b); globalThis.__diag = [];
      const TT = globalThis.__toe || { land: [], rest: [] }; globalThis.__toe = null; const md = (a) => { a = a.slice().sort((x, y) => x - y); return +((a[a.length >> 1] || 0) * 100).toFixed(1); };
      const SP = globalThis.__sp || []; globalThis.__sp = null;
      return { shinPops: SP, toe: { lands: TT.land.length, landRelCm: md(TT.land), restRelCm: md(TT.rest), toeLowerShare: +(TT.land.filter((x) => x < md(TT.rest) / 100 - 0.01).length / Math.max(1, TT.land.length)).toFixed(2) }, diag: { n: dg.length, p50cm: +(dg[dg.length >> 1] * 100).toFixed(1), oppShare: +(dg.filter((x) => x < -0.01).length / Math.max(1, dg.length)).toFixed(2) }, stage: g.def.ja, state: g.state, ticks: n, time: +dur.toFixed(1), height: +g.climber.body.y.toFixed(1), climbV: +climbV.toFixed(3),
        jerkW: (() => { const a = globalThis.__jw || {}; globalThis.__jw = {}; globalThis.__w3 = null; globalThis.__w3i = []; return a; })(), jerk: (() => { const a = globalThis.__jk || {}; globalThis.__jk = {}; return a; })(), acc: (() => { const a = globalThis.__acc || {}; globalThis.__acc = {}; return a; })(), jump: { p50: q(jm, .5), p99: q(jm, .99), max: q(jm, 1), over5cm: big.length, bigBy },
        grip: { n: grip.length, p50: q(grip, .5), p95: q(grip, .95), max: q(grip, 1) },
        foot: { n: footErr.length, p50: q(footErr, .5), p95: q(footErr, .95), max: q(footErr, 1) },
        latency: { n: lat.length, p50: q(lat, .5), max: q(lat, 1) },
        blink: { n: blinks.length, perMin: +(blinks.length / dur * 60).toFixed(1), intMin: q(bi, 0), intP50: q(bi, .5), intMax: q(bi, 1), durP50: q(blinks.map((x) => x.dur).filter((x) => x > 0), .5) },
        expr: { kinds: [...new Set(exprLog.map((x) => x[1]))], changes: exprLog.length, rawChanges: globalThis.__rawN, minHold: Math.min(...exprLog.slice(1).map((x, i) => x[0] - exprLog[i][0])), first: exprLog.slice(0, 12) },
        headDegPerS: { p50: q(headAng, .5), p99: q(headAng, .99), max: q(headAng, 1) },
        heel: (() => { const r = (globalThis.__heel || { res: [] }).res, t = r.map((x) => x.ticks); return { n: r.length, ticksP50: q(t, .5), ticksP10: q(t, .1), ticksP90: q(t, .9), fromP50: q(r.map((x) => x.from), .5) }; })(), camMps: { p50: q(camV, .5), p99: q(camV, .99), max: q(camV, 1) }, camAcc: { p50: q(globalThis.__ca || [], .5), p99: q(globalThis.__ca || [], .99), max: q(globalThis.__ca || [], 1) }, leadY: { p50: q(globalThis.__ld || [], .5), p90: q(globalThis.__ld || [], .9), min: q(globalThis.__ld || [], 0) },
        pop: (() => { const am = accs.map((a) => a[0]); const by = {}; for (const [a, k] of accs) if (a > 0.03) by[k] = (by[k] || 0) + 1; return { p50: q(am, .5), p99: q(am, .99), max: q(am, 1), over3cm: accs.filter((a) => a[0] > 0.03).length, by }; })(), gsign: { dx: [q(gdx, .05), q(gdx, .5), q(gdx, .95)], dy: [q(gdy, .05), q(gdy, .5), q(gdy, .95)], z: [q(gdz, .05), q(gdz, .5), q(gdz, .95)] }, topJ: [...jumps].sort((a, b) => b[0] - a[0]).slice(0, 8).map((j) => [+j[0].toFixed(3), ...j.slice(1)]), win, hits: hits.length, gbad, hbad };
    });
    console.log(idx, JSON.stringify(out[idx])); await page.close(); }
  fs.writeFileSync(__dirname + '/motion-out.json', JSON.stringify(out, null, 1));
  await b.close(); })();
