// 重要な不具合を見つけるためのテスト: 書類・得点・状態遷移、移動床（かご）・死亡と復帰、到達性
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../shared/core/game.js';
import { Autopilot } from '../shared/core/autopilot.js';
import { STAGES, getStage, servesFloor } from '../shared/core/stages.js';
import { level, CAR_W, SCORE, DIFF } from '../shared/core/const.js';

const run = (g, sec, inputFn = () => ({}), fps = 60) => { for (let t = 0; t < sec; t += 1 / fps) { g.step(1 / fps, inputFn(t)); g.drainEvents(); } };

test('全ステージ: 書類 6 件（チュートリアル 2 件）・上中下層に分散・全階が昇降路かエスカレーターでつながる', () => {
  for (let i = 0; i < STAGES.length; i++) {
    const st = getStage(i);
    const docs = Object.values(st.floor).flatMap((f) => f.doors.filter((d) => d.kind === 'doc'));
    assert.equal(docs.length, i === 0 ? 2 : 6, st.id);
    if (i > 0) {
      for (const [hi, lo] of [[30, 21], [20, 11], [10, 1]]) assert.equal(docs.filter((d) => d.floor <= hi && d.floor >= lo).length, 2, `${st.id} band ${hi}`);
    }
    // 床どうしの連結（BFS）
    const seen = new Set([st.start.floor]); const q = [st.start.floor];
    while (q.length) {
      const f = q.shift();
      const nb = [];
      for (const s of st.shafts) if (servesFloor(s, f)) for (let k = s.lo; k <= s.hi; k++) nb.push(k);
      for (const e of st.escalators) { if (e.upper === f) nb.push(f - 1); if (e.upper - 1 === f) nb.push(f + 1); }
      for (const k of nb) if (!seen.has(k)) { seen.add(k); q.push(k); }
    }
    assert.equal(seen.size, st.floors, `${st.id} 全階に到達できる`);
    // ドア・書類が昇降路の穴の上に無い
    for (let f = 1; f <= st.floors; f++) for (const d of st.floor[f].doors) {
      for (const s of st.shafts) if (servesFloor(s, f)) assert.ok(Math.abs(s.x - d.x) > CAR_W / 2 + 0.5, `${st.id} ${f}F door on pit`);
    }
    // 同じ列の昇降路が重ならない
    for (const a of st.shafts) for (const b of st.shafts) if (a !== b && a.x === b.x) assert.ok(a.lo > b.hi + 1 || a.hi < b.lo - 1, `${st.id} shafts overlap`);
  }
});

test('3 棟は色違いではなく構造が違う（昇降路の列・本数・エスカレーター・書類の階）', () => {
  const sig = [1, 2, 3].map((i) => { const s = getStage(i); return JSON.stringify([s.shafts.map((x) => [x.x, x.lo, x.hi]), s.escalators.map((e) => [e.upper, e.xTop])]); });
  assert.equal(new Set(sig).size, 3);
});

for (let i = 0; i < STAGES.length; i++) {
  test(`通常の操作入力だけで攻略できる（敵なし）: ${STAGES[i].id}`, () => {
    const g = new Game({ stageIndex: i, noEnemies: true });
    const bot = new Autopilot(g);
    let t = 0;
    while (g.phase !== 'clear' && t < 600) { g.step(1 / 60, bot.input()); g.drainEvents(); t += 1 / 60; }
    assert.equal(g.phase, 'clear');
    assert.equal(g.docsGot, g.docTotal);
    assert.equal(g.score, g.docTotal * SCORE.doc + SCORE.clear, '書類と脱出だけの得点（二重加点が無い）');
  });
  test(`敵ありでも（無敵で）出口まで進行不能にならない・低フレームレート 20fps: ${STAGES[i].id}`, () => {
    const g = new Game({ stageIndex: i, invincible: true });
    const bot = new Autopilot(g, { shoot: true });
    let t = 0;
    while (g.phase !== 'clear' && t < 900) { g.step(1 / 20, bot.input()); g.drainEvents(); t += 1 / 20; }
    assert.equal(g.phase, 'clear');
  });
}

