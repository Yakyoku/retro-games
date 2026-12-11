// 3D のキャラクター・道具・岩。外部モデルファイルは使わず、プリミティブから組み立てる（2D と同じ美術設定）。
// 単位はメートル。原点は足元の中心。+Z が正面（敵の yaw = atan2(dx, dz) で向きを合わせる）。
import * as THREE from 'three';
import { PAL } from './sprites2d.js';
import { emergeDrop, fireMouthOpen, angerEase, smoothRange, smokePhase, puffShape, gaitIndiv, hopIndiv, heavyStep, fireAttackPose, hopPose, hopFootSquash, hopScaled, landDust, fireLid, motionTrack, responsePose, HOP_CONTACT_SEC, flail, blinkOpen, makeSway, swayStep, blendTo, fireGait, smokeLag, smokeOffset, sinkPose } from './rules.js';
import { RULES } from './config.js';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0, ...o });
const geoCache = new Map();
const G = (key, make) => { if (!geoCache.has(key)) { const g = make(); g.userData.shared = true; geoCache.set(key, g); } return geoCache.get(key); };
const sphere = (r, w = 32, h = 24) => G('s' + r + w, () => new THREE.SphereGeometry(r, w, h));
const INK = 0x1a1020;
// 輪郭（裏返しの殻）: 体と同じ形を少し大きくし、裏面だけ暗く描く。土の壁の前でも形が切り出される
// （12/8 計測: 7m 先の敵と壁の明るさの比が 1.5〜2.3 しかなく、火山の赤茶の壁の前のボイランが最も埋もれやすかった。1.06 倍では 7m で 1px ほどで効かず 1.1 倍に）
const hullM = new THREE.MeshBasicMaterial({ color: 0x120a08, side: THREE.BackSide }); hullM.userData.shared = true;
const outline = (geo, k = 1.1) => { const m = new THREE.Mesh(geo, hullM); m.scale.setScalar(k); m.name = 'outline'; return m; };

// ---------- 追跡型「プクモ」 ----------
// 片付け: 物体の形と材質を GPU から解放する（共有の形・材質は残す。12/9: 面を作り直すたびに約 23 個の形が残り続けていた）
export function disposeTree(o) {
  o.traverse((n) => {
    if (n.geometry && !n.geometry.userData.shared) n.geometry.dispose();
    const ms = Array.isArray(n.material) ? n.material : n.material ? [n.material] : [];
    for (const m of ms) if (!m.userData.shared) m.dispose(); // 地形のテクスチャは別に片付ける（材質の map は共有のことがある）
  });
}
export function makeChaser() {
  const root = new THREE.Group(); root.name = 'chaser';
  const body = new THREE.Group(); root.add(body); body.position.y = 0.6;
  const skin = std(PAL.chaser, { roughness: 0.42, emissive: new THREE.Color(PAL.chaser), emissiveIntensity: 0.12 });
  const dark = std(PAL.chaserDark, { roughness: 0.5 });
  const ball = new THREE.Mesh(sphere(0.5, 40, 30), skin); ball.scale.set(1, 0.94, 1); body.add(ball); ball.add(outline(sphere(0.5, 40, 30)));
  const belly = new THREE.Mesh(sphere(0.36, 32, 20), std('#d8fff0', { roughness: 0.5 })); belly.position.set(0, -0.12, 0.2); belly.scale.set(1, 0.8, 0.55); body.add(belly);
  // 自走 142 回目: 着地の土ぼこり（足元に置き、体の上下には付いていかない）
  const dustM = new THREE.MeshBasicMaterial({ color: '#e2c696', transparent: true, opacity: 0, depthWrite: false });
  const dust = []; for (let i = 0; i < 4; i++) { const d = new THREE.Mesh(sphere(0.1, 10, 8), dustM); d.visible = false; root.add(d); dust.push(d); }
  const eyes = []; const white = std('#ffffff', { roughness: 0.25 }); const ink = std(INK, { roughness: 0.2 });
  for (const s of [-1, 1]) {
    const eg = new THREE.Group(); eg.position.set(s * 0.2, 0.12, 0.4); body.add(eg);
    const w = new THREE.Mesh(sphere(0.15, 24, 18), white); w.scale.set(0.85, 1, 0.55); eg.add(w);
    const p = new THREE.Mesh(sphere(0.065, 16, 12), ink); p.position.set(0, 0, 0.07); eg.add(p);
    const hl = new THREE.Mesh(sphere(0.02, 8, 6), white); hl.position.set(0.025, 0.035, 0.11); eg.add(hl);
    // 眉（膨らむと困り眉、破裂直前は「ぎゅっ」）
    const brow = new THREE.Mesh(G('brow', () => new THREE.CapsuleGeometry(0.018, 0.1, 4, 8)), ink); brow.rotation.z = Math.PI / 2; brow.position.set(0, 0.2, 0.04); brow.visible = false; eg.add(brow);
    eyes.push({ g: eg, w, p, brow, side: s });
  }
  const cheekM = std(PAL.blush, { roughness: 0.6, transparent: true, opacity: 0.7 });
  const cheeks = [-1, 1].map((s) => { const c = new THREE.Mesh(sphere(0.08, 16, 10), cheekM); c.position.set(s * 0.33, -0.08, 0.36); c.scale.set(1, 0.6, 0.3); body.add(c); return c; });
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.018, 8, 16, Math.PI), ink); mouth.position.set(0, -0.08, 0.47); mouth.rotation.z = Math.PI; body.add(mouth);
  const mouthO = new THREE.Mesh(sphere(0.06, 12, 8), std('#5a1a2a')); mouthO.position.set(0, -0.12, 0.46); mouthO.scale.set(1, 1.2, 0.4); mouthO.visible = false; body.add(mouthO);
  // 双葉の触角
  const leafM = std(PAL.leaf, { roughness: 0.5, side: THREE.DoubleSide });
  const ants = [-1, 1].map((s) => {
    const a = new THREE.Group(); a.position.set(s * 0.12, 0.42, 0); body.add(a);
    const stem = new THREE.Mesh(G('stem', () => new THREE.CylinderGeometry(0.018, 0.022, 0.26, 8)), ink); stem.position.y = 0.13; stem.rotation.z = -s * 0.35; a.add(stem);
    const leaf = new THREE.Mesh(sphere(0.1, 16, 10), leafM); leaf.scale.set(1, 0.32, 0.55); leaf.position.set(s * 0.12, 0.26, 0); leaf.rotation.z = s * 0.5; a.add(leaf);
    return a;
  });
  const feet = [-1, 1].map((s) => { const f = new THREE.Mesh(sphere(0.13, 16, 12), dark); f.scale.set(1, 0.6, 1.3); f.position.set(s * 0.22, 0.07, 0.05); root.add(f); return f; });
  const hands = [-1, 1].map((s) => { const h = new THREE.Mesh(sphere(0.09, 12, 10), dark); h.position.set(s * 0.52, 0, 0); h.visible = false; body.add(h); return h; });
  // 通り抜け中の砂の殻（輪郭）
  const sand = new THREE.Mesh(sphere(0.55, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffe1a0, wireframe: true, transparent: true, opacity: 0.55 }));
  sand.visible = false; body.add(sand);
  root.userData = { body, ball, skin, eyes, cheeks, cheekM, mouth, mouthO, ants, feet, hands, sand, dust, dustM, kind: 'chaser' };
  root.add(blobShadow());
  return root;
}

