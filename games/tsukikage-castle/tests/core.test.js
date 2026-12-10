// node --test tests/  （作品フォルダで）
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, hurtPlayer, killPlayer, retryStage, nextStage, debugWarpBoss } from '../shared/core.js';
import { PLAYER, WEAPONS, DIFFICULTY, SCORE, TICK } from '../shared/config.js';
import { getStages } from '../shared/stages.js';
import { solveStage, replay } from '../tools/reach.js';
import { pressure } from '../tools/difficulty.js';

const run = (g, input, n) => { for (let i = 0; i < n; i++) step(g, input); };
const toPlay = (g) => { for (let i = 0; i < 400 && g.mode !== 'play'; i++) step(g, {}); return g; };
const play = (opts = {}) => { const g = toPlay(createGame({ noEnemies: true, ...opts })); assert.equal(g.mode, 'play'); return g; };

test('鎧あり → 被弾で鎧が壊れる → 次の被弾で死亡（体力ゲージではない）', () => {
  const g = play();
  assert.equal(g.player.armor, true);
  assert.equal(hurtPlayer(g, g.player.x + 1), true);
  assert.equal(g.player.armor, false);
  assert.ok(g.events.some((e) => e.type === 'armorBreak'));
  assert.ok(Math.abs(g.player.inv - PLAYER.hurtInvuln) < 1e-9);
  assert.ok(g.player.vx < 0, 'ノックバックは当たった向きの反対へ');
  // 無敵の間は同じ接触で多重にダメージを受けない
  assert.equal(hurtPlayer(g, g.player.x + 1), false);
  run(g, {}, Math.ceil(PLAYER.hurtInvuln / TICK) + 2);
  assert.equal(g.player.inv, 0);
  hurtPlayer(g, g.player.x + 1);
  assert.equal(g.mode, 'dying');
});

test('死亡は約 1 秒、残機は今の 1 人を含み、0 でゲームオーバー', () => {
  for (const d of ['hard', 'easy']) {
    const g = play({ difficulty: d });
    assert.equal(g.lives, DIFFICULTY[d].lives);
    for (let k = DIFFICULTY[d].lives; k >= 1; k--) {
      killPlayer(g, 'enemy');
      let n = 0; while (g.mode === 'dying') { step(g, {}); n++; }
      assert.ok(Math.abs(n * TICK - PLAYER.deathTime) < 0.05, `死亡演出 ${n * TICK}s`);
      if (k > 1) { assert.equal(g.mode, 'ready'); assert.equal(g.lives, k - 1); toPlay(g); }
    }
    assert.equal(g.mode, 'gameover');
    assert.equal(g.lives, 0);
  }
});

test('復活: 鎧と槍・時間は初期値・得点はチェックポイントの値・復活無敵 2 秒・周囲に敵と弾がない', () => {
  const g = createGame({ stage: 0 });
  toPlay(g);
  g.player.x = 101.5; g.player.y = 3; run(g, {}, 2); // チェックポイント（x=101）を通る
  assert.equal(g.cp >= 0, true);
  const cpScore = g.score;
  g.score += 1234; g.weapon = 'axe'; g.time = 12; g.player.armor = false;
  killPlayer(g, 'enemy'); while (g.mode === 'dying') step(g, {});
  assert.equal(g.score, cpScore);
  assert.equal(g.weapon, 'lance');
  assert.equal(g.player.armor, true);
  assert.equal(g.time, DIFFICULTY.hard.time);
  assert.equal(g.player.inv, PLAYER.respawnInvuln);
  assert.equal(g.eshots.length, 0);
  const sp = g.cps[g.cp];
  for (const e of [...g.enemies, ...g.dormant]) assert.ok(Math.hypot(e.x - sp.x, e.y - sp.y) > 4.5);
  // 準備中は時間が止まる
  const t0 = g.time; run(g, {}, 30); assert.equal(g.mode, 'ready'); assert.equal(g.time, t0);
});

test('時間切れは死亡', () => {
  const g = play();
  g.time = 0.05; run(g, {}, 5);
  assert.equal(g.mode, 'dying');
  assert.equal(g.player.cause, 'time');
});

test('穴・水・溶岩は即死（鎧があっても）', () => {
  for (const [stage, x, y] of [[0, 57.5, 3], [2, 25, 2.5], [4, 29, 2.5]]) {
    const g = play({ stage });
    g.player.x = x; g.player.y = y; g.player.vy = -1; g.player.ground = false;
    run(g, {}, 90);
    assert.equal(g.mode === 'dying' || g.mode === 'ready' || g.lives < 3, true, `stage ${stage + 1}`);
    assert.ok(['pit', 'water', 'lava'].includes(g.player.cause) || g.lives < 3);
  }
});

test('武器: 発射間隔と同時存在数', () => {
  for (const id of ['lance', 'dagger', 'axe']) {
    const g = play(); g.weapon = id;
    let shots = 0, maxAlive = 0;
    for (let i = 0; i < 120; i++) { step(g, { attack: true }); shots += g.events.filter((e) => e.type === 'fire').length; maxAlive = Math.max(maxAlive, g.shots.length); }
    assert.ok(maxAlive <= WEAPONS[id].max, `${id} 同時 ${maxAlive}`);
    assert.ok(shots >= 3, `${id} 長押しで連射 ${shots}`);
    // 間隔: 発射の tick 差が interval 未満にならない
    const g2 = play(); g2.weapon = id; const ticks = [];
    for (let i = 0; i < 200; i++) { step(g2, { attack: true }); if (g2.events.some((e) => e.type === 'fire')) ticks.push(i); g2.shots.length = 0; }
    for (let k = 1; k < ticks.length; k++) assert.ok((ticks[k] - ticks[k - 1]) * TICK >= WEAPONS[id].interval - 1e-6);
  }
  const g = play(); g.weapon = 'torch';
  for (let i = 0; i < 240; i++) { step(g, { attack: true }); assert.ok(g.shots.length + g.burns.length <= WEAPONS.torch.max); }
});

