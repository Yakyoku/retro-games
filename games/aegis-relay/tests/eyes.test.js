// 181 回目: プレイ中の敵の目が 720p でも「点」にならない（白目の半径 3px・瞳 1.5px 以上）。紹介の絵の目は元の大きさのまま
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELD } from '../shared/rules.js';
import { FACES, eyeLayout } from '../play2d/faces.js';

test('プレイ中の目は 720p で白目 3px・瞳 1.5px 以上', () => {
  const k = 720 / FIELD.H;
  for (const type of Object.keys(FACES)) for (const [, , r] of eyeLayout(type, false)) { assert.ok(r * k >= 3, `${type} 白目 ${(r * k).toFixed(2)}px`); assert.ok(r * 0.5 * k >= 1.5, `${type} 瞳`); }
});
test('紹介の絵の目は FACES のまま', () => {
  for (const type of Object.keys(FACES)) assert.deepEqual(eyeLayout(type, true), FACES[type]);
});
