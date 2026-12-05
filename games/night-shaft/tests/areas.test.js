import test from 'node:test';
import assert from 'node:assert';
import { AREAS, areaOf, bandOf } from '../shared/art/areas.js';

test('内装の区画: 3 棟とも 10 階ごとに別の区画で、家具の表を持つ', () => {
  assert.deepStrictEqual([30, 21, 20, 11, 10, 1].map(bandOf), [0, 0, 1, 1, 2, 2]);
  const known = new Set(['desk', 'cabinet', 'plant', 'shelf', 'cooler', 'board', 'art', 'blinds', 'clock', 'printer', 'rack', 'bench', 'glass', 'screen', 'tank', 'sign', 'locker', 'monitors', 'equip', 'crates', 'fence', 'cam', 'beacon', 'window']);
  for (const th of ['office', 'lab', 'security']) {
    const ids = [27, 15, 5].map((f) => areaOf(th, f).id);
    assert.strictEqual(new Set(ids).size, 3, th);
    for (const a of AREAS[th]) for (const k of Object.keys(a.bag)) assert.ok(known.has(k), `${th}/${a.id}/${k}`);
  }
  assert.strictEqual(areaOf('training', 1), null);
});
