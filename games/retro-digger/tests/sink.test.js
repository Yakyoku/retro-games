// 土への沈み込み（12/9: 通り抜けの前ぶれは点滅だけで、目だけになる瞬間に体が消えた）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sinkPose } from '../shared/rules.js';

test('前ぶれの間にゆっくり始まって速まる沈み込み、終わりには体はほぼ平らで地面の下（目だけの通り抜けへ続く）', () => {
  const a = sinkPose(0), b = sinkPose(0.5), c = sinkPose(1);
  assert.ok(a.dy === 0 && a.sy === 1 && a.sx === 1);
  assert.ok(b.sy > 0.7 && b.sy < 0.8, '半分ではまだ 1/4 ほど'); assert.ok(c.sy <= 0.06 && c.dy >= 0.5);
  for (let k = 0; k < 1; k += 1 / 48) assert.ok(sinkPose(k).sy - sinkPose(k + 1 / 48).sy < 0.05, '1 コマで跳ばない');
});
