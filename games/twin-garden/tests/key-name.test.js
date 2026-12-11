// キー設定に出すキーの名前: 矢印のキーだけを矢印に。左右のある修飾キー・PageUp などを矢印のように見せない
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyName } from '../shared/ui/input.js';
import { stripRuby } from '../shared/ui/menus.js';

test('矢印のキーと、矢印でないキー', () => {
  assert.equal(keyName('ArrowUp'), '↑');
  assert.equal(keyName('ArrowLeft'), '←');
  assert.equal(keyName('KeyW'), 'W');
  assert.equal(keyName('Digit3'), '3');
  assert.equal(keyName('ShiftLeft'), 'ひだりShift');
  assert.equal(keyName('ControlRight'), 'みぎCtrl');
  assert.equal(keyName('Numpad8'), 'テンキー8');
  assert.equal(keyName('Semicolon'), ';');
  assert.equal(keyName(null), '—');
  for (const k of ['ShiftLeft', 'ShiftRight', 'ControlLeft', 'AltRight', 'MetaLeft', 'PageUp', 'PageDown', 'BracketLeft', 'BracketRight']) {
    assert.doesNotMatch(keyName(k), /[↑↓←→]/, `${k} → ${keyName(k)}`);
  }
});

test('記号のキーの名前が読みがなの書き方として読まれない', () => {
  for (const k of ['BracketLeft', 'BracketRight', 'Backslash', 'Quote', 'Backquote']) assert.equal(stripRuby(keyName(k)), keyName(k));
});
