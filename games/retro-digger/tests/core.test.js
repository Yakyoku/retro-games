// 重要なルールの自動テスト（node --test）。描画・音・ブラウザには依存しない部分。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES, DIFFICULTIES, rockScore, TUNE3D } from '../shared/config.js';
import { makeInflate, inflateAir, inflateUpdate, makePump, pumpTick, makeScore, scoreDig, makeRockState, rockLoosen, rockTick, rockLand, rockAddKill } from '../shared/rules.js';
import { STAGES_2D, STAGES_3D, parse2D, parse3D } from '../shared/stages.js';
import { createGame2D, step, edgeOpen } from '../shared/game2d.js';
import { createGame3D, step3d, tryStep, slideMove, raycastCells, cellCenter, digCell, aimInfo } from '../shared/game3d.js';

const tick = RULES.tick;
const run = (fn, sec) => { for (let i = 0; i < Math.round(sec / tick); i++) fn(); };

test('推奨初期設定（難易度ごとの残機・送気回数・予兆）', () => {
  assert.deepEqual(['easy', 'normal', 'hard'].map((d) => DIFFICULTIES[d].lives), [5, 3, 2]);
  assert.deepEqual(['easy', 'normal', 'hard'].map((d) => DIFFICULTIES[d].pumpsToPop), [3, 4, 5]);
  assert.deepEqual(['easy', 'normal', 'hard'].map((d) => DIFFICULTIES[d].warn), [1.0, 0.8, 0.6]);
  assert.equal(RULES.pumpInterval, 0.30); assert.equal(RULES.respawnGuard, 1.5);
});

test('落石の得点は 300×n×n（0 体なら 0）', () => {
  assert.deepEqual([0, 1, 2, 3].map(rockScore), [0, 300, 1200, 2700]);
});

test('膨張: 最終送気から 1.0 秒後に収縮開始、その後 0.5 秒ごとに 1 段階', () => {
  const inf = makeInflate();
  inflateAir(inf, 4); inflateAir(inf, 4);
  assert.equal(inf.stage, 2);
  let t = 0, events = [];
  while (inf.stage > 0 && t < 5) { const r = inflateUpdate(inf, tick); t += tick; if (r) events.push([r, +t.toFixed(2)]); }
  assert.equal(events[0][0], 'deflate'); assert.ok(Math.abs(events[0][1] - 1.5) < 0.03, `1 段階目 ${events[0][1]}`);
  assert.equal(events[1][0], 'recovered'); assert.ok(Math.abs(events[1][1] - 2.0) < 0.03);
});
test('膨張: 接続中は縮まない', () => {
  const inf = makeInflate(); inflateAir(inf, 4); inf.attached = true;
  run(() => inflateUpdate(inf, tick), 3);
  assert.equal(inf.stage, 1);
});

test('ポンプ: 連打でも長押しでも、送気は 0.30 秒より速くならない（二重に加速しない）', () => {
  for (const style of ['hold', 'mash']) {
    const enemy = { inf: makeInflate() };
    const p = makePump();
    const hooks = { advance: () => ({ hit: enemy, blocked: false }), valid: () => true, inflate: (e) => e.inf };
    const airs = [];
    let t = 0;
    for (let i = 0; i < Math.round(3 / tick); i++) {
      // mash: 2 tick ごとに押す／離す（毎秒 15 回）。hold: 押しっぱなし
      const pump = style === 'hold' ? true : (i % 4 < 2);
      pumpTick(p, { pump, moving: false }, tick, { range: 3, speed: 100, interval: RULES.pumpInterval, max: 99 }, hooks, (type) => { if (type === 'pump-air' || type === 'pop') airs.push(t); });
      t += tick;
    }
    for (let i = 1; i < airs.length; i++) assert.ok(airs[i] - airs[i - 1] >= RULES.pumpInterval - 1e-6, `${style}: 間隔 ${airs[i] - airs[i - 1]}`);
    assert.ok(airs.length >= 8, `${style}: 3 秒で ${airs.length} 回`);
  }
});

test('掘削: 同じセルは 1 回だけ 10 点', () => {
  const sc = makeScore();
  assert.equal(scoreDig(sc, '0:1:1'), 10); assert.equal(scoreDig(sc, '0:1:1'), 0); assert.equal(sc.score, 10);
});

test('岩: 支え喪失 → 予兆 → 落下 → 着地。得点は 1 回だけ', () => {
  const r = makeRockState(); const ev = [];
  assert.ok(rockLoosen(r)); assert.ok(!rockLoosen(r));
  run(() => rockTick(r, tick, 0.8, (t) => ev.push(t)), 0.85);
  assert.equal(r.state, 'fall');
  rockAddKill(r, 'a'); rockAddKill(r, 'b'); rockAddKill(r, 'a');
  assert.equal(rockLand(r, () => {}), 1200);
  assert.equal(rockLand(r, () => {}), 0);
});