// ---------- 火炎型「ボイラン」 ----------
export function makeFire() {
  const root = new THREE.Group(); root.name = 'fire';
  const body = new THREE.Group(); root.add(body); body.position.y = 0.05;
  const skin = std(PAL.fire, { roughness: 0.45, emissive: new THREE.Color(PAL.fire), emissiveIntensity: 0.12 });
  const dark = std(PAL.fireDark, { roughness: 0.55 });
  // 釜の胴（回転体）
  const prof = [[0, 0], [0.42, 0.04], [0.6, 0.25], [0.64, 0.5], [0.58, 0.78], [0.42, 0.92], [0.0, 0.95]].map(([x, y]) => new THREE.Vector2(x, y));
  const pot = new THREE.Mesh(G('pot', () => new THREE.LatheGeometry(prof, 40)), skin); body.add(pot);
  { const o = outline(pot.geometry, 1); o.scale.set(1.1, 1.07, 1.1); o.position.y = -0.03; pot.add(o); }
  const rim = new THREE.Mesh(G('rim', () => new THREE.TorusGeometry(0.6, 0.045, 10, 40)), dark); rim.rotation.x = Math.PI / 2; rim.position.y = 0.62; body.add(rim);
  // 煙突
  const chim = new THREE.Group(); chim.position.set(-0.18, 0.9, -0.05); body.add(chim);
  chim.add(new THREE.Mesh(G('chim', () => new THREE.CylinderGeometry(0.1, 0.12, 0.32, 16)), std(PAL.chimney, { roughness: 0.7 })));
  const cap = new THREE.Mesh(G('chimcap', () => new THREE.CylinderGeometry(0.15, 0.15, 0.07, 16)), std('#3a2e2c', { roughness: 0.7 })); cap.position.y = 0.17; chim.add(cap);
  const white = std('#ffffff', { roughness: 0.25 }); const ink = std(INK);
  const eyes = [];
  for (const s of [-1, 1]) {
    const eg = new THREE.Group(); eg.position.set(s * 0.21, 0.68, 0.55); body.add(eg); // 釜の表面より外に出す（以前は半分埋まって目が小さく見えた）
    const w = new THREE.Mesh(sphere(0.12, 20, 14), white); w.scale.set(0.9, 1, 0.5); eg.add(w);
    const p = new THREE.Mesh(sphere(0.055, 12, 10), ink); p.position.z = 0.055; eg.add(p);
    const lid = new THREE.Mesh(G('lid', () => new THREE.SphereGeometry(0.125, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)), dark); lid.rotation.x = -0.5; eg.add(lid);
    const brow = new THREE.Mesh(G('fbrow', () => new THREE.BoxGeometry(0.16, 0.035, 0.04)), ink); brow.position.set(0, 0.16, 0.03); eg.add(brow);
    eyes.push({ g: eg, w, p, lid, brow, side: s });
  }
  const mouthM = std('#4a1408', { emissive: new THREE.Color('#ffcf5a'), emissiveIntensity: 0 });
  const mouth = new THREE.Mesh(G('fmouth', () => new THREE.BoxGeometry(0.46, 0.08, 0.1)), mouthM); mouth.position.set(0, 0.42, 0.6); body.add(mouth);
  // 歯（溜め・噴射で見える、ギザギザの小さな歯）
  const teeth = new THREE.Group(); body.add(teeth);
  for (let i = 0; i < 4; i++) { const tth = new THREE.Mesh(G('tooth', () => new THREE.ConeGeometry(0.035, 0.06, 4)), std('#fff8e8', { roughness: 0.3 })); tth.rotation.x = Math.PI; tth.position.set(-0.15 + i * 0.1, 0, 0); teeth.add(tth); }
  const cheekM = std('#ff9a7a', { emissive: new THREE.Color('#ffd35a'), emissiveIntensity: 0, transparent: true, opacity: 0.8 });
  const cheeks = [-1, 1].map((s) => { const c = new THREE.Mesh(sphere(0.08, 12, 8), cheekM); c.position.set(s * 0.4, 0.5, 0.45); c.scale.set(1, 0.6, 0.3); body.add(c); return c; });
  const arms = [-1, 1].map((s) => { const a = new THREE.Mesh(sphere(0.1, 12, 10), dark); a.position.set(s * 0.66, 0.4, 0.05); a.scale.set(0.8, 1.1, 0.8); body.add(a); return a; });
  const feet = [-1, 1].map((s) => { const f = new THREE.Mesh(sphere(0.13, 14, 10), dark); f.scale.set(1, 0.55, 1.3); f.position.set(s * 0.26, 0.05, 0.08); root.add(f); return f; });
  const sand = new THREE.Mesh(sphere(0.65, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffc88c, wireframe: true, transparent: true, opacity: 0.5 }));
  sand.position.y = 0.5; sand.visible = false; body.add(sand);
  // 煙（溜めで速くなる）
  const smokeM = new THREE.MeshBasicMaterial({ color: 0xdcd2c8, transparent: true, opacity: 0.5, depthWrite: false });
  const smoke = [0, 1, 2].map(() => { const m = new THREE.Mesh(sphere(0.08, 10, 8), smokeM.clone()); body.add(m); return m; });
  root.userData = { body, pot, skin, eyes, mouth, mouthM, teeth, cheeks, cheekM, arms, feet, sand, chim, cap, smoke, kind: 'fire' };
  root.add(blobShadow());
  return root;
}

