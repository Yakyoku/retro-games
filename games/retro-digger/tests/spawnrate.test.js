import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { spawnCount, frameDt } from '../shared/rules.js';

function lcg(seed) { let x = seed; return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296); }
test('粒の数は 1 秒あたりで同じ（30・60・144fps、20fps の低スペックでも）', () => {
  for (const fps of [20, 30, 60, 144]) {
    const r = lcg(7); let n = 0; for (let i = 0; i < fps * 200; i++) n += spawnCount(0.6, 1 / fps, r);
    assert.ok(Math.abs(n / 200 - 36) < 1.2, fps + 'fps で 1 秒 ' + n / 200);
  }
  assert.equal(spawnCount(0.6, 0), 0); assert.equal(spawnCount(0.6, NaN), 0); assert.ok(spawnCount(0.9, 5, () => 0) <= 4);
});
test('描画のフレーム時間: 初回・巻き戻り・停止は 0、大きな飛びは 0.1 秒で切る', () => {
  assert.equal(frameDt(null, 3), 0); assert.equal(frameDt(3, 3), 0); assert.equal(frameDt(3, 2), 0);
  assert.ok(Math.abs(frameDt(1, 1.05) - 0.05) < 1e-12); assert.equal(frameDt(1, 9), 0.1);
});
test('2D・3D の描画に「1 フレームに確率」「1/60 秒決め打ち」の粒が残っていない', () => {
  for (const f of ['shared/render2d.js', 'shared/render3d.js']) {
    const s = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.ok(!/Math\.random\(\) < [0-9.]+\) (spawn|sparks\.push|\{)/.test(s), f);
    assert.ok(!/s\.t \+= 1 \/ 60/.test(s), f);
  }
});
