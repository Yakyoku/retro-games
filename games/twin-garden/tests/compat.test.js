// iPad の Safari（WebKit）で動かない・効かない書き方がないか（tools/compat-audit.mjs、目標 Safari 16）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audit } from '../tools/compat-audit.mjs';

test('Safari 16 で接頭辞の要る CSS・無い JS を、予備や確かめなしで使っていない', () => {
  const r = audit();
  assert.ok(r.files > 30, `点検したファイル ${r.files}`);
  assert.deepEqual(r.issues.map((x) => `${x.file}:${x.line} ${x.what}`), []);
});

// 音を開ける（AudioContext の resume）は「利用者の操作」の中でしか効かない。指では pointerdown は数えられず、
// pointerup・touchend・click が数えられる（HTML の activation-triggering input event）。iOS で電話などに止められたあとも指で戻せるように
test('2D・VR とも、指を離したとき（pointerup か touchend）にも音を開ける', async () => {
  const { readFileSync } = await import('node:fs');
  for (const f of ['experiments/01-2d/main.js', 'experiments/02-vr/main.js']) {
    const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    const line = src.split('\n').find((l) => /unlock/.test(l) && /addEventListener/.test(l)) || '';
    assert.ok(/'pointerup'|'touchend'/.test(line), `${f}: ${line.trim()}`);
    assert.ok(/'keydown'/.test(line), `${f}: キーでも開ける`);
  }
});
