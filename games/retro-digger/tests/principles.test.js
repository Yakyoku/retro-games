import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import * as R from '../shared/rules.js';

test('12 原則の点検表の関数がすべて実在し、描画のどこかで使われている', () => {
  const md = readFileSync(new URL('../ANIM_PRINCIPLES.md', import.meta.url), 'utf8');
  const rows = md.split('\n').filter((l) => /^\| [0-9]+ /.test(l));
  assert.equal(rows.length, 12, '12 原則');
  const names = new Set([...md.matchAll(/\b([a-z][A-Za-z0-9]+[A-Z][A-Za-z0-9]*|blendTo)\b/g)].map((m) => m[1]));
  const src = ['render2d', 'sprites2d', 'render3d', 'models3d'].map((f) => readFileSync(new URL(`../shared/${f}.js`, import.meta.url), 'utf8')).join('\n')
    + readFileSync(new URL('../experiments/02-underground-3d/app.js', import.meta.url), 'utf8') + readFileSync(new URL('../shared/game2d.js', import.meta.url), 'utf8') + readFileSync(new URL('../shared/game3d.js', import.meta.url), 'utf8');
  assert.ok(names.size > 30, String(names.size));
  for (const n of names) {
    assert.equal(typeof R[n], 'function', n + ' が rules.js に無い');
    assert.ok(new RegExp('\\b' + n + '\\(').test(src), n + ' が描画で使われていない');
  }
  for (const r of rows) assert.equal(r.split('|').length, 7, r);
});
