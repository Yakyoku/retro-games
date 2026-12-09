// 遊びのイベントを本物の音の経路に通す試験: 自動ボットで全 12 面を遊び、毎 tick のイベントを playEvents → Audio.sfx に渡す。
// WebAudio の代わりに記録だけする偽の ctx を使い、例外が出ないこと・鳴らす音の高さと長さと時刻が数であること・
// 捕獲の音が実際に鳴ること、使ったわざ（閉じ方）が数えられていることを確かめる（feedback.test は文字列を数えるだけで動かさない）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Audio, playEvents } from '../shared/audio/audio.js';
import { STAGES } from '../shared/core/stages.js';
import { runStage } from '../tools/par-bot.mjs';

function fakeAudio() {
  const a = new Audio(), log = { tones: [], sfx: {}, songs: [] };
  let clock = 0;
  a.ctx = { state: 'running', get currentTime() { return clock; } };
  a.sfxBus = {}; a.duck = { gain: { cancelScheduledValues() {}, setTargetAtTime() {} } };
  a.tone = (wave, hz, at, dur, vol) => log.tones.push({ wave, hz, at, dur, vol });
  a.noiseHit = () => {};
  const sfx = a.sfx.bind(a);
  a.sfx = (name, ...r) => { log.sfx[name] = (log.sfx[name] || 0) + 1; a.lastSfx = new Proxy({}, { get: () => -1e9, set: () => true }); sfx(name, ...r); }; // 40ms の間引きは時計が進まない（起動直後は now < 40ms でも消える）ので外す
  a.playSong = (name) => log.songs.push(name); a.stopSong = () => {}; a.songPos = () => ({ name: 'bonus', beat: 0 });
  return { a, log, tick: () => { clock += 1 / 60; } };
}

test('全 12 面をボットで遊んだイベントを音の経路に通しても壊れず、鳴らす音がすべて数', () => {
  const { a, log, tick } = fakeAudio();
  const waza = {}, types = new Set();
  for (let i = 0; i < STAGES.length; i++) {
    let last = null;
    runStage(i, 4242 + i, (g) => {
      last = g;
      for (const e of g.events) types.add(e.type);
      playEvents(a, g, g.events); tick();
    });
    for (const [k, v] of Object.entries(last.stats.waza || {})) waza[k] = (waza[k] || 0) + v;
  }
  for (const t of log.tones) {
    assert.ok(Number.isFinite(t.hz) && t.hz > 20 && t.hz < 20000, `音の高さ ${t.hz}`);
    assert.ok(Number.isFinite(t.at) && Number.isFinite(t.dur) && t.dur > 0 && Number.isFinite(t.vol) && t.vol >= 0, JSON.stringify(t));
  }
  assert.ok(log.sfx.capture > 20, `捕獲の音 ${log.sfx.capture}`);
  for (const k of ['go', 'capture', 'clear']) assert.ok(types.has(k), `イベント ${k} を通っていない`);
  assert.ok(log.songs.length > 12, '曲の切り替え');
  // ボットの閉じ方（杭を回って赤に触れる＝ごっつん／くるり、角）が「わざ」に数えられている。数の合計は捕獲の音（中身ありの捕獲）以下
  const sum = Object.values(waza).reduce((x, y) => x + y, 0);
  assert.ok(sum > 0 && sum <= log.sfx.capture, JSON.stringify({ waza, capture: log.sfx.capture }));
  assert.ok(Object.keys(waza).every((k) => ['cross', 'edge', 'corner', 'meet'].includes(k)), JSON.stringify(waza));
});
test('ばね草の着地の音は、2D・3D の着地（土ぼこり）と同じ時刻（1 フレーム以内）に鳴る', async () => {
  const { C } = await import('../shared/core/config.js');
  const { a, log } = fakeAudio();
  playEvents(a, { def: { theme: 'meadow' } }, [{ type: 'spring', id: 0, red: true }]);
  const land = log.tones.find((t) => t.wave === 'tri' && Math.abs(t.hz - 130.81) < 0.5);
  assert.ok(land, '着地の音（ド 130.8Hz の三角波）');
  const visual = Math.round(C.springSec * 60) / 60; // render2d・scene が跳ねの時計の dur をまたいだフレームで土ぼこりを出す時刻
  assert.ok(Math.abs((land.at - 0.005) - visual) < 1 / 60, `音 ${land.at - 0.005} と見た目 ${visual}`);
  const jump = log.tones.find((t) => t.wave === 'tri' && t.at < 0.05); assert.ok(jump, '踏み切りの音は 0 秒');
});
