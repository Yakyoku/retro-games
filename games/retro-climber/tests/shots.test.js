// 鉄骨レスキュー — 採点用の撮影（tools/shoot.mjs）の記録: すべてのシーンで、ページの例外・画面のエラー表示が 0 件
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('撮影したすべてのシーンで例外・エラー表示が 0 件、想定の画面にいる', () => {
  const shots = JSON.parse(readFileSync(new URL('../progress/shots/shots.json', import.meta.url), 'utf8'));
  const names = Object.keys(shots);
  assert.ok(names.length >= 15, `シーンが少ない: ${names.length}`);
  for (const [k, v] of Object.entries(shots)) {
    assert.deepEqual(v.errors || [], [], `${k} で例外`);
    assert.equal(v.overlay || 0, 0, `${k} でエラー表示`);
    assert.ok(['title', 'play', 'panel'].includes(v.screen), `${k}: 画面 ${v.screen}`);
  }
});