test('ステージ: 2D・3D とも 6 面、3 種類の地層、開始位置と敵がある', () => {
  assert.equal(STAGES_2D.length, 6); assert.equal(STAGES_3D.length, 6);
  for (const set of [STAGES_2D, STAGES_3D]) assert.deepEqual([...new Set(set.map((s) => s.theme))].sort(), ['crystal', 'soil', 'volcano']);
  for (const st of STAGES_2D) {
    assert.ok(st.map.every((r) => r.length === 14) && st.map.length === 16, st.name);
    const b = parse2D(st); assert.ok(b.start, st.name); assert.ok(b.enemies.length >= 3, st.name);
    for (const r of b.rocks) assert.ok(!b.open[r.r * b.cols + r.c], `${st.name}: 岩は土の中`);
    // 敵の初期位置は主人公から通路で 5 歩以上（または、つながっていない）
    const dist = bfs2d(b, b.start);
    for (const e of b.enemies) { const d = dist[e.r * b.cols + e.c]; assert.ok(d < 0 || d >= 5, `${st.name}: 敵が開始位置に近すぎる (${d})`); }
  }
  for (const st of STAGES_3D) {
    assert.ok(st.map.every((r) => r.length === 13) && st.map.length === 13, st.name);
    const m = parse3D(st); assert.ok(m.start, st.name); assert.ok(m.enemies.length >= 3, st.name);
    for (const r of m.rocks) assert.ok(r.supports.length >= 1, `${st.name}: 岩 (${r.x},${r.z}) に支えがない`);
    for (const e of m.enemies) assert.ok(Math.abs(e.x - m.start.x) + Math.abs(e.z - m.start.z) >= 3, `${st.name}: 敵が近すぎる`);
  }
  // 敵の数だけでなく、火炎型が 5・6 面で増える
  const fires = STAGES_2D.map((s) => parse2D(s).enemies.filter((e) => e.type === 'fire').length);
  assert.ok(fires[4] >= 2 && fires[5] >= 2 && fires[0] === 0);
});
function bfs2d(b, s) {
  const d = new Int16Array(b.rows * b.cols).fill(-1); const q = [[s.c, s.r]]; d[s.r * b.cols + s.c] = 0;
  for (let i = 0; i < q.length; i++) { const [c, r] = q[i]; for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nc = c + dc, nr = r + dr; if (nc < 0 || nr < 0 || nc >= b.cols || nr >= b.rows || d[nr * b.cols + nc] >= 0 || !edgeOpen(b, c, r, nc, nr)) continue; d[nr * b.cols + nc] = d[r * b.cols + c] + 1; q.push([nc, nr]); } }
  return d;
}

test('2D: 掘ると通路とつながりができ、得点が入る', () => {
  const g = createGame2D({ difficulty: 'easy' });
  run(() => step(g, { dir: 'left', pump: false }), 2.2);
  assert.ok(g.score.score >= 30, `得点 ${g.score.score}`);
  const P = g.player; const c = Math.round(P.x), r = Math.round(P.y);
  assert.ok(edgeOpen(g.board, c, r, c + 1, r));
});

test('2D: 曲がるときは格子に寄せてから曲がる（角に引っ掛からない）', () => {
  const g = createGame2D({ difficulty: 'easy' });
  run(() => step(g, { dir: 'left', pump: false }), 1.3); // 開始の待ち 1.2 秒＋少し
  const x0 = g.player.x;
  run(() => step(g, { dir: 'down', pump: false }), 0.5);
  assert.equal(g.player.x, Math.round(g.player.x), '列にそろってから下へ');
  assert.ok(g.player.y > 7.5); assert.ok(Math.abs(g.player.x - x0) <= 0.5);
});

test('2D: 膨らんで止まっている敵に触れてもミスにならない／動く敵に触れると 1 回だけミス', () => {
  const g = createGame2D({ difficulty: 'normal' });
  run(() => step(g, { dir: null, pump: false }), 1.3);
  const e = g.enemies[0]; e.state = 'inflated'; e.inf.stage = 2; e.inf.attached = true;
  e.x = g.player.x; e.y = g.player.y;
  run(() => step(g, { dir: null, pump: false }), 0.2);
  assert.equal(g.phase, 'play');
  e.inf.stage = 0; e.inf.attached = false; e.state = 'walk'; e.x = g.player.x; e.y = g.player.y; e.tx = e.x; e.ty = e.y;
  const lives = g.lives; let misses = 0;
  run(() => { step(g, { dir: null, pump: false }); misses += g.events.filter((x) => x.type === 'miss').length; }, RULES.missDuration + 0.5);
  assert.equal(misses, 1); assert.equal(g.lives, lives - 1);
  assert.ok(g.player.guard > 0, '復活直後は保護');
});

