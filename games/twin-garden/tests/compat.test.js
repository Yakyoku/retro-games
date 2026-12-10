// iPad の Safari（WebKit）で動かない・効かない書き方がないか（tools/compat-audit.mjs、目標 Safari 16）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audit } from '../tools/compat-audit.mjs';

test('Safari 16 で接頭辞の要る CSS・無い JS を、予備や確かめなしで使っていない', () => {
  const r = audit();
  assert.ok(r.files > 30, `点検したファイル ${r.files}`);
  assert.deepEqual(r.issues.map((x) => `${x.file}:${x.line} ${x.what}`), []);
});
