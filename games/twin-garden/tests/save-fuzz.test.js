// 保存データの壊れ方に強いか（でたらめな値・型違い・壊れた JSON・保存できない端末）。どんな入力でも起動を止めず、範囲内の値に直すこと
import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitize, defaults, Store } from '../shared/ui/save.js';
import { makeRng } from '../shared/core/rng.js';

const r = makeRng(20261208);
const pick = (a) => a[Math.floor(r.next() * a.length)];
function junk(depth = 0) {
  const k = Math.floor(r.next() * 11);
  if (depth > 2 && k > 7) return null;
  switch (k) {
    case 0: return null;
    case 1: return pick([NaN, Infinity, -Infinity, -1, 0, 0.5, 1, 2, 3, 99, 1e12, -1e12]);
    case 2: return pick(['', 'x', 'normal', 'hard', 'on', 'max', 'table', 'KeyW', '<script>', '__proto__']);
    case 3: return r.next() < 0.5;
    case 4: return [junk(depth + 1), junk(depth + 1)];
    case 5: return undefined;
    default: { const o = {}; for (let i = 0; i < 3; i++) o[pick(['1', '12', '99', 'a', 'easy', 'normal', 'master', 'keys', 'rUp', 'constructor'])] = junk(depth + 1); return o; }
  }
}
function randomSave() {
  const d = defaults(), o = JSON.parse(JSON.stringify(d));
  const mut = (obj) => { for (const k of Object.keys(obj)) if (r.next() < 0.5) obj[k] = junk(); else if (obj[k] && typeof obj[k] === 'object') mut(obj[k]); };
  mut(o);
  if (r.next() < 0.2) return junk();
  return o;
}
function valid(s) {
  const d = defaults();
  assert.deepEqual(Object.keys(s).sort(), Object.keys(d).sort());
  for (const [k, v] of Object.entries(d.settings)) {
    if (k === 'keys') { assert.ok(s.settings.keys === null || typeof s.settings.keys === 'object'); continue; }
    assert.equal(typeof s.settings[k], typeof v, `settings.${k} の型`);
    if (typeof v === 'number') assert.ok(Number.isFinite(s.settings[k]), `settings.${k} が有限`);
  }
  for (const k of ['master', 'bgm', 'sfx', 'ambient']) assert.ok(s.settings[k] >= 0 && s.settings[k] <= 1);
  for (const k of ['easy', 'normal', 'hard']) { assert.ok(Number.isInteger(s.high[k]) && s.high[k] >= 0); assert.ok(Number.isInteger(s.reached[k]) && s.reached[k] >= 1 && s.reached[k] <= 12); }
  assert.ok(Number.isInteger(s.lessonsDone) && s.lessonsDone >= 0 && s.lessonsDone <= 4);
  for (const v of Object.values(s.stars)) assert.ok(Number.isInteger(v) && v >= 0 && v <= 3);
  for (const v of Object.values(s.practice)) assert.ok(Number.isInteger(v) && v >= 0);
  assert.equal(Object.getPrototypeOf(s.practice), Object.prototype, 'プロトタイプが書き換わらない');
}

test('保存データ: でたらめな 3000 通りでも例外を出さず、型と範囲がそろい、もう一度直しても変わらない', () => {
  for (let i = 0; i < 3000; i++) {
    const raw = randomSave();
    let s;
    assert.doesNotThrow(() => { s = sanitize(raw); }, `入力 ${i}: ${JSON.stringify(raw)?.slice(0, 200)}`);
    valid(s);
    assert.deepEqual(sanitize(JSON.parse(JSON.stringify(s))), s, `入力 ${i} で直した結果が保存→読み込みで変わる`);
  }
});

test('保存データ: 壊れた JSON・保存できない端末でも起動を続ける', () => {
  const mem = {};
  globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
  mem.a = '{"v":1,"settings":{"master":0.3'; // 途中で切れた
  const s1 = new Store('a'); assert.ok(s1.notice); valid(s1.data); assert.equal(s1.data.settings.master, defaults().settings.master);
  mem.b = JSON.stringify({ settings: { master: 0.3, mirror: true }, reached: { normal: 7 } });
  const s2 = new Store('b'); assert.equal(s2.data.settings.master, 0.3); assert.equal(s2.data.settings.mirror, true); assert.equal(s2.data.reached.normal, 7);
  globalThis.localStorage = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); } };
  const s3 = new Store('c'); valid(s3.data); assert.equal(s3.save(), false); assert.ok(s3.notice);
  delete globalThis.localStorage;
});
