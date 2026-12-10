// 破裂の白い光の形（自走 154 回目: 白い光が円で、ボイランの形と合わなかった）
import { test } from 'node:test';
import assert from 'node:assert/strict';

function rec(log, name) {
  const o = { width: 0, height: 0 };
  return new Proxy(o, { get(t, k) { if (k in t) return t[k]; if (k === 'getContext') return () => rec(log, name + '2d');
    return (...a) => { log.push([name, k, a]); }; }, set(t, k, v) { t[k] = v; log.push([name, 'set:' + k, v]); return true; } });
}

test('白い光は敵の形を別のキャンバスに描いて、その上だけを白く塗って重ねる（円は描かない）', async () => {
  const log = []; globalThis.document = { createElement: () => rec(log, 'off') };
  const { popFlash } = await import('../shared/render2d.js');
  const main = rec(log, 'main'); let drawn = null;
  popFlash(main, 100, 100, 60, { state: 'swell' }, 0, 0.8, (k, x, y, s) => { drawn = [x, y, s]; });
  assert.ok(drawn && drawn[2] === 60, '敵の描画をそのまま使う');
  assert.ok(log.some(([n, k, v]) => n === 'off2d' && k === 'set:globalCompositeOperation' && v === 'source-atop'), '形の上だけを白く');
  assert.equal(log.filter(([n, k]) => n === 'main' && k === 'drawImage').length, 2, '本体と淡い縁の 2 回重ねる');
  assert.ok(!log.some(([n, k]) => n === 'main' && k === 'arc'), '円は描かない');
  const before = log.length; popFlash(main, 0, 0, 60, {}, 0, 0, () => {}); assert.equal(log.length, before, '光が 0 のときは何もしない');
  delete globalThis.document;
});