// 接地影（丸い影の板）
let shadowTex = null;
function blobShadow() {
  if (!shadowTex) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 4, 64, 64, 62); g.addColorStop(0, 'rgba(0,0,0,0.6)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128); shadowTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(G('shadowPlane', () => new THREE.PlaneGeometry(1.3, 1.3)), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.012; m.name = 'shadow';
  return m;
}

// 敵の姿勢を状態に合わせる（膨張は胴・頬・目・手足を連動させ、均等拡大だけにしない）
export function poseEnemy(o, e, amt, recovering, t, look, fright = 0, warnDur = 0.6) {
  const u = o.userData;
  const fr = amt ? 0 : fright; // 頭上の岩におびえる（見上げる・震える・目を見開く）
  if (fr) look = [look[0] * 0.3, 1.2];
  const ghost = e.state === 'ghost', warn = e.state === 'ghostWarn';
  const wob = amt > 0 ? Math.sin(t * (recovering ? 26 : 9)) * 0.04 * (recovering ? 2 : 1) : 0;
  const s = 1 + amt * 1.0;
  // 待機（面の始まり・復活直後の 1.5 秒）の中で、しぐさを必ず 1 回見せる（12/9: anim の位相まかせで、実際のプレイでは半分しか見えていなかった）
  const st0 = (e.anim || 0) - (e.t || 0); // この状態に入った時の anim（敵ごとに違う。状態の間は一定）
  const wk = e.state === 'wait' ? Math.min(1, Math.max(0, ((e.t || 0) - 0.15) / 1.25)) : 0;
  const idle = e.state === 'wait' ? Math.sin(Math.PI * wk) : 0; // 0 → 1 → 0
  // まばたき: 2.6 秒ごとに 0.13 秒だけ（敵ごとに時機をずらす。以前は待機中に 1 秒 2 回の点滅で半分の時間閉じていた）
  const bOpen = blinkOpen(t, 1 + (e.id || 0) * 0.91); // 12/9: ばらばらの間隔で、なめらかに
  // 自走 146 回目: 3D の敵も踏み出しで前へ倒れ込み、止まりでのめって揺り戻す（2D は 133 回目）。足元を支点に傾ける（見た目だけ）
  const mv3 = e.state === 'walk' && !amt && Math.hypot((e.x ?? 0) - (e.px ?? e.x ?? 0), (e.z ?? 0) - (e.pz ?? e.z ?? 0)) > 1e-4;
  const MT3 = motionTrack(u.rs || (u.rs = {}), mv3, t), RP = !amt && (e.state === 'walk' || e.state === 'inflated') ? responsePose(MT3.go, MT3.still) : { lean: 0, sy: 1 };
  const respLean = (bh) => { u.body.rotation.x += RP.lean * 0.7; u.body.position.z = bh * Math.sin(RP.lean * 0.7); }; // bh: 足元から体の中心までの高さ
  if (u.kind === 'chaser') {
    const hw = blendTo(u, !amt && (e.state === 'walk' || e.state === 'land') ? 1 : 0, t); // 12/9: 状態が変わると 0.12 秒でつなぐ
    const GI = gaitIndiv((e.id || 0) * 0.91); // 自走 167 回目: 個体差（2D と同じ数）
    const H = hw > 0.001 ? hopIndiv(hopScaled(e.anim, hw), GI) : null; // しゃがむ→跳ぶ→放物線→着地でつぶれる
    const hop = H ? H.lift * 0.14 - (1 - H.sy) * 0.47 : 0; // つぶれても足元（球の底）が浮かないよう下げる
    // 待機中のしぐさ: ときどき首をかしげる
    u.body.rotation.z = idle * 0.24 * (Math.sin(st0 * 3.7) >= 0 ? 1 : -1);
    u.body.rotation.x = -0.35 * fr + GI.tilt * hw; u.body.position.x = Math.sin(t * 55) * 0.03 * fr; respLean(0.6);
    u.body.position.y = 0.6 * (1 + amt * 0.9) + hop;
    { const jy = 1 + 0.09 * (RP.halt || 0), jx = 1 / Math.sqrt(jy); u.body.scale.set((H ? H.sx : 1) * jx, (H ? H.sy : 1) * jy, (H ? H.sx : 1) * jx); } // 目・触角も体と一緒に伸び縮み。自走 171 回目: 止まるとぷるん
    if (u.dust) { const ED3 = e.state === 'land' ? emergeDrop(e.t) : null, D = H ? landDust(H.u, hw) : ED3 && ED3.dust >= 0 ? landDust(ED3.dust, 1) : null; // 自走 179 回目: 通り抜けから戻った着地でも土ぼこり u.dustM.opacity = D ? D.a * 0.55 : 0; // 着地の土ぼこり: 左右・前後へ広がって薄れる
      u.dust.forEach((d, i) => { d.visible = !!D; if (!D) return; const an = i * Math.PI / 2 + 0.6, R = 0.3 + 0.4 * D.k; d.position.set(Math.cos(an) * R, 0.05 + 0.1 * D.k, Math.sin(an) * R); d.scale.setScalar(0.6 + 1.1 * D.k); }); }
    u.ball.scale.set(s * (1 + wob), s * (amt ? 1 - wob : 0.94), s * (1 + wob * 0.5));
    u.skin.color.set(recovering ? (Math.floor(t * 10) % 2 ? PAL.chaserFlashHi : PAL.chaserFlashLo) : PAL.chaser);
    for (const ey of u.eyes) {
      const k = 1 + amt * 0.6; ey.g.scale.set(k, k, k);
      ey.g.position.set(Math.sign(ey.g.position.x) * 0.2 * s, 0.12 * s, 0.42 * s);
      ey.w.scale.y = !amt && !fr ? 0.12 + 0.88 * bOpen : 1;
      // 膨らむほど瞳は目の中心へ（驚いて見開いた顔）。破裂直前（85% 以上）は目をぎゅっとつぶる
      const squeeze = amt >= 0.85;
      ey.p.scale.setScalar(amt > 0.5 ? 0.55 : 1);
      ey.p.position.set(look[0] * 0.04 * (1 - amt), look[1] * 0.04 * (1 - amt), 0.07);
      if (squeeze) { ey.w.scale.y = 0.14; ey.p.visible = false; } else { ey.p.visible = true; }
      ey.brow.visible = amt > 0.25;
      ey.brow.rotation.z = Math.PI / 2 + ey.side * (squeeze ? -0.55 : 0.45); // 困り眉 → ぎゅっ
      ey.brow.position.y = squeeze ? 0.13 : 0.2;
    }
    u.cheeks.forEach((c, i) => { c.position.set((i ? 1 : -1) * 0.33 * s, -0.08 * s, 0.38 * s); c.scale.set(1 + amt * 1.2, (1 + amt * 1.2) * 0.6, 0.3); });
    u.cheekM.opacity = 0.55 + amt * 0.4;
    { const ok = Math.max(smoothRange(0, 0.12, amt), smoothRange(0.15, 0.4, fr)); // 自走 174 回目: 笑った口 →「お」の口を量でつなぐ（以前は膨らみの始まり・おびえで 1 コマで切り替わった）
      u.mouth.visible = ok < 0.98; u.mouth.scale.set(1 - ok * 0.7, 1 - ok * 0.7, 1); u.mouthO.visible = ok > 0.02; u.mouthO.position.set(0, -0.14 * s, 0.47 * s); u.mouthO.scale.set((1 + amt) * ok, (1 + amt) * 1.2 * ok, 0.4); }
    u.mouth.position.z = 0.47;
    // 12/9: 触角は体の加速に遅れてしなるばね（前後・左右・縦）。体の向きに合わせて前後・左右へ分ける
    const sw = u.sway || (u.sway = makeSway()), pos = o.position, yaw = o.rotation.y;
    swayStep(sw, pos.x, u.body.position.y, pos.z, t, 1.4);
    const fwd = sw.a * Math.sin(yaw) + sw.c * Math.cos(yaw), side = sw.a * Math.cos(yaw) - sw.c * Math.sin(yaw);
    u.ants.forEach((a, i) => { a.position.set((i ? 1 : -1) * 0.12 * s, 0.42 * s, 0); a.rotation.x = fwd * 0.9; a.rotation.z = Math.sin(t * 3 + e.anim + i) * 0.05 - side * 0.9 + (i ? -1 : 1) * (amt * 0.5 - sw.b * 0.5); });
    const step = !amt && e.state === 'walk' ? Math.sin(e.anim * 8) * 0.12 : 0;
    // 足も跳ねについて浮き（体より少し遅れて低く）、空中はつま先が下がり、着地で床と平ら（12/9: 足が床に残ったまま体だけ跳ねていた）
    const fl = H ? H.lift * 0.14 * 0.85 : 0; const ank = H ? 0.5 * H.lift : 0;
    // 12/9: 両足をそろえて跳び、接地中は足が床に止まる（足の前後＝速さ×接地の秒数）
    const fL = H && e.px !== undefined ? Math.hypot(e.x - e.px, e.z - e.pz) / RULES.tick * HOP_CONTACT_SEC / (e.state === 'walk' ? e.hr ?? 1 : 1) : 0;
    u.feet.forEach((f, i) => { const sp = 1 + amt * 0.8; f.position.set((i ? 1 : -1) * 0.22 * sp, 0.07 + fl, 0.05 + (H ? H.slide * fL : (i ? step : -step))); f.rotation.x = ank; const fq = H ? hopFootSquash(H.u) * (H.w ?? 1) : 0, fk = 1 - amt * 0.4; f.scale.set(fk * (1 + 0.2 * fq), fk * 0.6 * (1 - 0.35 * fq), fk * 1.3 * (1 + 0.15 * fq)); f.position.y -= 0.078 * 0.35 * fq; }); // 自走 152 回目: 着地の衝撃で足が一瞬つぶれて広がる
    u.hands.forEach((h, i) => { h.visible = amt > 0; const sd = i ? 1 : -1, fl = flail(t, amt, recovering, sd); h.position.set(sd * (0.53 * s + 0.12 * (1 + amt * 0.9)), fl * 0.22 * s, 0.12 + 0.05 * fl); /* 12/9: 体の輪郭の外・少し手前に出す（膨らむと半分隠れていた） */ h.scale.setScalar(1 + amt * 0.9); }); // 膨らむと手をばたつかせる
    u.sand.visible = ghost || warn; u.sand.material.opacity = ghost ? 0.6 : 0.3 + 0.3 * Math.sin(t * 30);
    u.ball.visible = !ghost;
    if (warn) { const K = sinkPose((e.t || 0) / warnDur, t); u.ball.scale.x *= K.sx; u.ball.scale.z *= K.sx; u.ball.scale.y *= K.sy; u.ball.position.set(K.jit, -0.47 * (1 - K.sy) - K.dy * 0.6, 0); } // 12/9: 前ぶれの間に足元を支点につぶれながら土へ沈む（以前は点滅だけ）
    else u.ball.position.set(0, 0, 0);
    u.sand.rotation.y = t * 2;
  } else {
    const yawnK = idle ** 2; // 待機中に 1 回の大あくび
    const fw = blendTo(u, !amt && e.state === 'walk' ? 1 : 0, t), GIF = gaitIndiv((e.id || 0) * 0.91), waddle = Math.sin(e.anim * 7) * 0.08 * fw * GIF.sway; // 12/9: 0.12 秒でつなぐ
    const charging = e.state === 'charge', breath = e.state === 'breath';
    u.body.rotation.z = waddle;
    u.body.position.x = charging ? Math.sin(t * 60) * 0.025 : Math.sin(t * 55) * 0.03 * fr;
    u.body.rotation.x = -0.3 * fr; respLean(0); // ボイランの体の原点は足元（0.05）なので、そのまま回せば足元が支点
    { const AP = fireAttackPose(e.state, e.t || 0, warnDur); const HS = heavyStep(e.anim, fw * GIF.squash); u.body.scale.set(AP.sx * HS.sx, AP.sy * HS.sy, AP.sx * HS.sx); /* 自走 163 回目: 足が着くたびにずしんと沈む */ u.body.rotation.x += AP.lean; u.body.position.z -= AP.back * 0.9; } // 自走 157 回目: 溜めで沈んで反り、吐くと跳ね返って反動で後ろへ
    u.pot.scale.set(s * (1 + wob), (1 + amt * 1.1) * (1 - wob), s * (1 + wob));
    const hs = 1 + amt * 1.1;
    u.chim.position.set(-0.18 * s, 0.9 * hs, -0.05);
    { const LD = fireLid(e.anim, fw); u.chim.rotation.set(LD.tilt * 1.2, 0, -LD.tilt * 0.8); if (u.cap) { u.cap.position.y = 0.17 + LD.lift * 2.4; u.cap.rotation.z = LD.tilt * 0.9; } /* 自走 185 回目: ふたの跳ね・傾きを大きく（以前は 3D で見えにくかった） */ } // 自走 144 回目: 踏みしめの後に煙突が揺れ、ふたが遅れて跳ねる
    u.skin.color.set(recovering && Math.floor(t * 10) % 2 ? PAL.fireFlash : PAL.fire);
    const ang3 = angerEase(u, charging || breath ? 1 : 0, t); // 自走 175 回目: 眉も口と同じ怒りの量（0.1 秒でならす）でつなぐ
    for (const ey of u.eyes) {
      ey.g.position.set(Math.sign(ey.g.position.x) * 0.21 * s, 0.68 * hs, 0.55 * s + 0.04 * amt);
      ey.g.scale.setScalar(1.25 + amt * 0.5);
      ey.lid.visible = !amt; ey.lid.rotation.x = charging || fr ? -1.0 : -0.4 + yawnK * 0.55 + (breath ? 0 : (1 - bOpen) * 0.9); // あくびでまぶたが下がる（12/9 撮影: 負の向きでは逆に見開いていた）
      ey.p.scale.setScalar(amt > 0.5 ? 0.5 : 1);
      ey.p.position.set(look[0] * 0.035 * (1 - amt), look[1] * 0.03 * (1 - amt), 0.055); // 自走 172 回目: ボイランの瞳も主人公への向きの量で動く（以前は前に固定）
      // 眉: 溜め・噴射は怒り眉（内側が下がる）、膨らむと困り眉、ふだんは眠たげに水平
      ey.brow.rotation.z = amt ? ey.side * 0.45 : -ey.side * 0.5 * ang3;
      ey.brow.position.y = amt ? 0.2 : 0.16 - 0.04 * ang3;
    }
    u.mouth.position.set(0, 0.42 * hs, 0.6 * s);
    // 待機中のしぐさ: ときどき大あくび（口を大きく開けて、まぶたが下がる）
    const yawn = yawnK;
    // 自走 174 回目: 口の開き・光・歯を 2D と同じ量でつなぐ（怒りは 0.1 秒でならす。以前は状態で 1 コマで切り替わった）
    const mo = fireMouthOpen(e.state, e.t || 0, amt, ang3, fr, yawn);
    u.mouth.scale.set(1 + amt * 0.5, 0.6 + (mo - 0.015) * (1.8 / 0.105), 1);
    u.mouthM.emissiveIntensity = breath ? 2.2 : (0.8 + 0.8 * Math.sin(t * 30)) * ang3;
    u.teeth.visible = ang3 > 0.3 && mo > 0.04; u.teeth.position.set(0, 0.42 * hs + 0.04 * u.mouth.scale.y, 0.65 * s);
    u.cheekM.emissiveIntensity = charging || breath ? 0.8 + 0.6 * Math.sin(t * 30) : 0;
    u.cheeks.forEach((c, i) => { c.position.set((i ? 1 : -1) * 0.4 * s, 0.5 * hs, 0.47 * s); });
    u.arms.forEach((a, i) => { // 12/9: 歩くと左右交互に腕を振り、溜めでは上げて踏ん張り、膨らむとばたつかせる
      const sd = i ? 1 : -1, sw = !amt && e.state === 'walk' ? Math.sin(e.anim * 7 + (i ? Math.PI : 0)) : 0, fl = flail(t, amt, recovering, sd);
      const up = charging ? 0.1 + Math.min(1, (e.t || 0) * 3) * 0.08 : breath ? 0.06 : 0;
      a.position.set(sd * 0.66 * s, 0.4 * hs + up + fl * 0.12 * s, 0.05 + sw * 0.09); a.rotation.x = -sw * 0.5; a.scale.setScalar(1 - amt * 0.4); });
    // 12/9: 重い歩き（2D と同じ周期）。接地中は地面に止まり、踏みしめて平ら → かかとを上げて蹴る → 低く振り出す
    const fspd = e.px !== undefined && e.state === 'walk' ? Math.hypot(e.x - e.px, e.z - e.pz) / RULES.tick : 0;
    const FG = fireGait(e.anim, fspd, !amt && !charging && !breath ? u.bw ?? 0 : 0);
    u.body.position.y = -FG.sink * 2;
    u.feet.forEach((f, i) => { const g = FG.feet[i], k = 1 - amt * 0.4;
      f.position.set((i ? 1 : -1) * 0.26 * (1 + amt * 0.8), 0.05 + g.y * 2.2, 0.08 + g.x); f.rotation.x = -g.a;
      f.scale.set(k * (1 + 0.15 * g.sq), k * 0.55 * (1 - 0.3 * g.sq), k * 1.3 * (1 + 0.1 * g.sq)); });
    const rate = charging ? 6 : breath ? 4 : amt ? 3.2 : 1.2, smode = charging || breath ? 1 : amt ? 2 : 0, sph = smokePhase(u, rate * 0.5, t); // 自走 171 回目: 2D と同じ煙の勢い
    const smv = smokeLag(u, fspd, t); // 12/9: 進むと後ろ（-z）へたなびき、止まるとゆっくり真上へ
    u.smoke.forEach((m, i) => { const kr = sph + i / 3, k = kr % 1, PF = puffShape(k, smode, Math.floor(kr) * 3 + i); m.position.set(u.chim.position.x - k * 0.15, u.chim.position.y + 0.25 + PF.rise * 1.7 - smv * k * 0.08, -0.05 + smokeOffset(k, smv) * 0.6); m.scale.setScalar(PF.r / 0.05 * 0.62 + 0.4); m.material.opacity = PF.a * (charging ? 1.05 : 0.8); m.material.color.set(charging ? 0xffc878 : 0xdcd2c8); });
    u.sand.visible = ghost || warn; u.sand.material.opacity = ghost ? 0.6 : 0.3 + 0.3 * Math.sin(t * 30);
    u.pot.visible = !ghost && !(warn && Math.floor(t * 20) % 2);
  }
}

