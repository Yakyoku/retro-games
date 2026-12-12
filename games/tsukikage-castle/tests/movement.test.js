// 「動き」の測定をテストにしたもの（足の位置の記録。progress/shots/foot-trace の測り方と同じ）
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step } from '../shared/core.js';
import { knightPose, knightJoints, smoothPose } from '../shared/anim.js';
import { TICK } from '../shared/config.js';

const U2M = 1.7 / 1.64; // 1 単位 ≒ 1.04m
// 待機→走り→待機→反転→走りながら跳ぶ→着地→しゃがみ を自動で操作し、状態の切り替わりの 1 フレームの関節の飛び（cm）を返す
function pops(smooth) {
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player; let t = 0, kp = null, prev = null; const out = [];
  const seq = [[{}, 60], [{ right: true }, 150], [{}, 30], [{ left: true }, 20], [{ right: true, jump: true }, 1], [{ right: true }, 70], [{}, 40], [{ down: true }, 20], [{}, 20]];
  const pts = (J) => [J.legF[1], J.legB[1], J.armF[1], J.armB[1], J.head];
  for (const [inp, n] of seq) for (let i = 0; i < n; i++) {
    step(g, inp); t += TICK; const T = knightPose(p, t); const P = smooth ? (kp = smoothPose(kp, T, TICK, p)) : T;
    const cur = { st: p.state, face: p.face, J: pts(knightJoints(P, p.face)) };
    if (prev && prev.st !== cur.st) { let m = 0; for (let k = 0; k < cur.J.length; k++) m = Math.max(m, Math.hypot(cur.J[k][0] * cur.face - prev.J[k][0] * prev.face, cur.J[k][1] - prev.J[k][1])); out.push({ tr: `${prev.st}→${cur.st}`, cm: m * U2M * 100 }); }
    prev = cur;
  }
  return out;
}

test('つなぎ: 補間ありなら状態の切り替わりで関節が 1 フレームに 10cm 以上飛ばない（2D・3D 共通の smoothPose。速さを引き継ぐばねなので動き出しがゆっくり）', () => {
  const raw = pops(false), sm = pops(true);
  assert.ok(Math.max(...raw.map((x) => x.cm)) > 40, '補間なしでは大きく飛ぶ（測り方の確認）');
  for (const x of sm) assert.ok(x.cm < 10, `${x.tr} ${x.cm.toFixed(1)}cm`);
});

test('四足: 牙獣の歩きは 後左→前左→後右→前右、突進は後ろ 2 本→前 2 本の順に脚が着き（進んだ距離で回る）、接地中の足先は床で止まり、駆け足で胴が上下して背がしなる', async () => {
  const { beastLegs, BEAST } = await import('../shared/anim.js');
  // 脚が床に着く（足先がいちばん前に出る）順を、前へ進みながら調べる
  const order = (st) => { const at = [null, null, null, null]; let prev = null;
    for (let x = 0.01; x < 8; x += 0.005) { const G = beastLegs({ st, face: 1 }, { walk: x * 2.2 });
      if (prev) G.forEach((l, i) => { if (at[i] == null && prev[i].load === 0 && l.load > 0) at[i] = x; }); prev = G; }
    return at.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]).map(([, i]) => ['後手前', '後奥', '前手前', '前奥'][i]); };
  const rot = (a) => { const k = a.indexOf('後手前'); return a.slice(k).concat(a.slice(0, k)); };
  assert.deepEqual(rot(order('walk')), ['後手前', '前手前', '後奥', '前奥']);
  assert.deepEqual(rot(order('charge')), ['後手前', '後奥', '前手前', '前奥']);
  for (const st of ['walk', 'charge']) for (const face of [1, -1]) {
    const G = st === 'charge' ? BEAST.gallop : BEAST.walk; let slide = 0, n = 0, bobs = [], pitches = [], prev = null, x0 = 3;
    for (let i = 0; i < 600; i++) { const x = x0 + face * i * 0.004, L = beastLegs({ st, face }, { walk: x * 2.2 });
      if (prev) for (let k = 0; k < 4; k++) if (L[k].h === 0 && prev.L[k].h === 0 && L[k].load > 0 && prev.L[k].load > 0) { slide = Math.max(slide, Math.abs((x + face * L[k].dx) - (prev.x + face * prev.L[k].dx))); n++; }
      bobs.push(L.bob); pitches.push(L.pitch); prev = { x, L }; }
    assert.ok(n > 100 && slide < 1e-9, `${st} ${face} 接地中の足先の滑り ${slide}`);
    const range = (a) => Math.max(...a) - Math.min(...a);
    if (st === 'charge') { assert.ok(range(bobs) > 0.05, `駆け足の胴の上下 ${range(bobs)}`); assert.ok(range(pitches) > 0.1, `背のしなり ${range(pitches)}`); }
    else assert.ok(range(bobs) < 0.03, '歩きの上下は小さい');
  }
  // 後ずさり（向きと逆に進む。待機中のうろつき）でも接地中の足先は床に止まる（脚が逆に回る）
  let back = 0, prev = null;
  for (let i = 0; i < 400; i++) { const x = 5 - i * 0.004, L = beastLegs({ st: 'walk', face: 1 }, { walk: x * 2.2 });
    if (prev) for (let k = 0; k < 4; k++) if (L[k].load > 0 && prev.L[k].load > 0) back = Math.max(back, Math.abs((x + L[k].dx) - (prev.x + prev.L[k].dx))); prev = { x, L }; }
  assert.ok(back < 1e-9, `後ずさりの滑り ${back}`);
});

test('足音: 走ると半歩ごとに 1 回、足が床に着くコマ（半歩の STEP_U）で鳴る', async () => {
  const { STRIDE, knightPose, knightJoints } = await import('../shared/anim.js');
  const { AUDIO_EVENTS, SFX } = await import('../shared/audio/sfx.js');
  assert.ok(SFX.step && SFX.stepArmor && AUDIO_EVENTS.step.by({ armor: true })[0] === 'stepArmor');
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player; let n = 0, t = 0; const at = [];
  for (let i = 0; i < 240; i++) { g.events.length = 0; step(g, { right: true }); t += TICK; if (g.events.some((e) => e.type === 'step')) { n++; at.push(i); }
    if (g.events.some((e) => e.type === 'step') && i > 30) { const J = knightJoints(knightPose(p, t), p.face); const lo = Math.min(J.legF[1][1], J.legB[1][1]); assert.ok(lo < 0.075, `足音のコマで足が着いている（${lo.toFixed(3)}）`); } }
  const sps = (at.length - 1) / ((at[at.length - 1] - at[0]) * TICK), want = 2 * Math.abs(p.vx) / STRIDE;
  assert.ok(Math.abs(sps - want) / want < 0.05, `1 秒 ${sps.toFixed(2)} 歩（歩幅からの値 ${want.toFixed(2)}）`);
  // 止まっていると鳴らない
  let quiet = 0; for (let i = 0; i < 60; i++) { g.events.length = 0; step(g, {}); if (i > 2 && g.events.some((e) => e.type === 'step')) quiet++; }
  assert.equal(quiet, 0);
});

test('走り: 走り続けている間、床に着いた足は 1 フレームに 1cm 以上滑らない（接地中の逆運動学）・床にめり込まない', async () => {
  const { knightPose, knightJoints, smoothPose, BONES } = await import('../shared/anim.js');
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player; let t = 0, kp = null, prev = null; const slides = [];
  for (let i = 0; i < 200; i++) { step(g, { right: true }); t += TICK; kp = smoothPose(kp, knightPose(p, t), TICK, p); const J = knightJoints(kp, p.face);
    const f = [[p.x + J.legF[1][0], J.legF[1][1]], [p.x + J.legB[1][0], J.legB[1][1]]];
    for (const [, y] of f) assert.ok(y > BONES.foot - 0.01, `めり込み ${((BONES.foot - y) * 104).toFixed(1)}cm`);
    if (prev && p.state === 'run' && p.st > 0.3) for (let k = 0; k < 2; k++) if (f[k][1] < BONES.foot + 0.005 && prev[k][1] < BONES.foot + 0.005) slides.push(Math.abs(f[k][0] - prev[k][0]) * U2M * 100);
    prev = f; }
  assert.ok(slides.length > 12, `接地のコマ ${slides.length}`);
  slides.sort((a, b) => a - b); assert.ok(slides[Math.floor(slides.length * 0.9)] < 1, `p90 ${slides[Math.floor(slides.length * 0.9)].toFixed(2)}cm`);
});

test('歩き: 二本足の雑魚（bipedLegs）は接地中の足が床で止まり（体が進んだぶん後ろへ下がる）、振り出しで足を上げる', async () => {
  const { bipedLegs } = await import('../shared/anim.js');
  for (const face of [1, -1]) for (const amp of [0.15, 0.2, 0.22]) {
    let prev = null, slides = 0, lifted = 0;
    for (let i = 0; i < 400; i++) { const x = 3 + face * i * 0.01, L = bipedLegs({ face }, { walk: x * 2.2 }, amp, 0.08);
      // 世界での足の位置 = 体の x ＋ 向き×前後の位置
      const w = L.map((l) => [x + face * l.u * amp, l.h]);
      if (prev) for (let k = 0; k < 2; k++) { if (w[k][1] === 0 && prev[k][1] === 0) { if (Math.abs(w[k][0] - prev[k][0]) > 1e-9) slides++; } else lifted++; }
      prev = w; }
    assert.equal(slides, 0, `向き ${face}・振れ幅 ${amp}: 接地中の足が動いた`); assert.ok(lifted > 300, '振り出しで足が上がる');
  }
});

test('ジャンプ着地: 着地の沈み込みは落ちてきた速さに比例する（小さな段差は浅く短く、高い所からは深く長く）', async () => {
  const { knightPose } = await import('../shared/anim.js');
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player, sink = (vy) => { p.y += 3; p.vy = vy; p.ground = false; p.state = 'fall'; let n = 0; while (!p.ground && n++ < 600) step(g, {}); const k = p.landK, d = p.landD, P = knightPose(p, 0); return { k, d, drop: knightPose({ ...p, landT: 0 }, 0).hipY - P.hipY }; };
  // 低い所から（ほぼ 0 の速さで 0.2u 落ちる）と、高い所から
  p.y += 0; const lo = (() => { p.y += 0.2 - 3; return sink(0); })(), hi = sink(-14);
  assert.ok(lo.k < hi.k && lo.d < hi.d, `強さ ${lo.k.toFixed(2)}→${hi.k.toFixed(2)}・長さ ${lo.d.toFixed(3)}→${hi.d.toFixed(3)}`);
  assert.ok(hi.drop > lo.drop * 2, `腰の沈み ${lo.drop.toFixed(3)} → ${hi.drop.toFixed(3)}`);
});

test('視線: 前方の高い所にいる敵へ首を上げ、低い所の敵へ下げる。後ろの敵・敵がいないときは見ない', async () => {
  const { knightPose } = await import('../shared/anim.js');
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player, run = (y, dx) => { g.enemies = [{ type: 'imp', x: p.x + dx * p.face, y: p.y + y, h: 0.8, st: 'fly', dead: false, vx: 0, vy: 0, t: 0, hp: 9 }]; for (let i = 0; i < 40; i++) { g.enemies[0].x = p.x + dx * p.face; g.enemies[0].y = p.y + y; step(g, {}); } return { look: p.look, head: knightPose(p, 0).head }; };
  const up = run(4, 3), down = run(-1.5, 3), behind = run(4, -3);
  assert.ok(up.look > 0.4 && up.head < -0.3, `上 ${up.look.toFixed(2)} ${up.head.toFixed(2)}`);
  assert.ok(down.look < -0.3 && down.head > 0.2, `下 ${down.look.toFixed(2)} ${down.head.toFixed(2)}`);
  assert.ok(p.lookK < 0.1, `後ろは見ない ${p.lookK.toFixed(2)}`);
});

test('足首: 走りで前の脚はかかとから着き（つま先が上）、接地中は床に平ら、蹴り出しでかかとが上がる。半周期の端で角度が飛ばない', async () => {
  const { knightPose, STRIDE, STEP_U } = await import('../shared/anim.js');
  const p = { state: 'run', ground: true, armor: true, face: 1, vx: 4, vy: 0, walkPhase: 0, throwT: 0, landT: 0, turnT: 0, inv: 0, x: 0, y: 0, st: 5 };
  const at = (v) => { p.walkPhase = STRIDE * 3 + v * STRIDE / 2; return knightPose(p, 0); };
  assert.ok(at(STEP_U - 0.02).ankF < -0.2, '着く直前はつま先が上');
  assert.ok(Math.abs(at(0.3).ankF) < 0.01, '接地中は平ら');
  assert.ok(at(0.6).ankF > 0.25 && at(0.66).ankF > 0.5, '蹴り出しでかかとが上がる');
  for (let i = 0; i <= 200; i++) { const { knightJoints } = await import('../shared/anim.js'); const P = at(i / 100), J = knightJoints(P, 1); for (const [L, A] of [['legF', 'ankF'], ['legB', 'ankB']]) assert.ok(J[L][1][1] - 0.2 * Math.sin(P[A]) > 0.06 - 1e-6, 'つま先が床より下に入らない'); }
  let prev = at(0); for (let i = 1; i <= 400; i++) { const P = at(i / 200); assert.ok(Math.abs(P.ankF - prev.ankF) < 0.12 && Math.abs(P.ankB - prev.ankB) < 0.12, `飛び ${i / 200}`); prev = P; }
});

