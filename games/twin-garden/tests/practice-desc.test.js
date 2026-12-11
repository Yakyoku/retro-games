// 面の練習の一覧（改善 206）: 星が 3 つでない面は目標時間を出す。数字は parSec（改善 152 の面ごとの目標）から
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { practiceDesc } from '../shared/ui/menus.js';
import { STAGES } from '../shared/core/stages.js';
import { parSec } from '../shared/core/game.js';
const plain = (s) => s.replace(/\[([^|\]]+)\|[^\]]+\]/g, '$1');

test('星 0〜2 は目標時間つき、3 は出さない', () => {
  for (const def of STAGES) {
    for (const n of [0, 1, 2]) {
      const d = plain(practiceDesc(def, n, 1200));
      assert.ok(d.includes(`${parSec(def)}秒以内`), d);
      assert.ok(d.startsWith('★'.repeat(n) + '☆'.repeat(3 - n)));
    }
    assert.ok(!plain(practiceDesc(def, 3, 50)).includes('秒'));
  }
  const s12 = STAGES.find((s) => s.number === 12);
  assert.ok(plain(practiceDesc(s12, 1, 0)).includes(`${parSec(s12)}秒`));
});
