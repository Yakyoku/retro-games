// 鉄骨レスキュー — 全曲・全効果音を headless Chromium の OfflineAudioContext で書き出し、ピーク・RMS・音割れ・頭の無音を測る。
// 使い方（リポジトリのルートで先にビルド）: node games/retro-climber/tools/sound-levels.mjs → progress/sound-levels.json
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(here, 'dist');
const require = createRequire(import.meta.url);
const pw = require(existsSync('/opt/node-tools/node_modules/playwright') ? '/opt/node-tools/node_modules/playwright' : 'playwright');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json' };
const O = 'https://retro-climber.test';
const b = await pw.chromium.launch(); const page = await b.newPage();
await page.route(O + '/**', (r) => { let p = new URL(r.request().url()).pathname; if (p.endsWith('/')) p += 'index.html'; const f = join(dist, p); if (!existsSync(f) || statSync(f).isDirectory()) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, contentType: TYPES[extname(f)] || 'application/octet-stream', body: readFileSync(f) }); });
await page.goto(O + '/build-info.json');
const res = await page.evaluate(async () => {
  const { GameAudio } = await import('/shared/audio/audio.js');
  const { SONGS } = await import('/shared/audio/songs.js');
  const { SFX } = await import('/shared/audio/sfx.js');
  const out = [];
  for (const n of Object.keys(SONGS)) { const raw = await GameAudio.renderOffline('music', n); const lim = await GameAudio.renderOffline('music', n, { limiter: true }); out.push({ ...raw, peakLimDb: lim.peakDb, clippedLim: lim.clipped }); }
  for (const n of Object.keys(SFX)) { const raw = await GameAudio.renderOffline('sfx', n); const lim = await GameAudio.renderOffline('sfx', n, { limiter: true }); out.push({ ...raw, peakLimDb: lim.peakDb, clippedLim: lim.clipped }); }
  const mix = [];
  for (const [song, jingle, target] of [['stage', null, 'jump'], ['stage', null, 'jumpOver'], ['stage', null, 'device'], ['hammer', null, 'smash'], ['stage', null, 'ventWarn'], ['stage', 'miss', 'jump'], ['stage', null, 'timeWarn'], ['summit', null, 'jump'], ['conveyor', null, 'ventWarn']]) mix.push(await GameAudio.renderMix({ song: song, jingle, target }));
  const seams = []; for (const n of Object.keys(SONGS)) seams.push(await GameAudio.renderSeam(n));
  return { out, mix, seams };
});
await b.close();
writeFileSync(join(here, 'progress', 'sound-levels.json'), JSON.stringify({ at: new Date().toISOString(), note: '既定の音量（全体 8・曲 7・効果音 9）。raw はリミッター前、Lim はリミッター後。mix は背景（曲＋樽・木箱・足音）の中での目立ち方（その音のエネルギー÷背景、dB）', items: res.out, mix: res.mix, seams: res.seams }, null, 1));
for (const q of res.seams) console.log('seam', JSON.stringify(q));
for (const m of res.mix) console.log('mix', m.song.padEnd(8), m.target.padEnd(10), m.ratioDb, 'dB');
for (const r of res.out) console.log(r.kind.padEnd(5), r.name.padEnd(14), 'peak', String(r.peakDb).padStart(6), 'rms', String(r.rmsDb).padStart(6), 'clip', r.clipped, '/', r.clippedLim, 'lead', r.leadMs);
