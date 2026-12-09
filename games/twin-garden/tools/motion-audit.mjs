// 動きの測定（「動き」観点の根拠）: ビルド済みの dist を headless Chromium で開き、キー入力を自動で入れて、
// 自機の向き・傾き・上下・位置を毎フレーム記録する。共通コアからは速さ・群れの重なり・まばたきの間隔を数える。
// 2D の表情の一覧画像（docs/motion/faces-2d.png）も描く。サーバーは立てない。
// 使い方（作品フォルダで）: VARIANT=all node tools/build.js && node tools/motion-audit.mjs
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Game } from '../shared/core/game.js';
import { C } from '../shared/core/config.js';
import { advanceHop, makeHopClock, HOP } from '../shared/anim/hop.js';
import { hurtPose, HURT } from '../shared/anim/hurt.js';
import { makeBlink, stepBlink } from '../shared/anim/blink.js';
import { stepWobble, makeWobble, LEAN, INERTIA_KICK } from '../shared/anim/wobble.js';
import { makeStart, stepStart, START } from '../shared/anim/bump.js';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
async function route(ctx) {
  await ctx.route('https://tg.test/**', (r) => {
    let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
  });
}
const result = { at: new Date().toISOString() };

// ── ばね草の跳ね: 共通コアの跳ね（hops）を 60fps で通し、見た目の高さ・縦の倍率の時系列 ──
{
  const N = Math.round(C.springSec * 60), st = makeHopClock(), h = { t: N }, tl = [];
  for (let f = 0; f < N + 20; f++) { const p = advanceHop(st, h, N, 1 / 60); tl.push({ f, y: +p.y.toFixed(3), sy: +p.sy.toFixed(3) }); if (h.t > 0) h.t--; }
  const pre = tl.filter((q) => q.f < HOP.A * 60), land = tl.filter((q) => q.f >= N && q.sy !== 1);
  result.hop = { frames: N, anticipationMs: Math.round(HOP.A * 1000), anticipationMinSy: Math.min(...pre.map((q) => q.sy)), peakY: Math.max(...tl.map((q) => q.y)), maxStretchSy: Math.max(...tl.map((q) => q.sy)), landFrames: land.length, landMinSy: Math.min(...land.map((q) => q.sy)), timeline: tl, note: 'ため（縮む）→ 伸びて飛ぶ → 着地でつぶれる。前は高さの弧だけ（sy は常に 1）' };
}

// ── ミスのやられ: 共通コアのミスの長さ（missSec）を 60fps で通した回転・高さ・つぶれ ──
{
  const N = Math.round(C.missSec * 60), tl = [];
  for (let f = 0; f <= N; f++) { const p = hurtPose(f / 60, C.missSec); tl.push({ f, ang: +p.ang.toFixed(3), y: +p.y.toFixed(3), sy: +p.sy.toFixed(3), wig: +p.wig.toFixed(3) }); }
  const rate = (a, b) => +(((tl[b].ang - tl[a].ang) / ((b - a) / 60)) * 180 / Math.PI).toFixed(0);
  result.hurt = { frames: N, hitSquashSy: tl[0].sy, peakY: Math.max(...tl.map((q) => q.y)), endAngleTurns: +(tl[N].ang / (2 * Math.PI)).toFixed(3), degPerSecEarly: rate(8, 14), degPerSecLate: rate(N - 8, N), timeline: tl, note: 'ぶつかって横につぶれる（0.1 秒）→ はね上がって回る → 減速して 2 回転ちょうど（正面）で止まる。前は同じ速さで回り続け、終わりに向きが飛んだ' };
}