test('2D: 全滅でクリア＋1000 点、倒した敵からは当たらない', () => {
  const g = createGame2D({ difficulty: 'normal' });
  run(() => step(g, { dir: null, pump: false }), 1.3);
  const s0 = g.score.score;
  for (const e of g.enemies) { e.alive = false; e.state = 'pop'; e.x = g.player.x; e.y = g.player.y; }
  step(g, { dir: null, pump: false });
  assert.equal(g.phase, 'clear'); assert.equal(g.score.score, s0 + 1000);
});

test('2D: 岩の下を掘って離れると、予兆の後に落ちて下の敵を倒す（300 点）', () => {
  const g = createGame2D({ difficulty: 'normal', stageIndex: 0 });
  const b = g.board; const rk = g.rocks.find((r) => r.c === 2 && r.r === 3);
  // 岩の真下を通路にし、敵を 1 体その下に置く
  for (const r of [4, 5]) b.open[r * b.cols + 2] = 1;
  const e = g.enemies[0]; e.x = 2; e.y = 5; e.tx = 2; e.ty = 5; e.state = 'inflated'; e.inf.stage = 1; e.inf.attached = true;
  g.phase = 'play';
  const s0 = g.score.score;
  run(() => step(g, { dir: null, pump: false }), 2.5);
  assert.notEqual(rk.state, 'held'); assert.equal(e.alive, false); assert.equal(e.state, 'crushed');
  assert.equal(g.score.score - s0 >= 300, true);
});

test('3D: 1 歩の移動は壁と敵を通り抜けない', () => {
  const g = createGame3D({ difficulty: 'normal' });
  const P = g.player;
  // 北（-z）は 2 セル先まで坑道、その先は岩の位置。西（-x）は土
  const w = tryStep(g, -1, 0, 1.2);
  assert.ok(!w || w.x - TUNE3D.playerRadius >= Math.floor(P.x / TUNE3D.cell) * TUNE3D.cell - 1e-6, '土の壁の中へは入らない');
  const e = g.enemies[0]; e.x = P.x; e.z = P.z - 1.0; e.state = 'walk';
  const s = tryStep(g, 0, -1, 1.2);
  assert.ok(!s || s.z > e.z + 0.5, '敵の手前で止まる');
});

test('3D: 視線は土のセルで止まり、外周の岩盤は掘れない', () => {
  const g = createGame3D({ difficulty: 'normal' });
  const P = g.player;
  const hit = raycastCells(g, [P.x, 1.5, P.z], [-1, 0, 0], 10);
  assert.ok(hit && hit.diggable && hit.t < 1.3);
  assert.ok(digCell(g, hit.gx, hit.gz)); assert.ok(!digCell(g, hit.gx, hit.gz), '同じセルは二度掘れない');
  // 1 面の 5 行目、東端の坑道 (11,5) から東へ: (12,5) は掘れる土、その先 (13,5) は外周の岩盤
  const [ex, ez] = cellCenter(11, 5);
  const h1 = raycastCells(g, [ex, 1.5, ez], [1, 0, 0], 10); assert.ok(h1 && h1.diggable && h1.gx === 12);
  digCell(g, 12, 5);
  const h2 = raycastCells(g, [ex, 1.5, ez], [1, 0, 0], 10); assert.ok(h2 && !h2.diggable && h2.gx === 13);
});

test('3D: 支えを掘ると岩が落ち、同じセルの敵 2 体で 1200 点（重複なし）', () => {
  const g = createGame3D({ difficulty: 'easy' });
  const rk = g.rocks[0];
  const [cx, cz] = cellCenter(rk.gx, rk.gz);
  g.phase = 'play';
  for (const e of g.enemies.slice(0, 2)) { e.x = cx + 0.3; e.z = cz; e.state = 'inflated'; e.inf.stage = 1; e.inf.attached = true; }
  const P = g.player; P.x = P.bx = cellCenter(rk.gx + 3, rk.gz)[0]; P.z = P.bz = cz; // 岩から離れた場所
  for (const i of rk.supports) digCell(g, i % g.map.w, (i / g.map.w) | 0);
  const s0 = g.score.score; let crush = 0;
  run(() => { step3d(g, { move: null, step: null, aim: null, trigger: false }); crush += g.events.filter((x) => x.type === 'rock-crush').length; }, 2.5);
  assert.equal(crush, 1); assert.equal(g.score.score - s0, 1200);
});

test('3D: ミス中・クリア後に二重のミスが起きない', () => {
  const g = createGame3D({ difficulty: 'normal' });
  run(() => step3d(g, { trigger: false }), 1.1);
  const P = g.player; let misses = 0;
  for (const e of g.enemies) { e.x = P.bx; e.z = P.bz; e.state = 'walk'; }
  run(() => { step3d(g, { trigger: false }); misses += g.events.filter((x) => x.type === 'miss').length; }, 1.0);
  assert.equal(misses, 1);
});

