// 音の計測: headless Chromium の OfflineAudioContext で、全曲と全効果音を音を出さずに書き出し、ピーク・RMS・クリップを測る。
// 使い方（作品フォルダで、dist をビルドしてから）: node tools/audio-measure.mjs [--write]
//   --write: 繰り返す曲の RMS をそろえる倍率を songs.js の SONG_TRIM に書き込む（目標は繰り返す曲の RMS の中央値、ピークは −1dBFS 以下に抑える）
// 結果は docs/audio-levels.json に保存する。耳で聞いた評価ではない（数値の確認だけ）。
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs');
const dist = join(here, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const browser = await chromium.launch();
const ctx = await browser.newContext();
await ctx.route('https://tg.test/**', (r) => {
  let f = join(dist, decodeURIComponent(new URL(r.request().url()).pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) return r.fulfill({ status: 404, body: '' });
  r.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream' } });
});
const page = await ctx.newPage();
await page.goto('https://tg.test/progress.html');
const res = await page.evaluate(async () => {
  const { Audio } = await import('/shared/audio/audio.js');
  const { SONGS } = await import('/shared/audio/songs.js');
  const songs = {};
  for (const [name, s] of Object.entries(SONGS)) songs[name] = { loop: s.loop, raw: await Audio.measureSong(name, { trim: false }), trimmed: await Audio.measureSong(name, { trim: true }) };
  const sfx = {};
  for (const n of ['move', 'ok', 'back', 'wrap', 'unwrap', 'capture', 'empty', 'plant', 'grow', 'power', 'powerEnd', 'hint', 'chest', 'gem', 'hit', 'bonusHit', 'warn']) sfx[n] = await Audio.measureSfx(n, n === 'capture' ? 8 : 3);
  return { songs, sfx };
});
await browser.close();

const loops = Object.entries(res.songs).filter(([, v]) => v.loop);
const rms = loops.map(([, v]) => v.raw.rmsDb).sort((a, b) => a - b);
const target = rms[Math.floor(rms.length / 2)];
const trim = {};
for (const [name, v] of loops) {
  let gainDb = target - v.raw.rmsDb;
  gainDb = Math.min(gainDb, -1 - v.raw.peakDb); // ピークが −1dBFS を超えないように
  trim[name] = +Math.pow(10, gainDb / 20).toFixed(3);
}
const out = { measured: new Date().toISOString(), method: 'OfflineAudioContext 44.1kHz モノラル・マスター音量 1・1 周分。RMS は無音を除いた区間', targetLoopRmsDb: target, suggestedTrim: trim, ...res };
writeFileSync(join(here, 'docs', 'audio-levels.json'), JSON.stringify(out, null, 2));
const row = (n, v) => `${n.padEnd(10)} peak ${String(v.peakDb).padStart(7)}dB  rms ${String(v.rmsDb).padStart(7)}dB  clip ${v.clip}`;
console.log('曲（音量合わせ前）'); for (const [n, v] of Object.entries(res.songs)) console.log(' ' + row(n, v.raw) + (v.loop ? `  → 倍率 ${trim[n]}` : ''));
console.log('曲（現在の倍率で）'); for (const [n, v] of Object.entries(res.songs)) console.log(' ' + row(n, v.trimmed));
console.log('効果音'); for (const [n, v] of Object.entries(res.sfx)) console.log(' ' + row(n, v));
if (process.argv.includes('--write')) {
  const p = join(here, 'shared', 'audio', 'songs.js');
  const s = readFileSync(p, 'utf8').replace(/export const SONG_TRIM = \{[^}]*\};/, `export const SONG_TRIM = ${JSON.stringify(trim).replace(/"/g, '').replace(/,/g, ', ').replace(/:/g, ': ')};`);
  writeFileSync(p, s);
  console.log('songs.js の SONG_TRIM を更新しました');
}
