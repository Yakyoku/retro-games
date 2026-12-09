// 共通コアの試験（node --test tests/）
import test from 'node:test';
import assert from 'node:assert/strict';
import { properIntersect, pointInPoly, area, sweptMinDist } from '../shared/core/geom.js';
import { Rope } from '../shared/core/rope.js';
import { Game, findClosure, sameEdge } from '../shared/core/game.js';
import { STAGES, BONUS, LESSONS } from '../shared/core/stages.js';
import { C, BOARD, multiplier } from '../shared/core/config.js';

const P = (x, y) => ({ x, y });
const toward = (p, t) => { if (!t) return { x: 0, y: 0 }; const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy); return d < 0.04 ? { x: 0, y: 0 } : { x: dx / d, y: dy / d }; };
function drive(g, rt, bt, max = 900) {
  const ev = [];
  for (let i = 0; i < max; i++) {
    g.step({ r: toward(g.red, rt), b: toward(g.blue, bt) });
    ev.push(...g.events);
    const ok = (p, t) => !t || Math.hypot(p.x - t.x, p.y - t.y) < 0.05;
    if (ok(g.red, rt) && ok(g.blue, bt)) break;
  }
  return ev;
}
function idle(g, n) { const ev = []; for (let i = 0; i < n; i++) { g.step({ r: P(0, 0), b: P(0, 0) }); ev.push(...g.events); } return ev; }
function playing(opts) { const g = new Game(opts); idle(g, 80); assert.equal(g.phase, g.kind === 'bonus' ? 'bonus' : 'play'); return g; }

// ───────── 幾何 ─────────
test('交差: 端点で接するだけ・平行な重なりは不成立', () => {
  assert.ok(properIntersect(P(0, 0), P(2, 2), P(0, 2), P(2, 0)));
  assert.equal(properIntersect(P(0, 0), P(1, 1), P(1, 1), P(2, 0)), null);  // 端点で接する
  assert.equal(properIntersect(P(0, 0), P(2, 0), P(1, 0), P(3, 0)), null);  // 重なり
  assert.equal(properIntersect(P(0, 0), P(2, 0), P(1, 0), P(1, 1)), null);  // T 字で触れるだけ
});
test('内外判定: 境界上は許容誤差内なら内側', () => {
  const sq = [P(0, 0), P(4, 0), P(4, 4), P(0, 4)];
  assert.ok(pointInPoly(P(2, 2), sq));
  assert.ok(!pointInPoly(P(5, 2), sq));
  assert.ok(pointInPoly(P(4.03, 2), sq, 0.05));
  assert.ok(!pointInPoly(P(4.2, 2), sq, 0.05));
  // 凹形（コの字）のへこみは外側
  const U = [P(0, 0), P(6, 0), P(6, 6), P(4, 6), P(4, 2), P(2, 2), P(2, 6), P(0, 6)];
  assert.ok(!pointInPoly(P(3, 4), U));
  assert.ok(pointInPoly(P(1, 4), U));
});
test('掃引判定: 1 tick ですれ違う高速の敵もすり抜けない', () => {
  // 自機は止まっている。敵が 1 tick で 3 単位動いて自機の上を通過
  assert.ok(sweptMinDist(P(5, 5), P(5, 5), P(3.5, 5), P(6.5, 5)) < 0.01);
  assert.ok(sweptMinDist(P(5, 5), P(5, 5), P(3.5, 7), P(6.5, 7)) > 1.9);
});

// ───────── 閉領域 ─────────
test('閉領域: 単純な自己交差で輪を 1 つ切り出す', () => {
  // 赤(2,8) → 杭(6,2) → 杭(10,8)... 青(2,4) が赤の線分を横切る
  const w = [P(2, 8), P(6, 2), P(10, 8), P(1, 4)];
  const h = findClosure(w);
  assert.ok(h);
  assert.ok(area(h.poly) > 5);
  assert.equal(h.rest.length, 3);
});
test('閉領域: 8 の字は 2 つの小さい輪になり、盤面全体を捕まえない', () => {
  const w = [P(1, 1), P(5, 5), P(9, 1), P(13, 5), P(13, 1), P(9, 5), P(5, 1), P(1, 5)];
  const polys = [];
  let work = w;
  for (let i = 0; i < 8; i++) { const h = findClosure(work); if (!h) break; polys.push(h.poly); work = h.rest; }
  assert.ok(polys.length >= 2);
  for (const p of polys) assert.ok(area(p) < 0.1 * BOARD.area, `輪が大きすぎる: ${area(p)}`);
  // どの輪にも (20,15) は入らない
  for (const p of polys) assert.ok(!pointInPoly(P(20, 15), p));
});
test('閉領域: 接するだけ・重なるだけ・重複点は不成立', () => {
  assert.equal(findClosure([P(0, 0), P(4, 0), P(4, 4), P(4, 0.5)]), null);         // 折り返して重なる
  assert.equal(findClosure([P(0, 0), P(2, 0), P(2, 0), P(4, 0)]), null);            // 重複点
  assert.equal(findClosure([P(0, 0), P(3, 3), P(6, 0), P(9, 3)]), null);            // 交差なし
});
test('閉領域: 端が既存ラインに触れたら閉じる', () => {
  const h = findClosure([P(4, 4.05), P(2, 8), P(8, 8), P(8, 4), P(0, 4)]);
  assert.ok(h);
  assert.ok(pointInPoly(P(5, 6), h.poly));
});

// ───────── ライン ─────────
function line(a, b, step = 0.08) { const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step); const o = []; for (let i = 1; i <= n; i++) o.push(P(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n)); return o; }
const AROUND = [...line(P(8, 16), P(8, 4)), ...line(P(8, 4), P(16, 4)), ...line(P(16, 4), P(16, 16))];
test('ライン: 杭に掛かり、逆に動くと最後に掛かった杭から外れる', () => {
  const rope = new Rope([P(12, 9), P(14, 12)]);
  let r = P(8, 16); const b = P(12, 16);
  const seq = [];
  for (const p of AROUND) { rope.moveRed(r, p, b); r = p; const k = rope.anchors.map((a) => a.peg).join(','); if (seq[seq.length - 1] !== k) seq.push(k); }
  assert.deepEqual(seq, ['', '0', '1,0']);
  for (const p of [...AROUND].reverse().slice(1).concat([P(8, 16)])) { rope.moveRed(r, p, b); r = p; const k = rope.anchors.map((a) => a.peg).join(','); if (seq[seq.length - 1] !== k) seq.push(k); }
  assert.deepEqual(seq, ['', '0', '1,0', '0', ''], '最後に掛かった杭から外れていない');
});
test('ライン: 青の端からも同じ規則で掛かり・外れる', () => {
  const rope = new Rope([P(12, 9), P(14, 12)]);
  const r = P(12, 16); let b = P(8, 16);
  for (const p of AROUND) { rope.moveBlue(b, p, r); b = p; }
  assert.deepEqual(rope.anchors.map((a) => a.peg), [0, 1]);
  for (const p of [...AROUND].reverse().slice(1).concat([P(8, 16)])) { rope.moveBlue(b, p, r); b = p; }
  assert.equal(rope.anchors.length, 0);
});
test('ライン: 赤と青を同時に動かしても掛かり方が壊れない', () => {
  const g = playing({ difficulty: 'practice' }); // 練習 1: 杭(8,8)(16,8)
  drive(g, P(6, 3), P(18, 3));
  assert.equal(g.rope.anchors.length, 2);
  drive(g, P(9, 16.6), P(15, 16.6));
  assert.equal(g.rope.anchors.length, 0);
});