test('口目: 騎士は不規則な間隔（平均 2〜6 秒）で 0.1〜0.2 秒まばたきする。痛み・勝ちの顔ではしない', async () => {
  const { blinkK, knightPose } = await import('../shared/anim.js');
  const starts = []; let was = false, closedT = 0;
  for (let t = 0; t < 600; t += 1 / 120) { const c = blinkK(t) > 0.5; if (c) closedT += 1 / 120; if (c && !was) starts.push(t); was = c; }
  const gaps = starts.slice(1).map((t, i) => t - starts[i]), mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const sd = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length);
  assert.ok(mean > 2 && mean < 6, `平均の間隔 ${mean.toFixed(2)} 秒`); assert.ok(sd > 0.8, `間隔のばらつき ${sd.toFixed(2)} 秒（規則的でない）`);
  const per = closedT / starts.length; assert.ok(per > 0.04 && per < 0.2, `閉じている長さ ${per.toFixed(3)} 秒`);
  const t0 = starts[3] + 0.06, base = { state: 'idle', armor: false, armorT: 0, throwT: 0, face: 1 };
  assert.ok(knightPose(base, t0).blink > 0.5); assert.equal(knightPose({ ...base, state: 'hurt' }, t0).blink, 0);
});
test('ジャンプ着地: 着地の沈み込みの間、床に着いた足は床の高さに残る（めり込まない・浮かない。宙の足は膝をたたむ）', () => {
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player; let worst = 0, n = 0;
  for (const [inp, vy] of [[{}, -14], [{}, 0], [{ right: true }, -14]]) {
    p.y += 3; p.vy = vy; p.ground = false; p.state = 'fall'; let k = 0;
    while (!p.ground && k++ < 600) step(g, inp);
    while (p.landT > 0 && k++ < 700) {
      const J = knightJoints(knightPose(p, 0), 1), low = Math.min(J.legF[1][1], J.legB[1][1]) * U2M * 100;
      const d = low - 0.06 * U2M * 100; worst = Math.max(worst, inp.right ? -d : Math.abs(d)); n++; step(g, inp); // 走りながらの着地は宙の半歩がありうるので、めり込みだけを見る
    }
  }
  assert.ok(n > 10, `着地のコマ ${n}`);
  assert.ok(worst < 0.5, `床からのずれ ${worst.toFixed(2)}cm`);
});
test('待機: 呼吸の周期と見回しの間隔がばらつき（規則的に繰り返さない）、足は床の同じ場所から動かない', async () => {
  const { idleMotion } = await import('../shared/anim.js');
  let prev = null, last = null, inLook = false; const per = [], looks = [];
  for (let t = 0; t < 600; t += 1 / 120) {
    const I = idleMotion(t); if (prev != null && prev < 0 && I.br >= 0) { if (last != null) per.push(t - last); last = t; } prev = I.br;
    if (!inLook && Math.abs(I.look) > 0.05) { looks.push(t); inLook = true; } if (inLook && I.look === 0) inLook = false;
  }
  const sd = (a) => { const m = a.reduce((x, y) => x + y) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
  const gaps = looks.slice(1).map((t, i) => t - looks[i]);
  assert.ok(sd(per) > 0.15 && Math.min(...per) > 2 && Math.max(...per) < 4, `呼吸の周期のばらつき ${sd(per).toFixed(2)} 秒`);
  assert.ok(gaps.length > 30 && sd(gaps) > 2, `見回しの間隔のばらつき ${sd(gaps).toFixed(2)} 秒（${gaps.length} 回）`);
  for (const armor of [true, false]) {
    let lo = 1e9, hi = -1e9, x0 = 1e9, x1 = -1e9;
    for (let t = 0; t < 60; t += 1 / 30) { const J = knightJoints(knightPose({ state: 'idle', armor, face: 1, throwT: 0, landT: 0, turnT: 0 }, t), 1); for (const L of ['legF', 'legB']) { const f = J[L][1]; lo = Math.min(lo, f[1]); hi = Math.max(hi, f[1]); if (L === 'legF') { x0 = Math.min(x0, f[0]); x1 = Math.max(x1, f[0]); } } }
    assert.ok((hi - lo) * U2M * 100 < 0.3 && (x1 - x0) * U2M * 100 < 0.3, `足の上下 ${((hi - lo) * U2M * 100).toFixed(2)}cm・前後 ${((x1 - x0) * U2M * 100).toFixed(2)}cm`);
  }
});
test('接触: 描く前の補間をかけても（2D・3D の実際の描き方）、走り出しを含めて床に着いた足は滑らない（p90 3cm 未満）', () => {
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player; let t = 0, kp = null, prev = null; const slides = [];
  const seq = [[{}, 60], [{ right: true }, 150], [{}, 30], [{ left: true }, 20], [{ right: true, jump: true }, 1], [{ right: true }, 70], [{}, 40], [{ right: true }, 60]];
  for (const [inp, n] of seq) for (let i = 0; i < n; i++) {
    step(g, inp); t += TICK; kp = smoothPose(kp, knightPose(p, t), TICK, p); const J = knightJoints(kp, p.face);
    const cur = { st: p.state, y: p.y, fF: [p.x + J.legF[1][0], p.y + J.legF[1][1]], fB: [p.x + J.legB[1][0], p.y + J.legB[1][1]] };
    if (prev && prev.st === 'run' && cur.st === 'run') {
      const lo = (r) => (r.fF[1] < r.fB[1] ? 'fF' : 'fB'), k = lo(cur);
      if (lo(prev) === k && prev[k][1] - prev.y - 0.06 < 0.03 && cur[k][1] - cur.y - 0.06 < 0.03) slides.push(Math.abs(cur[k][0] - prev[k][0]) * U2M * 100);
    }
    prev = cur;
  }
  slides.sort((a, b) => a - b);
  assert.ok(slides.length > 30, `接地のコマ ${slides.length}`);
  assert.ok(slides[Math.floor(slides.length * 0.9)] < 3, `滑り p90 ${slides[Math.floor(slides.length * 0.9)].toFixed(1)}cm`);
});
test('反応と重さ: 走り出しは体を前へ倒して踏み込み、急に止まると後ろへ反って踏ん張る（2D・3D 共通の knightPose）。止まる間も足は床から動かない', () => {
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player; let t = 0; const rec = [];
  for (const [inp, n] of [[{}, 30], [{ right: true }, 60], [{}, 30]]) for (let i = 0; i < n; i++) { step(g, inp); t += TICK; const P = knightPose(p, t), J = knightJoints(P, 1); rec.push({ st: p.state, s: p.st, lean: P.lean, f: [J.legF[1], J.legB[1]] }); }
  const startLean = Math.max(...rec.filter((r) => r.st === 'run' && r.s < 0.08).map((r) => r.lean));
  const runLean = Math.max(...rec.filter((r) => r.st === 'run' && r.s > 0.5).map((r) => r.lean));
  const skid = rec.filter((r) => r.st === 'idle' && r.s < 0.25 && rec.indexOf(r) > 40);
  assert.ok(startLean > runLean + 0.15, `走り出しの前傾 ${startLean.toFixed(2)}（走り ${runLean.toFixed(2)}）`);
  assert.ok(Math.min(...skid.map((r) => r.lean)) < -0.2, `止まりの後傾 ${Math.min(...skid.map((r) => r.lean)).toFixed(2)}`);
  for (const r of skid) for (const f of r.f) assert.ok(Math.abs(f[1] - 0.06) < 0.003, `止まる間の足の高さ ${(f[1] * 104).toFixed(1)}cm`);
});

test('大きさ速さ: 二本足の雑魚の歩幅は体の大きさと速さの相似則（λ=2.3L(v²/gL)^0.3）に合い、大きい鉄塊鬼ほどゆっくり大股', async () => {
  const { BIPED, natStride, bipedLegs, REAL_G } = await import('../shared/anim.js');
  const { ENEMIES } = await import('../shared/config.js');
  const cad = {};
  for (const [type, b] of Object.entries(BIPED)) {
    const v = ENEMIES[type].speed, want = natStride(v, b.L);
    // 実際に描く足の動きから 1 周期の歩幅を測る（接地中の足が 1 周期で進む距離）
    let lastU = null, x0 = null, stride = null;
    for (let i = 0; i < 4000; i++) { const x = i * 0.001, u = bipedLegs({ face: 1 }, { walk: x * 2.2 }, b.amp, b.lift)[0].u;
      if (lastU !== null && lastU > 0 && u <= 0) { if (x0 === null) x0 = x; else { stride = x - x0; break; } } lastU = u; }
    assert.ok(Math.abs(stride / want - 1) < 0.03, `${type} 歩幅 ${stride} / 相似則 ${want}`);
    const fr = v * v / (REAL_G * b.L); assert.ok(fr > 0.05 && fr < 0.5, `${type} は歩き（フルード数 ${fr}）`);
    assert.ok(stride / b.L > 1.0 && stride / b.L < 2.2, `${type} 歩幅/脚 ${stride / b.L}`);
    cad[type] = v / stride;
  }
  assert.ok(cad.brute < cad.ghoul && cad.brute < cad.skeleton, `鉄塊鬼の 1 秒の歩数が一番少ない ${JSON.stringify(cad)}`);
  assert.ok(cad.brute < 1.0, `鉄塊鬼は 1 秒 1 周期未満 ${cad.brute}`);
});

test('物とのやりとり: 壁へ走ると壁を押す形になり（手の平は壁、足は床、後ろ足で踏ん張る）、離すと戻る', async () => {
  const { knightPose, knightJoints, smoothPose, BONES } = await import('../shared/anim.js');
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player; let t = 0, kp = null, first = -1;
  let hit = -1;
  for (let i = 0; i < 120; i++) { step(g, { left: true }); t += TICK; kp = smoothPose(kp, knightPose(p, t), TICK, p); if (hit < 0 && p.hitWall) hit = i; if (first < 0 && p.pushK >= 1) first = i; }
  assert.equal(p.hitWall, -1); assert.ok(hit >= 0 && first >= 0 && (first - hit) * TICK < 0.3, `壁に当たってから押す形まで ${(first - hit) * TICK} 秒`);
  const wallX = p.w / 2;
  for (let i = 0; i < 60; i++) { step(g, { left: true }); t += TICK; kp = smoothPose(kp, knightPose(p, t), TICK, p); const J = knightJoints(kp, 1);
    for (const h of [J.armF[1], J.armB[1]]) assert.ok(h[0] > wallX - 0.01 && h[0] < wallX + 0.06, `手の平が壁に ${h[0]}`);
    for (const f of [J.legF[1], J.legB[1]]) assert.ok(Math.abs(f[1] - BONES.foot) < 0.005, `足が床に ${f[1]}`);
    assert.ok(J.legB[1][0] < -0.25, '後ろ足を後ろへ伸ばして踏ん張る'); assert.ok(kp.lean > 0.2, '体を前へ倒す');
  }
  for (let i = 0; i < 20; i++) step(g, {}); assert.equal(p.pushK, 0, '離すと戻る');
});

test('足音タイミング: 二本足の雑魚の足音（eStep）は描く足が床に着く瞬間に鳴り、1 秒の歩数は速さ÷半歩、遠い・歩いていない者は鳴らさない', async () => {
  const { BIPED, bipedLegs, enemyAnim } = await import('../shared/anim.js');
  const { enemyStep } = await import('../shared/core.js');
  const { ENEMIES } = await import('../shared/config.js');
  for (const kind of Object.keys(BIPED)) for (const face of [1, -1]) {
    const g = { events: [], player: { x: 0 }, view: null }, e = { type: kind, x: -3 * face, y: 0, face, phase: 1.3, st: 'walk', ground: true }, bp = BIPED[kind], v = ENEMIES[kind].speed;
    let n = 0;
    for (let i = 0; i < 180; i++) { e.x += face * v * TICK; g.events = []; enemyStep(g, e);
      if (g.events.length) { n++; const L = bipedLegs(e, enemyAnim(e, 0), bp.amp, bp.lift); assert.ok(L.some((l) => l.h === 0 && l.u > 1 - 4 * v * TICK / (4 * bp.amp) - 1e-9), `${kind} ${face} 足が着く瞬間`); } }
    const want = 3 * v / (2 * bp.amp); assert.ok(Math.abs(n - want) <= 1.5, `${kind} 3 秒の歩数 ${n} / ${want.toFixed(1)}`);
    e.st = 'windup'; g.events = []; for (let i = 0; i < 60; i++) { e.x += face * v * TICK; enemyStep(g, e); } assert.equal(g.events.length, 0, '歩いていないと鳴らない');
    e.st = 'walk'; e.x = 40; g.events = []; for (let i = 0; i < 60; i++) { e.x += face * v * TICK; enemyStep(g, e); } assert.equal(g.events.length, 0, '遠いと鳴らない');
  }
  const { AUDIO_EVENTS, SFX } = await import('../shared/audio/sfx.js');
  for (const kind of Object.keys(BIPED)) { const s = AUDIO_EVENTS.eStep.by({ kind }); assert.ok(s.every((k) => SFX[k]), `${kind} の足音がある`); }
});

test('足音タイミング（牙獣）: 牙獣の足音は描く脚が床に着く瞬間に鳴る（うろつきは 4 本・前進も後ずさりも、駆け足は対の先の脚）', async () => {
  const { BEAST, BEAST_GAIT, BEAST_STEP, beastLegs, enemyAnim } = await import('../shared/anim.js');
  const { enemyStep } = await import('../shared/core.js');
  const { ENEMIES } = await import('../shared/config.js');
  for (const [st, v] of [['idle', 0.8], ['idle', -0.8], ['charge', ENEMIES.beast.speed]]) for (const face of [1, -1]) {
    const gait = st === 'charge' ? 'gallop' : 'walk', G = BEAST[gait];
    const g = { events: [], player: { x: 0 }, view: null }, e = { type: 'beast', x: -2 * face * Math.sign(v), y: 0, face, phase: 0.7, st, ground: true };
    let n = 0, prev = beastLegs(e, enemyAnim(e, 0));
    enemyStep(g, e);
    for (let i = 0; i < 240; i++) { e.x += face * v * TICK; g.player.x = e.x + 1; g.events = []; enemyStep(g, e); const L = beastLegs(e, enemyAnim(e, 0));
      for (const ev of g.events) { n++; assert.equal(ev.kind, 'beast'); assert.equal(ev.gait, gait);
        assert.ok(BEAST_STEP[gait].includes(ev.leg), '鳴らす脚'); assert.ok(L[ev.leg].h === 0 && prev[ev.leg].h > 0, `${st} ${v} ${face}: 脚 ${ev.leg} が宙→床に着いた瞬間`); }
      const landed = BEAST_STEP[gait].filter((j) => L[j].h === 0 && prev[j].h > 0); assert.equal(g.events.length, Math.min(1, landed.length), '着いたのに鳴らない脚がない');
      prev = L; }
    const want = 4 * Math.abs(v) / G.stride * BEAST_STEP[gait].length; assert.ok(Math.abs(n - want) <= 1.5, `${st} ${v} 4 秒の足音 ${n} / ${want.toFixed(1)}`);
  }
  const g = { events: [], player: { x: 0 }, view: null }, e = { type: 'beast', x: 40, y: 0, face: 1, phase: 0, st: 'charge', ground: true };
  for (let i = 0; i < 60; i++) { e.x += 9 * TICK; enemyStep(g, e); } assert.equal(g.events.length, 0, '遠いと鳴らない');
  const { AUDIO_EVENTS, SFX } = await import('../shared/audio/sfx.js');
  for (const gait of ['walk', 'gallop']) { const s = AUDIO_EVENTS.eStep.by({ kind: 'beast', gait }); assert.ok(s.length && s.every((k) => SFX[k]), `${gait} の足音がある`); }
});

test('アニメ原則: 踏み切りの直後は後ろの脚を伸ばしきり・前の膝を引き上げ・腕を振り上げ（伸び）、その後に空中の形（縮み）へ移る', async () => {
  const { knightPose, knightJoints, smoothPose, jumpKick, BONES } = await import('../shared/anim.js');
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player; let t = 0, kp = null; const rec = [];
  for (let i = 0; i < 40; i++) { step(g, { right: true }); t += TICK; kp = smoothPose(kp, knightPose(p, t), TICK, p); }
  const floor = p.y;
  for (let i = 0; i < 30; i++) { step(g, { right: true, jump: i === 0 }); t += TICK; kp = smoothPose(kp, knightPose(p, t), TICK, p);
    const J = knightJoints(kp, 1); rec.push({ st: p.st, k: jumpKick(p), kneeB: kp.legB[1], thighF: kp.legF[0], hand: J.armF[1][1] - J.sh[1], toe: p.y + J.legB[1][1] - 0.2 * Math.sin(Math.max(0, kp.ankB)), y: p.y }); }
  assert.equal(rec[0].k, 1, '跳んだ直後は蹴り');
  const at = (s) => rec.reduce((a, b) => (Math.abs(b.st - s) < Math.abs(a.st - s) ? b : a));
  const top = at(0.11), air = at(0.4);
  assert.ok(top.kneeB < 0.25, `後ろの膝が伸びる ${top.kneeB.toFixed(2)}`); assert.ok(top.thighF > 1.0, `前の腿が上がる ${top.thighF.toFixed(2)}`); assert.ok(top.hand > 0.1, `手が肩より上 ${top.hand.toFixed(2)}`);
  assert.equal(air.k, 0); assert.ok(air.kneeB > 0.6, `空中では後ろの膝を曲げる ${air.kneeB.toFixed(2)}`); assert.ok(air.hand < top.hand - 0.2, '腕は下りる');
  for (const r of rec) assert.ok(r.toe > floor - 0.01, `つま先が床より下に入らない ${(r.toe - floor).toFixed(3)}`);
});

test('歩き: 二本足の雑魚の足はかかとから着き（つま先が上）、平らになり、かかとを上げてつま先で蹴り出す（つま先は床に残る・角度はなめらか）', async () => {
  const { bipedLegs, footPts, BIPED } = await import('../shared/anim.js');
  for (const kind of Object.keys(BIPED)) { const bp = BIPED[kind]; let prev = null, jump = 0; const seen = { strike: 0, flat: 0, push: 0 };
    for (let i = 0; i < 2000; i++) { const x = i * 0.002, L = bipedLegs({ face: 1 }, { walk: x * 2.2 }, bp.amp, bp.lift)[0];
      if (prev) jump = Math.max(jump, Math.abs(L.roll - prev.roll)); prev = L;
      if (L.h === 0 && L.u > 0.85) { assert.ok(L.roll < -0.2, `${kind} 着いた瞬間はかかと（つま先が上） ${L.roll}`); seen.strike++; }
      if (L.h === 0 && Math.abs(L.u) < 0.3) { assert.equal(L.roll, 0, '接地のまん中は平ら'); seen.flat++; }
      if (L.h === 0 && L.u < -0.85) { assert.ok(L.roll > 0.3, `${kind} 蹴り出しはかかとが上がる ${L.roll}`); seen.push++;
        const [, toe] = footPts(0, 0, L, 0.12); assert.ok(Math.abs(toe[1]) < 1e-9, `つま先は床に残る ${toe[1]}`); } }
    assert.ok(seen.strike && seen.flat && seen.push); assert.ok(jump < 0.06, `${kind} 角度の飛び ${jump}`);
  }
});

test('方向転換: 走りながら切り返すと、後ろ（前の向き）の床に突っ張った脚で蹴り返し（足は床に止まる）、体を新しい向きへ倒して前の膝を引き上げる。立ち止まってからの向き変えは出ない', async () => {
  const { REV_T } = await import('../shared/anim.js');
  const run = (pre) => {
    const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
    const p = g.player; let t = 0, kp = null; const rec = [];
    for (const [inp, n] of [[{}, 20], [{ right: true }, 60], ...pre, [{ left: true }, 20]]) for (let i = 0; i < n; i++) {
      step(g, inp); t += TICK; kp = smoothPose(kp, knightPose(p, t), TICK, p); const J = knightJoints(kp, p.face);
      if (inp.left) { const a = kp.ankB || 0, ax = p.x + J.legB[1][0], ay = J.legB[1][1]; rec.push({ revT: p.revT, lean: kp.lean, x: p.x, fB: [ax, Math.min(ay, ay - 0.2 * Math.sin(a))], fF: J.legF[1][1] }); } // 床はつま先の高さで見る（かかとが上がってもつま先は床）。前後は足首
    }
    return rec;
  };
  const r = run([]), b = r.filter((x) => x.revT > REV_T * 0.5);
  assert.ok(r[0].revT > 0, '走りからの切り返しで出る');
  assert.ok(Math.max(...b.map((x) => x.lean)) > 0.33 && Math.min(...b.map((x) => x.lean)) > 0.25, `新しい向きへの前傾 ${b.map((x) => x.lean.toFixed(2))}`);
  assert.ok(Math.min(...b.map((x) => x.fF)) > 0.15, `前の膝の引き上げ（足の高さ）${(Math.min(...b.map((x) => x.fF)) * 104).toFixed(0)}cm`);
  const pl = r.filter((x) => x.fB[1] < 0.07);
  assert.ok(pl.length >= 3 && (pl[0].fB[0] - pl[0].x) * -1 < -0.05, `蹴る足は体の後ろの床（${pl.length} コマ）`);
  for (let i = 1; i < pl.length; i++) assert.ok(Math.abs(pl[i].fB[0] - pl[0].fB[0]) < 0.03, `蹴る足が床で滑る ${((pl[i].fB[0] - pl[0].fB[0]) * 104).toFixed(1)}cm`);
  assert.equal(run([[{}, 30]])[0].revT, 0, '止まってからの向き変えでは出ない');
});

test('反応と重さ（滑り）: 全速から急に止まる・切り返すと 1 回だけ skid（流れていた向き付き）が出て、擦れる音が鳴る。歩き出し・跳ぶ瞬間・走り続けでは出ない', async () => {
  const { AUDIO_EVENTS, SFX } = await import('../shared/audio/sfx.js');
  assert.ok(SFX.skid && AUDIO_EVENTS.skid.sfx[0] === 'skid');
  const run = (seq) => {
    const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
    const out = []; for (const [inp, n] of seq) for (let i = 0; i < n; i++) { step(g, inp); for (const e of g.events) if (e.type === 'skid') out.push(e); }
    return out;
  };
  const stop = run([[{}, 10], [{ right: true }, 40], [{}, 30]]);
  assert.equal(stop.length, 1, `止まり ${stop.length}`); assert.equal(stop[0].kind, 'stop'); assert.equal(stop[0].dir, 1);
  const rev = run([[{}, 10], [{ right: true }, 40], [{ left: true }, 30]]);
  assert.equal(rev.length, 1); assert.equal(rev[0].kind, 'rev'); assert.equal(rev[0].dir, 1);
  assert.equal(run([[{}, 10], [{ right: true }, 60]]).length, 0, '走り続け');
  assert.equal(run([[{}, 10], [{ right: true }, 40], [{ right: true, jump: true }, 1], [{ right: true }, 60]]).length, 0, '跳んで着地して走り続け');
});

test('反応と重さ（重い敵）: 鉄塊鬼が近くを歩くと一歩ごとに床がわずかに揺れ（shake 0.07）、遠いときは揺れない', async () => {
  const { enemyStep } = await import('../shared/core.js');
  const count = (dx) => {
    const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
    const p = g.player, e = { type: 'brute', x: p.x + dx, y: p.y, face: -1, st: 'walk', ground: true, phase: 0, dead: false };
    let n = 0; for (let i = 0; i < 240; i++) { e.x -= 1.0 * TICK; g.fx = []; enemyStep(g, e); n += g.fx.filter((f) => f.kind === 'shake' && f.t < 0.1).length; }
    return n;
  };
  const near = count(3), far = count(30);
  assert.ok(near >= 3, `近くの揺れ ${near}`); assert.equal(far, 0, `遠くの揺れ ${far}`);
});

test('アニメ原則（揺り戻し）: 着地は沈んで戻った後、少し伸びて（頭が上を向き腕が跳ね上がる）から落ち着く。揺り戻しの間も足は床に残る', async () => {
  const { knightStretch, landEnv } = await import('../shared/anim.js');
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player; p.y += 3; p.vy = -10; p.ground = false; p.state = 'fall'; let n = 0;
  while (!p.ground && n++ < 600) step(g, {});
  const rec = []; while (p.landT > 0 && n++ < 800) { const P = knightPose(p, 0), J = knightJoints(P, 1); rec.push({ e: landEnv(p), s: knightStretch(p), head: P.head, arm: P.armF[1], f: Math.min(J.legF[1][1], J.legB[1][1]) }); step(g, {}); }
  const base = knightPose({ ...p, landT: 0 }, 0), first = rec[0], over = rec.reduce((a, b) => (b.s > a.s ? b : a));
  assert.ok(first.s < 0.9 && first.e === 1, `着地の瞬間はつぶれる ${first.s.toFixed(3)}`);
  assert.ok(over.s > 1.02 && over.s < 1.06, `揺り戻しで少し伸びる ${over.s.toFixed(3)}`);
  assert.ok(rec.indexOf(over) > rec.length * 0.6, '伸びは沈みの後');
  assert.ok(over.head < base.head - 0.05 && over.arm < base.armF[1] - 0.08, `頭 ${over.head.toFixed(2)}・腕 ${over.arm.toFixed(2)}`);
  for (const r of rec) assert.ok(Math.abs(r.f - 0.06) < 0.005, `足の高さ ${(r.f * 104).toFixed(1)}cm`);
  assert.ok(Math.abs(rec[rec.length - 1].e) < 0.1, '最後は落ち着く');
});

test('待機（仕草）: 3.5 秒より長く立っていると、マントを払う・首を回す・籠手を確かめるの 3 種をときどき交えて（足は床のまま）、敵を見ている間と鎧なしではしない（鎧なしは別の仕草）', async () => {
  const { idleFidget } = await import('../shared/anim.js');
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player, kinds = new Set(); let on = 0, n = 0, t = 0;
  for (let i = 0; i < 60 * 40; i++) {
    step(g, {}); t += TICK; const F = idleFidget(p); n++;
    if (F) { on++; kinds.add(F.kind); const J = knightJoints(knightPose(p, t), 1); for (const f of [J.legF[1], J.legB[1]]) assert.ok(Math.abs(f[1] - 0.06) < 0.003, `${F.kind} の足 ${(f[1] * 104).toFixed(1)}cm`); }
    if (i === 60 * 3) assert.equal(on, 0, '立ってすぐはしない');
  }
  assert.equal(kinds.size, 3, [...kinds].join(','));
  assert.ok(on / n > 0.12 && on / n < 0.35, `仕草の割合 ${(on / n * 100).toFixed(0)}%`);
  const P0 = knightPose({ ...p, st: 3.6 + 0.7 }, 0), F0 = idleFidget({ ...p, st: 3.6 + 0.7 });
  assert.ok(F0 && P0.fidget === F0.kind, '仕草がポーズに出る');
  assert.equal(idleFidget({ ...p, st: 4.3, lookK: 1 }), null, '敵を見ている間はしない');
  assert.ok(!['cape', 'neck', 'gaunt'].includes(idleFidget({ ...p, st: 4.3, armor: false })?.kind), '鎧なしでは鎧の仕草をしない');
});

test('足首つま先（宙）: 上がる間はつま先が下がり、落ちるほどつま先を上げてかかとから受ける用意をし、着地の間は床に平ら（つま先が床に入らない）', async () => {
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player; for (let i = 0; i < 20; i++) step(g, {});
  step(g, { jump: true }); const rec = [];
  for (let i = 0; i < 120; i++) { step(g, { jump: i < 20 }); const P = knightPose(p, 0); rec.push({ st: p.state, vy: p.vy, f: P.ankF, b: P.ankB, land: p.landT > 0, P }); if (p.ground && p.landT <= 0) break; }
  const upR = rec.filter((r) => r.st === 'jump' && !r.P.kick), fast = rec.filter((r) => r.st === 'fall' && r.vy < -7);
  assert.ok(upR.length && upR.every((r) => r.f > 0.3 && r.b > 0.45), `上がる間 ${upR.map((r) => r.f.toFixed(2))}`);
  assert.ok(fast.length && fast.every((r) => r.f < 0.05), `速く落ちる間 ${fast.map((r) => r.f.toFixed(2))}`);
  const fl = rec.filter((r) => r.st === 'fall'); for (let i = 1; i < fl.length; i++) assert.ok(fl[i].f <= fl[i - 1].f + 1e-9, '落ちるほどつま先が上がる');
  for (const r of rec.filter((r) => r.land)) { const J = knightJoints(r.P, 1); for (const [k, a] of [['legF', r.P.ankF], ['legB', r.P.ankB]]) { const toe = J[k][1][1] - 0.2 * Math.sin(Math.max(0, a)); assert.ok(toe > 0.055, `着地のつま先 ${(toe * 104).toFixed(1)}cm`); } }
});

test('口目（口の開き）: 投げの気合・踏み切りの掛け声・痛みの叫び・あわて・勝ちの笑いで口が開き、ふだんは閉じる。素顔のドット絵・ベクター・3D が開きに合わせて描く', async () => {
  const { mouthK } = await import('../shared/anim.js');
  const base = { state: 'idle', st: 1, armor: true, armorT: 0 };
  assert.equal(mouthK(base, -1, 0), 0, 'ふだんは閉じる');
  const th = [0, 0.03, 0.1, 0.2].map((te) => mouthK(base, te, 0));
  assert.ok(th[1] > 0.8 && th[0] < th[1] && th[2] < th[1] && th[3] === 0, `投げ ${th.map((v) => v.toFixed(2))}`);
  assert.ok(mouthK({ ...base, state: 'hurt', st: 0 }, -1, 0) === 1 && mouthK({ ...base, state: 'hurt', st: 0.5 }, -1, 0) < 0.4, '痛みの叫びは引く');
  const pan = [0, 0.03, 0.06, 0.09].map((t) => mouthK({ ...base, armor: false, armorT: 1 }, -1, t)); assert.ok(Math.max(...pan) - Math.min(...pan) > 0.2, 'あわては歯が鳴る');
  assert.ok(mouthK({ ...base, state: 'jump', st: 0.02, prev: 'idle', vy: 8 }, -1, 0) > 0.5, '踏み切りの掛け声');
  assert.ok(mouthK({ ...base, winT: 0.5 }, -1, 0.3) >= 0.5, '勝ちの笑い');
  const P = knightPose({ ...base, state: 'hurt', st: 0, armor: false, face: 1, x: 0, y: 0, vx: 0, vy: 0, walkPhase: 0, throwT: 0, landT: 0, turnT: 0 }, 0);
  assert.equal(P.mouth, 1, 'knightPose が P.mouth を返す');
});

test('口目（兜の気合）: 口の見えない兜でも、投げの気合・叫びの間は面頬の息穴から白い息が前へ出て、のぞき穴の光が強まる。ふだんは出ない', async () => {
  const { visorBreath, KIAI } = await import('../shared/anim.js');
  const base = { state: 'idle', st: 1, armor: true, armorT: 0, face: 1, x: 0, y: 0, vx: 0, vy: 0, walkPhase: 0, throwT: 0, landT: 0, turnT: 0 };
  assert.equal(visorBreath(knightPose(base, 0)), null, 'ふだんは息が出ない');
  const { mouthK } = await import('../shared/anim.js');
  const seq = [0.03, 0.08, 0.13].map((te) => visorBreath({ mouth: mouthK(base, te, 0) }));
  assert.ok(seq[0] && seq[0].k > 0.95 && seq[0].glow > 1.7, `振り抜きで息が強く出る k=${seq[0]?.k}`);
  assert.ok(seq[1] && seq[1].k < seq[0].k && seq[1].puffs[2].x > seq[0].puffs[2].x && seq[1].puffs[0].a < seq[0].puffs[0].a, '口が閉じていくほど息は前へ広がって薄れる');
  assert.ok(seq[0].puffs.every((f, i) => f.x > KIAI.x && (i === 0 || f.x > seq[0].puffs[i - 1].x)), '息は息穴より前へ並ぶ');
  assert.ok(visorBreath({ mouth: mouthK({ ...base, state: 'hurt', st: 0 }, -1, 0) }), '痛みの叫びでも出る');
  const P = knightPose({ ...base, throwT: 0 }, 0); assert.equal(visorBreath(P), null);
});

test('視線（振り向き）: 前に見る相手がいないとき、後ろ 4u 以内の敵へ肩越しに振り向き（0.13 秒ほどで裏返る）、離れると戻る。宙では振り向かない', async () => {
  const g = createGame({ stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player; g.enemies = []; for (let i = 0; i < 10; i++) step(g, {});
  const foe = { type: 'ghoul', x: p.x - 2.5 * p.face, y: p.y, w: 0.7, h: 1.5, st: 'idle', hp: 99, dead: false, face: 1, t: 0, phase: 0, vx: 0, vy: 0 };
  g.enemies = [foe]; let n = 0; while ((p.lookBack || 0) < 0.99 && n < 60) { foe.x = p.x - 2.5 * p.face; foe.st = 'idle'; p.inv = 9; step(g, {}); n++; }
  assert.ok(n <= 10, `振り向くまで ${n} コマ`);
  const P = knightPose(p, 0); assert.ok(P.lookBack > 0.99, 'ポーズに出る');
  g.enemies = []; n = 0; while (p.lookBack > 0 && n < 60) { step(g, {}); n++; } assert.ok(n <= 10, `戻るまで ${n} コマ`);
  const front = { ...foe, x: p.x + 2 * p.face }; g.enemies = [front, { ...foe, x: p.x - 2 * p.face }]; for (let i = 0; i < 20; i++) { p.inv = 9; front.x = p.x + 2 * p.face; step(g, {}); }
  assert.ok((p.lookBack || 0) < 0.01, '前に相手がいれば前を見る');
});

test('低スペック: 画面が 30・20・15・144fps でも騎士の描く形は 60fps と同じ（補間は 1 歩ごとの PoseTrack・位置と同じ alpha で間を取る）。前の描き方（フレームごとの補間）では 20fps で 20cm 以上ずれていた', async () => {
  const { PoseTrack } = await import('../shared/anim.js');
  const seq = [[{}, 60], [{ right: true }, 150], [{}, 30], [{ left: true }, 20], [{ right: true, jump: true }, 1], [{ right: true }, 70], [{}, 40], [{ down: true }, 20], [{}, 20], [{ right: true }, 60]];
  const inputs = []; for (const [inp, n] of seq) for (let i = 0; i < n; i++) inputs.push(inp);
  // app.js の frame と同じ: 経過時間を貯め、TICK ごとに step → tick。描くときは alpha = 残り / TICK
  function play(fps, old) {
    const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
    const p = g.player, tr = new PoseTrack(TICK), out = []; let acc = 0, k = 0, kp = null, time = 0; const dt = 1 / fps;
    for (let f = 0; k < inputs.length; f++) {
      acc += dt; time += dt; while (acc >= TICK - 1e-9 && k < inputs.length) { step(g, inputs[k++]); tr.tick(p); acc -= TICK; }
      if (!k) continue;
      const a = Math.max(0, acc) / TICK, P = old ? (kp = smoothPose(kp, knightPose(p, time), Math.min(0.05, dt), p)) : tr.pose(a), J = knightJoints(P, p.face);
      const x = p.px + (p.x - p.px) * a, y = p.py + (p.y - p.py) * a;
      out.push({ s: (k - 1 + a) * TICK, st: p.state, pts: [J.legF[1], J.legB[1], J.armF[1], J.armB[1], J.head].map((q) => [x + q[0] * p.face, y + q[1]]) });
    }
    return out;
  }
  const base = play(60, false);
  const at = (s) => { const i = Math.round(s / TICK) - (Math.round(base[0].s / TICK)); return i >= 0 && i < base.length && Math.abs(base[i].s - s) < 1e-6 ? base[i] : null; };
  const dev = (rec, exactOnly) => { let m = 0; for (const r of rec) { const fr = r.s / TICK; if (exactOnly && Math.abs(fr - Math.round(fr)) > 1e-6) continue; const b = at(r.s); if (!b) continue; for (let j = 0; j < 5; j++) m = Math.max(m, Math.hypot(r.pts[j][0] - b.pts[j][0], r.pts[j][1] - b.pts[j][1])); } return m * U2M * 100; };
  for (const fps of [30, 20, 15]) assert.ok(dev(play(fps, false), true) < 0.5, `${fps}fps の 60fps との差 ${dev(play(fps, false), true).toFixed(2)}cm`);
  assert.ok(dev(play(20, true), true) > 20, `前の描き方は 20fps で大きくずれる（測り方の確認）${dev(play(20, true), true).toFixed(1)}cm`);
  // 144fps（1 歩の間を取るコマ）: 1 コマの動きは 60fps の 144 分の 60 ほど（1 歩ごとにまとめて動かず、間のコマも動く）
  const maxStep = (r) => { let m = 0; for (let i = 1; i < r.length; i++) for (let j = 0; j < 5; j++) m = Math.max(m, Math.hypot(r[i].pts[j][0] - r[i - 1].pts[j][0], r[i].pts[j][1] - r[i - 1].pts[j][1]) * U2M * 100); return m; };
  const m60 = maxStep(base), m144 = maxStep(play(144, false));
  assert.ok(m144 < m60 * (60 / 144) * 1.25, `144fps の 1 コマの最大の動き ${m144.toFixed(1)}cm（60fps ${m60.toFixed(1)}cm）: 間のコマでも細かく動く`);
});

test('上下半身連動: 走りで肩の線が腕の振りと一緒にひねられ（前へ振る腕の肩が前・最大 10〜15°）、頭の上下は 10cm 未満（人の駆け足 6〜9cm 前後）', () => {
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player; let t = 0, tw = 0, agree = 0, n = 0; const H = [];
  for (let i = 0; i < 180; i++) { step(g, { right: true }); t += TICK; if (i < 40 || p.pushK > 0.01 || p.state !== 'run') continue;
    const P = knightPose(p, t), J = knightJoints(P, 1); tw = Math.max(tw, Math.abs(P.twist)); H.push(J.head[1] + p.y);
    const d = P.armF[0] - P.armB[0]; if (Math.abs(d) > 0.3) { n++; if (Math.sign(J.shF[0] - J.shB[0] - 0.1) === Math.sign(d)) agree++; } }
  assert.ok(tw * 180 / Math.PI > 10 && tw * 180 / Math.PI < 15, `肩のひねり 最大 ${(tw * 180 / Math.PI).toFixed(1)}°`);
  assert.ok(n > 20 && agree === n, `前へ振る腕の肩が前 ${agree}/${n}`);
  const hb = (Math.max(...H) - Math.min(...H)) * U2M * 100; assert.ok(hb < 10, `頭の上下 ${hb.toFixed(1)}cm`);
});

test('カメラ: 平らな地面で跳んでも画面は上下しない（縦は足場の高さを追う）。段差を登る・落ちる・跳躍より高く昇るときは付いていき、騎士は画面の外に出ない', async () => {
  const { CAM_UP, updateCamera } = await import('../shared/core.js');
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  for (let i = 0; i < 60; i++) step(g, {});
  const ys = []; for (let j = 0; j < 3; j++) for (let i = 0; i < 70; i++) { step(g, { jump: i < 20 }); ys.push(g.cam.y); }
  assert.ok(Math.max(...ys) - Math.min(...ys) < 0.01, `跳躍中のカメラの上下 ${(Math.max(...ys) - Math.min(...ys)).toFixed(3)}u（以前は 0.29u・加速度 15.6u/s²）`);
  // 足場の高さが変わったら付いていく（宙で CAM_UP より上へ昇る・足場より下へ落ちる）。騎士は画面の外に出ない（縦の端から 2.5u の内）
  const p = g.player, a0 = g.camAnchor; p.ground = false;
  p.y = a0 + CAM_UP - 0.2; updateCamera(g); assert.equal(g.camAnchor, a0, '跳躍の高さの内なら基準は動かない');
  p.y = a0 + CAM_UP + 1; updateCamera(g); assert.ok(Math.abs(g.camAnchor - (p.y - CAM_UP)) < 1e-9, '高く昇ると基準も上がる');
  p.y = a0 - 3; updateCamera(g); assert.equal(g.camAnchor, p.y, '落ちると基準も下がる');
  for (const dy of [9, -9]) { p.y = a0 + dy; for (let i = 0; i < 3; i++) updateCamera(g); assert.ok(Math.abs(p.y - g.cam.y) < 9 - 1e-6, `騎士は画面の中 ${(p.y - g.cam.y).toFixed(2)}`); }
});

test('揺れ物: マントの鎖は 30・60・144fps で同じ揺れ（1/120 秒刻み）、背中の壁・床・天井にめり込まない', async () => {
  const { CapeSim, CAPE } = await import('../shared/cape.js');
  // 走って止まる・跳ぶ（付け根が動く）を各 fps で 2 秒。同じ時刻の裾の位置を比べる
  const anchor = (t) => [t < 1.2 ? t * 4.5 : 5.4, 1.3 + (t > 1.4 && t < 1.9 ? Math.sin((t - 1.4) / 0.5 * Math.PI) * 1.6 : 0)];
  const run = (fps) => { const c = new CapeSim(); let t = 0; const out = new Map(); for (let f = 0; f < fps * 2; f++) { t += 1 / fps; const [ax, ay] = anchor(t); const P = c.step(1 / fps, ax, ay, 1, ax + 0.07, ay - 1.3, t, null); out.set(Math.round(t * 1000), [P[6].x, P[6].y]); } return out; };
  const base = run(60);
  // 前の作り（コマごとに 1 回・減衰もコマごと）は 30fps で平均 29cm・144fps で平均 42cm ずれていた。今は付け根が急に止まる着地の直後だけ数 cm〜20cm 台
  for (const fps of [30, 144]) { const r = run(fps); let m = 0, sum = 0, n = 0; for (const [ms, q] of r) { const b = base.get(ms); if (b) { const d = Math.hypot(q[0] - b[0], q[1] - b[1]) * U2M * 100; m = Math.max(m, d); sum += d; n++; } }
    assert.ok(n > 20 && sum / n < 4 && m < 30, `${fps}fps の裾と 60fps の差 平均 ${(sum / n).toFixed(1)}cm・最大 ${m.toFixed(1)}cm`); }
  // 背中に壁（x ≥ 3 が固い）・低い天井（y ≥ 2.2）。右を向いて後ずさり、壁に背中を押し当てたまましゃがむ
  const solid = (x, y) => x >= 3 || y >= 2.2 || y < 0;
  for (const face of [-1]) { const c = new CapeSim(); let t = 0, bad = 0;
    for (let f = 0; f < 240; f++) { t += 1 / 60; const ax = Math.min(2.88, 1 + t * 3), ay = f > 150 ? 0.9 : 1.4; const P = c.step(1 / 60, ax, ay, face, ax - 0.07 * face, 0, t, solid);
      for (const q of P.slice(1)) if (solid(q.x, q.y) || q.y < CAPE.pad - 1e-9) bad++; }
    assert.equal(bad, 0, `壁・床・天井にめり込んだ点 ${bad}`); }
});

test('重心（しゃがみ）: しゃがむ・立ち上がる間、両足は床の同じ所に残り、体の重心（人の部位の重さ）は両足の間、落ち着いたしゃがみでは両足のまん中', async () => {
  const { knightPose, knightJoints, smoothPose, bodyCom, BONES } = await import('../shared/anim.js');
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player; let t = 0, kp = null;
  for (let i = 0; i < 60; i++) { step(g, {}); t += TICK; kp = smoothPose(kp, knightPose(p, t), TICK, p); }
  const toeAt = (L, a = 0) => [L[1][0] + 0.2 * Math.cos(a || 0), L[1][1] - 0.2 * Math.sin(a || 0)]; // 足首からつま先（TOE 0.2、向き +1）
  const J0 = knightJoints(kp, 1), tx = [toeAt(J0.legF)[0], toeAt(J0.legB)[0]], fx = [J0.legF[1][0], J0.legB[1][0]];
  let heelMax = 0; const chk = (lab) => { const J = knightJoints(kp, 1), c = bodyCom(J);
    for (const [k, L] of [[0, J.legF], [1, J.legB]]) { const t = toeAt(L, kp[k ? 'ankB' : 'ankF']); assert.ok(Math.abs(t[1] - BONES.foot) < 0.003, `${lab} つま先が床に ${t[1]}`); assert.ok(Math.abs(t[0] - tx[k]) < 0.003, `${lab} つま先が滑らない ${t[0]} / ${tx[k]}`); }
    heelMax = Math.max(heelMax, J.legB[1][1] - BONES.foot); assert.ok(J.legF[1][1] - BONES.foot < 0.003, `${lab} 前の足は平ら`);
    assert.ok(c[0] > fx[1] + 0.03 && c[0] < fx[0] - 0.03, `${lab} 重心が両足の間 ${c[0]}`); return c; };
  let c;
  for (let i = 0; i < 40; i++) { step(g, { down: true }); t += TICK; kp = smoothPose(kp, knightPose(p, t), TICK, p); c = chk('しゃがみ ' + i); }
  assert.equal(p.state, 'crouch'); assert.ok(Math.abs(c[0] - (fx[0] + fx[1]) / 2) < 0.01, `落ち着いたしゃがみの重心は両足のまん中 ${c[0]}`); assert.ok(c[1] < 0.62, `重心が下がる ${c[1]}`);
  assert.ok(kp.hipX < -0.1, `腰を後ろへ引く ${kp.hipX}`);
  assert.ok(heelMax > 0.08 && kp.ankB > 0.45, `しゃがむと後ろのかかとが上がる（母指球に乗る）${heelMax.toFixed(3)}u ${kp.ankB}`);
  for (let i = 0; i < 30; i++) { step(g, {}); t += TICK; kp = smoothPose(kp, knightPose(p, t), TICK, p); chk('立ち上がり ' + i); }
  assert.ok(Math.abs(kp.hipX) < 0.005, '立てば腰は戻る'); assert.ok(knightJoints(kp, 1).legB[1][1] - BONES.foot < 0.003 && Math.abs(kp.ankB) < 0.01, '立てばかかとも下りる');
});

test('接触（止まる）: 走りから止まると、床の足はその場に残して宙の足を先に立ち位置へ置き、続けて残した足を持ち上げて置き直す（床に着いたまま滑らない）', async () => {
  const { STOP } = await import('../shared/anim.js');
  for (const runN of [60, 66, 75, 83, 90, 97]) {
    const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
    const p = g.player; let t = 0, kp = null, prev = null, slide = 0, lifted = [0, 0], moved = 0;
    for (const [inp, n] of [[{}, 30], [{ right: true }, runN], [{}, 40]]) for (let i = 0; i < n; i++) {
      step(g, inp); t += TICK; kp = smoothPose(kp, knightPose(p, t), TICK, p); const J = knightJoints(kp, 1);
      const f = [[p.x + J.legF[1][0], J.legF[1][1] - 0.06], [p.x + J.legB[1][0], J.legB[1][1] - 0.06]];
      if (prev && p.state === 'idle' && p.prev === 'run') f.forEach((q, k) => {
        if (q[1] < 0.005 && prev[k][1] < 0.005) slide = Math.max(slide, Math.abs(q[0] - prev[k][0]));
        if (p.st > STOP.a + 0.02 && p.st < STOP.b) lifted[k] = Math.max(lifted[k], q[1]);
        assert.ok(q[1] > -0.005, `${runN} 足が床に入らない ${q[1]}`); moved = Math.max(moved, Math.abs(q[0] - prev[k][0]));
      });
      prev = f;
    }
    assert.ok(slide < 0.01, `${runN} 床に着いたまま滑る ${(slide * 100).toFixed(1)}cm/コマ`);
    assert.ok(Math.max(...lifted) > 0.03, `${runN} 残した足を持ち上げて置き直す ${lifted}`);
    assert.ok(moved < 0.15, `${runN} 足が 1 コマで飛ばない ${moved}`);
  }
});

test('つなぎ（着地→走り）: 走りながら跳んで着いた直後の 15 コマ、関節は 1 コマに走り続けの最大（20cm）より大きく飛ばない（接地の合わせ直しは 1 コマ 9cm まで）', () => {
  let worst = 0, steady = 0, n = 0;
  for (const pre of [40, 47, 53, 61, 70]) {
    const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
    const p = g.player; let t = 0, kp = null, prev = null, after = -1;
    for (const [inp, k] of [[{}, 30], [{ right: true }, pre], [{ right: true, jump: true }, 1], [{ right: true }, 80]]) for (let i = 0; i < k; i++) {
      step(g, inp); t += TICK; kp = smoothPose(kp, knightPose(p, t), TICK, p); const J = knightJoints(kp, 1);
      const pts = [J.legF[0], J.legF[1], J.legB[0], J.legB[1], J.armF[1], J.armB[1], J.head].map((q) => [q[0], q[1] + p.y]);
      if (prev) { let m = 0; pts.forEach((q, j) => { m = Math.max(m, Math.hypot(q[0] - prev.pts[j][0], q[1] - prev.pts[j][1])); }); m *= U2M * 100;
        if ((prev.st === 'fall' || prev.st === 'jump') && p.state === 'run') { after = 0; n++; }
        if (after >= 0 && after < 15) { worst = Math.max(worst, m); after++; }
        if (p.state === 'run' && p.st > 0.5 && p.st < 0.9 && prev.st === 'run') steady = Math.max(steady, m); }
      prev = { st: p.state, pts };
    }
  }
  assert.ok(n >= 5, `着地の回数 ${n}`); assert.ok(steady < 20, `走り続けの最大 ${steady}`);
  assert.ok(worst < 20, `着地→走りの関節の最大 ${worst.toFixed(1)}cm/コマ`);
});

test('やられ: 打たれた向きへ飛ばされ、前から打たれればのけぞって仰向けに、後ろから打たれれば前へつんのめってうつ伏せに倒れる（鎧が砕けるときも、倒れるときも）', async () => {
  const { hurtPlayer } = await import('../shared/core.js');
  for (const back of [false, true]) for (const face of [1, -1]) {
    const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
    const p = g.player; p.face = face; const from = p.x + (back ? -face : face);
    hurtPlayer(g, from, 'enemy');
    assert.equal(p.state, 'hurt'); assert.equal(p.hitBack, back); assert.equal(Math.sign(p.vx), Math.sign(p.x - from), '打たれた向きと逆へ飛ぶ');
    step(g, {}); const H = knightPose(p, 0);
    assert.ok(back ? H.lean > 0.3 : H.lean < -0.3, `鎧が砕ける形 ${back ? '前へつんのめる' : 'のけぞる'} ${H.lean}`);
    if (back) assert.ok(H.armF[0] < 0 && H.armB[0] < 0, '後ろから打たれると腕が後ろへ流れる');
    for (let i = 0; i < 200 && p.inv > 0; i++) { p.inv = 0; } // 無敵を切ってもう一度
    p.inv = 0; p.face = face; hurtPlayer(g, p.x + (back ? -face : face), 'enemy');
    assert.equal(p.state, 'dead'); assert.equal(p.hitBack, back); assert.equal(Math.sign(p.vx), back ? face : -face, '倒れるときも打たれた向きへ');
    const lean = (t) => { p.deadT = t; return knightPose(p, 0).lean; };
    assert.ok(back ? lean(0.1) > 0.3 : lean(0.1) < -0.3, '打たれた瞬間');
    assert.ok(back ? lean(1) > 1.3 : lean(1) < -1.3, `倒れた形 ${back ? 'うつ伏せ' : '仰向け'} ${lean(1)}`);
    p.deadT = 1; const J = knightJoints(knightPose(p, 0), 1);
    assert.ok(back ? J.head[0] > 0.3 : J.head[0] < -0.3, `頭は倒れた側 ${J.head[0]}`);
    assert.ok(J.head[1] < 0.5 && J.legF[1][1] < 0.45, '体が床に寝ている');
  }
  // 穴・溶岩・水では飛ばされない
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const { killPlayer } = await import('../shared/core.js'); killPlayer(g, 'pit'); assert.equal(g.player.vx, 0); assert.equal(g.player.hitBack, false);
});

test('走り（歩幅）: 1 周期の歩幅は 2m 前後で歩数は 1 分 250 歩以下（人の駆け足 170〜200 歩に近づける）、どの位相で跳んでも最初のコマで関節が 10cm 以上飛ばない', async () => {
  const { STRIDE, knightPose, knightJoints, smoothPose } = await import('../shared/anim.js');
  const { PLAYER } = await import('../shared/config.js');
  const spm = 2 * PLAYER.speed / STRIDE * 60;
  assert.ok(STRIDE * U2M > 1.95 && spm <= 250, `歩幅 ${(STRIDE * U2M).toFixed(2)}m・${spm.toFixed(0)} 歩/分`);
  let worst = 0;
  for (let runN = 30; runN < 80; runN += 2) {
    const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
    const p = g.player; let t = 0, kp = null, prev = null;
    for (const [inp, n] of [[{}, 30], [{ right: true }, runN], [{ right: true, jump: true }, 1]]) for (let i = 0; i < n; i++) {
      step(g, inp); t += TICK; kp = smoothPose(kp, knightPose(p, t), TICK, p);
      const J = knightJoints(kp, p.face), pts = [J.legF[1], J.legB[1], J.armF[1], J.armB[1], J.head];
      if (prev && prev.st === 'run' && p.state === 'jump') worst = Math.max(worst, ...pts.map((q, k) => Math.hypot(q[0] - prev.J[k][0], q[1] - prev.J[k][1]) * U2M * 100));
      prev = { st: p.state, J: pts };
    }
  }
  assert.ok(worst < 10, `走り→跳ぶの最初のコマ ${worst.toFixed(1)}cm`);
});

test('ジャンプ着地（その場）: 補間をかけても着地の後に足が床から浮かず、後ろへたたんだ足は床を滑らずに弧を描いて立ち位置へ置かれ、腰は落ちてきた勢いで沈む', async () => {
  const { knightPose, knightJoints, smoothPose, BONES, LAND_STEP } = await import('../shared/anim.js');
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player; let t = 0, kp = null, air = false; const rec = [];
  for (const [inp, n] of [[{}, 30], [{ jump: true }, 1], [{}, 80]]) for (let i = 0; i < n; i++) {
    step(g, inp); t += TICK; const T = knightPose(p, t); kp = smoothPose(kp, T, TICK, p);
    if (p.state === 'fall') air = true;
    if (air && p.state === 'idle') { const J = knightJoints(kp, 1), R = knightJoints(T, 1); rec.push({ st: p.st, F: J.legF[1], B: J.legB[1], hip: J.hip[1], tB: R.legB[1] }); }
  }
  assert.ok(rec.length > 25, `着地の後のコマ ${rec.length}`);
  const lowest = Math.max(...rec.map((r) => Math.min(r.F[1], r.B[1]) - BONES.foot));
  assert.ok(lowest < 0.002, `いちばん低い足の浮き ${(lowest * 103.7).toFixed(1)}cm`);
  // 後ろの足: 床に着いている間（床＋0.5cm 以内）に前後へ動かない（滑らない）、置き終わりで立ち位置
  let slide = 0; for (let i = 1; i < rec.length; i++) if (rec[i].B[1] < BONES.foot + 0.005 && rec[i - 1].B[1] < BONES.foot + 0.005) slide = Math.max(slide, Math.abs(rec[i].B[0] - rec[i - 1].B[0]));
  assert.ok(slide < 0.005, `後ろの足の床の上の滑り ${(slide * 103.7).toFixed(1)}cm`);
  const mid = rec.find((r) => r.st >= LAND_STEP / 2); assert.ok(mid.B[1] > BONES.foot + 0.02, '運ぶ途中は浮いている');
  const done = rec.find((r) => r.st >= LAND_STEP + 0.02); assert.ok(Math.hypot(done.B[0] - done.tB[0], done.B[1] - done.tB[1]) < 0.01, '置き終わりで立ち位置');
  assert.ok(rec[1].hip < rec[0].hip, '着地の後も腰は沈み続ける');
});

test('大きさ速さ（ボス）: 墓守・炎騎士の脚は進んだ距離で回り（止まれば止まる）、歩幅は体の大きさの相似則で、歩く間・突進の間とも接地の足は床で滑らない', async () => {
  const { bossGait } = await import('../shared/core.js');
  const { bossLegs, bossStride, natStride, BOSS_GAIT } = await import('../shared/anim.js');
  for (const [type, walkV, fastV] of [['gravekeeper', 1.2, 10], ['flameknight', 1.6, 4]]) {
    const b = { type, x: 10, y: 0, floor: 0, face: 1, vx: 0 }; let prev = null, slide = 0, n = 0;
    const go = (v, frames, face = 1) => { b.face = face; for (let i = 0; i < frames; i++) { b.vx = v * face; const x0 = b.x; b.x += b.vx * TICK; bossGait(b, b.x - x0);
      const feet = bossLegs(b).map((l) => ({ x: b.x + l.x * b.face, h: l.h }));
      if (prev && i > 40) feet.forEach((f, k) => { if (f.h === 0 && prev[k].h === 0) { slide = Math.max(slide, Math.abs(f.x - prev[k].x)); n++; } });
      prev = feet; } };
    go(walkV, 200); go(fastV, 120); go(walkV, 160, -1);
    assert.ok(n > 100 && slide < 1e-4, `${type} 接地の足の滑り ${slide}`);
    assert.ok(Math.abs(bossStride(type, walkV) - natStride(walkV, BOSS_GAIT[type].L)) < 1e-9, '歩きの歩幅は相似則');
    // 止まると脚は振れ幅 0 へ戻り、周期も進まない
    go(0, 60); const g0 = b.gait; go(0, 30); assert.equal(b.gait, g0); assert.ok(b.gaitAmp < 0.01, `止まった後の振れ幅 ${b.gaitAmp}`);
  }
  // 大きい墓守（腰 1.2u）は同じ速さなら炎騎士（腰 1.1u）より大股でゆっくり
  assert.ok(bossStride('gravekeeper', 1.4) > bossStride('flameknight', 1.4));
});

test('喜怒哀楽（兜でも体で）: 拾うと前の腕を頭より上へ突き上げて喜び（足は動かない）、ボス戦の待機は腰を落として腕を前に構え、のぞき穴の光の色も変わる', async () => {
  const { JOY_T, MOOD_EYE, FACE_MOOD } = await import('../shared/anim.js');
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player; for (let i = 0; i < 60; i++) step(g, {});
  const t0 = 3.3, calm = knightJoints(knightPose(p, t0), p.face);
  assert.equal(knightPose(p, t0).mood, 'calm');
  // 足元に鎧を置いて拾わせる
  g.items.push({ kind: 'treasure', x: p.x, y: p.y, vy: 0, ground: true, t: 1 }); step(g, {});
  assert.ok(Math.abs(p.joyT - (JOY_T - TICK)) < 1e-9 || Math.abs(p.joyT - JOY_T) < 1e-9, `joyT ${p.joyT}`);
  let top = -1, moods = new Set();
  for (let i = 0; i < Math.round(JOY_T / TICK) + 2; i++) { step(g, {}); const P = knightPose(p, t0), J = knightJoints(P, p.face); moods.add(P.mood);
    top = Math.max(top, J.armF[1][1] - J.head[1]);
    for (const k of ['legF', 'legB']) assert.ok(Math.hypot(J[k][1][0] - calm[k][1][0], J[k][1][1] - calm[k][1][1]) < 0.02, `喜びの間も足は動かない ${k}`); }
  assert.ok(moods.has('joy') && top > 0.15, `前の手が頭より上へ（${top.toFixed(3)}u）`);
  assert.equal(knightPose(p, t0).mood, 'calm', '喜びは時間で終わる');
  // ボス戦の構え
  g.boss = { type: 'gravekeeper', x: p.x + 6, y: p.y, dead: false }; g.bossState = 'fight';
  for (let i = 0; i < 40; i++) { lookFree(p); step(g, {}); }
  const B = knightPose(p, t0), JB = knightJoints(B, p.face);
  assert.equal(B.mood, 'brave'); assert.ok(B.brave > 0.99);
  assert.ok(JB.hip[1] < calm.hip[1] - 0.03, `腰を落とす ${(calm.hip[1] - JB.hip[1]).toFixed(3)}u`);
  assert.ok(JB.armF[1][0] * p.face > calm.armF[1][0] * p.face + 0.1, '前の手を前へ構える');
  const toe = (J, P, k) => { const a = P[k === 'legF' ? 'ankF' : 'ankB'] || 0, A = J[k][1]; return [A[0] + p.face * 0.2 * Math.cos(a), A[1] - 0.2 * Math.sin(a)]; }; // かかとが上がっても、つま先は床の同じ所
  for (const k of ['legF', 'legB']) { const a = toe(JB, B, k), c = toe(calm, { ankF: 0, ankB: 0 }, k); assert.ok(Math.abs(a[1] - c[1]) < 0.01 && Math.abs(a[0] - c[0]) < 0.01, `構えても足（つま先）は床の同じ所 ${k}`); }
  assert.ok(B.ankB > 0.3 && JB.legB[1][1] > calm.legB[1][1] + 0.05, `構えは後ろのかかとが上がる ${B.ankB}`);
  g.bossState = 'none'; for (let i = 0; i < 40; i++) step(g, {}); assert.equal(knightPose(p, t0).mood, 'calm', 'ボス戦が終われば構えを解く');
  // 光の色: 平常・喜び・構え・痛みがすべて違い、素顔は喜び→笑顔・構え→気合
  assert.equal(new Set(['calm', 'joy', 'brave', 'hurt'].map((m) => MOOD_EYE[m])).size, 4);
  assert.equal(FACE_MOOD.joy, 'win'); assert.equal(FACE_MOOD.brave, 'effort');
});
function lookFree(p) { p.lookK = 0; }

test('物とのやりとり（拾う）: 拾った瞬間に前の手を物へ伸ばしてつかみ（かがむ・足は床のまま）、その後に頭の上へ掲げる', async () => {
  const { JOY_T, GRAB } = await import('../shared/anim.js');
  for (const face of [1, -1]) {
    const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
    const p = g.player; if (face < 0) { step(g, { left: true }); } for (let i = 0; i < 60; i++) step(g, {});
    assert.equal(p.face, face);
    const t0 = 3.3, calm = knightJoints(knightPose(p, t0), p.face);
    const it = { kind: 'treasure', x: p.x + 0.45 * face, y: p.y, vy: 0, ground: true, t: 1 }; g.items.push(it); step(g, {});
    assert.ok(p.joyT > 0, '拾った'); const cx = it.x - p.x, cy = it.y + 0.35 - p.y; // 物の中心（騎士の足元から）
    const d0 = Math.hypot(calm.armF[1][0] - cx, calm.armF[1][1] - cy);
    let best = 9, bestT = -1, top = -9, topT = -1;
    for (let i = 0; i < Math.round(JOY_T / TICK) + 2; i++) { step(g, {}); const u = JOY_T - p.joyT, J = knightJoints(knightPose(p, t0), p.face);
      const d = Math.hypot(J.armF[1][0] - cx, J.armF[1][1] - cy); if (d < best) { best = d; bestT = u; }
      const h = J.armF[1][1] - J.head[1]; if (h > top) { top = h; topT = u; }
      for (const k of ['legF', 'legB']) assert.ok(Math.hypot(J[k][1][0] - calm[k][1][0], J[k][1][1] - calm[k][1][1]) < 0.02, `拾う間も足は床のまま ${k}`); }
    assert.ok(best < d0 - 0.2 && best < 0.3, `手が物へ伸びる ${d0.toFixed(2)}→${best.toFixed(2)}u`);
    assert.ok(bestT <= GRAB.hold + 0.02, `つかむのが先（${bestT.toFixed(2)} 秒）`);
    assert.ok(top > 0.15 && topT > bestT, `その後に頭の上へ掲げる（${top.toFixed(2)}u・${topT.toFixed(2)} 秒）`);
  }
});

test('個性（個体差）: 同じ種類でも 1 体ずつ猫背の深さ・足の上げ方・揺れの拍が違い（決定的）、足の上げ方を変えても接地の足は滑らない', async () => {
  const { enemyQuirk, enemyAnim, bipedLegs, BIPED } = await import('../shared/anim.js');
  const g = createGame({ stage: 0 }); const es = Array.from({ length: 12 }, () => ({ type: 'ghoul', phase: g.rand() * 6.28 }));
  const Q = es.map(enemyQuirk), span = (k) => Math.max(...Q.map((q) => q[k])) - Math.min(...Q.map((q) => q[k]));
  assert.ok(span('lean') > 0.08 && span('lift') > 0.3 && span('tempo') > 0.2, `ばらつき ${['lean', 'lift', 'tempo'].map((k) => span(k).toFixed(2))}`);
  assert.deepEqual(enemyQuirk(es[3]), enemyQuirk({ ...es[3] }), '同じ個体なら同じ');
  for (const q of Q) assert.ok(q.lean > -0.06 && q.lean < 0.13 && q.lift >= 0.7 && q.lift <= 1.3);
  assert.equal(enemyQuirk({ type: 'imp', phase: 1 }).lean, 0, '飛ぶ・四足などは傾けない');
  // 接地の足は体の速さで下がる（滑らない）: どの個体でも、接地中の足の世界の x は動かない
  for (const e0 of es.slice(0, 4)) { const e = { ...e0, x: 5, face: 1, st: 'walk' }; let prev = null, slide = 0;
    for (let i = 0; i < 200; i++) { e.x += 0.6 * TICK; const A = enemyAnim(e, i * TICK), L = bipedLegs(e, A, BIPED.ghoul.amp, BIPED.ghoul.lift);
      const f = L.map((l) => ({ x: e.x + l.u * BIPED.ghoul.amp * A.size, h: l.h })); if (prev) f.forEach((ff, k) => { if (ff.h === 0 && prev[k].h === 0) slide = Math.max(slide, Math.abs(ff.x - prev[k].x)); }); prev = f; }
    assert.ok(slide < 1e-3, `滑り ${slide}`); }
});

test('攻撃の手応え（倒しきれない当たり）: 体力の多い敵に当てても一瞬止まり（短剣は止めない）、敵は打たれた向きへ押されて震えながら戻る', async () => {
  const { hitStop } = await import('../shared/hitfx.js');
  const { enemyAnim, HIT_KNOCK } = await import('../shared/anim.js');
  assert.ok(hitStop('enemyHit', 'lance') > 0.015 && hitStop('enemyHit', 'axe') > hitStop('enemyHit', 'lance'), '槍・斧は止まる（斧は長く）');
  assert.equal(hitStop('enemyHit', 'dagger'), 0, '短剣は止めない');
  assert.ok(hitStop('enemyHit', 'lance') < hitStop('enemyDie', 'lance'), '倒した時より短い');
  for (const face of [1, -1]) for (const kick of [1, -1]) {
    const e = { type: 'brute', face, kick, hitT: 0.12, dead: false, x: 0, phase: 1 };
    const A = enemyAnim(e, 0.3); assert.ok(Math.abs(A.knock * face - HIT_KNOCK * kick) < 1e-9, '世界で打たれた向きへ押される');
    const late = enemyAnim({ ...e, hitT: 0.01 }, 0.3); assert.ok(Math.abs(late.knock) < 0.01, '0.12 秒で戻る');
    const amp = Math.max(...[0.30, 0.305, 0.31, 0.315].map((t) => Math.abs(enemyAnim(e, t).jit))); assert.ok(amp > 0.01, '時間とともに震える（ヒットストップ中も実時間で）');
    assert.equal(enemyAnim({ ...e, hitT: 0 }, 0.3).knock, 0);
  }
  // app が enemyHit を受けると静止を置く
  const src = (await import('node:fs')).readFileSync(new URL('../shared/app.js', import.meta.url), 'utf8');
  assert.match(src, /e\.type === 'enemyHit'\) this\.hitstop = Math\.max\(this\.hitstop \|\| 0, hitStop\('enemyHit'/);
});

test('攻撃の手応え（本当の押し戻し）: 倒しきれない当たりで敵は打たれた向きへ実際に下がり（重い敵ほど少し）、壁・足場の端の手前で止まる。描く位置は当たった瞬間に押された所へ跳ぶ', async () => {
  const { KNOCK, enemyAnim } = await import('../shared/anim.js');
  const await_W = (await import('../shared/config.js')).WEAPONS.lance;
  const run1 = (type, place, fire) => {
    const g = createGame({ stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
    const p = g.player; g.enemies = []; p.inv = 999;
    const e = { type, x: p.x + 3, y: p.y, w: 0.7, h: 1.5, st: 'idle', hp: 99, dead: false, face: -1, t: 0, phase: 0, vx: 0, vy: 0, ground: true, hittable: true, harm: false, hitT: 0, deadT: 0, cd: 99, onMover: -1, walker: true };
    if (place) place(g, e); g.enemies = [e];
    const x0 = e.x; const W = (await_W); if (fire) g.shots.push({ kind: W.id, x: e.x - 0.9, y: e.y + 0.8, px: e.x - 0.9, py: e.y + 0.8, vx: W.speed, vy: 0, dist: 0, w: W.w, h: W.h, hits: new Set(), t: 0, face: 1 });
    let drawn0 = null; for (let i = 0; i < 20; i++) { step(g, {}); e.st = 'idle'; e.vx = 0; e.cd = 99; if (drawn0 == null && e.hitT > 0) drawn0 = e.x + enemyAnim(e, 0).knock * (e.face || 1); }
    return { dx: e.x - x0, drawn0: drawn0 == null ? null : drawn0 - x0, hp: e.hp };
  };
  const run = (type, place) => { const a = run1(type, place, true), b = run1(type, place, false); return { dx: a.dx - b.dx, drawn0: a.drawn0 - b.dx * 0, hp: a.hp }; };
  const gh = run('ghoul');
  assert.ok(gh.hp < 99, '当たった');
  assert.ok(Math.abs(gh.dx - KNOCK.d) < 0.02, `亡者は ${gh.dx.toFixed(3)}u 下がる`);
  assert.ok(gh.drawn0 >= KNOCK.d * 0.9, `描く位置は当たった瞬間に押された所へ ${gh.drawn0.toFixed(3)}`);
  const br = run('brute'); assert.ok(br.dx > 0.03 && br.dx < gh.dx * 0.5, `鉄塊鬼は重いので少し ${br.dx.toFixed(3)}`);
  const wall = run('ghoul', (g, e) => { const tx = Math.floor(e.x + 0.45); for (let ty = Math.floor(e.y); ty < Math.floor(e.y) + 3; ty++) g.tiles[ty * g.def.W + tx] = 1; });
  assert.ok(wall.dx < 0.1, `壁の手前で止まる ${wall.dx.toFixed(3)}`);
});

// 四足（関節）: 牙獣の脚は肘／膝・手首／飛節で折れる 3 節。骨の長さはどの瞬間も変わらず、足先は beastLegs の位置のまま、
// 接地中の前足は下の節が立ち・後ろ足は飛節が足先より後ろ、振り出しで前足は手首を折って足先を巻き込み・後ろ足は飛節を深く曲げる。前足の肘は後ろ・後ろ足の膝は前
test('四足（関節）: 牙獣の脚は肘・手首・膝・飛節で折れ、骨の長さは変わらない', async () => {
  const { beastLegs, beastLegJoints, BEAST_LEG: B } = await import('../shared/anim.js');
  const len = (J, i) => Math.hypot(J[i + 1][0] - J[i][0], J[i + 1][1] - J[i][1]);
  const ang = (J, i) => Math.atan2(J[i + 1][0] - J[i][0], J[i][1] - J[i + 1][1]);
  let curl = 0, fold = 0;
  for (const st of ['idle', 'charge']) for (let x = 0; x < 6; x += 0.01) {
    const G = beastLegs({ st, face: 1 }, { walk: x * 2.2 });
    [[-0.55, 1], [-0.4, 0], [0.45, 3], [0.6, 2]].forEach(([lx, ph]) => {
      const L = G[ph], front = lx > 0, hip = [lx, 0.55 + G.bob + G.pitch * lx], paw = [lx + L.dx, 0.03 + L.h], J = beastLegJoints(hip, paw, front, L.sw);
      [B.a, B.b, B.c].forEach((l, i) => assert.ok(Math.abs(len(J, i) - l) < 1e-3, `${st} 骨 ${i} の長さ ${len(J, i).toFixed(3)} ≠ ${l}`));
      assert.deepEqual(J[3], paw, '足先は動かさない');
      const low = ang(J, 2); // 下の節の向き（0 で真下、+ で足先が前）
      if (!L.sw && st === 'idle') {
        if (front) assert.ok(Math.abs(low) < 0.25, `接地中の前足の下の節は立つ (${low.toFixed(2)})`);
        else assert.ok(J[2][0] < paw[0], '接地中の後ろ足は飛節が足先より後ろ');
        if (front) assert.ok(J[1][0] < (J[0][0] + J[2][0]) / 2, '前足の肘は後ろ'); else assert.ok(J[1][0] > (J[0][0] + J[2][0]) / 2, '後ろ足の膝は前');
      }
      if (L.sw > 0.9 && st === 'charge') { if (front) curl = Math.max(curl, -low); else fold = Math.max(fold, low - ang(J, 1)); }
    });
  }
  assert.ok(curl > 0.8, `振り出しで前足の手首が折れて足先を後ろへ巻き込む (${curl.toFixed(2)})`);
  assert.ok(fold > 0.5, `振り出しで後ろ足の飛節が曲がる (${fold.toFixed(2)})`);
});

test('足音タイミング（床の材質）: 走りの足音・着地音は足元の床で鳴り分け（土・石・木）、木の板では土煙を出さない', async () => {
  const { floorMat, FLOOR_MAT } = await import('../shared/core.js');
  const { T } = await import('../shared/stages.js');
  const { stepFor, AUDIO_EVENTS, SFX } = await import('../shared/audio/sfx.js');
  const fs = await import('node:fs');
  const seen = {};
  for (let st = 0; st < 6; st++) {
    const g = createGame({ noEnemies: true, stage: st }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
    const theme = g.def.theme, mats = new Set();
    for (let i = 0; i < 120; i++) { g.events.length = 0; step(g, { right: true }); for (const e of g.events) if (e.type === 'step') mats.add(e.mat); }
    assert.deepEqual([...mats], [FLOOR_MAT[theme]], `${theme} の地面の足音は ${FLOOR_MAT[theme]}`);
    // 片側の足場（木の板）の上に立たせて走らせる
    const W = g.def.W; let at = null;
    for (let ty = 1; ty < g.def.H - 3 && !at; ty++) for (let tx = 3; tx < W - 6 && !at; tx++) {
      const ok = [0, 1, 2, 3].every((k) => g.tiles[ty * W + tx + k] === T.PLAT && g.tiles[(ty + 1) * W + tx + k] === T.EMPTY && g.tiles[(ty + 2) * W + tx + k] === T.EMPTY);
      if (ok) at = [tx, ty];
    }
    if (!at) continue;
    const p = g.player; p.x = at[0] + 0.5; p.y = at[1] + 1; p.vx = 0; p.vy = 0; p.onMover = -1; step(g, {});
    assert.equal(floorMat(g, p), 'wood', `${theme} の片側の足場は木`);
    let wood = 0; for (let i = 0; i < 40; i++) { g.events.length = 0; step(g, { right: true }); for (const e of g.events) if (e.type === 'step' && e.mat === 'wood') wood++; }
    assert.ok(wood >= 1, `${theme} の板の上で木の足音`); seen[theme] = true;
  }
  assert.ok(Object.keys(seen).length >= 3, `片側の足場のあるステージで確かめた（${Object.keys(seen)}）`);
  for (const m of ['dirt', 'stone', 'wood']) for (const a of [false, true]) { const n = stepFor(m, a); assert.ok(SFX[n], `音 ${n} がある`); assert.equal(AUDIO_EVENTS.step.by({ mat: m, armor: a })[0], n); }
  assert.notEqual(stepFor('stone', true), stepFor('dirt', true)); assert.notEqual(stepFor('wood', false), stepFor('dirt', false));
  for (const m of ['stone', 'wood']) assert.ok(SFX[AUDIO_EVENTS.land.by({ mat: m })[0]], `着地音 ${m}`);
  assert.match(fs.readFileSync(new URL('../play2d/render.js', import.meta.url), 'utf8'), /const mt = floorMat\(g, p\); if \(mt !== 'wood'\)/, '木の板では土煙を出さない');
});

test('カメラ（横の追従）: 描くカメラは論理カメラの速さの跳びを丸め、30・60・144fps で同じ揺れ方、2D・3D で同じばねを使う', async () => {
  const { camFollow, CAM_MAX } = await import('../shared/camfollow.js');
  const fs = await import('node:fs');
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const xs = []; for (const [n, inp] of [[30, {}], [150, { right: true }], [130, { left: true }], [30, {}], [120, { right: true }], [40, {}]]) for (let i = 0; i < n; i++) { step(g, inp); xs.push(g.cam.x); }
  const accOf = (a, f) => { const v = a.slice(1).map((x, i) => (x - a[i]) * f); return v.slice(1).map((x, i) => Math.abs(x - v[i]) * f); };
  const raw = Math.max(...accOf(xs, 60));
  assert.ok(raw > 100, `論理カメラには速さの跳びがある（${raw.toFixed(0)}u/s²）`);
  const T = xs.length * TICK, res = {};
  for (const fps of [30, 60, 144]) { let c = null; const out = []; for (let t = 0; t < T; t += 1 / fps) { const f = t / TICK, i = Math.min(xs.length - 2, Math.floor(f)), a = f - i; const cx = xs[i] + (xs[i + 1] - xs[i]) * a; c = camFollow(c, cx, 0, 1 / fps); out.push(c.rx); assert.ok(Math.abs(c.rx - cx) <= CAM_MAX.x + 1e-9); }
    res[fps] = Math.max(...accOf(out, fps)); }
  for (const fps of [30, 60, 144]) assert.ok(res[fps] < 25, `${fps}fps の描くカメラの加速度 ${res[fps].toFixed(1)}u/s² < 25`);
  assert.ok(Math.abs(res[144] - res[60]) < 3 && Math.abs(res[30] - res[60]) < 3, `fps で変わらない ${JSON.stringify(res)}`);
  for (const f of ['../play2d/render.js', '../play3d/render3d.js']) assert.match(fs.readFileSync(new URL(f, import.meta.url), 'utf8'), /this\.cam = camFollow\(this\.cam, cx, cy, dt\)/, `${f} は共通のばねを使う`);
});

test('揺れ物（3D のマント・羽根）: 3D のマントも 2D と同じ鎖（CapeSim、地形に当たる）で動かし、2D の羽根のばねは決まった刻みで fps によらない', async () => {
  const fs = await import('node:fs');
  const r3 = fs.readFileSync(new URL('../play3d/render3d.js', import.meta.url), 'utf8');
  assert.match(r3, /import \{ CapeSim \} from '\.\.\/shared\/cape\.js'/);
  assert.match(r3, /capeFollow\(g, p, px, py, dt\) \{[\s\S]*?new CapeSim\(\)\)\)\.step\([^\n]*solid\)/, '3D のマントは CapeSim を地形の判定つきで進める');
  assert.match(r3, /if \(p\.armor\) this\.capeFollow\(g, p, px, py, dt\)/, '鎧のある間、毎コマ（姿勢を置いた後）に呼ぶ');
  const r2 = fs.readFileSync(new URL('../play2d/render.js', import.meta.url), 'utf8');
  assert.match(r2, /while \(this\.plAcc >= 1 \/ 240\)/, '羽根のばねは 1/240 秒刻み');
  // 羽根のばね（render.js と同じ式）を fps ごとに回して、同じ時刻の角度が揃うことを確かめる
  const run = (fps) => { const o = { A: 0, V: 0, O: 0, acc: 0 }; const out = new Map(); for (let f = 1; f <= fps * 1.5; f++) { const t = f / fps, want = -0.3 * Math.sin(2 * Math.PI * 1.5 * t); // 走る速さで変わる引き（なめらかな入力）
    o.acc = Math.min(0.1, o.acc + 1 / fps); while (o.acc >= 1 / 240) { o.acc -= 1 / 240; o.O = o.A; o.V += ((want - o.A) * 160 - o.V * 9) / 240; o.A += o.V / 240; }
    out.set(Math.round(t * 1000), o.O + (o.A - o.O) * o.acc * 240); } return out; };
  // 以前の式（コマごとに 1 回、dt は 0.05 で頭打ち）
  const runOld = (fps) => { let A = 0, V = 0; const out = new Map(); for (let f = 1; f <= fps * 1.5; f++) { const t = f / fps, want = -0.3 * Math.sin(2 * Math.PI * 1.5 * t), dt = Math.min(0.05, 1 / fps); V += ((want - A) * 160 - V * 9) * dt; A += V * dt; out.set(Math.round(t * 1000), A); } return out; };
  const diff = (R) => { const a = R(60); let w = 0; for (const fps of [30, 144, 20]) for (const [ms, v] of R(fps)) if (a.has(ms)) w = Math.max(w, Math.abs(v - a.get(ms))); return w; };
  const now = diff(run), old = diff(runOld);
  assert.ok(now < 0.08 && now < old * 0.5, `羽根の角度の 60fps との差 ${now.toFixed(3)} rad（以前の式 ${old.toFixed(3)}）。残りは入力をコマごとに取る分`);
});

test('反応と重さ（着地の重さ）: 普通のジャンプの着地では画面は動かず、高い所から落ちるほど画面が大きく沈んで戻る（0.2 秒・最大 0.16u）', async () => {
  const { thumpY, THUMP_T } = await import('../shared/core.js');
  const drop = (h, vy) => {
    const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
    const p = g.player; p.y += h; p.vy = vy; p.ground = false; p.state = 'fall'; let n = 0;
    while (!p.ground && n++ < 600) step(g, {});
    const f = g.fx.find((x) => x.kind === 'thump'); let peak = 0, at = 0;
    for (let i = 0; f && i < 30; i++) { const y = thumpY(g.fx); if (y > peak) { peak = y; at = i * TICK; } step(g, {}); }
    return { a: f ? f.a : 0, peak, at, left: thumpY(g.fx) };
  };
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  let thumps = 0, lands = 0; step(g, { jump: true }); for (let i = 0; i < 90; i++) { const ev = step(g, { jump: i < 20 }) || []; thumps += g.fx.filter((x) => x.kind === 'thump').length; if (g.player.ground && g.player.landT > 0) lands++; }
  assert.ok(lands > 0, 'その場で跳んで着地した'); assert.equal(thumps, 0, '普通のジャンプの着地では画面は動かない');
  const low = drop(1.7, 0), mid = drop(3, 0), high = drop(7, 0);
  assert.ok(low.a === 0 || low.a < mid.a, `低い ${low.a}`);
  assert.ok(mid.a > 0.05 && high.a > mid.a && high.a <= 0.16, `中 ${mid.a.toFixed(3)}・高 ${high.a.toFixed(3)}`);
  assert.ok(Math.abs(high.peak - high.a) < 0.01 && high.at > 0.02 && high.at < THUMP_T / 2, `沈みきりは前半 ${high.at.toFixed(3)}s`);
  assert.equal(high.left, 0, '0.2 秒で戻る');
});

test('ジャンプ着地（着く前の準備）: 床に着く 0.13 秒前から脚を床へ伸ばし（膝を伸ばし・つま先を上げる）、着いた瞬間の足首の跳びが小さくなる。床の無い所（穴）では準備しない', async () => {
  const { PoseTrack, reachK, REACH } = await import('../shared/anim.js');
  const run = (h, off) => {
    const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
    const T = new PoseTrack(TICK), p = g.player; for (let i = 0; i < 30; i++) { step(g, {}); T.tick(p); }
    if (h) { p.y += h; p.vy = 0; p.ground = false; p.state = 'fall'; } else step(g, { jump: true });
    const rec = []; let n = 0;
    while (n++ < 300) { step(g, { jump: !h && n < 20 }); const fd = p.floorD; if (off && !p.ground) p.floorD = 9; const rk = reachK(p); T.tick(p); p.floorD = fd; const P = T.pose(1), J = knightJoints(P, 1);
      rec.push({ ground: p.ground, rk, knee: P.legF[1], ank: Math.min(J.legF[1][1], J.legB[1][1]), tc: p.ground ? 0 : p.floorD / -p.vy }); if (p.ground) break; }
    return rec;
  };
  for (const h of [0, 3, 6]) {
    const on = run(h, false), off = run(h, true), a = on[on.length - 2], b = off[off.length - 2], first = on.findIndex((r) => r.rk > 0);
    assert.ok(first >= 0 && on[first].tc < REACH.t + 1e-9 && on.length - 1 - first >= 6 && on.length - 1 - first <= 9, `${h}: 準備は ${on.length - 1 - first} コマ前から`);
    assert.ok(a.rk > 0.9 && a.knee < b.knee - 0.1, `${h}: 着く直前の膝 ${a.knee.toFixed(2)}（準備なし ${b.knee.toFixed(2)}）`);
    const land = on[on.length - 1].ank; assert.ok(Math.abs(a.ank - land) < Math.abs(b.ank - land) - 0.008, `${h}: 足首の跳び ${((a.ank - land) * 104).toFixed(1)}cm（準備なし ${((b.ank - land) * 104).toFixed(1)}cm）`);
  }
  assert.equal(reachK({ state: 'fall', vy: -8, floorD: 9 }), 0, '床の無い所では準備しない');
  assert.equal(reachK({ state: 'jump', vy: 5, floorD: 0.1 }), 0, '上がっている間は準備しない');
});

test('方向転換（ドット絵の決めコマ）: 切り返しの踏ん張りでは後ろの足がつま先を立て、体の後ろの床に靴底がこすった筋と土ぼこりが出る。ふだんの走りでは出ない', async () => {
  const { knightPose, REV_T, REV_U, STRIDE } = await import('../shared/anim.js');
  const saved = globalThis.document; let last = null;
  globalThis.document = { createElement: () => ({ getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData: (im) => { last = im; }, drawImage() {}, save() {}, restore() {}, scale() {}, translate() {} }) }) };
  try {
    const { drawPixelKnight, bootKind } = await import('../play2d/pixelknight.js');
    const ctx = new Proxy({}, { get: () => () => {}, set: () => true });
    const floorRow = (P) => { drawPixelKnight(ctx, P, knightJoints(P, 1)); const { data, width, height } = last; let n = 0, minX = width;
      for (let y = 0; y < height; y++) { let any = false; for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3]) any = true; if (any) var bottom = y; }
      for (const y of [bottom, bottom - 1, bottom - 2, bottom - 3]) for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3]) { n++; minX = Math.min(minX, x); }
      return { n, minX };
    };
    const base = { state: 'run', walkPhase: REV_U * STRIDE, armor: true, throwT: 0, vx: 4, face: 1 };
    const rev = knightPose({ ...base, revT: REV_T }, 0), run = knightPose({ ...base, revT: 0 }, 0);
    assert.ok(rev.rev > 0.9 && !(run.rev > 0), '踏ん張りの強さ');
    assert.equal(bootKind(rev, rev.legB), 'toe', '踏ん張る足はつま先を立てる');
    const a = floorRow(rev), b = floorRow(run);
    assert.ok(a.n > b.n && a.minX < b.minX - 10, `床の筋 ${a.n}（ふだん ${b.n}）・後ろの端 ${a.minX}（ふだん ${b.minX}）`);
  } finally { globalThis.document = saved; }
});