test('書類が足りないと出口でクリアにならず、残りの階を知らせる', () => {
  const g = new Game({ stageIndex: 0, noEnemies: true });
  const p = g.player;
  p.x = g.stage.exit.x - 2; p.y = 0; p.lastSafe = { x: p.x, y: 0 };
  const evs = [];
  for (let t = 0; t < 2; t += 1 / 60) { g.step(1 / 60, { right: true }); evs.push(...g.drainEvents()); }
  assert.equal(g.phase, 'play');
  const need = evs.find((e) => e.type === 'needDocs');
  assert.ok(need); assert.equal(need.left, 2); assert.deepEqual(need.floors, [5, 2]);
});

test('書類は 1 回だけ取れる（同じドアで ↑ を連打しても二重取得しない）', () => {
  const g = new Game({ stageIndex: 0, noEnemies: true });
  const d = g.doors.find((q) => q.kind === 'doc');
  const p = g.player; p.x = d.x; p.y = level(d.floor);
  let on = false;
  for (let t = 0; t < 5; t += 1 / 60) { on = !on; g.step(1 / 60, { up: on }); g.drainEvents(); }
  assert.equal(g.docsGot, 1); assert.equal(g.score, SCORE.doc); assert.ok(d.collected);
});

test('かごに普通に乗って上下しても死なない・目的階でぴったり止まる・乗客が床に埋まらない', () => {
  const g = new Game({ stageIndex: 0, noEnemies: true });
  const c = g.cars[0]; // 9m 列、4..6 階、6 階に待機
  const p = g.player; p.x = c.x; p.y = level(6);
  run(g, 0.2);
  run(g, 0.5, () => ({ down: true }));
  run(g, 4);
  assert.equal(p.state, 'play'); assert.equal(g.phase, 'play');
  assert.ok(Math.abs(c.y - level(5)) < 1e-6 || Math.abs(c.y - level(4)) < 1e-6, 'かごが階にそろって止まる');
  assert.ok(Math.abs(p.y - c.y) < 1e-6, '乗客はかごの床の上');
  const before = c.y;
  run(g, 0.4, () => ({ up: true }));
  run(g, 3);
  assert.ok(c.y > before); assert.equal(p.state, 'play');
});

test('走行中のかごから歩いて出られない（かごの壁）', () => {
  const g = new Game({ stageIndex: 0, noEnemies: true });
  const c = g.cars[0]; const p = g.player; p.x = c.x; p.y = level(6);
  run(g, 0.1);
  run(g, 0.6, () => ({ down: true, right: true }));
  assert.ok(Math.abs(p.x - c.x) <= CAR_W / 2, 'かごの中にとどまる');
});

test('呼び出し: 穴の手前で ↑ を押すとかごが来て、渡れる', () => {
  const g = new Game({ stageIndex: 0, noEnemies: true });
  const c = g.cars[1]; // 6m 列、1..3 階、1 階に待機
  const p = g.player; p.y = level(3); p.x = c.x + CAR_W / 2 + 0.5; p.lastSafe = { x: p.x, y: p.y };
  run(g, 0.1); run(g, 0.05, () => ({ up: true })); run(g, 4);
  assert.ok(Math.abs(c.y - level(3)) < 1e-6, 'かごが 3 階に来た');
  run(g, 2.5, () => ({ left: true }));
  assert.ok(p.x < c.x - CAR_W / 2, '穴を渡れた'); assert.equal(p.state, 'play');
});

