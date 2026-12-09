// 「動き」の観点の測定（2D 版の骨格と同じ計算を Node で動かし、毎フレームの数値を記録する）
// 使い方: node tools/e2e/motion-measure.mjs [出力 JSON]  （games/night-shaft で）
// 実際のゲーム（Game）にキー入力を与え、描画と同じ Animator で姿勢を出す。画面は使わない。
import { writeFileSync } from 'node:fs';
import { Game } from '../../shared/core/game.js';
import { Animator, playerAnimState, enemyAnimState, SKEL } from '../../shared/art/pose.js';
import { ESC_SPEED as ESC_SPEED_M, level, FLOOR_H } from '../../shared/core/const.js';

const FPS = +(process.env.FPS || 60), DT = 1 / FPS;
const R = {};
const round = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n;

// 平らな廊下に立つプレイヤー（敵なし）
function setup() {
  const g = new Game({ stageIndex: 1, noEnemies: true });
  // 第1ビルの最上階（x=1.2 から右へ 8m は床が続く）
  for (let i = 0; i < 30; i++) { g.step(DT, {}); g.drainEvents(); }
  return g;
}
// 1 フレーム進め、姿勢を返す
function frame(g, A, inp, t) {
  g.step(DT, inp); const ev = g.drainEvents();
  const s = playerAnimState(g.player, t);
  const o = A.update(DT, s);
  return { o, ev, s };
}
// 足の接地点（かかと・つま先の低い方）の世界座標
function contacts(p, o) {
  const f = Math.sign(o.faceV || 1) * Math.max(0.22, Math.abs(o.faceV));
  return o.pose.legs.map((L) => {
    // 足裏が平らに着いているときは足首の真下、かかと・つま先の片方なら低い方を接地点にする
    const flat = Math.abs(L.heel[1] - L.toe[1]) < 0.004;
    const low = flat ? [L.ankle[0], Math.min(L.heel[1], L.toe[1])] : L.heel[1] < L.toe[1] ? L.heel : L.toe;
    return { x: p.x + f * low[0], y: low[1], minY: Math.min(L.heel[1], L.toe[1]), hx: p.x + f * L.heel[0], hy: L.heel[1], tx: p.x + f * L.toe[0], ty: L.toe[1] };
  });
}

// ---- 1 歩き/走り: 足すべり・歩幅と速度・加速・前傾・腕振り・頭の揺れ・接地 ----
{
  const g = setup(); const A = new Animator(1); let t = 0;
  for (let i = 0; i < 20; i++) frame(g, A, {}, (t += DT));
  const x0 = g.player.x; const log = [];
  for (let i = 0; i < FPS * 1.5; i++) { const r = frame(g, A, { right: true }, (t += DT)); log.push({ x: g.player.x, vx: (g.player.x - (log.at(-1)?.x ?? x0)) / DT, c: contacts(g.player, r.o), o: r.o, step: r.o.step }); }
  // 加速（実際の位置の速さ・見た目の速さ）
  const vmax = Math.max(...log.map((l) => l.vx));
  const tPos90 = log.findIndex((l) => l.vx >= vmax * 0.9) * DT; const leanStartDeg = Math.max(...log.slice(0, 12).map((l) => l.o.pose.lean)) * 180 / Math.PI;
  const tAnim90 = log.findIndex((l) => l.o.speed >= 3.2 * 0.9) * DT;
  // 足すべり（接地中の足が 1 フレームに水平に動いた量）。歩きだしの 0.4 秒は除く
  let slips = [], ratio = [], minYs = [];
  for (let i = Math.round(FPS * 0.4) + 1; i < log.length; i++) {
    for (const k of [0, 1]) {
      const a = log[i - 1].c[k], b = log[i].c[k];
      // 床に着いたままの点（かかと・つま先）の水平の動き。両方着いていれば小さい方。前へ動く足（振り出し）は除く
      const on = []; if (a.hy < 0.012 && b.hy < 0.012) on.push(b.hx - a.hx); if (a.ty < 0.012 && b.ty < 0.012) on.push(b.tx - a.tx);
      if (on.length) { const d = on.reduce((m, v) => (Math.abs(v) < Math.abs(m) ? v : m)); if (d < 0.02) { slips.push(Math.abs(d)); ratio.push(log[i].vx > 0 ? (log[i].vx - d / DT) / log[i].vx : 0); } }
      minYs.push(b.minY);
    }
  }
  slips.sort((a, b) => a - b);
  // 歩幅: 足音（位相 π ごと）の間の移動距離と時間
  const steps = log.map((l, i) => (l.step ? i : -1)).filter((i) => i > FPS * 0.4);
  const strideLen = steps.length > 1 ? (log[steps.at(-1)].x - log[steps[0]].x) / (steps.length - 1) : 0;
  const stepT = steps.length > 1 ? (steps.at(-1) - steps[0]) * DT / (steps.length - 1) : 0;
  // 腕と脚の位相（奥の腕の手の前後 と 手前の脚の足首の前後 の相関: 逆側の手足が同時に前 → 正）
  const steady = log.slice(Math.round(FPS * 0.5));
  const corr = (xs, ys) => { const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length; let n = 0, dx = 0, dy = 0; xs.forEach((x, i) => { n += (x - mx) * (ys[i] - my); dx += (x - mx) ** 2; dy += (ys[i] - my) ** 2; }); return n / Math.sqrt(dx * dy); };
  const armLeg = corr(steady.map((l) => l.o.pose.arms[1].hand[0] - l.o.pose.hip[0]), steady.map((l) => l.o.pose.legs[0].ankle[0] - l.o.pose.hip[0]));
  const heads = steady.map((l) => l.o.pose.head[1]);
  // 肩と腰のねじれ: 手前と奥の肩の前後差・腰の前後差（逆向きにねじれる → 相関が負）、手前の脚が前のとき手前の腰も前か
  const shD = steady.map((l) => l.o.pose.arms[0].shoulder[0] - l.o.pose.arms[1].shoulder[0]), hpD = steady.map((l) => l.o.pose.legs[0].hip[0] - l.o.pose.legs[1].hip[0]);
  const legD = steady.map((l) => l.o.pose.legs[0].ankle[0] - l.o.pose.legs[1].ankle[0]);
  const leanDeg = steady.reduce((a, l) => a + l.o.pose.lean, 0) / steady.length * 180 / Math.PI;
  // 両足が浮く瞬間（走り）
  const flight = steady.filter((l) => l.c[0].y > 0.015 && l.c[1].y > 0.015).length / steady.length;
  // 1 歩の中のかかと → つま先（手前の脚の接地の最初と最後のどちらが低いか）
  const heelToe = (() => { let heelFirst = 0, toeLast = 0, n = 0; let on = false; for (let i = 1; i < steady.length; i++) { const L = steady[i].o.pose.legs[0]; const g0 = Math.min(L.heel[1], L.toe[1]) < 0.012; if (g0 && !on) { n++; if (L.heel[1] <= L.toe[1] + 1e-4) heelFirst++; } if (!g0 && on) { const P = steady[i - 1].o.pose.legs[0]; if (P.toe[1] <= P.heel[1] + 1e-4) toeLast++; } on = g0; } return { n, heelFirst, toeLast }; })();
  R.walk = { speed: round(vmax, 2), slipMedianCm: round(slips[slips.length >> 1] * 100, 2), slipP90Cm: round(slips[Math.floor(slips.length * 0.9)] * 100, 2), slipMaxCm: round(slips.at(-1) * 100, 2),
    footSpeedRatioMedian: round(ratio.sort((a, b) => a - b)[ratio.length >> 1], 3),
    strideM: round(strideLen, 3), stepSec: round(stepT, 3), stepsPerSec: round(1 / stepT, 2),
    accelTo90pctSec_position: round(tPos90, 3), accelTo90pctSec_pose: round(tAnim90, 3), leanStartMaxDeg: round(leanStartDeg, 1),
    leanDeg: round(leanDeg, 1), flightFrac: round(flight, 3), armLegCorr: round(armLeg, 3), headBobCm: round((Math.max(...heads) - Math.min(...heads)) * 100, 1), shoulderHipTwistCorr: round(corr(shD, hpD), 3), hipLegCorr: round(corr(hpD, legD), 3), twistShoulderCm: round((Math.max(...shD) - Math.min(...shD)) * 50, 1),
    footBelowFloorMinCm: round(Math.min(...minYs) * 100, 2), heelToe };
  // 止まる: 位置が止まるまで・見た目の速さが 10% 未満になるまで・コートの裾が落ち着くまで
  const stopLog = [];
  for (let i = 0; i < FPS * 2; i++) { const xb = g.player.x; const r = frame(g, A, {}, (t += DT)); stopLog.push({ v: (g.player.x - xb) / DT, s: r.o.speed, hem: r.o.hem, kind: r.o.pose.kind, hemV: A.hemV, lean: r.o.pose.lean }); }
  const settle = stopLog.findIndex((l, i) => stopLog.slice(i).every((m) => Math.abs(m.hemV) < 0.05));
  R.stop = { posStopSec: round(stopLog.findIndex((l) => Math.abs(l.v) < 0.01) * DT, 3), poseSpeedBelow10pctSec: round(stopLog.findIndex((l) => l.s < 0.32) * DT, 3), hemSettleSec: round(settle * DT, 3),
    hemOvershoot: round(Math.max(...stopLog.map((l) => l.hem)) - stopLog.at(-1).hem, 3), brakeLeanMinDeg: round(Math.min(...stopLog.slice(0, 20).map((l) => l.lean)) * 180 / Math.PI, 1), posStopTo10pctSec: round(stopLog.findIndex((l) => Math.abs(l.v) < 0.32) * DT, 3) };
  // 止まり際の足: 歩く長さを変えて 8 回止め、止まってから 0.6 秒の接地した足のすべり（かかと・つま先）と、踏み直しの回数
  {
    const slips = [], steps = [], settle = [], hipOff = [], landsAll = [];
    for (let k = 0; k < 8; k++) {
      const g2 = setup(); const B = new Animator(7); let t2 = 0;
      for (let i = 0; i < Math.round(FPS * (0.6 + k * 0.047)); i++) frame(g2, B, { right: true }, (t2 += DT));
      let prev = null, lifts = 0, lands = 0, last = 0;
      for (let i = 0; i < FPS * 0.6; i++) {
        const r = frame(g2, B, {}, (t2 += DT)); const c = contacts(g2.player, r.o);
        if (prev) c.forEach((q, j) => { const P = prev[j];
          if (q.hy < 0.012 && P.hy < 0.012) slips.push(Math.abs(q.hx - P.hx));
          if (q.ty < 0.012 && P.ty < 0.012) slips.push(Math.abs(q.tx - P.tx));
          if (Math.min(P.hy, P.ty) < 0.012 && Math.min(q.hy, q.ty) >= 0.012) lifts++;
          if (Math.min(P.hy, P.ty) >= 0.012 && Math.min(q.hy, q.ty) < 0.012) lands++;
          if (Math.abs(q.hx - P.hx) > 0.002 || Math.abs(q.hy - P.hy) > 0.002) last = i; });
        prev = c;
      }
      steps.push(lifts); settle.push(round(last * DT, 2)); hipOff.push(round((B.lastPose.hip[0]) * 100, 1)); landsAll.push(lands);
    }
    // 歩き出し（0→走り）の 0.5 秒と、走りながらの反転 0.6 秒の、接地した足のすべり
    const slip2 = (inputs) => { const g3 = setup(); const C = new Animator(8); let t3 = 0, prev = null, mx = 0;
      for (const [inp, n] of inputs) for (let i = 0; i < Math.round(FPS * n); i++) { const r = frame(g3, C, inp, (t3 += DT)); const c = contacts(g3.player, r.o);
        if (prev) c.forEach((q, j) => { const P = prev[j]; const on = []; if (q.hy < 0.012 && P.hy < 0.012) on.push(Math.abs(q.hx - P.hx)); if (q.ty < 0.012 && P.ty < 0.012) on.push(Math.abs(q.tx - P.tx)); if (on.length) mx = Math.max(mx, Math.min(...on)); }); prev = c; } // 振り向きの途中も含める。かかととつま先が両方着いていれば小さい方（歩きの測り方と同じ）
      return round(mx * 100, 2); };
    R.speedChangeFeet = { startSlipMaxCm: slip2([[{}, 0.3], [{ right: true }, 0.5]]), reverseSlipMaxCm: slip2([[{ right: true }, 0.8], [{ left: true }, 0.8]]) };
    const ss = slips.sort((a, b) => a - b);
    R.stopFeet = { trials: 8, slipMaxCm: round(ss.at(-1) * 100, 2), slipP90Cm: round(ss[Math.floor(ss.length * 0.9)] * 100, 2), liftOffsPerStop: steps, footLandingsPerStop: landsAll, feetStillAfterSec: settle, hipAheadOfRootCm: hipOff };
  }
  // 振り向き（右→左）
  const turnLog = [];
  const turnFeet = [];
  for (let i = 0; i < FPS * 0.6; i++) { const r = frame(g, A, { left: true }, (t += DT)); turnLog.push(r.o.faceV); if (Math.abs(r.o.faceV) < 0.99) turnFeet.push(r.o.pose.legs.map((L) => Math.min(L.heel[1], L.toe[1]))); }
  const liftOffs = (rows) => [0, 1].map((k) => { let n = 0; for (let i = 1; i < rows.length; i++) if (rows[i - 1][k] < 0.012 && rows[i][k] >= 0.012) n++; return n; });
  const tStart = turnLog.findIndex((v) => v < 0.99), tEnd = turnLog.findIndex((v) => v <= -0.99);
  const maxDeltaPerFrame = Math.max(...turnLog.slice(1).map((v, i) => Math.abs(v - turnLog[i])));
  // その場の振り向き（立ち止まった敵が向きを変えるとき）: Animator に直接、向きだけ変えた状態を渡す
  const B = new Animator(5); const base = { x: 0, face: 1, kind: 'idle', air: false, vy: 0, t: 0 };
  for (let i = 0; i < FPS; i++) B.update(DT, { ...base, t: i * DT });
  const inPlace = [];
  for (let i = 0; i < FPS * 0.6; i++) { const o = B.update(DT, { ...base, face: -1, t: 1 + i * DT }); if (Math.abs(o.faceV) < 0.999) inPlace.push(o.pose.legs.map((L) => Math.min(L.heel[1], L.toe[1]))); }
  R.turn = { flipSec: round((tEnd - tStart + 1) * DT, 3), maxFaceDeltaPerFrame: round(maxDeltaPerFrame, 3),
    walkTurn: { frames: turnFeet.length, maxLiftCm: round(Math.max(...turnFeet.flat()) * 100, 1), liftOffsPerFoot: liftOffs(turnFeet) },
    inPlaceTurn: { frames: inPlace.length, maxLiftCm: round(Math.max(...inPlace.flat()) * 100, 1), liftOffsPerFoot: liftOffs(inPlace), minFootCm: round(Math.min(...inPlace.flat()) * 100, 1) } };
}