test('重心（投げ・壁押し）: 立ち投げでは溜めで重心が後ろの足へ、振り抜きで前の足へ移り（両足は床の同じ所）、壁を押す間の重心は後ろの足と壁の手の間にある', async () => {
  const { PoseTrack, bodyCom, BONES } = await import('../shared/anim.js');
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player, T = new PoseTrack(TICK); for (let i = 0; i < 60; i++) { step(g, {}); T.tick(p); }
  const J0 = knightJoints(T.pose(1), 1), rest = bodyCom(J0)[0], fx = [J0.legF[1][0], J0.legB[1][0]];
  const cs = [];
  let heel = 0;
  for (let i = 0; i < 20; i++) { step(g, { attack: i < 2 }); T.tick(p); const P = T.pose(1), J = knightJoints(P, 1); cs.push(bodyCom(J)[0]); heel = Math.max(heel, J.legB[1][1] - BONES.foot);
    for (const [k, L, a] of [[0, J.legF, P.ankF], [1, J.legB, P.ankB]]) { const tx = L[1][0] + 0.2 * Math.cos(a) - 0.2, ty = L[1][1] - 0.2 * Math.sin(a); // つま先（かかとが上がってもつま先は床の同じ所）
      assert.ok(Math.abs(ty - BONES.foot) < 0.006 && Math.abs(tx - fx[k]) < 0.006, `投げの間も足（つま先）は床の同じ所 ${i} ${k} ${tx.toFixed(3)},${ty.toFixed(3)}`); } }
  assert.ok(heel > 0.04, `振り抜きで後ろのかかとが浮く ${heel.toFixed(3)}`);
  const lo = Math.min(...cs.slice(0, 6)), hi = Math.max(...cs.slice(3, 12));
  assert.ok(lo < rest - 0.03 && hi > rest + 0.03, `溜め ${lo.toFixed(3)}・振り抜き ${hi.toFixed(3)}（ふだん ${rest.toFixed(3)}）`);
  assert.ok(cs.indexOf(lo) < cs.indexOf(hi), '後ろ→前の順');
  for (const c of cs) assert.ok(c > fx[1] && c < fx[0], `重心は両足の間 ${c.toFixed(3)}`);
  // 壁を押す: 左の端の壁へ走る
  const g2 = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g2.mode !== 'play'; i++) step(g2, {});
  const q = g2.player, T2 = new PoseTrack(TICK); let n = 0; for (; n < 600 && !(q.pushK > 0.99); n++) { step(g2, { left: true }); T2.tick(q); }
  for (let i = 0; i < 30; i++) { step(g2, { left: true }); T2.tick(q); }
  const J = knightJoints(T2.pose(1), 1), c = bodyCom(J)[0], back = Math.min(J.legF[1][0], J.legB[1][0]), hand = Math.max(J.armF[1][0], J.armB[1][0]); // knightJoints(P, 1) は右向きの座標
  assert.ok(q.pushK > 0.99 && c > back && c < hand, `壁押しの重心 ${c.toFixed(3)}（後ろの足 ${back.toFixed(3)}・手 ${hand.toFixed(3)}）`);
});

