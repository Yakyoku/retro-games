// タイトルのアカネとソラの顔（改善 197）: 目が 2 つ・まばたき・動きを減らす設定で全部止まる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TITLE_FACE } from '../shared/ui/dom-ui.js';

test('タイトルの顔は目 2 つ・ほっぺ・口がある', () => {
  assert.equal((TITLE_FACE.match(/class="eye"/g) || []).length, 2);
  assert.match(TITLE_FACE, /#ff9aa8/);
  assert.match(TITLE_FACE, /<path /);
});

test('動きを減らす設定では、タイトルの 2 人の動きとまばたきを全部止める（.dot.b の詳細度にも勝つ）', () => {
  const css = fs.readFileSync(new URL('../shared/ui/style.css', import.meta.url), 'utf8');
  const rm = css.match(/@media \(prefers-reduced-motion: reduce\) \{([^}]*)\}/);
  assert.ok(rm, '動きを減らす設定の決まりがない');
  for (const sel of ['.logo .dot', '.logo .dot.b', '.logo .dot .eye', '.logo .dot.b .eye']) assert.ok(rm[1].split('{')[0].split(',').map((s) => s.trim()).includes(sel), sel + ' が止まらない');
  for (const m of css.matchAll(/^(\.logo [^{]+)\{[^}]*animation:/gm)) {
    for (const sel of m[1].split(',').map((s) => s.trim())) assert.ok(rm[1].includes(sel), sel + ' の動きが動きを減らす設定で止まらない');
  }
});
