// 3D の版を画面で遊ぶとき（VR の外）の一時停止は、Quest の操作ではなく使っている道具の操作を案内する
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMenu, stripRuby } from '../shared/ui/menus.js';
import { defaults } from '../shared/ui/save.js';
import { DEFAULT_KEYS } from '../shared/ui/input.js';

const lines = (dev, inXR = false) => buildMenu({ store: { data: defaults() }, variant: 'vr', inXR, input: { keys: { ...DEFAULT_KEYS }, lastDevice: dev, padNames: () => ({ ok: 'A', back: 'B', pause: 'START' }) } }, 'pause').lines.map(stripRuby).join('／');

test('VR の中: スティックと B / Y、レーザー', () => {
  const t = lines('key', true);
  assert.ok(t.includes('B / Y') && t.includes('レーザー') && !t.includes('WASD'));
});
test('VR の外のキー: キーの名前と Esc。B / Y・レーザーは出さない', () => {
  const t = lines('key');
  assert.ok(t.includes('WASD') && t.includes('Esc') && !t.includes('B / Y') && !t.includes('レーザー'));
});
test('VR の外の指: 画面の左右の指（2D の仕組み）ではなくキーボードかゲームパッド。まだ無し: 画面の半分は出さない', () => {
  const t = lines('touch');
  assert.ok(t.includes('キーボード') && !t.includes('左の指'));
  const n = lines(null);
  assert.ok(n.includes('WASD') && n.includes('スティック') && !n.includes('画面の左半分'));
});
