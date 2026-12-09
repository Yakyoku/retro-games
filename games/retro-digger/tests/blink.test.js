// まばたき（12/9: 主人公 7.1 秒・敵 2.6 秒ごとの一定の間隔で、一瞬で閉じて開いていた。ボイランは瞬きしなかった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blinkOpen, BLINK_LEN } from '../shared/rules.js';

const starts = (seed, sec) => { const s = []; let prev = 1; for (let i = 0; i < sec * 60; i++) { const o = blinkOpen(i / 60, seed); if (o < 0.5 && prev >= 0.5) s.push(i / 60); prev = o; } return s; };

test('間隔はばらばらで、1 分に 12〜24 回、ときどき 2 回続ける', () => {
  const s = starts(0.37, 600), g = s.slice(1).map((v, i) => v - s[i]);
  const perMin = s.length / 10; assert.ok(perMin >= 12 && perMin <= 24, String(perMin));
  const m = g.reduce((a, b) => a + b) / g.length, sd = Math.sqrt(g.reduce((a, b) => a + (b - m) ** 2, 0) / g.length);
  assert.ok(sd > 0.8, '間隔のばらつき ' + sd);
  assert.ok(g.filter((x) => x < 0.4).length > 5, '2 回続けるまばたきがない');
});

test('なめらかに閉じて開き（1 コマで 0.4 以上変わらない）、長さは約 0.16 秒', () => {
  let maxStep = 0; for (let i = 1; i < 3600; i++) maxStep = Math.max(maxStep, Math.abs(blinkOpen(i / 60, 1.2) - blinkOpen((i - 1) / 60, 1.2)));
  assert.ok(maxStep < 0.4, String(maxStep)); assert.ok(BLINK_LEN > 0.12 && BLINK_LEN < 0.25);
});

test('敵ごとに時機がずれる（同時にまばたきしない）', () => {
  const a = starts(1, 120), b = starts(1.91, 120);
  const same = a.filter((x) => b.some((y) => Math.abs(x - y) < 0.1)).length; assert.ok(same < a.length / 3, `${same}/${a.length}`);
});
