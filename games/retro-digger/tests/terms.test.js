// 画面に出る言葉のゆれを防ぐ（12/9 用語の点検: 音の確認ページだけ「水晶の層・幽霊・トンネル・もり」と本編と違う言葉だった）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const FILES = ['shared/audio/events.js', 'shared/ui.js', 'shared/stages.js', 'shared/render2d.js', 'shared/minimap.js',
  'experiments/01-arcade-2d/app.js', 'experiments/02-underground-3d/app.js', 'index.html', 'gallery.html', 'sound-test.html', 'sound-test.js', 'progress.html'];
// 本編の言葉: 結晶の地層・通り抜け・坑道・ポンプ・残機
const BANNED = [[/水晶/, '結晶'], [/幽霊|お化け/, '通り抜け'], [/トンネル/, '坑道'], [/もり[がをの]/, 'ポンプ'], [/(土|結晶|火山)の層/, '〜の地層']];

test('画面に出る文字（コメントを除く）に、本編と違う呼び方が混ざっていない', () => {
  const bad = [];
  for (const f of FILES) {
    let src; try { src = readFileSync(new URL('../' + f, import.meta.url), 'utf8'); } catch { continue; }
    src.split('\n').forEach((line, i) => {
      const code = line.replace(/\/\/.*$/, '').replace(/<!--.*?-->/g, ''); // 行末のコメントは除く
      for (const [re, want] of BANNED) if (re.test(code)) bad.push(`${f}:${i + 1} ${code.trim().slice(0, 60)} → ${want}`);
    });
  }
  assert.deepEqual(bad, []);
});
