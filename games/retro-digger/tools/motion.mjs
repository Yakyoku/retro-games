// 「動き」の観点の計測（node tools/motion.mjs）。採点の根拠になる数値を、描画と同じ式・ゲームの模擬から出す。
// 2026-12-09 作成。結果は progress-data.js の motion に写す。人の実機プレイは使わない。
import { RULES, TUNE2D, TUNE3D, DIFFICULTIES } from '../shared/config.js';
import { createGame2D, step, edgeOpen } from '../shared/game2d.js';
import { createGame3D, step3d } from '../shared/game3d.js';
import { makeScore, blinkOpen, BLINK_LEN, stepLanded, spreadOffsets, tunnelLimit } from '../shared/rules.js';
import { heroFeet, HERO_FOOT_A, HERO_DUTY, HERO_STRIDE, HERO_REST } from '../shared/sprites2d.js';

const dt = RULES.tick, out = {};
const r2 = (v) => Math.round(v * 100) / 100;

// 1. 歩き（2D 主人公）: 12/9 から足の周期は歩いた距離に結びつく（heroFeet）。接地中の足の地面に対する滑りを 1/60 秒ごとに測る
{
  const v = TUNE2D.playerSpeed, U = 1.28 * 1.12; // 描画の 1 単位＝U セル
  let prev = null, slip = 0, n = 0, lands = 0;
  for (let i = 0; i < 600; i++) {
    const walk = i * v * dt / U, F = heroFeet(walk, 0), cur = [walk - 0.1 + F.a[0], walk + 0.1 + F.b[0]];
    if (prev) for (const k of [0, 1]) if (F.grounded[k] && prev.g[k]) { slip += Math.abs(cur[k] - prev.x[k]) * U; n++; }
    if (prev && F.grounded[0] && !prev.g[0]) lands++;
    prev = { x: cur, g: F.grounded };
  }
  const stepsPerSec = lands / 10 * 2, stride = v / stepsPerSec;
  out.walk2d = { speedCellsPerSec: v, stepsPerSec: r2(stepsPerSec), bodyTravelPerStep: r2(stride), footSweepPerStep: r2(2 * HERO_FOOT_A * U), dutyFactor: HERO_DUTY, meanSlipCellsPerSec: r2(n ? slip / n / dt : 0) };
  // 敵（2D プクモ）: 跳ねる周期 |sin(anim*8)| = π/8 秒、足の前後 ±0.06
  const ev = TUNE2D.enemySpeed;
  out.walkEnemy2d = { speedCellsPerSec: ev, hopPeriodSec: r2(Math.PI / 8), travelPerHop: r2(ev * Math.PI / 8), footSweep: 0.12 };
  // 3D の敵: プクモ 跳ね |sin(anim*8)|・足 ±0.12m、ボイラン 足は動かない（左右に揺れるだけ）
  out.walkEnemy3d = { chaserSpeed: TUNE3D.enemySpeed, chaserTravelPerHopM: r2(TUNE3D.enemySpeed * Math.PI / 8), chaserFootSweepM: 0.24, fireSpeed: r2(TUNE3D.enemySpeed * 0.85), fireFootSweepM: 0 };
}

// 3. 向き変え: 2D は face の切り替えで絵が 1 コマで反転（180°）。3D の敵は体の向きを毎フレーム d*min(1,dt*8) で寄せる
{
  let yaw = 0, maxStep = 0; const target = Math.PI / 2; let frames = 0;
  while (Math.abs(target - yaw) > 0.05 && frames < 300) { const d = target - yaw; const s = d * Math.min(1, (1 / 60) * 8); maxStep = Math.max(maxStep, Math.abs(s)); yaw += s; frames++; }
  out.turn = { flip2dDegPerFrame: 180, enemy3dMaxDegPerFrame: r2(maxStep * 180 / Math.PI), enemy3dSecTo90: r2(frames / 60) };
}

// 9. 動きのつなぎ: 2D 主人公が止まると HERO_REST 秒で足が休みの姿勢へ戻る。1 コマの最大の跳び（セル）
{
  const U = 1.28 * 1.12; let maxJump = 0, maxBob = 0;
  for (let w = 0; w < HERO_STRIDE; w += 0.01) { let last = heroFeet(w, 0);
    for (let s = dt; s < HERO_REST + 0.05; s += dt) { const F = heroFeet(w, s); maxJump = Math.max(maxJump, Math.abs(F.a[0] - last.a[0]) * U, Math.abs(F.b[0] - last.b[0]) * U); maxBob = Math.max(maxBob, Math.abs(F.bob - last.bob) * U); last = F; } }
  out.transition = { heroStopFootJumpCells: r2(maxJump), heroStopBobJumpCells: r2(maxBob), heroRestSec: HERO_REST };
}