// ---- 入力から動き出しまで ----
{
  const g = setup(); const A = new Animator(2); let t = 0; const x0 = g.player.x; let n = 0;
  for (; n < 30; n++) { frame(g, A, { right: true }, (t += DT)); if (Math.abs(g.player.x - x0) > 1e-4) break; }
  R.latency = { framesToMove: n + 1, ms: round((n + 1) * DT * 1000, 1) };
}

// ---- ジャンプ: 高さの軌跡（放物線の当てはめ）・予備動作・着地の沈み込み ----
{
  const g = setup(); const A = new Animator(3); let t = 0;
  for (let i = 0; i < 30; i++) frame(g, A, {}, (t += DT));
  const y0 = g.player.y; const L = []; let jumped = false;
  for (let i = 0; i < FPS * 1.4; i++) { const r = frame(g, A, i === 0 ? { jump: true } : {}, (t += DT)); const lg = r.o.pose.legs; L.push({ y: g.player.y - y0, air: !g.player.grounded, hip: r.o.pose.hip[1], kind: r.o.pose.kind, toeW: g.player.y - y0 + Math.min(lg[0].toe[1], lg[1].toe[1]), drawnHip: g.player.y - y0 + r.o.pose.hip[1], ext: Math.max(...lg.map((q) => Math.hypot(q.ankle[0] - q.hip[0], q.ankle[1] - q.hip[1]))) / (SKEL.thigh + SKEL.shin) }); if (!g.player.grounded) jumped = true; }
  const air = L.filter((l) => l.air);
  // 2 次式の当てはめ（最小二乗）
  const ts = air.map((_, i) => i * DT), ys = air.map((l) => l.y);
  const S = (f) => ts.reduce((a, tt, i) => a + f(tt, ys[i]), 0);
  const n = ts.length, s1 = S((x) => x), s2 = S((x) => x * x), s3 = S((x) => x ** 3), s4 = S((x) => x ** 4), sy = S((x, y) => y), sxy = S((x, y) => x * y), sx2y = S((x, y) => x * x * y);
  const M = [[n, s1, s2], [s1, s2, s3], [s2, s3, s4]], V = [sy, sxy, sx2y];
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det(M); const sol = [0, 1, 2].map((k) => det(M.map((row, i) => row.map((v, j) => (j === k ? V[i] : v)))) / D);
  const resid = Math.sqrt(ys.reduce((a, y, i) => a + (y - (sol[0] + sol[1] * ts[i] + sol[2] * ts[i] ** 2)) ** 2, 0) / n);
  const landI = L.findIndex((l, i) => i > 2 && !l.air);
  const hips = L.slice(landI, landI + Math.round(FPS * 0.3)).map((l) => l.hip);
  // 予備動作: 押した次のフレームにもう浮いているか
  R.jump = { gravityFit: round(-2 * sol[2], 2), fitResidCm: round(resid * 100, 2), apexM: round(Math.max(...ys), 3), airSec: round(air.length * DT, 3),
    anticipationFrames: L.findIndex((l) => l.air),
    // 踏み切り: 浮いてからつま先が床に残るフレーム数（2cm 以内）、最初の 0.1 秒の脚の伸び（1=伸び切り）、その後の引き上げ
    takeoff: { toeOnFloorFrames: L.filter((l, i) => l.air && i < FPS * 0.2 && l.toeW < 0.02).length, legExtMax: round(Math.max(...L.slice(0, Math.ceil(FPS * 0.1)).map((l) => l.ext)), 3), legExtAt025s: round(L[Math.round(FPS * 0.25)].ext, 3), toeHeightAt01sCm: round(L[Math.round(FPS * 0.1)].toeW * 100, 1), drawnHipMaxStepCm: round(Math.max(...L.slice(1, Math.ceil(FPS * 0.3)).map((l, i) => Math.abs(l.drawnHip - L[i].drawnHip))) * 100, 1), physStepCm: round(Math.max(...L.slice(1, Math.ceil(FPS * 0.3)).map((l, i) => Math.abs(l.y - L[i].y))) * 100, 1) }, landSquashCm: round((SKEL.hip - Math.min(...hips)) * 100, 1), landSquashSec: 0.22 };
}

// ---- 待機 30 秒: 呼吸・重心の揺れ・待機の仕草の間隔・まばたき ----
{
  const g = setup(); const A = new Animator(4); let t = 0; const F = []; const blinks = []; let prevB = false; const hips = []; const fid = [];
  for (let i = 0; i < FPS * 30; i++) { const r = frame(g, A, {}, (t += DT)); if (r.o.blink && !prevB) blinks.push(t); prevB = r.o.blink; hips.push(r.o.pose.hip); const f = A.fidget ? A.fidget.type : null; if (f && f !== F.at(-1)?.type) F.push({ type: f, t: round(t, 2) }); else if (!f && F.length && F.at(-1).end == null) F.at(-1).end = round(t, 2); }
  const bi = blinks.slice(1).map((b, i) => b - blinks[i]);
  R.idle = { fidgets: F.map((f) => `${f.type}@${f.t}s`), fidgetTypes: [...new Set(F.map((f) => f.type))].length, breathPeriodSec: round(2 * Math.PI / 2.1, 2),
    hipSwayCm: round((Math.max(...hips.map((h) => h[0])) - Math.min(...hips.map((h) => h[0]))) * 100, 1),
    blinkCount: blinks.length, blinkIntervalMinSec: round(Math.min(...bi), 2), blinkIntervalMaxSec: round(Math.max(...bi), 2), blinkLenSec: 0.13 };
}

// ---- 動きのつなぎ: 状態が変わる前後で、腰から見た関節が 1 フレームに飛ぶ量（最大） ----
{
  const pts = (P) => [P.head, P.neck, P.shoulder, ...P.legs.flatMap((L) => [L.knee, L.ankle, L.toe]), ...P.arms.flatMap((a) => [a.elbow, a.hand])].map((q) => [q[0] - P.hip[0], q[1] - P.hip[1]]); // 腰から見た位置（縦も腰から。体全体を上下に描きずらしても飛びとは数えない）
  const cases = {};
  const seq = [['idle', 20, {}], ['move', 40, { right: true }], ['jump', 1, { right: true, jump: true }], ['air', 50, { right: true }], ['stop', 30, {}], ['crouch', 30, { down: true }], ['stand', 30, {}], ['fire', 1, { fire: true }], ['aim', 30, {}], ['turnL', 30, { left: true }], ['stopL', 30, {}]];
  const g = setup(); const A = new Animator(5); let t = 0; let prev = null, prevKind = null;
  for (const [name, n, inp] of seq) for (let i = 0; i < n; i++) {
    const r = frame(g, A, inp, (t += DT)); const P = r.o.pose; const q = pts(P);
    if (prev) { const d = Math.max(...q.map((v, j) => Math.hypot(v[0] - prev[j][0], v[1] - prev[j][1]))); const key = prevKind !== P.kind ? `${prevKind}→${P.kind}` : P.kind; cases[key] = Math.max(cases[key] || 0, d); }
    prev = q; prevKind = P.kind;
  }
  // やられ（走っている途中で撃たれた想定）: 走りの姿勢から dead に変わる瞬間
  const A2 = new Animator(6); let last = null; let deadJump = 0;
  for (let i = 0; i < 40; i++) { const s = { x: i * 0.053, face: 1, kind: i < 30 ? 'move' : 'dead', air: false, vy: 0, t: i * DT, deadT: i < 30 ? 0 : (i - 30) * DT, calm: false }; const o = A2.update(DT, s); const q = pts(o.pose); if (last && i === 30) deadJump = Math.max(...q.map((v, j) => Math.hypot(v[0] - last[j][0], v[1] - last[j][1]))); last = q; }
  cases['move→dead(敵)'] = deadJump;
  R.transitions = Object.fromEntries(Object.entries(cases).filter(([k]) => k.includes('→')).map(([k, v]) => [k, round(v * 100, 1) + 'cm']));
  R.transitionsMaxSteadyCm = Object.fromEntries(Object.entries(cases).filter(([k]) => !k.includes('→')).map(([k, v]) => [k, round(v * 100, 1)]));
}

// ---- 重心: 腰の真下が両足の間（支持の範囲）に入っている割合（立ち・構え・しゃがみ・待機の仕草） ----
{
  const res = {};
  for (const kind of ['idle', 'aim', 'crouch', 'aimLow', 'victory', 'defeat']) {
    const A = new Animator(7); let inside = 0, n = 0;
    for (let i = 0; i < FPS * 12; i++) { const o = A.update(DT, { x: 0, face: 1, kind, air: false, vy: 0, t: i * DT, calm: true, aimTarget: kind.startsWith('aim') ? 1 : 0 }); const P = o.pose; const com = (P.hip[0] * 0.5 + P.chest[0] * 0.35 + P.head[0] * 0.15); const xs = P.legs.flatMap((L) => (Math.min(L.heel[1], L.toe[1]) < 0.03 || L.knee[1] < 0.1 ? [L.heel[0], L.toe[0], L.knee[1] < 0.1 ? L.knee[0] : L.heel[0]] : [])); if (xs.length) { n++; if (com >= Math.min(...xs) - 0.01 && com <= Math.max(...xs) + 0.01) inside++; } }
    res[kind] = round(inside / Math.max(1, n), 3);
  }
  R.balance = res;
}