// ───────── ゲーム ─────────
test('捕獲: 両端が同じ辺に届くと、ラインと外周で閉じた中を捕まえる（倍率つき）', () => {
  const g = playing({ difficulty: 'practice' });
  drive(g, P(6, 0.4), null);
  const ev = drive(g, null, P(18, 0.4));
  const cap = ev.find((e) => e.type === 'capture');
  assert.ok(cap, '囲みが成立しない');
  assert.equal(cap.n, 6);
  assert.equal(cap.mult, 2);
  assert.equal(cap.points, 1200);
  assert.equal(g.rope.anchors.length, 0, '捕獲後にラインが張り直されていない');
  assert.ok(ev.some((e) => e.type === 'clear'));
});
test('ほどく: 杭に掛けたまま両端をくっつけても囲みにならないときは、ラインが直線に戻り untangle を出す', () => {
  const g = playing({ difficulty: 'practice' }); // 杭 (8,8)(16,8)
  for (const w of [P(6, 6), P(10, 6), P(10, 10)]) drive(g, w, null);
  assert.equal(g.rope.anchors.length, 1);
  const ev = drive(g, null, P(g.red.x, g.red.y + 0.1));
  const u = ev.find((e) => e.type === 'untangle');
  assert.ok(u, 'ほどけない'); assert.equal(u.n, 1);
  assert.equal(g.rope.anchors.length, 0);
  assert.ok(!ev.some((e) => e.type === 'capture'));
  assert.equal(ev.filter((e) => e.type === 'untangle').length, 1, '1 回だけ');
  // 囲みが成立したときは untangle を出さない
  const g2 = playing({ difficulty: 'practice' });
  drive(g2, P(6, 0.4), null);
  const ev2 = drive(g2, null, P(18, 0.4));
  assert.ok(ev2.some((e) => e.type === 'capture') && !ev2.some((e) => e.type === 'untangle'));
});
test('からまりの案内: 杭 3 本以上に掛けたまま 12 秒囲めないと tangleHint を面ごとに 1 回だけ出す', () => {
  const g = playing({ difficulty: 'normal', mode: 'arcade', startStage: 0, seed: 3 }); // 杭 (8,6)(16,6)(8,12)(16,12)
  g.enemies.forEach((e) => { e.alive = false; }); g.lives = 99;
  for (const w of [P(7, 13), P(7, 5), P(17, 5), P(17, 10)]) drive(g, w, null);
  assert.equal(g.rope.anchors.length, 3);
  let ev = idle(g, 60 * 11);
  assert.ok(!ev.some((e) => e.type === 'tangleHint'), '早すぎる');
  ev = idle(g, 60 * 2);
  assert.equal(ev.filter((e) => e.type === 'tangleHint').length, 1);
  // ほどいて掛け直しても、同じ面ではもう出さない
  drive(g, null, P(g.red.x, g.red.y + 0.1));
  assert.equal(g.rope.anchors.length, 0);
  ev = idle(g, 60 * 14);
  assert.ok(!ev.some((e) => e.type === 'tangleHint'));
});
test('倍率: min(2.0, 1+0.25(n-1))・端数切り捨て', () => {
  assert.equal(multiplier(1), 1); assert.equal(multiplier(2), 1.25); assert.equal(multiplier(5), 2); assert.equal(multiplier(9), 2);
});
test('捕獲と加点は 1 回だけ（同じ tick に 2 つの輪に入っても）', () => {
  const g = playing({ difficulty: 'normal' });
  const m = g.mush[0];
  const sq = (c, s) => [P(c.x - s, c.y - s), P(c.x + s, c.y - s), P(c.x + s, c.y + s), P(c.x - s, c.y + s)];
  g.detectLoops = () => [sq(m, 0.5), sq(m, 0.8)];
  g.step({ r: P(0, 0), b: P(0, 0) });
  const caps = g.events.filter((e) => e.type === 'capture');
  const total = caps.reduce((s, e) => s + e.items.filter((i) => i.kind === 'mush' && i.id === m.id).length, 0);
  assert.equal(total, 1);
});
test('処理順: 強化の成立と被弾が同じ tick → 被弾しない', () => {
  const g = playing({ difficulty: 'normal' });
  g.energy = 140;
  const pl = g.plants[0]; pl.grow = 2;
  const e = g.enemies[0]; e.x = g.red.x; e.y = g.red.y;
  g.detectLoops = () => [[P(pl.x - 0.5, pl.y - 0.5), P(pl.x + 0.5, pl.y - 0.5), P(pl.x + 0.5, pl.y + 0.5), P(pl.x - 0.5, pl.y + 0.5)]];
  g.moveEnemies = () => { e.x = g.red.x; e.y = g.red.y; };
  g.step({ r: P(0, 0), b: P(0, 0) });
  assert.ok(g.events.some((x) => x.type === 'power'));
  assert.ok(!g.events.some((x) => x.type === 'miss'));
  assert.equal(g.phase, 'play');
});
test('処理順: 最後の 1 匹の捕獲と被弾が同じ tick → ミスを優先し、クリアしない', () => {
  const g = playing({ difficulty: 'normal' });
  for (const m of g.mush.slice(1)) m.alive = false;
  const m = g.mush[0];
  const e = g.enemies[0];
  g.moveEnemies = () => { e.x = g.blue.x; e.y = g.blue.y; };
  g.detectLoops = () => [[P(m.x - 0.6, m.y - 0.6), P(m.x + 0.6, m.y - 0.6), P(m.x + 0.6, m.y + 0.6), P(m.x - 0.6, m.y + 0.6)]];
  const lives = g.lives;
  g.step({ r: P(0, 0), b: P(0, 0) });
  assert.ok(g.events.some((x) => x.type === 'miss'));
  assert.ok(!g.events.some((x) => x.type === 'clear'));
  assert.equal(g.lives, lives - 1);
});
test('ミス: 赤と青が同時に当たっても残機は 1 だけ減る・面の開始時の得点へ戻る・2 秒無敵', () => {
  const g = playing({ difficulty: 'normal' });
  const s0 = g.score;
  g.score += 999;
  const [e1, e2] = g.enemies;
  g.moveEnemies = () => { e1.x = g.red.x; e1.y = g.red.y; e2.x = g.blue.x; e2.y = g.blue.y; };
  g.step({ r: P(0, 0), b: P(0, 0) });
  assert.equal(g.lives, 2);
  assert.equal(g.events.filter((x) => x.type === 'miss').length, 1);
  delete g.moveEnemies;
  idle(g, 100);
  assert.equal(g.score, s0);
  assert.equal(g.energy, 100);
  assert.ok(g.mush.every((m) => m.alive));
  assert.ok(g.invulnT > 0);
});
test('ミス: エネルギー 0 でミス、残機 0 でゲームオーバー', () => {
  const g = playing({ difficulty: 'hard' });
  for (let k = 0; k < 3; k++) {
    g.enemies.forEach((e) => { e.alive = false; });
    g.energy = 0.01;
    g.step({ r: P(0, 0), b: P(0, 0) });
    assert.ok(g.events.some((x) => x.type === 'miss' && x.cause === 'energy'));
    idle(g, 200);
  }
  assert.equal(g.phase, 'gameover');
  assert.equal(g.lives, 0);
  assert.ok(g.result && !g.result.cleared);
});
test('植物: 芽のない地点を囲み直しても回復しない・10 秒で芽・20 秒で成熟', () => {
  const g = playing({ difficulty: 'normal' });
  g.enemies.forEach((e) => { e.alive = false; });
  const pl = g.plants[0];
  const sq = [P(pl.x - 0.5, pl.y - 0.5), P(pl.x + 0.5, pl.y - 0.5), P(pl.x + 0.5, pl.y + 0.5), P(pl.x - 0.5, pl.y + 0.5)];
  g.energy = 50;
  g.detectLoops = () => [sq]; g.step({ r: P(0, 0), b: P(0, 0) });
  assert.ok(Math.abs(g.energy - (50 + 25 - C.energyDrain / 60)) < 1e-6);
  const e1 = g.energy;
  g.step({ r: P(0, 0), b: P(0, 0) });
  assert.ok(g.energy < e1, '芽がないのに回復した');
  g.detectLoops = () => [];
  idle(g, 600); assert.equal(pl.grow, 1);
  idle(g, 600); assert.equal(pl.grow, 2);
});
test('強化: 8 秒間は接触とエネルギー減少が止まり、終わるとエネルギー 100', () => {
  const g = playing({ difficulty: 'normal' });
  g.energy = 149; g.plants[0].grow = 2;
  const pl = g.plants[0];
  g.detectLoops = () => [[P(pl.x - 0.5, pl.y - 0.5), P(pl.x + 0.5, pl.y - 0.5), P(pl.x + 0.5, pl.y + 0.5), P(pl.x - 0.5, pl.y + 0.5)]];
  g.step({ r: P(0, 0), b: P(0, 0) });
  delete g.detectLoops;
  assert.equal(g.powerT, 480 - 1);
  const e = g.enemies[0];
  g.moveEnemies = () => { e.x = g.red.x; e.y = g.red.y; };
  const ev = idle(g, 478);
  assert.ok(!ev.some((x) => x.type === 'miss'));
  assert.equal(g.energy, 150);
  const ev2 = idle(g, 2);
  assert.ok(ev2.some((x) => x.type === 'powerEnd'));
});
test('宝: 大きい囲みはヒント、8% 以下で宝箱 → 6 つ集めるとボーナスへ', () => {
  const g = playing({ difficulty: 'normal' });
  g.enemies.forEach((e) => { e.alive = false; });
  const t = g.treasure;
  const sq = (s) => [P(t.x - s, t.y - s), P(t.x + s, t.y - s), P(t.x + s, t.y + s), P(t.x - s, t.y + s)];
  g.detectLoops = () => [sq(3.5)]; g.step({ r: P(0, 0), b: P(0, 0) });
  assert.ok(g.events.some((e) => e.type === 'hint'));
  assert.ok(!t.found);
  g.detectLoops = () => [sq(1)]; g.step({ r: P(0, 0), b: P(0, 0) });
  assert.ok(t.found && g.chest);
  g.detectLoops = () => [];
  idle(g, 60);
  assert.equal(g.gems.length, 6);
  // 6 つを順に囲む（敵なし）
  for (const gem of g.gems) {
    g.detectLoops = () => [[P(gem.x - 0.4, gem.y - 0.4), P(gem.x + 0.4, gem.y - 0.4), P(gem.x + 0.4, gem.y + 0.4), P(gem.x - 0.4, gem.y + 0.4)]];
    g.step({ r: P(0, 0), b: P(0, 0) });
    if (g.phase === 'clear') break;
  }
  assert.equal(g.phase, 'clear');
  assert.equal(g.pendingBonus, true);
  delete g.detectLoops;
  idle(g, 150);
  assert.equal(g.kind, 'bonus');
  assert.equal(g.bonus.type, STAGES[0].bonus);
});
test('クリア: 回収対象の全捕獲と宝の収集が同じ tick → ボーナスを優先し、遷移は 1 回', () => {
  const g = playing({ difficulty: 'normal' });
  g.enemies.forEach((e) => { e.alive = false; });
  g.mush.forEach((m) => { m.alive = false; });
  g.mush[0].alive = true;
  g.treasure.found = true; g.chest = { x: 5, y: 5, t: 99, spawned: true };
  g.gemsGot = 0b011111;
  g.gems = [{ id: 5, mark: 'bell', x: g.mush[0].x + 0.2, y: g.mush[0].y, px: 0, py: 0, vx: 0, vy: 0, alive: true }];
  const m = g.mush[0];
  g.detectLoops = () => [[P(m.x - 0.8, m.y - 0.8), P(m.x + 0.8, m.y - 0.8), P(m.x + 0.8, m.y + 0.8), P(m.x - 0.8, m.y + 0.8)]];
  g.moveGems = () => {};
  g.step({ r: P(0, 0), b: P(0, 0) });
  assert.equal(g.events.filter((e) => e.type === 'clear').length, 1);
  assert.equal(g.pendingBonus, true);
  delete g.detectLoops;
  const ev = idle(g, 400);
  assert.equal(ev.filter((e) => e.type === 'stage').length, 0, 'ボーナスを飛ばして次の面へ進んだ');
  assert.equal(g.kind, 'bonus');
});
test('ボーナス: 危険な敵なし・残機は減らない・20 秒で終わって次の面へ', () => {
  const g = new Game({ difficulty: 'normal' });
  g.loadBonus('harvest');
  const lives = g.lives;
  idle(g, 300);
  assert.equal(g.enemies.length, 0);
  assert.equal(g.phase, 'bonus');
  g.drainMul; g.energy = 0.01; idle(g, 5);
  assert.equal(g.phase, 'bonus', 'ボーナス中にミスになった');
  const ev = idle(g, 60 * 22);
  assert.ok(ev.some((e) => e.type === 'bonusEnd'));
  assert.ok(ev.some((e) => e.type === 'stage' && e.number === 2));
  assert.equal(g.lives, lives);
});
test('ボーナス: 記憶・精密は小さく囲むと得点、大きいとヒントだけ', () => {
  const g = new Game({ difficulty: 'normal' });
  g.loadBonus('memory'); idle(g, 140);
  const s = g.bonus.spot;
  g.detectLoops = () => [[P(s.x - 4, s.y - 4), P(s.x + 4, s.y - 4), P(s.x + 4, s.y + 4), P(s.x - 4, s.y + 4)]];
  g.step({ r: P(0, 0), b: P(0, 0) });
  assert.equal(g.bonus.points, 0);
  g.detectLoops = () => [[P(s.x - 1, s.y - 1), P(s.x + 1, s.y - 1), P(s.x + 1, s.y + 1), P(s.x - 1, s.y + 1)]];
  g.step({ r: P(0, 0), b: P(0, 0) });
  assert.equal(g.bonus.points, 3000);
  assert.equal(g.phase, 'bonusEnd');
  const h = new Game({ difficulty: 'normal' });
  h.loadBonus('precision'); idle(h, 140);
  const t = BONUS.precision.targets[0];
  h.detectLoops = () => [[P(t.x - 1, t.y - 1), P(t.x + 1, t.y - 1), P(t.x + 1, t.y + 1), P(t.x - 1, t.y + 1)]];
  h.step({ r: P(0, 0), b: P(0, 0) });
  assert.ok(h.bonus.points > 500 && h.bonus.k === 1);
});
test('最終面: 12 面のあとは最終結果（ボーナスがあればボーナスのあと）', () => {
  const g = new Game({ difficulty: 'normal', startStage: 11 });
  idle(g, 80);
  g.enemies.forEach((e) => { e.alive = false; });
  g.mush.forEach((m) => { m.alive = false; });
  g.gemsGot = 63;
  g.step({ r: P(0, 0), b: P(0, 0) });
  assert.equal(g.pendingBonus, true);
  idle(g, 60 * 30);
  assert.equal(g.phase, 'complete');
  assert.ok(g.result.cleared);
});
test('入力解除: 再開直後に押しっぱなしの入力では動かず、一度離すと動く', () => {
  const g = new Game({ difficulty: 'normal' });
  for (let i = 0; i < 100; i++) g.step({ r: P(1, 0), b: P(0, 0) });
  const x0 = g.red.x;
  for (let i = 0; i < 10; i++) g.step({ r: P(1, 0), b: P(0, 0) });
  assert.equal(g.red.x, x0);
  g.step({ r: P(0, 0), b: P(0, 0) });
  for (let i = 0; i < 10; i++) g.step({ r: P(1, 0), b: P(0, 0) });
  assert.ok(g.red.x > x0);
});
test('斜め入力は正規化（斜めだけ速くならない）・盤外へは出ない', () => {
  const g = playing({ difficulty: 'practice' });
  const x0 = g.red.x, y0 = g.red.y;
  for (let i = 0; i < 30; i++) g.step({ r: P(1, -1), b: P(0, 0) });
  assert.ok(Math.abs(Math.hypot(g.red.x - x0, g.red.y - y0) - 2.5) < 1e-6);
  for (let i = 0; i < 600; i++) g.step({ r: P(-1, 1), b: P(0, 0) });
  assert.equal(g.red.x, C.playerRadius); assert.equal(g.red.y, BOARD.h - C.playerRadius);
});
test('外周: 線が張っていない（杭なし）両端が辺に並んでも囲みにならない', () => {
  const g = playing({ difficulty: 'practice' });
  const ev = drive(g, P(9, 17.9), P(15, 17.9));
  assert.ok(sameEdge(g.red, g.blue) === 2);
  assert.ok(!ev.some((e) => e.type === 'capture'));
});

