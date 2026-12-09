// 口の動き: 3 音節で開け閉めし、最後は開いたまま笑顔の口へ（飛ばない）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { talkOpen, TALK } from '../shared/anim/mouth.js';

test('「やった！」の口: 3 回開いて、最後は 1 のまま、1 フレームで飛ばない', () => {
  const a = []; for (let i = 0; i < 40; i++) a.push(talkOpen(i / 60));
  let peaks = 0; for (let i = 1; i < a.length - 1; i++) if (a[i] > a[i - 1] && a[i] >= a[i + 1] && a[i] > 0.9) peaks++;
  assert.ok(peaks >= 2, `山 ${peaks}`);
  const closes = a.filter((v, i) => i > 0 && i < a.length - 1 && v < a[i - 1] && v <= a[i + 1]).length; assert.equal(closes, 2, '閉じるのは 2 回（3 回目は開いたまま）');
  assert.equal(a[0], TALK.min); assert.ok(a.slice(1).every((v, i) => Math.abs(v - a[i]) < 0.35));
  assert.equal(talkOpen(1), 1); assert.equal(talkOpen(NaN), 1);
  assert.ok(Math.abs(talkOpen((TALK.n - 0.5) * TALK.syl - 1e-6) - 1) < 1e-3, '最後の音節の頂点で 1 につながる');
});

import { chantOpen, exhaleOpen, CHANT, EXHALE } from '../shared/anim/mouth.js';
test('口: なかまよびの「あつまれ〜」は 4 回開いて休み、ほどけた「ふっ、ふっ、ふう」は 3 回ふくらんですぼめたまま（どちらも 1/240 秒で 0.085 未満＝60fps の 1 フレームで 0.35 未満）', () => {
  const per = CHANT.n * CHANT.syl + CHANT.gap;
  let peaks = 0, prev = chantOpen(0), up = false;
  for (let t = 1 / 240; t < per; t += 1 / 240) { const c = chantOpen(t); assert.ok(Math.abs(c - prev) < 0.085); if (c < prev && up) peaks++; up = c > prev; prev = c; }
  assert.equal(peaks, CHANT.n);
  assert.equal(chantOpen(CHANT.n * CHANT.syl + 0.2), CHANT.min);
  assert.ok(Math.abs(chantOpen(0.3, 0) - chantOpen(0.3 + per, 0)) < 1e-9);
  assert.equal(chantOpen(NaN), CHANT.min);
  let ep = 0, p2 = exhaleOpen(0), u2 = false;
  for (let e = 1 / 240; e < 1; e += 1 / 240) { const c = exhaleOpen(e); assert.ok(Math.abs(c - p2) < 0.085); if (c < p2 && u2) ep++; u2 = c > p2; p2 = c; }
  assert.equal(ep, EXHALE.n);
  assert.equal(exhaleOpen(0.8), EXHALE.base);
  assert.equal(exhaleOpen(-1), EXHALE.base);
});