// ---- 敵: 歩く速さのばらつき・仕草の種類・重なり（第1ビルを無敵で 120 秒） ----
{
  const { EnemyLanes } = await import('../../shared/art/lanes.js');
  const speeds = {}; const overlaps = { n: 0, frames: 0, vis: 0, laneMaxStep: 0 }; const starts = []; const seen = new Set(); const byId = {};
  for (const si of [1, 2, 3]) { const g = new Game({ stageIndex: si, invincible: true }); let t = 0; const LN = new EnemyLanes(); const prevLane = new Map(); for (const e of g.enemies) e.id += si * 1000; g.nextEnemyId += si * 1000;
  for (let i = 0; i < 20 * 120; i++) {
    g.step(1 / 20, {}); g.drainEvents(); t += 1 / 20; LN.update(g, 1 / 20);
    for (const e of g.enemies) { const v = LN.get(e.id); if (prevLane.has(e.id)) overlaps.laneMaxStep = Math.max(overlaps.laneMaxStep, Math.abs(v - prevLane.get(e.id))); prevLane.set(e.id, v); }
    for (const e of g.enemies) { if (!e.alive) continue; if (!seen.has(e.id)) { seen.add(e.id); starts.push(round(t, 2)); } if (e.moving && e._lx != null) { const v = Math.abs(e.x - e._lx) * 20; (speeds[e.type] ||= []).push(v); ((byId[e.id] ||= { type: e.type, runs: [] }).runs.at(-1) && e._mv ? byId[e.id].runs.at(-1) : (byId[e.id].runs.push([]), byId[e.id].runs.at(-1))).push(v); } e._mv = e.moving; e._lx = e.x; }
    const al = g.enemies.filter((e) => e.alive);
    for (let a = 0; a < al.length; a++) for (let b = a + 1; b < al.length; b++) if (Math.abs(al[a].y - al[b].y) < 0.5 && Math.abs(al[a].x - al[b].x) < 0.35) { overlaps.n++; if (Math.abs(LN.get(al[a].id) - LN.get(al[b].id)) < 0.8) overlaps.vis++; }
    overlaps.frames++;
  } }
  const stat = (a) => { a = a.filter((v) => v > 0.05).sort((x, y) => x - y); return a.length ? { median: round(a[a.length >> 1], 2), p10: round(a[Math.floor(a.length * 0.1)], 2), p90: round(a[Math.floor(a.length * 0.9)], 2) } : null; };
  // 個体ごとの巡回の速さ（中央値）と、止まってから歩き出して 90% に届くまでの時間
  const med = (a) => { a = a.slice().sort((x, y) => x - y); return a[a.length >> 1]; };
  const per = Object.entries(byId).map(([id, o]) => { const all = o.runs.flat().filter((v) => v > 0.05); const m = med(all.filter((v) => v < 1.2)); const st = o.runs.filter((r) => r.length >= 8).map((r) => r.findIndex((v) => v >= 0.9 * m) / 20); return { id: +id, type: o.type, patrol: m, start: st.length ? med(st) : null }; }).filter((q) => q.patrol);
  const pv = per.map((q) => q.patrol), sv = per.map((q) => q.start).filter((v) => v != null);
  R.enemies_individual = { n: per.length, patrolMin: round(Math.min(...pv), 2), patrolMax: round(Math.max(...pv), 2), spreadPct: round((Math.max(...pv) / Math.min(...pv) - 1) * 100, 1), startSecMin: round(Math.min(...sv), 2), startSecMax: round(Math.max(...sv), 2), heavyStartSec: per.filter((q) => q.type === 2 && q.start != null).map((q) => q.start) };
  R.enemies = { speedsByType: Object.fromEntries(Object.entries(speeds).map(([k, v]) => [k, stat(v)])), overlapFramesPer1000: round(overlaps.n / overlaps.frames * 1000, 1), overlapSameDepthPer1000: round(overlaps.vis / overlaps.frames * 1000, 1), laneMaxStepPerFrame20fps: round(overlaps.laneMaxStep, 3), spawnTimes: starts.slice(0, 12) };
}

// ---- 大きさと速さ ----
{
  const H = SKEL.hip + SKEL.torso + SKEL.neck + SKEL.headR * 1.95; const v = 3.2, jumpV = 5.4, G = 16;
  R.scale = { heightM: round(H, 2), playerSpeed: v, playerSpeedPerHeight: round(v / H, 2), enemyWalkNormal: 1.6, enemyPerHeight: round(1.6 / H, 2), jumpApexM: round(jumpV ** 2 / (2 * G), 2), jumpPerHeight: round(jumpV ** 2 / (2 * G) / H, 2), gravity: G };
}


// ---- かご: 1 階ぶん動かしたときの速さの変化（乗って ↑ を 1 回押す） ----
{
  const g = new Game({ stageIndex: 0, noEnemies: true }); const p = g.player;
  for (let i = 0; i < 30; i++) { g.step(DT, {}); g.drainEvents(); }
  const c = g.cars.find((k) => !k.auto && k.hi > k.lo);
  if (c) {
    // かごの床へ置く
    p.x = c.x; p.y = c.y; p.grounded = true; p.support = { kind: 'car', car: c }; p.vx = 0;
    const { carDip, riderDip } = await import('../../shared/art/pose.js');
    const vs = [], dips = []; let prev = c.y; let n = 0, riderOff = 0;
    for (let i = 0; i < FPS * 3; i++) { if (i === 2) c.target = c.y + (c.y < (c.hi - 1) * 3 ? 3 : -3); g.step(DT, {}); g.drainEvents(); vs.push((c.y - prev) / DT); prev = c.y; dips.push(carDip(c)); riderOff = Math.max(riderOff, Math.abs(riderDip(p) - carDip(c))); }
    const dipStart = dips.findIndex((d) => d !== 0), dipEnd = dips.length - 1 - [...dips].reverse().findIndex((d) => Math.abs(d) > 0.001);
    const vmax = Math.max(...vs.map(Math.abs)); const i0 = vs.findIndex((v) => Math.abs(v) > 0.01); const i90 = vs.findIndex((v) => Math.abs(v) >= vmax * 0.9);
    const iEnd = vs.length - 1 - [...vs].reverse().findIndex((v) => Math.abs(v) > 0.01);
    const iDec = iEnd - [...vs.slice(0, iEnd + 1)].reverse().findIndex((v) => Math.abs(v) >= vmax * 0.9);
    R.carStopDip = { maxDipCm: round(-Math.min(...dips) * 100, 2), overshootCm: round(Math.max(...dips) * 100, 2), settleSec: round((dipEnd - dipStart + 1) * DT, 3), riderMinusCarCm: round(riderOff * 100, 2) };
    R.car = { vmax: round(vmax, 2), accelTo90pctSec: round((i90 - i0) * DT, 3), decelFrom90pctSec: round((iEnd - iDec) * DT, 3), floorSec: round((iEnd - i0 + 1) * DT, 3), maxJumpPerFrameMps: round(Math.max(...vs.slice(1).map((v, i) => Math.abs(v - vs[i]))), 2) };
  }
}

// ---- エスカレーター: 足の裏と段の上面のすき間・めり込み、段に対する足のすべり（上り・下り） ----
{
  const { escTread } = await import('../../shared/art/pose.js');
  const { FLOOR_H, ESC_STEPS, level } = await import('../../shared/core/const.js');
  R.escalator = {};
  for (const dir of [1, -1]) {
    const g = setup(); const A = new Animator(4); let t = 0; const e = g.stage.escalators[0];
    const tread = (x) => { const u = (x - e.xBot) / (e.xTop - e.xBot); const uc = Math.max(0, Math.min(1, u)); return level(e.upper - 1) + FLOOR_H * uc + escTread(e, uc); };
    g.player.x = dir > 0 ? e.xBot : e.xTop; g.player.y = level(dir > 0 ? e.upper - 1 : e.upper); g.startEsc(e, dir);
    const gaps = [], slips = []; let prev = null; let pops = 0;
    for (let i = 0; i < FPS * 3 && g.player.state === 'esc'; i++) {
      const r = frame(g, A, {}, (t += DT)); const p = g.player; if (r.o.pose.kind !== 'ride') continue;
      const f = Math.sign(r.o.faceV || 1);
      const now = r.o.pose.legs.map((L) => { const pts = [L.heel, L.toe].map((q) => ({ x: p.x + f * q[0], y: p.y + q[1] })); const mid = { x: (pts[0].x + pts[1].x) / 2, y: Math.min(pts[0].y, pts[1].y) };
        // 足裏のいちばん低い点と、その下の段の上面（かかと・つま先の位置で高い方）
        const top = Math.max(tread(pts[0].x), tread(pts[1].x), tread(mid.x));
        return { gap: mid.y - top, u: (mid.x - e.xBot) / (e.xTop - e.xBot) * ESC_STEPS - (e.ph || 0) }; });
      if (i > FPS * 0.15) for (const n of now) gaps.push(n.gap);
      if (prev && i > FPS * 0.15) now.forEach((n, k) => { const d = Math.abs(n.u - prev[k].u) % 1; const sl = Math.min(d, 1 - d) * Math.hypot(e.xTop - e.xBot, FLOOR_H) / ESC_STEPS; slips.push(sl); if (sl > 0.03) pops++; });
      prev = now;
    }
    const srt = (a) => a.slice().sort((x, y) => x - y);
    const gs = srt(gaps), ss = srt(slips);
    R.escalator[dir > 0 ? 'up' : 'down'] = { frames: gaps.length / 2, gapMedianCm: round(gs[gs.length >> 1] * 100, 1), gapMaxCm: round(gs.at(-1) * 100, 1), penetrationMaxCm: round(Math.max(0, -gs[0]) * 100, 1),
      slipPerFrameMedianCm: round(ss[ss.length >> 1] * 100, 2), slipPerFrameMaxCm: round(ss.at(-1) * 100, 1), slipFramesOver3cm: pops };
  }
}

// ---- 扉: 入るときの手と取っ手の距離（2D の描画と同じく奥へ縮める補正をかける）。右向き・左向きの両方から ----
{
  const { doorOpenAmount, doorDepth, DOOR_KNOB } = await import('../../shared/art/pose.js');
  R.door = {};
  for (const face of [1, -1]) {
    const g = setup(); const A = new Animator(6); let t = 0; const p = g.player;
    const d = g.byFloor[Math.round(p.y / 3) + 1].doors[0];
    p.face = face; for (let i = 0; i < 20; i++) frame(g, A, {}, (t += DT));
    g.enterDoor(d);
    const dist = [], jumps = []; let grip = 0, firstGrip = null, prevH = null, prevK = null, prevHold = false;
    for (let i = 0; i < FPS * 0.6 && p.state === 'door'; i++) {
      const r = frame(g, A, {}, (t += DT)); if (p.t < 0.55) break;
      const depth = doorDepth(p.t), k = 1 - 0.16 * depth;
      const f = Math.sign(r.o.faceV || 1) * Math.max(0.22, Math.abs(r.o.faceV));
      const H = r.o.pose.arms[1].hand; const hx = p.x + f * k * H[0], hy = p.y + k * H[1] + 0.12 * depth;
      const kx = d.x + DOOR_KNOB.x - doorOpenAmount(p.t) * DOOR_KNOB.slide, ky = p.y + DOOR_KNOB.y;
      // つかんでから離すまで（t: 0.98〜0.92）の手と取っ手の距離。手の 1 フレームの動きも記録
      const dd = Math.hypot(hx - kx, hy - ky); const gripped = firstGrip != null; if (firstGrip == null && dd < 0.03) firstGrip = i;
      if (p.t <= 0.985 && p.t >= 0.92) { grip++; dist.push(dd); }
      // 取っ手を握っている間は取っ手の動きを差し引いた手の動き（離した後は手そのものの動き）
      if (prevH && gripped) jumps.push(Math.hypot(hx - prevH[0], hy - prevH[1]) - (prevHold ? Math.abs(kx - prevK) : 0)); prevH = [hx, hy]; prevK = kx; prevHold = p.t + DT >= 0.92 && p.t >= 0.92 - DT * 0.5 && dd < 0.03;
    }
    const sd = dist.slice().sort((a, b) => a - b);
    // 出てくるとき（t 0.3→0）: 後ろ手で取っ手をつかんで引き戸を閉める。つかんでいる間（重み 0.95 以上）の手と取っ手の距離
    const od = []; let oj = 0, oPrev = null, held = 0, oj2 = 0;
    for (let i = 0; i < FPS * 1.5 && (p.state === 'door' || oPrev && i < 400); i++) { const r = frame(g, A, {}, (t += DT)); if (p.state === 'door' && p.t >= 0.3) continue; if (p.state !== 'door' && (oj2 = (oj2 || 0) + 1) > FPS * 0.2) break;
      const depth = doorDepth(p.t), k = 1 - 0.16 * depth; const f = Math.sign(r.o.faceV || 1) * Math.max(0.22, Math.abs(r.o.faceV));
      const H = r.o.pose.arms[1].hand; const hx = p.x + f * k * H[0], hy = p.y + k * H[1] + 0.12 * depth;
      const kx = d.x + DOOR_KNOB.x - doorOpenAmount(p.t) * DOOR_KNOB.slide, ky = p.y + DOOR_KNOB.y; const s2 = playerAnimState(p, t);
      const dd = Math.hypot(hx - kx, hy - ky); if (s2.knob && dd < 0.03) { held++; od.push(dd); }
      // 手の 1 フレームの動き（取っ手を握っている間は取っ手の動きを差し引く）
      if (oPrev) oj = Math.max(oj, Math.hypot(hx - oPrev[0], hy - oPrev[1]) - (oPrev[2] && dd < 0.03 ? Math.abs(kx - oPrev[3]) : 0)); oPrev = [hx, hy, s2.knob && dd < 0.03, kx]; }
    const so = od.slice().sort((a, b) => a - b);
    const exit = { gripSec: round(held * DT, 3), handKnobMedianCm: round((so[so.length >> 1] || 0) * 100, 1), handKnobMaxCm: round((so.at(-1) || 0) * 100, 1), handJumpMaxCmPerFrame: round(oj * 100, 1) };
    R.door[face > 0 ? 'fromLeftFacingRight' : 'fromRightFacingLeft'] = { exit, reachableFrames: grip, handKnobMedianCm: round((sd[sd.length >> 1] || 0) * 100, 1), handKnobMaxCm: round((sd.at(-1) || 0) * 100, 1), framesUntilGrip: firstGrip, handJumpMaxCmPerFrame: round(Math.max(...jumps) * 100, 1) };
  }
}

