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

test('VR（Quest 3 想定）の 1 フレームの負荷が上限以内: 描画 220 回・三角形 20 万（両目ぶん、progress/vr-perf.json）', () => {
  const { stages } = JSON.parse(readFileSync(new URL('../progress/vr-perf.json', import.meta.url), 'utf8'));
  assert.equal(Object.keys(stages).length, 4);
  for (const [k, v] of Object.entries(stages)) { assert.ok(v.calls <= 220, `${k}: 描画 ${v.calls}`); assert.ok(v.tris <= 200000, `${k}: 三角形 ${v.tris}`); }
});