// ───────── ステージ ─────────
test('ステージ: 12 面・配分・敵の初期距離・配置の妥当性・ボーナス 3 種', () => {
  assert.equal(STAGES.length, 12);
  const want = (i) => i < 4 ? [20, 2, 0] : i < 8 ? [24, 2, 1] : [28, 2, 2];
  const layouts = new Set();
  for (const s of STAGES) {
    const [m, p, c] = want(s.index);
    assert.equal(s.mush.length, m, `${s.number}面 回収対象`);
    assert.equal(s.patrol.length, p, `${s.number}面 巡回`);
    assert.equal(s.chase.length, c, `${s.number}面 追跡`);
    assert.ok(s.pegs.length >= 4, `${s.number}面 杭が少ない`);
    assert.ok(s.plants.length >= 3, `${s.number}面 植物が少ない`);
    const starts = [s.start.red, s.start.blue];
    const spawns = [...s.patrol.map((pa) => pa[0]), ...s.chase];
    for (const e of spawns) for (const st of starts) assert.ok(Math.hypot(e.x - st.x, e.y - st.y) >= C.enemyMinStartDist, `${s.number}面 敵が出発点に近い`);
    for (const path of s.patrol) for (const q of path) assert.ok(q.x >= 0.4 && q.x <= 23.6 && q.y >= 0.4 && q.y <= 17.6);
    const inside = (q, m2) => q.x >= m2 && q.x <= BOARD.w - m2 && q.y >= m2 && q.y <= BOARD.h - m2;
    for (const q of [...s.mush, ...s.plants, s.treasure]) {
      assert.ok(inside(q, 0.8), `${s.number}面 盤の端に近すぎる ${JSON.stringify(q)}`);
      for (const pg of s.pegs) assert.ok(Math.hypot(q.x - pg.x, q.y - pg.y) >= 0.6, `${s.number}面 杭と重なる`);
    }
    layouts.add(JSON.stringify(s.pegs));
  }
  assert.equal(layouts.size, 12, '杭の配置が重複している面がある');
  assert.deepEqual(new Set(STAGES.map((s) => s.bonus)), new Set(['memory', 'precision', 'harvest']));
  assert.equal(LESSONS.length, 4);
});
test('ステージ: どの面も、出発点からの操作で最初の囲みが成立する（上辺へ回り込む）', () => {
  for (let i = 0; i < 12; i++) {
    const g = new Game({ difficulty: 'normal', startStage: i });
    idle(g, 80);
    g.enemies.forEach((e) => { e.alive = false; });
    drive(g, P(1, 0.3), null, 1200);
    const ev = drive(g, null, P(23, 0.3), 1200);
    assert.ok(ev.some((e) => e.type === 'capture' && e.items.length > 0), `${i + 1}面: 囲めない`);
  }
});