test('接触（走り出し）: 立った所から走り出すと、床に着いたまま足が滑らず、目標の足首の場所へ持ち上げて運ぶ（START）。向きを変えて走り出すときは体ごと裏返す', async () => {
  const { PoseTrack, START, BONES } = await import('../shared/anim.js');
  for (const dir of ['right', 'left']) {
    const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
    const p = g.player, T = new PoseTrack(TICK);
    if (dir === 'left') { for (let i = 0; i < 20; i++) { step(g, { left: true }); T.tick(p); } }
    for (let i = 0; i < 60; i++) { step(g, {}); T.tick(p); }
    const face = p.face; let prev = null, slide = 0, lift = 0;
    for (let i = 0; i < 24; i++) { step(g, { [dir]: true }); T.tick(p); assert.equal(p.face, face);
      const J = knightJoints(T.pose(1), face), w = [J.legF[1], J.legB[1]].map((a) => [p.x + a[0], a[1] - BONES.foot]);
      if (prev) w.forEach((f, k) => { if (p.st < START.a + 0.12) { if (f[1] < 0.02 && prev[k][1] < 0.02) slide = Math.max(slide, Math.abs(f[0] - prev[k][0])); lift = Math.max(lift, f[1]); } });
      prev = w; }
    assert.ok(slide * U2M * 100 < 2, `${dir} 床に着いたまま滑る ${(slide * U2M * 100).toFixed(1)}cm`);
    assert.ok(lift > 0.03, `${dir} 運ぶ足が持ち上がる ${lift.toFixed(3)}`);
  }
});