// ── まばたきの間隔（アカネの種 11・ソラの種 29 で 10 分）と、見た目の慣性（走り出しと止まり際の傾き、60fps） ──
{
  const gapsOf = (seed) => { const st = makeBlink(seed), s0 = []; let prev = false; for (let i = 0; i < 60 * 600; i++) { const c = stepBlink(st, i / 60); if (c && !prev) s0.push(i / 60); prev = c; } return s0.slice(1).map((x, i) => +(x - s0[i]).toFixed(2)); };
  const g = gapsOf(11), long = g.filter((x) => x > 1), mean = long.reduce((a, b) => a + b, 0) / long.length;
  result.blink = { blinksPer10min: g.length + 1, doubleBlinks: g.filter((x) => x < 1).length, gapMin: Math.min(...long), gapMax: Math.max(...long), gapMean: +mean.toFixed(2), gapSd: +Math.sqrt(long.reduce((a, b) => a + (b - mean) ** 2, 0) / long.length).toFixed(2), first20Gaps: g.slice(0, 20), note: '前は 3.3 秒ごとに固定（ばらつき 0）' };
  const s = makeWobble(), tl = []; s.w += -5 * INERTIA_KICK;
  for (let i = 0; i < 60; i++) { stepWobble(s, 0.175, 1 / 60, LEAN); tl.push(+s.a.toFixed(3)); }
  const steady = s.a; s.w += 5 * INERTIA_KICK;
  for (let i = 0; i < 60; i++) { stepWobble(s, 0, 1 / 60, LEAN); tl.push(+s.a.toFixed(3)); }
  result.inertia = { kick: INERTIA_KICK, startBackRad: Math.min(...tl.slice(0, 60)), steadyRad: +steady.toFixed(3), stopForwardPeakRad: Math.max(...tl.slice(60)), stopPeakFrame: tl.slice(60).indexOf(Math.max(...tl.slice(60))) + 1, timeline60fps: tl, note: '判定の速さは 1 tick で 0↔5 単位/秒のまま。見た目の傾きに、速さが変わった瞬間の角速度を足す（走り出しは後ろに残り、止まるとつんのめる）' };
  { const st = makeStart(), sy = []; for (let i = 0; i < 20; i++) stepStart(st, 0, 0, 1 / 60); for (let i = 0; i < 12; i++) sy.push(+(1 - START.squash * stepStart(st, 0.08, 0, 1 / 60)).toFixed(3));
    result.startCrouch = { sec: START.sec, minSy: Math.min(...sy), frames: sy.filter((v) => v < 1).length, syTimeline60fps: sy, note: '止まって 0.12 秒以上たってから動き出すと 0.1 秒縦に縮む（判定は 1 tick で動き出すまま）' }; }
}

