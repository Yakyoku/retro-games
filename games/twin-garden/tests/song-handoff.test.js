// 遅れて曲を切り替える（強化の終わり → 次の拍の頭から通常の曲）とき、前の曲を切り替えの時刻まで鳴らし、すき間を作らない
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Audio } from '../shared/audio/audio.js';
import { SONGS } from '../shared/audio/songs.js';

test('切り替えまで前の曲の音が予約され、新しい曲の始まりと前の曲の止まりがそろう', () => {
  const a = new Audio();
  let clock = 5;
  a.ctx = { state: 'running', get currentTime() { return clock; } };
  const rec = [];
  a.tone = (w, hz, at) => rec.push(at);
  a.drum = (d, at) => rec.push(at);
  a.playSong('power', true);
  for (let i = 0; i < 40; i++) { clock += 0.025; a.schedule(); }
  const spb = 60 / SONGS.power.bpm;
  const delay = 0.9 * spb; // 次の拍の頭まで（最大に近い）
  const before = rec.length;
  let stopAt = null;
  const old = a.song;
  a.stopSong = function (at) { stopAt = at; this.song = null; };
  a.playSong('meadow', true, 0, 1, delay);
  const t0 = a.song.t0;
  const added = rec.slice(before);
  assert.ok(old && added.length > 0, '前の曲の音が切り替えまで予約される');
  const last = Math.max(...added);
  assert.ok(last < t0 + 1e-9, '新しい曲の始まりより後の前の曲の音は予約しない');
  assert.ok(t0 - last <= spb / 4 + 1e-6, `前の曲の最後の音から新しい曲まで 16 分音符 1 つ以内（${(t0 - last).toFixed(3)} 秒）`);
  assert.ok(Math.abs(stopAt - t0) < 1e-9, '前の曲は新しい曲の始まりで止める');
});
