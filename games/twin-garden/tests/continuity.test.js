// 動きのつなぎ目の総当たり（tools/continuity-audit.mjs と同じ表）: どの形も 1 フレームで上限を超えて飛ばない
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audit, check, LIMITS } from '../tools/continuity-audit.mjs';
import { personaPose, PERSONA } from '../shared/anim/persona.js';
import { makeGait, advanceGait } from '../shared/anim/gait.js';

test('つなぎ目の総当たり: 全部の形が上限以内', () => {
  const rows = audit();
  assert.ok(Object.keys(rows).length >= 14);
  assert.deepEqual(check(rows), []);
  // 上限を厳しくすると見つかる（点検が働いている）
  assert.ok(check(rows, { ...LIMITS, scale: 0.05 }).length > 0);
});
test('アカネの着地のつぶれは 1 跳ねに 2 フレーム以上（1 フレームだけ光るように見えない）', () => {
  const st = makeGait(); let x = 0; advanceGait(st, 0, 0, PERSONA.round);
  const sq = []; for (let i = 0; i < 120; i++) { x += 5 / 60; sq.push(personaPose('round', advanceGait(st, x, 0, PERSONA.round), 0.14).sy < 0.97); }
  const runs = []; let n = 0; for (const v of sq) { if (v) n++; else if (n) { runs.push(n); n = 0; } }
  assert.ok(runs.length >= 10 && runs.slice(1).every((r) => r >= 2), `つぶれの続くフレーム ${runs}`);
});
