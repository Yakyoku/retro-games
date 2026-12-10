// 一時停止から戻ると、短い曲（クリア・面の始まり・ミス）も止めた位置から残りを鳴らす
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Audio } from '../shared/audio/audio.js';
import { App } from '../shared/app.js';

function audio() {
  const a = new Audio();
  let clock = 5;
  a.ctx = { state: 'running', get currentTime() { return clock; } };
  const rec = [];
  a.tone = (w, hz, at) => rec.push(at);
  a.drum = (d, at) => rec.push(at);
  return { a, rec, adv: (s) => { clock += s; for (let i = 0; i < s / 0.025; i++) a.schedule(); } };
}

test('クリアの曲の途中で止めて戻ると、残りの音だけが鳴る', () => {
  const { a, rec, adv } = audio();
  a.playSong('clear', true); adv(0.6);
  const ps = a.songPos(); a.stopSong();
  assert.ok(ps.beat > 0.5 && ps.beat < a.prep('clear').length);
  const n0 = rec.length;
  assert.equal(a.resumeSong(ps), true);
  assert.equal(a.song.name, 'clear');
  adv(5);
  assert.ok(rec.length > n0, '残りの音が鳴る');
});

test('終わった短い曲・タイトルの曲・なしは鳴らさない', () => {
  const { a } = audio();
  assert.equal(a.resumeSong({ name: 'clear', beat: a.prep('clear').length + 1, tempo: 1 }), false);
  assert.equal(a.resumeSong({ name: 'title', beat: 2, tempo: 1 }), false);
  assert.equal(a.resumeSong(null), false);
  assert.equal(a.song, null);
});

test('App の resume は止めた曲を resumeSong に渡す', () => {
  const app = Object.create(App.prototype);
  let got = null;
  Object.assign(app, { screen: 'pause', game: { latch: null }, pausedSong: { name: 'start', beat: 1.5, tempo: 1 },
    ui: { hideMenu() {} }, stepper: { reset() {} }, input: { releaseAll() {} }, emitChange() {},
    audio: { resume() {}, resumeSong(ps) { got = ps; } } });
  app.resume();
  assert.equal(got?.name, 'start');
  assert.equal(app.pausedSong, null);
});