// 11. 操作への反応: 入力した次の tick で動く（固定 60Hz）。加速・減速の時間
{
  const g = createGame2D({ difficulty: 'normal', stageIndex: 0, score: makeScore(), seed: 1 });
  let i = 0; while (g.phase !== 'play' && i++ < 600) step(g, { dir: null, pump: false });
  const x0 = g.player.x, y0 = g.player.y; let frames = 0, speeds = [];
  const dirs = ['left', 'right', 'up', 'down']; let d = dirs.find((k) => { const c = { ...g.player }; step(g, { dir: k, pump: false }); const moved = g.player.x !== c.x || g.player.y !== c.y; Object.assign(g.player, c); return moved; }) || 'left';
  let px = g.player.x, py = g.player.y;
  for (let k = 0; k < 12; k++) { step(g, { dir: d, pump: false }); frames++; const sp = Math.hypot(g.player.x - px, g.player.y - py) / dt; speeds.push(r2(sp)); px = g.player.x; py = g.player.y; }
  const firstMove = speeds.findIndex((s) => s > 0) + 1;
  out.response = { framesToFirstMove: firstMove, msToFirstMove: Math.round(firstMove * dt * 1000), speedFrames1to6: speeds.slice(0, 6), accelFramesTo90pct: speeds.findIndex((s) => s >= 0.9 * TUNE2D.playerSpeed) + 1, x0, y0, dir: d };
}

// 13. ほかのキャラ: 敵同士の重なり（2D・3D 全 6 面、主人公は無敵で立ち止まる）
{
  let over2 = 0, frames2 = 0, over3 = 0, frames3 = 0;
  for (let st = 0; st < 6; st++) {
    const g = createGame2D({ difficulty: 'normal', stageIndex: st, score: makeScore(), seed: 3 });
    for (let i = 0; i < 60 / dt; i++) { g.player.guard = 99; step(g, { dir: null, pump: false }); const es = g.enemies.filter((e) => e.alive && e.state !== 'ghost' && e.state !== 'ghostWarn'); frames2++; for (let a = 0; a < es.length; a++) for (let b = a + 1; b < es.length; b++) if (Math.hypot(es[a].x - es[b].x, es[a].y - es[b].y) < 0.6) { over2++; } }
    const h = createGame3D({ difficulty: 'normal', stageIndex: st, score: makeScore(), seed: 3 });
    for (let i = 0; i < 60 / dt; i++) { h.player.guard = 99; step3d(h, { move: [0, 0], aim: null, trigger: false, step: null, locomoting: false, body: null }); const es = h.enemies.filter((e) => e.alive && e.state !== 'ghost' && e.state !== 'ghostWarn'); frames3++; for (let a = 0; a < es.length; a++) for (let b = a + 1; b < es.length; b++) if (Math.hypot(es[a].x - es[b].x, es[a].z - es[b].z) < TUNE3D.enemyRadius * 2 * 0.8) over3++; }
  }
  // 12/9: 描く位置（見た目だけ押し離した位置）での重なりも数える
  let vis2 = 0, vis3 = 0, wall2 = 0;
  for (let st = 0; st < 6; st++) {
    const g = createGame2D({ difficulty: 'normal', stageIndex: st, score: makeScore(), seed: 3 });
    for (let i = 0; i < 60 / dt; i++) { g.player.guard = 99; step(g, { dir: null, pump: false }); const es = g.enemies.filter((e) => e.alive && e.state !== 'ghost' && e.state !== 'ghostWarn' && e.state !== 'pop' && e.state !== 'crushed'); const sp = spreadOffsets(es, (e) => [e.x, e.y], 0.9, 0.42, (e) => { const c = Math.round(e.x), r = Math.round(e.y); return (dx, dy) => edgeOpen(g.board, c, r, c + dx, r + dy) || Math.abs(dx ? e.x - c : e.y - r) > 0.05; }); for (const e of es) { const [ox, oy] = sp.get(e), c = Math.round(e.x), r = Math.round(e.y); if ((Math.abs(oy) > 0.05 && Math.abs(e.y + oy - r) > 0.05 && !edgeOpen(g.board, c, r, c, r + Math.sign(oy)) && Math.abs(e.y - r) < 0.05) || (Math.abs(ox) > 0.05 && Math.abs(e.x - c) < 0.05 && !edgeOpen(g.board, c, r, c + Math.sign(ox), r))) wall2++; } const P2 = (e) => [e.x + sp.get(e)[0], e.y + sp.get(e)[1]]; for (let a = 0; a < es.length; a++) for (let b = a + 1; b < es.length; b++) { const A = P2(es[a]), B = P2(es[b]); if (Math.hypot(A[0] - B[0], A[1] - B[1]) < 0.6) vis2++; } }
    const h = createGame3D({ difficulty: 'normal', stageIndex: st, score: makeScore(), seed: 3 });
    for (let i = 0; i < 60 / dt; i++) { h.player.guard = 99; step3d(h, { move: [0, 0], aim: null, trigger: false, step: null, locomoting: false, body: null }); const es = h.enemies.filter((e) => e.alive && e.state !== 'ghost' && e.state !== 'ghostWarn' && e.state !== 'pop' && e.state !== 'crushed'); const sp = spreadOffsets(es, (e) => [e.x, e.z], 0.75 * TUNE3D.cell, 0.3 * TUNE3D.cell); const P3 = (e) => [e.x + sp.get(e)[0], e.z + sp.get(e)[1]]; for (let a = 0; a < es.length; a++) for (let b = a + 1; b < es.length; b++) { const A = P3(es[a]), B = P3(es[b]); if (Math.hypot(A[0] - B[0], A[1] - B[1]) < TUNE3D.enemyRadius * 2 * 0.8) vis3++; } }
  }
  out.crowdDrawn = { overlapPct2d: r2(vis2 / frames2 * 100), overlapPct3d: r2(vis3 / frames3 * 100), wallPct2d: r2(wall2 / frames2 * 100) };
  out.crowd = { overlapPairFrames2d: over2, frames2d: frames2, overlapPct2d: r2(over2 / frames2 * 100), overlapPairFrames3d: over3, frames3d: frames3, overlapPct3d: r2(over3 / frames3 * 100) };
}

