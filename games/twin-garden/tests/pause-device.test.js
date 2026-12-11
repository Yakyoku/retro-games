// 一時停止の操作のおさらいは、最後に使った道具（指・パッド・キー）の説明だけ。まだ何も使っていなければ全部
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMenu, stripRuby } from '../shared/ui/menus.js';
import { defaults } from '../shared/ui/save.js';
import { DEFAULT_KEYS } from '../shared/ui/input.js';

const lines = (dev, extra = {}) => stripRuby(buildMenu({ store: { data: defaults() }, variant: '2d', input: { keys: { ...DEFAULT_KEYS }, lastDevice: dev, ...extra } }, 'pause').lines.join('\n'));

test('まだ何も使っていなければ キー・スティック・画面 の全部', () => {
  const t = lines(null);
  for (const w of ['WASD', 'スティック', '左半分']) assert.ok(t.includes(w), w);
});

test('指で遊んでいたら指の説明だけ（キーの名前もスティックも出さない）', () => {
  const t = lines('touch');
  assert.ok(t.includes('指'));
  for (const w of ['WASD', '矢印', 'スティック']) assert.ok(!t.includes(w), w);
});

test('パッドならスティック（ボタンで青のときはボタン）、キーならキーの名前だけ', () => {
  let t = lines('pad');
  assert.ok(t.includes('右スティック') && !t.includes('WASD') && !t.includes('画面'));
  t = lines('pad', { faceBlue: true });
  assert.ok(t.includes('4つのボタン') && !t.includes('右スティック'));
  t = lines('key');
  assert.ok(t.includes('WASD') && t.includes('矢印キー') && !t.includes('スティック') && !t.includes('画面'));
});