test('評価: 面の星はミスなし＋目標時間で 3、どちらか一方で 2、どちらもなければ 1・ミスはやり直しても数える', async () => {
  const { stageStars, parSec } = await import('../shared/core/game.js');
  const def = STAGES[0];
  assert.equal(parSec(def), 90);
  assert.equal(stageStars(60, 0, def), 3); assert.equal(stageStars(120, 0, def), 2); assert.equal(stageStars(60, 1, def), 2); assert.equal(stageStars(120, 2, def), 1);
  const g = playing({ difficulty: 'normal' });
  const e = g.enemies[0]; const keep = g.moveEnemies;
  g.moveEnemies = () => { e.x = g.red.x; e.y = g.red.y; }; g.step({ r: P(0, 0), b: P(0, 0) }); g.moveEnemies = keep;
  idle(g, 200);
  assert.equal(g.stageMisses, 1);
  g.enemies.forEach((x) => { x.alive = false; }); g.mush.forEach((m) => { m.alive = false; });
  g.step({ r: P(0, 0), b: P(0, 0) });
  const c = g.events.find((x) => x.type === 'clear');
  assert.equal(c.stars, 2);
  assert.equal(c.par, 90);
});

test('月光花: 9〜12 面にあり、囲むと敵が 3 秒止まる（止まっていても触れるとミス）・30 秒でまた咲く', () => {
  for (const st of STAGES) {
    assert.equal(st.bloom.length, st.theme === 'moon' ? 1 : 0, `${st.number}面`);
    for (const b of st.bloom) for (const pg of st.pegs) assert.ok(Math.hypot(b.x - pg.x, b.y - pg.y) >= 0.6, `${st.number}面 月光花が杭に近い`);
  }
  const g = playing({ difficulty: 'normal', startStage: 8 });
  const b = g.blooms[0], e = g.enemies[0];
  g.detectLoops = () => [[P(b.x - 0.5, b.y - 0.5), P(b.x + 0.5, b.y - 0.5), P(b.x + 0.5, b.y + 0.5), P(b.x - 0.5, b.y + 0.5)]];
  g.step({ r: P(0, 0), b: P(0, 0) });
  delete g.detectLoops;
  assert.ok(g.events.some((x) => x.type === 'freeze'));
  const ex = [e.x, e.y];
  idle(g, 170);
  assert.deepEqual([e.x, e.y], ex, '止まっていない');
  const ev = idle(g, 20);
  assert.ok(ev.some((x) => x.type === 'unfreeze'));
  assert.ok(e.x !== ex[0] || e.y !== ex[1], '3 秒たっても動かない');
  assert.equal(b.alive, false);
  g.enemies.forEach((x) => { x.alive = false; }); // 30 秒待つ間にミスで面がやり直しにならないように
  const ev2 = idle(g, 60 * 30);
  assert.ok(ev2.some((x) => x.type === 'bloom'));
  assert.equal(b.alive, true);
});