// ---- 壁: 左の外壁（x=0）へ歩いて押し続けたとき、手のひらと壁の距離・手をつくまでの時間・足のすべり ----
{
  const g = setup(); const A = new Animator(9); let t = 0; const p = g.player; let touch = null, last = null, maxSlip = 0, prev = null;
  for (let i = 0; i < FPS * 2.5; i++) {
    const r = frame(g, A, { left: true }, (t += DT));
    const f = Math.sign(r.o.faceV || 1) * Math.max(0.22, Math.abs(r.o.faceV));
    const H = r.o.pose.arms[1].hand; const hx = p.x + f * H[0];
    const c = contacts(p, r.o);
    if (p.pushWall && prev) c.forEach((q, j) => { if (q.hy < 0.012 && prev[j].hy < 0.012) maxSlip = Math.max(maxSlip, Math.abs(q.hx - prev[j].hx)); if (q.ty < 0.012 && prev[j].ty < 0.012) maxSlip = Math.max(maxSlip, Math.abs(q.tx - prev[j].tx)); });
    prev = c;
    if (p.pushWall) { last = { gapCm: round(Math.abs(hx - 0) * 100 - 3.5, 1), handY: round(H[1], 2) }; if (touch == null && Math.abs(hx) < 0.06) touch = i; }
  }
  const firstPush = (() => { const g2 = setup(); let n = 0; for (let i = 0; i < FPS * 2.5; i++) { g2.step(DT, { left: true }); g2.drainEvents(); if (g2.player.pushWall) return i; } return null; })();
  R.wall = { palmToWallCm: last && last.gapCm, handHeightM: last && last.handY, touchAfterPushSec: touch != null && firstPush != null ? round((touch - firstPush) * DT, 3) : null, footSlipWhilePushingCm: round(maxSlip * 100, 2) };
}

// ---- 視線: 注目先へ頭と瞳を向ける（Animator に直接、前の上・後ろの相手を与える）と、実プレイでの選び方 ----
{
  const run = (look) => { const A = new Animator(10); let r, n90 = null; const base = { x: 0, face: 1, kind: 'idle', air: false, vy: 0 };
    for (let i = 0; i < FPS * 0.5; i++) r = A.update(DT, { ...base, t: i * DT });
    const h0 = r.pose.headTilt, out = [];
    for (let i = 0; i < FPS * 0.6; i++) { r = A.update(DT, { ...base, t: 1 + i * DT, look }); out.push({ h: r.pose.headTilt - h0, px: r.pupil.x, py: r.pupil.y }); }
    const fin = out.at(-1);
    // 目（瞳の上下）と頭の傾きが、それぞれ最終の 50% に届いた時刻（目が先、頭が後）
    const half = (f) => { const i = out.findIndex((o) => Math.abs(f(o)) >= Math.abs(f(fin)) * 0.5 - 1e-9); return i < 0 ? null : round((i + 1) * DT, 3); };
    const eye50 = Math.abs(fin.py) > 0.05 ? half((o) => o.py) : half((o) => o.px - 1), head50 = Math.abs(fin.h) > 0.01 ? half((o) => o.h) : null; n90 = out.findIndex((o) => Math.abs(o.py - fin.py) <= Math.abs(fin.py) * 0.1 + 1e-3 && Math.abs(o.px - fin.px) <= Math.abs(fin.px - 1) * 0.1 + 1e-3);
    return { eye50Sec: eye50, head50Sec: head50, headAfterEyeSec: head50 != null && eye50 != null ? round(head50 - eye50, 3) : null, headTiltDeg: round(fin.h * 180 / Math.PI, 1), pupilX: round(fin.px, 2), pupilY: round(fin.py, 2), to90pctSec: round((n90 + 1) * DT, 3) }; };
  const { Autopilot } = await import('../../shared/core/autopilot.js');
  const g = new Game({ stageIndex: 1, invincible: true }); const bot = new Autopilot(g, { shoot: false }); let wind = 0, looked = 0, eWind = 0, eLooked = 0;
  const PA = new Animator(13); let glances = 0, gPrev = 0, doorLooks = 0;
  for (let i = 0; i < 20 * 120; i++) { g.step(1 / 20, bot.input()); g.drainEvents(); const p = g.player;
    { const ps = playerAnimState(p, i / 20, g); const r = PA.update(1 / 20, ps); if (r.glance > 0 && gPrev === 0) glances++; gPrev = r.glance; if (ps.look && ps.look.door) doorLooks++; }
    const w = g.enemies.filter((e) => e.alive && e.state === 'windup' && Math.abs(e.y - p.y) < 3.5 && Math.abs(e.x - p.x) < 9);
    if (w.length) { wind++; const s = playerAnimState(p, 0, g); if (s.look) looked++; }
    for (const e of g.enemies) if (e.alive && e.state === 'windup') { eWind++; if (enemyAnimState(e, g, 0).look) eLooked++; } }
  // 肩越しの振り返り: 前の相手を見ているところへ、後ろに新しい相手（別の id）が現れる
  const glance = (() => { const A = new Animator(11); const base = { x: 0, face: 1, kind: 'idle', air: false, vy: 0 }; let r; const L = [];
    for (let i = 0; i < FPS * 0.5; i++) r = A.update(DT, { ...base, t: i * DT, look: { id: 1, dx: 3, dy: 0 } });
    for (let i = 0; i < FPS * 0.8; i++) { r = A.update(DT, { ...base, t: 1 + i * DT, look: { id: 2, dx: -3, dy: 0 } }); L.push(r.glance); }
    const on = L.map((v, i) => [v, i]).filter(([v]) => v > 0.5); const full = L.filter((v) => v > 0.999).length;
    // 同じ相手のまま（id が変わらない）なら振り返らない
    let again = 0; for (let i = 0; i < FPS * 0.5; i++) again = Math.max(again, A.update(DT, { ...base, t: 2 + i * DT, look: { id: 2, dx: -3, dy: 0 } }).glance);
    return { startSec: round((L.findIndex((v) => v > 0.001) + 1) * DT, 3), reach1Sec: round((L.findIndex((v) => v > 0.999) + 1) * DT, 3), holdSec: round(full * DT, 3), totalSec: round(L.filter((v) => v > 0.001).length * DT, 3), over50pctSec: round(on.length * DT, 3), sameTargetAgain: round(again, 2) }; })();
  // 書類の扉: 扉の 1m 手前に立つ（敵なし）と、小窓を見上げるか
  const door = (() => { const g = new Game({ stageIndex: 1, noEnemies: true }); for (let i = 0; i < 10; i++) g.step(DT, {}); const p = g.player;
    const d = g.doors.find((d) => d.kind === 'doc' && !d.collected); p.y = level(d.floor); p.x = d.x - 1.0; p.face = 1; p.grounded = true; p.vy = 0; p.support = { kind: 'floor' };
    const s = playerAnimState(p, 0, g); const A = new Animator(12); let r; const base = { x: 0, face: 1, kind: 'idle', air: false, vy: 0 };
    for (let i = 0; i < FPS * 0.5; i++) r = A.update(DT, { ...base, t: i * DT }); const h0 = r.pose.headTilt;
    for (let i = 0; i < FPS * 0.6; i++) r = A.update(DT, { ...base, t: 1 + i * DT, look: s.look });
    return { looksAtDoor: !!(s.look && s.look.door), headUpDeg: round(-(r.pose.headTilt - h0) * 180 / Math.PI, 1), pupilY: round(r.pupil.y, 2) }; })();
  R.look = { glanceBehind: glance, docDoorWindow: door, aheadUp: run({ dx: 4, dy: 2.5 }), aheadDown: run({ dx: 3, dy: -1.2 }), behind: run({ dx: -3, dy: 0 }), playerLooksAtWindupPct: wind ? round(looked / wind * 100, 1) : null, autoplayGlancesPerMin: round(glances / 2, 1), autoplayDoorLookSec: round(doorLooks / 20, 1), enemyLooksAtPlayerWhileAimingPct: eWind ? round(eLooked / eWind * 100, 1) : null };
}

// ---- やられ方: 撃たれた（前から・後ろから）・照明・かご、の 4 通り。関節の 1 フレームの最大移動・床へのめり込み・横たわるまでの時間 ----
{
  const pts = (P) => [P.hip, P.chest, P.shoulder, P.neck, P.head, ...P.legs.flatMap((L) => [L.knee, L.ankle, L.toe, L.heel]), ...P.arms.flatMap((a) => [a.elbow, a.hand])];
  const one = (extra) => { const A = new Animator(11); const base = { x: 0, face: 1, air: false, vy: 0 }; let r, prev = null, mx = 0, minY = 9, lieAt = null;
    for (let i = 0; i < FPS * 0.4; i++) r = A.update(DT, { ...base, kind: 'idle', t: i * DT });
    for (let i = 0; i < FPS * 1.5; i++) { r = A.update(DT, { ...base, kind: 'dead', deadT: i * DT, t: 1 + i * DT, ...extra }); const q = pts(r.pose);
      if (prev) q.forEach((v, j) => { mx = Math.max(mx, Math.hypot(v[0] - prev[j][0], v[1] - prev[j][1])); }); prev = q; minY = Math.min(minY, ...q.map((v) => v[1]));
      if (lieAt == null && r.pose.head[1] < 0.3) lieAt = i * DT; }
    return { maxJointMoveCmPerFrame: round(mx * 100, 1), minJointYcm: round(minY * 100, 1), headDownSec: lieAt != null ? round(lieAt, 2) : null, endHeadX: round(r.pose.head[0], 2) }; };
  R.deaths = { shotFront: one({}), shotBack: one({ fallFwd: true }), light: one({ deadHow: 'light' }), car: one({ deadHow: 'car' }) };
}

// ---- フレームの速さに左右されないか（20fps と 60fps の足すべりの差は FPS=20 で別に実行） ----

