// コメントに飲み込まれたコードの点検（tools/comment-lint.mjs）: 改善 126 で見つけた実際の形を見つけ、ふつうのコメントは見逃す
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSwallowed } from '../tools/comment-lint.mjs';

test('行末の // の中のコードを見つけ、ふつうの日本語のコメント・文字列の中の // は見逃す', () => {
  const bad = [
    "const rl = makeRoll(); spikes.rotation.set(a, 0, 0); // 進む向きへ転がる o.userData.body.position.y = Math.sin(t * 6 + i) * 0.05;",
    "x.forEach((s) => { s.y = 1; // 上へ });",
    "if (a) b(); // c.d(e);",
    "f(); // const k = 2; g(k);",
  ];
  for (const l of bad) assert.equal(findSwallowed(l).length, 1, l);
  const good = [
    "const a = 1; // 速さ（単位/秒）",
    "const u = 'https://example.test/a'; b();",
    "x = y; /* a = b; */ c();",
    "// const a = 1; だけの行はコメントアウト（コードが前に無い）",
    "const k = 9; // k = 9 で 90° に約 0.3 秒",
    "o.rotation.y = t; // 向き（rotation.y が増える＝ローカル +x 側）",
  ];
  for (const l of good) assert.equal(findSwallowed(l).length, 0, l);
});
