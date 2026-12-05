// 効果音の声の取り合い（tools/sfxvoices.mjs）: 4 面を無敵の自動操作で流し、大事な合図が止められたり鳴らなかったりする回数を数える
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measure, IMPORTANT } from '../tools/sfxvoices.mjs';

test('大事な合図はほとんど消されない（4 面で合計 3 回以下。ボス登場の咆哮と弱点の合図が重なる瞬間だけ）', () => {
  const c = measure();
  const lost = IMPORTANT.reduce((a, id) => a + (c[id] ? c[id].cut + c[id].drop : 0), 0);
  assert.ok(lost <= 3, `大事な合図が ${lost} 回消された`);
  assert.equal((c.weakOpen?.cut || 0) + (c.weakOpen?.drop || 0), 0, '弱点が開いた合図');
});