test('待機（鎧なしの仕草）: 鎧を失って立っていると、腕をさする・くしゃみ・肩越しに後ろを見るの 3 種をときどき交え（足は床のまま）、くしゃみで口が開き、後ろを見ると頭が裏返る。失った直後のあわての間はしない', async () => {
  const { idleFidget, BARE_FIDGET } = await import('../shared/anim.js');
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player; p.armor = false; p.armorT = 0; const seen = {}; let on = 0, n = 0, t = 0;
  for (let i = 0; i < 60 * 40; i++) {
    step(g, {}); t += TICK; n++; const F = idleFidget(p); if (!F) continue; on++;
    if (p.st < BARE_FIDGET.wait) assert.fail('立ってすぐはしない');
    const P = knightPose(p, t), J = knightJoints(P, 1), r = seen[F.kind] || (seen[F.kind] = { mouth: 0, lb: 0, arm: [9, -9] });
    for (const f of [J.legF[1], J.legB[1]]) assert.ok(Math.abs(f[1] - 0.06) < 0.003, `${F.kind} の足 ${(f[1] * 104).toFixed(1)}cm`);
    r.mouth = Math.max(r.mouth, P.mouth); r.lb = Math.max(r.lb, P.lookBack); r.arm = [Math.min(r.arm[0], P.armF[0]), Math.max(r.arm[1], P.armF[0])];
  }
  assert.deepEqual(Object.keys(seen).sort(), ['peek', 'rub', 'sneeze']);
  assert.ok(on / n > 0.15 && on / n < 0.4, `仕草の割合 ${(on / n * 100).toFixed(0)}%`);
  assert.ok(seen.rub.arm[1] - seen.rub.arm[0] > 0.3, 'さする腕が往復する');
  assert.ok(seen.sneeze.mouth > 0.5, `くしゃみの口 ${seen.sneeze.mouth}`);
  assert.ok(seen.peek.lb > 0.8, `後ろを見る ${seen.peek.lb}`);
  assert.equal(idleFidget({ ...p, st: 4, armorT: 1 }), null, '鎧を失った直後のあわての間はしない');
});