test('ボーナス: 残り 5 秒で hurry（曲を速める合図）が 1 回だけ出る', () => {
  const g = new Game({ difficulty: 'normal' });
  g.loadBonus('harvest');
  const ev = idle(g, 60 * 25);
  assert.equal(ev.filter((e) => e.type === 'hurry').length, 1);
});

test('流れ: 5〜8 面にあり、流れの中では入力なしでも流れの向きへ運ばれ、外では動かない', () => {
  for (const st of STAGES) assert.equal(st.stream.length, st.theme === 'dusk' ? 1 : 0, `${st.number}面`);
  for (const st of STAGES) for (const z of st.stream) for (const p of [st.start.red, st.start.blue]) assert.ok(!(p.x >= z.x && p.x <= z.x + z.w && p.y >= z.y && p.y <= z.y + z.h), `${st.number}面 出発点が流れの中`);
  const g = playing({ difficulty: 'normal', startStage: 4 });
  g.enemies.forEach((e) => { e.alive = false; });
  const z = g.streams[0];
  const x0 = g.red.x, y0 = g.red.y;
  idle(g, 30);
  assert.equal(g.red.x, x0); assert.equal(g.red.y, y0);
  g.red.x = g.red.px = z.x + 1; g.red.y = g.red.py = z.y + z.h / 2;
  const sx = g.red.x;
  idle(g, 60);
  assert.ok(Math.abs(g.red.x - (sx + 1.6)) < 1e-6, `流れで 1 秒に 1.6 単位運ばれていない: ${g.red.x - sx}`);
});

test('ばね草: 4 面にだけあり、踏むと進む向きへ約 2 単位跳ねる・同じ草は 1 秒休む', () => {
  for (const st of STAGES) assert.equal(st.spring.length, st.number === 4 ? 2 : 0, `${st.number}面`);
  const g = playing({ difficulty: 'normal', startStage: 3 });
  g.enemies.forEach((e) => { e.alive = false; });
  const sp = g.springs[0];
  g.red.x = g.red.px = sp.x - 1.5; g.red.y = g.red.py = sp.y;
  const x0 = g.red.x, ev = [];
  for (let i = 0; i < 60; i++) { g.step({ r: P(1, 0), b: P(0, 0) }); ev.push(...g.events); }
  const n = ev.filter((e) => e.type === 'spring').length;
  assert.equal(n, 1, 'ばね草の合図が 1 回でない');
  const extra = g.red.x - x0 - C.playerSpeed;
  assert.ok(Math.abs(extra - C.springSpeed * Math.round(C.springSec * 60) / 60) < 1e-6, `跳ねた分: ${extra}`);
  // 戻ってすぐ踏んでも休み中は跳ねない
  g.red.x = g.red.px = sp.x - 0.3; g.red.y = g.red.py = sp.y;
  sp.cool = 30; const ev2 = [];
  for (let i = 0; i < 5; i++) { g.step({ r: P(1, 0), b: P(0, 0) }); ev2.push(...g.events); }
  assert.equal(ev2.filter((e) => e.type === 'spring').length, 0);
});