// ---- カメラ: 毎フレームのカメラ位置とプレイヤーの画面上の位置（歩く→振り向く→止まる、跳ぶ、かごで 3 階上がる） ----
{
  const { Camera2D } = await import('../../experiments/01-2d/camera2d.js');
  const viewW = 16.5, viewH = 3.2 * 3; // 寄り・横長（16:9 相当）の既定
  const log = [];
  const rec = (g, cam, tag) => { const p = g.player; const v = cam.update(p, DT, viewW, true); log.push({ tag, x0: v.x0, cy: v.cy, sx: (p.x - v.x0) / viewW, sy: (p.y + 0.9 - (v.cy - viewH / 2)) / viewH }); };
  // 廊下
  {
    const g = setup(); const cam = new Camera2D(); cam.update(g.player, DT, viewW, true, true);
    const seq = [[{ right: true }, 1.6, 'walkR'], [{}, 1.5, 'stop'], [{ left: true }, 1.2, 'turnL'], [{}, 1.0, 'stop2'], [{ jump: true }, 0.1, 'jump'], [{}, 1.2, 'land']];
    for (const [inp, sec, tag] of seq) for (let i = 0; i < sec * FPS; i++) { g.step(DT, inp); g.drainEvents(); rec(g, cam, tag); }
    // 4m 上から落とす（穴へ落ちたときの代わり）: カメラが追い、主人公が画面から出ないこと
    const p = g.player; p.y += 4; p.grounded = false; p.support = null; p.vy = 0; p.fallFrom = p.y; g.invincible = true; cam.update(p, DT, viewW, true, true);
    for (let i = 0; i < 1.5 * FPS; i++) { g.step(DT, {}); g.drainEvents(); rec(g, cam, 'fall'); }
  }
  // かご
  {
    const g = new Game({ stageIndex: 0, noEnemies: true }); const p = g.player;
    for (let i = 0; i < 30; i++) { g.step(DT, {}); g.drainEvents(); }
    const c = g.cars.filter((k) => !k.auto).sort((a, b) => (b.hi - b.lo) - (a.hi - a.lo))[0];
    c.y = (c.lo - 1) * 3; p.x = c.x; p.y = c.y; p.grounded = true; p.support = { kind: 'car', car: c }; p.vx = 0;
    const cam = new Camera2D(); cam.update(p, DT, viewW, true, true);
    const up = Math.min(3, c.hi - c.lo);
    for (let i = 0; i < FPS * (2 + up * 1.4); i++) { if (i === 2) c.target = c.y + up * 3; g.step(DT, {}); g.drainEvents(); rec(g, cam, 'car'); }
  }
  // 短く逆を押す（後ろを 0.1〜0.2 秒だけ撃ち返すような操作）: 先読みが振れてカメラが左右に動く量
  // 右へ歩いている途中で、逆（左）を sec 秒だけ押してまた右へ歩く（後ろへ 1 発撃ち返すような操作）。カメラが後ろへ戻った量
  const tap = (sec) => { const vw = 8; const g = setup(); const cam = new Camera2D(); cam.update(g.player, DT, vw, true, true); // 壁で止まらないよう縦長の画面（横 8m）で
    for (let i = 0; i < FPS * 0.6; i++) { g.step(DT, { right: true }); g.drainEvents(); cam.update(g.player, DT, vw, true); }
    let hi = -1e9, back = 0;
    for (let i = 0; i < FPS * 1.2; i++) { g.step(DT, i < sec * FPS ? { left: true } : { right: true }); g.drainEvents(); const x = cam.update(g.player, DT, vw, true).x0; hi = Math.max(hi, x); back = Math.max(back, hi - x); }
    return { camBackM: round(back, 2) }; };
  const shortReverse = { tap0_1s: tap(0.1), tap0_2s: tap(0.2), hold0_5s: tap(0.5) };
  const sp = [], ac = []; let rev = 0; const revAt = [];
  for (let i = 1; i < log.length; i++) {
    if (log[i].tag !== log[i - 1].tag && (log[i].tag === 'car' || log[i - 1].tag === 'car' || log[i].tag === 'fall')) continue;
    const vx = (log[i].x0 - log[i - 1].x0) / DT, vy = (log[i].cy - log[i - 1].cy) / DT; sp.push(Math.hypot(vx, vy));
    if (i > 1 && log[i - 1].tag === log[i].tag && log[i - 2].tag === log[i].tag) {
      const pvx = (log[i - 1].x0 - log[i - 2].x0) / DT, pvy = (log[i - 1].cy - log[i - 2].cy) / DT; ac.push(Math.hypot(vx - pvx, vy - pvy) / DT);
      if (Math.abs(vx) > 0.02 && Math.abs(pvx) > 0.02 && Math.sign(vx) !== Math.sign(pvx)) { rev++; revAt.push(log[i].tag + '@x'); }
      if (Math.abs(vy) > 0.02 && Math.abs(pvy) > 0.02 && Math.sign(vy) !== Math.sign(pvy)) { rev++; revAt.push(log[i].tag + '@y'); }
    }
  }
  const sxs = log.map((l) => l.sx), sys = log.map((l) => l.sy);
  const stopI = log.findIndex((l) => l.tag === 'stop'); let settle = null;
  for (let i = stopI + 1; i < log.length && log[i].tag === 'stop'; i++) if (Math.abs(log[i].x0 - log[i - 1].x0) / DT < 0.06) { settle = round((i - stopI) * DT, 2); break; }
  const turnI = log.findIndex((l) => l.tag === 'turnL'); const s2 = log.findIndex((l) => l.tag === 'stop2'); const x0a = log[turnI - 1].x0; const x0b = log[s2 - 1].x0;
  const carL = log.filter((l) => l.tag === 'car');
  const carLeadMax = round(Math.max(...carL.map((l) => l.sy)) * 100 - Math.min(...carL.map((l) => l.sy)) * 100, 1);
  R.camera = { shortReverse, frames: log.length, maxSpeedMps: round(Math.max(...sp), 2), maxAccelMps2: round(Math.max(...ac), 1), velocityReversals: rev, reversalsAt: revAt,
    playerScreenX: [round(Math.min(...sxs), 2), round(Math.max(...sxs), 2)], playerScreenY: [round(Math.min(...sys), 2), round(Math.max(...sys), 2)],
    stopSettleSec: settle, turnPanM: round(Math.abs(x0b - x0a), 2), carScreenYSwingPct: carLeadMax,
    carEndScreenY: round(carL.at(-1).sy, 2), jumpCamMoveCm: round((Math.max(...log.filter((l) => l.tag === 'jump' || l.tag === 'land').map((l) => l.cy)) - Math.min(...log.filter((l) => l.tag === 'jump' || l.tag === 'land').map((l) => l.cy))) * 100, 1),
    fallScreenY: [round(Math.min(...log.filter((l) => l.tag === 'fall').map((l) => l.sy)), 2), round(Math.max(...log.filter((l) => l.tag === 'fall').map((l) => l.sy)), 2)],
    screenXLowAt: log.reduce((m, l) => l.sx < m.sx ? l : m, log[0]).tag };
}


// ---- 型ごとの歩き方: 実際の速さ（Game の enemyWalk と同じ式）・歩幅・1 歩の時間・上下動・前傾・腕振り・足すべり ----
{
  const { GAIT } = await import('../../shared/art/pose.js');
  const D = new Game({ stageIndex: 0, noEnemies: true }).D; const out = {};
  const types = { '0': GAIT[0], '1': GAIT[1], '2': GAIT[2], boss: GAIT.boss }; const pace = { '0': 1, '1': 1.08, '2': 0.84, boss: 1 };
  for (const [k, G] of Object.entries(types)) {
    const v = D.walk * pace[k]; const A = new Animator(7); let x = 0, t = 0; const log = [];
    for (let i = 0; i < FPS * 2.5; i++) { x += v * DT; t += DT; const o = A.update(DT, { x, face: 1, kind: 'move', air: false, vy: 0, aimTarget: 0, gunY: 1.35, t, gait: G, etype: k }); if (i > FPS) log.push({ x, o, c: contacts({ x }, o) }); }
    let slip = 0; for (let i = 1; i < log.length; i++) for (const j of [0, 1]) { const a = log[i - 1].c[j], b = log[i].c[j]; const on = []; if (a.hy < 0.012 && b.hy < 0.012) on.push(b.hx - a.hx); if (a.ty < 0.012 && b.ty < 0.012) on.push(b.tx - a.tx); if (on.length) { const d = on.reduce((m, q) => (Math.abs(q) < Math.abs(m) ? q : m)); if (d < 0.02) slip = Math.max(slip, Math.abs(d)); } }
    const st = log.map((l, i) => (l.o.step ? i : -1)).filter((i) => i >= 0);
    const heads = log.map((l) => l.o.pose.head[1]); const hands = log.map((l) => l.o.pose.arms[1].hand[0]); const lifts = log.map((l) => Math.max(l.o.pose.legs[0].ankle[1], l.o.pose.legs[1].ankle[1]));
    out[k] = { speed: round(v, 2), strideM: st.length > 1 ? round((log[st.at(-1)].x - log[st[0]].x) / (st.length - 1), 3) : null, stepSec: st.length > 1 ? round((st.at(-1) - st[0]) * DT / (st.length - 1), 3) : null,
      headBobCm: round((Math.max(...heads) - Math.min(...heads)) * 100, 1), leanDeg: round(log.reduce((a, l) => a + l.o.pose.lean, 0) / log.length * 180 / Math.PI, 1), armSwingCm: round((Math.max(...hands) - Math.min(...hands)) * 100, 1), footLiftCm: round(Math.max(...lifts) * 100 - SKEL.ankleH * 100, 1), slipMaxCm: round(slip * 100, 2) };
  }
  R.gaitByType = out;
}


// ---- 足音と床: 自動操縦で 3 棟を 90 秒ずつ進み、足音（Animator の step）ごとに床の種類を記録。かかとが床に着いたフレームか・かごの中は金属か ----
{
  const { Autopilot } = await import('../../shared/core/autopilot.js');
  const { surfaceAt, areaOf } = await import('../../shared/art/areas.js');
  const { floorOf } = await import('../../shared/core/const.js');
  const out = { bySurface: {}, byBuilding: {}, carSteps: 0, carStepsMetal: 0, heelOnFloorPct: null, mismatch: 0 }; let heel = 0, n = 0;
  for (const si of [1, 2, 3]) {
    const g = new Game({ stageIndex: si, invincible: true }); const bot = new Autopilot(g, { shoot: true }); const A = new Animator(3); const seen = new Set();
    for (let i = 0; i < FPS * 90; i++) { g.step(DT, bot.input()); g.drainEvents(); const p = g.player; const o = A.update(DT, playerAnimState(p, i * DT, g));
      if (!o.step) continue;
      const car = !!(p.support && p.support.kind === 'car'); const f = floorOf(p.y + 0.1);
      const surf = surfaceAt(g.stage.theme, f, { car, esc: p.state === 'esc' });
      out.bySurface[surf] = (out.bySurface[surf] || 0) + 1; seen.add(surf);
      if (car) { out.carSteps++; if (surf === 'metal') out.carStepsMetal++; }
      else { const a = areaOf(g.stage.theme, f); if (a && a.surface !== surf) out.mismatch++; }
      n++; const minH = Math.min(...o.pose.legs.map((L) => Math.min(L.heel[1], L.toe[1]))); if (minH < 0.015) heel++;
      if (g.stageClear || g.over) break; }
    out.byBuilding[g.stage.theme] = [...seen];
  }
  out.steps = n; out.heelOnFloorPct = n ? round(heel / n * 100, 1) : null;
  // 音そのものの違い（耳の確認は週末）: 明るさ＝ゼロ交差の割合、響き＝最大から -20dB に下がるまでの時間
  const { SFX2 } = await import('../../shared/audio/sfx2.js');
  const desc = (name) => { const [L] = SFX2[name](); let zc = 0, pk = 0, pi = 0; for (let i = 1; i < L.length; i++) { if ((L[i] >= 0) !== (L[i - 1] >= 0)) zc++; if (Math.abs(L[i]) > pk) { pk = Math.abs(L[i]); pi = i; } }
    let end = pi; const w = 240; for (let i = pi; i < L.length - w; i += w) { let m = 0; for (let j = 0; j < w; j++) m = Math.max(m, Math.abs(L[i + j])); if (m > pk * 0.1) end = i + w; } return { zcPerMs: round(zc / (L.length / 48), 2), ringMs: round((end - pi) / 48, 1) }; };
  out.sound = { tile: desc('step0'), carpet: desc('stepC0'), metal: desc('stepM0'), concrete: desc('stepK0') };
  R.footstepSurface = out;
  // 足音の主ごとの音（タイルの床）: 床の音を rate で読み替え、型の音を重ねた混ぜた結果の明るさ・低音の割合・大きさ
  const { STEP_WHO, STEP_SURF } = await import('../../shared/audio/engine.js');
  const mix = (who) => { const W = STEP_WHO[who]; const [B] = SFX2.step0(); const n = Math.floor(B.length / W.rate); const m = new Float32Array(n + 24000);
    for (let i = 0; i < n; i++) { const x = i * W.rate, k = Math.floor(x), f = x - k; m[i] = ((B[k] || 0) * (1 - f) + (B[k + 1] || 0) * f) * W.base; }
    if (W.pre) { const [O] = SFX2[W.pre + '0'](); for (let i = 0; i < O.length && i < m.length; i++) m[i] += O[i] * W.gain; }
    let zc = 0, e = 0, lo = 0, lp = 0, pk = 0; const a = 1 - Math.exp(-2 * Math.PI * 150 / 48000);
    for (let i = 1; i < m.length; i++) { if ((m[i] >= 0) !== (m[i - 1] >= 0) && Math.abs(m[i]) > 1e-4) zc++; lp += a * (m[i] - lp); e += m[i] * m[i]; lo += lp * lp; pk = Math.max(pk, Math.abs(m[i])); }
    let act = 0; for (let i = 0; i < m.length; i++) if (Math.abs(m[i]) > pk * 0.02) act++;
    return { zcPerMs: round(zc / (act / 48 || 1), 2), activeMs: round(act / 48, 1), lowUnder150HzPct: round(lo / (e || 1) * 100, 1), rms: round(Math.sqrt(e / (act || 1)) * 100, 2) }; };
  R.footstepWho = { guard: mix('none'), heavy: mix('heavy'), leader: mix('leader'), playerRun: mix('run'), playerGainWalkRun: [0.6, 1.4] };
}


