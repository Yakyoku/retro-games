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
