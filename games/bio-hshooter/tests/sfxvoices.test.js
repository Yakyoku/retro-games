// 効果音の声の取り合い（tools/sfxvoices.mjs）: 4 面を無敵の自動操作で流し、大事な合図が止められたり鳴らなかったりする回数を数える
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measure, IMPORTANT } from '../tools/sfxvoices.mjs';

test('大事な合図は消されない（4 面で 0 回。効果音の 2 枠が埋まっても曲の使っていない FM の声を借りる）', () => {
  const c = measure();
  const lost = IMPORTANT.reduce((a, id) => a + (c[id] ? c[id].cut + c[id].drop : 0), 0);
  assert.equal(lost, 0, `大事な合図が ${lost} 回消された`); // 53 回目: 曲の使っていない FM の声を借りるようになり 0 回
  assert.equal((c.weakOpen?.cut || 0) + (c.weakOpen?.drop || 0), 0, '弱点が開いた合図');
  assert.equal(c.shot?.drop || 0, 0, '連射の音が抜けた'); // 自走 79: 以前は 3392 発中 366 発が鳴らなかった
});
