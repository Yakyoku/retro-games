// VR の板の文字の折り返し（shared/ui/textfit.js）。字の幅は 1 字 = 字の大きさ の偽の canvas で測る
import test from 'node:test';
import assert from 'node:assert/strict';
import { segs, fitLine } from '../shared/ui/textfit.js';

const fake = () => ({ font: '', measureText(t) { return { width: [...t].length * +/([\d.]+)px/.exec(this.font)[1] }; } });
const plain = (s) => segs(s).map((p) => p.t).join('');

test('短い行はそのまま、少し長い行は下限まで縮める', () => {
  assert.deepEqual(fitLine(fake(), 'あいう', 904, 32, 30), [{ s: 'あいう', size: 32 }]);
  const r = fitLine(fake(), 'あ'.repeat(29), 904, 32, 30); // 928px → 31px
  assert.equal(r.length, 1); assert.ok(r[0].size >= 30 && r[0].size * 29 <= 904);
});

test('長い行は 2 行に分け、読みがなのかたまりを割らず、両方が幅に入る', () => {
  const s = '[左|ひだり]スティックで[赤|あか]、[右|みぎ]スティックで[青|あお]を[動|うご]かす（[頭|あたま]の[向|む]きは[関係|かんけい]なし。[奥|おく]へ[倒|たお]すと[庭|にわ]の[奥|おく]へ）';
  const r = fitLine(fake(), s, 904, 32, 30);
  assert.equal(r.length, 2);
  assert.equal(r.map((q) => q.s).join(''), s);
  for (const q of r) { assert.equal(q.size, 32); assert.ok(plain(q.s).length * 32 <= 904); assert.ok(!/\[[^\]]*$/.test(q.s) && !/^[^[]*\]/.test(q.s)); }
  assert.ok(!/（$/.test(r[0].s) && !/^[）、。]/.test(r[1].s), r.map((q) => q.s).join(' / '));
});

test('言葉の途中（あつま／れ）ではなく、句読点・かっこの後で分ける', () => {
  const s = 'のこり3[匹|びき]になると、キノコの[子|こ]が「あつまれ〜」と1か[所|しょ]に[集|あつ]まる。まとめて[囲|かこ]もう';
  const r = fitLine(fake(), s, 904, 32, 30);
  assert.equal(r.length, 2);
  assert.match(r[0].s, /[、。」）]$/, r.map((q) => q.s).join(' / ')); // 両方が入る句読点の後は無いので、かっこの後
});

test('分けられない 1 語だけの行は縮めて返す', () => {
  const r = fitLine(fake(), '[超長|ちょうなが]'.repeat(1) + 'ー'.repeat(40), 904, 32, 30);
  assert.ok(r.every((q) => plain(q.s).length * q.size <= 904 + 1));
});