test('高速の短剣も 1 タイル幅の敵をすり抜けない', () => {
  const g = createGame({ stage: 0 }); toPlay(g);
  g.weapon = 'dagger';
  g.enemies.push({ type: 'turret', x: g.player.x + 5, y: g.player.y, w: 0.3, h: 2, hp: 99, max: 99, hittable: true, harm: false, dead: false, st: 'idle', t: 0, hitT: 0, cd: 99, deadT: 0, dir: -1, home: null });
  step(g, { attack: true }); run(g, {}, 30);
  assert.ok(g.enemies.at(-1).hp < 99);
});

test('はしご: 上端・下端で振動せず、昇降中は攻撃できない', () => {
  const g = play({ stage: 0 });
  g.player.x = 73.5; g.player.y = 4; run(g, {}, 1);
  const ys = [];
  for (let i = 0; i < 160; i++) { step(g, { up: true, attack: true }); ys.push(g.player.y); if (g.player.climb) assert.equal(g.shots.length, 0); }
  assert.equal(g.player.climb, false); assert.equal(g.player.y, 8);
  for (let k = 1; k < ys.length; k++) assert.ok(ys[k] >= ys[k - 1] - 1e-9, '上り中に下がらない');
  run(g, { up: true }, 30); assert.equal(g.player.y, 8); assert.equal(g.player.climb, false);
  run(g, { down: true }, 200); assert.equal(g.player.y, 4); assert.equal(g.player.climb, false);
});

test('高難度のジャンプは踏み切りの速度で固定、易しいは少しだけ寄せられる', () => {
  for (const d of ['hard', 'easy']) {
    const g = play({ difficulty: d });
    g.player.x = 4; run(g, { right: true, jump: true }, 1);
    const vx0 = g.player.vx;
    run(g, { left: true }, 20);
    if (d === 'hard') assert.equal(g.player.vx, vx0); else assert.ok(g.player.vx < vx0);
  }
});

test('しゃがむと当たり判定が低くなり、低い天井の下では立ち上がらない', () => {
  const g = play();
  run(g, { down: true }, 3);
  assert.equal(g.player.h, PLAYER.hCrouch);
  g.tiles[Math.floor(g.player.y + 1.2) * g.def.W + Math.floor(g.player.x)] = 1;
  run(g, {}, 5);
  assert.equal(g.player.crouch, true);
});

test('稼ぎ防止: 倒した敵はカメラを往復しても復活せず、亡者の発生には上限がある', () => {
  const g = createGame({ stage: 0, god: true });
  toPlay(g);
  const s = g.spawners[0];
  let emerged = 0;
  for (let i = 0; i < 60 * 120; i++) { step(g, { right: (i / 200 | 0) % 2 === 0, left: (i / 200 | 0) % 2 === 1, attack: true }); emerged += g.events.filter((e) => e.type === 'ghoulEmerge').length; if (g.player.x > 38) g.player.x = 38; }
  assert.ok(emerged <= s.cap, `発生 ${emerged} ≤ ${s.cap}`);
  // 画面外へ離れた敵は元の位置で眠る（倒した敵は戻らない）
  const g2 = createGame({ stage: 0, god: true }); toPlay(g2);
  g2.player.x = 66; g2.player.y = 4; run(g2, {}, 240);
  const sk = g2.enemies.find((e) => e.type === 'skeleton');
  assert.ok(sk); sk.hp = 0.1; g2.shots.push({ kind: 'lance', x: sk.x, y: sk.y + 0.8, px: sk.x, py: sk.y, vx: 0, vy: 0, dist: 0, w: 1, h: 1, hits: new Set(), t: 0, face: 1 });
  step(g2, {}); assert.ok(g2.killed.has(sk.id));
  const score = g2.score;
  g2.player.x = 20; g2.player.y = 3; run(g2, {}, 300); g2.player.x = 66; g2.player.y = 4; run(g2, {}, 300);
  assert.ok(!g2.enemies.some((e) => e.id === sk.id) && !g2.dormant.some((e) => e.id === sk.id));
  assert.ok(g2.score - score < SCORE.strong * 3);
});

test('得点: 通常敵 100・強敵 300・ボス 1000・宝 200・残り時間 1 秒 10 点', () => {
  assert.deepEqual([SCORE.enemy, SCORE.strong, SCORE.boss, SCORE.treasure, SCORE.timeBonusPerSec], [100, 300, 1000, 200, 10]);
});