test('待機（片膝）: 30 秒より長く放っておくと、前の足を一歩運んでから腰を落として後ろの膝を床につき（足は床を滑らず床に入らない）、敵を見ている間はしない。走り出せば一歩目から立ち上がる', async () => {
  const { PoseTrack, REST, restK, BONES } = await import('../shared/anim.js');
  for (const bare of [false, true]) {
    const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
    const p = g.player; if (bare) { p.armor = false; p.armorT = 0; }
    const T = new PoseTrack(TICK); let prev = null, slide = 0, minY = 9, knee = 9, lift = 0;
    for (let i = 0; i < 60 * 33; i++) { step(g, i > 60 * 32 ? { right: true } : {}); T.tick(p);
      const J = knightJoints(T.pose(1), p.face), w = [J.legF[1], J.legB[1]].map((a) => [p.x + a[0], a[1]]);
      if (prev) w.forEach((f, k) => { if (f[1] < BONES.foot + 0.02 && prev[k][1] < BONES.foot + 0.02) slide = Math.max(slide, Math.abs(f[0] - prev[k][0])); });
      if (p.state === 'idle' && p.st > REST.after && p.st < REST.after + REST.in * 0.4) lift = Math.max(lift, w[0][1] - BONES.foot);
      if (p.state === 'idle' && p.st > REST.after + REST.in + 0.2) knee = Math.min(knee, J.legB[0][1]);
      minY = Math.min(minY, ...w.map((f) => f[1])); prev = w; }
    assert.ok(knee < 0.08, `後ろの膝が床に着く ${knee.toFixed(3)}`);
    assert.ok(lift > 0.03, `前の足を持ち上げて運ぶ ${lift.toFixed(3)}`);
    assert.ok(slide * U2M * 100 < 2, `床の足の滑り ${(slide * U2M * 100).toFixed(1)}cm`);
    assert.ok(minY > BONES.foot - 0.005, `足が床に入らない ${minY.toFixed(3)}`);
  }
  assert.equal(restK({ state: 'idle', st: 40, armor: true }), 1);
  assert.equal(restK({ state: 'idle', st: 40, armor: true, lookK: 1 }), 0, '敵を見ている間はしない');
  assert.equal(restK({ state: 'idle', st: 5, armor: true }), 0, '立ってすぐはしない');
});

