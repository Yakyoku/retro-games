import test from 'node:test';
import assert from 'node:assert/strict';
import { makeMaterials, buildBoss, buildEnemy, buildKnight } from '../play3d/models.js';
makeMaterials(null);
const count = (g) => { let n = 0, c = 0; g.traverse((o) => { if (o.isMesh) { n++; if (o.castShadow) c++; } }); return { n, c }; };

test('3D の部品は描画命令が増えすぎない（Quest 向け: 全場面 200 回以下の目安を保つ）', () => {
  const k = count(buildKnight());
  assert.ok(k.n <= 70, `騎士の部品 ${k.n}（鎧と服の両方を含む）`);
  for (const t of ['gravekeeper', 'witch', 'riverbeast', 'warden', 'flameknight', 'lord']) { const b = count(buildBoss(t)); assert.ok(b.n <= 30, `${t} の部品 ${b.n}`); }
});

test('騎士の鎧と服の切り替えはまとめた後も働く', () => {
  const g = buildKnight(), q = g.userData.parts;
  for (const l of [q.legF, q.legB, q.armF, q.armB]) { assert.ok(l.armor.length > 0 && l.cloth.length > 0); for (const m of [...l.armor, ...l.cloth]) assert.ok(m.parent, 'まとめた部品が木に入っている'); }
  assert.ok(q.armorTorso.length && q.clothTorso.length && q.armorHead.length && q.clothHead.length);
});