test('全 6 ステージ: 通常の操作だけで無傷のままボスの間に着ける（実際の物理で探索・再生）', () => {
  const curve = [];
  for (let i = 0; i < 6; i++) {
    const r = solveStage(i);
    assert.ok(r.ok, `ステージ ${i + 1} 到達不可 最遠 ${JSON.stringify(r.best)}`);
    assert.ok(r.seconds < DIFFICULTY.hard.time * 0.6, `ステージ ${i + 1} ${r.seconds}s`);
    assert.ok(replay(i, r.inputs).ok, `ステージ ${i + 1} 再生`);
    assert.ok(replay(i, r.inputs, { enemies: true, god: true }).ok, `ステージ ${i + 1} 敵ありの再生（無敵）`);
    curve.push(pressure(i, r.inputs).perMin);
  }
  // 難しさの曲線（撃たずに走り抜けたときの接触回数／分）は後のステージほど上がる（前のステージより 0.5 以上下がらない、最後は最初の 1.4 倍以上）
  for (let i = 1; i < 6; i++) assert.ok(curve[i] >= curve[i - 1] - 0.5, `難しさの曲線 ${curve.map((v) => v.toFixed(1)).join(' → ')}`);
  assert.ok(curve[5] >= curve[0] * 1.4, `難しさの曲線 ${curve.map((v) => v.toFixed(1)).join(' → ')}`);
});

// ボス戦の自動操作: ボスに向き、武器に合った距離を保ち、攻撃を押し続ける。高い所の相手には跳ぶ
function bossBot(g, weapon) {
  const p = g.player, b = g.boss;
  if (!b) return {};
  const dx = b.x - p.x, ad = Math.abs(dx);
  const [lo, hi] = weapon === 'torch' ? [1.8, 3.6] : weapon === 'axe' ? [2.5, 5] : [3, 7];
  const inp = { attack: g.tick % 2 === 0 };
  const dir = dx > 0 ? 1 : -1;
  if (p.face !== dir) inp[dir > 0 ? 'right' : 'left'] = true;
  else if (ad > hi) inp[dir > 0 ? 'right' : 'left'] = true;
  else if (ad < lo) inp[dir > 0 ? 'left' : 'right'] = true;
  const high = b.y + b.h * 0.4 > p.y + 1.6;
  if (high && g.tick % 50 === 0) inp.jump = true;
  return inp;
}
test('全ボス: どの武器でも撃破できる（予告と隙がある）', () => {
  for (let i = 0; i < 6; i++) for (const w of Object.keys(WEAPONS)) {
    const g = createGame({ stage: i, god: true, noEnemies: true });
    debugWarpBoss(g); toPlay(g);
    const bd = getStages()[i].boss;
    g.player.x = bd.x0 + 4; g.player.y = (g.def.vertical ? 102 : g.player.y);
    let t = 0;
    while (g.mode !== 'next' && g.mode !== 'ending' && t < 60 * 150) { g.weapon = w; g.time = 999; step(g, bossBot(g, w)); t++; }
    assert.ok(g.mode === 'next' || g.mode === 'ending', `ステージ ${i + 1} ${w}: 撃破できない（残り ${g.boss && g.boss.hp.toFixed(1)}）`);
  }
});

test('ステージ遷移: クリアで次へ、最終ステージでエンディング、再挑戦は先頭から初期残機・得点 0', () => {
  const g = createGame({ stage: 5, god: true, noEnemies: true });
  debugWarpBoss(g); toPlay(g); g.player.x = g.def.boss.x0 + 4; run(g, { right: true }, 10); run(g, {}, 200);
  g.boss.hp = 0.5; g.boss.hittable = true;
  g.shots.push({ kind: 'lance', x: g.boss.x, y: g.boss.y + 1, px: 0, py: 0, vx: 0, vy: 0, dist: 0, w: 3, h: 3, hits: new Set(), t: 0, face: 1 });
  let t = 0; while (g.mode !== 'ending' && t++ < 60 * 30) { g.boss && (g.boss.hittable = true); step(g, {}); }
  assert.equal(g.mode, 'ending');
  const g2 = createGame({ stage: 2 }); g2.score = 999; g2.lives = 0; retryStage(g2);
  assert.equal(g2.score, 0); assert.equal(g2.lives, DIFFICULTY.hard.lives); assert.equal(g2.stageIndex, 2); assert.equal(g2.cp, -1);
  const g3 = createGame({ stage: 0 }); g3.weapon = 'axe'; nextStage(g3); assert.equal(g3.stageIndex, 1); assert.equal(g3.weapon, 'axe');
});

test('崩れる足場: 乗ると震え、高難度は 0.55 秒で崩れて落ち、3 秒後に元に戻る', () => {
  const g = createGame({ stage: 2, noEnemies: true });
  g.mode = 'play'; g.time = 999; g.god = true;
  const i = g.movers.findIndex((m) => m.crumble), m = g.movers[i];
  assert.ok(i >= 0, 'ステージ 3 に崩れる足場がある');
  Object.assign(g.player, { x: m.x + 1, y: m.y + 0.01, vx: 0, vy: 0 });
  let t = 0; while (m.st !== 'fall' && t < 120) { step(g, {}); t++; }
  assert.equal(m.st, 'fall'); assert.ok(t >= 30 && t <= 40, `崩れるまで ${t} tick`);
  const y0 = g.player.y; for (let k = 0; k < 20; k++) step(g, {});
  assert.ok(g.player.y < y0 - 0.3 || g.mode !== 'play', '足場と一緒に落ちる');
  // 戻る: 足場の状態だけ進める
  const g2 = createGame({ stage: 2, noEnemies: true }); g2.mode = 'play'; g2.time = 999;
  const m2 = g2.movers[i]; m2.st = 'gone'; m2.t = 0; m2.off = true;
  for (let k = 0; k < 60 * 3.2; k++) step(g2, {});
  assert.equal(m2.st, 'idle'); assert.equal(m2.off, false); assert.equal(m2.cy, m2.y);
});