// ---- BIT: 主人公が振り向いたとき・案内の向きが変わったときの遅れと行き過ぎ（毎フレーム記録） ----
{
  const { BuddyMotion } = await import('../../shared/art/buddy.js');
  const p = { x: 5, y: 0, face: 1 }; const b = new BuddyMotion(p); const log = []; let gx = 1;
  for (let i = 0; i < FPS * 3; i++) { const t = i * DT; if (t >= 0.5) p.face = -1; if (t >= 1.8) gx = -1; b.update(p, DT, t, { gx }); log.push({ t, x: b.x, lx: b.lx, turn: b.turn, tilt: b.tilt }); }
  const after = (t0, key, from, to) => { const L = log.filter((l) => l.t >= t0); const i90 = L.findIndex((l) => (l[key] - from) / (to - from) >= 0.9); const over = Math.max(...L.map((l) => (l[key] - from) / (to - from))) - 1; return { to90Sec: i90 < 0 ? null : round(L[i90].t - t0 + DT, 3), overshootPct: round(Math.max(0, over) * 100, 1) }; };
  const bodyX = after(0.5, 'x', 5 - 0.45, 5 + 0.45);
  const tiltMaxDeg = round(Math.max(...log.map((l) => Math.abs(l.tilt))) * 180 / Math.PI, 1);
  const lensSteps = log.slice(1).map((l, i) => Math.abs(l.lx - log[i].lx)); 
  // 止まり際: 主人公が 3.2m/秒で 1.5 秒歩いて止まったとき、BIT が止まった位置からどれだけ行き過ぎて戻るか・落ち着くまで
  const q = { x: 2, y: 0, face: 1 }; const bb = new BuddyMotion(q); const xs = []; let tStop = 1.5;
  for (let i = 0; i < FPS * 4; i++) { const t = i * DT; q.x += 3.2 * Math.max(0, Math.min(1, (tStop - t) / 0.08 + 1)) * DT; /* ゲームと同じ 0.08 秒の減速 */ bb.update(q, DT, t, { gx: 1 }); xs.push({ t, x: bb.x, yAbs: bb.y, tilt: bb.tilt, prop: bb.propW }); }
  const fin = xs.at(-1).x; const aft = xs.filter((l) => l.t >= tStop);
  const peak = Math.max(...aft.map((l) => l.x)); const settle = aft.findLastIndex((l) => Math.abs(l.x - fin) > 0.01);
  const stopOvershootCm = round((peak - fin) * 100, 1), stopSettleSec = round((settle + 1) * DT, 3);
  const deg = (v) => round(v * 180 / Math.PI, 1);
  const cruiseTiltDeg = deg(xs.find((l) => l.t >= 1.2).tilt), brakeTiltMinDeg = deg(Math.min(...aft.filter((l) => l.t < tStop + 0.6).map((l) => l.tilt)));
  const tiltSteps = xs.slice(1).map((l, i) => Math.abs(l.tilt - xs[i].tilt) / DT); const tiltMaxRateDegPerSec = deg(Math.max(...tiltSteps));
  // 止まり際の浮き沈み（同じ動きで沈みを切った場合との高さの差）とプロペラの回転（rad/秒）: 浮いているだけ・歩きに付いていく・ブレーキ
  const { BUDDY_K } = await import('../../shared/art/buddy.js'); const dA = BUDDY_K.dipA; BUDDY_K.dipA = 0;
  const q2 = { x: 2, y: 0, face: 1 }; const b2 = new BuddyMotion(q2); const ys0 = [];
  for (let i = 0; i < FPS * 4; i++) { const t = i * DT; q2.x += 3.2 * Math.max(0, Math.min(1, (tStop - t) / 0.08 + 1)) * DT; b2.update(q2, DT, t, { gx: 1 }); ys0.push(b2.y); }
  BUDDY_K.dipA = dA;
  const diff = xs.map((l, i) => l.yAbs - ys0[i]);
  const win = xs.map((l, i) => ({ t: l.t, d: diff[i] })).filter((l) => l.t >= tStop - 0.1 && l.t < tStop + 1.2);
  const mn = Math.min(...win.map((l) => l.d)); const iMin = win.findIndex((l) => l.d === mn);
  const back = win.slice(iMin).findIndex((l) => l.d > mn * 0.1);
  const brakeWin = aft.filter((l) => l.t < tStop + 0.8);
  R.buddyBrake = { dipCm: round(-mn * 100, 1), dipAtSec: round(win[iMin].t - tStop, 3), dipBackTo10pctSec: back < 0 ? null : round(win[iMin + back].t - tStop, 3), propHover: round(xs.at(-1).prop, 1), propCruise: round(xs.find((l) => l.t >= 1.2).prop, 1), propBrakeMax: round(Math.max(...brakeWin.map((l) => l.prop)), 1) };
  R.buddy = { stopOvershootCm, stopSettleSec, cruiseTiltDeg, brakeTiltMinDeg, tiltMaxRateDegPerSec, bodyTurn: after(0.5, 'turn', 1, -1), bodyMoveAcross: bodyX, lens: after(1.8, 'lx', 1, -1), tiltMaxDeg, lensMaxStepPerFrame: round(Math.max(...lensSteps), 3) };
}


// ---- エスカレーターの乗り降り: 乗り口の 0.5m 手前から歩いて乗る → 上で降りて立ち止まる。体の飛び・足が段をこすらないか・着地の回数 ----
{
  const { escTread } = await import('../../shared/art/pose.js');
  const out = {};
  for (const off of [0.5, 0]) {
    const g = setup(); const A = new Animator(4); let t = 0; const e = g.stage.escalators[0]; const p = g.player;
    const tread = (x) => { const u = (x - e.xBot) / (e.xTop - e.xBot); if (u < 0 || u > 1) return u < 0 ? level(e.upper - 1) : level(e.upper); return level(e.upper - 1) + FLOOR_H * u + escTread(e, u); };
    const d = Math.sign(e.xTop - e.xBot); // 乗り口の手前から、上る向きへ歩いて近づく
    p.x = e.xBot - d * (off + 0.4); p.y = level(e.upper - 1); p.face = d;
    for (let i = 0; i < 40; i++) frame(g, A, {}, (t += DT));
    while ((e.xBot - d * off - p.x) * d > 0) frame(g, A, d > 0 ? { right: true } : { left: true }, (t += DT));
    g.startEsc(e, 1);
    let prevX = p.x, prevY = p.y, jump = 0, scrape = 0, pen = 0, lands = 0, prevC = null, i = 0, boardLands = 0;
    for (; i < FPS * 12 && (p.state === 'esc' || i < FPS * 0.1); i++) {
      const r = frame(g, A, {}, (t += DT)); jump = Math.max(jump, Math.hypot(p.x - prevX, p.y - prevY) - ESC_SPEED_M * DT); prevX = p.x; prevY = p.y;
      const f = Math.sign(r.o.faceV || 1);
      const c = r.o.pose.legs.map((L) => { const pts = [L.heel, L.toe].map((q) => ({ x: p.x + f * q[0], y: p.y + q[1] })); const lo = Math.min(...pts.map((q) => q.y - tread(q.x))); return { x: (pts[0].x + pts[1].x) / 2, lo }; });
      if (i < FPS * 0.5) for (const q of c) pen = Math.max(pen, -q.lo);
      if (prevC && i < FPS * 0.5) c.forEach((q, k) => { const P0 = prevC[k]; const rel = (q.x - p.x) - (P0.x - prevX + (p.x - prevX)); if (q.lo < 0.01 && P0.lo < 0.01 && Math.abs((q.x - P0.x) - (p.x - prevX) * 0) > 0) {} ; if (P0.lo >= 0.012 && q.lo < 0.012) boardLands++; });
      prevC = c;
    }
    // 降りて立ち止まる 0.8 秒
    let exitLands = 0, exitSlip = 0; prevC = null; let px0 = p.x;
    for (let k = 0; k < FPS * 0.8; k++) { const r = frame(g, A, {}, (t += DT)); const f = Math.sign(r.o.faceV || 1);
      const c = r.o.pose.legs.map((L) => ({ hx: p.x + f * L.heel[0], hy: L.heel[1], tx: p.x + f * L.toe[0], ty: L.toe[1] }));
      if (prevC) c.forEach((q, j) => { const P0 = prevC[j]; if (Math.min(P0.hy, P0.ty) >= 0.012 && Math.min(q.hy, q.ty) < 0.012) exitLands++; if (q.hy < 0.012 && P0.hy < 0.012) exitSlip = Math.max(exitSlip, Math.abs(q.hx - P0.hx)); if (q.ty < 0.012 && P0.ty < 0.012) exitSlip = Math.max(exitSlip, Math.abs(q.tx - P0.tx)); });
      prevC = c; }
    out['from' + off + 'm'] = { rootJumpMaxCmPerFrame: round(Math.max(0, jump) * 100, 1), boardFootLandings: boardLands, boardPenetrationMaxCm: round(pen * 100, 1), exitFootLandings: exitLands, exitSlipMaxCm: round(exitSlip * 100, 2) };
  }
  R.escalatorBoard = out;
}


// ---- 速さごとの頭の上下（本物: 歩き 4〜5cm・走り 6〜8cm。速いほど大きい） ----
{
  const out = {};
  for (const v of [1.2, 1.6, 2.4, 3.2]) { const A = new Animator(1); let x = 0; const hs = [];
    for (let i = 0; i < FPS * 3; i++) { x += v * DT; const o = A.update(DT, { x, face: 1, kind: 'move', air: false, vy: 0, t: i * DT }); if (i > FPS) hs.push(o.pose.head[1]); }
    out[v + 'mps'] = round((Math.max(...hs) - Math.min(...hs)) * 100, 1); }
  R.headBobBySpeedCm = out;
}


