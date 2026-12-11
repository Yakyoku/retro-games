// 遊び方の最後の行は、最後に使った道具に合わせる（指の端末にキーの名前を見せない）
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMenu, stripRuby } from '../shared/ui/menus.js';
import { defaults } from '../shared/ui/save.js';
import { DEFAULT_KEYS } from '../shared/ui/input.js';

const last = (dev, variant = '2d') => stripRuby(buildMenu({ store: { data: defaults() }, variant, input: { keys: { ...DEFAULT_KEYS }, lastDevice: dev, padNames: () => ({ ok: '×', back: '○', pause: 'OPTIONS' }) } }, 'howto').lines.at(-1));

test('指: 画面の「Ⅱ」とタッチ。Enter・Esc は出さない', () => {
  const t = last('touch');
  assert.ok(t.includes('Ⅱ') && t.includes('タッチ') && !t.includes('Enter') && !t.includes('Esc'));
});
test('パッド: その配置のボタン名（PS なら × ○ OPTIONS）。キー: Enter・Esc。まだ無し: 今までどおり', () => {
  assert.ok(last('pad').includes('×：決定') && last('pad').includes('OPTIONS') && !last('pad').includes('Enter'));
  for (const d of ['key', null]) assert.ok(last(d).includes('Enter') && last(d).includes('Esc'));
});

test('3D／VR の版の指: 指で動かす仕組みが無いので「Ⅱ」は出さず、キーボードかゲームパッドを案内', () => {
  const t = last('touch', 'vr');
  assert.ok(!t.includes('Ⅱ') && t.includes('ゲームパッド') && t.includes('タッチ'));
});

test('VR の中ではキー・指の行を出さない（レーザーとスティックの説明だけ）', () => {
  const lines = buildMenu({ store: { data: defaults() }, variant: 'vr', inXR: true, input: { keys: { ...DEFAULT_KEYS }, lastDevice: 'touch' } }, 'howto').lines.map(stripRuby);
  assert.ok(!lines.some((t) => t.includes('Enter') || t.includes('タッチ')));
});
