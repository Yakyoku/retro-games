// 歩行者のすれ違い（横の間隔）・立ち止まり、2 人連れの並び方と話す向き（211 回目）を 60 秒数える
// 212 回目: 同じ向きの人との重なり（追い越し・引き返し・端からの出入り）、街路樹・街灯・バス停との最小の間隔、前の人に合わせて歩いている割合を追加。
// 213 回目: 犬の散歩（犬と人の最小の横の間隔・犬の前後の位置・においをかぐ時間・飼い主が待つ時間・引き綱の長さ）を追加。
// 環境変数 Q=light|pcHigh（画質＝人数）、STAGE=0..3（棟）
const Q = process.env.Q || 'light', STAGE = +(process.env.STAGE || 0);
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 640, height: 480 } });
  await page.addInitScript((q) => localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: q, markers: false })), Q);
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  await page.evaluate((st) => { __sky.show('select'); __sky.startRun(st); }, STAGE);
  await page.waitForFunction(() => __sky.game && !__sky.stageLoading && document.body.dataset.screen === 'play', null, { timeout: 240000, polling: 300 });
  const r = await page.evaluate(() => { __sky.paused = true; const W = __sky.world, C = W.city; W.update = () => {}; const ps = C.peopleState, n = C.nPeople, cam = W.camera;
    let minPass = 9, overlaps = 0, passes = 0, stopFrames = 0, frames = 0, maxTurn = 0; const near = new Map(), same = new Map(), om = {}; let fol = 0; const dog = { n: 0, minLatCm: 900, minObsCm: 900, lead: [9, -9], sniff: 0, wait: 0, leash: [9, 0], frames: 0 };
    const O = []; for (let x = -88; x <= 88; x += 16) if (Math.abs(x + 8) > C.heroW / 2 + 5) { O.push([x + 8, 23.2, 0.22, 0.22, 'tree']); O.push([x + 8, 3.8, 0.22, 0.22, 'treeNear']); } for (let x = -96; x <= 96; x += 16) { O.push([x, 23.15, 0.1, 0.1, 'pole']); if (Math.abs(x) >= 12) O.push([x, 3.5, 0.1, 0.1, 'poleNear']); } for (const w of C.walkObs || []) O.push([w.x, w.z, w.hx, w.hz, 'busStop']);
    const pr = { n: 0, dx: 0, dzMin: 9, dzMax: 0, vDiff: 0, talkFrames: 0, frames: 0 }; for (let f = 0; f < 60 * 60; f++) { C.update(1 / 60, cam); frames++;
      for (let i = 0; i < n; i++) { const p = ps[i]; if (p.pairOf == null) continue; const L = ps[p.pairOf]; pr.frames++; pr.dx = Math.max(pr.dx, Math.abs(p.x - L.x)); const dz = Math.abs((p.z + (p.dz || 0)) - (L.z + (L.dz || 0))); pr.dzMin = Math.min(pr.dzMin, dz); pr.dzMax = Math.max(pr.dzMax, dz); pr.vDiff = Math.max(pr.vDiff, Math.abs(p.v * p.s - L.v * L.s)); if ((p.talkS || 0) > 0.5) pr.talkFrames++; }
      for (const d of C.dogState || []) { const ow = ps[d.o], dz = ow.z + ow.dz + 0.5; if (Math.abs(d.x) > 70) continue; dog.frames++; dog.lead = [Math.min(dog.lead[0], d.lead), Math.max(dog.lead[1], d.lead)]; if (d.sniff > 0) dog.sniff++; if (ow.dogWait) dog.wait++;
        const L = Math.hypot(d.x + Math.sign(ow.v) * 0.2 - ow.x - Math.sign(ow.v) * 0.08, 0.49, dz - ow.z - ow.dz - 0.22); dog.leash = [Math.min(dog.leash[0], L), Math.max(dog.leash[1], L)];
        for (let j = 0; j < n; j++) { if (j === d.o) continue; const o = ps[j]; if (Math.abs(o.x - d.x) < 0.45) { dog.minLatCm = Math.min(dog.minLatCm, Math.abs(o.z + (o.dz || 0) - dz) * 100); } }
        for (const [ox, oz, hx, hz] of O) dog.minObsCm = Math.min(dog.minObsCm, Math.hypot(Math.max(0, Math.abs(d.x - ox) - hx - 0.25), Math.max(0, Math.abs(dz - oz) - hz)) * 100); }
      for (let i = 0; i < n; i++) { const p = ps[i]; if (Math.abs(p.x) > 70) continue; const zz = p.z + (p.dz || 0); if (p.pairOf == null && (p.folS ?? 1) < 0.9) fol++; for (const [ox, oz, hx, hz, k] of O) { const d = Math.hypot(Math.max(0, Math.abs(p.x - ox) - hx), Math.max(0, Math.abs(zz - oz) - hz)); om[k] = Math.min(om[k] ?? 9, d); }
        for (let j = i + 1; j < n; j++) { const o = ps[j]; if (o.v * p.v < 0 || Math.abs(o.z - p.z) > 0.9 || p.pairOf === j || o.pairOf === i || Math.abs(o.x - p.x) >= 0.4) continue; const k = i + ',' + j; same.set(k, Math.min(same.get(k) ?? 9, Math.abs((o.z + (o.dz || 0)) - zz))); } }
      for (let i = 0; i < n; i++) { const p = ps[i]; if (p.s < 0.2) stopFrames++;
        for (let j = i + 1; j < n; j++) { const o = ps[j]; if (o.v * p.v > 0 || Math.abs(o.z - p.z) > 0.9) continue; const dx = Math.abs(o.x - p.x);
          if (dx < 0.4) { const d = Math.abs((o.z + (o.dz || 0)) - (p.z + (p.dz || 0))); const k = i + ',' + j; near.set(k, Math.min(near.get(k) ?? 9, d)); } } } }
    for (const d of near.values()) { passes++; minPass = Math.min(minPass, d); if (d < 0.45) overlaps++; }
    pr.n = ps.filter((p) => p.pairOf != null).length; const sameOver = [...same.values()].filter((d) => d < 0.45).length; for (const k in om) om[k] = Math.round(om[k] * 100);
    dog.n = (C.dogState || []).length; const dogOut = { n: dog.n, minLateralCm: Math.round(dog.minLatCm), minObstacleCm: Math.round(dog.minObsCm), leadM: dog.lead.map((v) => +v.toFixed(2)), sniffShare: +(dog.sniff / Math.max(1, dog.frames)).toFixed(2), ownerWaitShare: +(dog.wait / Math.max(1, dog.frames)).toFixed(2), leashM: dog.leash.map((v) => +v.toFixed(2)) };
    return { dog: dogOut, sameDirOverlapsUnder45cm: sameOver, obstacleMinCm: om, followShare: +(fol / frames / n).toFixed(3), pairs: { n: pr.n, maxDxCm: Math.round(pr.dx * 100), dzCm: [Math.round(pr.dzMin * 100), Math.round(pr.dzMax * 100)], maxSpeedDiff: +pr.vDiff.toFixed(3), talkShare: +(pr.talkFrames / Math.max(1, pr.frames)).toFixed(2) }, n, passes, overlapsUnder45cm: overlaps, minLateralCm: Math.round(minPass * 100), stoppedShare: +(stopFrames / frames / n).toFixed(3) }; });
  console.log(JSON.stringify(r)); await b.close(); })();
