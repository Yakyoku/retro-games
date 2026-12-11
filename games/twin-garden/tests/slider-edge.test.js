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

test('VR の板の揺れ（改善 205）: 2D の CSS と同じ形を 2 倍の px で、0.28 秒で 0 に戻る。端のたびに合図の番号が進む', async () => {
  const { edgeShake, EDGE_SHAKE } = await import('../shared/ui/edge-shake.js');
  const fs = await import('node:fs');
  const css = fs.readFileSync(new URL('../shared/ui/style.css', import.meta.url), 'utf8');
  const kf = css.match(/@keyframes edge-shake \{([^@]*?)\} \}/)[1];
  for (const [u, px] of EDGE_SHAKE.keys.slice(1, -1)) assert.ok(kf.includes(`${Math.round(u * 100)}% { transform: translateX(${px / 2}px);`), `${u} ${px}`);
  assert.equal(edgeShake(0), 0); assert.equal(edgeShake(EDGE_SHAKE.sec), 0); assert.equal(edgeShake(1), 0); assert.equal(edgeShake(-1), 0);
  assert.equal(edgeShake(0.2 * EDGE_SHAKE.sec), -10);
  for (let t = 0; t < 0.3; t += 1 / 72) assert.ok(Math.abs(edgeShake(t)) <= 10);
  const { app } = fakeApp();
  app.store.data.settings.master = 1;
  app.openMenu('settings'); app.focus = idx(app, 'マスター音量');
  app.command('right'); app.command('right');
  assert.equal(app.edgeSeq, 2);
  const vrui = fs.readFileSync(new URL('../experiments/02-vr/vrui.js', import.meta.url), 'utf8');
  const main = fs.readFileSync(new URL('../experiments/02-vr/main.js', import.meta.url), 'utf8');
  assert.match(vrui, /edgeShake\(t - this\.edgeT0\)/); assert.match(main, /edgePulse\(\)/);
});
