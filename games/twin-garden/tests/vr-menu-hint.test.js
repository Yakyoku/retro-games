// VR の板のメニューの下の案内: 「調整」は調整できる項目があるメニューだけ
import test from 'node:test';
import assert from 'node:assert/strict';
import { vrMenuHint } from '../shared/ui/dom-ui.js';
import { buildMenu } from '../shared/ui/menus.js';
import { defaults } from '../shared/ui/save.js';
import { DEFAULT_KEYS } from '../shared/ui/input.js';

const app = { store: { data: defaults() }, variant: 'vr', input: { keys: { ...DEFAULT_KEYS }, lastDevice: null }, resultLines: () => [], lastStart: {} };

test('調整できる項目のないメニュー（タイトル・一時停止）には「調整」を出さない', () => {
  for (const id of ['title', 'pause', 'difficulty']) assert.ok(!vrMenuHint(buildMenu(app, id).items).join().includes('調整'), id);
});
test('設定（音量など）には「調整」を出す。決定・戻るはいつも', () => {
  const h = vrMenuHint(buildMenu(app, 'settings').items);
  assert.ok(h[1].includes('調整') && h[0].includes('トリガー') && h[0].includes('B / Y'));
});