test('穴に落ちる: 1 階ぶん下のかごの屋根なら無事、深い穴はミス', () => {
  const g = new Game({ stageIndex: 0, noEnemies: true });
  const c = g.cars[0]; c.y = c.target = level(4); // かごは 4 階 → 屋根は 5 階の床の高さ
  const p = g.player; p.y = level(6); p.x = c.x - CAR_W / 2 - 0.4; p.lastSafe = { x: p.x, y: p.y };
  run(g, 0.3, () => ({ right: true })); run(g, 1);
  // 6 階 → 5 階の高さ（かごの屋根）へ 3m 落下 → 無事
  assert.equal(g.phase, 'play'); assert.ok(Math.abs(p.y - level(5)) < 1e-6); assert.equal(p.support.kind, 'roof');
  // 屋根に乗ったまま上昇すると挟まれる
  const g2 = new Game({ stageIndex: 0, noEnemies: true });
  const c2 = g2.cars[0]; c2.y = c2.target = level(4); const p2 = g2.player;
  p2.inv = 0; p2.y = level(5); p2.x = c2.x; p2.support = { kind: 'roof', car: c2 }; p2.grounded = true;
  c2.target = level(5);
  run(g2, 0.2);
  assert.equal(g2.phase, 'dead', 'かごの屋根に乗ったまま上昇すると挟まれる');
  assert.equal(g2.player.deadCause, 'crush');
  // 深い穴: 4 階ぶん以上ある昇降路で、かごが一番下にいるとき最上階から落ちる（9m 以上）
  const g3 = new Game({ stageIndex: 1, noEnemies: true });
  const c3 = g3.cars.find((c) => c.hi - c.lo >= 4); c3.y = c3.target = level(c3.lo);
  const p3 = g3.player; p3.y = level(c3.hi); p3.x = c3.x + CAR_W / 2 + 0.3; p3.lastSafe = { x: p3.x + 1, y: p3.y };
  run(g3, 0.3, () => ({ left: true })); run(g3, 2);
  assert.equal(g3.player.deadCause, 'fall');
});

test('屋根の上にいる敵は、かごを上げると挟まれて 300 点（昇降機による撃破）', () => {
  const g = new Game({ stageIndex: 0, noEnemies: true });
  const c = g.cars[0]; c.y = c.target = level(4);
  const e = g.addEnemy(c.x, level(5), 0, 'patrol');
  e.stance = 'stand';
  const p = g.player; p.x = c.x; p.y = level(4); p.support = { kind: 'car', car: c };
  run(g, 0.05);
  run(g, 0.3, () => ({ up: true }));
  run(g, 0.5);
  assert.equal(e.alive, false); assert.equal(e.cause, 'env'); assert.equal(g.score, SCORE.env);
  assert.equal(g.phase, 'play', '乗っているプレイヤーは無事');
});

test('ミス → 残機が減り、安全な地点に無敵つきで復帰。書類とスコアは保持。残機 0 でゲームオーバー', () => {
  const g = new Game({ stageIndex: 0, difficulty: 'normal', noEnemies: true });
  g.docsGot = 1; g.score = 777;
  const p = g.player;
  g.eBullets.push({ x: p.x + 2, y: p.y + 1.35, z: 0, dir: -1, speed: 6.5, life: 5 });
  p.inv = 0;
  run(g, 1);
  assert.equal(g.phase, 'dead');
  run(g, 2);
  assert.equal(g.phase, 'play'); assert.equal(g.lives, DIFF.normal.lives - 1);
  assert.ok(p.inv > 0); assert.equal(g.eBullets.length, 0); assert.equal(g.docsGot, 1); assert.equal(g.score, 777);
  for (let k = 0; k < 2; k++) { p.inv = 0; g.die('shot'); run(g, 2); }
  assert.equal(g.phase, 'gameover');
});

test('しゃがむと高い弾をよけ、低い弾はジャンプでよけられる', () => {
  const g = new Game({ stageIndex: 0, noEnemies: true });
  const p = g.player; p.inv = 0; p.x = 3;
  g.eBullets.push({ x: 7, y: p.y + 1.35, z: 0, dir: -1, speed: 6.5, life: 5 });
  run(g, 1.5, () => ({ down: true }));
  assert.equal(g.phase, 'play', 'しゃがみで回避');
  g.eBullets.push({ x: 5.6, y: p.y + 0.42, z: 0, dir: -1, speed: 6.5, life: 5 });
  run(g, 0.2); run(g, 0.05, () => ({ jump: true })); run(g, 1);
  assert.equal(g.phase, 'play', 'ジャンプで回避');
});

