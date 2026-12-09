// 3D の片付け（disposeTree）: 物体ごとの形・材質は解放し、共有の形・材質は残す（12/9: 面の作り直しで形が溜まり続けていた）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { disposeTree } from '../shared/models3d.js';

test('disposeTree は共有でない形・材質だけを解放する', () => {
  const freed = [];
  const watch = (r, n) => { r.addEventListener('dispose', () => freed.push(n)); return r; };
  const own = watch(new THREE.BoxGeometry(), 'own-geo'), shared = watch(new THREE.SphereGeometry(), 'shared-geo'); shared.userData.shared = true;
  const m1 = watch(new THREE.MeshBasicMaterial(), 'own-mat'), m2 = watch(new THREE.MeshBasicMaterial(), 'shared-mat'); m2.userData.shared = true;
  const g = new THREE.Group(); g.add(new THREE.Mesh(own, m1)); const sub = new THREE.Group(); sub.add(new THREE.Mesh(shared, m2)); g.add(sub);
  disposeTree(g);
  assert.deepEqual(freed.sort(), ['own-geo', 'own-mat']);
});
