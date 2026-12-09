// 動き 24 番（自走 159）: 動く敵どうしの「動きの個性」が数値で見分けられること（tools/persona.mjs の一番似ている相手との距離 ≥ 1.0）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
test('動く敵 11 種の動きが互いに似すぎない', () => {
  const out = execFileSync(process.execPath, ['tools/persona.mjs'], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, JSON: '1' } }).toString();
  const rows = JSON.parse(out.trim().split('\n').pop());
  assert.ok(rows.length >= 11, `種類 ${rows.length}`);
  for (const r of rows) assert.ok(r.dist >= 1.0, `${r.id} と ${r.near} が ${r.dist.toFixed(2)}`);
});