// ---- 動いているかごの壁（扉の内側）を押す・壁に当たった瞬間の跳ね返り ----
{
  const { CAR_W } = await import('../../shared/core/const.js');
  const g = new Game({ stageIndex: 0, noEnemies: true }); const p = g.player;
  for (let i = 0; i < 30; i++) { g.step(DT, {}); g.drainEvents(); }
  const c = g.cars.filter((k) => !k.auto && k.hi - k.lo >= 2).sort((a, b) => (b.hi - b.lo) - (a.hi - a.lo))[0];
  c.y = (c.lo - 1) * 3; p.x = c.x - 0.3; p.y = c.y; p.grounded = true; p.support = { kind: 'car', car: c }; p.vx = 0; p.face = 1;
  const A = new Animator(9); let t = 0; for (let i = 0; i < 20; i++) frame(g, A, {}, (t += DT));
  c.target = c.y + 6; let last = null, first = null, slip = 0, prev = null;
  for (let i = 0; i < FPS * 1.6; i++) { const r = frame(g, A, { right: true }, (t += DT)); const f = Math.sign(r.o.faceV || 1) * Math.max(0.22, Math.abs(r.o.faceV));
    const H = r.o.pose.arms[1].hand; const hx = p.x + f * H[0]; const wallX = c.x + CAR_W / 2 - 0.05; const cc = contacts(p, r.o);
    if (p.pushWall && c.state === 'moving') { if (first == null) first = i; last = { gapCm: round((wallX - hx) * 100 - 3.5, 1), handY: round(H[1], 2) };
      if (prev) cc.forEach((q, j) => { if (q.hy < 0.012 && prev[j].hy < 0.012) slip = Math.max(slip, Math.abs(q.hx - prev[j].hx)); }); }
    prev = cc; }
  // 跳ね返り: 外壁へ走って当たったときの前傾の変化（当たる直前との差の最小、度）と戻るまでの時間
  const g2 = setup(); const B = new Animator(9); let t2 = 0; const L = [];
  for (let i = 0; i < FPS * 2.5; i++) { const r = frame(g2, B, { left: true }, (t2 += DT)); L.push({ push: !!g2.player.pushWall, lean: r.o.pose.lean, head: r.o.pose.headTilt }); }
  const k0 = L.findIndex((l) => l.push); const before = L[k0 - 1].lean;
  const win = L.slice(k0, k0 + Math.round(FPS * 0.3)); const minLean = Math.min(...win.map((l) => l.lean));
  R.wallBump = { carWall: { palmToWallCm: last && last.gapCm, handHeightM: last && last.handY, footSlipCm: round(slip * 100, 2) }, recoilLeanDeg: round((minLean - before) * 180 / Math.PI, 1), recoilAtSec: round(win.findIndex((l) => l.lean === minLean) * DT, 3) };
}

// ---- 落ちた高さごとの着地: 着地から 90% の速さまで（右を押したまま落ちる）と、絵の腰の沈みが最も深い時刻 ----
{
  const res = {};
  for (const h of [0.6, 2.0, 3.0]) {
    const g = setup(); const A = new Animator(1); let t = 0;
    let stand = 0; for (let i = 0; i < 10; i++) stand = frame(g, A, {}, (t += DT)).o.pose.hip[1];
    const p = g.player; p.y += h; p.grounded = false; p.vy = 0; p.vx = 0; p.fallFrom = p.y; p.support = null; p.airT = 0;
    let land = -1, k90 = -1, hip0 = null, hipMin = 9, hipMinK = -1, drop = null;
    for (let i = 0; i < FPS * 2; i++) {
      const r = frame(g, A, i < 3 ? {} : { right: true }, (t += DT));
      const le = r.ev.find((e) => e.type === 'land'); if (le && land < 0) { land = i; drop = le.drop ?? h; }
      if (land < 0) { hip0 = r.o.pose.hip[1]; continue; }
      const k = i - land; const hy = r.o.pose.hip[1];
      if (k < FPS * 0.4 && hy < hipMin) { hipMin = hy; hipMinK = k; }
      if (k90 < 0 && Math.abs(p.vx) >= 3.2 * 0.9) k90 = k;
    }
    res[`drop${h}m`] = { landed: land >= 0, toSpeed90Sec: round(k90 * DT, 3), squashDeepestSec: round(hipMinK * DT, 3), squashCm: round((stand - hipMin) * 100, 1) };
  }
  R.landStart = res;
}

// ---- 跳ぶ・着地の足: 踏み切りでかかと→つま先の順に離れるか、着地でつま先から着いてかかとが下りるか（浮き・めり込み） ----
{
  const one = (run) => { const g = setup(); const A = new Animator(1); let t = 0; const y0 = g.player.y; const L = [];
    for (let i = 0; i < FPS * 0.5; i++) { g.step(DT, run ? { right: true } : {}); g.drainEvents(); A.update(DT, playerAnimState(g.player, (t += DT))); }
    for (let i = 0; i < FPS * 1.2; i++) { g.step(DT, { ...(run ? { right: true } : {}), jump: i < 2 }); g.drainEvents(); const o = A.update(DT, playerAnimState(g.player, (t += DT))); const p = g.player; const r = p.y - y0;
      L.push({ g: p.grounded, legs: o.pose.legs.map((q) => ({ h: r + q.heel[1], o: r + q.toe[1] })) }); }
    // 踏み切り: 足ごとに、かかとが 1cm 上がったフレームとつま先が 1cm 上がったフレーム
    const off = [0, 1].map((k) => ({ heel: L.findIndex((l) => l.legs[k].h > 0.01), toe: L.findIndex((l) => l.legs[k].o > 0.01) }));
    // 着地: 物理で床に着いたフレーム li。最初に床（1cm 以内）に触れた点、着いてからの 0.12 秒の浮き（体重を支える足＝低い方の足の最下点）とめり込み
    const li = L.findIndex((l, i) => i > 5 && l.g); let first = null, firstAt = null;
    for (let i = li - 4; i <= li + 2 && first == null; i++) for (const q of L[i].legs) { if (q.o < 0.01 && q.h > q.o + 0.01) { first = 'toe'; firstAt = i - li; } else if (q.h < 0.01) { first = 'heel'; firstAt = i - li; } }
    const after = L.slice(li, li + Math.max(1, Math.round(FPS * 0.05))); /* 着いた直後 0.05 秒（走りはその後また両足が浮く） */ const support = after.map((l) => Math.min(...l.legs.map((q) => Math.min(q.h, q.o))));
    const heelDown = L.slice(li).findIndex((l) => Math.min(...l.legs.map((q) => q.h)) < 0.003);
    const pen = Math.min(...L.slice(li - 6, li + Math.round(FPS * 0.3)).flatMap((l) => l.legs.flatMap((q) => [q.h, q.o])));
    return { takeoffHeelBeforeToe: off.every((f) => f.heel <= f.toe), takeoffFrames: off, landFirst: first, landFirstFrame: firstAt, floatFirst005sCm: round(Math.max(...support) * 100, 1), penetrationCm: round(Math.max(0, -pen) * 100, 1), heelDownSec: round(heelDown * DT, 3) }; };
  R.jumpFeet = { stand: one(false), run: one(true) };
}

// ---- 表情: 目と眉が先、口が 0.05 秒遅れて動くか（ふだん→驚き、驚き→笑い、→やられ） ----
{
  const { ExprBlend } = await import('../../shared/art/expr.js');
  const sw = (from, to) => { const E = new ExprBlend(); for (let i = 0; i < FPS; i++) E.update(from, DT); const L = [];
    for (let i = 0; i < FPS * 0.6; i++) { E.update(to, DT); L.push([(i + 1) * DT, E.upper[to], E.mouth[to]]); }
    const at = (j, v) => { const r = L.find((l) => l[j] >= v - 1e-9); return r ? round(r[0], 3) : null; };
    return { upper50: at(1, 0.5), mouth50: at(2, 0.5), upper100: at(1, 1), mouth100: at(2, 1), mouthLagSec: round(at(2, 0.5) - at(1, 0.5), 3) }; };
  R.expression = { toSurprise: sw('normal', 'surprise'), surpriseToSmile: sw('surprise', 'smile'), toHurt: sw('normal', 'hurt') };
}

// ---- マフラーの尾: 体（胴の帯）の中に入り込む割合（横向きのとき）・急に止まって落ち着くまで・フレームレートによる違い ----
{
  const { ScarfSim, SCARF_K, torsoBand } = await import('../../shared/art/scarf.js');
  const runSeq = (push, fps) => { const dt = 1 / fps; const K0 = SCARF_K.push; SCARF_K.push = push;
    const g = setup(); const A = new Animator(1); const S = new ScarfSim(); let t = 0, inside = 0, tot = 0; const tips = [];
    const seq = [[{}, 0.5], [{ right: true }, 1.5], [{}, 1.0], [{ left: true }, 1.2], [{}, 0.6], [{ right: true, jump: true }, 0.1], [{ right: true }, 1.0], [{}, 1.0]];
    for (const [inp, sec] of seq) for (let i = 0; i < Math.round(sec * fps); i++) { g.step(dt, inp); g.drainEvents(); const o = A.update(dt, playerAnimState(g.player, (t += dt))); const pts = S.update(g.player, o, dt);
      if (Math.abs(o.faceV) >= 0.6) { const b = torsoBand(g.player, o.pose, o.faceV); for (const q of pts.slice(2)) { tot++; if (q.y > b.y0 && q.y < b.y1 && (q.x - b.backAt(q.y)) * b.f > 0.005 && (q.x - b.frontAt(q.y)) * b.f < 0) inside++; } }
      tips.push({ t, x: pts.at(-1).x - g.player.x, y: pts.at(-1).y - g.player.y }); }
    SCARF_K.push = K0; return { insidePct: round(inside / Math.max(1, tot) * 100, 1), tips }; };
  const on = runSeq(SCARF_K.push, FPS), off = runSeq(0, FPS);
  // 60fps と 20fps の尾の先の位置の差（同じ時刻で比べる）
  const a = runSeq(SCARF_K.push, 60).tips, b = runSeq(SCARF_K.push, 20).tips; let dmax = 0;
  for (const q of b) { const r = a.reduce((m, x) => (Math.abs(x.t - q.t) < Math.abs(m.t - q.t) ? x : m)); dmax = Math.max(dmax, Math.hypot(r.x - q.x, r.y - q.y)); }
  R.scarf = { insideBodyPct: on.insidePct, insideBodyPctWithoutPush: off.insidePct, tip60vs20MaxCm: round(dmax * 100, 1) };
}

// ---- かごの操作盤: 指先（手首から 7.5cm 先）とボタンの距離。かごの中の立つ位置・向き・上下を変えて押す ----
{
  const { CAR_PANEL, PRESS_FINGER } = await import('../../shared/art/pose.js');
  const g = new Game({ stageIndex: 0, noEnemies: true }); const p = g.player; for (let i = 0; i < 30; i++) { g.step(DT, {}); g.drainEvents(); }
  const c = g.cars.filter((k) => !k.auto).sort((a, b) => (b.hi - b.lo) - (a.hi - a.lo))[0];
  const res = []; let reach = 0, n = 0;
  for (const face of [1, -1]) for (const off of [-0.5, -0.3, -0.1, 0.1, 0.3, 0.5]) for (const up of [true, false]) {
    c.y = level(c.lo + 1); c.target = up ? c.y + 3 : c.y - 3; c.state = 'moving';
    p.x = c.x + off; p.y = c.y; p.face = face; p.support = { kind: 'car', car: c }; p.grounded = true; p.state = 'play';
    const A = new Animator(7); let best = 9;
    for (let i = 0; i < FPS * 0.5; i++) { p.pressT = i === 0 ? 0 : p.pressT + DT; if (i === 0) for (let k = 0; k < 10; k++) A.update(DT, { ...playerAnimState({ ...p, pressT: null }, k * DT) }); const s = playerAnimState(p, 1 + i * DT); const o = A.update(DT, s);
      if (!s.pressBtn || s.press == null) continue; const H = o.pose.arms[1]; const ux = H.hand[0] - H.elbow[0], uy = H.hand[1] - H.elbow[1], ul = Math.hypot(ux, uy) || 1;
      const tip = [H.hand[0] + ux / ul * PRESS_FINGER, H.hand[1] + uy / ul * PRESS_FINGER]; best = Math.min(best, Math.hypot(tip[0] - s.pressBtn[0], tip[1] - s.pressBtn[1])); }
    n++; if (best < 0.03) reach++; res.push(best); }
  res.sort((a, b) => a - b);
  R.carPanel = { cases: n, tipWithin3cmPct: round(reach / n * 100, 1), tipToButtonMedianCm: round(res[res.length >> 1] * 100, 1), tipToButtonMaxCm: round(res.at(-1) * 100, 1) };
}

