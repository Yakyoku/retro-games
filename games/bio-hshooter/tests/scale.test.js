// 動き 17 番（自走 148）: 自分で進む敵の「体長/秒」が、自機を基準にした体長の法則（L^-0.5）の 0.5〜2 倍に収まる
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
test('大きさと速さの表に外れが無い', () => {
  const dir = fileURLToPath(new URL('..', import.meta.url));
  const out = execFileSync(process.execPath, ['tools/scale.mjs'], { cwd: dir, encoding: 'utf8' });
  assert.match(out, /目安の 0\.5〜2 倍を外れるもの: なし/, out);
});