test('3D の縮尺はメートル基準（1 セル 2.4m・天井 2.7m）', () => { assert.equal(TUNE3D.cell, 2.4); assert.equal(TUNE3D.height, 2.7); });

test('緊張の高まり: 一定時間で「いそげ」、残り 1 体で「のこり 1 体」、敵が速くなる（2D・3D）', () => {
  for (const make of [() => createGame2D({ difficulty: 'normal' }), () => createGame3D({ difficulty: 'normal' })]) {
    const g = make(); const stepFn = g.mode === '2d' ? (x) => step(x, { dir: null, pump: false }) : (x) => step3d(x, { trigger: false });
    const ev = [];
    for (let i = 0; i < Math.round((RULES.hurryAt.normal + 1.5) / RULES.tick); i++) { g.player.guard = 99; stepFn(g); for (const e of g.events) ev.push(e.type); }
    assert.ok(ev.includes('hurry'), g.mode + ': hurry'); assert.equal(ev.filter((t) => t === 'hurry').length, 1);
    assert.equal(g.tension, RULES.hurryMul);
    g.enemies.slice(1).forEach((e) => { e.alive = false; e.state = 'pop'; });
    g.player.guard = 99; stepFn(g);
    assert.ok(g.events.some((e) => e.type === 'last-one'), g.mode + ': last-one');
    assert.ok(Math.abs(g.tension - RULES.hurryMul * RULES.lastMul) < 1e-9);
  }
});

test('3D: 照準の吸着 — 遠くの敵を少し外して狙ってもポンプの対象になる（土の壁が手前なら掘るが優先）', () => {
  const g = createGame3D({ difficulty: 'normal', stageIndex: 0 });
  // 1 面 5 行目の東西の坑道 (3..11,5)。西端 (3,5) から東を見る。敵を (8,5)（約 12m 先）→ 射程内に (6,5)（約 7.2m）
  const [ox, oz] = cellCenter(3, 5); const e = g.enemies[0]; [e.x, e.z] = cellCenter(6, 5); e.state = 'walk';
  const yaw9 = 9 * Math.PI / 180; const o = [ox, 1.5, oz];
  const dirTo = (dx, dy, dz) => { const L = Math.hypot(dx, dy, dz); return [dx / L, dy / L, dz / L]; };
  const v = dirTo(e.x - ox, 0.75 - 1.5, e.z - oz);
  const off = [v[0] * Math.cos(yaw9) - v[2] * Math.sin(yaw9), v[1], v[0] * Math.sin(yaw9) + v[2] * Math.cos(yaw9)];
  const a = aimInfo(g, o, off);
  assert.equal(a.kind, 'pump'); assert.equal(a.enemy, e);
  const far = [v[0] * Math.cos(0.6) - v[2] * Math.sin(0.6), v[1], v[0] * Math.sin(0.6) + v[2] * Math.cos(0.6)];
  assert.notEqual(aimInfo(g, o, far).enemy, e, '大きく外せば吸着しない');
});

test('2D の固有の仕掛け: 3 面・6 面の 2 段に重なった岩は、下が落ちると上も予兆の後に続いて落ちる', () => {
  for (const [st, col, top] of [[2, 11, 8], [5, 6, 11]]) {
    const g = createGame2D({ difficulty: 'normal', stageIndex: st }); const b = g.board; g.phase = 'play';
    const upper = g.rocks.find((r) => r.c === col && r.r === top), lower = g.rocks.find((r) => r.c === col && r.r === top + 1);
    assert.ok(upper && lower, `${st + 1} 面に 2 段の岩`);
    b.open[(top + 2) * b.cols + col] = 1; b.version++;
    g.player.x = 0; g.player.y = 0;
    const order = [];
    for (let i = 0; i < 600; i++) { g.player.guard = 99; step(g, { dir: null, pump: false }); for (const e of g.events) if (e.type === 'rock-fall') order.push(e.rock === lower ? 'lower' : e.rock === upper ? 'upper' : 'other'); }
    assert.deepEqual(order.filter((x) => x !== 'other'), ['lower', 'upper']);
    assert.notEqual(upper.state, 'held');
  }
});

test('3D の固有の仕掛け: 3 面は 1 本の支えを 2 つの岩が分け合い、掘ると 2 つ同時に揺れて落ちる', () => {
  const g = createGame3D({ difficulty: 'normal', stageIndex: 2 }); g.phase = 'play';
  const m = g.map; const s = 7 * m.w + 3;
  const pair = g.rocks.filter((r) => r.supports.length === 1 && r.supports[0] === s);
  assert.equal(pair.length, 2);
  digCell(g, 3, 7);
  const P = g.player; P.x = P.bx = cellCenter(10, 1)[0]; P.z = P.bz = cellCenter(10, 1)[1];
  step3d(g, { trigger: false });
  assert.ok(pair.every((r) => r.state === 'loose'));
  for (let i = 0; i < 120; i++) { g.player.guard = 99; step3d(g, { trigger: false }); }
  assert.ok(pair.every((r) => r.state === 'landed' || r.state === 'gone'));
});

