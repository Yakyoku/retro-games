// つまみの端（改善 204）: 値が変わらない調整は 'edge' の音と揺れの印、変わるときは今までどおり 'move'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { App } from '../shared/app.js';
import { defaults } from '../shared/ui/save.js';
import { stripRuby } from '../shared/ui/menus.js';
import { Audio } from '../shared/audio/audio.js';

function fakeApp() {
  const app = Object.create(App.prototype);
  const sounds = [];
  Object.assign(app, {
    variant: '2d', inXR: false, game: null, screen: 'title', capturing: null, listeners: [],
    store: { data: defaults(), save() {} },
    input: { keys: {}, capture: null, releaseAll() {}, lastDevice: null, padNames() { return null; } },
    audio: { unlock() {}, sfx(n) { sounds.push(n); }, setVolume() {}, ready: false },
    ui: { showMenu() {}, hideMenu() {} },
  });
  return { app, sounds };
}
const idx = (app, name) => app.menuDef.items.findIndex((it) => stripRuby(it.label) === name);

test('音量 100% でさらに右は edge・印つき、左へは move で印が消える', () => {
  const { app, sounds } = fakeApp();
  app.store.data.settings.master = 1;
  app.openMenu('settings');
  const i = idx(app, 'マスター音量');
  app.focus = i;
  app.command('right');
  assert.equal(app.store.data.settings.master, 1);
  assert.equal(sounds.at(-1), 'edge');
  assert.equal(app.edgeItem, i);
  app.command('left');
  assert.equal(app.store.data.settings.master, 0.9);
  assert.equal(sounds.at(-1), 'move');
  assert.equal(app.edgeItem, -1);
});

test('0% で左も edge、切り替え（オン／オフ）は端がないので move', () => {
  const { app, sounds } = fakeApp();
  app.store.data.settings.sfx = 0;
  app.openMenu('settings');
  app.focus = idx(app, '効果音');
  app.command('left');
  assert.equal(sounds.at(-1), 'edge');
  app.focus = idx(app, '消音');
  app.command('left'); app.command('left');
  assert.deepEqual(sounds.slice(-2), ['move', 'move']);
});

test('上下で項目を移ると端の印は消える', () => {
  const { app } = fakeApp();
  app.store.data.settings.bgm = 1;
  app.openMenu('settings');
  app.focus = idx(app, '音楽');
  app.command('right');
  assert.ok(app.edgeItem >= 0);
  app.command('down');
  assert.equal(app.edgeItem, -1);
});

test('edge の音は audio.js にあり、ゲインの表にも入っている', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../shared/audio/audio.js', import.meta.url), 'utf8');
  assert.match(src, /case 'edge':/);
  assert.match(src, /edge: 1\.4/);
  assert.ok(Audio);
});