// ---------- 岩 ----------
export function makeRock(theme) {
  const geo = new THREE.IcosahedronGeometry(0.8, 3);
  const p = geo.attributes.position; const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 4.1 + 1.3) * Math.sin(v.y * 3.7) * Math.sin(v.z * 4.4 + 0.7) * 0.12 + Math.sin(v.x * 9 + v.z * 7) * 0.03;
    v.multiplyScalar(1 + n); v.y *= 0.85; p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const col = theme === 'crystal' ? '#7a7fa8' : theme === 'volcano' ? '#3e3236' : '#9a8f80';
  const mat = std(col, { roughness: 0.85, flatShading: true });
  if (theme === 'volcano') { mat.emissive = new THREE.Color('#ff5a1a'); mat.emissiveIntensity = 0.08; }
  const m = new THREE.Mesh(geo, mat);
  const root = new THREE.Group(); root.add(m);
  if (theme === 'crystal') {
    const cm = std('#9ff4ff', { emissive: new THREE.Color('#5fd8ff'), emissiveIntensity: 0.6, roughness: 0.15, transparent: true, opacity: 0.9 });
    for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(G('oct', () => new THREE.OctahedronGeometry(0.18, 0)), cm); c.position.set(Math.cos(i * 1.7) * 0.6, -0.2 + i * 0.1, Math.sin(i * 1.7) * 0.6); c.scale.set(0.6, 1.4, 0.6); c.lookAt(0, 0, 0); root.add(c); }
  }
  root.userData = { mesh: m, mat };
  return root;
}