test('消えては現れる足場: 周期どおりに消え、消える前に点滅の合図が出る', () => {
  const g = createGame({ stage: 5, noEnemies: true }); g.mode = 'play'; g.time = 999;
  const bl = g.movers.filter((m) => m.blink);
  assert.equal(bl.length, 3);
  const seen = bl.map(() => ({ on: 0, off: 0, warn: 0 }));
  for (let k = 0; k < 180; k++) { step(g, {}); bl.forEach((m, i) => { seen[i][m.off ? 'off' : 'on']++; if (m.warn) seen[i].warn++; }); }
  for (const s of seen) { assert.ok(Math.abs(s.on - 120) <= 2 && Math.abs(s.off - 60) <= 2, JSON.stringify(s)); assert.ok(Math.abs(s.warn - 36) <= 2, JSON.stringify(s)); }
});

test('沈む墓土: 乗っている間は沈み（最大 1.6）、降りると元の高さへ戻る', () => {
  const g = createGame({ stage: 0, noEnemies: true }); g.mode = 'play'; g.time = 999; g.god = true;
  const m = g.movers.find((q) => q.sink); assert.ok(m, 'ステージ 1 に沈む墓土がある');
  Object.assign(g.player, { x: m.x + 1, y: m.y + 0.01, vx: 0, vy: 0 });
  for (let k = 0; k < 60; k++) step(g, {});
  assert.ok(m.cy < m.y - 0.7 && m.cy > m.y - 1.0, `1 秒で ${(m.y - m.cy).toFixed(2)} 沈む`);
  assert.ok(Math.abs(g.player.y - m.cy) < 0.02, '騎士も一緒に沈む');
  for (let k = 0; k < 120; k++) step(g, {});
  assert.ok(Math.abs(m.cy - (m.y - 1.6)) < 1e-6, '最大 1.6 で止まる');
  g.player.x = 5; g.player.y = 3; g.player.onMover = -1; // 降りた（離れた地面へ）
  for (let k = 0; k < 90; k++) step(g, {});
  assert.ok(Math.abs(m.cy - m.y) < 1e-6, '元の高さへ戻る');
});

test('投げた瞬間の足止め: 高難度は 0.10 秒だけ止まり、易しいは止まらない', () => {
  for (const [diff, expectStop] of [['hard', true], ['easy', false]]) {
    const g = toPlay(createGame({ difficulty: diff, noEnemies: true }));
    run(g, { right: true }, 30);
    step(g, { right: true, attack: true });
    const x0 = g.player.x;
    run(g, { right: true }, 3);
    if (expectStop) assert.ok(Math.abs(g.player.x - x0) < 1e-6, `${diff} は止まる`);
    else assert.ok(g.player.x - x0 > 0.05, `${diff} は歩き続ける`);
    run(g, { right: true }, 8);
    assert.ok(g.player.x - x0 > 0.1, `${diff} は 0.10 秒後に歩き出す`);
  }
});

test('ジャンプの頂点: 高さはほぼ変えずに、頂点付近で約 3 フレーム長く浮く', () => {
  const jump = () => {
    const g = toPlay(createGame({ noEnemies: true }));
    run(g, {}, 10);
    const y0 = g.player.y; let top = y0, hang = 0;
    step(g, { jump: true });
    for (let i = 0; i < 90 && !(g.player.ground && i > 5); i++) { step(g, {}); top = Math.max(top, g.player.y); if (Math.abs(g.player.vy) < PLAYER.apexVy) hang++; }
    return { h: top - y0, hang };
  };
  const k = PLAYER.apexK; PLAYER.apexK = 1; const plain = jump(); PLAYER.apexK = k; const now = jump();
  assert.ok(Math.abs(now.h - plain.h) < 0.03, `頂点 ${plain.h.toFixed(3)} → ${now.h.toFixed(3)}u`);
  assert.ok(now.hang >= plain.hang + 2, `浮く時間 ${plain.hang} → ${now.hang} フレーム`);
});

test('揺れる吊り足場: 塔の 2 か所にあり、振り子の弧で動き、乗った騎士を運ぶ', () => {
  const def = getStages()[3];
  const sw = def.movers.filter((m) => m.swing);
  assert.equal(sw.length, 2);
  const g = toPlay(createGame({ stage: 3, noEnemies: true }));
  const i = g.movers.findIndex((m) => m.swing), m = g.movers[i];
  const p = g.player; p.x = m.cx + m.w / 2; p.y = m.cy + 0.01; p.vx = p.vy = 0;
  run(g, {}, 2);
  assert.ok(p.ground && p.onMover === i, '板に乗る');
  const xs = [];
  for (let k = 0; k < 200; k++) { step(g, {}); xs.push(m.cx); assert.ok(Math.abs(p.y - m.cy) < 0.02 || !p.ground, '板と一緒に上下する'); }
  assert.ok(Math.max(...xs) - Math.min(...xs) > 2, '左右に 2u 以上揺れる');
  assert.ok(Math.abs((m.cy - m.y) - m.swing.len * (1 - Math.cos(m.ang))) < 1e-9, '端では持ち上がる（振り子の弧）');
});