test('2D: 曲がり角の先行受付 — 右へ進む途中で上を 2 tick だけ押して離しても、列にそろってから上へ曲がる', () => {
  const g = createGame2D({ difficulty: 'easy' }); g.phase = 'play';
  const P = g.player;
  for (let i = 0; i < 10; i++) step(g, { dir: 'right', pump: false });
  assert.ok(P.x % 1 > 0.05, `セルの途中 ${P.x}`);
  const y0 = P.y;
  step(g, { dir: 'up', pump: false }); step(g, { dir: 'up', pump: false });
  for (let i = 0; i < 12; i++) step(g, { dir: null, pump: false });
  assert.equal(P.x, Math.round(P.x), '列にそろう'); assert.ok(P.y < y0, '上へ曲がった'); assert.equal(P.face, 'up');
  // 止まったあとは勝手に動き続けない
  const y1 = P.y; for (let i = 0; i < 30; i++) step(g, { dir: null, pump: false }); assert.equal(P.y, y1);
});

test('3D の固有の仕掛け: 6 面の支えが 2 本の岩は、1 本目で「きしむ」だけ、2 本目で落ちる', () => {
  const g = createGame3D({ difficulty: 'normal', stageIndex: 5 }); g.phase = 'play';
  const r = g.rocks.find((k) => k.supports.length === 2); assert.ok(r, '支えが 2 本の岩がある');
  const m = g.map; const P = g.player; P.x = P.bx = cellCenter(10, 11)[0]; P.z = P.bz = cellCenter(10, 11)[1];
  const ev = []; const tick = () => { g.player.guard = 99; step3d(g, { trigger: false }); for (const e of g.events) ev.push(e.type); };
  digCell(g, r.supports[0] % m.w, (r.supports[0] / m.w) | 0); for (let i = 0; i < 60; i++) tick();
  assert.equal(r.state, 'held'); assert.equal(ev.filter((t) => t === 'rock-creak').length, 1);
  digCell(g, r.supports[1] % m.w, (r.supports[1] / m.w) | 0); tick();
  assert.equal(r.state, 'loose');
});

test('2D の固有の仕掛け: 4 面の縦の通路の真上の岩は、下を掘ると通路を一気に落ちて、途中の敵をまとめて倒す', () => {
  const g = createGame2D({ difficulty: 'normal', stageIndex: 3 }); const b = g.board; g.phase = 'play';
  const rk = g.rocks.find((r) => r.c === 4 && r.r === 2); assert.ok(rk);
  b.open[3 * b.cols + 4] = 1; b.version++;
  g.player.x = 12; g.player.y = 0;
  const [e1, e2] = g.enemies; Object.assign(e1, { x: 4, y: 6, tx: 4, ty: 6, state: 'wait', wake: 99 }); Object.assign(e2, { x: 4, y: 9, tx: 4, ty: 9, state: 'wait', wake: 99 });
  let crush = 0; for (let i = 0; i < 400; i++) { g.player.guard = 99; step(g, { dir: null, pump: false }); for (const e of g.events) if (e.type === 'rock-crush') crush = e.count; }
  assert.equal(crush, 2); assert.ok(rk.y >= 9.9, `通路の下まで落ちる ${rk.y}`);
});

test('2D: どの面でも、開始時の岩の真下は土（面の開始直後に勝手に落ちない）', () => {
  for (const st of STAGES_2D) {
    const b = parse2D(st);
    for (const r of b.rocks) assert.ok(r.r + 1 >= b.rows || !b.open[(r.r + 1) * b.cols + r.c], `${st.name}: 岩 (${r.r},${r.c}) の真下が通路`);
    const g = createGame2D({ stageIndex: STAGES_2D.indexOf(st) }); g.phase = 'play';
    for (let i = 0; i < 120; i++) { g.player.guard = 99; step(g, { dir: null, pump: false }); }
    assert.ok(g.rocks.every((r) => r.state === 'held'), `${st.name}: 何もしないのに岩が動いた`);
  }
});

test('2D: 斜め隣（角が触れるだけ）の敵ではミスにならない／重なればミス', () => {
  const g = createGame2D({ difficulty: 'normal' }); g.phase = 'play';
  const P = g.player, e = g.enemies[0];
  Object.assign(e, { x: P.x + 0.6, y: P.y + 0.6, tx: P.x + 0.6, ty: P.y + 0.6, state: 'walk', wake: 0 });
  g.player.guard = 0; step(g, { dir: null, pump: false });
  assert.equal(g.phase, 'play');
  Object.assign(e, { x: P.x + 0.3, y: P.y, tx: P.x + 0.3, ty: P.y }); step(g, { dir: null, pump: false });
  assert.equal(g.phase, 'miss');
});

