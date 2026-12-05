// 進捗ページのデータの形（自走 91: 文章の書き換えで weekend・log の見出しまで消え、ページが表示されなくなっていた）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('progress-data.js は 10 観点・週末の確認・ログの形を保つ', () => {
  const src = readFileSync(new URL('../progress-data.js', import.meta.url), 'utf8');
  const window = {}; new Function('window', src)(window);
  const P = window.PROGRESS;
  assert.equal(P.criteria.length, 10);
  for (const c of P.criteria) {
    assert.equal(typeof c.id, 'string'); assert.equal(typeof c.name, 'string');
    assert.ok(Number.isInteger(c.score) && c.score >= 0 && c.score <= 10, c.id);
    assert.equal(typeof c.reason, 'string'); assert.equal(typeof c.plan, 'string');
  }
  assert.ok(Array.isArray(P.weekend) && P.weekend.length > 0);
  assert.ok(Array.isArray(P.log) && P.log.length > 0);
  for (const l of P.log) { assert.match(l.t, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2} JST$/); assert.equal(typeof l.text, 'string'); }
  assert.match(P.updated, /JST$/); assert.match(P.lastDeploy, /^\d{4}-\d{2}-\d{2}$/);
});
