// 端末ごとの描画の重さ（shared/render/quality.js）: 項目がそろい、軽い端末ほど小さい
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROFILES, profileName, qualityFor } from '../shared/render/quality.js';

test('すべての端末で同じ項目がそろう', () => {
  const keys = Object.keys(PROFILES.big).sort();
  for (const [n, p] of Object.entries(PROFILES)) assert.deepEqual(Object.keys(p).sort(), keys, n);
});
test('軽い端末ほど数が小さい（スマホ ≤ 大画面、Quest ≤ Quest full ≤ 大画面）', () => {
  const le = (a, b) => { for (const k of Object.keys(PROFILES.big)) { const x = PROFILES[a][k], y = PROFILES[b][k]; if (typeof x === 'number') assert.ok(k.endsWith('Gap') ? x >= y : x <= y, // Gap は間隔なので逆
        `${a}.${k}=${x} > ${b}.${k}=${y}`); } };
  le('phone', 'big'); le('quest', 'questFull'); le('questFull', 'big'); le('quest', 'phone');
});
test('端末の判定', () => {
  assert.equal(profileName({}), 'big');
  assert.equal(profileName({ lite: true }), 'phone');
  assert.equal(profileName({ vr: true, lite: true }), 'quest');
  assert.equal(profileName({ vr: true }), 'questFull');
  assert.equal(qualityFor({ vr: true, lite: true }).name, 'quest');
});