test('落ちる鐘: 真下で揺れて落ち、立ち止まると当たり、床で足場として残る', () => {
  const g = toPlay(createGame({ stage: 1, noEnemies: true }));
  const i = g.movers.findIndex((m) => m.bell), m = g.movers[i];
  assert.ok(i >= 0 && g.movers.filter((q) => q.bell).length === 3, '地下墓所に 3 つ');
  const p = g.player; p.x = m.cx + m.w / 2; p.y = 3; p.vx = p.vy = 0; p.armor = true; p.inv = 0;
  const evs = [];
  for (let k = 0; k < 120 && m.st !== 'landed'; k++) { step(g, {}); evs.push(...g.events.map((e) => e.type)); }
  assert.ok(evs.includes('bellShake'), '揺れの予告');
  assert.ok(evs.includes('armorBreak') || evs.includes('death') || !p.armor, '立ち止まると当たる');
  assert.equal(m.st, 'landed');
  assert.ok(Math.abs(m.cy - (3 + 1.3)) < 1e-9 && !m.off, '床の上に高さ 1.3 の足場');
});

test('墓守の 3 つ目の攻撃: 体力 2/3 以下でランタンを掲げ、追ってくる鬼火を放つ', () => {
  const g = toPlay(createGame({ stage: 0, noEnemies: true, god: true }));
  debugWarpBoss(g); toPlay(g); g.player.x = g.def.boss.x0 + 4; run(g, { right: true }, 10); run(g, {}, 400);
  const b = g.boss; assert.ok(b, 'ボスが出る');
  b.hp = b.max * 0.5; b.phase = 2;
  const seen = new Set(); let wisps = 0, homed = false;
  for (let i = 0; i < 60 * 30 && !wisps; i++) { step(g, {}); seen.add(b.st); wisps = g.eshots.filter((s) => s.kind === 'wisp').length; }
  assert.ok(seen.has('lanternWind') && wisps >= 3, `鬼火 ${wisps}`);
  const w = g.eshots.find((s) => s.kind === 'wisp');
  for (let i = 0; i < 40; i++) step(g, {});
  const d0 = Math.hypot(g.player.x - w.x, g.player.y + 0.8 - w.y);
  for (let i = 0; i < 60; i++) step(g, {});
  if (!w.dead) homed = Math.hypot(g.player.x - w.x, g.player.y + 0.8 - w.y) < d0;
  assert.ok(homed || w.dead, '鬼火は騎士へ寄ってくる');
});

test('魔女の 3 つ目の攻撃: 体力 2/3 以下で高く昇り、騎士の足元と左右へ時間差の落雷（予告つき）', () => {
  const si = getStages().findIndex((s) => s.boss && s.boss.type === 'witch');
  const g = toPlay(createGame({ stage: si, noEnemies: true, god: true }));
  debugWarpBoss(g); toPlay(g); g.player.x = g.def.boss.x0 + 4; run(g, { right: true }, 10); run(g, {}, 400);
  const b = g.boss; assert.ok(b && b.type === 'witch', 'ボスが出る');
  b.hp = b.max * 0.5; b.phase = 2;
  const seen = new Set(); let bolts = [];
  for (let i = 0; i < 60 * 30 && !bolts.length; i++) { step(g, {}); seen.add(b.st); bolts = g.eshots.filter((s) => s.kind === 'pillar' && s.bolt); }
  assert.ok(seen.has('boltWind') && bolts.length >= 3, `落雷 ${bolts.length}`);
  const warns = bolts.map((s) => s.warn);
  assert.ok(warns.every((w, i) => i === 0 || w > warns[i - 1]) && warns[0] >= 0.5, '印が出てから順に落ちる');
  assert.ok(!bolts.some((s) => s.active), '予告の間は当たらない');
});

test('沼獣の 3 つ目の攻撃: 体力 2/3 以下で潜ったまま全部の井戸から間欠泉（近い井戸から順に・予告つき）', () => {
  const si = getStages().findIndex((s) => s.boss && s.boss.type === 'riverbeast');
  const g = toPlay(createGame({ stage: si, noEnemies: true, god: true }));
  debugWarpBoss(g); toPlay(g); g.player.x = g.def.boss.x0 + 4; run(g, { right: true }, 10); run(g, {}, 400);
  const b = g.boss; assert.ok(b && b.type === 'riverbeast', 'ボスが出る');
  b.hp = b.max * 0.5; b.phase = 2;
  const seen = new Set(); let gs = [];
  for (let i = 0; i < 60 * 40 && !gs.length; i++) { step(g, {}); seen.add(b.st); gs = g.eshots.filter((s) => s.kind === 'geyser'); }
  assert.ok(seen.has('geyserWind') && gs.length === 3, `間欠泉 ${gs.length}`);
  const px = g.player.x, byWarn = gs.slice().sort((a, c) => a.warn - c.warn);
  assert.ok(Math.abs(byWarn[0].x - px) <= Math.abs(byWarn[2].x - px), '近い井戸から噴く');
  assert.ok(!gs.some((s) => s.active), '予告の間は当たらない');
  for (let i = 0; i < 60 * 4; i++) step(g, {});
  assert.ok(!g.eshots.some((s) => s.kind === 'geyser'), '噴き終わると消える');
  assert.ok(seen.has('geyserWind') && ['submerged', 'ripple', 'leap', 'onLand', 'back', 'geyserWind'].includes(b.st), 'また潜って次の攻撃へ');
});