// ---------- ポンプの道具（ノズル）。手元（VR はコントローラー、通常 3D は画面右下）に持つ ----------
export function makeNozzle() {
  const root = new THREE.Group(); root.name = 'nozzle';
  const metal = std(PAL.metal, { metalness: 0.6, roughness: 0.3 });
  const red = std(PAL.tank, { roughness: 0.4 });
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.11, 16), std('#3a2a22', { roughness: 0.8 })); grip.position.set(0, -0.035, 0.03); grip.rotation.x = 0.35; root.add(grip);
  const bodyM = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.16, 20), red); bodyM.rotation.x = Math.PI / 2; bodyM.position.z = -0.04; root.add(bodyM);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.14, 16), metal); barrel.rotation.x = Math.PI / 2; barrel.position.z = -0.17; root.add(barrel);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.04, 16), metal); tip.rotation.x = -Math.PI / 2; tip.position.z = -0.25; root.add(tip);
  const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 20), std('#fffbe0', { emissive: new THREE.Color('#ffd35a'), emissiveIntensity: 0.3 })); gauge.position.set(0, 0.035, -0.02); root.add(gauge);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.006, 8, 24), std(PAL.helmet, { emissive: new THREE.Color(PAL.helmet), emissiveIntensity: 0.3 })); ring.position.z = -0.115; root.add(ring);
  // 握る手（12/9: 一人称のノズルに手が無く、送気しても手が動かなかった）。指 4 本がグリップを巻き、親指を上にかける
  const glove = std(PAL.glove, { roughness: 0.7 });
  const hand = new THREE.Group(); hand.position.set(0, -0.035, 0.03); hand.rotation.x = 0.35; root.add(hand);
  const palm = new THREE.Mesh(sphere(0.034, 14, 10), glove); palm.scale.set(0.95, 1.35, 0.7); palm.position.set(0.022, 0, 0.014); hand.add(palm);
  // 12/9: 指は 2 節（付け根・先）に分け、1 本おきに濃淡を変え、指の間をあけて一本ずつ読めるように。手首にカフ
  const gloveDk = std(new THREE.Color(PAL.glove).multiplyScalar(0.78), { roughness: 0.75 });
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.014, 16), gloveDk); cuff.rotation.x = Math.PI / 2; cuff.position.set(0.024, -0.018, 0.045); hand.add(cuff);
  // 自走 153 回目: 手首の先が平らな円で切れて見えたので、作業着の袖でつなぐ（カフから手前・少し下へ太くなりながら画面の外まで伸び、袖口に折り返しの帯）
  const suitM = std(PAL.suit, { roughness: 0.85 }), suitDk = std(PAL.suitDark, { roughness: 0.85 });
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.029, 0.16, 16, 1, true), suitM); sleeve.material.side = THREE.DoubleSide;
  sleeve.rotation.x = Math.PI / 2 + 0.18; sleeve.position.set(0.026, -0.032, 0.045 + 0.08); hand.add(sleeve);
  const sleeveBand = new THREE.Mesh(new THREE.TorusGeometry(0.029, 0.006, 8, 20), suitDk); sleeveBand.position.set(0.024, -0.019, 0.05); hand.add(sleeveBand);
  const fingers = [];
  for (let i = 0; i < 4; i++) {
    const mat = i % 2 ? gloveDk : glove, len = [0.026, 0.029, 0.027, 0.022][i];
    const f = new THREE.Group(); f.position.set(0.042, 0.038 - i * 0.025, -0.004); hand.add(f);
    const m = new THREE.Mesh(G('nfinger1', () => new THREE.CapsuleGeometry(0.0092, 0.022, 4, 8)), mat); m.rotation.z = Math.PI / 2; m.position.x = -0.017; m.scale.y = len / 0.026; f.add(m);
    const knuckle = new THREE.Mesh(sphere(0.0098, 10, 8), mat); knuckle.position.x = -0.001; f.add(knuckle);
    const tip = new THREE.Group(); tip.position.x = -0.034 * len / 0.026; f.add(tip);
    const d = new THREE.Mesh(G('nfinger2', () => new THREE.CapsuleGeometry(0.0088, 0.014, 4, 8)), mat); d.rotation.z = Math.PI / 2; d.position.x = -0.011; tip.add(d);
    f.rotation.y = -0.9; f.userData.tip = tip; fingers.push(f);
  }
  const thumb = new THREE.Group(); thumb.position.set(0.02, 0.05, 0.02); hand.add(thumb);
  const tm = new THREE.Mesh(G('nthumb', () => new THREE.CapsuleGeometry(0.011, 0.028, 4, 8)), gloveDk); tm.rotation.x = Math.PI / 2; tm.position.z = -0.018; thumb.add(tm);
  root.userData = { gauge, ring, muzzle: new THREE.Vector3(0, 0, -0.27), hand, fingers, thumb, sleeve };
  poseNozzleHand(root, 0);
  return root;
}
// 握りの強さ k: 0（軽く握る）〜 1（ぎゅっ）。指が曲がり込み、手のひらが縮み、親指が押し下がる
export function poseNozzleHand(noz, k) {
  const u = noz.userData; if (!u.fingers) return;
  u.fingers.forEach((f, i) => { f.rotation.y = -1.35 + 0.25 * k + i * 0.04; if (f.userData.tip) f.userData.tip.rotation.y = 0.75 + 0.75 * k + i * 0.04; }); // 付け根でグリップの前へ回し、先の節でグリップを巻き込む（12/9）
  u.thumb.rotation.x = 0.25 + 0.45 * k;
  u.hand.scale.set((1 - 0.1 * k) * (u.mirror ? -1 : 1), 1, 1 - 0.06 * k); // mirror: 指の並びをカメラ側（左）へ
}

