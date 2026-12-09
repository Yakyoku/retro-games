import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBlink, stepBlink, BLINK } from '../shared/anim/blink.js';

const record = (seed, fps, sec) => { const st = makeBlink(seed), starts = []; let prev = false, closedFrames = 0; for (let i = 0; i < fps * sec; i++) { const c = stepBlink(st, i / fps); if (c && !prev) starts.push(i / fps); if (c) closedFrames++; prev = c; } return { starts, closedFrames }; };
test('まばたき: 間隔は 2〜6 秒でばらつき、ときどき 2 回続く', () => {
  const { starts } = record(7, 60, 600), gaps = starts.slice(1).map((s, i) => s - starts[i]);
  const long = gaps.filter((g) => g > 1);
  assert.ok(long.every((g) => g >= BLINK.min && g <= BLINK.max + BLINK.dur + 0.05), '長い間隔は 2〜6 秒');
  const sd = Math.sqrt(long.reduce((a, g) => a + (g - long.reduce((x, y) => x + y) / long.length) ** 2, 0) / long.length);
  assert.ok(sd > 0.8, `ばらつき ${sd}`);
  const doubles = gaps.filter((g) => g < 1).length;
  assert.ok(doubles > 5 && doubles < long.length * 0.4, `2 回続き ${doubles}/${long.length}`);
});
test('まばたき: キャラ（種）ごとにずれ、時刻が戻っても壊れない。30fps でも閉じたフレームがある', () => {
  assert.notDeepEqual(record(1, 60, 30).starts, record(2, 60, 30).starts);
  const st = makeBlink(3); stepBlink(st, 100); assert.equal(typeof stepBlink(st, 0), 'boolean');
  const { starts, closedFrames } = record(5, 30, 120); assert.ok(starts.length > 15 && closedFrames >= starts.length);
});