test('すれすれでかわすと 1 発につき 1 回だけ知らせる（しゃがみ・ジャンプ）。当たったときと遠くの弾では知らせない', () => {
  const g = new Game({ stageIndex: 0, noEnemies: true });
  const p = g.player; p.inv = 0; p.x = 3;
  const evs = [];
  const go = (sec, f = () => ({})) => { for (let t = 0; t < sec; t += 1 / 60) { g.step(1 / 60, f(t)); evs.push(...g.drainEvents()); } };
  g.eBullets.push({ x: 7, y: p.y + 1.35, z: 0, dir: -1, speed: 6.5, life: 5 });
  go(1.5, () => ({ down: true }));
  let nm = evs.filter((e) => e.type === 'nearMiss');
  assert.equal(nm.length, 1); assert.equal(nm[0].how, 'duck');
  evs.length = 0;
  g.eBullets.push({ x: 5.6, y: p.y + 0.42, z: 0, dir: -1, speed: 6.5, life: 5 });
  go(0.2); go(0.05, () => ({ jump: true })); go(1);
  nm = evs.filter((e) => e.type === 'nearMiss');
  assert.equal(nm.length, 1); assert.equal(nm[0].how, 'jump'); assert.equal(g.nearMisses, 2);
  evs.length = 0;
  g.eBullets.push({ x: 7, y: p.y + 3.5, z: 0, dir: -1, speed: 6.5, life: 5 }); // 上の階の高さ
  go(1.5);
  assert.equal(evs.filter((e) => e.type === 'nearMiss').length, 0);
  g.eBullets.push({ x: 7, y: p.y + 1.35, z: 0, dir: -1, speed: 6.5, life: 5 }); // 立ったまま当たる
  go(1.5);
  assert.equal(evs.filter((e) => e.type === 'nearMiss').length, 0); assert.notEqual(g.phase, 'play');
});

test('同一撃破は最も高い 1 種類だけ加点（キックと射撃が同時なら 200 点）', () => {
  const g = new Game({ stageIndex: 0, noEnemies: true });
  const e = g.addEnemy(5, g.player.y, 0); e.state = 'alert';
  g.hit(e, 'shot'); g.hit(e, 'kick'); g.hit(e, 'shot');
  g.resolveKills();
  assert.equal(g.score, SCORE.kick); assert.equal(g.kills, 1);
  g.hit(e, 'shot'); g.resolveKills();
  assert.equal(g.score, SCORE.kick, '倒れた敵には加点しない');
});

test('連続撃破: 3 秒以内の撃破は 2 体目から +50 ずつ、間が空くかミスで途切れる', () => {
  const g = new Game({ stageIndex: 0, noEnemies: true });
  const y = g.player.y;
  const kill = (x) => { const e = g.addEnemy(x, y, 0); e.state = 'alert'; g.hit(e, 'shot'); g.resolveKills(); };
  kill(5); kill(6); kill(7);
  assert.equal(g.combo, 3); assert.equal(g.score, SCORE.shot * 3 + 50 + 100);
  run(g, 3.2);
  kill(8);
  assert.equal(g.combo, 1, '3 秒空くと途切れる'); assert.equal(g.maxCombo, 3);
  assert.equal(g.score, SCORE.shot * 4 + 150);
});

test('照明を撃つと落ちて下の敵を倒す（300 点）', () => {
  const g = new Game({ stageIndex: 0, noEnemies: true });
  const l = g.byFloor[6].lights[0];
  const e = g.addEnemy(l.x, level(6), 0); e.state = 'patrol'; e.dir = 1; e.turnT = 99; e.stance = 'stand';
  g.vrHitLight(l.id);
  run(g, 1);
  assert.equal(l.state, 'broken'); assert.equal(e.alive, false); assert.equal(e.cause, 'env'); assert.equal(g.score, SCORE.env);
});

test('壁越し・別の階への射撃は起きない（弾は同じ階の高さのまま飛び、外壁で消える）', () => {
  const g = new Game({ stageIndex: 0, noEnemies: true });
  const p = g.player; p.inv = 0;
  const e = g.addEnemy(p.x + 6, level(5), 0); e.state = 'alert'; e.fireCd = 0;
  run(g, 3);
  assert.equal(g.eBullets.length, 0); assert.equal(g.phase, 'play');
});