test('2D: 土を通り抜けた敵は、主人公から 2 マス以上離れた所でしか実体に戻らない', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const g = createGame2D({ difficulty: 'normal', stageIndex: 4, seed });
    let minLand = 99;
    for (let i = 0; i < 150 / RULES.tick; i++) {
      g.player.guard = 99; step(g, { dir: ['left', 'down', 'right', 'up', null][((i / 90) | 0) % 5], pump: false });
      for (const ev of g.events) if (ev.type === 'ghost-off') minLand = Math.min(minLand, Math.abs(ev.enemy.x - g.player.x) + Math.abs(ev.enemy.y - g.player.y));
      if (g.phase !== 'play' && g.phase !== 'ready') break;
    }
    assert.ok(minLand >= 1.99, `seed ${seed}: ${minLand}`);
  }
});

test('2D: 土をはさんだ真下の敵には当たらない（掘り破るまでミスにならない）・通路でつながれば当たる', async () => {
  const { createGame2D, step } = await import('../shared/game2d.js');
  const { makeScore } = await import('../shared/rules.js');
  const g = createGame2D({ difficulty: 'normal', stageIndex: 0, score: makeScore(), seed: 1 });
  g.phase = 'play'; g.player.guard = 0;
  const P = g.player, b = g.board;
  // 主人公の真下 1 セルの土の中に敵を置く（間の通路は閉じている）
  const c = Math.round(P.x), r = Math.round(P.y);
  b.open[(r + 1) * b.cols + c] = 1; b.v[r * b.cols + c] = 0;
  const e = g.enemies[0]; Object.assign(e, { x: c, y: r + 0.56, tx: c, ty: r + 0.56, state: 'walk', wake: 0 });
  for (const o of g.enemies.slice(1)) o.alive = false;
  P.y = r; step(g, { dir: null, pump: false });
  assert.notEqual(g.phase, 'miss', '土をはさむと当たらない');
  b.v[r * b.cols + c] = 1; Object.assign(e, { x: c, y: r + 0.56, tx: c, ty: r + 0.56 });
  step(g, { dir: null, pump: false });
  assert.equal(g.phase, 'miss', '通路でつながると当たる');
});

test('3D 面5: 黒い岩盤は掘れず、狙うと hard になる', () => {
  const g = createGame3D({ stageIndex: 4 });
  const m = g.map; const i = 9 * m.w + 6;
  assert.equal(m.hard[i], 1); assert.equal(m.solid[i], 1);
  assert.equal(digCell(g, 6, 9), false); assert.equal(m.solid[i], 1);
  const S = TUNE3D.cell; const a = aimInfo(g, [5.4 * S, 1.6, 9.5 * S], [1, 0, 0]);
  assert.equal(a.kind, 'hard'); assert.equal(a.dig, null);
});

test('3D: 揺れている岩の真下にいると rock-overhead が 1 回だけ出る', () => {
  const g = createGame3D({ stageIndex: 0 });
  const r = g.rocks[0]; for (const i of r.supports) g.map.solid[i] = 0;
  g.phase = 'play'; const P = g.player; P.x = P.bx = r.x; P.z = P.bz = r.z;
  let n = 0;
  for (let k = 0; k < 30; k++) { g.events.length = 0; step3d(g, { move: [0, 0], aim: null, trigger: false }); P.x = P.bx = r.x; P.z = P.bz = r.z; n += g.events.filter((e) => e.type === 'rock-overhead').length; }
  assert.equal(n, 1);
});

test('2D: 曲がり角の 0.6〜0.8 セル手前で押しても先の通路に曲がる（土を掘らない）。通路が無ければ最寄りで掘る', () => {
  const run = (off, withShaft) => {
    const g = createGame2D({ difficulty: 'easy', stageIndex: 0, score: makeScore(), seed: 1 });
    g.enemies = g.enemies.slice(0, 1); g.phase = 'play';
    const pin = () => { g.enemies[0].x = 0; g.enemies[0].y = 1; };
    const b = g.board, r = 11, c = 8;
    const open = (c1, r1, c2, r2) => { b.open[r1 * b.cols + c1] = 1; b.open[r2 * b.cols + c2] = 1; if (r1 === r2) b.h[r1 * b.cols + Math.min(c1, c2)] = 1; else b.v[Math.min(r1, r2) * b.cols + c1] = 1; };
    for (let x = 4; x < 12; x++) open(x, r, x + 1, r);
    if (withShaft) for (let y = r - 3; y < r; y++) open(c, y, c, y + 1);
    const P = g.player; P.x = P.px = c - off - 1.5; P.y = P.py = r; P.face = 'right'; P.guard = 99; pin();
    for (let t = 0; t < 300 && P.x < c - off - 1e-6; t++) { step(g, { dir: 'right', pump: false }); pin(); }
    for (let k = 0; k < 40; k++) { step(g, { dir: 'up', pump: false }); pin(); }
    return P;
  };
  for (const off of [0.6, 0.7, 0.8]) { const P = run(off, true); assert.equal(Math.round(P.x), 8); assert.ok(P.y < 10.5); }
  const P = run(0.7, false); assert.equal(Math.round(P.x), 7); // 通路が無ければ今までどおり最寄りの列で掘り上がる
});

