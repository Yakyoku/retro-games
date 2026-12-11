// メニューに出す文（見出し・説明・行・項目・値・ひとこと・下の操作の案内）を、2D／VR・道具（なし・キー・パッド・指）・
// 状態（はじめて・キーの受付中・使えないキー・VR の中）の組み合わせで全部組み立て、読みのない漢字が残らないかを見る。
// ruby-audit（ブラウザー）は道具を使う前の画面だけなので、道具で変わる文（改善 187〜189）をここで押さえる
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMenu } from '../shared/ui/menus.js';
import { menuKeysHint } from '../shared/ui/dom-ui.js';
import { defaults } from '../shared/ui/save.js';
import { DEFAULT_KEYS } from '../shared/ui/input.js';

const KANJI = /[一-鿿]/;
const bare = (s) => String(s).replace(/\[[^|\]]+\|[^\]]+\]/g, '');
const IDS = ['title', 'difficulty', 'practice', 'settings', 'keys', 'records', 'howto', 'pause', 'gameover', 'result'];
const DEVS = [null, 'key', 'pad', 'touch'];
const PAD = { ok: 'A', back: 'B' };

function makeApp(variant, dev, o = {}) {
  const data = defaults();
  if (o.played) { data.lessonsDone = 2; }
  return {
    store: { data, notice: o.notice || '' }, variant, xrSupported: true, inXR: !!o.inXR, xrNote: '',
    input: { keys: { ...DEFAULT_KEYS, ...(o.keys || {}) }, lastDevice: dev, faceBlue: !!o.faceBlue },
    capturing: o.capturing || null, captureBad: !!o.captureBad, settingsBack: 'title',
    nextLesson: null, lastStart: { difficulty: 'normal', mode: 'arcade', stage: 0 }, lastResultTitle: '',
    resultLines: () => ['[得点|とくてん] 1200'],
  };
}

function texts(def, dev) {
  const out = [def.title, def.sub, def.note, ...(def.lines || [])];
  for (const it of def.items || []) {
    out.push(it.label, it.desc);
    if (typeof it.value === 'function') out.push(it.value());
  }
  out.push(menuKeysHint(dev, PAD, (def.items || []).some((it) => it.adj), (def.items || []).some((it) => it.kind === 'slider')));
  return out.filter((t) => t != null && t !== '');
}

const CASES = [
  {}, { played: true }, { inXR: true }, { faceBlue: true },
  { capturing: 'rUp' }, { capturing: 'rUp', captureBad: true }, { keys: { rUp: 'KeyI', rLeft: 'KeyJ', rDown: 'KeyK', rRight: 'KeyL' } },
];

test('メニューの文: 2D／VR × 道具 4 通り × 状態 7 通りで、読みのない漢字が 0', () => {
  const bad = new Set(); let n = 0;
  for (const variant of ['2d', 'vr']) for (const dev of DEVS) for (const o of CASES) for (const id of IDS) {
    const def = buildMenu(makeApp(variant, dev, o), id);
    assert.ok(def, `${variant} ${id}`);
    for (const t of texts(def, dev)) { n++; if (KANJI.test(bare(t))) bad.add(`${variant}/${dev}/${id}: ${t}`); }
  }
  assert.ok(n > 2000, `文の数が少なすぎる（${n}）`);
  assert.deepEqual([...bad], []);
});

test('点検そのもの: 読みのない漢字を見つけられる', () => {
  assert.ok(KANJI.test(bare('[項目|こうもく]を選ぶ')));
  assert.ok(!KANJI.test(bare('[項目|こうもく]を[選|えら]ぶ')));
});