// ── 共通コア: 速さ・加減速・群れ ──
{
  const g = new Game({ difficulty: 'normal', mode: 'arcade', startStage: 0, seed: 7 }); g.lives = 99;
  for (let i = 0; i < 80; i++) g.step({ r: { x: 0, y: 0 }, b: { x: 0, y: 0 } });
  const sp = [];
  for (let i = 0; i < 20; i++) { const x0 = g.red.x; g.step({ r: { x: i < 10 ? 1 : 0, y: 0 }, b: { x: 0, y: 0 } }); sp.push(+((g.red.x - x0) * 60).toFixed(2)); }
  result.coreSpeed = { perTickUnitsPerSec: sp, note: '入力 1 → 0 の切り替えで速さが 1 tick で 0↔5 単位/秒（慣性なし）' };
  // 群れ: 回収対象どうしの重なり（中心距離 < 2×半径）の割合、向きの変わる量
  let pairs = 0, over = 0;
  for (let t = 0; t < 60 * 30; t++) {
    g.step({ r: { x: 0, y: 0 }, b: { x: 0, y: 0 } });
    if (t % 30) continue;
    const ms = g.mush.filter((m) => m.alive);
    for (let a = 0; a < ms.length; a++) for (let b = a + 1; b < ms.length; b++) { pairs++; if (Math.hypot(ms[a].x - ms[b].x, ms[a].y - ms[b].y) < C.mushRadius * 2) over++; }
  }
  const fvs = g.mush.map((m) => +(3.2 * (0.82 + 0.36 * ((m.id * 0.618) % 1))).toFixed(2));
  result.crowd = { mushOverlapRatio: +(over / Math.max(1, pairs)).toFixed(4), pairsSampled: pairs, wanderSpeed: C.mushWanderSpeed, push: C.mushPush, hopHzRange: [Math.min(...fvs), Math.max(...fvs)], hopHzDistinct: new Set(fvs).size, mushCount: fvs.length, note: '重なりかけた 2 匹は押し合って離れる（mushPush）。跳ねの速さ・高さは 1 匹ずつ違う（前は全員 3.2Hz・0.12・避け合いなし、重なり 0.0079）' };
  result.scale = { playerRadius: C.playerRadius, playerSpeed: C.playerSpeed, bodyLengthsPerSec: +(C.playerSpeed / (C.playerRadius * 2)).toFixed(1), mushRadius: C.mushRadius, mushSpeedBodyPerSec: +(C.mushWanderSpeed / (C.mushRadius * 2)).toFixed(2), patrolSpeed: C.patrolSpeed, enemyRadius: C.enemyRadius, patrolBodyPerSec: +(C.patrolSpeed / (C.enemyRadius * 2)).toFixed(1) };
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const SEQ = [['KeyD'], ['KeyD', 'KeyS'], ['KeyS'], ['KeyS', 'KeyA'], ['KeyA'], ['KeyA', 'KeyW'], ['KeyW'], ['KeyW', 'KeyD'], ['KeyA'], []];

// ── 3D: 向きの回り方（1 フレームの角度）・上下・つぶれ・遅れ ──
{
  const ctx = await browser.newContext({ viewport: { width: 640, height: 420 } }); await route(ctx);
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('https://tg.test/experiments/02-vr/'); await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__app.startGame('normal', 'arcade', 0); });
  await page.waitForTimeout(4500);
  await page.evaluate(() => {
    const g = window.__app.game; g.enemies.forEach((e) => { e.alive = false; }); g.red.x = 12; g.red.y = 9; g.red.px = 12; g.red.py = 9; g.lives = 99;
    const r3 = window.__r3, o = r3.red; window.__log = [];
    const loop = (ts) => { window.__log.push({ ts, ry: o.rotation.y, by: o.userData.body.position.y, sy: o.userData.body.scale.y, wob: o.userData.bob ? o.userData.bob.rotation.x : 0, lx: o.userData.lean ? o.userData.lean.x : 0, lz: o.userData.lean ? o.userData.lean.z : 0, x: g.red.x, y: g.red.y, key: window.__key || '' }); if (window.__log.length < 4000) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  });
  for (const keys of SEQ) {
    await page.evaluate((k) => { window.__key = k; }, keys.join('+'));
    for (const k of keys) await page.keyboard.down(k);
    await page.waitForTimeout(700);
    for (const k of keys) await page.keyboard.up(k);
  }
  await page.waitForTimeout(800);
  const log = await page.evaluate(() => window.__log);
  let maxTurn = 0, turnFrames = 0, popFrames = 0;
  let maxRate = 0; // 1 秒あたりの回転（fps に依らない比べ方）。1 フレームの飛びは 30fps 以上のフレームだけで数える（遅い fps では 1 フレームに大きく回るのが正しい）
  for (let i = 1; i < log.length; i++) { let d = log[i].ry - log[i - 1].ry; d = Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * 180 / Math.PI; const fdt = (log[i].ts - log[i - 1].ts) / 1000; if (d > 0.5) turnFrames++; if (d >= 30 && fdt < 1 / 30) popFrames++; maxTurn = Math.max(maxTurn, d); if (fdt > 0) maxRate = Math.max(maxRate, d / fdt); }
  // 90 度の向き変え（D → S）にかかった時間
  const iS = log.findIndex((r) => r.key === 'KeyS'); let t90 = null;
  if (iS > 0) { const ry0 = log[iS].ry, want = 0; for (let i = iS; i < log.length && log[i].key === 'KeyS'; i++) { let d = log[i].ry - want; d = Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); if (d < 0.1) { t90 = Math.round(log[i].ts - log[iS].ts); break; } } }
  const fps = log.length > 2 ? +((log.length - 1) / ((log.at(-1).ts - log[0].ts) / 1000)).toFixed(1) : 0;
  const bys = log.map((r) => r.by), sys = log.map((r) => r.sy);
  result.turn3d = { frames: log.length, fps, maxDegPerFrame: +maxTurn.toFixed(1), maxDegPerSec: Math.round(maxRate), popFramesAt30fpsUp: popFrames, turningFrames: turnFrames, ms90: t90, bobRange: [+Math.min(...bys).toFixed(3), +Math.max(...bys).toFixed(3)], squashRange: [+Math.min(...sys).toFixed(3), +Math.max(...sys).toFixed(3)], errors: errs };
  // 遅れ: キーを押してから位置が変わるまでのフレーム数
  const lat = await page.evaluate(async () => {
    const g = window.__app.game, x0 = g.red.x; let n = 0;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', key: 'a' }));
    await new Promise((res) => { const f = () => { n++; if (g.red.x !== x0 || n > 30) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyA', key: 'a' }));
    return n;
  });
  result.turn3d.inputLatencyFrames = lat;
  // トゲムシの脚: 巡回中の 1 匹の左前の足先の地面上の位置（体の位置＋前向き×脚のずれ）を毎フレーム記録し、着いている間の滑りを出す
  const legLog = await page.evaluate(async () => {
    const g = window.__app.game, r3 = window.__r3; g.enemies.forEach((e) => { e.alive = e.kind === 'patrol'; });
    const k = g.enemies.findIndex((e) => e.kind === 'patrol'); if (k < 0) return null;
    const o = r3.enemies[k], out = [];
    await new Promise((res) => { const f = () => { const leg = o.userData.legs.find((l) => l.userData.i === 0 && l.userData.sd === -1), e = g.enemies[k];
      const pos = leg.position.z - leg.userData.z, ry = o.rotation.y, fx = Math.sin(ry), fz = Math.cos(ry);
      out.push({ x: o.position.x + fx * pos, z: o.position.z + fz * pos, up: leg.position.y > 0.0801, frozen: g.freezeT > 0 });
      if (out.length < 60) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    return out;
  });
  if (legLog) {
    let slide = 0, n = 0, steps = 0;
    for (let i = 1; i < legLog.length; i++) { if (!legLog[i].up && !legLog[i - 1].up) { slide = Math.max(slide, Math.hypot(legLog[i].x - legLog[i - 1].x, legLog[i].z - legLog[i - 1].z)); n++; } if (legLog[i].up && !legLog[i - 1].up) steps++; }
    result.turn3d.beetleLeg = { frames: legLog.length, stanceFramePairs: n, liftOffs: steps, maxStanceSlideUnits: +slide.toFixed(4) };
  }
  // 大きさと動きの比: 3D の見た目の高さ（盤の単位、見えている部品の外接箱）に対する 上下・跳ね・速さ
  const sizes = await page.evaluate(() => {
    const r3 = window.__r3, s = r3.s, g = window.__app.game;
    const size = (o) => { o.updateMatrixWorld(true); let lo = 1e9, hi = -1e9; o.traverse((m) => { if (!m.isMesh || !m.visible) return; m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox, e = m.matrixWorld.elements; for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) { const wy = e[1] * x + e[5] * y + e[9] * z + e[13]; lo = Math.min(lo, wy); hi = Math.max(hi, wy); } }); return +((hi - lo) / s).toFixed(2); };
    g.enemies.forEach((e) => { e.alive = true; });
    const out = { red: size(r3.red), blue: size(r3.blue), mush: r3.mush[0] ? size(r3.mush[0]) : null };
    const pi = g.enemies.findIndex((e) => e.kind === 'patrol'); if (pi >= 0) out.beetle = size(r3.enemies[pi]);
    const ci = g.enemies.findIndex((e) => e.kind !== 'patrol'); if (ci >= 0) out.burr = size(r3.enemies[ci]);
    return out;
  });
  const H = sizes;
  const row = (name, h, bob, hz, speed) => ({ name, height: h, bobRatio: h ? +(bob / h).toFixed(3) : null, bobHz: hz, speedHeightsPerSec: h ? +(speed / h).toFixed(2) : null });
  result.sizes = { heights: H, table: [
    row('アカネ（走る・跳ねる）', H.red, 0.12, +(C.playerSpeed / 0.55).toFixed(2), C.playerSpeed),
    row('ソラ（走る・すべる）', H.blue, 0.012, +(C.playerSpeed / 1.3).toFixed(2), C.playerSpeed),
    row('キノコの子（ふだん）', H.mush, 0.12, '0.83〜1.19', C.mushWanderSpeed),
    row('トゲムシ（歩く）', H.beetle, 0.02, '1 歩ごと', C.patrolSpeed),
    row('イガ火（転がって追う）', H.burr ?? 0.9, 0.1, 0.95, C.chaserSpeed ?? null),
    { name: 'ばね草の跳ね（自機）', height: H.red, hopRatio: H.red ? +(0.7 / H.red).toFixed(2) : null },
    { name: 'ミスのはね上がり（自機）', height: H.red, hopRatio: H.red ? +(0.32 / H.red).toFixed(2) : null },
  ], note: '小さく軽いキノコの子ほど体に対して大きく跳ね（約 2 割）、走る自機は 5% ほどの細かい上下、虫は脚で進むので体の上下は 4% と小さい。ばね草の跳ねは体の約半分' };
  const wobs = log.map((r) => r.wob);
  result.turn3d.wobbleRange = [+Math.min(...wobs).toFixed(3), +Math.max(...wobs).toFixed(3)];
  // 体の前傾（x）と曲がるときの傾き（z）。最後のキーを離した後の前傾の最小値＝止まり際の揺り戻し
  const iStop = log.findIndex((r, i) => i > 0 && r.key === '' && log[i - 1].key !== '');
  const after = iStop > 0 ? log.slice(iStop) : [];
  result.turn3d.lean = { forwardMax: +Math.max(...log.map((r) => r.lx)).toFixed(3), bankRange: [+Math.min(...log.map((r) => r.lz)).toFixed(3), +Math.max(...log.map((r) => r.lz)).toFixed(3)], stopOvershoot: after.length ? +Math.min(...after.map((r) => r.lx)).toFixed(3) : null, settleMs: (() => { const j = after.findIndex((r, i) => after.slice(i).every((q) => Math.abs(q.lx) < 0.01)); return j < 0 ? null : Math.round(after[j].ts - after[0].ts); })(), note: '前傾 = 速さ×0.035（最大 0.2rad）、傾き = −向きの角速度×0.035（最大 0.22rad）、ばね k 60・c 9' };
  await ctx.close();
}

// ── 2D: 傾き（lean）の変わり方と、表情の一覧画像 ──
{
  const ctx = await browser.newContext({ viewport: { width: 640, height: 420 } }); await route(ctx);
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('https://tg.test/experiments/01-2d/'); await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__app.startGame('normal', 'arcade', 0); });
  await page.waitForTimeout(3500);
  await page.evaluate(() => {
    const g = window.__app.game; g.enemies.forEach((e) => { e.alive = false; }); g.red.x = 12; g.red.y = 9; g.lives = 99;
    const r = window.__r2d; window.__log = [];
    const loop = (ts) => { window.__log.push({ ts, lean: (r.lean && r.lean.round) || 0, wob: (r.wob && r.wob.round) ? r.wob.round.a : 0, key: window.__key || '' }); if (window.__log.length < 4000) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  });
  for (const keys of [['KeyD'], [], ['KeyA'], [], ['KeyW'], ['KeyW', 'KeyD'], ['KeyD'], []]) {
    await page.evaluate((k) => { window.__key = k; }, keys.join('+'));
    for (const k of keys) await page.keyboard.down(k);
    await page.waitForTimeout(700);
    for (const k of keys) await page.keyboard.up(k);
  }
  const log = await page.evaluate(() => window.__log);
  let maxStep = 0; for (let i = 1; i < log.length; i++) maxStep = Math.max(maxStep, Math.abs(log[i].lean - log[i - 1].lean));
  const leans = log.map((r) => r.lean);
  // 揺れ物: 右へ 0.7 秒進んで止まったあとの葉っぱの角度（揺り戻しと静まるまで）
  const iStop = log.findIndex((r, i) => i > 0 && log[i - 1].key === 'KeyD' && r.key === '');
  let wob2d = null;
  if (iStop > 0) {
    const t0 = log[iStop].ts, iNext = log.findIndex((r, i) => i > iStop && r.key !== ''), aft = log.slice(iStop, iNext > 0 ? iNext : undefined);
    const peak = Math.min(...log.slice(0, iStop).map((r) => r.wob)), back = Math.max(...aft.map((r) => r.wob));
    const quiet = aft.find((r, i) => aft.slice(i).every((q) => Math.abs(q.wob) < 0.02));
    wob2d = { movingRad: +peak.toFixed(3), overshootRad: +back.toFixed(3), settleMs: quiet ? Math.round(quiet.ts - t0) : null, series: aft.filter((_, i) => i % 3 === 0).map((r) => [Math.round(r.ts - t0), +r.wob.toFixed(3)]) };
  }
  // 曲がるときの傾き: 上（W）から右上（W+D）へ曲がった直後の 0.3 秒の傾きの最大（時計回りに曲がる＝正）
  const iTurn = log.findIndex((q) => q.key === 'KeyW+KeyD'); const bank = iTurn > 0 ? +Math.max(...log.slice(iTurn, iTurn + 20).map((q) => q.lean)).toFixed(3) : null;
  const iUp = log.findIndex((q) => q.key === 'KeyW'); const upLean = iUp > 0 ? +Math.max(...log.slice(iUp + 10, iTurn).map((q) => Math.abs(q.lean))).toFixed(3) : null;
  result.lean2d = { bankAfterTurn: bank, leanGoingStraightUp: upLean, wobble: wob2d, frames: log.length, maxLeanRad: +Math.max(...leans.map(Math.abs)).toFixed(3), maxStepPerFrame: +maxStep.toFixed(4), errors: errs };
  // 表情の一覧（drawRed / drawBlue を顔の種類ごとに 1 枚の canvas へ）
  const png = await page.evaluate(() => {
    const r = window.__r2d, g = window.__app.game, S = 120, faces = ['normal', 'happy', 'hurt', 'scared', 'phew', 'puzzled', 'yawn'];
    const c = document.createElement('canvas'); c.width = S * faces.length; c.height = S * 2 + 58; const x = c.getContext('2d');
    x.fillStyle = '#5c9a4a'; x.fillRect(0, 0, c.width, c.height);
    const label = { normal: 'ふだん', happy: 'よろこぶ', hurt: 'ミス', scared: 'こわい', phew: 'ほっと', puzzled: 'こまる', yawn: 'あくび' };
    faces.forEach((f, i) => {
      for (const [row, fn] of [[0, 'drawRed'], [1, 'drawBlue']]) {
        x.save(); x.translate(i * S + S / 2, row * S + S / 2 + 34); x.scale(S / 1.6, S / 1.6);
        r.mood.phew = f === 'phew' ? 0.55 : 0; r.mood.puzzle = f === 'puzzled' ? 1.2 : 0;
        r._threat = f === 'scared' ? { x: 1, y: 0 } : null; r._idle = f === 'yawn' ? 'yawn' : null; r.idleT = f === 'yawn' ? 7.6 : 0; r._partner = { x: row ? -2 : 2, y: 0 };
        const o = { x: 0, y: 0, px: 0, py: 0 }; r.faceSt = {}; // 表情の重ね合わせ（0.15 秒）を使わず、その顔だけを描く
        r[fn](x, { x: 0, y: 0 }, o, 1.1, false, false, f === 'yawn' ? 'normal' : f);
        x.restore();
      }
      x.fillStyle = '#fff'; x.font = 'bold 18px system-ui, sans-serif'; x.textAlign = 'center'; x.fillText(label[f], i * S + S / 2, S * 2 + 50);
    });
    r._threat = null; r._idle = null; r.mood.phew = 0; r.mood.puzzle = 0;
    return c.toDataURL('image/png');
  });
  mkdirSync(join(here, 'docs/motion'), { recursive: true });
  writeFileSync(join(here, 'docs/motion/faces-2d.png'), Buffer.from(png.split(',')[1], 'base64'));
  // 表情のつなぎ: ふだん → よろこぶ・ふだん → こわい を 0.15 秒の重ね合わせの割合 k ごとに並べる
  const blend = await page.evaluate(() => {
    const r = window.__r2d, S = 120, ks = [0, 0.25, 0.5, 0.75, 1], rows = [['happy', null], ['scared', { x: 1, y: 0 }]];
    const c = document.createElement('canvas'); c.width = S * ks.length; c.height = S * rows.length + 30; const x = c.getContext('2d');
    x.fillStyle = '#5c9a4a'; x.fillRect(0, 0, c.width, c.height);
    const dt0 = r.lastDt; r.lastDt = 1e-9; r.mood.phew = 0; r.mood.puzzle = 0; r._idle = null;
    rows.forEach(([f, th], row) => ks.forEach((k, i) => {
      x.save(); x.translate(i * S + S / 2, row * S + S / 2 + 24); x.scale(S / 1.6, S / 1.6);
      r._threat = th; r.faceSt = { round: { key: f + '/', face: f, idle: null, prev: { face: 'normal', idle: null }, k } };
      r.drawRed(x, { x: 0, y: 0 }, { x: 0, y: 0, px: 0, py: 0 }, 1.1, false, false, f === 'scared' ? 'normal' : f);
      x.restore();
      if (row === 0) { x.fillStyle = '#fff'; x.font = 'bold 16px system-ui, sans-serif'; x.textAlign = 'center'; x.fillText(`${Math.round(k * 150)}ms`, i * S + S / 2, 18); }
    }));
    r._threat = null; r.faceSt = {}; r.lastDt = dt0;
    return c.toDataURL('image/png');
  });
  writeFileSync(join(here, 'docs/motion/face-blend-2d.png'), Buffer.from(blend.split(',')[1], 'base64'));
  result.faceBlend2d = { sec: 0.15, pop: 0.06, note: '表情が変わると前の顔を 1−k・新しい顔を k の不透明度で重ね、体を sin(πk)×0.06 だけ縦に伸ばす（docs/motion/face-blend-2d.png）' };
  await ctx.close();
}
await browser.close();
writeFileSync(join(here, 'docs/motion-audit.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result, null, 2));
