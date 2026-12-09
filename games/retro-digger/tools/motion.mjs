// 「動き」の観点の計測（node tools/motion.mjs）。採点の根拠になる数値を、描画と同じ式・ゲームの模擬から出す。
// 2026-12-09 作成。結果は progress-data.js の motion に写す。人の実機プレイは使わない。
import { RULES, TUNE2D, TUNE3D, DIFFICULTIES } from '../shared/config.js';
import { createGame2D, step } from '../shared/game2d.js';
import { createGame3D, step3d } from '../shared/game3d.js';
import { makeScore } from '../shared/rules.js';

const dt = RULES.tick, out = {};
const r2 = (v) => Math.round(v * 100) / 100;

// 1. 歩き（2D 主人公）: 足の前後 l1 = sin(walk*9)*0.09（drawHero、全体 1.12 倍）。接地中の足の地面に対する滑り
{
  const amp = 0.09 * 1.12, w = 9, v = TUNE2D.playerSpeed; // セル
  let slip = 0, n = 0;
  for (let i = 0; i < 600; i++) { const t = i * dt; const footVel = amp * w * Math.cos(w * t); if (footVel < 0) { slip += Math.abs(v + footVel); n++; } } // 後ろへ動く間＝接地とみなす
  const stepsPerSec = w / Math.PI, stride = v / stepsPerSec, sweep = 2 * amp;
  out.walk2d = { speedCellsPerSec: v, stepsPerSec: r2(stepsPerSec), bodyTravelPerStep: r2(stride), footSweepPerStep: r2(sweep), strideRatio: r2(sweep / stride), meanSlipCellsPerSec: r2(slip / n), slipPerFrameCm2dEquiv: r2(slip / n * dt * 240) }; // 1 セル＝主人公の身長ほど（約 2.4m 相当で換算）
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

// 9. 動きのつなぎ: 2D 主人公が止まると足の位相が 0 に戻る（1 コマで足が最大 0.1 セル飛ぶ）。2D/3D の敵の歩き→膨張も足が 0 へ
{
  let maxJump = 0;
  for (let i = 0; i < 200; i++) { const walk = i * 0.0137; const l1 = Math.sin(walk * 9) * 0.09 * 1.12; maxJump = Math.max(maxJump, Math.abs(l1)); }
  out.transition = { heroStopFootJumpCells: r2(maxJump), heroStopBobJumpCells: r2(0.035 * 1.12) };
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
  out.crowd = { overlapPairFrames2d: over2, frames2d: frames2, overlapPct2d: r2(over2 / frames2 * 100), overlapPairFrames3d: over3, frames3d: frames3, overlapPct3d: r2(over3 / frames3 * 100) };
}

// 21. まばたき: 主人公 floor(t*0.7)%5==0 かつ (t*0.7)%1<0.12 → 約 7.1 秒ごと・0.17 秒。敵 2.6 秒ごと・0.13 秒（一定）
{
  const blinks = []; let prev = false;
  for (let i = 0; i < 60 * 60; i++) { const t = i / 60; const b = Math.floor(t * 0.7) % 5 === 0 && (t * 0.7) % 1 < 0.12; if (b && !prev) blinks.push(t); prev = b; }
  const gaps = blinks.slice(1).map((v, i) => r2(v - blinks[i]));
  out.blink = { heroIntervalsSec: [...new Set(gaps)], heroDurationSec: r2(0.12 / 0.7), enemyIntervalSec: 2.6, enemyDurationSec: 0.13, variance: 'どちらも一定' };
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

// 26. 足音: 敵の足音は 0.32 秒ごと（app.js）、跳ねる周期は 0.39 秒 → 1 回ごとにずれる量
{
  const step = 0.32, hop = Math.PI / 8; const offs = [];
  for (let k = 0; k < 10; k++) { const ts = k * step; offs.push(r2(((ts % hop) + hop) % hop)); }
  out.footstep = { soundEverySec: step, hopEverySec: r2(hop), offsetFromLandingSec: offs };
}

// 32. 通り抜け（土の中の移動）: 一定の速さで漂う（加速・減速なし）
out.ghost = { speed2dCellsPerSec: TUNE2D.ghostSpeed, speed3dMps: TUNE3D.ghostSpeed, accel: 'なし（一定）', bob3d: '0.35±0.15m の上下' };

console.log(JSON.stringify(out, null, 1));