test('3D: 照準の吸着は、細い坑道の 7m 先の敵でも設計どおり（左右 12° ずれても当たる）', () => {
  const g = createGame3D({ stageIndex: 0 }); const m = g.map, C = TUNE3D.cell, row = 6;
  for (let gz = 0; gz < m.h; gz++) for (let gx = 0; gx < m.w; gx++) m.solid[gz * m.w + gx] = (gz === row && gx >= 1 && gx <= 11) ? 0 : 1;
  m.changed = true; g.rocks.length = 0; const e = g.enemies[0]; g.enemies.length = 1;
  const z = (row + 0.5) * C, x0 = 1.5 * C; g.player.x = g.player.bx = x0; g.player.z = g.player.bz = z;
  g.phase = 'play'; e.x = x0 + 7; e.z = z; e.state = 'wait'; e.wake = 99; e.y = 0;
  const a = 12 * Math.PI / 180, pc = Math.atan2(TUNE3D.eye - 0.75, 7);
  const aim = { o: [x0, TUNE3D.eye, z], d: [Math.cos(a) * Math.cos(pc), -Math.sin(pc), Math.sin(a) * Math.cos(pc)] };
  assert.equal(aimInfo(g, aim.o, aim.d).kind, 'pump');
  for (let t = 0; t < 90; t++) step3d(g, { aim, trigger: t < 80 });
  assert.ok(e.inf.stage > 0 || !e.alive, '吸着した敵に当たって膨らむ');
  // 近くの壁（掘れる距離）を狙っているときは、遠くの敵より掘るのが優先のまま
  const near = { o: [x0, TUNE3D.eye, z], d: [0, 0, 1] };
  assert.notEqual(aimInfo(g, near.o, near.d).kind, 'pump');
});

test('3D: どの面も開始位置から 4 セル以上の坑道につながっている（閉じた小部屋から始まらない）', () => {
  for (const st of STAGES_3D) {
    const m = parse3D(st), seen = new Set([m.start.z * m.w + m.start.x]), q = [[m.start.x, m.start.z]];
    for (let i = 0; i < q.length; i++) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = q[i][0] + dx, z = q[i][1] + dz, k = z * m.w + x;
      if (x < 0 || z < 0 || x >= m.w || z >= m.h || m.solid[k] || seen.has(k)) continue; seen.add(k); q.push([x, z]);
    }
    assert.ok(seen.size >= 4, `${st.name}: 開始の坑道が ${seen.size} セル`);
  }
});

test('3D: 主人公が 2 セルの小部屋で立ち止まっても、通り抜け中の敵はいつか実体に戻る（面が終わらなくならない）', () => {
  const g = createGame3D({ difficulty: 'easy', stageIndex: 3, score: makeScore(), seed: 5 });
  const m = g.map, [sx, sz] = [m.start.x, m.start.z];
  m.solid[(sz - 2) * m.w + sx] = 1; m.version = (m.version || 0) + 1; // 開始の小部屋を閉じる（12/9 以前の 4 面と同じ形）
  g.player.z = g.player.bz = sz * TUNE3D.cell; // 2 つのセルの境目に立つ（どちらのセルの中心も 1.6m より近い）
  let off = 0;
  for (let i = 0; i < Math.round(60 / tick); i++) {
    step3d(g, { move: [0, 0], aim: null, trigger: false, step: null, locomoting: false, body: null });
    off += g.events.filter((e) => e.type === 'ghost-off').length;
    if (off || g.phase === 'miss' || g.phase === 'over') break;
  }
  assert.ok(off > 0, '一度も実体に戻らなかった');
});

test('3D: 土を通り抜けた敵は、主人公の真横の隣のセルでは実体に戻らない（約 1.3 セル以上。行き場のない小部屋だけ例外で長く立ち止まる）', () => {
  // 12/9: 1 セル 2.4m に対して 1.6m しか離していなかったので、隣のセルに実体化して 0.4 秒後にぶつかるミスが 3 面で続いた
  const C = TUNE3D.cell; let lands = 0;
  for (let st = 0; st < 6; st++) for (let seed = 1; seed <= 2; seed++) {
    const g = createGame3D({ difficulty: 'easy', stageIndex: st, score: makeScore(), seed });
    for (let i = 0; i < Math.round(90 / tick); i++) {
      g.player.guard = 99;
      step3d(g, { move: [0, 0], aim: null, trigger: false, step: null, locomoting: false, body: null });
      for (const ev of g.events) if (ev.type === 'ghost-off') {
        lands++; const d = Math.hypot(ev.enemy.x - g.player.bx, ev.enemy.z - g.player.bz);
        assert.ok(d > C * 1.3 || ev.enemy.t < 0, `面${st + 1} seed${seed}: ${d.toFixed(2)}m の所で猶予なしに実体化`);
      }
      if (g.phase !== 'play' && g.phase !== 'ready') break;
    }
  }
  assert.ok(lands > 0, '一度も実体化しなかった（試験になっていない）');
});

