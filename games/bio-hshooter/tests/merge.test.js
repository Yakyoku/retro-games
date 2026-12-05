// 自走 78: 動かない部品をまとめた形（mergeStatic / mergeGeos）で、鏡に映した部品の三角形が裏返っていないこと、描画の数が減っていること
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildPlayer } from '../shared/render/models.js';

test('自機: まとめた形の三角形の向きが法線と合う（鏡の部品も裏返らない）', () => {
  const body = buildPlayer().obj.children[0];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), v = new THREE.Vector3();
  let meshes = 0;
  for (const m of body.children) {
    if (!m.isMesh) continue; meshes++;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, P = g.attributes.position, N = g.attributes.normal;
    let bad = 0, all = 0;
    for (let i = 0; i + 2 < P.count; i += 3) {
      a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1); c.fromBufferAttribute(P, i + 2);
      n.subVectors(b, a).cross(c.sub(a)); if (n.lengthSq() < 1e-14) continue;
      v.fromBufferAttribute(N, i); all++; if (n.dot(v) <= 0) bad++;
    }
    assert.ok(bad <= all * 0.01, `${m.material.type} の三角形 ${bad}/${all} が裏返っている`);
  }
  assert.ok(meshes <= 12, `自機の胴の部品が ${meshes} 個（まとめる前は 20 個）`);
});
