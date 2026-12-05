// VR の射撃練習（初回だけ自動。タイトルの「射撃練習」からいつでも）。訓練棟の最初の階に、
//   1) 高さの違う 3 枚の的（立って・しゃがんで・見上げて撃つ）
//   2) 照明の真下に立つベニヤの人形 → 照明を撃って落とす
// を置く。遊びの中身（弾・照明が落ちる）は本編と同じゲームの処理を使い、的と人形だけがこの層の見た目と当たり判定。
import * as THREE from 'three';
import { level, CAR_W, W } from '../../shared/core/const.js';

const targetTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const R = [[124, '#f4efe2'], [100, '#c4313d'], [76, '#f4efe2'], [52, '#c4313d'], [28, '#f4efe2'], [12, '#c4313d']];
  for (const [r, col] of R) { g.fillStyle = col; g.beginPath(); g.arc(128, 128, r, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 3; g.beginPath(); g.arc(128, 128, 124, 0, 7); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();

export class Range {
  // game: 練習用のゲーム（訓練棟・敵なし）
  constructor(scene, game) {
    this.scene = scene; this.game = game; this.group = new THREE.Group(); scene.add(this.group);
    const p = game.player; const f = game.playerFloor; const L = level(f); this.L = L;
    const dir = 1; // 正面（+x）
    // 立ち位置: 最初の照明より手前にある昇降路（穴）を越えた所。的と人形の間に穴が来ないようにする
    const lightsOn = game.byFloor[f].lights.filter((l) => l.state === 'on').sort((a, b) => a.x - b.x);
    const pits = game.cars.filter((c) => f >= c.lo - 1 && f <= c.hi).map((c) => [c.x - CAR_W / 2, c.x + CAR_W / 2]);
    let sx = p.x;
    for (let k = 0; k < 4; k++) { const ahead = lightsOn.find((l) => l.x > sx + 4.6); const lim = ahead ? ahead.x : W; for (const [a, b] of pits) if (b > sx - 0.3 && a < lim) sx = Math.max(sx, b + 0.6); }
    this.startX = sx;
    this.light = lightsOn.find((l) => l.x > sx + 4.6 && !pits.some(([a, b]) => l.x > a - 0.5 && l.x < b + 0.5)) || null;
    // 的: 立ち位置の先に 3 枚（高さと奥行きを変える）
    const tx0 = sx + dir * 2.2;
    const spots = [[tx0, 1.55, -0.6, '立って'], [tx0 + dir * 0.9, 0.75, 0.35, 'しゃがんで'], [tx0 + dir * 1.8, 2.05, -0.2, '見上げて']];
    this.targets = spots.map(([x, h, z, how], i) => {
      const g = new THREE.Group(); g.position.set(x, L + h, z);
      const face = new THREE.Mesh(new THREE.CircleGeometry(0.22, 40), new THREE.MeshBasicMaterial({ map: targetTex }));
      face.rotation.y = -Math.PI / 2 * dir; g.add(face);
      const back = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.03, 40), new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.8 }));
      back.rotation.z = Math.PI / 2; back.position.x = dir * 0.018; g.add(back);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, h, 0.04), new THREE.MeshStandardMaterial({ color: 0x3a3226, roughness: 0.9 }));
      post.position.set(dir * 0.04, -h / 2, 0); g.add(post);
      this.group.add(g);
      return { g, face, x, y: L + h, z, r: 0.22, hit: false, t: 0, how, i };
    });
    // 人形（照明の真下）
    this.dummy = null;
    if (this.light) {
      const d = new THREE.Group(); d.position.set(this.light.x, L, 0);
      const ply = new THREE.MeshStandardMaterial({ color: 0xc9a46a, roughness: 0.85 });
      const paint = new THREE.MeshStandardMaterial({ color: 0x2a3550, roughness: 0.7 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.05, 0.46), paint); body.position.y = 0.95 + 0.0; d.add(body);
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.06, 24), ply); head.rotation.z = Math.PI / 2; head.position.y = 1.62; d.add(head);
      const legs = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.45, 0.36), ply); legs.position.y = 0.22; d.add(legs);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.04, 0.5), new THREE.MeshStandardMaterial({ color: 0x3a3226 })); base.position.y = 0.02; d.add(base);
      this.group.add(d); this.dummy = { g: d, down: false, t: 0 };
    }
    this.done = false; this.doneT = 0;
  }
  get hits() { return this.targets.filter((t) => t.hit).length; }
  get stage() { return this.hits < this.targets.length ? 1 : this.dummy && !this.dummy.down ? 2 : 3; }
  message() {
    if (this.stage === 1) { const nx = this.targets.find((t) => !t.hit); return `射撃練習：的を撃とう ${this.hits}/${this.targets.length}（次は${nx.how}）`; }
    if (this.stage === 2) return '照明を撃って、真下の人形に落とそう（照明落とし）';
    return '練習完了！ 本番へ';
  }
  // 弾の線分との当たり（app.js の updateProjectiles から）。当たれば距離を返す
  hitTest(seg, from, len, hitP) {
    let best = null;
    for (const t of this.targets) {
      if (t.hit) continue;
      const sph = new THREE.Sphere(new THREE.Vector3(t.x, t.y, t.z), t.r);
      if (seg.intersectSphere(sph, hitP)) { const d = hitP.distanceTo(from); if (d <= len && (!best || d < best.d)) best = { d, t }; }
    }
    return best;
  }
  hit(t) { t.hit = true; t.t = 0; }
  lightCrash(x) { if (this.dummy && !this.dummy.down && Math.abs(x - this.dummy.g.position.x) < 1.2) { this.dummy.down = true; this.dummy.t = 0; return true; } return false; }
  update(dt) {
    for (const t of this.targets) if (t.hit && t.t < 1) { t.t = Math.min(1, t.t + dt * 2.5); t.g.rotation.z = -t.t * Math.PI / 2; t.face.material.color.setScalar(1 - t.t * 0.5); }
    if (this.dummy && this.dummy.down && this.dummy.t < 1) { this.dummy.t = Math.min(1, this.dummy.t + dt * 2.2); const u = this.dummy.t; this.dummy.g.rotation.z = -(u * u) * Math.PI / 2 * 0.95; }
    if (this.stage === 3 && !this.done) this.done = true;
    if (this.done) this.doneT += dt;
  }
  dispose() { this.scene.remove(this.group); this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
}