test('3D: なめらか移動で横道へ真っすぐ押すと、角に少しずれていても寄せて入れる・横道の無い壁では横にずれない', () => {
  // 12/9: 横道の中心から 0.9〜1.5m ずれると、角に当たったまま進めなかった
  const C = TUNE3D.cell, g = createGame3D({ difficulty: 'easy', stageIndex: 0, score: makeScore(), seed: 1 });
  g.enemies.forEach((e) => { e.alive = false; });
  const m = g.map; m.solid.fill(1); for (let x = 1; x < m.w - 1; x++) m.solid[3 * m.w + x] = 0;
  m.solid[2 * m.w + 5] = 0; m.solid[1 * m.w + 5] = 0; m.version = (m.version || 0) + 1;
  const go = (off) => { g.player.x = 5.5 * C - off; g.player.z = 3.5 * C; const x0 = g.player.x, z0 = g.player.z; for (let i = 0; i < 60; i++) slideMove(g, 0, -2 / 60); return [g.player.x - x0, z0 - g.player.z]; };
  for (const off of [0, 0.95, 1.3]) assert.ok(go(off)[1] > 1.4, `中心から ${off}m: 横道へ入れない`);
  for (const off of [2.4, 3.6]) { const [dx, dz] = go(off); assert.ok(Math.abs(dx) < 1e-9 && dz < 0.9, `中心から ${off}m: 壁なのに動いた ${dx},${dz}`); }
});

test('3D: 壁際で斜めにステップしても、壁に沿って滑って 0.85m 以上進む（真っすぐなら 1 歩ちょうど）', () => {
  const g = createGame3D({ difficulty: 'easy', stageIndex: 0, score: makeScore(), seed: 1 });
  g.enemies.forEach((e) => { e.alive = false; });
  const cc = (i) => (i + 0.5) * TUNE3D.cell;
  for (const off of [0, 0.4, 0.8]) for (const a of [0, 20, 40]) {
    g.player.x = cc(6) + off; g.player.z = cc(8); // 1 面の縦の通路を北へ。右の壁へ寄るほど・右へ倒すほど壁に当たる
    const s = tryStep(g, Math.sin(a * Math.PI / 180), -Math.cos(a * Math.PI / 180), TUNE3D.stepDist);
    assert.ok(s && s.d >= 0.85, `横ずれ ${off}m・${a}°: ${s ? s.d.toFixed(2) : '進めない'}`);
    if (a === 0) assert.ok(Math.abs(s.d - TUNE3D.stepDist) < 0.06);
  }
  // 土に正面から向かうと進めない（滑りで横へ抜けない）
  g.player.x = cc(6); g.player.z = cc(8) + 0.85; assert.equal(tryStep(g, 0.3, 1, TUNE3D.stepDist), null);
});

test('2D: もりが土に止まったときは「土に止まった」の音だけを出し、空振りの音を重ねない', () => {
  const g = createGame2D({ difficulty: 'normal', stageIndex: 0, score: makeScore(), seed: 1 });
  g.enemies.forEach((e) => { e.alive = false; }); g.enemies[0].alive = true; g.enemies[0].state = 'wait'; g.enemies[0].wake = 1e9;
  g.player.face = 'left'; // 1 面の開始位置の左は土
  const seen = [];
  for (let i = 0; i < Math.round(2 / tick); i++) { step(g, { dir: null, pump: g.phase === 'play' && !seen.includes('pump-shot') }); seen.push(...g.events.map((e) => e.type)); if (seen.includes('pump-blocked')) break; }
  for (let i = 0; i < 30; i++) { step(g, { dir: null, pump: false }); seen.push(...g.events.map((e) => e.type)); }
  assert.ok(seen.includes('pump-blocked'), seen.join(','));
  assert.ok(!seen.includes('pump-miss'), seen.join(','));
});

test('失敗した操作の出来事（土に止まる・VR のステップができない）にも効果音がある', async () => {
  const { EVENT_SFX } = await import('../shared/audio-safe.js');
  const { SFX } = await import('../shared/audio/sfx-defs.js');
  for (const ev of ['pump-blocked', 'step-blocked', 'pump-miss']) { assert.ok(EVENT_SFX[ev], ev); assert.equal(typeof SFX[EVENT_SFX[ev]], 'function', ev); }
});
