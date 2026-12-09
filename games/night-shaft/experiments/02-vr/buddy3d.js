// 相棒ドローン BIT（VR 版）。2D と同じ役目: 頭の少し横に浮かび、残りの書類（無ければ出口）の方向を目で示す。
// 同じ階の敵が構えたら目が赤くなって揺れ、書類を取るとくるっと一回転。扉の中では一緒に隠れる。
import { BUDDY_K } from '../../shared/art/buddy.js';
import * as THREE from 'three';

export class Buddy3D {
  constructor() {
    const g = this.root = new THREE.Group();
    const shell = new THREE.MeshStandardMaterial({ color: 0xd7dde6, roughness: 0.35, metalness: 0.25 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.6 });
    const band = new THREE.MeshStandardMaterial({ color: 0xff9b3a, roughness: 0.5, emissive: 0x401a00 });
    this.body = new THREE.Group(); g.add(this.body);
    this.body.add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 24, 16), shell));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.009, 8, 32), band); ring.rotation.x = Math.PI / 2; ring.position.y = -0.02; this.body.add(ring);
    // レンズ（向いている方向が前）
    this.lensRim = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.02, 20), dark); this.lensRim.rotation.z = Math.PI / 2; this.lensRim.position.x = 0.066; this.body.add(this.lensRim);
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0x7fe0ff });
    this.eye = new THREE.Mesh(new THREE.SphereGeometry(0.019, 14, 10), this.eyeMat); this.eye.position.x = 0.078; this.body.add(this.eye);
    // プロペラ
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.04, 6), dark); mast.position.y = 0.09; g.add(mast);
    this.prop = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.004, 0.018), new THREE.MeshStandardMaterial({ color: 0xc8d2e1, transparent: true, opacity: 0.7 })); this.prop.position.y = 0.112; g.add(this.prop);
    // 上下の案内（別の階へ行くとき）
    this.arrowMat = new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.9 });
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.06, 12), this.arrowMat); g.add(this.arrow);
    // 「!」（敵が構えた）
    this.warn = new THREE.Group();
    const wm = new THREE.MeshBasicMaterial({ color: 0xff3b3b });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.045, 0.014), wm); bar.position.y = 0.03; this.warn.add(bar);
    const dot = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.014), wm); dot.position.y = -0.008; this.warn.add(dot);
    this.warn.position.y = 0.19; g.add(this.warn);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.game = null; this.spin = -1; this.yaw = 0;
    this.gx = 0; this.gy = 0;
  }

  // head: 頭の世界座標。face: 向き（±1）
  update(game, head, face, dt, t) {
    const g = this.root, p = game.player;
    if (game !== this.game) { this.game = game; this.pos.set(head.x - face * 0.5, head.y + 0.2, head.z - 0.4); this.vel.set(0, 0, 0); }
    const hidden = (p.state === 'door' && p.t < 0.6) || game.phase === 'clear';
    g.visible = !hidden;
    const dead = p.state === 'dead' || game.phase === 'dead' || game.phase === 'gameover';
    // 案内の向き（2D と同じ決め方）
    const pf = game.playerFloor; let gx = 0, gy = 0;
    const docs = game.doors.filter((d) => d.kind === 'doc' && !d.collected);
    const same = docs.filter((d) => d.floor === pf).sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
    if (same) gx = Math.sign(same.x - p.x) || face;
    else if (docs.length) { const nf = docs.map((d) => d.floor).sort((a, b) => Math.abs(a - pf) - Math.abs(b - pf))[0]; gy = Math.sign(nf - pf); }
    else if (game.stage.exit) { if (game.stage.exit.floor === pf) gx = Math.sign(game.stage.exit.x - p.x) || face; else gy = Math.sign(game.stage.exit.floor - pf); }
    this.gx = gx; this.gy = gy;
    const warn = !dead && game.enemies.some((e) => e.alive && e.state === 'windup' && Math.round(e.y / 3) + 1 === pf);
    // 頭の斜め前上（案内の向きの側）に、ばねで遅れて付いてくる
    const side = gx || face;
    // 顔に近すぎると視界をふさぐので、斜め前 1m あまり・目より少し上に浮かべる
    const tx = head.x + side * 0.95, ty = dead ? head.y - 1.0 : head.y + 0.3 + Math.sin(t * 2.6) * 0.03, tz = head.z - 0.6;
    const k = dead ? 3 : 7;
    const vx0 = this.vel.x, vz0 = this.vel.z;
    // ブレーキ（速さと逆向きの加速）で少し沈んで浮き上がる（2D と同じ shared/art/buddy.js の値）
    const brake = dead ? 0 : Math.max(0, -(this.vel.x * (this.ax || 0) + this.vel.z * (this.az || 0)) / (Math.hypot(this.vel.x, this.vel.z) || 1));
    this.vel.x += ((tx - this.pos.x) * k * k - this.vel.x * 2 * k) * dt;
    this.vel.y += ((ty - this.pos.y) * k * k - this.vel.y * 2 * k - brake * BUDDY_K.dipA * k * k) * dt;
    this.vel.z += ((tz - this.pos.z) * k * k - this.vel.z * 2 * k) * dt;
    this.pos.addScaledVector(this.vel, dt);
    if (dt > 0) { this.ax = (this.vel.x - vx0) / dt; this.az = (this.vel.z - vz0) / dt;
      const want = dead ? 0 : Math.min(1, Math.hypot(this.ax, this.az) / 6 + Math.hypot(this.vel.x, this.vel.z) / 10);
      this.thrust = (this.thrust || 0) + (want - (this.thrust || 0)) * (1 - Math.exp(-dt / BUDDY_K.thrustT)); }
    if (this.pos.distanceTo(head) > 4) { this.pos.set(tx, ty, tz); this.vel.set(0, 0, 0); } // 扉・エスカレーター・かごで離れたら追いつく
    g.position.copy(this.pos);
    if (warn) g.position.x += Math.sin(t * 45) * 0.006;
    // 体の向き: 案内の向きへ（上下のときはこちらを向く）
    const wantYaw = gx > 0 ? 0 : gx < 0 ? Math.PI : Math.atan2(-(head.z - this.pos.z), head.x - this.pos.x);
    // 向き変えと上下の傾きは「少し行き過ぎて戻る」ばね（2D と同じ shared/art/buddy.js の値。1/120 秒の小刻み）
    for (let left = dt; left > 1e-9; left -= BUDDY_K.sub) { const h = Math.min(BUDDY_K.sub, left);
      let d = wantYaw - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yawV = (this.yawV || 0) + (d * BUDDY_K.turnW ** 2 - (this.yawV || 0) * 2 * BUDDY_K.turnZ * BUDDY_K.turnW) * h; this.yaw += this.yawV * h;
      const gT = dead ? 0 : gy; this.tiltV = (this.tiltV || 0) + ((gT - (this.tiltG || 0)) * BUDDY_K.lensW ** 2 - (this.tiltV || 0) * 2 * BUDDY_K.lensZ * BUDDY_K.lensW) * h; this.tiltG = (this.tiltG || 0) + this.tiltV * h; }
    if (game.docsGot !== this.docs) { if (this.docs != null && game.docsGot > this.docs) this.spin = 0; this.docs = game.docsGot; }
    let spinA = 0; if (this.spin >= 0) { this.spin += dt * 9; spinA = this.spin; if (this.spin >= Math.PI * 2) this.spin = -1; }
    this.body.rotation.set(0, this.yaw + spinA, Math.max(-0.4, Math.min(0.4, -this.vel.x * 0.15)) + (dead ? 0.6 : 0));
    this.body.rotation.z += this.tiltG * 0.35; // 上下の案内はレンズを上下に傾ける（ばねで遅れて）
    this.prop.rotation.y += dt * (dead ? 4 : BUDDY_K.propBase + BUDDY_K.propGain * (this.thrust || 0)); // 加速・ブレーキで回転を上げる
    this.eyeMat.color.set(dead ? 0x555a63 : warn ? 0xff3b3b : 0x7fe0ff);
    this.warn.visible = warn && Math.floor(t * 6) % 2 === 0;
    this.arrow.visible = !dead && !!gy;
    if (gy) { this.arrow.rotation.set(gy > 0 ? 0 : Math.PI, 0, 0); this.arrow.position.y = gy * (0.13 + (Math.sin(t * 5) * 0.5 + 0.5) * 0.04) + (gy < 0 ? -0.0 : 0.04); }
  }
}