// ---- キャラごとの個性: 重装のかかとの沈み（同じ歩きで heel なしと比べる）・班長の歩き出しの手振り ----
{
  const { GAIT, WAVE_LEN } = await import('../../shared/art/pose.js');
  const run = (et, gait) => { const A = new Animator(3); let x = 0; const out = [];
    for (let i = 0; i < FPS * 3; i++) { const mv = i >= FPS * 0.5; x += mv ? 1.34 * DT : 0; const o = A.update(DT, { x, face: 1, kind: mv ? 'move' : 'idle', etype: et, gait, t: i * DT, gunY: 1.35, aimTarget: 0 });
      out.push({ mv, hip: o.pose.hip[1], hand: o.pose.arms[1].hand[1], sh: o.pose.arms[1].shoulder[1], heelT: A.heelT, wave: A.waveT }); } return out; };
  const a = run(2, GAIT[2]), b = run(2, { ...GAIT[2], heel: 0 });
  const d = a.map((f, i) => b[i].hip - f.hip); const sinkMax = Math.max(...d);
  // 沈みが 2mm を超えている連続区間の長さ（秒）
  let seg = 0, segs = []; for (const v of d) { if (v > 0.002) seg++; else if (seg) { segs.push(seg * DT); seg = 0; } }
  const w = run(1, GAIT[1]); const wv = w.filter((f) => f.wave != null);
  const above = w.filter((f) => f.mv && f.hand > f.sh).length * DT;
  R.personality = { heavyHeelSinkCm: round(sinkMax * 100, 1), heavyHeelSinkSecMedian: round(segs.sort((x, y) => x - y)[segs.length >> 1] || 0, 3), leaderWaveSec: round(wv.length * DT, 3), leaderHandAboveShoulderSec: round(above, 3), waveLen: WAVE_LEN };
}

// ---- 撃つ手応え: 押してから弾が出るまでのフレーム、銃・肩・腰が後ろへ動く最大の時刻（反動が体へ伝わる順）。
// 構えたまま 2 発目を撃つ場合と撃たない場合を同じ条件で動かし、差を取る ----
{
  const run = (fire2) => { const g = setup(); const A = new Animator(4); let t = 0; const out = []; let shotFrame = null;
    for (let i = 0; i < FPS; i++) frame(g, A, {}, (t += DT));
    for (let i = 0; i < Math.round(FPS * 0.3) + Math.round(FPS * 0.4); i++) { const f2 = fire2 && i === Math.round(FPS * 0.3); if (!fire2 && i >= Math.round(FPS * 0.3)) g.player.shootT = 0.25 - DT; /* 撃たない側は構えだけ保つ（反動の範囲外） */ const r = frame(g, A, { fire: i === 0 || f2 }, (t += DT));
      if (i >= Math.round(FPS * 0.3)) { if (fire2 && shotFrame == null && r.ev.some((e) => e.type === 'shot')) shotFrame = i - Math.round(FPS * 0.3); out.push(r.o.pose); } }
    return { out, shotFrame }; };
  const a = run(true), b = run(false); const pk = { gun: [0, 0], sh: [0, 0], hip: [0, 0] }; let settle = null;
  a.out.forEach((P, i) => { const Q = b.out[i]; const d = { gun: Q.arms[0].hand[0] - P.arms[0].hand[0], sh: Q.arms[0].shoulder[0] - P.arms[0].shoulder[0], hip: Q.hip[0] - P.hip[0] };
    for (const k in d) if (d[k] > pk[k][0]) pk[k] = [d[k], i];
    const all = Math.max(Math.abs(d.gun), Math.abs(d.sh), Math.abs(d.hip)); if (i > 1 && settle == null && all < 0.002) settle = i; });
  R.shot = { inputToShotFrames: a.shotFrame, gunBackCm: round(pk.gun[0] * 100, 1), gunPeakSec: round(pk.gun[1] * DT, 3), shoulderBackCm: round(pk.sh[0] * 100, 1), shoulderPeakSec: round(pk.sh[1] * DT, 3), hipBackCm: round(pk.hip[0] * 100, 1), hipPeakSec: round(pk.hip[1] * DT, 3), settleSec: settle == null ? null : round(settle * DT, 3) };
}
// ---- 押されて踏みとどまる: 隊長が撃たれて耐えたとき（0.25m 押し戻される）の重心と足 ----
{
  const g = new Game({ stageIndex: 0 }); for (let i = 0; i < 30; i++) { g.step(DT, {}); g.drainEvents(); }
  g.enemies.length = 0; g.stageDef = { ...g.stageDef, boss: true }; g.spawnBoss(); const e = g.boss; const p = g.player; p.inv = 1e9;
  const A = new Animator(9); let t = 0; const rows = []; let shotAt = null;
  for (let i = 0; i < FPS * 4.5; i++) {
    p.y = e.y; p.x = Math.max(0.5, Math.min(15.5, e.x - e.dir * 4)); p.vx = 0; p.grounded = true; p.support = { kind: 'floor' };
    if (shotAt == null && e.state !== 'spawn') { e.fireCd = 9; e.stance = 'stand'; if (e.state === 'windup') { e.state = 'alert'; e.t = 0; } } // 立って構えた状態で撃たれる場合
    if (i === Math.round(FPS * 3)) { g.hit(e, 'shot'); shotAt = i; var pushX0 = e.x; }
    g.step(DT, {}); g.drainEvents(); g.bullets && (g.bullets.length = 0);
    const o = A.update(DT, enemyAnimState(e, g, (t += DT)));
    if (shotAt != null && i - shotAt < FPS * 0.5) { const f = Math.sign(o.faceV || 1) * Math.max(0.22, Math.abs(o.faceV)); const P = o.pose; const W = (x) => e.x + f * x;
      const com = W(P.hip[0] * 0.5 + P.chest[0] * 0.35 + P.head[0] * 0.15); const gr = P.legs.filter((L) => Math.min(L.heel[1], L.toe[1]) < 0.015);
      rows.push({ x: e.x, com, sup: gr.flatMap((L) => [W(L.heel[0]), W(L.toe[0])]), feet: P.legs.map((L) => [W(Math.min(L.heel[0], L.toe[0]) * 0.5 + Math.max(L.heel[0], L.toe[0]) * 0.5), Math.min(L.heel[1], L.toe[1])]) }); }
  }
  let inside = 0, slip = 0, steps = 0, liftMax = 0, inAfter = 0, nAfter = 0;
  rows.forEach((r, i) => { if (i * DT < 0.15) return; nAfter++; if (r.sup.length && r.com >= Math.min(...r.sup) - 0.01 && r.com <= Math.max(...r.sup) + 0.01) inAfter++; });
  rows.forEach((r, i) => { if (r.sup.length && r.com >= Math.min(...r.sup) - 0.01 && r.com <= Math.max(...r.sup) + 0.01) inside++;
    if (i) r.feet.forEach((F, j) => { const q = rows[i - 1].feet[j]; if (F[1] < 0.005 && q[1] < 0.005) slip = Math.max(slip, Math.abs(F[0] - q[0])); if (F[1] >= 0.01 && q[1] < 0.01) steps++; liftMax = Math.max(liftMax, F[1]); }); });
  const moved = rows.length ? Math.abs(rows.at(-1).x - pushX0) : 0; let maxStep = 0; rows.forEach((r, i) => { if (i) maxStep = Math.max(maxStep, Math.abs(r.x - rows[i - 1].x)); });
  R.pushRecover = { pushedM: round(moved, 3), bodyMaxCmPerFrame: round(maxStep * 100, 1), comInsideSupportPct: round(inside / Math.max(1, rows.length) * 100, 1), comInsideAfterCatchPct: round(inAfter / Math.max(1, nAfter) * 100, 1), footSlipMaxCm: round(slip * 100, 1), stepsTaken: steps, footLiftMaxCm: round(liftMax * 100, 1) };
}

// ---- ジャンプの頂点の間: その場で跳び、膝の高さ（腰から）と体を丸める時間 ----
{
  const g = setup(); const A = new Animator(3); let t = 0; for (let i = 0; i < FPS; i++) frame(g, A, {}, (t += DT));
  const lerp = (a, b, k) => a + (b - a) * k; const rows = []; for (let i = 0; i < FPS * 1.2; i++) { const r = frame(g, A, { jump: i < 3 }, (t += DT)); const P = r.o.pose; if (!r.s.air) { if (rows.length) break; continue; }
    const kneeRel = Math.max(...P.legs.map((L) => L.knee[1])) - P.hip[1]; rows.push({ vy: g.player.vy, kneeRel, lean: P.lean ?? 0 }); }
  const apexI = rows.reduce((b, r, i) => (Math.abs(r.vy) < Math.abs(rows[b].vy) ? i : b), 0);
  // 頂点の前後 0.1 秒を結んだ直線を「丸めない場合」とみなし、それより膝が上がった分を測る
  const w = Math.round(FPS * 0.1), a0 = Math.max(0, apexI - w), a1 = Math.min(rows.length - 1, apexI + w);
  const extra = rows.map((r, i) => (i < a0 || i > a1 ? 0 : r.kneeRel - lerp(rows[a0].kneeRel, rows[a1].kneeRel, (i - a0) / Math.max(1, a1 - a0))));
  const peak = Math.max(...extra); const over = extra.filter((v) => v >= peak / 2).length * DT;
  R.jumpApex = { airSec: round(rows.length * DT, 3), tuckKneeRiseCm: round(peak * 100, 1), tuckHalfWidthSec: round(over, 3), peakAtSecFromApex: round((extra.indexOf(peak) - apexI) * DT, 3) };
}

// ---- 通しプレイの足: 自動操縦で 3 棟 90 秒ずつ。床に着いた足の 1 フレームのずれ（振り向きの途中・上下に動く間は除く）と床へのめり込み ----
{
  const { Autopilot } = await import('../../shared/core/autopilot.js');
  const all = []; let pen = 0, frames = 0, planted = 0;
  for (const si of [0, 1, 2]) { const g = new Game({ stageIndex: si, invincible: true }); const bot = new Autopilot(g, { shoot: true }); const A = new Animator(3); let prev = null;
    for (let i = 0; i < FPS * 90; i++) { g.step(DT, bot.input()); g.drainEvents(); const p = g.player; const o = A.update(DT, playerAnimState(p, i * DT, g)); frames++;
      const f = Math.sign(o.faceV || 1) * Math.max(0.22, Math.abs(o.faceV || 1)); const feet = o.pose.legs.map((L) => [p.x + f * (L.heel[0] + L.toe[0]) / 2, Math.min(L.heel[1], L.toe[1])]);
      if (p.state === 'play' && p.grounded && o.pose.legs.some((L) => Math.min(L.heel[1], L.toe[1]) < -0.005)) pen++;
      const cur = { y: p.y, st: p.state, fv: o.faceV, feet };
      if (prev && prev.st === 'play' && cur.st === 'play' && Math.abs(prev.y - cur.y) < 1e-4 && Math.abs(cur.fv) > 0.99 && Math.abs(prev.fv) > 0.99)
        feet.forEach((F, j) => { const q = prev.feet[j]; if (F[1] < 0.003 && q[1] < 0.003) { planted++; all.push(Math.abs(F[0] - q[0])); } });
      prev = cur; if (g.stageClear || g.over) break; } }
  all.sort((a, b) => a - b);
  R.playSlip = { frames, plantedFootFrames: planted, slipP99Cm: round((all[Math.floor(all.length * 0.99)] || 0) * 100, 2), slipMaxCm: round((all.at(-1) || 0) * 100, 2), over3cm: all.filter((v) => v > 0.03).length, floorPenetrationFrames: pen };
}

R.fps = FPS;
const out = process.argv[2];
if (out) writeFileSync(out, JSON.stringify(R, null, 2));
console.log(JSON.stringify(R, null, 2));