test('操作の設定: スティックの遊びは設定の値で効き、外側はなめらかに 0〜1・保存値は範囲に収める', async () => {
  const { deadzone } = await import('../shared/ui/input.js').catch(() => ({}));
  if (deadzone) {
    assert.deepEqual(deadzone(0.25, 0, 0.3), { x: 0, y: 0 });
    const a = deadzone(0.25, 0, 0.1); assert.ok(a.x > 0 && a.x < 0.2, `遊び 0.1 で 0.25 倒すと少し動く: ${a.x}`);
    assert.ok(Math.abs(deadzone(1, 0, 0.3).x - 1) < 1e-9);
  }
  const { sanitize } = await import('../shared/ui/save.js');
  const s = sanitize({ settings: { stickDead: 9, touchSize: 0.1 } }).settings;
  assert.equal(s.stickDead, 0.4); assert.equal(s.touchSize, 0.7);
  const d = sanitize(null).settings; assert.equal(d.stickDead, 0.2); assert.equal(d.touchSize, 1);
});

test('ボーナスのすごい！（花火）の条件', async () => {
  const { bonusGreat } = await import('../shared/core/game.js');
  const def5 = { targets: [1, 2, 3, 4, 5] };
  assert.equal(bonusGreat({ type: 'memory', points: 3000 }, []), true);
  assert.equal(bonusGreat({ type: 'memory', points: 1500 }, []), false);
  assert.equal(bonusGreat({ type: 'precision', points: 7200, k: 5, def: def5 }, []), true);
  assert.equal(bonusGreat({ type: 'precision', points: 7200, k: 4, def: def5 }, []), false);
  assert.equal(bonusGreat({ type: 'harvest', t: 30 }, [{ alive: false }]), true);
  assert.equal(bonusGreat({ type: 'harvest', t: 0 }, [{ alive: false }]), false);
  assert.equal(bonusGreat({ type: 'harvest', t: 30 }, [{ alive: true }]), false);
});

test('角: 両端が角をはさむ隣の辺に届くと、角の側を閉じて捕まえる（3 面「かどの庭」の左上）', () => {
  const g = playing({ difficulty: 'normal', startStage: 2, seed: 1 });
  g.enemies.forEach((e) => { e.alive = false; });
  drive(g, P(6.5, 6.5), P(6.5, 6.5));
  drive(g, P(7, 0.4), null);               // 赤は上の辺
  const ev = drive(g, null, P(0.4, 7));    // 青は杭 (4.5,4.5) を回って左の辺へ
  const cap = ev.find((e) => e.type === 'capture');
  assert.ok(cap, '角で閉じない');
  assert.equal(cap.n, 5, '左上のかたまり 5 匹');
  assert.ok(g.mush.filter((m) => !m.alive).every((m) => m.x < 4.5 && m.y < 4.5), '角の側だけを捕まえる');
  // 使ったわざに「かど」が 1 回、一度に 5 匹
  assert.deepEqual(g.stats.waza, { corner: 1 });
  assert.equal(g.stats.bestCatch, 5);
});

test('結果の画面のわざ: 使ったものに★、まだのわざを 1 つ「つぎは」で教える。VR の文字盤に収まる長さ', async () => {
  const { wazaLines, WAZA } = await import('../shared/app.js');
  const plain = (l) => l.replace(/\[([^|\]]+)\|[^\]]+\]/g, '$1');
  const a = wazaLines({ waza: { corner: 1 }, bestCatch: 5 });
  assert.match(a[0], /かど★/); assert.match(a[0], /くるり・/); assert.match(a[1], /5/); assert.match(a[2], /くるり/);
  const all = wazaLines({ waza: { cross: 1, edge: 1, corner: 1, meet: 1 }, bestChain: 1 });
  assert.match(all.at(-1), /れんさ/);
  assert.equal(wazaLines({ waza: { cross: 1, edge: 1, corner: 1, meet: 1 }, bestChain: 3 }).length, 1, '全部使えば「つぎは」は出さない');
  for (const z of WAZA) for (const l of wazaLines({ waza: Object.fromEntries(WAZA.filter((q) => q !== z).map((q) => [q.k, 1])), bestCatch: 8 })) assert.ok(plain(l).length <= 30, plain(l));
});
test('角で閉じる形の予告', async () => {
  const { closePreview } = await import('../shared/core/preview.js');
  const pv = closePreview([{ x: 7, y: 0.3 }, { x: 4.5, y: 4.5 }, { x: 1.6, y: 7 }], C.minLoopArea);
  assert.ok(pv, '予告が出る');
  assert.deepEqual(pv.poly.slice(-3), [{ x: 0, y: 7 }, { x: 0, y: 0 }, { x: 7, y: 0 }], '青の射影 → 角 → 赤の射影');
});
test('外周の辺で閉じる形の予告', async () => {
  const { closePreview } = await import('../shared/core/preview.js');
  // 杭 1 本を掛けて、両端が上の辺へ近づいている
  const pv = closePreview([{ x: 5, y: 1.2 }, { x: 12, y: 8 }, { x: 19, y: 1.4 }], C.minLoopArea);
  assert.ok(pv, '予告が出る');
  assert.ok(Math.abs(pv.d - (1.4 - C.edgeTol - C.playerRadius)) < 1e-9, '遠いほうの端の距離');
  assert.equal(pv.c.y, 0);
  assert.deepEqual(pv.poly.slice(-2), [{ x: 19, y: 0 }, { x: 5, y: 0 }], '辺の区間で閉じる（detectLoops (b) と同じ順）');
  // 両端がもう辺の上: 閉じない状態なので出さない
  assert.equal(closePreview([{ x: 5, y: 0.3 }, { x: 12, y: 8 }, { x: 19, y: 0.3 }], C.minLoopArea), null);
  // 遠すぎる
  assert.equal(closePreview([{ x: 5, y: 4 }, { x: 12, y: 8 }, { x: 19, y: 4 }], C.minLoopArea), null);
});

test('全 12 面を自動ボットでクリアできる（面の作り替えで解けなくなっていないか）', async () => {
  const { runStage } = await import('../tools/par-bot.mjs');
  for (let i = 0; i < STAGES.length; i++) {
    const r = runStage(i, 1000);
    assert.ok(r.sec != null && r.sec < 400, `${i + 1} 面: ${JSON.stringify(r)}`);
  }
});