test('出現と同時に撃たない（出現から最初の弾まで 1 秒以上）', () => {
  const g = new Game({ stageIndex: 1, difficulty: 'hard' });
  const p = g.player; p.inv = 99;
  const d = { x: p.x + 6, floor: 30, kind: 'normal', tele: 0.01, cooldown: 0, open: 0 };
  g.doors.push(d);
  let spawnAt = null, shotAt = null;
  for (let t = 0; t < 4; t += 1 / 60) {
    g.step(1 / 60, {});
    for (const ev of g.drainEvents()) { if (ev.type === 'spawn' && spawnAt == null) spawnAt = t; if (ev.type === 'eshot' && shotAt == null && spawnAt != null) shotAt = t; }
  }
  assert.ok(spawnAt != null);
  if (shotAt != null) assert.ok(shotAt - spawnAt >= 1.0, `${shotAt - spawnAt}`);
});

test('復帰直後の一斉射撃が無い（同じ階の敵は撃つ時刻がずれ、近くの敵は見失う）', () => {
  const g = new Game({ stageIndex: 3, difficulty: 'normal', noEnemies: true });
  const p = g.player; p.inv = 0;
  const es = [g.addEnemy(p.x + 4, p.y, 0, 'alert'), g.addEnemy(p.x + 9, p.y, 2, 'alert'), g.addEnemy(p.x + 10, p.y, 2, 'alert')];
  for (const e of es) e.fireCd = 0.01;
  g.die('shot');
  for (let i = 0; i < 400 && g.phase !== 'play'; i++) { g.step(1 / 120, {}); g.drainEvents(); }
  assert.equal(g.phase, 'play');
  const cds = es.map((e) => e.fireCd).sort((a, b) => a - b);
  assert.ok(cds[1] - cds[0] > 0.5 && cds[2] - cds[1] > 0.5, `ずれ ${cds}`);
  assert.equal(es[0].state, 'patrol', '近くの敵は見失う');
});

test('第3ビル（ふつう）を回避する自動操縦で 300 秒遊んでも同じ場所での連続ミスが起きない', () => {
  const g = new Game({ stageIndex: 3, difficulty: 'normal', lives: 999, rngSalt: 1 });
  const bot = new Autopilot(g, { shoot: true });
  let misses = 0;
  for (let t = 0; t < 300 && g.phase !== 'clear'; t += 1 / 30) { g.step(1 / 30, bot.input()); for (const e of g.drainEvents()) if (e.type === 'miss') misses++; }
  assert.ok(misses < 25, `ミス ${misses}`);
});

test('10 階ごとの区画: 停電区画は照明が半分、警備強化区画は隊員が多い、入ると知らせる', async () => {
  const { getStage, STAGES } = await import('../shared/core/stages.js');
  for (let si = 1; si < STAGES.length; si++) {
    const st = getStage(si);
    assert.equal(st.zones.length, 3);
    for (const z of st.zones) for (let g = z.lo; g <= z.hi; g++) assert.equal(st.floor[g].zone, z.kind);
  }
  const lab = getStage(2);
  const lights = (lo, hi) => { let n = 0; for (let g = lo; g <= hi; g++) n += lab.floor[g].lights.length; return n / (hi - lo + 1); };
  assert.ok(lights(21, 29) < lights(11, 20) * 0.7, `停電区画の照明 ${lights(21, 29).toFixed(1)} / 通常 ${lights(11, 20).toFixed(1)}`);
  const sec = getStage(3);
  const foes = (lo, hi) => { let n = 0; for (let g = lo; g <= hi; g++) n += sec.floor[g].enemies.length; return n / (hi - lo + 1); };
  assert.ok(foes(21, 29) > foes(11, 20), '警備強化区画は隊員が多い');
  const g = new Game({ stageIndex: 2, noEnemies: true });
  const evs = []; for (let t = 0; t < 5; t += 1 / 60) { g.step(1 / 60, {}); evs.push(...g.drainEvents().filter((e) => e.type === 'zone')); }
  assert.equal(evs.length, 1); assert.equal(evs[0].kind, 'dark');
});

