// 乱暴な入力の試験: 全 12 面・練習・ボーナスを、でたらめなスティック入力（急な切り返し・斜め・ゼロ・範囲外の大きさ）で
// 長く遊ばせ、毎 tick「壊れていないこと」を確かめる。同じ種なら最後の状態が完全に一致すること（決定性）も見る。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, STAGES, LESSONS, BOARD, C } from '../shared/core/game.js';

function rng(s) { return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
// 入力: しばらく同じ向きを保ち、ときどき急に切り返す。1.6 倍まで範囲外の大きさや NaN 以外の端の値も混ぜる
function stick(r) {
  let cur = { x: 0, y: 0 }, left = 0;
  return () => {
    if (--left <= 0) {
      left = 1 + Math.floor(r() * 40);
      const k = r();
      cur = k < 0.12 ? { x: 0, y: 0 } : k < 0.2 ? { x: Math.sign(r() - 0.5) * 1.6, y: Math.sign(r() - 0.5) * 1.6 } : { x: r() * 2 - 1, y: r() * 2 - 1 };
    }
    return cur;
  };
}
const fin = (v) => Number.isFinite(v);
function check(g, where) {
  const pad = 1; // 自機の半径ぶんの余裕
  for (const [n, p] of [['赤', g.red], ['青', g.blue]]) {
    assert.ok(fin(p.x) && fin(p.y), `${where}: ${n}の位置が数でない`);
    assert.ok(p.x >= -pad && p.x <= BOARD.w + pad && p.y >= -pad && p.y <= BOARD.h + pad, `${where}: ${n}が盤の外 (${p.x.toFixed(2)},${p.y.toFixed(2)})`);
  }
  assert.ok(fin(g.score) && g.score >= 0, `${where}: 得点がおかしい ${g.score}`);
  if (g.energy !== undefined) assert.ok(fin(g.energy), `${where}: エネルギーが数でない`);
  for (const a of g.rope.anchors) assert.ok(g.pegs[a.peg], `${where}: ラインが無い杭 ${a.peg} に掛かっている`);
  for (const e of g.enemies || []) assert.ok(fin(e.x) && fin(e.y), `${where}: 敵の位置が数でない`);
  for (const m of g.mush || []) assert.ok(fin(m.x) && fin(m.y), `${where}: 回収対象の位置が数でない`);
}
function run(opts, seed, ticks) {
  const g = new Game({ ...opts, seed }), r = rng(seed * 31 + 7), R = stick(r), B = stick(rng(seed * 57 + 3));
  if (g.lives !== Infinity) g.lives = 99; // ゲームオーバーで早く終わらないように（ミスと面のやり直しは何度も通る）
  const phases = new Set(); let n = 0;
  for (let i = 0; i < ticks; i++) {
    g.step({ r: R(), b: B() }); n++;
    phases.add(g.phase);
    check(g, `${opts.mode} ${opts.difficulty} ${(opts.startStage || 0) + 1}面 種${seed} tick${i}`);
    if (g.phase === 'gameover' || g.phase === 'complete') break;
  }
  const s = JSON.stringify({ t: g.tick, sc: g.score, ph: g.phase, st: g.stageIndex, r: [g.red.x, g.red.y], b: [g.blue.x, g.blue.y], a: g.rope.anchors.map((x) => x.peg), m: (g.mush || []).filter((m) => m.alive).length });
  return { s, phases, n };
}

test('でたらめな入力で全 12 面を遊んでも壊れない（位置・得点・ライン・敵が正常、同じ種なら同じ結果）', () => {
  let total = 0, misses = 0;
  for (let i = 0; i < STAGES.length; i++) {
    for (const seed of [1, 2]) {
      const o = { difficulty: 'hard', mode: 'arcade', startStage: i };
      const a = run(o, seed, 3600), b = run(o, seed, 3600);
      assert.equal(a.s, b.s, `${i + 1}面 種${seed}: 同じ入力なのに結果が違う`);
      assert.ok(a.n >= 3600 || a.phases.has('complete'), `${i + 1}面 種${seed}: ${a.n} tick で止まった`);
      total += a.n; if (a.phases.has('miss')) misses++;
    }
  }
  assert.ok(misses >= 6, `ミスの場面をほとんど通っていない（${misses}）`); // ミス → 面のやり直しの道も試す
});

test('でたらめな入力で練習の全課題と面の練習を遊んでも壊れない', () => {
  for (let i = 0; i < LESSONS.length; i++) run({ difficulty: 'practice', mode: 'lesson', startStage: i }, 3, 2400);
  for (const i of [0, 4, 8, 11]) run({ difficulty: 'normal', mode: 'stagePractice', startStage: i }, 4, 2400);
});

test('でたらめな入力でボーナスまで進めても壊れない', () => {
  // 記憶の宝をそろえて面クリア → ボーナス（記憶・ぴったり・まとめどりの 3 種）へ。ボーナス中もでたらめに動かす
  let saw = 0;
  for (const [seed, st] of [[5, 0], [6, 1], [7, 2]]) {
    const g = new Game({ difficulty: 'normal', mode: 'arcade', startStage: st, seed }), R = stick(rng(seed)), B = stick(rng(seed + 99));
    g.lives = 99; let in1 = false;
    for (let i = 0; i < 60 * 60 * 3; i++) {
      if (g.phase === 'play' && !in1 && g.tick > 300) g.gemsGot = (1 << C.gemCount) - 1;
      g.step({ r: R(), b: B() });
      if (g.phase === 'bonus' && !in1) { in1 = true; saw++; }
      check(g, `ボーナス 種${seed} tick${i} ${g.phase}`);
      if (g.phase === 'gameover' || g.phase === 'complete') break;
    }
  }
  assert.equal(saw, 3, 'ボーナスに入らなかった種類がある');
});