test('1 面（はじまりの庭）はボットで 2〜4 面のどれよりも長くかからない（最初の面が難しすぎない）', async () => {
  const { runStage } = await import('../tools/par-bot.mjs');
  const med = (i) => { const t = [1000, 1077, 1154].map((s) => runStage(i, s).sec).sort((a, b) => a - b); return t[1]; };
  const first = med(0), later = Math.max(med(1), med(2), med(3));
  assert.ok(first != null && first <= later, `1 面 ${first} 秒・2〜4 面の最長 ${later} 秒`);
});

test('10 面（十字の小道）は杭の列で角を囲めば早く終わる（ボットの中央値 60 秒以内、角の囲みを使う）', async () => {
  const { runStage } = await import('../tools/par-bot.mjs');
  const t = [], corners = [];
  for (const s of [1000, 1077, 1154]) { let c = 0; const r = runStage(9, s, (g) => { for (const e of g.events || []) if (e.type === 'corner') c++; }); t.push(r.sec ?? 999); corners.push(c); }
  t.sort((a, b) => a - b);
  assert.ok(t[1] <= 60, `中央値 ${t[1]} 秒`);
  assert.ok(corners.every((c) => c >= 2), `角の囲み ${corners}`);
});

test('なかまよび: 残り 3 匹以下で 1 回だけ huddle を出し、残りの家が 1 か所に集まる（ボーナスでは集まらない）', () => {
  const g = playing({ difficulty: 'normal', mode: 'arcade', startStage: 0, seed: 7 });
  g.enemies.forEach((e) => { e.alive = false; });
  const keep = [g.mush[0], g.mush[12], g.mush[17]];
  g.mush.forEach((m) => { if (!keep.includes(m)) m.alive = false; });
  const spread = () => Math.max(...keep.flatMap((a) => keep.map((b) => Math.hypot(a.hx - b.hx, a.hy - b.hy))));
  const before = spread(); let huddles = 0;
  g.step({ r: { x: 0, y: 0 }, b: { x: 0, y: 0 } }); huddles += g.events.filter((e) => e.type === 'huddle').length;
  const roles = keep.map((m) => g.huddleRole(m)).sort();
  assert.deepEqual(roles, ['call', 'walk', 'walk'], '呼ぶ子 1・寄る子 2');
  for (let i = 0; i < 150; i++) g.step({ r: { x: 0, y: 0 }, b: { x: 0, y: 0 } });
  for (const m of keep) assert.ok(Math.hypot(m.x - m.hx, m.y - m.hy) < 1.2, `寄る途中も家から離れすぎない ${Math.hypot(m.x - m.hx, m.y - m.hy).toFixed(2)}`);
  for (let i = 0; i < 60 * 15; i++) { g.step({ r: { x: 0, y: 0 }, b: { x: 0, y: 0 } }); huddles += g.events.filter((e) => e.type === 'huddle').length; }
  assert.equal(huddles, 1, 'huddle は 1 回だけ');
  assert.ok(before > 5 && spread() <= 2 * C.huddleNear + 1e-6, `家の広がり ${before.toFixed(2)} → ${spread().toFixed(2)}`);
  assert.deepEqual(keep.map((m) => g.huddleRole(m)), [null, null, null], '集まり終わったら役はなし');
  for (const m of keep) { assert.ok(m.hx > 0 && m.hx < BOARD.w && m.hy > 0 && m.hy < BOARD.h); assert.ok(Math.hypot(m.x - m.hx, m.y - m.hy) < 1.5, 'キノコの子が家についていく'); }
  const one = keep[0]; keep.slice(1).forEach((m) => { m.alive = false; }); const hx = one.hx;
  for (let i = 0; i < 120; i++) g.step({ r: { x: 0, y: 0 }, b: { x: 0, y: 0 } });
  assert.equal(one.hx, hx, '残り 1 匹では動かない');
  const b = playing({ difficulty: 'normal', mode: 'arcade', startStage: 0, seed: 7 });
  b.loadBonus('harvest'); for (let i = 0; i < 600 && b.phase !== 'bonus'; i++) idle(b, 1);
  assert.equal(b.phase, 'bonus');
  { b.mush.forEach((m, i) => { if (i > 1) m.alive = false; }); const h0 = b.mush.map((m) => m.hx).join(); idle(b, 120); assert.equal(b.mush.map((m) => m.hx).join(), h0, 'ボーナスでは集まらない'); }
});

test('反対向きのキーを同時に押すと、あとから押したほうへ進む（止まらない）', async () => {
  const { keyAxis } = await import('../shared/ui/input.js');
  assert.equal(keyAxis(new Set(['KeyD']), 'KeyA', 'KeyD'), 1);
  assert.equal(keyAxis(new Set(['KeyD', 'KeyA']), 'KeyA', 'KeyD'), -1, '右を押したまま左 → 左');
  assert.equal(keyAxis(new Set(['KeyA', 'KeyD']), 'KeyA', 'KeyD'), 1, '左を押したまま右 → 右');
  const d = new Set(['KeyD', 'KeyA']); d.add('KeyD'); // 押しっぱなしの繰り返しでは順番が変わらない
  assert.equal(keyAxis(d, 'KeyA', 'KeyD'), -1);
  d.delete('KeyA'); assert.equal(keyAxis(d, 'KeyA', 'KeyD'), 1, '左を離すと右へ戻る');
  assert.equal(keyAxis(new Set(), 'KeyA', 'KeyD'), 0);
});

test('れんさ: 4 秒以内に続けて捕まえると 2・3 れんさで点が上乗せされ、時間があくと切れる', async () => {
  const { Game } = await import('../shared/core/game.js');
  const g = new Game({ difficulty: 'normal', mode: 'arcade', startStage: 0, seed: 9 });
  while (g.phase !== 'play') g.step({ r: { x: 0, y: 0 }, b: { x: 0, y: 0 } });
  const sq = (m) => [{ x: m.x - 0.3, y: m.y - 0.3 }, { x: m.x + 0.3, y: m.y - 0.3 }, { x: m.x + 0.3, y: m.y + 0.3 }, { x: m.x - 0.3, y: m.y + 0.3 }];
  const cap = () => { const m = g.mush.find((q) => q.alive); g.events.length = 0; const s0 = g.score; g.captureIn(sq(m), false); return { d: g.score - s0, ch: g.events.find((e) => e.type === 'chain') }; };
  const a = cap(); assert.equal(a.d, 100); assert.equal(a.ch, undefined, '1 回目はれんさなし');
  g.tick += 60; const b = cap(); assert.equal(b.ch.n, 2); assert.equal(b.d, 110, '2 れんさは +10%');
  g.tick += 60; const c = cap(); assert.equal(c.ch.n, 3); assert.equal(c.d, 120, '3 れんさは +20%');
  g.tick += 60 * 5; const d = cap(); assert.equal(d.ch, undefined, '5 秒あくと切れる'); assert.equal(d.d, 100);
  for (let i = 0; i < 6; i++) { g.tick += 30; cap(); } assert.equal(g.chain, 5, '最大 5 れんさ');
});

