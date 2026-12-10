// 一人称の手首の袖（自走 153 回目: 手首の先が平らな円で切れて見えた）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makeNozzle } from '../shared/models3d.js';

test('袖は手と一緒に動き、手首（カフ）から手前へ太くなりながら伸びる', () => {
  const n = makeNozzle(), { hand, sleeve } = n.userData;
  assert.ok(sleeve && sleeve.parent === hand, '手のグループの中');
  n.updateMatrixWorld(true);
  const p = sleeve.geometry.attributes.position, v = new THREE.Vector3(); let near = null, far = null;
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const r = Math.hypot(v.x, v.z); const w = v.clone().applyMatrix4(sleeve.matrix);
    if (v.y > 0) far = { r, z: w.z, y: w.y }; else near = { r, z: w.z, y: w.y }; }
  assert.ok(far.z > near.z + 0.12, '手前（+z）へ伸びる'); assert.ok(far.r > near.r, '手前ほど太い'); assert.ok(far.y < near.y, '手前ほど少し下');
  assert.ok(Math.abs(near.z - 0.045) < 0.02, '手首のカフから始まる: ' + near.z);
});