test('守護者の 3 つ目の攻撃: 体力 2/3 以下で羽根の雨（すき間は 1 か所・騎士から離れた所）', () => {
  const si = getStages().findIndex((s) => s.boss && s.boss.type === 'warden');
  const g = toPlay(createGame({ stage: si, noEnemies: true, god: true }));
  debugWarpBoss(g); toPlay(g); g.player.x = g.def.boss.x0 + 6; g.player.y = g.def.boss.y0 + 0.5; g.player.vy = 0; run(g, { right: true }, 10); run(g, {}, 400);
  const b = g.boss; assert.ok(b && b.type === 'warden', 'ボスが出る');
  b.hp = b.max * 0.5; b.phase = 2;
  const seen = new Set(); let rain = [];
  for (let i = 0; i < 60 * 40 && !rain.length; i++) { step(g, {}); seen.add(b.st); rain = g.eshots.filter((s) => s.kind === 'feather' && s.rain); }
  assert.ok(seen.has('rainWind') && rain.length >= 8, `羽根 ${rain.length}`);
  const d = Math.abs(b.gap - g.player.x); assert.ok(d >= 3 && d <= 7.01, `すき間までの距離 ${d}`);
  assert.ok(!rain.some((s) => Math.abs(s.x - b.gap) < 1.0), 'すき間には降らない');
  assert.ok(rain.every((s) => s.y > g.player.y + 6), '高い所から降り始める（見てから動ける）');
});

test('炎騎士の 3 つ目の攻撃: 体力 2/3 以下で前方に火柱を 2 回に分けて噴かせる（交互・印つき・避ける場所がある）', () => {
  const si = getStages().findIndex((s) => s.boss && s.boss.type === 'flameknight');
  const g = toPlay(createGame({ stage: si, noEnemies: true, god: true }));
  debugWarpBoss(g); toPlay(g); g.player.x = g.def.boss.x0 + 3; run(g, { right: true }, 10); run(g, {}, 400);
  const b = g.boss; assert.ok(b && b.type === 'flameknight', 'ボスが出る');
  b.hp = b.max * 0.5; b.phase = 2;
  const seen = new Set(); let fs = [];
  for (let i = 0; i < 60 * 40 && !fs.length; i++) { step(g, { left: (i % 120) < 60, right: (i % 120) >= 60 && g.player.x < b.x - 6 }); seen.add(b.st); fs = g.eshots.filter((s) => s.kind === 'geyser' && s.fire); }
  assert.ok(seen.has('eruptWind') && fs.length >= 4, `火柱 ${fs.length}`);
  const ws = [...new Set(fs.map((s) => s.warn.toFixed(3)))];
  assert.equal(ws.length, 2, '2 回に分けて噴く');
  assert.ok(fs.every((s, i) => i === 0 || s.warn !== fs[i - 1].warn), '隣どうしは別の回（間に立てる）');
  assert.ok(!fs.some((s) => s.active), '予告の間は当たらない');
});

test('先行入力: 着地の 2 フレーム前に押して離したジャンプも、投げの間隔中に押した攻撃も取りこぼさない', () => {
  for (const d of ['hard', 'easy']) {
    // 着地までのフレーム数を同じ条件の別の試合で測る
    const a = play({ difficulty: d }); step(a, { jump: true }); let land = 1; while (!a.player.ground && land < 200) { step(a, {}); land++; }
    const g = play({ difficulty: d }); step(g, { jump: true });
    for (let i = 1; i < land - 2; i++) step(g, {});
    step(g, { jump: true }); step(g, {}); step(g, {}); step(g, {}); step(g, {});
    assert.equal(g.player.state, 'jump', `${d}: 着地前の押しで跳び直す`);
    assert.ok(g.player.vy > 0);
    // 攻撃: 1 本投げた直後（間隔中）に 1 フレームだけ押して離す → 間隔が明けたら出る
    const h = play({ difficulty: d }); step(h, { attack: true }); const n0 = h.shots.length;
    while (h.player.fireCD > 0.1) step(h, {}); // 間隔の明ける 0.1 秒前に押す
    step(h, { attack: true }); assert.ok(!h.events.some((e) => e.type === 'fire')); let fired = false;
    for (let i = 0; i < 40; i++) { step(h, {}); if (h.events.some((e) => e.type === 'fire')) fired = true; }
    assert.ok(n0 >= 1 && fired, `${d}: 間隔中の攻撃も出る`);
  }
});

test('ステージ 5 の満ち引きする溶岩: 予兆 → 上昇 → 引く、満ちた溶岩に触れると死ぬ（床の高さは越えない）', async () => {
  const { tideLevel } = await import('../shared/core.js');
  const def = getStages()[4], t = def.tides[0];
  assert.ok(t, 'ステージ 5 に満ち引きがある');
  const at = (k, d = 'hard') => tideLevel(t, k - t.phase, d);
  assert.equal(at(1).level, t.base); assert.ok(at(3).warn, '上がる前に知らせる');
  assert.ok(Math.abs(at(4.8).level - t.peak.hard) < 1e-9 && at(4.8, 'easy').level < at(4.8).level, '易しいは低い');
  assert.ok(t.peak.hard < 4, '両岸の床（高さ 4）より上には満ちない');
  const g = play({ stage: 4 }); g.player.x = (t.x0 + t.x1) / 2; g.player.y = 3.3; g.player.vy = 0; g.player.ground = true;
  g.tw = 4.8 - t.phase - 1 / 60; step(g, {});
  assert.equal(g.mode, 'dying', '満ちた溶岩の中で死ぬ'); assert.equal(g.player.cause, 'lava');
});

