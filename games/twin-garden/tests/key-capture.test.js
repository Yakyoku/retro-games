// キー設定の受付は、指やマウスでほかの項目を押したり別のメニューへ移ったりしたら終わる（キーボードの無い端末で受付が残らない）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { App } from '../shared/app.js';
import { defaults } from '../shared/ui/save.js';
import { stripRuby } from '../shared/ui/menus.js';

function fakeApp() {
  const app = Object.create(App.prototype);
  Object.assign(app, {
    variant: '2d', inXR: false, game: null, screen: 'title', capturing: null,
    store: { data: defaults(), save() {} },
    input: { keys: { ...defaults().settings.keys }, capture: null, releaseAll() {} },
    audio: { unlock() {}, sfx() {}, ready: false },
    ui: { showMenu() {}, hideMenu() {} },
  });
  if (!app.input.keys.rUp) app.input.keys = { rUp: 'KeyW', rDown: 'KeyS', rLeft: 'KeyA', rRight: 'KeyD', bUp: 'ArrowUp', bDown: 'ArrowDown', bLeft: 'ArrowLeft', bRight: 'ArrowRight' };
  return app;
}
const idx = (app, name) => app.menuDef.items.findIndex((it) => stripRuby(it.label) === name);

test('受付中に「戻る」を押すと受付が終わる', () => {
  const app = fakeApp();
  app.openMenu('keys');
  app.activate(0);
  assert.ok(app.capturing && app.input.capture);
  app.activate(idx(app, '戻る'));
  assert.equal(app.menuId, 'settings');
  assert.equal(app.capturing, null);
  assert.equal(app.input.capture, null);
});

test('受付中に別のキーの項目を押すと、そちらの受付に替わる', () => {
  const app = fakeApp();
  app.openMenu('keys');
  app.activate(0);
  const first = app.capturing;
  app.activate(1);
  assert.notEqual(app.capturing, first);
  assert.ok(app.input.capture);
  app.input.capture('KeyQ');
  assert.equal(app.capturing, null);
  assert.ok(Object.values(app.input.keys).includes('KeyQ'));
});

test('受付中に「初期設定に戻す」を押すと受付が終わる', () => {
  const app = fakeApp();
  app.openMenu('keys');
  app.activate(2);
  app.activate(idx(app, '初期設定に戻す'));
  assert.equal(app.capturing, null);
  assert.equal(app.input.capture, null);
});

test('決定・戻る・一時停止のキーは割り当てず、受付を続ける', async () => {
  const { RESERVED_KEYS } = await import('../shared/ui/input.js');
  const app = fakeApp();
  app.openMenu('keys');
  app.activate(0);
  const before = { ...app.input.keys };
  for (const code of RESERVED_KEYS.filter((c) => c !== 'Escape')) {
    app.input.capture(code);
    assert.ok(app.capturing, code);
    assert.equal(app.captureBad, true);
  }
  assert.deepEqual(app.input.keys, before);
  app.input.capture('KeyZ');
  assert.equal(app.capturing, null);
  assert.equal(app.captureBad, false);
  assert.ok(Object.values(app.input.keys).includes('KeyZ'));
});

test('保存に残った一時停止などのキーや知らない項目は読み込まない', async () => {
  const { Input, DEFAULT_KEYS } = await import('../shared/ui/input.js');
  globalThis.addEventListener ??= () => {};
  globalThis.document ??= { addEventListener() {} };
  const inp = new Input({ rUp: 'KeyP', rDown: 'Enter', bLeft: 'KeyJ', junk: 'KeyQ' });
  assert.equal(inp.keys.rUp, DEFAULT_KEYS.rUp);
  assert.equal(inp.keys.rDown, DEFAULT_KEYS.rDown);
  assert.equal(inp.keys.bLeft, 'KeyJ');
  assert.equal('junk' in inp.keys, false);
});
