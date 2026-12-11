// 遊び方・練習・面の説明に書いた数字が、共通コアの設定（config.js の C）と食い違わない
// （設定だけ変えて説明を書き直し忘れると、子どもに違うことを教えてしまう）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { C, BOARD } from '../shared/core/config.js';

const plain = (s) => s.replace(/\[([^|\]]+)\|[^\]]*\]/g, '$1');
const src = ['shared/ui/menus.js', 'shared/core/stages.js', 'shared/ui/dom-ui.js', 'experiments/02-vr/vrui.js', 'shared/ui/banner-lines.js', 'shared/app.js', 'experiments/01-2d/render2d.js', 'experiments/02-vr/scene.js']
  .map((f) => plain(readFileSync(new URL('../' + f, import.meta.url), 'utf8'))).join('\n');

// [説明の中の言い回し（数字を取り出す）, 設定の値, 名前]
const RULES = [
  [/(\d+)(?:で|まで[貯た]めると)\s?(?:8秒)?\s?(?:間)?むてき|(\d+)で\s?むてき|(\d+)(?:まで貯めると|で)\d+秒/g, C.energyMax, 'むてきになるエネルギー energyMax'],
  [/(?:で|と)(\d+)秒(?:間)?\s?(?:無敵|むてき)/g, C.powerSec, 'むてきの秒 powerSec'],
  [/(\d+)秒(?:以内|いない)に続けて捕まえる/g, C.chainSec, 'れんさの秒 chainSec'],
  [/(\d+)れんさまで/g, C.chainMax, 'れんさの上限 chainMax'],
  [/敵が(\d+)秒止まる/g, C.freezeSec, '月光花で止まる秒 freezeSec'],
  [/(\d+)秒で芽/g, C.plantSproutSec, '芽が出る秒 plantSproutSec'],
  [/(\d+)秒で育ち/g, C.plantMatureSec, '育つ秒 plantMatureSec'],
  [/のこり(\d+)匹になると/g, C.huddleLeft, 'なかまよびの数 huddleLeft'],
  [/盤の(\d+)%以下/g, Math.round(C.treasureMaxArea / BOARD.area * 100), '宝箱が見つかる大きさ treasureMaxArea'],
  [/(?:出てきた|飛び出した)(\d+)つ/g, C.gemCount, '宝の数 gemCount'],
];

// 画面に浮かぶ文字（ひらがな）は数字を書かずに C から作る
const POP_LITERALS = [/'\d+びょう'/, /'あと \d+びょう/, /'\d+\[秒\|びょう\]いない/];

test('浮かぶ文字・わざの案内に秒を書き写さない', () => {
  for (const f of ['shared/app.js', 'experiments/01-2d/render2d.js', 'experiments/02-vr/scene.js']) {
    const s = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    for (const re of POP_LITERALS) assert.doesNotMatch(s, re, `${f} に ${re} の書き写し`);
  }
});

test('説明の数字が設定と同じ', () => {
  let seen = 0;
  for (const [re, want, name] of RULES) {
    for (const m of src.matchAll(re)) {
      const v = Number(m.slice(1).find((x) => x !== undefined));
      seen++;
      assert.equal(v, want, `${name}: 説明「${m[0]}」は ${v}、設定は ${want}`);
    }
  }
  assert.ok(seen >= 11, `説明の中の数字を ${seen} か所しか見つけられない（言い回しが変わった？）`);
});

test('HUD のエネルギーの印と字は設定から作る（150・100 を書き写さない）', () => {
  for (const f of ['shared/ui/dom-ui.js', 'experiments/02-vr/vrui.js']) {
    const s = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.doesNotMatch(s, /100\s*\/\s*150/, `${f} に 100 / 150 を書き写している`);
  }
});
