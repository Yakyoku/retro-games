// 共通コアの 1 tick の重さ（tools/perf-audit.mjs）。時間の試験は機械の混み具合で揺れるので、基準の数倍の余裕をとる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audit } from '../tools/perf-audit.mjs';

test('全 12 面で 1 tick の平均が 0.1ms 以内、予告の計算は最悪の形でも 0.2ms 以内', () => {
  const r = audit();
  for (const row of r.rows) assert.ok(row.meanMs < 0.1, `${row.stage} 面 平均 ${row.meanMs}ms`);
  for (const k of ['closePreviewMs', 'previewCatchMs', 'previewHopeIdsMs']) assert.ok(r.worst[k] < 0.2, `${k} ${r.worst[k]}ms`);
});
