// 3D の版を指だけの端末で開いたら、タイトルの「2D版へ」に「指で遊ぶならこちら」を付ける
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMenu, stripRuby, TOUCH_2D_HINT } from '../shared/ui/menus.js';
import { defaults } from '../shared/ui/save.js';
import { DEFAULT_KEYS } from '../shared/ui/input.js';

const item = (variant, dev, extra = {}) => buildMenu({ store: { data: defaults() }, variant, input: { keys: { ...DEFAULT_KEYS }, lastDevice: dev }, ...extra }, 'title').items.find((it) => stripRuby(it.label).includes('版'));

test('3D の指: 2D版へ に説明', () => assert.equal(item('vr', 'touch').desc, TOUCH_2D_HINT));
test('3D のキー・パッド、VR に入れる端末、2D の版: 説明なし', () => {
  assert.equal(item('vr', 'key').desc, undefined);
  assert.equal(item('vr', 'pad').desc, undefined);
  assert.equal(item('vr', 'touch', { xrSupported: true }).desc, undefined);
  assert.equal(item('2d', 'touch').desc, undefined);
});

test('VR に入れる端末で 2D の版: VR版へ に説明、入れない端末はなし', async () => {
  const { VR_SITE_HINT } = await import('../shared/ui/menus.js');
  assert.equal(item('2d', 'key', { xrSupported: true }).desc, VR_SITE_HINT);
  assert.equal(item('2d', 'key').desc, undefined);
});
