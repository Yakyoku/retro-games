// 手応えの抜けの点検: 共通コアが出すイベント（emit('…')）ごとに、2D・3D の画面と音のどれが反応するかを
// ソースの文字列から数え、「画面にも音にも出ない」「2D にあって 3D にない（逆も）」を見つける。
// 状態（g.phase や杭の光り方など）から描くので、イベントでは反応しないものは理由つきで除く。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(here, p), 'utf8');
const core = readdirSync(join(here, 'shared/core')).filter((f) => f.endsWith('.js')).map((f) => read('shared/core/' + f)).join('\n');
const events = [...new Set([...core.matchAll(/emit\('([a-zA-Z]+)'/g)].map((m) => m[1]))].sort();
const r2 = read('experiments/01-2d/render2d.js'), r3 = read('experiments/02-vr/scene.js'), au = read('shared/audio/audio.js');
const ui = read('shared/ui/dom-ui.js') + read('experiments/02-vr/vrui.js');
// 画面はイベントでなく状態から描くもの（理由）
const VIEW_BY_STATE = {
  wrap: '掛かった杭が光る（rope.anchors）', unwrap: '杭の光が消える', go: '始まりの帯が消える（phase）', stage: '面の帯（phase intro）',
  bonusStart: 'ボーナスの帯（phase bonusIntro）', grow: '植物の芽が伸びる（plant.grow）', unfreeze: '3D は氷の飾りが消える（freezeT）', danger: '自機のこわがりの顔（敵との距離から描く）', aim: '予告の形・金色の輪・×N（closePreview と previewCatch から毎フレーム描く）',
};
const AUDIO_NOT_NEEDED = { gemsOut: '宝箱の音（chest）と同時に出る' };
const has = (src, e) => src.includes(`'${e}'`);

test('共通コアのイベントは、画面（2D と 3D の両方）か音のどちらかで必ず反応する', () => {
  assert.ok(events.length >= 20, `イベントの数がおかしい: ${events.length}`);
  const miss = [];
  for (const e of events) {
    const v2 = has(r2, e) || has(ui, e) || VIEW_BY_STATE[e], v3 = has(r3, e) || has(ui, e) || VIEW_BY_STATE[e], a = au.includes(`case '${e}'`) || AUDIO_NOT_NEEDED[e];
    if (!v2 && !a) miss.push(`${e}: 2D で画面にも音にも出ない`);
    if (!v3 && !a) miss.push(`${e}: 3D で画面にも音にも出ない`);
    if (has(r2, e) !== has(r3, e) && !VIEW_BY_STATE[e]) miss.push(`${e}: 2D と 3D の片方でしか画面に出ない（2D ${has(r2, e)}・3D ${has(r3, e)}）`);
  }
  assert.deepEqual(miss, []);
});
