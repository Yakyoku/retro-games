// キャッシュから戻ったとき（pageshow の persisted）に、pagehide で止めた音を開け直す
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('pagehide で音を止め、pageshow（persisted）で開け直す', async () => {
  const handlers = {};
  const prevAdd = globalThis.addEventListener, prevDoc = globalThis.document;
  globalThis.addEventListener = (t, f) => { (handlers[t] ||= []).push(f); };
  globalThis.document = { addEventListener() {}, hidden: false };
  try {
    const { App } = await import('../shared/app.js');
    const app = new App({ variant: '2d', view: { setGame() {} }, ui: { showMenu() {}, hideMenu() {}, hud() {} } });
    const log = [];
    app.audio = { pause() { log.push('pause'); }, resume() { log.push('resume'); } };
    app.screen = 'title';
    for (const f of handlers.pagehide) f({ persisted: true });
    assert.deepEqual(log, ['pause']);
    assert.ok(handlers.pageshow?.length, 'pageshow を聞いている');
    for (const f of handlers.pageshow) f({ persisted: false });
    assert.deepEqual(log, ['pause'], '初めて開いたときは何もしない');
    for (const f of handlers.pageshow) f({ persisted: true });
    assert.deepEqual(log, ['pause', 'resume']);
  } finally { globalThis.addEventListener = prevAdd; globalThis.document = prevDoc; }
});
