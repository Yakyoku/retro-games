// 動き 29 番（自走 193）: 描画解像度の自動調整は、重いと下げ、軽くなれば戻す。失敗した段へはすぐ戻さず、失敗のたびに待ちを倍に（行き来を防ぐ）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeAutoScale, SCALE_MIN } from '../shared/auto-scale.js';
function sim(fpsAt, sec) { const a = makeAutoScale(); const log = []; for (let t = 1; t <= sec; t++) { if (a.tick(fpsAt(t, a.scale), t)) log.push([t, +a.scale.toFixed(3)]); } return { a, log }; }
test('一時的な重さ（読み込み直後 4 秒）で下げても、軽くなれば 1 に戻る', () => {
  const { a, log } = sim((t) => (t <= 4 ? 30 : 60), 200);
  assert.ok(log.length >= 2 && log[0][1] < 1, JSON.stringify(log)); assert.equal(a.scale, 1);
  assert.ok(log[log.length - 1][0] >= 60, `失敗した段へは 60 秒待つ ${JSON.stringify(log)}`);
});
test('ずっと重い端末は下限まで下げ、そこから動かない', () => {
  const { a } = sim(() => 35, 120); assert.ok(Math.abs(a.scale - SCALE_MIN) < 1e-9);
});
test('1 の解像度では重く 0.85 では軽い端末: 行き来は待ちが倍になり 15 分で 4 回以内', () => {
  const { log } = sim((t, sc) => (sc > 0.9 ? 42 : 60), 900); const ups = log.filter(([, v]) => v === 1).length;
  assert.ok(ups <= 4, JSON.stringify(log));
  for (let k = 2; k < log.length; k += 2) assert.ok(log[k][0] - log[k - 2][0] >= 60, JSON.stringify(log));
});
test('揺れる FPS（49〜60 を交互）では下げない', () => { const { log } = sim((t) => (t % 2 ? 49 : 60), 120); assert.equal(log.length, 0); });