test('片手モード: 青を動かさないと赤の左右反対に動き、赤だけの操作で 1 面の真ん中を囲める', async () => {
  const { mirrorAssist } = await import('../shared/ui/input.js');
  assert.deepEqual(mirrorAssist({ r: { x: 0.6, y: -0.8 }, b: { x: 0, y: 0 } }, true).b, { x: -0.6, y: -0.8 });
  assert.deepEqual(mirrorAssist({ r: { x: 1, y: 0 }, b: { x: 0, y: 1 } }, true).b, { x: 0, y: 1 }, '青を自分で動かせばそちらが優先');
  assert.deepEqual(mirrorAssist({ r: { x: 1, y: 0 }, b: { x: 0, y: 0 } }, false).b, { x: 0, y: 0 }, 'オフなら何もしない');
  // 1 面（左右対称）: 赤を左の杭の外 → 上 → 真ん中へ。青は鏡写しで右の杭を回り、真ん中で出会って閉じる
  const g = playing({ difficulty: 'normal', startStage: 0, seed: 3 });
  g.enemies.forEach((e) => { e.alive = false; });
  const ev = [];
  for (const t of [P(6.5, 13), P(6.5, 4.5), P(11.8, 4.5)]) {
    for (let i = 0; i < 900; i++) {
      const out = mirrorAssist({ r: toward(g.red, t), b: { x: 0, y: 0 } }, true);
      g.step(out); ev.push(...g.events);
      if (Math.hypot(g.red.x - t.x, g.red.y - t.y) < 0.05 || ev.some((e) => e.type === 'capture')) break;
    }
  }
  const cap = ev.find((e) => e.type === 'capture');
  assert.ok(cap && cap.n >= 5, `赤だけで囲めない: ${JSON.stringify(cap && cap.n)}`);
});

test('練習 4（辺と角）: 角で左上の 4 匹、上の辺で残りの 4 匹を囲んでクリアできる', () => {
  const g = playing({ difficulty: 'practice', mode: 'lesson', startStage: 3 });
  assert.equal(g.def.number, 4);
  const ev = [];
  ev.push(...drive(g, P(8.5, 8.5), P(8.5, 8.5)), ...drive(g, P(9, 0.4), null), ...drive(g, null, P(0.4, 9)));
  assert.deepEqual(ev.filter((e) => e.type === 'capture').map((e) => e.n), [4], '角で閉じる');
  ev.push(...drive(g, P(14, 8), P(14, 8)), ...drive(g, P(10, 0.4), null), ...drive(g, null, P(18, 0.4)), ...idle(g, 30));
  assert.equal(g.mush.filter((m) => m.alive).length, 0);
  assert.ok(ev.some((e) => e.type === 'clear' || e.type === 'complete'), 'クリアにならない');
});

test('あぶない: 動く敵が近づいた瞬間に 1 回だけ鳴らし、休みの間・むてき中・止まっている間は鳴らさない', () => {
  const g = playing({ difficulty: 'normal', startStage: 0, seed: 5 });
  const e = g.enemies[0]; g.enemies.slice(1).forEach((q) => { q.alive = false; });
  g.invulnT = 0;
  const near = () => { e.x = g.red.x + 1.5; e.y = g.red.y - 0.6; }, far = () => { e.x = 2; e.y = 2; };
  const count = (n, f) => { let c = 0; for (let i = 0; i < n; i++) { f(); g.moveEnemies = () => {}; g.step({ r: P(0, 0), b: P(0, 0) }); c += g.events.filter((v) => v.type === 'danger').length; } return c; };
  g.lives = 99; g.checkMiss = () => {};
  assert.equal(count(1, near), 1, '近づいた瞬間に鳴る');
  assert.equal(count(30, near), 0, '近くにい続けても鳴らない');
  count(5, far);
  assert.equal(count(1, near), 0, '休み（4 秒）の間は鳴らない');
  count(Math.round(C.dangerCoolSec * 60), far);
  assert.equal(count(1, near), 1, '休みが明ければまた鳴る');
  count(5, far); g.dangerCool = 0; g.powerT = 300;
  assert.equal(count(1, near), 0, 'むてき中は鳴らない');
});

test('ボタンで青を動かす: 右の 4 ボタン（標準配置 0 下・1 右・2 左・3 上）が青の十字キーになり、オンのときだけ足される', async () => {
  const { Input, faceDir } = await import('../shared/ui/input.js');
  const P = (...on) => (i) => on.includes(i);
  assert.deepEqual(faceDir(P(3)), { x: 0, y: -1 }); assert.deepEqual(faceDir(P(0, 1)), { x: 1, y: 1 }); assert.deepEqual(faceDir(P(1, 2)), { x: 0, y: 0 });
  const pad = { connected: true, index: 0, id: 'generic pad', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 2 || i === 15 })) };
  const prev = globalThis.navigator;
  Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [pad] }, configurable: true });
  try {
    const inp = Object.create(Input.prototype); Object.assign(inp, { dead: 0.2, padPrev: new Map(), padRepeat: new Map(), queue: [], faceBlue: false });
    inp.poll(0); assert.deepEqual(inp.pad.b, { x: 0, y: 0 }, 'オフでは青は動かない'); assert.equal(inp.pad.r.x, 1, '十字キーは赤');
    inp.faceBlue = true; inp.poll(1000); assert.deepEqual(inp.pad.b, { x: -1, y: 0 }, 'X（左のボタン）で青が左へ');
  } finally { Object.defineProperty(globalThis, 'navigator', { value: prev, configurable: true }); }
  const { sanitize } = await import('../shared/ui/save.js').then((m) => ({ sanitize: m.sanitize || null }));
  if (sanitize) { assert.equal(sanitize({ settings: { padFace: 'yes' } }).settings.padFace, false); assert.equal(sanitize({ settings: { padFace: true } }).settings.padFace, true); }
});