test('鉄塊鬼の構え: 正面の槍・短剣は弾く、背中・振り下ろした後・斧は通る', () => {
  const mk = (st, face, weapon, fromRight, D = 4) => {
    const g = play({ stage: 4 }); g.enemies.length = 0; g.weapon = weapon;
    const p = g.player; p.y = 4; p.ground = true;
    const e = { id: 999, type: 'brute', x: p.x + (fromRight ? -D : D), y: 4, w: 1.3, h: 2.1, hp: 9, max: 9, st, t: 0, face, vx: 0, vy: 0, hittable: true, dead: false, deadT: 0, hitT: 0, phase: 0, ground: true, walker: true };
    g.enemies.push(e); p.face = fromRight ? -1 : 1; p.x = e.x + (fromRight ? D : -D);
    return { g, e };
  };
  // 正面（鬼は左向き＝騎士の方）から槍: 弾かれる
  { const { g, e } = mk('idle', -1, 'lance', false); g.enemies[0].guard = true; let guard = 0; for (let i = 0; i < 40; i++) { step(g, { attack: i === 0 }); guard += g.events.filter((v) => v.type === 'guard').length; if (e.st !== 'idle' && e.st !== 'walk') break; } assert.ok(guard >= 1 && e.hp === 9, '正面の槍は弾く'); }
  // 背中から槍: 当たる
  { const { g, e } = mk('idle', 1, 'lance', false); e.ai = 'none'; let hit = false; for (let i = 0; i < 30 && !hit; i++) { e.face = 1; step(g, { attack: i === 0 }); hit = e.hp < 9; } assert.ok(hit, '背中は当たる'); }
  // 振り下ろした後（recover）は正面でも当たる
  { const { g, e } = mk('recover', -1, 'lance', false); let hit = false; for (let i = 0; i < 30 && !hit; i++) { e.st = 'recover'; e.t = 0; step(g, { attack: i === 0 }); hit = e.hp < 9; } assert.ok(hit, '隙は当たる'); }
  // 斧の弧は構えを越える
  { const { g, e } = mk('idle', -1, 'axe', false, 6); let hit = false; for (let i = 0; i < 60 && !hit; i++) { step(g, { attack: i === 0 }); hit = e.hp < 9; } assert.ok(hit, '斧は通る'); }
});

// 当てた瞬間の静止は武器ごと: 斧＞槍＞火炎＞短剣（短剣は雑魚では止めず、強敵だけ一瞬）
test('武器ごとのヒットストップ', async () => {
  const { hitStop } = await import('../shared/hitfx.js');
  const d = (w, s) => hitStop('enemyDie', w, s);
  assert.ok(d('axe') > d('lance') && d('lance') > d('torch') && d('torch') > d('dagger'));
  assert.equal(d('dagger'), 0); assert.ok(d('dagger', true) > 0 && d('dagger', true) < d('lance', true));
  assert.ok(d('axe', true) <= 0.14, '長くても 0.14 秒まで（操作が止まりすぎない）');
  assert.equal(d('lance'), 0.04); assert.equal(hitStop('bossHit', 'lance'), 0.035);
  assert.equal(d('unknown'), 0.04, '知らない武器は槍と同じ');
});

test('待ち伏せ: 囲いに入ると閉じ、波を全部倒すと開いて褒美と 1000 点（中間地点の規則で一度きり）', async () => {
  const { getStages } = await import('../shared/stages.js');
  const st = getStages();
  assert.ok(st.filter((d) => d.ambushes && d.ambushes.length).length >= 5, '5 ステージ以上に待ち伏せ');
  for (let i = 0; i < st.length; i++) for (const [j, a0] of (st[i].ambushes || []).entries()) {
    const a = { ...a0, id: j };
    const g = createGame({ stage: i, god: true }); g.mode = 'play'; g.time = 9999;
    const p = g.player; p.x = a.x0 + 4; p.y = a.y; p.vx = 0; p.vy = 0;
    g.enemies = []; g.dormant = []; g.spawners = [];
    let closed = false, waves = 0, clear = null, frames = 0;
    for (; frames < 60 * 120 && !clear; frames++) {
      // 一番近い待ち伏せの敵の方を向き、その場で撃ち続ける（離れすぎたら寄る）
      const t = g.enemies.filter((e) => e.amb === a.id && !e.dead).sort((u, v) => Math.abs(u.x - p.x) - Math.abs(v.x - p.x))[0];
      const inp = { attack: frames % 8 < 4 };
      if (t) { const want = t.x > p.x ? 1 : -1, far = Math.abs(t.x - p.x) > 7; if (want !== p.face || far) inp[want > 0 ? 'right' : 'left'] = true; }
      step(g, inp);
      for (const e of g.events) { if (e.type === 'ambush') closed = true; if (e.type === 'ambushWave') waves++; if (e.type === 'ambushClear') clear = e; }
      if (closed && !clear) assert.ok(p.x >= a.x0 + 0.4 && p.x <= a.x1 - 0.4, `ステージ ${i + 1}: 囲いの外へ出ない`);
      if (g.mode !== 'play') break;
    }
    assert.ok(closed, `ステージ ${i + 1}: 待ち伏せが始まる`);
    assert.ok(clear, `ステージ ${i + 1}: 波をすべて倒して開く（${(frames / 60).toFixed(0)} 秒・残り ${g.enemies.filter((e) => e.amb === a.id && !e.dead).map((e) => e.type)}）`);
    assert.equal(waves, a.waves.length - 1, `ステージ ${i + 1}: 波の数`);
    assert.ok(g.items.some((it) => it.kind === (a.reward?.kind || 'treasure') && it.id == null), '褒美が落ちる');
    assert.equal(g.amb, null);
    assert.ok(g.killed.has('amb' + a.id), `ステージ ${i + 1}: 記録 ${[...g.killed]} mode ${g.mode}`);
  }
});