test('つなぎ（着地→走り）の受け: 走りながら着くと、膝で受けて腰を落とし前へ倒してから蹴り出し（LAND_RUN）、宙の足は早く床に着かず、床の足は滑らない', async () => {
  const { PoseTrack, BONES, LAND_RUN } = await import('../shared/anim.js');
  const run = (absorb) => { const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
    const p = g.player, T = new PoseTrack(TICK); for (let i = 0; i < 40; i++) { step(g, { right: true }); T.tick(p); }
    step(g, { right: true, jump: true }); T.tick(p); let landed = -1, prevW = null, slide = 0, minY = 9, minHip = 9, maxK = 0;
    for (let i = 0; i < 120; i++) { step(g, { right: true, jump: i < 10 }); T.tick(p);
      const P = T.pose(1), J = knightJoints(P, 1), w = [J.legF[1], J.legB[1]].map((a) => [p.x + a[0], a[1]]);
      if (p.state === 'run' && landed < 0) landed = i;
      if (landed >= 0 && i - landed < 14) { minHip = Math.min(minHip, J.hip[1]); minY = Math.min(minY, ...w.map((f) => f[1])); maxK = Math.max(maxK, knightPose(p, T.t).landRun);
        if (prevW) w.forEach((f, k) => { if (f[1] < BONES.foot + 0.01 && prevW[k][1] < BONES.foot + 0.01) slide = Math.max(slide, Math.abs(f[0] - prevW[k][0])); }); }
      prevW = w; }
    return { slide, minY, minHip, maxK }; };
  const r = run();
  assert.ok(r.maxK > 0.5, `受けの強さ ${r.maxK}`);
  assert.ok(r.minHip < 0.77 - LAND_RUN.sink * 0.5, `腰が沈む ${r.minHip.toFixed(3)}`);
  assert.ok(r.minY > BONES.foot - 0.004, `足が床に入らない ${r.minY.toFixed(3)}`);
  assert.ok(r.slide * U2M * 100 < 3, `床の足の滑り ${(r.slide * U2M * 100).toFixed(1)}cm`);
});

test('物とのやりとり（手に持つ）: 拾った物は消えずに、拾った場所から前の手へ寄りながら縮み（HELD）、掲げる間は手に持ち、最後に縮んで消える', async () => {
  const { heldItem, HELD, JOY_T, GRAB } = await import('../shared/anim.js');
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player; for (let i = 0; i < 20; i++) step(g, {});
  g.items.push({ kind: 'treasure', x: p.x + 0.45, y: p.y, vy: 0, ground: true, t: 1 }); step(g, {});
  assert.ok(p.joyT > 0 && p.joyItem && p.joyItem.kind === 'treasure', '拾った物を覚える');
  const H0 = heldItem(p); assert.ok(H0.e < 0.1 && H0.s > 0.9, `拾った瞬間は物の場所・元の大きさ ${H0.e} ${H0.s}`);
  assert.ok(Math.abs(H0.ox - 0.45) < 0.05, `拾った場所 ${H0.ox}`);
  let prev = H0, seen = 0;
  while (p.joyT > 0) { step(g, {}); const H = heldItem(p); if (!H) break; seen++;
    assert.ok(H.e >= prev.e - 1e-9, '手へ寄る割合は戻らない');
    if (JOY_T - p.joyT > GRAB.reach) assert.equal(H.e, 1, '伸ばしきったら手に持つ');
    if (p.joyT > HELD.out && JOY_T - p.joyT > GRAB.reach) assert.ok(Math.abs(H.s - HELD.scale) < 1e-9, '持つ間の大きさ');
    prev = H; }
  assert.ok(seen > 40 && prev.s < 0.1, `最後は縮んで消える ${prev.s}`);
});

test('上下半身連動（投げ・待機・骨盤）: 投げは溜めで投げる腕の肩を後ろへ引き振り抜きで前へ回し、待機は重心の移しで肩が少し回り、走りの骨盤は肩と逆へ回る', async () => {
  const { THROW_T, PELVIS_K } = await import('../shared/anim.js');
  const tw = (te) => knightPose({ state: 'idle', st: 2, armor: true, face: 1, throwT: THROW_T - te }, 1).twist;
  assert.ok(tw(0.03) < -0.25 && tw(0.07) > 0.3, `溜め ${tw(0.03)} 振り抜き ${tw(0.07)}`);
  const J0 = knightJoints(knightPose({ state: 'idle', st: 2, armor: true, face: 1, throwT: THROW_T - 0.03 }, 1), 1), J1 = knightJoints(knightPose({ state: 'idle', st: 2, armor: true, face: 1, throwT: THROW_T - 0.07 }, 1), 1);
  assert.ok(J1.shF[0] - J0.shF[0] > 0.1, `前の肩が前へ回る ${(J1.shF[0] - J0.shF[0]).toFixed(3)}`);
  const ts = []; for (let t = 0; t < 30; t += 0.5) ts.push(knightPose({ state: 'idle', st: 2, armor: true, face: 1 }, t).twist);
  assert.ok(Math.max(...ts) - Math.min(...ts) > 0.05, '待機の肩のひねりがゆっくり変わる');
  let n = 0; for (let w = 0; w < 2; w += 0.05) { const P = knightPose({ state: 'run', st: 1, armor: true, face: 1, walkPhase: w, vx: 4 }, 1); if (Math.abs(P.twist) > 0.05) { n++; assert.ok(Math.abs(P.pelvis + PELVIS_K * P.twist) < 1e-9 && Math.sign(P.pelvis) === -Math.sign(P.twist), '骨盤は肩と逆'); } }
  assert.ok(n > 10);
});

test('アニメ原則（重なり）: 走りから止まると、腰→胴の傾き→腕→マントの順に遅れて落ち着く（腕と頭は胴より遅いばね DRAG）', async () => {
  const { PoseTrack, DRAG } = await import('../shared/anim.js');
  const { CapeSim } = await import('../shared/cape.js');
  const run = () => { const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
    const p = g.player, T = new PoseTrack(TICK), C = new CapeSim(), rec = [];
    for (let i = 0; i < 100; i++) { step(g, i < 60 ? { right: true } : {}); T.tick(p); const P = T.pose(1), J = knightJoints(P, 1);
      const out = C.step(TICK, p.x + J.sh[0] - 0.05, p.y + J.sh[1], 1, p.x + J.sh[0], p.y, i * TICK, () => false);
      if (i >= 59) rec.push({ hip: P.hipY + P.bob, lean: P.lean, arm: P.armF[0], cape: out[out.length - 1].x - (p.x + J.sh[0]) }); }
    const settle = (k) => { const f = rec[rec.length - 1][k], d0 = Math.abs(rec[0][k] - f) || 1e-9; let last = 0; rec.forEach((r, i) => { if (Math.abs(r[k] - f) > 0.1 * d0) last = i; }); return last; };
    return { hip: settle('hip'), lean: settle('lean'), arm: settle('arm'), cape: settle('cape') }; };
  const a = run(); const keep = { ...DRAG }; for (const k in DRAG) DRAG[k] = 1; const b = run(); Object.assign(DRAG, keep);
  assert.ok(a.hip < a.lean && a.lean < a.arm && a.arm < a.cape, `落ち着く順 ${JSON.stringify(a)}`);
  assert.ok(a.arm > b.arm, `腕は胴より遅れる（DRAG なし ${b.arm} → ${a.arm} コマ）`);
});

test('個性（大きさ・色）: 二本足の雑魚は 1 体ずつ背の高さ（±10%）と色の明るさ・暖かさが違い、歩幅も同じ倍率なので接地の足は滑らず、足音も足が着く瞬間に鳴る', async () => {
  const { enemyQuirk, enemyAnim, bipedLegs, BIPED, QUIRK } = await import('../shared/anim.js');
  const { enemyStep } = await import('../shared/core.js');
  const Q = Array.from({ length: 40 }, (_, i) => enemyQuirk({ type: 'ghoul', phase: i * 0.37 }));
  const sz = Q.map((q) => q.size), br = Q.map((q) => q.tint[1]), wm = Q.map((q) => q.tint[0] - q.tint[2]);
  assert.ok(Math.min(...sz) >= QUIRK.size[0] && Math.max(...sz) <= QUIRK.size[1] && Math.max(...sz) - Math.min(...sz) > 0.12, `背の高さ ${Math.min(...sz)}〜${Math.max(...sz)}`);
  assert.ok(Math.max(...br) - Math.min(...br) > 0.15 && Math.max(...wm) > 0.05 && Math.min(...wm) < -0.05, '色の明るさ・暖かさがばらつく');
  assert.equal(enemyQuirk({ type: 'imp', phase: 1.3 }).size, 1, '二本足でない雑魚は変えない');
  for (const phase of [0.3, 2.9]) {
    const e = { type: 'ghoul', face: 1, phase, x: 3, st: 'walk' }, A0 = enemyAnim(e, 0); let prev = null, slide = 0;
    for (let i = 0; i < 300; i++) { e.x += 0.6 * TICK; const A = enemyAnim(e, i * TICK), L = bipedLegs(e, A, BIPED.ghoul.amp, BIPED.ghoul.lift);
      const f = L.map((l) => ({ x: e.x + l.u * BIPED.ghoul.amp * A.size, h: l.h })); if (prev) f.forEach((ff, k) => { if (ff.h === 0 && prev[k].h === 0) slide = Math.max(slide, Math.abs(ff.x - prev[k].x)); }); prev = f; }
    assert.ok(slide < 1e-3, `大きさ ${A0.size.toFixed(2)} の滑り ${slide}`);
  }
});

