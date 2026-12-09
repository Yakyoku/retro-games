// 動き 28 番（自走 162）: つぶれと伸びで体積が保たれ、スティルターの跳躍に予備動作（しゃがむ）と着地のあとの行き過ぎがあること（tools/principles.mjs）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
test('つぶれと伸びの体積・予備動作・行き過ぎ', () => {
  const out = execFileSync(process.execPath, ['tools/principles.mjs'], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, JSON: '1' } }).toString();
  const rows = JSON.parse(out.trim().split('\n').pop());
  assert.ok(rows.length >= 5);
  for (const r of rows) assert.ok(r.volDevPct <= 3, `${r.name} 体積のずれ ${r.volDevPct}%`);
  const st = rows[0]; assert.ok(st.anticipation >= 0.15, `しゃがみ ${st.anticipation}`); assert.ok(st.overshoot > 0.01, `行き過ぎ ${st.overshoot}`);
  for (const r of rows.slice(0, 3)) assert.ok(r.maxY - r.minY > 0.05, `${r.name} が動いていない`);
});
