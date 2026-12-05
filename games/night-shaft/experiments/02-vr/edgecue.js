// 視界の端の方向表示（VR 版）と、振動の描き分け。
// 見えていない所で同じ階の敵が構えた・撃ってきた → その方向の視界の縁に赤い矢印（構え中は点滅、撃たれた直後は大きく）。
// 初めて構えたときは、その側の手（左右）を軽く 2 回ふるわせる（目で見なくても「どちらから来るか」が分かる）。
import * as THREE from 'three';

const N = 4;
const tex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  // 上向きの山形（外向きに回して使う）＋柔らかい光
  const gr = g.createRadialGradient(64, 70, 4, 64, 70, 60); gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 5; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(64, 18); g.lineTo(108, 84); g.lineTo(84, 84); g.lineTo(64, 54); g.lineTo(44, 84); g.lineTo(20, 84); g.closePath(); g.stroke(); g.fill();
  return new THREE.CanvasTexture(c);
})();

// 振動のパターン: [強さ, 長さ ms, 次までの間 ms] の並び
export const HAPTIC = {
  shot: [[0.4, 40, 0]],
  hit: [[0.55, 22, 0]],
  kill: [[0.75, 45, 0]],
  big: [[1.0, 110, 70], [0.55, 70, 0]],              // 照明落とし・かご・隊長撃破: どん、どん
  doc: [[0.25, 30, 60], [0.45, 30, 60], [0.8, 50, 0]], // 書類: 上がっていく 3 回
  hurt: [[0.9, 180, 90], [0.45, 140, 0]],            // やられた: 長く重い
  nearMiss: [[0.35, 35, 0]],
  warn: [[0.3, 18, 70], [0.3, 18, 0]],               // 構えた（見えていない側）: こつこつ
  bossHit: [[0.6, 30, 40], [0.35, 30, 0]],
};
export function playHaptic(src, name, scale = 1) {
  const ha = src && src.gamepad && src.gamepad.hapticActuators; const a = ha && ha[0]; if (!a) return false;
  let at = 0;
  for (const [v, ms, gap] of HAPTIC[name] || []) {
    const go = () => { try { const r = a.pulse(Math.min(1, v * scale), ms); if (r && r.catch) r.catch(() => {}); } catch { /* */ } };
    if (at === 0) go(); else setTimeout(go, at);
    at += ms + gap;
  }
  return true;
}

export class EdgeCue {
  constructor(camera) {
    this.group = new THREE.Group(); camera.add(this.group);
    this.items = [];
    for (let i = 0; i < N; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xff3b3b, transparent: true, depthTest: false, depthWrite: false }));
      s.renderOrder = 98; s.visible = false; this.group.add(s); this.items.push(s);
    }
    this.seen = new Set(); this.shots = new Map(); // 敵 id → 撃たれた直後の強調（秒）
    this.v = new THREE.Vector3(); this.inv = new THREE.Matrix4();
    this.last = [];
  }
  // 見えていない所から撃たれた
  shotFrom(id) { this.shots.set(id, 0.8); }
  // 戻り値: 新しく構えた見えない敵の側（-1 左 / +1 右）の配列
  update(game, camera, models, dt, t) {
    const out = []; let k = 0;
    for (const [id, v] of this.shots) { const nv = v - dt; if (nv <= 0) this.shots.delete(id); else this.shots.set(id, nv); }
    const pf = game.playerFloor; const p = game.player;
    const active = game.phase === 'play' && p.state !== 'dead' && !(p.state === 'door' && p.t < 0.6);
    camera.updateMatrixWorld(); this.inv.copy(camera.matrixWorld).invert();
    const cand = [];
    if (active) for (const e of game.enemies) {
      if (!e.alive || Math.round(e.y / 3) + 1 !== pf) continue;
      const windup = e.state === 'windup', hot = this.shots.has(e.id);
      if (!windup && !hot) { this.seen.delete(e.id); continue; }
      const m = models.get(e.id); this.v.set(e.x, e.y + 1.3, m ? m.z : 0).applyMatrix4(this.inv);
      const ax = Math.atan2(this.v.x, -this.v.z), ay = Math.atan2(this.v.y, Math.hypot(this.v.x, this.v.z));
      const inView = this.v.z < 0 && Math.abs(ax) < 0.55 && Math.abs(ay) < 0.42;
      if (inView) { this.seen.add(e.id); continue; }
      if (windup && !this.seen.has(e.id)) { this.seen.add(e.id); out.push(Math.sign(this.v.x) || 1); }
      cand.push({ e, x: this.v.x, y: this.v.y, z: this.v.z, hot, d: Math.hypot(e.x - p.x, e.y - p.y) });
    }
    cand.sort((a, b) => a.d - b.d);
    for (const c of cand) {
      if (k >= N) break;
      // 画面の平面での向き（真後ろなら左右どちらか寄りに）
      let dx = c.x, dy = c.y * 0.6; if (c.z > 0 && Math.abs(dx) < 0.3) dx = (dx >= 0 ? 1 : -1) * 0.3;
      const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      const s = this.items[k++]; s.visible = true;
      s.position.set(dx * 0.25, dy * 0.16, -0.42);
      s.material.rotation = Math.atan2(dy, dx) - Math.PI / 2;
      const pulse = c.hot ? 1 : 0.55 + 0.45 * (Math.sin(t * 14) * 0.5 + 0.5);
      const sc = (c.hot ? 0.1 : 0.078) * (1 + Math.max(0, 6 - c.d) * 0.04);
      s.scale.set(sc, sc, 1); s.material.opacity = pulse; s.material.color.set(c.hot ? 0xff6a3a : 0xff3b3b);
    }
    for (; k < N; k++) this.items[k].visible = false;
    this.last = cand.map((c) => ({ id: c.e.id, hot: c.hot }));
    return out;
  }
}