test('魔城の主: 形態ごとに新しい攻撃（骨の噴水・地を這う衝撃波・冥府の火柱）が出て、避け方が成り立つ', () => {
  const seen = { 1: new Set(), 2: new Set(), 3: new Set() };
  for (const ph of [1, 2, 3]) {
    const g = createGame({ stage: 5, god: true, noEnemies: true }); debugWarpBoss(g); toPlay(g); g.player.x = g.def.boss.x0 + 4; run(g, { right: true }, 10);
    for (let i = 0; i < 60 * 40 && !(g.boss && g.mode === 'play'); i++) step(g, {});
    const b = g.boss; b.phase = ph;
    for (let i = 0; i < 60 * 40; i++) {
      step(g, {}); seen[ph].add(b.st);
      if (b.st === 'channel' && b.t < TICK * 1.5) { // 火柱を出した直後: 安全な輪の ±1.5u に火柱がなく、それ以外は床を埋める
        const m = g.eshots.find((s) => s.kind === 'mark' && s.safe); assert.ok(m, '安全な輪');
        const gs = g.eshots.filter((s) => s.kind === 'geyser');
        assert.ok(gs.length >= 15 && gs.every((s) => Math.abs(s.x - m.x) >= 1.5), '輪の中に火柱がない');
      }
    }
  }
  assert.ok(seen[1].has('boneWind'), '1 形態: 骨の噴水');
  assert.ok(seen[2].has('quakeWind'), '2 形態: 地を這う衝撃波');
  assert.ok(seen[3].has('hellWind') && seen[3].has('channel'), '3 形態: 冥府の火柱');
});

test('かすめた弾: 当たらずに近くを通ると graze が 1 回だけ出る（遠い弾・当たった弾では出ない）', () => {
  const g = play(); g.time = 999;
  const p = g.player, ev = [];
  const fly = (dy) => { g.eshots.push({ kind: 'orb', x: p.x - 3, y: p.y + p.h * 0.92 + dy, px: p.x - 3, py: p.y, vx: 8, vy: 0, r: 0.26, t: 0, life: 2, ghost: true }); for (let k = 0; k < 60; k++) { step(g, {}); ev.push(...g.events); } };
  fly(0.5); // 頭の上 0.5u（当たり判定 0.26 の外、かすめ範囲 0.45+0.26 の内）
  assert.equal(ev.filter((e) => e.type === 'graze').length, 1);
  assert.equal(p.armor, true, 'かすめただけでは鎧は壊れない');
  ev.length = 0; fly(2.5);
  assert.equal(ev.filter((e) => e.type === 'graze').length, 0, '遠い弾ではかすめない');
});

test('隠し部屋: 各ステージに 1 つ。ひびの壁に 3 回当てると崩れて宝が出て、部屋に入って取れる', () => {
  for (let i = 0; i < 6; i++) {
    const g = createGame({ stage: i, god: true, noEnemies: true }); toPlay(g); g.time = 999;
    assert.equal(g.secrets.length, 1, `ステージ ${i + 1} に隠し部屋`);
    const sc = g.secrets[0], fromLeft = sc.wallX < sc.x0, p = g.player;
    Object.assign(p, { x: fromLeft ? sc.wallX - 1.2 : sc.wallX + 1.8, y: sc.y, vx: 0, vy: 0, face: fromLeft ? 1 : -1, climb: false, ground: true });
    const ev = [];
    for (let k = 0; k < 240 && !sc.open; k++) { step(g, { attack: k % 20 < 2 }); ev.push(...g.events); }
    assert.ok(sc.open, `ステージ ${i + 1} の壁が崩れる`);
    assert.equal(ev.filter((e) => e.type === 'wallHit').length, 3, `ステージ ${i + 1} は 3 回で崩れる`);
    assert.ok(ev.some((e) => e.type === 'secretOpen'));
    const t0 = g.stats.treasures;
    for (let k = 0; k < 240 && g.stats.treasures === t0; k++) step(g, { [fromLeft ? 'right' : 'left']: true, jump: k % 40 < 12 }); // 段差は跳んで越える
    assert.equal(g.stats.treasures, t0 + 1, `ステージ ${i + 1} の隠し部屋の宝を取れる`);
  }
});

test('開始（READY→GO）の直前 0.2 秒に押した跳ぶ・投げるは捨てずに、開始の最初の歩で効く', async () => {
  const { READY_BUF } = await import('../shared/core.js');
  for (const diff of ['hard', 'easy']) for (const key of ['jump', 'attack']) {
    const g = createGame({ stage: 0, noEnemies: true, difficulty: diff });
    while (g.mode === 'ready' && g.modeT > READY_BUF / 2) step(g, {});
    step(g, { [key]: true }); // 開始の 0.1 秒前に 1 歩だけ押して離す
    let n = 0; while (g.mode === 'ready' && n < 60) { step(g, {}); n++; }
    assert.equal(g.mode, 'play');
    step(g, {}); step(g, {});
    if (key === 'jump') assert.ok(g.player.vy > 0 || g.player.y > 4.001, `${diff}: 開始の直後に跳んでいる`);
    else assert.ok(g.shots.length > 0, `${diff}: 開始の直後に投げている`);
  }
  // それより前の押下は今までどおり効かない（開始の 1 秒前）
  const g = createGame({ stage: 0, noEnemies: true });
  while (g.modeT > 1) step(g, {});
  step(g, { jump: true }); while (g.mode === 'ready') step(g, {}); step(g, {}); step(g, {});
  assert.ok(g.player.ground && g.player.vy === 0, '早すぎる押下は持ち越さない');
});
