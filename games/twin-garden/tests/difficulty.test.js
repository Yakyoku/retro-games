// 序盤（1〜4 面）は、敵をよけずにまっすぐ群れへ向かっても始まってすぐ（10 秒以内）には当たらない（5 通りの種のうち 1 通りまで）。
// 4 面は右のひし形の道が群れの横を通り、5 通りとも 3.7 秒で当たっていた（tools/difficulty-audit.mjs、改善 158）
import test from 'node:test';
import assert from 'node:assert/strict';
import { measure } from '../tools/difficulty-audit.mjs';

test('難しさ: 序盤の面は不注意でもすぐには敵に当たらない', () => {
  for (const i of [0, 1, 2, 3]) {
    const quick = [0, 1, 2, 3, 4].map((s) => measure(i, 1000 + s * 77, false).firstHit).filter((t) => t != null && t < 10);
    assert.ok(quick.length <= 1, `${i + 1} 面: 10 秒以内に当たる種 ${quick.length}/5（${quick.map((t) => t.toFixed(1)).join('・')} 秒）`);
  }
});
