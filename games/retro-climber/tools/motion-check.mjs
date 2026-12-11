// 鉄骨レスキュー — 「動き」観点の根拠づくり。headless Chromium で本物のモデル（models.js）と論理（core.js）を動かし、数値を記録する。
// 使い方（リポジトリのルートで先にビルド）: node games/retro-climber/tools/motion-check.mjs → progress/motion-check.json
// 測るもの: 歩きの足滑り（60/30fps）・歩幅と速さ・腕と脚の逆位相・頭の上下・向き変えの角速度・姿勢の切り替えの飛び・ジャンプの放物線・
//          着地の沈み込み・待機の動き・まばたきの間隔・足音と接地のずれ・傾いた足場での足の浮き・入力の遅れ（input-check.json）
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const here = join(dirname(fileURLToPath(import.meta.url)), '..'), dist = join(here, 'dist');
const require = createRequire(import.meta.url);
const pw = require(existsSync('/opt/node-tools/node_modules/playwright') ? '/opt/node-tools/node_modules/playwright' : 'playwright');
const O = 'https://retro-climber.test';
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); const page = await b.newPage();
await page.route(O + '/**', (r) => { let p = new URL(r.request().url()).pathname; if (p.endsWith('/')) p += 'index.html'; const f = join(dist, p); if (!existsSync(f) || statSync(f).isDirectory()) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, contentType: { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json' }[extname(f)] || 'application/octet-stream', body: readFileSync(f) }); });
await page.goto(O + '/build-info.json');
await page.addScriptTag({ type: 'importmap', content: JSON.stringify({ imports: { three: '/vendor/three/three.module.js', 'three/addons/': '/vendor/three/addons/' } }) });
const res = await page.evaluate(async () => {
  const THREE = await import('three');
  const { makeHero, poseHero, makeCaptive, poseCaptive, makeBot, poseBot, makeGiant, poseGiant, makeBarrel, kickBarrel, poseBarrel, breakBot, BOT_BREAK_S } = await import('/shared/render/models.js');
  const core = await import('/shared/core.js'); const { STAGES } = await import('/shared/stages.js'); const { MOVE, HAMMER, SIZE, TEMPO, gaitStep, HIP_H, STEP_PH0 } = await import('/shared/config.js');
  const V = (o, x = 0, y = 0, z = 0) => { const v = new THREE.Vector3(x, y, z); o.localToWorld(v); return v; };
  const base = { state: 'ground', vy: 0, moving: false, walkPhase: 0, climbPhase: 0, hammer: 0, swingT: 0, landT: 0, pullT: 0, deadT: 0, facing: 1 };
  const out = {};
  // ---- 1. 歩き（足滑り・歩幅）と 8. 腕と脚・頭の上下、26. 足音と接地
  const walk = (dt) => {
    const h = makeHero(); new THREE.Scene().add(h); h.rotation.y = Math.PI / 2;
    const speed = MOVE.walk; let x = 0, ph = 0; const feet = [[], []], hands = [], heads = [], steps = []; const r0 = { ht: [] };
    const n = Math.round(3 / dt);
    for (let i = 0; i < n; i++) {
      x += speed * dt; const before = ph; ph += dt * speed * Math.PI / gaitStep(speed); h.position.x = x;
      poseHero(h, { ...base, moving: true, walkPhase: ph }, dt); h.updateMatrixWorld(true);
      if (i * dt < 1) continue;
      if (Math.floor((before + STEP_PH0) / Math.PI) !== Math.floor((ph + STEP_PH0) / Math.PI)) steps.push(i);   // core の step と同じ位相
      h.userData.legs.forEach((l, k) => { const v = V(l.ft, 0, -0.07, 0.035); feet[k].push([v.x, v.y, i]); const hl = V(l.ft, 0, -0.09, -0.075), to = V(l.ft, 0, -0.09, 0.145); (r0.ht[k] ||= []).push([hl.y, to.y]); });
      hands.push(h.userData.arms.map((a) => V(a.hand).x - x)); heads.push(V(h.userData.head).y);
    }
    const r = { slideCm: [], contacts: [] };
    feet.forEach((f, k) => {
      const minY = Math.min(...f.map((q) => q[1])); let run = [], worst = 0, dist = 0;
      const flush = () => { if (run.length > 2) { worst = Math.max(worst, Math.max(...run.map((q) => q[0])) - Math.min(...run.map((q) => q[0]))); dist += (run.length - 1) * speed * dt; r.contacts.push(run[0][2]); } run = []; };
      for (const q of f) { if (q[1] - minY < 0.03) run.push(q); else flush(); } flush();
      r.slideCm.push(+(worst * 100).toFixed(1));
    });
    // 腕と同じ側の脚の前後（x）の相関: 負なら逆位相（右脚が前のとき右腕は後ろ＝左腕が前）
    const fx = feet[0].map((q, i) => q[0] - (x - (feet[0].length - 1 - i) * speed * dt)), hx = hands.map((q) => q[0]);
    const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length, ma = mean(fx), mb = mean(hx);
    r.armLegCorr = +(fx.reduce((s, v, i) => s + (v - ma) * (hx[i] - mb), 0) / Math.sqrt(fx.reduce((s, v) => s + (v - ma) ** 2, 0) * hx.reduce((s, v) => s + (v - mb) ** 2, 0))).toFixed(2);
    r.headBobCm = +((Math.max(...heads) - Math.min(...heads)) * 100).toFixed(1);
    r.stepsPerSec = +(speed / gaitStep(speed)).toFixed(2); r.strideM = +(speed / r.stepsPerSec).toFixed(2);
    // 足音（論理の step イベント）と、いちばん近い接地の始まりとのずれ（フレーム）。測定の終わりで着地が数えられない最後の足音は除く
    const c = [...r.contacts].sort((a, b) => a - b);
    r.stepOffsetFrames = steps.filter((s) => s <= c[c.length - 1] + 3).map((s) => Math.min(...c.map((q) => Math.abs(q - s)))).sort((a, b) => b - a)[0] ?? null;
    // 19. 足首: 接地の始まりにかかとがつま先より低い（かかと着地）、接地の終わりにつま先がかかとより低い（つま先で蹴る）の割合と、足裏の傾き（°）の範囲
    { let hs = 0, to = 0, n = 0; const ang = [];
      // 接地＝足裏のいちばん低い点（かかとかつま先）が、その足の最低点から 1cm 以内
      r0.ht.forEach((hh, k) => { const minY = Math.min(...hh.map(([a, b]) => Math.min(a, b))); let prev = false;
        hh.forEach(([a, b], i) => { ang.push(Math.atan2(b - a, 0.22) * 180 / Math.PI); const c = Math.min(a, b) - minY < 0.01;
          if (c && !prev) { n++; if (a < b - 0.005) hs++; } if (!c && prev && i > 0) { const [pa, pb] = hh[i - 1]; if (pb < pa - 0.005) to++; } prev = c; }); });
      r.heelStrike = `${hs}/${n}`; r.toeOff = `${to}/${n}`; r.soleDeg = [Math.round(Math.min(...ang)), Math.round(Math.max(...ang))]; }
    delete r.contacts; return r;
  };
  out.walk60 = walk(1 / 60); out.walk30 = walk(1 / 30);
  // ---- 3. 向き変え: 世界の表示と同じ式（毎フレーム差の 1-exp(-18dt) だけ回す）で、右向き→左向き
  { const dt = 1 / 60, turn = Math.PI / 2 - 0.5; let y = turn, v = 0, maxStep = 0, t90 = null; const target = -turn;
    // 表示（world.js）と同じ式: ばね ω=13、1 フレーム 0.35rad まで
    for (let i = 0; i < 90; i++) { const dy = target - y; v += (13 * 13 * dy - 2 * 13 * v) * dt; const step = Math.max(-0.35, Math.min(0.35, v * dt)); y += step; v = step / dt; maxStep = Math.max(maxStep, Math.abs(step)); if (t90 == null && Math.abs(y - turn) >= Math.abs(target - turn) * 0.9) t90 = (i + 1) * dt; }
    // 足の踏み替え: その場で右→左へ向きを変える間、左右の足が交互に床から上がるか（足首の上がり liftCm と、足の裏の最も低い点の上がり soleLiftCm。cm）
    const stepCm = (() => { const h = makeHero(); new THREE.Scene().add(h); let yy = turn, vv = 0; const lift = [0, 0], up = [0, 0], y0 = [0, 0]; const Vf = new THREE.Vector3(), Bf = new THREE.Box3(), s0 = [0, 0], sole = [0, 0];
      for (let i = 0; i < 20; i++) { h.rotation.y = yy; h.userData.yawV = 0; poseHero(h, { ...base }, dt); }
      h.updateMatrixWorld(true); h.userData.legs.forEach((l, k) => { y0[k] = l.ft.getWorldPosition(Vf).y; Bf.setFromObject(l.ft, true); s0[k] = Bf.min.y; });
      for (let i = 0; i < 45; i++) { const dy = target - yy; vv += (169 * dy - 26 * vv) * dt; const st = Math.max(-0.35, Math.min(0.35, vv * dt)); yy += st; vv = st / dt; h.rotation.y = yy; h.userData.yawV = vv; poseHero(h, { ...base, facing: -1 }, dt);
        h.updateMatrixWorld(true); h.userData.legs.forEach((l, k) => { const c = (l.ft.getWorldPosition(Vf).y - y0[k]) * 100; Bf.setFromObject(l.ft, true); sole[k] = Math.max(sole[k], (Bf.min.y - s0[k]) * 100); lift[k] = Math.max(lift[k], c); if (c > 1.5 && !up[k]) up[k] = i + 1; }); }
      return { liftCm: lift.map((v) => +v.toFixed(1)), firstUpFrame: up, soleLiftCm: sole.map((v) => +v.toFixed(1)) }; })();
    out.turn = { steps: stepCm, totalDeg: Math.round(Math.abs(target - turn) * 180 / Math.PI), maxDegPerFrame: Math.round(maxStep * 180 / Math.PI), t90s: +t90.toFixed(3) }; }
  // ---- 17. 大きさと速さ: 速さごとの 1 歩の長さ・歩数／秒と、股の高さから予測した値（Alexander の動的相似: 歩幅 ≒ 1.15×股の高さ×フルード数^0.3）の比
  out.gait = { hipM: HIP_H, bySpeed: [0.6, 1.5, 3].map((v) => { const st = gaitStep(v), pred = 1.15 * HIP_H * (v * v / (9.8 * HIP_H)) ** 0.3;
    return { speed: v, stepM: +st.toFixed(3), stepsPerSec: +(v / st).toFixed(2), predStepM: +pred.toFixed(3), ratio: +(st / pred).toFixed(2), froude: +(v * v / (9.8 * HIP_H)).toFixed(2) }; }) };
  // ---- 9. 姿勢の切り替え: 状態を順に切り替え、手・足・頭が 1 フレームで動いた最大量（cm、体は止めたまま）
  { const h = makeHero(); new THREE.Scene().add(h); h.rotation.y = Math.PI / 2; const dt = 1 / 60;
    const seq = [['待機', { ...base }, 40], ['歩き', { ...base, moving: true }, 30], ['跳び上がり', { ...base, state: 'air', vy: 3 }, 20], ['落下', { ...base, state: 'air', vy: -3 }, 20], ['着地', { ...base, landT: 0.16 }, 20], ['待機2', { ...base }, 20], ['はしご', { ...base, state: 'climb' }, 30], ['引き上げ', { ...base, pullT: 0.3 }, 21], ['待機3', { ...base }, 20], ['ハンマー持ち', { ...base, hammer: 5 }, 20], ['ハンマー振り', { ...base, hammer: 5, swingT: 0.22 }, 14], ['ハンマー持ち2', { ...base, hammer: 5 }, 20], ['ミス', { ...base, state: 'dead', deadT: 0 }, 40]];
    const pts = () => [...h.userData.arms.map((a) => V(a.hand)), ...h.userData.legs.map((l) => V(l.ft)), V(h.userData.head)];
    let prev = null, prevD = null, ph = 0; const jumps = [];
    for (const [name, s, n] of seq) for (let i = 0; i < n; i++) {
      ph += 0.27; const st = { ...s, walkPhase: ph, climbPhase: ph };
      if (s.landT) st.landT = Math.max(0, 0.16 - i * dt); if (s.pullT) st.pullT = Math.max(0, 0.3 - i * dt); if (s.swingT) st.swingT = Math.max(0, 0.22 - i * dt); if (s.state === 'dead') st.deadT = i * dt;
      poseHero(h, st, dt); h.updateMatrixWorld(true); const p = pts();
      // 飛び＝1 フレームの動きが前のフレームの動きから急に変わった量（速さの不連続。速い動きそのものは飛びではない）
      if (prev && prevD) { const d = Math.max(...p.map((v, k) => v.clone().sub(prev[k]).sub(prevD[k]).length())) * 100; jumps.push({ name, i, cm: +d.toFixed(1) }); }
      if (prev) prevD = p.map((v, k) => v.clone().sub(prev[k]));
      prev = p;
    }
    jumps.sort((a, b) => b.cm - a.cm);
    // 0.95m の主人公で、1 フレームの動きが前のフレームから 4cm（人の大きさなら約 7cm）を超えて変わったら「飛び」
    out.transitions = { worst: jumps.slice(0, 5), pops: jumps.filter((j) => j.cm > 4).length, pops8: jumps.filter((j) => j.cm > 8).length, popStates: [...new Set(jumps.filter((j) => j.cm > 4).map((j) => j.name))], popsByState: jumps.filter((j) => j.cm > 4).reduce((o, j) => { o[j.name] = (o[j.name] || 0) + 1; return o; }, {}) }; }
  // ---- 5. ジャンプ: 論理で跳ばせ、高さの 2 階差（加速度）が一定か、予備動作のフレーム、着地の沈み込み
  { const g = core.createGame({ stage: 0, difficulty: 'easy', seed: 1 }); g.phase = 'play'; g.barrels.length = 0; if (g.boss) g.boss.timer = 1e9;
    for (let i = 0; i < 30; i++) core.step(g, {});
    const ys = [], y0 = g.player.y; let pressAt = 0, liftAt = null, landAt = null;
    for (let i = 0; i < 90; i++) { core.step(g, { jump: i < 3, jumpPressed: i === 0 }); ys.push(g.player.y);
      if (liftAt == null && g.player.y > y0 + 1e-4) liftAt = i; if (liftAt != null && landAt == null && g.player.state === 'ground') landAt = i; }
    const air = ys.slice(liftAt, landAt); const acc = []; for (let i = 2; i < air.length; i++) acc.push((air[i] - 2 * air[i - 1] + air[i - 2]) * 3600);
    out.jump = { apexM: +(Math.max(...ys) - y0).toFixed(3), takeoffFrames: liftAt - pressAt, airS: +((landAt - liftAt) / 60).toFixed(2), gravity: +(-acc.reduce((s, v) => s + v, 0) / acc.length).toFixed(2), gravitySpread: +(Math.max(...acc) - Math.min(...acc)).toFixed(3), landSquashS: 0.16, anticipationS: 0 }; }
  // ---- 2. 走り: 論理で右へ 1 秒走って離す。最高速の 90% までの時間、止まるまでの時間、速さのグラフ（10 フレームごと）
  { const g = core.createGame({ stage: 0, difficulty: 'easy', seed: 1 }); g.phase = 'play'; g.barrels.length = 0; if (g.boss) g.boss.timer = 1e9;
    for (let i = 0; i < 30; i++) core.step(g, {});
    const v = []; let t90 = null, tStop = null, brakeFrames = 0;
    for (let i = 0; i < 90; i++) { core.step(g, { x: i < 60 ? 1 : 0 }); const vx = Math.abs(g.player.vx); v.push(+vx.toFixed(2));
      if (t90 == null && vx >= MOVE.walk * 0.9) t90 = (i + 1) / 60; if (i >= 60 && tStop == null && vx < 0.01) tStop = (i - 59) / 60; if (g.player.braking) brakeFrames++; }
    out.run = { accel90S: +t90.toFixed(3), stopS: +(tStop ?? 0).toFixed(3), brakeFrames, leanMaxDeg: 8, brakeLeanDeg: -11, speedGraph: v.filter((_, i) => i % 5 === 0 || (i > 55 && i < 70)) }; }
  // ---- 7. 待機と 21. まばたき: 60 秒放置して、まばたきの間隔・長さと、胴・頭の動きの種類
  { const h = makeHero(); new THREE.Scene().add(h); const dt = 1 / 60; let closedPrev = false, last = null; const iv = [], dur = []; let closedN = 0;
    const tors = [], heads = [], rolls = [], knees = [], fid = []; let fPrev = null;
    for (let i = 0; i < 3600; i++) { poseHero(h, { ...base }, dt); const c = h.userData.eyes[0].e.scale.y < 0.5;
      if (c) closedN++; if (c && !closedPrev) { if (last != null) iv.push((i - last) * dt); last = i; } if (!c && closedPrev) { dur.push(closedN * dt); closedN = 0; } closedPrev = c;
      if (h.userData.fidget && h.userData.fidget !== fPrev) fid.push([h.userData.fidget, +(i / 60).toFixed(1)]); fPrev = h.userData.fidget; tors.push(h.userData.body.position.y); heads.push(h.userData.head.rotation.y); rolls.push(h.userData.torso.rotation.z); knees.push(h.userData.legs[0].kn.rotation.x - h.userData.legs[1].kn.rotation.x); }
    const r2 = (a) => +a.toFixed(2);
    out.idle = { gestures: fid, blinks: iv.length + 1, blinkIntervalS: [r2(Math.min(...iv)), r2(Math.max(...iv))], blinkDurS: r2(dur.reduce((s, v) => s + v, 0) / dur.length), breathCm: r2((Math.max(...tors) - Math.min(...tors)) * 100), breathPeriodS: r2(2 * Math.PI / 2.2), headLookDeg: Math.round((Math.max(...heads) - Math.min(...heads)) * 180 / Math.PI), weightShift: (() => { let sw = 0, prev = 0; for (const k of knees) { const sg = k > 0.1 ? 1 : k < -0.1 ? -1 : 0; if (sg && sg !== prev) { if (prev) sw++; prev = sg; } } return { swapsPerMin: sw, torsoRollDeg: Math.round((Math.max(...rolls) - Math.min(...rolls)) * 180 / Math.PI), kneeDiffDeg: Math.round(Math.max(...knees.map(Math.abs)) * 180 / Math.PI) }; })() }; }
  // ---- 10. 傾いた足場での足の浮き・めり込み: 体の中心は足場の面に乗る。左右の足（中心から ±0.09m）と面の高さの差（cm）
  { let worst = 0, where = '';
    for (const st of STAGES) for (const p of st.platforms) { const sl = (p.y1 - p.y0) / (p.x1 - p.x0); const d = Math.abs(sl) * 0.09 * 100; if (d > worst) { worst = d; where = `${st.id}/${p.id}`; } }
    // 実際に立たせて測る: いちばん傾いた足場の傾きで、足の裏（靴底の箱の下面の 4 隅）と面の差の最大（cm）。足首を合わせる前（slope 0 を渡す）と後
    const slMax = Math.max(...STAGES.flatMap((st) => st.platforms.map((p) => Math.abs((p.y1 - p.y0) / (p.x1 - p.x0))))), sole = (bv, plane = slMax) => { let w = 0;
      for (const ry of [0.62, Math.PI / 2, -0.62]) { const h = makeHero(); new THREE.Scene().add(h); h.rotation.y = ry; for (let i = 0; i < 60; i++) { h.position.set(0, 0, 0); poseHero(h, { ...base, slope: bv }, 1 / 60); h.position.y = h.userData.body.position.y * 0; }
        h.updateMatrixWorld(true);
        for (const l of h.userData.legs) { const m = l.ft.children.find((c) => c.geometry && c.geometry.type === 'BoxGeometry'); m.geometry.computeBoundingBox(); const bb = m.geometry.boundingBox;
          for (const [x, z] of [[bb.min.x, bb.min.z], [bb.max.x, bb.min.z], [bb.min.x, bb.max.z], [bb.max.x, bb.max.z]]) { const v = new THREE.Vector3(x, bb.min.y, z); m.localToWorld(v); w = Math.max(w, Math.abs(v.y - plane * v.x)); } } }
      return +(w * 100).toFixed(1); };
    const stance = (st, n) => { const h = makeHero(); new THREE.Scene().add(h); for (let i = 0; i < n; i++) poseHero(h, typeof st === 'function' ? st(i) : st, 1 / 60); h.updateMatrixWorld(true); const [a, b] = h.userData.legs.map((l) => { const v = new THREE.Vector3(); l.ft.getWorldPosition(v); return v.x; }); return Math.round(Math.abs(a - b) * 1000) / 10; };
    out.stance = { standFeetApartCm: stance({ ...base }, 90), hipWidthCm: 19, settleStartCm: stance((i) => ({ ...base, settle: { k: 1, t: 0 } }), 1) };
    out.contact = { worstFootGapCm: +worst.toFixed(1), at: where, footIK: true, slopeDeg: +(Math.atan(slMax) * 180 / Math.PI).toFixed(1), standSoleGapCmFlat: sole(0, 0), standSoleGapCmBefore: sole(0), standSoleGapCmAfter: sole(slMax) }; }
  // ---- 14. 視線: 危険が右・左・右上にあるとき、主人公の顔の正面と危険の向きのなす角（度。顔の可動域で届かない分は残る）
  { const V = new THREE.Vector3(), Q = new THREE.Quaternion(); const one = (dx, dy, yaw) => { const h = makeHero(); new THREE.Scene().add(h); h.rotation.y = yaw;
      for (let i = 0; i < 40; i++) poseHero(h, { ...base, look: { dx, dy }, fear: 1 }, 1 / 60); h.updateMatrixWorld(true);
      h.userData.head.getWorldQuaternion(Q); V.set(0, 0, 1).applyQuaternion(Q); const tx = dx, ty = dy, n = Math.hypot(tx, ty);
      return Math.round(Math.acos(Math.max(-1, Math.min(1, (V.x * tx + V.y * ty) / n))) * 180 / Math.PI); };
    const noLook = (() => { const h = makeHero(); new THREE.Scene().add(h); h.rotation.y = 0.62; for (let i = 0; i < 40; i++) poseHero(h, { ...base }, 1 / 60); h.updateMatrixWorld(true); h.userData.head.getWorldQuaternion(Q); V.set(0, 0, 1).applyQuaternion(Q); return Math.round(Math.acos(V.x) * 180 / Math.PI); })();
    out.gaze = { threatAheadDeg: one(1.2, 0, 0.62), threatBehindDeg: one(-1.2, 0, 0.62), threatAboveDeg: one(0.8, 0.6, 0.62), threatBelowDeg: one(0.8, -0.6, 0.62), withoutLookAheadDeg: noLook }; }
  // ---- 27. 重心とバランス: 体の部品の体積で重みをつけた重心を床へ落とし、接地している足の裏（つま先〜かかと）の範囲に入るか（前後方向、cm。+ は範囲の外）
  { const W = new THREE.Vector3(), Bx = new THREE.Box3();
    const com = (h) => { let sx = 0, sw = 0; h.updateMatrixWorld(true); h.traverse((c) => { if (!c.isMesh || !c.visible) return; let v = true; for (let q = c; q; q = q.parent) if (!q.visible) v = false; if (!v) return; Bx.setFromObject(c, true); const sz = Bx.getSize(W); const w = sz.x * sz.y * sz.z; Bx.getCenter(W); sx += W.x * w; sw += w; }); return sx / sw; };
    const support = (h) => { let lo = 9, hi = -9; for (const l of h.userData.legs) { const f = l.ft; f.updateMatrixWorld(true); Bx.setFromObject(f, true); if (Bx.min.y > 0.03) continue; lo = Math.min(lo, Bx.min.x); hi = Math.max(hi, Bx.max.x); } return [lo, hi]; };
    const test = (name, st, n = 40, each = false) => { const h = makeHero(); new THREE.Scene().add(h); h.rotation.y = Math.PI / 2; const r = [];
      for (let i = 0; i < n; i++) { poseHero(h, typeof st === 'function' ? st(i) : st, 1 / 60); if (each || i === n - 1) { const c = com(h), [lo, hi] = support(h); if (hi > lo) r.push(Math.max(lo - c, c - hi, -Math.min(c - lo, hi - c))); } }
      return { name, worstOutCm: Math.round(Math.max(...r) * 1000) / 10, insideRate: +(r.filter((x) => x <= 0).length / r.length).toFixed(2) }; };
    out.balance = [test('待機', { ...base }), test('ハンマー持ち', { ...base, hammer: 5 }), test('ハンマー振り', (i) => ({ ...base, hammer: 5, swingT: Math.max(0.001, 0.22 - i / 60) }), 14, true),
      test('歩き（全位相）', (i) => ({ ...base, moving: true, speedK: 1, walkPhase: i * 0.27 }), 90, true), test('止まり際の踏ん張り', { ...base, moving: true, braking: true, speedK: 0.6 }, 20), test('着地', (i) => ({ ...base, landT: Math.max(0, 0.16 - i / 60), landV: 9 }), 12, true), test('端でよろける', { ...base, teeter: 1, facing: 1 }, 180, true), test('ベルトで踏ん張る（前へ運ばれる）', { ...base, beltV: 1 }, 90, true), test('ベルトで踏ん張る（後ろへ運ばれる）', { ...base, beltV: -1 }, 90, true)];
    // ベルトの上: 重心が運ばれる向きと逆へずれるか（足の範囲の中心からの cm。+ が体の前）
    { const sh = (bv) => { const h = makeHero(); new THREE.Scene().add(h); h.rotation.y = Math.PI / 2; for (let i = 0; i < 90; i++) poseHero(h, { ...base, beltV: bv }, 1 / 60); const c = com(h), [lo, hi] = support(h); return Math.round((c - (lo + hi) / 2) * 1000) / 10; };
      out.beltBrace = { comCmStill: sh(0), comCmCarriedForward: sh(1), comCmCarriedBack: sh(-1) }; }
    // 止まり際の余韻: 最高速から止まった直後 0.35 秒の上体の前への流れと揺り戻し（度）、収まるまで、重心が足の範囲に入っているか
    { const h = makeHero(); new THREE.Scene().add(h); h.rotation.y = Math.PI / 2; const lean = []; const r = [];
      for (let i = 0; i < 30; i++) poseHero(h, { ...base, moving: true, speedK: 1, walkPhase: i * 0.27 }, 1 / 60);
      for (let i = 0; i < 45; i++) { const tt = i / 60; poseHero(h, { ...base, settle: tt < 0.35 ? { k: 1, t: tt / 0.35 } : null }, 1 / 60); lean.push(h.userData.torso.rotation.x);
        const c = com(h), [lo, hi] = support(h); if (hi > lo) r.push(Math.max(lo - c, c - hi)); }
      const D = (v) => Math.round(v * 180 / Math.PI); let settleS = 0; for (let i = lean.length - 1; i >= 0; i--) if (Math.abs(lean[i]) > 0.02) { settleS = (i + 1) / 60; break; }
      out.runStop = { forwardDeg: D(Math.max(...lean)), backDeg: D(-Math.min(...lean)), settleS: +settleS.toFixed(2), comInsideRate: +(r.filter((x) => x <= 0).length / r.length).toFixed(2), coreStopS: out.run.stopS }; }
    // 立て直し: 足場の端で止まったときの腕回し（肩の角度の幅）と上体の反り（端と逆向き）、片脚のかかとの浮き
    { const h = makeHero(); new THREE.Scene().add(h); h.rotation.y = Math.PI / 2; const sh = [], lean = [], ft = [];
      for (let i = 0; i < 300; i++) { poseHero(h, { ...base, teeter: 1, facing: 1 }, 1 / 60); if (i > 30) { sh.push(h.userData.arms[0].sh.rotation.x); lean.push(h.userData.torso.rotation.x); ft.push(h.userData.legs[0].ft.rotation.x); } }
      const d = (a) => Math.round((Math.max(...a) - Math.min(...a)) * 180 / Math.PI);
      out.recovery = { teeterArmSwingDeg: d(sh), teeterLeanBackDeg: Math.round(-Math.min(...lean) * 180 / Math.PI), heelLiftDeg: Math.round(-Math.min(...ft) * 180 / Math.PI), trigger: '足場の端から 16cm 以内で止まり、つま先の先が隣の足場に続かないとき（world.js heroEdge）' }; } }
  // ---- 2. 走り: 最高速で両足が同時に床から離れる瞬間（浮き）の割合と、1 歩あたりの浮きの長さ。足裏の最も低い点が床から 1cm を超えたら「離れている」
  { const h = makeHero(); new THREE.Scene().add(h); const Bf = new THREE.Box3(); const fl = [];
    for (let i = 0; i < 300; i++) { poseHero(h, { ...base, moving: true, speedK: 1, walkPhase: i / 60 * 10.3 }, 1 / 60); h.updateMatrixWorld(true);
      if (i > 60) { const low = h.userData.legs.map((l) => { Bf.setFromObject(l.ft, true); return Bf.min.y; }); fl.push(low); } }
    const g0 = Math.min(...fl.map((v) => Math.min(...v))); const offAt = (cm) => fl.map((v) => v.every((y) => y - g0 > cm / 100)); const air = offAt(1); const rate = (a) => +(a.filter(Boolean).length / a.length).toFixed(2);
    let runs = [], c = 0; for (const a of air) { if (a) c++; else if (c) { runs.push(c); c = 0; } }
    out.flight = { bothOffRate: rate(air), bothOffRate2cm: rate(offAt(2)), bothOffRate3cm: rate(offAt(3)), flightsPerS: +(runs.length / (air.length / 60)).toFixed(1), flightFrames: runs.length ? [Math.min(...runs), Math.max(...runs)] : [0, 0], liftCm: 1 }; }
  // ---- 22. 揺れ物（ミナのマフラーの垂れ）: 待機→走り→喜び（跳ねる）→待機 で振り子の角度を測る
  { const m = makeCaptive(); new THREE.Scene().add(m); const rec = (st, n) => { const a = []; for (let i = 0; i < n; i++) { poseCaptive(m, { state: st, yaw: 0 }, 1 / 60); a.push(m.userData.scarfJ.rotation.x); } return a; };
    const idle0 = rec('idle', 60), run = rec('run', 120), happy = rec('happy', 120), idle1 = rec('idle', 120); const D = (v) => Math.round(v * 180 / Math.PI);
    const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length; let settle = null; for (let i = idle1.length - 1; i >= 0; i--) if (Math.abs(idle1[i]) > 0.03) { settle = +((i + 1) / 60).toFixed(2); break; }
    out.scarf = { idleDeg: D(mean(idle0)), runMeanDeg: D(mean(run.slice(40))), runSwingDeg: D(Math.max(...run.slice(40)) - Math.min(...run.slice(40))), happySwingDeg: D(Math.max(...happy) - Math.min(...happy)), settleAfterS: settle }; }
  // ---- 8. 上半身と下半身の連動: 走りで肩（胴）が脚の振りと逆にひねられるか。脚が前の側と肩の向きの関係・振れ幅・頭の向き（世界）の振れ
  { const h = makeHero(); new THREE.Scene().add(h); const tw = [], opp = [], hd = [];
    for (let i = 0; i < 240; i++) { const ph = i / 60 * 10.3; poseHero(h, { ...base, moving: true, speedK: 1, walkPhase: ph }, 1 / 60);
      if (i > 60) { const u = h.userData; tw.push(u.torso.rotation.y); hd.push(u.torso.rotation.y + u.head.rotation.y); const fwdR = u.legs[1].hp.rotation.x < -0.2, fwdL = u.legs[0].hp.rotation.x < -0.2; if (fwdR || fwdL) opp.push(fwdR ? u.torso.rotation.y > 0 : u.torso.rotation.y < 0); } }
    const d = (a) => Math.round((Math.max(...a) - Math.min(...a)) * 180 / Math.PI);
    out.twist = { shoulderTwistDeg: d(tw), oppositeToLegRate: +(opp.filter(Boolean).length / opp.length).toFixed(2), headWorldSwingDeg: d(hd) }; }
  // ---- 24. キャラクターごとの個性: 同じ物差しで 4 体の動きを測る（移動・待機それぞれ 10 秒）。体の上下の幅（身長に対する %）・周期（秒）、頭の振れ（度）、腕の振れ（度）
  { const sig = (mk, pose, st, H, n = 600) => { const o = mk(); new THREE.Scene().add(o); const u = o.userData, ys = [], hd = [], ar = [];
      for (let i = 0; i < n; i++) { pose(o, typeof st === 'function' ? st(i) : st, 1 / 60, i / 60); ys.push(u.body.position.y); if (u.head) hd.push(u.head.rotation.y + u.head.rotation.z); if (u.arms) ar.push(u.arms[0].sh.rotation.x); }
      const sl = (a) => a.slice(120); const amp = (a) => a.length ? Math.max(...sl(a)) - Math.min(...sl(a)) : 0; const Y = sl(ys), m = Y.reduce((a, v) => a + v, 0) / Y.length; const cr = []; for (let i = 1; i < Y.length; i++) if (Y[i - 1] < m && Y[i] >= m) cr.push(i);
      return { bobPctOfHeight: +(amp(ys) / H * 100).toFixed(1), bobPeriodS: cr.length > 1 ? +((cr[cr.length - 1] - cr[0]) / (cr.length - 1) / 60).toFixed(2) : null, headSwingDeg: Math.round(amp(hd) * 180 / Math.PI), armSwingDeg: Math.round(amp(ar) * 180 / Math.PI) }; };
    const H = SIZE;
    out.personality = {
      テツ: { 移動: sig(makeHero, (o, st, dt) => poseHero(o, st, dt), (i) => ({ ...base, moving: true, speedK: 1, walkPhase: i * 0.27 }), H.hero), 待機: sig(makeHero, (o, st, dt) => poseHero(o, st, dt), { ...base }, H.hero) },
      ミナ: { 移動: sig(makeCaptive, (o, st, dt) => poseCaptive(o, st, dt), { state: 'run', yaw: 0 }, H.mina), 待機: sig(makeCaptive, (o, st, dt) => poseCaptive(o, st, dt), { state: 'idle' }, H.mina) },
      ゴンザ: { 怒り: sig(makeGiant, (o, st, dt) => poseGiant(o, st, dt), { state: 'idle', mood: 1, angry: true }, H.giant), 待機: sig(makeGiant, (o, st, dt) => poseGiant(o, st, dt), { state: 'idle', mood: 0 }, H.giant) },
      ロボ: { 移動: sig(makeBot, (o, st, dt, t) => poseBot(o, st, dt, t), (i) => ({ x: i * 1.1 / 60, dir: 1, idx: 0 }), H.bot), 待機: sig(makeBot, (o, st, dt, t) => poseBot(o, st, dt, t), { x: 0, dir: 1, idx: 0, paused: true }, H.bot) } }; }
  // ---- 28. 余韻: ハンマーを打ったあと、腕が構え（-126°）を通り越す角度と、収まる（±3° 以内）までの秒数
  { const h = makeHero(); new THREE.Scene().add(h); const near = h.userData.arms[0]; const xs = [];
    for (let i = 0; i < 20; i++) poseHero(h, { ...base, hammer: 5 }, 1 / 60);
    for (let i = 0; i < 14; i++) poseHero(h, { ...base, hammer: 5, swingT: Math.max(0.001, 0.22 - i / 60) }, 1 / 60);
    for (let i = 0; i < 60; i++) { poseHero(h, { ...base, hammer: 5 }, 1 / 60, ); xs.push(near.sh.rotation.x); }
    const hold = -2.2, over = Math.min(...xs) - hold; let settle = null; for (let i = xs.length - 1; i >= 0; i--) if (Math.abs(xs[i] - hold) > 0.3 + 0.06) { settle = +((i + 1) / 60).toFixed(2); break; }
    out.followThrough = { hammerOvershootDeg: Math.round(-over * 180 / Math.PI), hammerSettleS: settle, landingArmsSpreadDeg: Math.round(0.45 * 1 * 180 / Math.PI) }; }
  // ---- 5. 着地の深さ: 着地の速さ（小さな段差 2・同じ高さへのジャンプ 5.5・高い所から 9 m/秒）ごとの体の沈み（cm）とつぶれ
  { const one = (v) => { const h = makeHero(); new THREE.Scene().add(h); for (let i = 0; i < 20; i++) poseHero(h, { ...base }, 1 / 60); let lo = 9, sq = 1;
      for (let i = 0; i < 30; i++) { poseHero(h, { ...base, landT: Math.max(0, 0.16 - i / 60), landV: v }, 1 / 60); lo = Math.min(lo, h.userData.body.position.y); sq = Math.min(sq, h.userData.squash); }
      return { sinkCm: Math.round(-lo * 100), squash: +sq.toFixed(2) }; };
    out.landing = { v2: one(2), v5_5: one(5.5), v9: one(9) }; }
  // ---- 21. 口と目: 危険を見たとき黒目が首より先に向くか（危険が現れてから 10 フレームの黒目の寄りと首の角度）、待機中のサッカードの間隔
  { const h = makeHero(); new THREE.Scene().add(h); h.rotation.y = 0.62; const lead = [];
    for (let i = 0; i < 20; i++) poseHero(h, { ...base }, 1 / 60);
    for (let i = 0; i < 12; i++) { poseHero(h, { ...base, fear: 1, look: { dx: -1.0, dy: 0 } }, 1 / 60); lead.push([Math.round(h.userData.pupilX * 1000) / 10, Math.round(h.userData.head.rotation.y * 180 / Math.PI)]); }
    const g = makeHero(); new THREE.Scene().add(g); let last = null, jumps = []; for (let i = 0; i < 1800; i++) { poseHero(g, { ...base }, 1 / 60); const x = g.userData.pupilX; if (last != null && Math.abs(x - last) > 0.001) jumps.push(i); last = x; }
    const iv = jumps.slice(1).map((v, i) => (v - jumps[i]) / 60);
    out.eyes = { pupilMm_headDeg_first12f: lead, saccadesPer30s: jumps.length, saccadeIntervalS: iv.length ? [+Math.min(...iv).toFixed(2), +Math.max(...iv).toFixed(2)] : null }; }
  // ---- 17. 大きさと速さ: 見えている部分だけの高さ（m）と、ゴンザの待機の揺れの周期（頭の左右の振り、秒）
  { const vis = (o) => { o.updateMatrixWorld(true); const bb = new THREE.Box3(), b2 = new THREE.Box3(); o.traverse((c) => { let v = true; for (let q = c; q; q = q.parent) if (!q.visible) v = false; if (v && c.isMesh) { b2.setFromObject(c, true); bb.union(b2); } }); return +(bb.max.y - bb.min.y).toFixed(2); };
    const noBub = (m) => { m.userData.bub.visible = false; m.userData.thx.visible = false; return m; };   // ミナの吹き出し・お礼の札は体ではない
    const heights = { hero: vis(makeHero()), mina: vis(noBub(makeCaptive())), giant: vis(makeGiant()), bot: vis(makeBot()) };
    // 待機の体の上下（呼吸・揺れ）の周期（秒）。体が大きいほど遅いか（予測 = 主人公の周期 ÷ TEMPO）
    const per = (mk, pose, st, body) => { const o = mk(); new THREE.Scene().add(o); const ys = []; for (let i = 0; i < 1200; i++) { pose(o, st, 1 / 60, i / 60); ys.push(body(o)); }
      const m = ys.reduce((a, v) => a + v, 0) / ys.length; const cr = []; for (let i = 1; i < ys.length; i++) if (ys[i - 1] < m && ys[i] >= m) cr.push(i); return cr.length > 1 ? +((cr[cr.length - 1] - cr[0]) / (cr.length - 1) / 60).toFixed(2) : null; };
    const idlePeriods = { hero: per(makeHero, (o, st, dt) => poseHero(o, st, dt), { ...base }, (o) => o.userData.body.position.y),
      mina: per(makeCaptive, (o, st, dt) => poseCaptive(o, st, dt), { state: 'idle' }, (o) => o.userData.body.position.y + o.userData.torso.rotation.z),
      giant: per(makeGiant, (o, st, dt) => poseGiant(o, st, dt), { state: 'idle', mood: 0 }, (o) => o.userData.body.position.y),
      bot: per(makeBot, (o, st, dt, t) => poseBot(o, st, dt, t), { x: 0, dir: 1, idx: 0, paused: true }, (o) => o.userData.body.position.y) };
    const gm = makeGiant(); new THREE.Scene().add(gm); const hy = [];
    for (let i = 0; i < 1200; i++) { poseGiant(gm, { state: 'idle', mood: 0 }, 1 / 60); hy.push(gm.userData.head.rotation.y); }
    const mh = hy.reduce((a, v) => a + v, 0) / hy.length; let cross = []; for (let i = 1; i < hy.length; i++) if (hy[i - 1] < mh && hy[i] >= mh) cross.push(i);
    const period = cross.length > 1 ? +((cross[cross.length - 1] - cross[0]) / (cross.length - 1) / 60).toFixed(2) : null;
    out.size = { idlePeriodS: idlePeriods, idlePeriodPredictedS: Object.fromEntries(Object.keys(idlePeriods).map((k) => [k, +((2 * Math.PI / 2.2) / TEMPO[k]).toFixed(2)])), heightsM: heights, sizeTable: SIZE, tempo: TEMPO, giantHeadSwayPeriodS: period, heroWalkBodyPerS: +(MOVE.walk / 0.95).toFixed(2), heroJumpBody: +(MOVE.jumpApex / 0.95).toFixed(2) }; }
  // ---- 18. 手と指: 状態ごとの指（4 本ひとまとまり）の曲げと親指の角度（度）
  { const one = (st) => { const h = makeHero(); new THREE.Scene().add(h); for (let k = 0; k < 30; k++) poseHero(h, { ...base, ...st }, 1 / 60); const a = h.userData.arms[0]; return [Math.round(Math.abs(a.fg.rotation.z) * 180 / Math.PI) * Math.sign(a.curl), Math.round(a.thj.rotation.z * a.s * 180 / Math.PI)]; };
    const ixOf = (st, sec) => { const h = makeHero(); new THREE.Scene().add(h); for (let k = 0; k < Math.round(sec * 60); k++) poseHero(h, { ...base, ...st }, 1 / 60); const D = (v) => Math.round(v * 180 / Math.PI);
      return h.userData.arms.map((a) => ({ index: D(Math.abs(a.ix.rotation.z)) * Math.sign(a.icurl), rest: D(Math.abs(a.fg.rotation.z)) * Math.sign(a.curl), thumb: D(a.thj.rotation.z * a.s) })); };
    // 人さし指の遅れ: 自然 → 握る に変えたとき、3 本と人さし指がそれぞれ目標の 90% に達するまでの秒数
    const lag = (() => { const h = makeHero(); new THREE.Scene().add(h); for (let k = 0; k < 30; k++) poseHero(h, { ...base }, 1 / 60); let t3 = null, ti = null; const a = h.userData.arms[0];
      for (let k = 1; k <= 60; k++) { poseHero(h, { ...base, state: 'climb' }, 1 / 60); if (t3 == null && a.curl > 0.35 + 1.15 * 0.9) t3 = k / 60; if (ti == null && a.icurl > 0.35 + 1.15 * 0.9) ti = k / 60; } return { restS: +(t3 ?? 0).toFixed(3), indexS: +(ti ?? 0).toFixed(3) }; })();
    { const h = makeHero(); new THREE.Scene().add(h); h.rotation.y = 0.62; for (let k = 0; k < 40; k++) poseHero(h, { ...base }, 1 / 60); h.userData.thumbT = 0.9; for (let k = 0; k <= 20; k++) poseHero(h, { ...base }, 1 / 60); h.updateMatrixWorld(true);
      const R = h.userData.arms[1], a0 = new THREE.Vector3(), a1 = new THREE.Vector3(); R.thj.getWorldPosition(a0); R.thj.localToWorld(a1.set(0, -0.05, 0)); const d = a1.sub(a0).normalize();
      out.thumbsUp = { thumbUpDeg: Math.round(Math.acos(Math.max(-1, Math.min(1, d.y))) * 180 / Math.PI), fingersCurlDeg: Math.round(R.curl * 180 / Math.PI), indexCurlDeg: Math.round(R.icurl * 180 / Math.PI), holdS: 0.9 }; }
    out.handsIndex = { pointAt36_9s: ixOf({}, 36.9), pinchAt16_9s: ixOf({}, 16.9), idle: ixOf({}, 3), curlTo90pct: lag };
    out.hands = { 'fingers,thumb': { idle: one({}), run: one({ moving: true, speedK: 1 }), climb: one({ state: 'climb' }), hammer: one({ hammer: 5 }), fear: one({ fear: 1 }), victory: one({ victory: true }) }, changeS: 0.1 }; }
  // ---- 23. 物とのやりとり: はしごを 1.4 m/秒で 2m 登る間、手（握る点）と横木（0.3m 間隔）の距離。握っている間（手がほぼ止まっている）の距離と、持ち替えの回数
  { const h = makeHero(); new THREE.Scene().add(h); h.rotation.y = Math.PI; const dt = 1 / 60, V = new THREE.Vector3(); const prev = [null, null], hold = [], all = []; let swaps = 0; const lastR = [null, null];
    for (let i = 0; i < 90; i++) { const y = i * 1.4 * dt; h.position.set(0, y, 0.24); h.updateMatrixWorld(true);
      poseHero(h, { ...base, state: 'climb', climbPhase: y * 4.5, heroY: y, rungBase: 0.25 }, dt); h.updateMatrixWorld(true);
      h.userData.arms.forEach((a, j) => { a.hand.localToWorld(V.set(0, -0.03, 0.005)); const k = Math.round((V.y - 0.25) / 0.3), ry = 0.25 + k * 0.3, dist = Math.hypot(V.y - ry, V.z);
        const sp = prev[j] ? Math.hypot(V.y - prev[j][0], V.z - prev[j][1]) / dt : 9; prev[j] = [V.y, V.z];
        if (i > 20) { all.push(dist); if (sp < 0.25) hold.push(dist); if (lastR[j] != null && k !== lastR[j] && sp >= 0.25) swaps++; } lastR[j] = k; }); }
    hold.sort((a, b) => a - b); const q = (a, f) => a.length ? +(a[Math.min(a.length - 1, Math.floor(a.length * f))] * 100).toFixed(1) : null;
    out.ladderGrip = { holdFrames: hold.length, ofFrames: all.length, holdMedianCm: q(hold, 0.5), holdP90Cm: q(hold, 0.9), regrips: swaps };
    // 足: 足の裏の下端が横木の上面（中心 +2.2cm）から ±3cm 以内で、足の前後の範囲が横木の上にあり、ほぼ止まっていれば「乗っている」
    { const g2 = makeHero(); new THREE.Scene().add(g2); g2.rotation.y = Math.PI; const B = new THREE.Box3(); const on = [0, 0]; let both = 0, any = 0, n = 0; const gap = []; const pz = [null, null];
      for (let i = 0; i < 150; i++) { const y = i * 1.4 * dt; g2.position.set(0, y, 0.24); poseHero(g2, { ...base, state: 'climb', climbPhase: y * 4.5, heroY: y, rungBase: 0.25 }, dt); g2.updateMatrixWorld(true);
        if (i <= 20) { g2.userData.legs.forEach((l, j) => { B.setFromObject(l.ft, true); pz[j] = B.min.y; }); continue; }
        let c = 0; g2.userData.legs.forEach((l, j) => { B.setFromObject(l.ft, true); const k = Math.round((B.min.y - 0.272) / 0.3), top = 0.272 + k * 0.3, e = B.min.y - top, sp = Math.abs(B.min.y - pz[j]) / dt; pz[j] = B.min.y;
          if (Math.abs(e) < 0.03 && B.min.z <= 0.01 && B.max.z >= -0.01 && sp < 0.3) { on[j]++; c++; gap.push(Math.abs(e)); } }); n++; if (c) any++; if (c === 2) both++; }
      gap.sort((a, b) => a - b);
      out.ladderFeet = { frames: n, footOnFrames: on, anyFootOnRate: +(any / n).toFixed(2), bothRate: +(both / n).toFixed(2), soleToRungMedianCm: gap.length ? +(gap[Math.floor(gap.length / 2)] * 100).toFixed(1) : null }; } }
  // ---- 22. 揺れ物: 手ぬぐいの角度（静止→0.12 秒で最高速→1 秒走る→0.08 秒で止まる→静止）。なびく角度・止まったときの振れ戻り・収まるまで
  { const h = makeHero(); new THREE.Scene().add(h); const dt = 1 / 60, a = [];
    for (let i = 0; i < 210; i++) { const T = i * dt; const k = T < 0.5 ? 0 : T < 0.62 ? (T - 0.5) / 0.12 : T < 1.62 ? 1 : T < 1.7 ? 1 - (T - 1.62) / 0.08 : 0;
      poseHero(h, { ...base, moving: k > 0.1, speedK: k, walkPhase: T * 12 }, dt); a.push(h.userData.towel.rotation.x); }
    const D = (r) => Math.round(r * 180 / Math.PI), run = a.slice(70, 97), after = a.slice(102);
    let settle = null; for (let i = after.length - 1; i >= 0; i--) if (Math.abs(after[i]) > 0.035) { settle = +((i + 1) / 60).toFixed(2); break; }
    out.secondary = { towelRunDeg: D(run.reduce((s, v) => s + v, 0) / run.length), towelPeakDeg: D(Math.max(...a)), towelSwingBackDeg: D(Math.min(...after)), settleS: settle, minaPonyRun: '走ると +26° なびき、揺れが 6→11 rad/秒' }; }
    // 口ひげ: 落下（vy -5.5 m/秒）から着地したときの先のしなり（度）と収まる（±1° 以内）までの秒数、走っている間の揺れの幅
    { const h = makeHero(); new THREE.Scene().add(h); const ang = []; for (let i = 0; i < 20; i++) poseHero(h, { ...base }, 1 / 60);
      for (let i = 0; i < 12; i++) poseHero(h, { ...base, state: 'air', vy: -5.5 }, 1 / 60);
      for (let i = 0; i < 90; i++) { poseHero(h, { ...base, landT: Math.max(0, 0.16 - i / 60), landV: 5.5 }, 1 / 60); ang.push(h.userData.mus[1].j.rotation.z); }
      let st = 0; for (let i = ang.length - 1; i >= 0; i--) if (Math.abs(ang[i]) > 1 * Math.PI / 180) { st = (i + 1) / 60; break; }
      const rr = []; for (let i = 0; i < 90; i++) { poseHero(h, { ...base, moving: true, speedK: 1, walkPhase: i * 0.27 }, 1 / 60); if (i > 30) rr.push(h.userData.mus[1].j.rotation.z); }
      const D = (v) => Math.round(v * 180 / Math.PI); out.secondary.moustache = { landPeakDeg: D(Math.max(...ang.map(Math.abs))), settleS: +st.toFixed(2), runSwingDeg: D(Math.max(...rr) - Math.min(...rr)) }; }
  // ---- 13. 樽の着地: 落ちた速さ別のつぶれ・伸び・収まり（床に着いたまま）
  { const one = (v) => { const w = makeBarrel(); new THREE.Scene().add(w); kickBarrel(w, v); let mn = 1, mx = 1, last = 0, lift = 0; const box = new THREE.Box3(); w.userData.glow.visible = false; w.updateMatrixWorld(true); const y0 = new THREE.Box3().setFromObject(w.userData.spin).min.y;
      for (let i = 0; i < 60; i++) { poseBarrel(w, 1 / 60); mn = Math.min(mn, w.scale.y); mx = Math.max(mx, w.scale.y); if (Math.abs(w.scale.y - 1) > 0.01) last = (i + 1) / 60; w.updateMatrixWorld(true); box.setFromObject(w.userData.spin); lift = Math.max(lift, Math.abs(box.min.y - y0)); }
      return { squashPct: Math.round((1 - mn) * 100), stretchPct: Math.round((mx - 1) * 100), settleS: +last.toFixed(2), floorGapCm: +(lift * 100).toFixed(1) }; };
    out.barrelLand = { offLadder: one(1.2), smallDrop: one(4), oneFloor: one(Math.sqrt(2 * MOVE.gravity * 2.8)) }; }
  // ---- 21. 口ぱく: ミナの吹き出しが出てからの口の開き（0〜1）を 1/60 秒ごとに。開いた回数・時間
  { const m = makeCaptive(); new THREE.Scene().add(m); for (let i = 0; i < 30; i++) poseCaptive(m, { state: 'run', yaw: 0 }, 1 / 60);
    const rec = (st, th) => { const a = []; for (let i = 0; i < 60; i++) { poseCaptive(m, { state: st, thanks: th, yaw: 0 }, 1 / 60); a.push(m.userData.talkOpen || 0); } return a; };
    const one = (a) => { let opens = 0, last = 0; for (let i = 1; i < a.length; i++) { if (a[i] > 0.5 && a[i - 1] <= 0.5) opens++; if (a[i] > 0.05) last = (i + 1) / 60; } return { opens, talkS: +last.toFixed(2), maxOpen: +Math.max(...a).toFixed(2) }; };
    const help = one(rec('scared', false)); for (let i = 0; i < 30; i++) poseCaptive(m, { state: 'run', yaw: 0 }, 1 / 60); const thanks = one(rec('happy', true));
    out.lipSync = { help, thanks }; }
  // ---- 4. はしごの上端から下りる: 足場に立った姿勢から mountT 0.3 秒。腰の沈み・関節の 1 フレームの最大変化（飛びがないか）
  { const h = makeHero(); new THREE.Scene().add(h); const u = h.userData; for (let i = 0; i < 30; i++) poseHero(h, { ...base }, 1 / 60);
    const J = () => [u.torso.rotation.x, ...u.legs.flatMap((l) => [l.hp.rotation.x, l.kn.rotation.x]), ...u.arms.flatMap((a) => [a.sh.rotation.x, a.el.rotation.x])];
    let prev = J(), maxStep = 0, dip = 0, torsoMax = 0; const y = 2;
    for (let k = 0; k < 40; k++) { poseHero(h, { ...base, state: 'climb', climbPhase: y * 4.5, heroY: y, rungBase: 0.25, mountT: Math.max(0, 0.3 - k / 60) }, 1 / 60); const c = J(); maxStep = Math.max(maxStep, ...c.map((v, i) => Math.abs(v - prev[i]))); prev = c; dip = Math.min(dip, u.body.position.y); torsoMax = Math.max(torsoMax, u.torso.rotation.x); }
    // 上端で手が握るもの: 体が上の床（2m）にいるとき、手の高さと握るもの（横木は 2.25m まで・支柱の先 2.57m）の差。前は無い横木（2.55m 以上）をつかんでいた
    const gap = (lt) => { const g = makeHero(); new THREE.Scene().add(g); g.rotation.y = Math.PI; let r = []; for (let k = 0; k < 40; k++) { g.position.set(0, y, 0.24); poseHero(g, { ...base, state: 'climb', climbPhase: y * 4.5, heroY: y, rungBase: 0.25, ladderTop: lt }, 1 / 60); }
      g.updateMatrixWorld(true); for (const a of g.userData.arms) { const v = new THREE.Vector3(); a.hand.getWorldPosition(v); r.push(+v.y.toFixed(2)); } return r; };
    out.ladderMount = { bodyDipCm: Math.round(-dip * 100), torsoForwardDeg: Math.round(torsoMax * 180 / Math.PI), maxJointStepDegPerFrame: Math.round(maxStep * 180 / Math.PI), handsAtTopY: gap(y), handsAtTopYOld: gap(null), topRungY: 2.05, railTopY: y + 0.57 }; }
  // ---- 31. ロボを壊した: 上の半球の飛ぶ高さ・横の距離・回転・はね返り、台のつぶれ、消えるまで
  { const o = makeBot(); new THREE.Scene().add(o); for (let k = 0; k < 30; k++) poseBot(o, { x: 0, dir: 1, idx: 0, paused: true }, 1 / 60, k / 60);
    breakBot(o, 1); const u = o.userData; let top = 0, bounces = 0, pv = 0, sq = 1;
    for (let k = 0; k < Math.round(BOT_BREAK_S * 60); k++) { poseBot(o, { x: 0, dir: 1, idx: 0 }, 1 / 60, k / 60); top = Math.max(top, u.head.position.y); if (pv < 0 && u.brk.vy > 0) bounces++; pv = u.brk.vy; sq = Math.min(sq, u.body.scale.y); }
    out.botBreak = { domeTopCm: Math.round(top * 100), domeTravelCm: Math.round(u.head.position.x * 100), domeSpinTurns: +(u.brk.rot / (2 * Math.PI)).toFixed(1), bounces, baseSquash: +sq.toFixed(2), goneAfterS: BOT_BREAK_S }; }
  // ---- 29. 遅い端末: 20fps（dt 0.05）と、1 回だけの長いフレーム（dt 0.1＝フレーム時間の上限。タブの切り替えなど）で、
  // 全キャラの関節・揺れ物が暴れないか。60fps で同じ 2 秒を動かしたときとの最後の姿勢の差（度）と、長いフレームでの 1 回の変化の最大（度）
  { const joints = (o) => { const r = []; o.traverse((c) => { if (c.isObject3D && !c.isMesh) r.push(c.rotation.x, c.rotation.y, c.rotation.z); }); return r; };
    const run = (mk, pose, st, dts) => { const o = mk(); new THREE.Scene().add(o); let tt = 0, prev = null, jump = 0, bad = false; const all = [];
      for (const dt of dts) { tt += dt; pose(o, typeof st === 'function' ? st(tt) : st, dt, tt); const j = joints(o); all.push(j); if (j.some((v) => !Number.isFinite(v))) bad = true; if (prev && dt >= 0.1) jump = Math.max(jump, ...j.map((v, i) => Math.abs(v - prev[i]))); prev = j; }
      return { j: joints(o), jump, bad, all }; };
    const seq = (dt, n) => Array(n).fill(dt), withHitch = [...seq(1 / 60, 60), 0.1, ...seq(1 / 60, 54)];
    const cases = { テツ走り: [makeHero, (o, st, dt) => poseHero(o, st, dt), (tt) => ({ ...base, moving: true, speedK: 1, walkPhase: tt * 16.2 })], テツ着地: [makeHero, (o, st, dt) => poseHero(o, st, dt), (tt) => ({ ...base, landT: Math.max(0, 0.16 - Math.max(0, tt - 1)), landV: 9 })],
      ミナ走り: [makeCaptive, (o, st, dt) => poseCaptive(o, st, dt), { state: 'run', yaw: 0 }], ゴンザ: [makeGiant, (o, st, dt) => poseGiant(o, st, dt), (tt) => ({ state: tt % 3 < 0.7 ? 'lift' : 'idle', t: tt % 3, mood: 1 })], ロボ: [makeBot, (o, st, dt, tt) => poseBot(o, st, dt, tt), (tt) => ({ x: Math.abs(((tt * 1.1) % 4) - 2), dir: ((tt * 1.1) % 4) < 2 ? 1 : -1, idx: 0 })] };
    const D = (v) => Math.round(v * 180 / Math.PI);
    out.lowFps = Object.fromEntries(Object.entries(cases).map(([k, [mk, pose, st]]) => { const ref = run(mk, pose, st, seq(1 / 60, 120)), f20 = run(mk, pose, st, seq(1 / 20, 40)), hit = run(mk, pose, st, withHitch);
      const diff = (a) => D(Math.max(...a.j.map((v, i) => { let d = Math.abs(v - ref.j[i]) % (2 * Math.PI); return Math.min(d, 2 * Math.PI - d); })));
      const dd = (x, y) => D(Math.max(...x.j.map((v, i) => { let d = Math.abs(v - y.j[i]) % (2 * Math.PI); return Math.min(d, 2 * Math.PI - d); })));
      const h1 = run(mk, pose, st, [...seq(1 / 60, 60), 0.1]), r1 = run(mk, pose, st, seq(1 / 60, 66));
      const rl = run(mk, pose, st, seq(1 / 60, 120)); let rec = 0; for (let k2 = 0; k2 < 54; k2++) { if (dd({ j: hit.all[61 + k2] }, { j: rl.all[66 + k2] }) > 2) rec = (k2 + 1) / 60; }
      return [k, { at20fpsDiffDeg: diff(f20), afterHitchDiffDeg: dd(h1, r1), recoverWithin2degS: +rec.toFixed(2), hitchThen1sDiffDeg: diff(hit), nonFinite: f20.bad || hit.bad }]; })); }
  // ---- 25. 空振り: 何にも当たらず床を打ったとき、ハンマーの跳ね返り（構え -126° を通り越す角度の最大）と手のしびれ（腕の震えの往復回数）を、当てたときと比べる
  { const one = (wf) => { const h = makeHero(); new THREE.Scene().add(h); const near = h.userData.arms[0]; for (let i = 0; i < 20; i++) poseHero(h, { ...base, hammer: 5 }, 1 / 60);
      for (let i = 0; i < 14; i++) poseHero(h, { ...base, hammer: 5, swingT: Math.max(0.001, 0.22 - i / 60) }, 1 / 60);
      if (wf) h.userData.whiffT = 0.25; let over = 0, sw = 0, pd = 0; const xs = [];
      for (let i = 0; i < 20; i++) { poseHero(h, { ...base, hammer: 5 }, 1 / 60); const x = near.sh.rotation.x; xs.push(near.hand.rotation.x); over = Math.max(over, -2.2 - x); }
      for (let i = 2; i < xs.length; i++) { const d = xs[i] - xs[i - 1]; if (d * pd < 0) sw++; pd = d; }
      return { overshootDeg: Math.round(over * 180 / Math.PI), wristBuzzReversals: sw, wristBuzzDeg: Math.round(Math.max(...xs.map(Math.abs)) * 180 / Math.PI) }; };
    out.whiff = { hit: one(false), whiff: one(true) }; }
  // ---- 5. 着地の構え: 1.1m の頂点から落ちてくるとき、着く直前のフレームで足裏が体の原点より下へ伸びている長さ（cm、床を迎えにいく）、落ちる途中で足裏が床より下へ出た最大（cm、0 がよい）、前の脚のひざの角度
  { const B = new THREE.Box3(); const one = (useGround) => { const h = makeHero(); new THREE.Scene().add(h); for (let i = 0; i < 40; i++) poseHero(h, { ...base, state: 'air', vy: 0.5 }, 1 / 60);
      let y = 1.1, vy = 0, gap = 0, kn = 0, pen = 0; while (y > 0) { vy -= 14 / 60; y += vy / 60; poseHero(h, { ...base, state: 'air', vy, groundH: useGround ? Math.max(0, y) : undefined }, 1 / 60); h.updateMatrixWorld(true);
        gap = Math.min(...h.userData.legs.map((l) => B.setFromObject(l.ft, true).min.y)) - h.position.y; if (y > 0) pen = Math.min(pen, y + gap); kn = h.userData.legs[0].kn.rotation.x; }
      return { soleBelowBodyCm: Math.round(-gap * 1000) / 10, soleUnderFloorCm: Math.round(-pen * 1000) / 10, frontKneeDeg: Math.round(kn * 180 / Math.PI) }; };
    out.landReach = { before: one(false), now: one(true) }; }
  // ---- 11. 操作への見た目の反応: 止まった状態から右を押したとき（論理と同じ 0.13 秒で最高速）、上体の前傾（度）がフレームごとにどう立ち上がるか。足先が 1cm 動くまでのフレーム
  { const h = makeHero(); new THREE.Scene().add(h); h.rotation.y = Math.PI / 2; const P = (o) => o.getWorldPosition(new THREE.Vector3());
    for (let i = 0; i < 60; i++) poseHero(h, { ...base }, 1 / 60); h.updateMatrixWorld(true); const f0 = h.userData.legs.map((l) => P(l.ft));
    let v = 0, ph = 0, footF = 0; const lean = [];
    for (let i = 0; i < 40; i++) { v = Math.min(3, v + 3 / 0.13 / 60); ph += v / 60 * Math.PI / gaitStep(v); poseHero(h, { ...base, moving: true, speedK: v / 3, walkPhase: ph }, 1 / 60); h.updateMatrixWorld(true);
      lean.push(Math.round(h.userData.torso.rotation.x * 1800 / Math.PI) / 10); if (!footF && Math.max(...h.userData.legs.map((l, k) => P(l.ft).distanceTo(f0[k]))) > 0.01) footF = i + 1; }
    out.response = { leanDegAtFrame: { 1: lean[0], 2: lean[1], 3: lean[2], 6: lean[5], 9: lean[8], 20: lean[19], 40: lean[39] }, peakLeanDeg: Math.max(...lean), footMovesAtFrame: footF }; }
  // ---- 15. ぎりぎりの跳び越し（closeCall）: 越えた後 0.15 秒のひざの曲がり（度）・頭の下向き・表情、着地して止まった後の「ほっ」（上体の前への垂れ）。ふつうの跳躍と比べる
  { const B = { ...base }, D = (v) => Math.round(v * 180 / Math.PI);
    const one = (close) => { const h = makeHero(); new THREE.Scene().add(h); for (let k = 0; k < 40; k++) poseHero(h, B, 1 / 60); let kn = 0, head = 0, face = '', slump = 0;
      for (let k = 0; k < 110; k++) { if (close && k === 20) h.userData.closeT = 0.9; const st = k < 47 ? { ...B, state: 'air', vy: 5.5 - 14 * k / 60 } : { ...B, landT: Math.max(0, 0.16 - (k - 47) / 60) }; poseHero(h, st, 1 / 60);
        if (k === 29) { kn = h.userData.legs[0].kn.rotation.x; head = h.userData.head.rotation.x; face = h.userData.face; } if (k > 50) slump = Math.max(slump, h.userData.torso.rotation.x); }
      return { kneeDegAt9f: D(kn), headDownDeg: D(head), face, landedSlumpDeg: D(slump) }; };
    out.closeCall = { normal: one(false), close: one(true) }; }
  // ---- 15. やられ: 原因と当たった向きで反応が変わるか（倒れる向き・飛ばされる距離・最高点・つぶれ）
  { const one = (c, hd) => { const h = makeHero(); new THREE.Scene().add(h); h.rotation.y = 0.62; let top = 0, dx = 0, sq = 1;
      for (let i = 0; i <= 120; i++) { h.position.set(0, 0, 0); poseHero(h, { ...base, state: 'dead', deadT: i / 60, deathCause: c, hitDir: hd }, 1 / 60); top = Math.max(top, h.userData.body.position.y); dx = h.position.x; sq = Math.min(sq, h.userData.squash); }
      return { fallDeg: Math.round(h.rotation.z * 180 / Math.PI), pushCm: Math.round(dx * 100), hopCm: Math.round(top * 100), squash: +sq.toFixed(2) }; };
    out.hit = { barrelFromLeft: one('barrel', 1), barrelFromRight: one('barrel', -1), steam: one('steam', -1), fall: one('fall', 0), crush: one('crush', 0), time: one('time', 0) }; }
  // ---- 13. ほかのキャラ・31. ロボ: core と同じ動き（1.1 m/秒で 2m 進み、端で 0.5 秒止まって反転）を 2 体で。向き変え・傾き・揺り戻し・車輪の滑り・個体差
  { const dt = 1 / 60, mk = (idx) => { const o = makeBot(); new THREE.Scene().add(o); return { o, idx, x: 0, dir: 1, pause: 0 }; }, bs = [mk(0), mk(1)];
    let maxStep = 0, tiltMax = 0, rockBack = 0, skid = 0, turnS = null; const bob = [[], []]; let stopAt = null, prevYaw = null;
    for (let i = 0; i < 600; i++) { bs.forEach((b, j) => {
      if (b.pause > 0) b.pause -= dt; else { b.x += b.dir * 1.1 * dt; if (b.x >= 2) { b.x = 2; b.dir = -1; b.pause = 0.5; if (j === 0 && stopAt == null) stopAt = i; } if (b.x <= 0) { b.x = 0; b.dir = 1; b.pause = 0.5; } }
      const w0 = b.o.userData.wheels[0].rotation.x, x0 = b.o.userData.lastX;
      const r = poseBot(b.o, { x: b.x, dir: b.dir, idx: b.idx, paused: b.pause > 0 }, dt, i * dt);
      bob[j].push(b.o.userData.body.position.y);
      if (j === 0) { if (prevYaw != null) maxStep = Math.max(maxStep, Math.abs(r.yaw - prevYaw)); prevYaw = r.yaw; tiltMax = Math.max(tiltMax, r.tilt); if (stopAt != null && i - stopAt < 40) rockBack = Math.min(rockBack, r.tilt);
        if (stopAt != null && turnS == null && Math.abs(r.yaw - -0.9) < 0.09) turnS = (i - stopAt) * dt;
        if (x0 != null) skid += Math.abs((b.o.userData.wheels[0].rotation.x - w0) * 0.07 - (b.x - x0) * Math.sin(r.yaw)); } }); }
    const m0 = bob[0].reduce((s, v) => s + v, 0) / 600, m1 = bob[1].reduce((s, v) => s + v, 0) / 600; let c = 0, a0 = 0, a1 = 0; for (let i = 0; i < 600; i++) { c += (bob[0][i] - m0) * (bob[1][i] - m1); a0 += (bob[0][i] - m0) ** 2; a1 += (bob[1][i] - m1) ** 2; }
    const D = (r) => Math.round(r * 180 / Math.PI);
    out.bots = { turnS: turnS == null ? null : +turnS.toFixed(2), maxYawDegPerFrame: D(maxStep), leanDeg: D(tiltMax), rockBackDeg: D(rockBack), wheelSkidCm: +(skid * 100).toFixed(1), bobCorr2bots: +(c / Math.sqrt(a0 * a1)).toFixed(2) };
    // 気づき: 止まったロボの右 1.5m／左 1.5m に主人公が来たとき、目（世界の x）が主人公の側へ寄るか（cm、+ が主人公の側）、気づいた瞬間の跳ね（cm）
    { const V = new THREE.Vector3(), W = new THREE.Vector3(); const one = (dx) => { const b = makeBot(); new THREE.Scene().add(b); for (let i = 0; i < 40; i++) poseBot(b, { x: 0, dir: 1, idx: 0, paused: true }, 1 / 60, i / 60);
        b.updateMatrixWorld(true); b.userData.body.getWorldPosition(W); b.userData.e.getWorldPosition(V); const e0 = V.x - W.x; let hop = 0; const y0 = b.userData.body.position.y;
        for (let i = 0; i < 30; i++) { poseBot(b, { x: 0, dir: 1, idx: 0, paused: true, watch: { dx, hero: true } }, 1 / 60, (40 + i) / 60); hop = Math.max(hop, b.userData.body.position.y - y0); }
        b.updateMatrixWorld(true); b.userData.body.getWorldPosition(W); b.userData.e.getWorldPosition(V); const F = new THREE.Vector3(0, 0, 1).applyQuaternion(b.userData.head.getWorldQuaternion(new THREE.Quaternion()));
        return { eyeTowardCm: +(((V.x - W.x) - e0) * Math.sign(dx) * 100).toFixed(1), hopCm: +(hop * 100).toFixed(1), turretDeg: Math.round(b.userData.hy * 180 / Math.PI), faceTowardHero: F.x * Math.sign(dx) > 0.5 }; };
      out.bots.notice = { heroRight: one(1.5), heroLeft: one(-1.5), range: '同じ階の 2.5m 以内（ロボ同士は 1.5m 以内で目で追う）' }; } }
  // ---- 14. 視線（ミナは主人公の方へ体を向ける）・20. 表情の種類（コードの表情の切り替え）
  // 主人公の表情を状態ごとに 0.5 秒保って測る（目の開き・眉の高さ mm・眉の傾き°。u.face は表情の名前）
  { const one = (st) => { const h = makeHero(); new THREE.Scene().add(h); for (let k = 0; k < 30; k++) poseHero(h, { ...base, ...st }, 1 / 60); const u = h.userData, e = u.eyes[0];
      h.rotation.set(0, 0, 0); u.head.rotation.set(0, 0, 0); u.torso.rotation.set(0, 0, 0); h.updateMatrixWorld(true);
      const P = new THREE.Vector3(), Q = new THREE.Vector3(); e.brow.localToWorld(P.set(0.035, 0, 0)); e.brow.localToWorld(Q.set(-0.035, 0, 0)); const C = new THREE.Vector3(); u.head.getWorldPosition(C);
      const [inn, out] = Math.abs(P.x - C.x) < Math.abs(Q.x - C.x) ? [P, Q] : [Q, P];   // 顔の中心に近い端が内側
      return { face: u.face, eyeOpen: +u.eyeOpen.toFixed(2), browMm: Math.round(u.browY * 1000), browInnerMinusOuterMm: +((inn.y - out.y) * 1000).toFixed(1), mouth: Object.entries(u.mo).filter(([, m]) => m.visible).map(([k, m]) => `${k}:${m.userData.w.toFixed(2)}`).join(' ') || 'hidden' }; };
    out.heroFaces = { normal: one({}), fear: one({ fear: 1 }), effortClimb: one({ state: 'climb' }), effortSwing: one({ hammer: 5, swingT: 0.15 }), resolve: one({ hammer: 5 }), victory: one({ victory: true }), miss: one({ state: 'dead', deadT: 0.5, deathCause: 'fall' }) }; }
  out.faces = { hero: ['ふつう', 'おびえ（目を見開き眉を上げる）', 'ミス（目を細める）', '勝利（V の字・跳ねる）', '力み（目を細め眉を寄せて下げる：はしご・引き上げ・ハンマーを振る）', 'やる気（ハンマーを持つと眉を寄せる）'], giant: ['ふつう', '怒り（眉を下げ口を開ける：持ち上げ・投げ）', '負け（口を開け眉を上げる）', '目を回す（星・瞳が回る）'], mina: ['ふつう（口を結ぶ）', '笑顔', 'おびえ（口を丸く開け目を見開く）'], blendS: (() => {
    // 表情の混ざる時間: 主人公はおびえ 0→1 で目の見開きが 90% に届くまで、ミナは「ふつう」→「おびえ」で丸い口が 90% に広がるまで
    const h = makeHero(); new THREE.Scene().add(h); let hero = null;
    for (let i = 0; i < 90; i++) { h.userData.blink = 99; poseHero(h, { ...base, fear: i < 30 ? 0 : 1 }, 1 / 60); if (i >= 30 && hero == null && h.userData.eyes[0].e.scale.y >= 1 + 0.35 * 0.9) hero = +((i - 29) / 60).toFixed(2); }
    const m = makeCaptive(); new THREE.Scene().add(m); let mina = null;
    for (let i = 0; i < 90; i++) { poseCaptive(m, { state: i < 30 ? 'idle' : 'scared' }, 1 / 60); const w = m.userData.oh.userData.w ?? 0; if (i >= 30 && mina == null && w >= 0.9) mina = +((i - 29) / 60).toFixed(2); }
    return { hero, mina };
  })(), heroFearLevels: '近くの危険との距離 1.6m→0.6m で 0→1（world.js heroFear）' };
  // ---- 25. 攻撃の手応え（壊した瞬間のヒットストップ。app/main.js が smash で論理と動きを止める）
  out.attack = { hitStopFrames: Object.fromEntries(Object.entries(HAMMER.hitStop).map(([k, v]) => [k, Math.round(v * 60)])), swingS: HAMMER.swing ?? 0.22 };
  return out;
});
await b.close();
// ---- 11. 入力の遅れ（tools/input-check.mjs の記録）
let input = null; try { const ic = JSON.parse(readFileSync(join(here, 'progress', 'input-check.json'), 'utf8')); input = { worstTicks: ic.latency.worstTicks, worstMs: ic.latency.worstMs, groundAccel: '加速 24・減速 40 m/s²', airAccel: '14 m/s²' }; } catch { /* まだ測っていない */ }
let contactSlip = null; try { contactSlip = JSON.parse(readFileSync(join(here, 'progress', 'walk-check.json'), 'utf8')).feet.map((f) => f.worstSlideCm); } catch { /* まだ測っていない */ }
const out = { at: new Date().toISOString(), heroHeightM: 0.95, ...res, input, contactSlipCm: contactSlip };
writeFileSync(join(here, 'progress', 'motion-check.json'), JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify(out, null, 1));
