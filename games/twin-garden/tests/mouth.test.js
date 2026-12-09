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
