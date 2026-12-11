import test from 'node:test';
import assert from 'node:assert';
import { shake2d, camKick } from '../shared/rules.js';

test('2D の画面の揺れは 3D のカメラと同じばねで下へ沈んで戻る', () => {
  assert.deepStrictEqual(shake2d(0.1, 0), { x: 0, y: 0 });
  let maxY = 0; for (let a = 0; a < 0.6; a += 0.005) maxY = Math.max(maxY, shake2d(a, 0.1, a).y);
  assert.ok(Math.abs(maxY - 0.1) < 0.003, '下へ amp まで ' + maxY);
  for (const a of [0.02, 0.05, 0.1]) assert.ok(Math.abs(shake2d(a, 0.1, 0).y + camKick(a, 0.1).y) < 1e-12);
  assert.ok(Math.abs(shake2d(0.5, 0.1, 0.5).y) < 0.004, '0.5 秒でほぼ止まる');
});
test('横の震えは最初だけで、縦より速く消える（0.25 秒で 3% 未満）', () => {
  let m = 0; for (let t = 0.25; t < 0.3; t += 0.001) m = Math.max(m, Math.abs(shake2d(0.25, 0.1, t).x));
  assert.ok(m < 0.003);
  let m0 = 0; for (let t = 0; t < 0.1; t += 0.001) m0 = Math.max(m0, Math.abs(shake2d(0.01, 0.1, t).x));
  assert.ok(m0 > 0.03);
});
test('揺れの寿命はばねが戻りきる長さ、視差効果を減らす設定に従う', async () => {
  const { readFileSync } = await import('node:fs');
  const g = readFileSync(new URL('../shared/game2d.js', import.meta.url), 'utf8'), r = readFileSync(new URL('../shared/render2d.js', import.meta.url), 'utf8');
  for (const m of g.matchAll(/kind: 'shake', t: 0, life: ([0-9.]+)/g)) assert.ok(+m[1] >= 0.5);
  assert.match(r, /if \(!REDUCE_MOTION\) for \(const f of g\.fx\) if \(f\.kind === 'shake'\)/);
});
