// キャラごとの歩き方: アカネは跳ね、ソラはすべる。高さ・つぶれ・傾きの差を数で確かめる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { personaPose, PERSONA } from '../shared/anim/persona.js';
import { makeGait, advanceGait } from '../shared/anim/gait.js';

const walk = (kind, fps) => { const st = makeGait(), out = []; let x = 0; advanceGait(st, x, 0, PERSONA[kind]); for (let i = 0; i < fps * 2; i++) { x += 5 / fps; out.push(personaPose(kind, advanceGait(st, x, 0, PERSONA[kind]), 0.14)); } return out; };
test('アカネは高く跳ねて着地でつぶれ、ソラはほとんど上下せず左右に傾く', () => {
  const a = walk('round', 60), s = walk('square', 60);
  const ay = Math.max(...a.map((p) => p.y)), sy = Math.max(...s.map((p) => p.y));
  assert.ok(ay > 0.13 && sy < 0.02 && ay / sy > 8, `高さ ${ay} / ${sy}`);
  assert.ok(Math.min(...a.map((p) => p.sy)) < 0.92 && s.every((p) => p.sy === 1), 'つぶれ');
  assert.ok(Math.max(...s.map((p) => Math.abs(p.roll))) > 0.06 && a.every((p) => p.roll === 0), '傾き');
  // 跳ねの回数: 2 秒で 10 単位 → アカネ約 18 回、ソラ約 7.7 周
  const lows = a.filter((p, i) => i > 0 && p.y < a[i - 1].y && (a[i + 1] ? a[i + 1].y >= p.y : false)).length;
  assert.ok(lows >= 16 && lows <= 19, `着地 ${lows}`);
});
test('距離で決まるので 30fps でも同じ高さ、止まると止まる', () => {
  const a60 = walk('round', 60), a30 = walk('round', 30);
  assert.ok(a30.every((p, i) => Math.abs(p.y - a60[i * 2 + 1].y) < 1e-9));
  const st = makeGait(); advanceGait(st, 1, 1, PERSONA.round); const ph = advanceGait(st, 1, 1, PERSONA.round); assert.equal(ph, 0);
});

import { makeStop, stepStop, STOP_STYLE, TURN_STYLE } from '../shared/anim/persona.js';
test('止まり方の性格: アカネはもう 1 回小さく跳ね、ソラは進んでいた向きへすべり出して戻る（30/60/90fps で同じ・飛ばない）', () => {
  const run = (kind, fps) => {
    const st = makeStop(), dt = 1 / fps, out = []; let prev = { y: 0, ox: 0, oy: 0 };
    for (let i = 0; i < fps; i++) { const r = stepStop(st, kind, 5 / 60, 0, dt); assert.equal(r.y, 0); }
    let maxJump = 0;
    for (let i = 0; i < fps; i++) { const r = stepStop(st, kind, 0, 0, dt); maxJump = Math.max(maxJump, Math.abs(r.y - prev.y), Math.abs(r.ox - prev.ox)); prev = r; out.push(r); }
    return { maxY: Math.max(...out.map((r) => r.y)), maxX: Math.max(...out.map((r) => r.ox)), minX: Math.min(...out.map((r) => r.ox)), end: out.at(-1), maxJump: maxJump * fps / 60 };
  };
  for (const fps of [30, 60, 90]) {
    const a = run('round', fps), b = run('square', fps);
    assert.ok(a.maxY > STOP_STYLE.round.hop * 0.9 && a.maxY <= STOP_STYLE.round.hop + 1e-9, `アカネ ${a.maxY}`);
    assert.equal(a.maxX, 0);
    assert.equal(b.maxY, 0);
    assert.ok(b.maxX > 0.08 && b.maxX < 0.1 && b.minX >= 0, `ソラ ${b.maxX}`); // 進んでいた +x の向きへ
    assert.deepEqual(a.end, { y: 0, ox: 0, oy: 0 }); assert.deepEqual(b.end, { y: 0, ox: 0, oy: 0 });
    assert.ok(a.maxJump < 0.03 && b.maxJump < 0.03);
  }
  // 途中で動き出しても消えずに最後まで続く（飛ばない）
  const st = makeStop(); stepStop(st, 'round', 0.1, 0, 1 / 60); const r1 = stepStop(st, 'round', 0, 0, 0.1); const r2 = stepStop(st, 'round', 0.1, 0, 1 / 60);
  assert.ok(r2.y > 0 && Math.abs(r2.y - r1.y) < 0.02);
  assert.ok(TURN_STYLE.round > TURN_STYLE.square);
  assert.deepEqual(stepStop(makeStop(), 'square', NaN, 0, NaN), { y: 0, ox: 0, oy: 0 });
});
