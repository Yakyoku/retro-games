// 敵の破裂の前ぶれ（12/9: 最後のひと押しで 1 コマで消え、破片だけが飛んだ）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../shared/config.js';
import { popPose, POP_SWELL } from '../shared/rules.js';

test('破裂の瞬間から POP_SWELL 秒だけ、加速してもうひと回り膨らみ・震え・白く光り、その後は体が消える', () => {
  const a = popPose(0), b = popPose(POP_SWELL * 0.5), c = popPose(POP_SWELL - 1e-6);
  assert.ok(a.punch === 0 && a.flash === 0 && c.punch > 0.17 && c.flash > 0.99);
  assert.ok(b.punch < c.punch / 2, '加速して膨らむ');
  assert.equal(popPose(POP_SWELL), null); assert.equal(popPose(0.5), null);
  assert.ok(POP_SWELL / RULES.tick >= 4, '4 コマ以上見える');
});
