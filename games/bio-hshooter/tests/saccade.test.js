// 動き 21 番（自走 184）: 視線は跳んで止まる（サッカード）。ゆっくり回る自機を追うとき、目が止まっているコマが多く、ずれは 10° 程度に収まる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lookAt } from '../shared/render/models.js';
test('ゆっくり回る相手を跳んで追う', () => {
  const eye = { position: { x: 0, y: 0 }, userData: {} }, base = { x: 0, y: 0 }, r = 0.1;
  let still = 0, n = 0, maxErr = 0;
  for (let f = 0; f < 240; f++) {
    const a = f / 60 * 0.5; // 0.5 rad/s で回る
    const px = eye.position.x, py = eye.position.y;
    lookAt(eye, base, { lookX: Math.cos(a) * 5, lookY: Math.sin(a) * 5 }, r, false, 1 / 60);
    if (f > 30) { n++; if (Math.hypot(eye.position.x - px, eye.position.y - py) < r * 0.004) still++;
      const ea = Math.atan2(eye.position.y, eye.position.x); maxErr = Math.max(maxErr, Math.abs(Math.atan2(Math.sin(a - ea), Math.cos(a - ea)))); }
  }
  assert.ok(still / n > 0.5, `止まっているコマ ${(100 * still / n).toFixed(0)}%`);
  assert.ok(maxErr < 0.3, `ずれの最大 ${(maxErr * 57.3).toFixed(1)}°`);
});
