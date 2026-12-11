// メニューの下の操作の案内は、最後に使った道具の分だけ（指の端末にキーやパッドの名前を出さない）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { menuKeysHint } from '../shared/ui/dom-ui.js';
import { stripRuby } from '../shared/ui/menus.js';

const pad = { ok: 'A', back: 'B' };
const h = (...a) => stripRuby(menuKeysHint(...a));

test('まだ何も使っていなければキーとパッドの両方', () => {
  const t = h(null, pad, true);
  for (const w of ['Enter', 'Esc', 'A', 'B', '←→']) assert.ok(t.includes(w), w);
  assert.ok(!h(null, pad, false).includes('←→'), '調整できる項目が無ければ ←→ は出さない');
});

test('指ならタッチの説明だけ、スライダーがあれば左右で増減', () => {
  for (const sl of [false, true]) {
    const t = h('touch', pad, sl, sl);
    assert.ok(t.includes('タッチ'));
    for (const w of ['Enter', 'Esc', '↑', '←→', 'A：', 'B：']) assert.ok(!t.includes(w), w);
  }
  assert.ok(h('touch', pad, true, true).includes('右側'));
});

test('パッドはボタンの名前だけ、キーはキーの名前だけ', () => {
  const p = h('pad', { ok: '×', back: '○' }, true);
  assert.ok(p.includes('×') && p.includes('○') && !p.includes('Enter') && !p.includes('Esc'));
  const k = h('key', pad, true);
  assert.ok(k.includes('Enter') && k.includes('Esc') && !k.includes('A：') && !k.includes('B：'));
});
