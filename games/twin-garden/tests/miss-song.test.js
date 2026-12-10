// ミスの曲は 0.26 秒あけて鳴らすが、その間に一時停止（stopSong）やタイトルの曲に替わったら鳴り出さない
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Audio, playEvents } from '../shared/audio/audio.js';

function audio() {
  const a = new Audio();
  let clock = 5;
  a.ctx = { state: 'suspended', get currentTime() { return clock; } }; // suspended なら schedule は音を作らない
  a.sfx = () => {};
  return { a, adv: (s) => { clock += s; } };
}
const game = { def: { theme: 'meadow' }, kind: 'stage' };

test('ミスの曲は 0.26 秒後から', () => {
  const { a } = audio();
  playEvents(a, game, [{ type: 'miss' }]);
  assert.equal(a.song?.name, 'miss');
  assert.ok(Math.abs(a.song.t0 - (5 + 0.06 + 0.26)) < 1e-9);
});

test('ミスの直後に一時停止すると、ミスの曲は鳴り出さない', async () => {
  const { a } = audio();
  playEvents(a, game, [{ type: 'miss' }]);
  a.stopSong();
  await new Promise((r) => setTimeout(r, 350));
  assert.equal(a.song, null);
});

test('ミスの直後にタイトルへ戻ると、タイトルの曲のまま', async () => {
  const { a } = audio();
  playEvents(a, game, [{ type: 'miss' }]);
  a.stopSong(); a.playSong('title');
  await new Promise((r) => setTimeout(r, 350));
  assert.equal(a.song?.name, 'title');
});
