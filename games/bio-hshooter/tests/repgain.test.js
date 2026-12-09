// 自走 168: 同じ効果音が続けて鳴ると少しずつ下がり（下限あり）、鳴りやむと戻る。単発の合図（rep なし）は下げない
import test from 'node:test'; import assert from 'node:assert/strict';
import { repGain, REP_MIN } from '../shared/audio/fm-core.js';
import { SFX } from '../shared/audio/sfx.js';
test('繰り返しの音量の下げ（repGain）', () => {
  const sy = { sr: 48000, now: 0 }, gs = [];
  for (let k = 0; k < 20; k++) { gs.push(repGain(sy, SFX.shot)); sy.now += 48000 * 5 / 60; } // 連射の間隔（5 tick）
  assert.equal(gs[0], 1);
  for (let k = 1; k < gs.length; k++) assert.ok(gs[k] <= gs[k - 1] + 1e-9 && gs[k] >= REP_MIN - 1e-9);
  assert.ok(gs.at(-1) < 0.7, '連射が続くと 0.7 未満まで下がる');
  sy.now += 48000 * 1.5; assert.ok(repGain(sy, SFX.shot) > 0.97, '1.5 秒休むとほぼ戻る');
  for (let k = 0; k < 10; k++) { assert.equal(repGain(sy, SFX.weakOpen), 1); assert.equal(repGain(sy, SFX.burst), 1); sy.now += 2400; }
  for (const id of ['shot', 'hit', 'tink', 'explodeS', 'crawlHit']) assert.ok(SFX[id].rep, id);
});