// ---------- 主人公「ポンプ隊員」（紹介画面用。プレイ中は一人称なので体は出さない） ----------
// 2D の絵と同じ配色: 黄色いヘルメットとヘッドランプ、大きな目、緑のつなぎ、背中の赤い空気タンク、手元のノズル
const HIP_Y = 0.47;
// 3D の主人公の足首（12/9 自走 132 回目: 靴が脚にくっついたまま脚と一緒に傾き、着地で平らにならなかった）。
// 脚の振り rot = sin(ph)*0.5（+ で足が後ろ）。接地中（cos(ph) ≥ 0）は靴を地面と平らに保ち、着地直後はつま先が上から下り、
// 接地の終わりにかかとが上がる（蹴り出し、つま先下 0.5 rad）。振り出しはつま先下から戻り、着地前につま先が上がる（0.3 rad）。
// 返り値は脚に対する足首の角度（rad、+ でつま先が下がる）
export function heroAnkle(ph) {
  const sn = Math.sin(ph), c = Math.cos(ph), rot = sn * 0.5;
  const extra = c >= 0 ? (sn > 0.5 ? (sn - 0.5) : sn < -0.7 ? -(-sn - 0.7) : 0) : (sn > 0 ? 0.5 * sn : 0.3 * sn);
  return -rot + extra;
}
// 自走 140 回目: 紹介画面の主人公は足踏みのまま（体が進まず靴が床の上を滑って見えた）。接地中の脚（cos(ph) ≥ 0 は左脚）の
// 足首が床に止まるよう、体の進んだ量を脚の角度から逆算する。L = 腰の付け根から足首まで（0.27）。返り値は +Z（正面）へ進んだ量（モデルの単位）
export const HERO_LEG_L = 0.27;
export function heroStride(ph, L = HERO_LEG_L) {
  const A = Math.sin(0.5), n = Math.floor((ph + Math.PI / 2) / Math.PI), a = Math.sin(0.5 * Math.sin(ph));
  return n * 2 * L * A + L * (A + (n % 2 ? -a : a));
}
// 紹介画面の「歩く」T 秒（t0 から）: その場で小さな円を 1 周歩いて元の位置・向きへ戻る（画面の端とメニューの板の間に収まり、
// 横顔・後ろ姿も見せる）。円周 = T 秒に進む距離なので、接地中の足は進む向きに滑らない。
// 返り値 { x, z: 位置のずれ（モデルの単位。+x 右・+z 手前）, yaw: 体の向き（0 で手前を向く）, r: 半径 }
export function heroCastWalk(t, t0, T = 2.2, side = 1) { // 手前へ歩き出し、円の中心は side（-1 で左）。円は出発点の片側だけに収まる
  const S = (x) => heroStride(x * 9), s0 = S(t0), D = S(t0 + T) - s0, r = D / (2 * Math.PI);
  const th = 2 * Math.PI * Math.min(1, Math.max(0, (S(t) - s0) / D));
  return { x: side * r * (1 - Math.cos(th)), z: r * Math.sin(th), yaw: side * th, r };
}
// 上半身の傾き（2D の主人公と同じ考え方）。走ると前へ 0.1〜0.16 rad（着地で深く）、頭は体の傾きに 0.1 秒遅れて
// その 6 割を打ち消し、目線を水平に保つ。送気の押し込みでは少し後ろへ反る。返り値 { lean, head }（rad、+ が前）
export function heroLean(mode, t, k = 0) {
  if (mode === 'walk') { const lean = 0.13 + 0.03 * Math.abs(Math.sin(t * 9)) ; return { lean, head: -0.6 * (0.13 + 0.03 * Math.abs(Math.sin((t - 0.1) * 9))) }; }
  if (mode === 'pump') return { lean: -0.06 * k, head: 0.03 * k };
  return { lean: 0, head: 0 };
}
export function makeHero() {
  const root = new THREE.Group(); root.name = 'hero';
  const body = new THREE.Group(); root.add(body);
  const suit = std(PAL.suit, { roughness: 0.6 }), suitD = std(PAL.suitDark, { roughness: 0.65 });
  const skin = std(PAL.skin, { roughness: 0.5 }), ink = std(INK, { roughness: 0.2 }), white = std('#ffffff', { roughness: 0.25 });
  const helmet = std(PAL.helmet, { roughness: 0.35, emissive: new THREE.Color(PAL.helmet), emissiveIntensity: 0.08 });
  const boot = std(PAL.boot, { roughness: 0.7 }), glove = std(PAL.glove, { roughness: 0.7 });
  const tankM = std(PAL.tank, { roughness: 0.35 }), metal = std(PAL.metal, { metalness: 0.6, roughness: 0.3 });
  const legs = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(s * 0.12, 0.34, 0); body.add(leg);
    const l = new THREE.Mesh(G('hleg', () => new THREE.CapsuleGeometry(0.085, 0.16, 4, 12)), suitD); l.position.y = -0.12; leg.add(l);
    const ank = new THREE.Group(); ank.position.set(0, -0.27, 0); leg.add(ank); // 12/9: 足首（靴は足首で曲がる）
    const b = new THREE.Mesh(sphere(0.12, 16, 12), boot); b.scale.set(1, 0.6, 1.35); b.position.set(0, 0, 0.04); ank.add(b);
    leg.userData.ankle = ank; legs.push(leg);
  }
  const torso = new THREE.Mesh(G('htorso', () => new THREE.CapsuleGeometry(0.24, 0.2, 6, 20)), suit); torso.position.y = 0.6; body.add(torso);
  const belt = new THREE.Mesh(G('hbelt', () => new THREE.TorusGeometry(0.235, 0.03, 8, 28)), std('#4a3020', { roughness: 0.7 })); belt.rotation.x = Math.PI / 2; belt.position.y = 0.5; body.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.03), std(PAL.helmet, { metalness: 0.4, roughness: 0.3 })); buckle.position.set(0, 0.5, 0.25); body.add(buckle);
  // 12/9 自走 131 回目: 上半身（胴・タンク・腕・頭）は腰（高さ 0.47）を支点に傾く。脚とベルトは傾けない
  const upper = new THREE.Group(); upper.position.y = HIP_Y; body.add(upper);
  const up = (m) => { body.remove(m); m.position.y -= HIP_Y; upper.add(m); return m; };
  up(torso);
  // 背中の空気タンク
  const tank = new THREE.Group(); tank.position.set(0, 0.68 - HIP_Y, -0.28); upper.add(tank);
  const tk = new THREE.Mesh(G('htank', () => new THREE.CapsuleGeometry(0.11, 0.26, 6, 16)), tankM); tank.add(tk);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.06, 12), metal); cap.position.y = 0.25; tank.add(cap);
  const band = new THREE.Mesh(G('hband', () => new THREE.TorusGeometry(0.112, 0.015, 6, 20)), metal); band.rotation.x = Math.PI / 2; tank.add(band);
  // 腕（右手にノズル）
  const arms = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group(); arm.position.set(s * 0.29, 0.74 - HIP_Y, 0); upper.add(arm);
    const a = new THREE.Mesh(G('harm', () => new THREE.CapsuleGeometry(0.065, 0.16, 4, 10)), suit); a.position.y = -0.12; arm.add(a);
    const h = new THREE.Mesh(sphere(0.075, 12, 10), glove); h.position.y = -0.26; arm.add(h);
    arms.push(arm);
  }
  const noz = makeNozzle(); noz.scale.setScalar(1.6); noz.position.set(0, -0.28, 0.08); noz.rotation.set(0, Math.PI, 0); arms[1].add(noz);
  // 頭
  const head = new THREE.Group(); head.position.y = 1.07 - HIP_Y; upper.add(head);
  const face = new THREE.Mesh(sphere(0.3, 32, 24), skin); head.add(face);
  const eyes = [];
  for (const s of [-1, 1]) {
    const eg = new THREE.Group(); eg.position.set(s * 0.11, -0.01, 0.26); head.add(eg);
    const w = new THREE.Mesh(sphere(0.085, 20, 14), white); w.scale.set(0.85, 1.1, 0.5); eg.add(w);
    const p = new THREE.Mesh(sphere(0.045, 14, 10), ink); p.position.z = 0.035; eg.add(p);
    const hl = new THREE.Mesh(sphere(0.014, 8, 6), white); hl.position.set(0.015, 0.025, 0.07); eg.add(hl);
    eyes.push(eg);
    const ck = new THREE.Mesh(sphere(0.05, 12, 8), std(PAL.blush, { transparent: true, opacity: 0.6 })); ck.scale.set(1, 0.6, 0.3); ck.position.set(s * 0.19, -0.1, 0.23); head.add(ck);
  }
  const mouth = new THREE.Mesh(G('hmouth', () => new THREE.TorusGeometry(0.04, 0.012, 6, 16, Math.PI)), ink); mouth.rotation.z = Math.PI; mouth.position.set(0, -0.13, 0.27); head.add(mouth);
  // ヘルメットとヘッドランプ
  const dome = new THREE.Mesh(G('hdome', () => new THREE.SphereGeometry(0.33, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2)), helmet); dome.position.y = 0.04; head.add(dome);
  const brim = new THREE.Mesh(G('hbrim', () => new THREE.CylinderGeometry(0.37, 0.37, 0.035, 32)), std(PAL.helmetDark, { roughness: 0.4 })); brim.position.set(0, 0.04, 0.03); head.add(brim);
  const ridge = new THREE.Mesh(G('hridge', () => new THREE.TorusGeometry(0.33, 0.022, 8, 32, Math.PI)), std(PAL.helmetDark, { roughness: 0.4 })); ridge.rotation.y = Math.PI / 2; ridge.position.y = 0.04; head.add(ridge);
  const lampG = new THREE.Group(); lampG.position.set(0, 0.15, 0.345); head.add(lampG);
  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 20), metal); housing.rotation.x = Math.PI / 2; lampG.add(housing);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.048, 20), new THREE.MeshBasicMaterial({ color: PAL.lamp })); lens.position.z = 0.027; lampG.add(lens);
  root.userData = { body, upper, legs, arms, head, eyes, noz, tank, hs: {} };
  return root;
}
// しぐさ: mode 'wait' | 'walk' | 'pump'
export function poseHero(o, mode, t) {
  const u = o.userData;
  const walk = mode === 'walk' ? Math.sin(t * 9) : 0;
  u.legs[0].rotation.x = walk * 0.5; u.legs[1].rotation.x = -walk * 0.5;
  u.legs.forEach((l, i) => { if (l.userData.ankle) l.userData.ankle.rotation.x = mode === 'walk' ? heroAnkle(t * 9 + (i ? Math.PI : 0)) : 0; });
  u.arms[0].rotation.x = -walk * 0.4;
  u.body.position.y = mode === 'walk' ? Math.abs(Math.sin(t * 9)) * 0.03 : Math.sin(t * 2) * 0.01;
  const pk = mode === 'pump' ? Math.max(0, Math.sin(t * 7)) : 0;
  if (mode === 'pump') { u.arms[1].rotation.set(-1.25 - 0.08 * pk, 0, 0); u.tank.scale.setScalar(1 - 0.04 * pk); }
  else { u.arms[1].rotation.set(mode === 'walk' ? walk * 0.4 - 0.5 : -0.9, 0, 0); u.tank.scale.setScalar(1); }
  u.body.rotation.x = 0;
  // 12/9: 上半身だけ傾け、頭は打ち消して水平に。モードが変わっても 0.15 秒の時定数でつなぐ
  const L = heroLean(mode, t, pk), hs = u.hs || (u.hs = {}), dt = hs.t === undefined || t < hs.t || t - hs.t > 0.2 ? 1 : 1 - Math.exp(-(t - hs.t) / 0.15);
  hs.t = t; hs.lean = (hs.lean ?? L.lean) + (L.lean - (hs.lean ?? L.lean)) * dt; hs.head = (hs.head ?? L.head) + (L.head - (hs.head ?? L.head)) * dt;
  if (u.upper) u.upper.rotation.x = hs.lean;
  u.head.rotation.x = hs.head;
  u.head.rotation.y = mode === 'wait' ? Math.sin(t * 0.8) * 0.25 : 0;
  const blink = 0.15 + 0.85 * blinkOpen(t, 0.37); for (const e of u.eyes) e.scale.y = blink;
}
