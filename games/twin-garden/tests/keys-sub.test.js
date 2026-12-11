import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keysSub } from '../shared/ui/menus.js';

test('キー設定の説明: キーでは Esc、指・パッドでは ほかの項目で取消', () => {
  assert.match(keysSub('key'), /Esc/);
  assert.match(keysSub(null), /Esc/);
  for (const d of ['touch', 'pad']) {
    assert.doesNotMatch(keysSub(d), /Esc/);
    assert.match(keysSub(d), /ほかの\[項目\|こうもく\]で/);
  }
});