test('喜怒哀楽（哀）: やられて戻った直後は兜のままでも肩を落としてうなだれ、腕を下げ、足は床のまま。光は暗い青で、時間がたてば平常に戻る', async () => {
  const { SAD, MOOD_EYE, FACE_MOOD } = await import('../shared/anim.js');
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p0 = g.player, calm = knightJoints(knightPose(p0, 1), p0.face), C = knightPose(p0, 1);
  assert.ok(!(p0.sadT > 0), '始めはしょんぼりしない');
  g.player.y = -4; for (let i = 0; i < 2000 && !(g.player.sadT > 0); i++) step(g, {});
  const p = g.player; assert.equal(p.sadT, SAD.t, '復活で sadT'); assert.ok(p.armor, '兜のまま');
  for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  while (p.sadT > SAD.t - SAD.in - 0.05) step(g, {});
  const S = knightPose(p, 1), J = knightJoints(S, p.face);
  assert.equal(S.mood, 'sad'); assert.ok(S.sad > 0.95);
  assert.ok(S.lean > C.lean + 0.2 && S.head > C.head + 0.3, `うなだれる lean ${S.lean.toFixed(2)} head ${S.head.toFixed(2)}`);
  assert.ok(J.hip[1] < calm.hip[1] - 0.03, '腰を少し落とす');
  assert.ok(J.armF[1][1] < calm.armF[1][1], '前の手は下がる');
  for (const k of ['legF', 'legB']) assert.ok(Math.abs(J[k][1][1] - calm[k][1][1]) < 0.005, `足は床の高さ ${k}`);
  assert.notEqual(MOOD_EYE.sad, MOOD_EYE.calm); assert.notEqual(MOOD_EYE.sad, MOOD_EYE.hurt); assert.equal(FACE_MOOD.sad, 'worried');
  // 走りだしても上半身だけ半分残り、時間がたてば平常
  for (let i = 0; i < 10; i++) step(g, { right: true }); const R = knightPose(p, 1); assert.ok(R.sad > 0.3 && R.sad <= 0.5 + 1e-9, `走りは半分 ${R.sad}`);
  for (let i = 0; i < 300 && p.sadT > 0; i++) step(g, {}); for (let i = 0; i < 30; i++) step(g, {});
  assert.equal(knightPose(p, 1).mood, 'calm', '時間がたてば平常');
});

test('視線（雑魚が目で追う）: 二本足の雑魚は前にいる騎士へ首を上下に向け、背中側・遠く・死んだ騎士は見ない', async () => {
  const { enemyGaze } = await import('../shared/core.js');
  const { GAZE, gazeTarget, enemyAnim } = await import('../shared/anim.js');
  const run = (e, px, py, n = 60, state = 'idle') => { const g = { player: { x: px, y: py, state } }; for (let i = 0; i < n; i++) enemyGaze(g, e); return e.gaze || 0; };
  for (const type of Object.keys(GAZE.types)) {
    const mk = () => ({ type, x: 10, y: 0, face: 1, phase: 1 });
    const same = run(mk(), 13, 0), up = run(mk(), 13, 2.5), down = run(mk(), 13, -1.5);
    assert.ok(up > same + 0.4, `${type}: 跳んだ騎士を見上げる ${up.toFixed(2)} > ${same.toFixed(2)}`);
    assert.ok(down < same - 0.15, `${type}: 下の騎士を見下ろす ${down.toFixed(2)}`);
    assert.ok(up <= GAZE.max[1] + 1e-9 && down >= GAZE.max[0] - 1e-9, '首の曲がりには限りがある');
    assert.equal(run(mk(), 7, 2.5), 0, '背中側は見ない'); assert.equal(run(mk(), 10 + GAZE.range + 1, 2.5), 0, '遠くは見ない');
    const e = mk(); run(e, 13, 2.5); const back = run(e, 13, 2.5, 30, 'dead'); assert.ok(Math.abs(back) < 0.05, '騎士が倒れたら首を戻す');
    // ゆっくり寄せる（1 歩で跳ばない）と、描画へ渡る値
    const f = mk(); run(f, 13, 2.5, 1); assert.ok(f.gaze > 0 && f.gaze < gazeTarget(f, 13, 2.5) * 0.2, '首は少しずつ向く');
    const g2 = mk(); run(g2, 13, 2.5); assert.equal(enemyAnim({ ...g2, st: 'walk', t: 0, hitT: 0 }, 0).gaze, g2.gaze);
  }
  const imp = { type: 'imp', x: 0, y: 0, face: 1 }; run(imp, 3, 2); assert.equal(imp.gaze, undefined, '二本足の 3 種だけ');
});

test('足首つま先（母指球で折れる）: かかとを上げた足は母指球で折れ、前の板（つま先）は床に平らで先端は同じ所、しゃがみ・構え・投げ・走りの蹴り出しで使う', async () => {
  const { footFlex, BALL, BONES } = await import('../shared/anim.js');
  for (const a of [0.1, 0.3, 0.55, 0.8]) {
    const F = footFlex(a, 1), ay = BONES.foot + 0.2 * Math.sin(a);
    const ball = [F.len * Math.cos(F.rear), ay - F.len * Math.sin(F.rear)], tip = [ball[0] + (0.2 - BALL) * Math.cos(F.fore), ball[1] - (0.2 - BALL) * Math.sin(F.fore)];
    assert.ok(Math.abs(ball[1] - BONES.foot) < 1e-9 && Math.abs(F.fore) < 1e-12, `母指球は床・前の板は平ら a=${a}`);
    assert.ok(Math.abs(tip[0] - 0.2 * Math.cos(a)) < 1e-9 && Math.abs(tip[1] - BONES.foot) < 1e-9, `つま先の先端は折らない時と同じ所 a=${a}`);
    assert.ok(F.rear > a && F.len >= BALL, '後ろの板は足首角より立つ');
    const N = footFlex(a, 0); assert.ok(N.rear === a && N.fore === a && N.len === BALL, '折らなければ 1 枚の板');
  }
  assert.deepEqual(footFlex(-0.3, 1), { rear: -0.3, len: BALL, fore: -0.3 }, 'つま先を上げる向き（着く前・かかと着き）は折らない');
  // ポーズ: しゃがみの後ろの足は折る、待機は折らない
  const g = createGame({ noEnemies: true, stage: 0 }); for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {});
  const p = g.player; assert.equal(knightPose(p, 1).flexB, 0);
  for (let i = 0; i < 30; i++) step(g, { down: true }); const C = knightPose(p, 1); assert.equal(p.state, 'crouch'); assert.ok(C.flexB === 1 && C.ankB > 0.5 && C.flexF === 0, 'しゃがみは後ろの足を母指球で折る');
  // 走り: 蹴り出しで後ろへ伸びた足は折れる瞬間がある
  for (let i = 0; i < 10; i++) step(g, {}); let seen = 0; for (let i = 0; i < 60; i++) { step(g, { right: true }); const P = knightPose(p, i * TICK); if ((P.flexF > 0.2 && P.ankF > 0.15) || (P.flexB > 0.2 && P.ankB > 0.15)) seen++; }
  assert.ok(seen >= 4, `走りの蹴り出しで母指球に乗る ${seen} 歩`);
});

test('走り（接地の長さ）: つま先は着いてから半歩の 0.66 まで床の同じ所に止まり（蹴り出しの間につま先が床を滑らない。離れる前の 0.06 はキーへ戻す混ぜ）、止まっている接地は 1 周期の 22% 以上', async () => {
  const { BONES, STRIDE, PLANT_END } = await import('../shared/anim.js');
  const { PLAYER } = await import('../shared/config.js');
  const V = PLAYER.speed; let on = 0, n = 0, prev = null, slide = 0, lastK = 0, prevToeOn = false;
  for (let i = 0; i < 600; i++) {
    const t = i / 120, wp = 5 + V * t, p = { state: 'run', st: 1, x: wp, y: 0, face: 1, armor: true, walkPhase: wp, vx: V, vy: 0, ground: true, prev: 'run', landT: 0, throwT: 0, look: 0, lookK: 0 };
    const P = knightPose(p, t), J = knightJoints(P, 1), ank = J.legF[1], a = P.ankF || 0, toe = [ank[0] + 0.2 * Math.cos(a) + wp, ank[1] - 0.2 * Math.sin(a)];
    const c = Math.min(toe[1], ank[1]) < BONES.foot + 0.003;
    if (c && prev) { const d = Math.abs(toe[0] - prev); if (d < 0.004) { on++; if (P.runK > lastK && P.runK < 0.9) lastK = Math.max(lastK, P.runK); } else if (P.runK < PLANT_END - 0.06 && toe[1] < BONES.foot + 0.003 && prevToeOn) slide = Math.max(slide, d); }
    prev = c ? toe[0] : null; prevToeOn = toe[1] < BONES.foot + 0.003; n++;
  }
  assert.ok(on / n >= 0.22, `止まっている接地 ${(on / n * 100).toFixed(1)}%`);
  assert.ok(lastK >= 0.66, `つま先が床に止まっている最後の位置 ${lastK.toFixed(2)}`);
  assert.ok(slide < 0.004, `接地の間のつま先の滑り ${(slide * 100).toFixed(2)}cm/コマ`);
  assert.ok(STRIDE > 0);
});

test('やられ（落ちる・沈む）: 穴・溶岩・水に落ちたときは倒れずに腕を上へ振ってもがき（原因ごとに速さが違う）、敵に打たれたときは従来どおり倒れる', async () => {
  const { SINK } = await import('../shared/anim.js');
  const pose = (cause, t, hitBack = false) => knightPose({ state: 'dead', st: t, deadT: t, cause, hitBack, x: 0, y: 0, face: 1, armor: true, walkPhase: 0, vx: 0, vy: 0, ground: false, prev: 'run', landT: 0, throwT: 0, look: 0, lookK: 0 }, t);
  const rate = {};
  for (const cause of ['pit', 'lava', 'water']) {
    let lo = 9, hi = -9, sw = 0, prev = null, lean = 0;
    for (let i = 12; i < 60; i++) { const P = pose(cause, i / 60); lo = Math.min(lo, P.armF[0]); hi = Math.max(hi, P.armF[0]); lean = Math.max(lean, Math.abs(P.lean)); if (prev !== null && Math.sign(P.armF[0] - prev[0]) !== Math.sign(prev[1]) ) sw++; prev = [P.armF[0], P.armF[0] - (prev ? prev[0] : 0)]; assert.ok(Number.isFinite(P.armF[0]) && Number.isFinite(P.legF[1]), `${cause} 数`); }
    assert.ok(lo > 1.7, `${cause} 腕を頭の上へ ${lo.toFixed(2)}`);
    assert.ok(hi - lo > 0.5, `${cause} 腕を振り回す ${(hi - lo).toFixed(2)}`);
    assert.ok(lean < 0.6, `${cause} 倒れない（前傾 ${lean.toFixed(2)}）`);
    assert.equal(pose(cause, 0.5).sink, 1);
    rate[cause] = sw;
  }
  assert.ok(rate.lava > rate.pit && rate.pit > rate.water, `もがく速さ 溶岩 ${rate.lava}・穴 ${rate.pit}・水 ${rate.water}`);
  const L = pose('lava', 0.08), Pp = pose('pit', 0.08); assert.ok(L.armF[0] > Pp.armF[0] - 0.4 && L.lean < Pp.lean, '溶岩は最初に跳ね上がって反る');
  const hit = pose('enemy', 0.7); assert.ok(Math.abs(hit.lean) > 1.2 && hit.dead > 0.9 && !hit.sink, '打たれたときは倒れる');
  assert.ok(SINK.pit && SINK.lava && SINK.water);
});

// 四足（肩甲骨・骨盤・背骨）: 脚の付け根は足先が前へ出ると前・下へ、後ろへ蹴ると後ろ・上へ動き（前足が大きい）、
// 駆け足では脚を体の下へ集めると背が丸まり、伸ばすと反る。歩きはほとんどしならない
test('四足（肩甲骨・骨盤・背骨）: 脚の付け根が脚の振りについて動き、駆け足で背骨がしなる', async () => {
  const { beastLegs, beastLegJoints, scapShift, SCAP, BEAST } = await import('../shared/anim.js');
  const span = { front: [9, -9], back: [9, -9] }; let fMin = 9, fMax = -9, wMax = 0;
  for (const st of ['idle', 'charge']) for (let x = 0; x < 6; x += 0.01) {
    const G = beastLegs({ st, face: 1 }, { walk: x * 2.2 });
    if (st === 'charge') { fMin = Math.min(fMin, G.flex); fMax = Math.max(fMax, G.flex); } else wMax = Math.max(wMax, Math.abs(G.flex));
    [[-0.4, 0], [0.6, 2]].forEach(([lx, ph]) => {
      const L = G[ph], front = lx > 0, hip0 = [lx, 0.55], paw = [lx + L.dx, 0.03 + L.h], J = beastLegJoints(hip0, paw, front, L.sw), k = front ? 'front' : 'back';
      assert.deepEqual(J[0], scapShift(hip0, paw, front), '付け根は scapShift の位置');
      const s = J[0][0] - lx; span[k][0] = Math.min(span[k][0], s); span[k][1] = Math.max(span[k][1], s);
      if (L.dx > 0.05) assert.ok(J[0][0] > lx && J[0][1] < 0.55, `${k} 足先が前なら付け根も前・下`);
      if (L.dx < -0.05) assert.ok(J[0][0] < lx && J[0][1] > 0.55, `${k} 足先が後ろなら付け根も後ろ・上`);
    });
  }
  const fr = span.front[1] - span.front[0], bk = span.back[1] - span.back[0];
  assert.ok(fr > 0.08 && fr <= 2 * SCAP.front[0] + 1e-9, `肩甲骨の前後の動き ${fr.toFixed(3)}u`);
  assert.ok(bk > 0.04 && bk < fr, `骨盤の動きは肩より小さい ${bk.toFixed(3)}u`);
  assert.ok(fMax > 0.8 * BEAST.gallop.flex && fMin < -0.8 * BEAST.gallop.flex, `駆け足で背が丸まり・反る ${fMin.toFixed(3)}〜${fMax.toFixed(3)}`);
  assert.ok(wMax <= BEAST.walk.flex + 1e-9, '歩きはほとんどしならない');
});

// 大きさ速さ（見た目の物の重力）: 破片・土くれ・水しぶき・マントは騎士と同じ世界の重力で落ちる（以前は 18・16 で騎士 24 よりゆっくりで、物ごとに大きさの見え方がずれた）
test('大きさ速さ（見た目の物の重力）: 破片・マントは騎士と同じ重力で落ちる', async () => {
  const { WORLD_G } = await import('../shared/anim.js');
  const { CAPE } = await import('../shared/cape.js');
  const { PLAYER } = await import('../shared/config.js');
  const fs = await import('node:fs');
  assert.equal(WORLD_G, PLAYER.gravity); assert.equal(CAPE.grav, WORLD_G);
  const r2 = fs.readFileSync(new URL('../play2d/render.js', import.meta.url), 'utf8'), r3 = fs.readFileSync(new URL('../play3d/render3d.js', import.meta.url), 'utf8');
  assert.match(r2, /q\.kind === 'streak' \? 2 : WORLD_G/, '2D の粒の既定（破片・土くれ）は世界の重力');
  assert.ok(!/vy -= 18 \* dt/.test(r3), '3D の鎧の破片に 18 が残っていない');
  const adds = [...r3.matchAll(/add\(e\.[xy][^;]*?, (\d+|WORLD_G)\)/g)].map((m) => m[1]);
  assert.ok(adds.length >= 5 && !adds.includes('18'), `3D の破片の重力 ${adds.join(',')}`);
});

// 走り（体の上下と重力）: 走りの宙の間の腰は世界の重力で落ちる放物線に近く（平均の加速度が WORLD_G の 8〜11 割）、
// いちばん低いのは接地のまん中（±0.05）。止まっている接地は同じ歩数（毎秒 4 歩）の人の走り（接地 0.11〜0.13 秒・約 23〜26%）の範囲
test('走り（体の上下と重力）: 宙の間は世界の重力で落ち、接地のまん中でいちばん低い', async () => {
  const A = await import('../shared/anim.js');
  const { PLAYER } = await import('../shared/config.js');
  const T = A.STRIDE / 2 / PLAYER.speed, f = (x) => A.runBob(((x % 1) + 1) % 1);
  let s = 0, n = 0; for (let v = A.PLANT_END; v < 1 + A.STEP_U; v += 0.005) { const h = 1e-3; s += (f(v + h) - 2 * f(v) + f(v - h)) / (h * h) / (T * T); n++; }
  const acc = s / n; assert.ok(acc < -0.8 * A.WORLD_G && acc > -1.1 * A.WORLD_G, `宙の腰の加速度 ${acc.toFixed(1)}u/s²（重力 ${A.WORLD_G}）`);
  let lo = 9, lv = 0; for (let v = 0; v < 1; v += 0.005) { const b = A.runBob(v); if (b < lo) { lo = b; lv = v; } }
  assert.ok(Math.abs(lv - (A.STEP_U + A.PLANT_END) / 2) <= 0.05, `いちばん低いのは接地のまん中 (${lv.toFixed(2)})`);
  assert.ok(Math.abs(1 / (2 * T) * 2 - 4) < 0.2, `毎秒 ${(1 / T).toFixed(2)} 歩`);
});
