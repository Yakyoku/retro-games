// 効果音と曲の周波数の帯（tools/bands.mjs）: 手応えの合図が第 1 面とボスの曲に埋もれない（どこかの帯で曲より 1.5 dB 以上強い）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measure, ALONE } from '../tools/bands.mjs';

test('効果音はどこかの帯で曲より強い（第 1 面・ボスの曲、63 Hz〜8 kHz）', () => {
  for (const sid of ['stage1', 'boss']) {
    const { rows } = measure(sid);
    for (const [id, r] of Object.entries(rows)) { if (ALONE.includes(id)) continue; assert.ok(r.margin >= 1.5, `${sid} の曲に ${id} が埋もれる（抜け ${r.margin.toFixed(1)} dB）`); }
  }
});