// 難しさの上がり方を保つ: 回避する自動操縦（ふつうの入力だけ）で各棟を 5 回ずつ遊び、ミスの平均を比べる。
// 自動操縦は人より回避が上手いので絶対値は目安にならないが、棟ごと・難易度ごとの順序が崩れたら調整の失敗とみなす
test('難しさの計測: 棟が進むほど・難易度が上がるほどミスが増える（全部クリアできる）', () => {
  const N = 5;
  const avg = (si, d) => { let tot = 0; for (let k = 0; k < N; k++) { let m = 0; const g = new Game({ stageIndex: si, difficulty: d, lives: 99, rngSalt: k + 1 }); const bot = new Autopilot(g, { shoot: true }); let t = 0; while (g.phase !== 'clear' && t < 900) { g.step(1 / 30, bot.input()); for (const e of g.drainEvents()) if (e.type === 'miss') m++; t += 1 / 30; } assert.equal(g.phase, 'clear', `棟 ${si}（${d}）を 900 秒でクリアできない`); tot += m; } return tot / N; };
  const M = {}; for (const d of ['easy', 'normal', 'hard']) M[d] = [1, 2, 3].map((si) => avg(si, d));
  const msg = JSON.stringify(M);
  for (const d of ['easy', 'normal', 'hard']) { assert.ok(d === 'easy' ? M[d][0] <= M[d][1] : M[d][0] < M[d][1], `${d}: 第1 < 第2（やさしいは自動操縦が両方 0 回になりうるので ≤） ${msg}`); assert.ok(M[d][1] < M[d][2] + 0.01, `${d}: 第2 ≤ 第3 ${msg}`); }
  for (let i = 0; i < 3; i++) { assert.ok(M.easy[i] <= M.normal[i], `やさしい ≤ ふつう ${msg}`); assert.ok(M.hard[i] > M.normal[i], `むずかしい > ふつう ${msg}`); }
  assert.ok(M.normal[2] >= 4 && M.normal[2] <= 18, `第3ビル（ふつう）は自動操縦で 4〜18 回のミス ${msg}`);
});

// 各棟の山場: 書類をすべて取ると出口の階に警備隊長が現れ、倒すまで出口は開かない。弾は難易度ぶん耐え、照明・キックは一撃
test('警備隊長: 出口を守り、弾を数発耐える（照明は一撃）', () => {
  const g = new Game({ stageIndex: 1, difficulty: 'normal', noEnemies: false });
  for (const d of g.doors) if (d.kind === 'doc') d.collected = true; g.docsGot = g.docTotal; g.spawnBoss();
  const b = g.boss; assert.ok(b && b.boss && b.hp === 3 && b.type === 3);
  assert.equal(level(g.stage.exit.floor), b.y);
  // 出口に立っても隊長が生きていれば開かない
  const p = g.player; p.x = g.stage.exit.x; p.y = level(g.stage.exit.floor); p.grounded = true; p.support = { kind: 'floor' }; p.inv = 99;
  g.enemies = [b]; g.step(1 / 60, {}); assert.equal(g.phase, 'play'); assert.ok(g.drainEvents().some((e) => e.type === 'needBoss'));
  for (let i = 0; i < 2; i++) { g.hit(b, 'shot'); g.resolveKills(); } assert.ok(b.alive); assert.equal(b.hp, 1);
  g.hit(b, 'shot'); g.resolveKills(); assert.ok(!b.alive); assert.ok(g.drainEvents().some((e) => e.type === 'bossDown'));
  g.step(1 / 60, {}); assert.equal(g.phase, 'clear');
  // 照明（env）は一撃
  const g2 = new Game({ stageIndex: 2, difficulty: 'hard' }); for (const d of g2.doors) if (d.kind === 'doc') d.collected = true; g2.docsGot = g2.docTotal; g2.spawnBoss();
  assert.equal(g2.boss.hp, 4); g2.hit(g2.boss, 'env', 'light'); g2.resolveKills(); assert.ok(!g2.boss.alive);
  // 訓練棟には出ない
  const g3 = new Game({ stageIndex: 0 }); g3.spawnBoss(); assert.equal(g3.boss, null);
});