// 21. まばたき: 主人公 floor(t*0.7)%5==0 かつ (t*0.7)%1<0.12 → 約 7.1 秒ごと・0.17 秒。敵 2.6 秒ごと・0.13 秒（一定）
{
  // 12/9 から rules.js の blinkOpen（ばらばらの間隔・2 回続けることもある・なめらかに閉じて開く）
  const measure = (seed) => { const st = []; let prev = 1; for (let i = 0; i < 60 * 600; i++) { const o = blinkOpen(i / 60, seed); if (o < 0.5 && prev >= 0.5) st.push(i / 60); prev = o; }
    const g = st.slice(1).map((v, i) => v - st[i]); const m = g.reduce((a, b) => a + b, 0) / g.length; const sd = Math.sqrt(g.reduce((a, b) => a + (b - m) ** 2, 0) / g.length);
    return { blinksPer10min: st.length, meanGapSec: r2(m), sdGapSec: r2(sd), minGapSec: r2(Math.min(...g)), maxGapSec: r2(Math.max(...g)) }; };
  let maxStep = 0; for (let i = 1; i < 60 * 60; i++) maxStep = Math.max(maxStep, Math.abs(blinkOpen(i / 60, 0.37) - blinkOpen((i - 1) / 60, 0.37)));
  out.blink = { hero: measure(0.37), enemy: measure(1), lengthSec: r2(BLINK_LEN), maxOpenStepPerFrame: r2(maxStep), variance: 'ばらばら（2 割は 2 回続ける）' };
}

// 17. 大きさと速さ（3D はメートル、2D はセル＝体の大きさほど）
{
  const eye = TUNE3D.eye, heroH = eye + 0.12;
  out.scale = {
    hero3d: { heightM: r2(heroH), moveMps: TUNE3D.moveSpeed, heightsPerSec: r2(TUNE3D.moveSpeed / heroH), realWalkHeightsPerSec: 0.8 },
    chaser3d: { heightM: 1.2, moveMps: TUNE3D.enemySpeed, heightsPerSec: r2(TUNE3D.enemySpeed / 1.2) },
    fire3d: { heightM: 1.3, moveMps: r2(TUNE3D.enemySpeed * 0.85), heightsPerSec: r2(TUNE3D.enemySpeed * 0.85 / 1.3) },
    rock3d: { accelMps2: 22, maxMps: TUNE3D.rockFall, gRatio: r2(22 / 9.8) },
    hero2d: { heightsPerSec: TUNE2D.playerSpeed }, enemy2d: { heightsPerSec: TUNE2D.enemySpeed }, rock2d: { cellsPerSec: TUNE2D.rockFall, accel: 'なし（一定）' },
  };
}

// 26. 足音: 12/9 から、いちばん近い敵の足が床に着いた瞬間（stepLanded）に鳴らす。ゲームを 60 秒動かし、鳴った時刻と着地のずれを測る
{
  const g = createGame2D({ difficulty: 'normal', stageIndex: 0, score: makeScore(), seed: 3 }); g.player.guard = 1e9;
  const offs = [], gaps = []; let last = null;
  for (let i = 0; i < 60 * 60; i++) { step(g, { dir: null }); if (g.phase !== 'play') continue;
    const w = g.enemies.filter((e) => e.alive && e.state === 'walk'); const landed = new Set(w.filter((e) => stepLanded(e))); if (!w.length) continue;
    const P = g.player, n = w.reduce((a, b) => (Math.hypot(a.x - P.x, a.y - P.y) < Math.hypot(b.x - P.x, b.y - P.y) ? a : b));
    if (landed.has(n)) { const per = n.type === 'fire' ? Math.PI / 7 : Math.PI / 8, ph = ((n.anim % per) + per) % per; offs.push(ph); const t = i * dt; if (last !== null) gaps.push(t - last); last = t; } }
  out.footstep = { sounds: offs.length, maxOffsetFromLandingSec: r2(Math.max(...offs)), meanGapSec: r2(gaps.reduce((a, b) => a + b, 0) / gaps.length) };
}


// 32. 通り抜け（土の中の移動）: 一定の速さで漂う（加速・減速なし）
out.ghost = { speed2dCellsPerSec: TUNE2D.ghostSpeed, speed3dMps: TUNE3D.ghostSpeed, accel: 'なし（一定）', bob3d: '0.35±0.15m の上下' };

console.log(JSON.stringify(out, null, 1));