test('班長は見つけると指差しで合図し、同じ階の近くで巡回中の隊員も気づく（別の階・遠くの隊員は気づかない）', () => {
  const g = new Game({ stageIndex: 1, noEnemies: true });
  g.enemies.length = 0; g.opts.noEnemies = false;
  const p = g.player; p.inv = 99;
  const lead = g.addEnemy(p.x + 4, p.y, 1, 'patrol'); lead.dir = -1; lead.turnT = 99;
  const near = g.addEnemy(p.x + 8, p.y, 0, 'patrol'); near.dir = 1; near.turnT = 99;
  const far = g.addEnemy(p.x + 4 + 12, p.y, 0, 'patrol'); far.dir = 1; far.turnT = 99;
  const other = g.addEnemy(p.x + 4, p.y - 3, 0, 'patrol'); other.dir = 1; other.turnT = 99;
  for (const e of [lead, near, far, other]) e.patrol = [0, 24];
  const evs = [];
  for (let i = 0; i < 30 && !evs.some((e) => e.type === 'signal'); i++) { g.step(1 / 60, {}); evs.push(...g.drainEvents()); }
  assert.ok(evs.some((e) => e.type === 'signal'), '合図が出る');
  assert.equal(near.state, 'alert'); assert.ok(near.fireCd >= 0.9, 'すぐには撃たない');
  assert.equal(far.state === 'alert' && evs.some((e) => e.type === 'spot' && e.id === far.id && e.by), false);
  assert.ok(!evs.some((e) => e.type === 'spot' && e.id === other.id), '別の階は気づかない');
});

test('警報: 書類をすべて取ると出口の階の上下 3 階が警戒中になり、増援の間隔が短くなる（隊長の階は除く）', () => {
  const g = new Game({ stageIndex: 1 });
  for (const d of g.doors) if (d.kind === 'doc') d.collected = true;
  g.docsGot = g.docTotal; g.spawnBoss();
  assert.ok(g.alarm && g.alarm.floor === g.stage.exit.floor);
  const ex = g.stage.exit.floor; const near = ex + 2 <= g.stage.floors ? ex + 2 : ex - 2; const far = ex + 8;
  const avg = (f) => { let tot = 0; for (let k = 0; k < 40; k++) { const fl = g.byFloor[f]; fl.spawnT = 0; g.player.y = (f - 1) * 3; g.player.grounded = true; g.player.state = 'play';
    for (const d of fl.doors) { d.cooldown = 99; } g.updateSpawns(0.001); tot += fl.spawnT; } return tot / 40; };
  assert.ok(avg(near) < avg(far) * 0.7, `${avg(near)} < ${avg(far)}`);
});

test('棟ごとの隊長の戦い方: 第2ビルは照明の真下を避け 2 発ごとに照明の下で弾込め、警備棟は防弾板を置いて遮蔽物を行き来する', () => {
  const setup = (si) => { const g = new Game({ stageIndex: si }); g.enemies.length = 0; for (const d of g.doors) if (d.kind === 'doc') d.collected = true; g.docsGot = g.docTotal;
    const p = g.player; p.inv = 1e9; p.y = 0; p.x = si === 3 ? 14.5 : 9; p.grounded = true; p.support = { kind: 'floor' }; g.spawnBoss(); g.opts.noSpawn = true; return g; };
  // 第2ビル
  let g = setup(2); const B = g.boss; assert.equal(B.tactic, 'lure');
  let reload = false, underLight = false; const lights = g.byFloor[1].lights;
  for (let t = 0; t < 20 && !underLight; t += 1 / 60) { g.step(1 / 60, {}); for (const e of g.drainEvents()) if (e.type === 'bossReload') reload = true;
    if (reload && B.reloadT > 0 && lights.some((l) => l.state === 'on' && Math.abs(l.x - B.x) < 0.3)) underLight = true; }
  assert.ok(reload, '弾込めの合図'); assert.ok(underLight, '照明の下へ移る');
  // 警備棟
  g = setup(3); const C = g.boss; assert.equal(C.tactic, 'cover');
  assert.ok(g.byFloor[1].covers.some((c) => c.portable), '防弾板を置く');
  const spots = new Set();
  for (let t = 0; t < 25; t += 1 / 60) { g.step(1 / 60, {}); g.drainEvents(); if (C.alive && C.stance === 'crouch') spots.add(Math.round(C.x)); }
  assert.ok(spots.size >= 2, `遮蔽物を行き来する ${[...spots]}`);
});
