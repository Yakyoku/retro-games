// 月影の魔城 — 3D モデル（すべて計算で組み立てる。外部モデル・既存作品の造形は使わない）
// 2D 版と同じ造形の意図（兜の羽根・青いマント・角・翼・牙・骨）を立体にした。骨格は shared/anim.js のポーズで動かす。
// 座標: 1u = 1 タイル。足元が原点、+x が向いている方向、+y 上、+z 手前（カメラ側）。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { knightPose, BONES, BALL, footFlex, enemyAnim, beastLegs, beastLegJoints, beastArch, BEAST_LEG, bipedLegs, BIPED, BIPED3, bipedLeg3, ANTIC, bossDeath, bossIntro, bossLegs, MOOD_EYE, KIAI, visorBreath } from '../shared/anim.js';

const V = (x, y) => new THREE.Vector2(x, y);
const TAU = Math.PI * 2;
export const MAT = {};
export function makeMaterials(envMap) {
  const std = (o) => new THREE.MeshStandardMaterial({ envMap, envMapIntensity: 1, ...o });
  Object.assign(MAT, {
    steel: std({ color: 0xc4ccd8, metalness: 0.95, roughness: 0.22 }),
    steelDark: std({ color: 0x5c6880, metalness: 0.9, roughness: 0.36 }),
    gold: std({ color: 0xd8b25a, metalness: 0.9, roughness: 0.3 }),
    cape: std({ color: 0x2a48b0, roughness: 0.75, side: THREE.DoubleSide }),
    plume: std({ color: 0xe8442c, roughness: 0.7 }),
    tunic: std({ color: 0xb03434, roughness: 0.85 }),
    trousers: std({ color: 0x3a3242, roughness: 0.9 }),
    skin: std({ color: 0xf0c8a0, roughness: 0.7 }),
    hair: std({ color: 0x5a3a22, roughness: 0.9 }),
    leather: std({ color: 0x4a3322, roughness: 0.8 }),
    visor: std({ color: 0x0a0d14, roughness: 0.5 }),
    eyeGlow: new THREE.MeshBasicMaterial({ color: 0xffe14d }),
    eyeRed: new THREE.MeshBasicMaterial({ color: 0xff4030 }),
    eyeGreen: new THREE.MeshBasicMaterial({ color: 0xd8ff6a }),
    eyeBlue: new THREE.MeshBasicMaterial({ color: 0xa8dcff }),
    ghoul: std({ color: 0x7f9a78, roughness: 0.9 }), ghoulDark: std({ color: 0x4a5f48, roughness: 0.9 }), rag: std({ color: 0x3d2f3a, roughness: 1, side: THREE.DoubleSide }),
    bone: std({ color: 0xe8e0c8, roughness: 0.6 }), boneDark: std({ color: 0xa89e84, roughness: 0.7 }), socket: std({ color: 0x1a1010, roughness: 1 }),
    imp: std({ color: 0xc8384a, roughness: 0.6 }), wing: std({ color: 0x4a1a3e, roughness: 0.8, side: THREE.DoubleSide }), horn: std({ color: 0xf0dcb0, roughness: 0.5 }),
    fur: std({ color: 0x3a2c34, roughness: 1 }), furDark: std({ color: 0x1e161a, roughness: 1 }), tusk: std({ color: 0xf4ecd6, roughness: 0.4 }),
    robe: std({ color: 0x5a3590, roughness: 0.85, side: THREE.DoubleSide }), mask: std({ color: 0xe8dcc0, roughness: 0.5 }),
    frog: std({ color: 0x6aaf3e, roughness: 0.55 }), belly: std({ color: 0xe8d27a, roughness: 0.6 }),
    brute: std({ color: 0x7a5a5a, roughness: 0.8 }), iron: std({ color: 0x8a949e, metalness: 0.8, roughness: 0.45 }),
    stone: std({ color: 0x8d8a96, roughness: 0.95 }), stoneDark: std({ color: 0x4c4a56, roughness: 1 }),
    wood: std({ color: 0x7a5a34, roughness: 0.85 }), straw: std({ color: 0xb89a50, roughness: 0.9 }),
    coat: std({ color: 0x5a4a3a, roughness: 0.95 }), witch: std({ color: 0x2a1d48, roughness: 0.85, side: THREE.DoubleSide }), hag: std({ color: 0x9ac08a, roughness: 0.7 }),
    swamp: std({ color: 0x3f7a74, roughness: 0.5 }), swampBelly: std({ color: 0xc8c890, roughness: 0.6 }),
    bronze: std({ color: 0xc88a3a, metalness: 0.7, roughness: 0.4, side: THREE.DoubleSide }),
    blackIron: std({ color: 0x2a2228, metalness: 0.7, roughness: 0.45 }), ember: new THREE.MeshBasicMaterial({ color: 0xff7a2a }),
    coatDark: std({ color: 0x3a2e26, roughness: 1, side: THREE.DoubleSide }), patch: std({ color: 0x6e5a2e, roughness: 1 }), rust: std({ color: 0x8a4a2a, metalness: 0.5, roughness: 0.7 }),
    rope: std({ color: 0x9a8058, roughness: 1 }), witchLight: std({ color: 0x4a2e70, roughness: 0.8, side: THREE.DoubleSide }), hair2: std({ color: 0x8a8a9a, roughness: 0.9 }),
    swampDark: std({ color: 0x24504c, roughness: 0.45 }), slime: std({ color: 0x9ad8a0, roughness: 0.15, transparent: true, opacity: 0.55 }), gum: std({ color: 0x8a2a3a, roughness: 0.6 }),
    bronzeDark: std({ color: 0x7a4a1e, metalness: 0.7, roughness: 0.5, side: THREE.DoubleSide }),
    lordLining: std({ color: 0x8a1a2a, roughness: 0.7, side: THREE.DoubleSide }), lava: new THREE.MeshBasicMaterial({ color: 0xffb040 }),
    flame: new THREE.MeshBasicMaterial({ color: 0xff6a20, transparent: true, opacity: 0.7, depthWrite: false }),
    lordRobe: std({ color: 0x2a1a4a, roughness: 0.8, side: THREE.DoubleSide }), lordFace: std({ color: 0xd8d0e8, roughness: 0.5 }),
    flash: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }),
  });
  return MAT;
}
// 被弾で白く光らせる（全メッシュの emissive を一時的に上げる）
export function setFlash(group, k) {
  if (group.userData.flashK === k) return;
  group.userData.flashK = k;
  group.traverse((o) => {
    if (!o.isMesh || !o.material || !o.material.emissive) return;
    if (!o.userData.ownMat) { o.material = o.material.clone(); o.userData.ownMat = true; }
    o.material.emissive.setRGB(k, k, k);
  });
}
const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; return m; };
const pivot = (parent, x, y, z = 0) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };
const cap = (r, len, mat) => { const g = new THREE.CapsuleGeometry(r, Math.max(0.001, len - 2 * r), 4, 10); g.translate(0, -len / 2, 0); return mesh(g, mat); };
const lathe = (pts, mat, seg = 18) => mesh(new THREE.LatheGeometry(pts.map(([x, y]) => V(x, y)), seg), mat);
const sph = (r, mat, sx = 1, sy = 1, sz = 1) => { const m = mesh(new THREE.SphereGeometry(r, 16, 12), mat); m.scale.set(sx, sy, sz); return m; };
const cone = (r, h, mat, seg = 10) => { const g = new THREE.ConeGeometry(r, h, seg); g.translate(0, h / 2, 0); return mesh(g, mat); };
function extrude(shape, depth, mat, bevel = 0.02) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, -depth / 2);
  return mesh(g, mat);
}
// 板金の帯（開いた円筒を前後につぶす）と金の縁取り
const band = (r0, r1, h, mat, sz = 0.78, seg = 20) => { const m = mesh(new THREE.CylinderGeometry(r0, r1, h, seg, 1, true), mat); m.scale.z = sz; return m; };
const rim = (r, t, mat, sz = 0.78) => { const m = mesh(new THREE.TorusGeometry(r, t, 6, 24), mat); m.rotation.x = Math.PI / 2; m.scale.y = sz; return m; };
// 曲線に沿った管（羽根・角など）
const tube = (pts, r, mat, seg = 16, taper = true) => {
  const c = new THREE.CatmullRomCurve3(pts.map(([x, y, z = 0]) => new THREE.Vector3(x, y, z)));
  const g = new THREE.TubeGeometry(c, seg, r, 8, false);
  if (taper) { const a = g.attributes.position, n = g.attributes.normal; // 先へ行くほど細く
    for (let i = 0; i < a.count; i++) { const k = Math.floor(i / 9) / seg, f = 1 - 0.85 * k; const cp = c.getPointAt(Math.min(1, k));
      a.setXYZ(i, cp.x + (a.getX(i) - cp.x) * f, cp.y + (a.getY(i) - cp.y) * f, cp.z + (a.getZ(i) - cp.z) * f); } a.needsUpdate = true; g.computeVertexNormals(); }
  return mesh(g, mat);
};
const shapeOf = (pts) => { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]); s.closePath(); return s; };

// ================================================================ 騎士
export function buildKnight() {
  const root = new THREE.Group(); root.name = 'knight';
  const body = pivot(root, 0, 0.78); // 腰
  const parts = { root, body };
  // 脚: 腿 → すね → 足
  const leg = (side) => {
    const hip = pivot(body, 0, 0, side * 0.1);
    const thighA = cap(0.1, BONES.thigh, MAT.steel), thighC = cap(0.085, BONES.thigh, MAT.trousers); hip.add(thighA, thighC);
    const knee = pivot(hip, 0, -BONES.thigh);
    const kneeCap = sph(0.085, MAT.steel, 1, 0.9, 1); kneeCap.position.x = 0.04; knee.add(kneeCap);
    const kneeWing = mesh(new THREE.SphereGeometry(0.1, 12, 8, 0, Math.PI, 0, Math.PI * 0.5), MAT.steelDark); kneeWing.rotation.set(0, Math.PI / 2, -0.4); kneeWing.scale.set(1.15, 0.7, 0.35); kneeWing.position.x = 0.07; knee.add(kneeWing);
    const kneeStud = sph(0.022, MAT.gold); kneeStud.position.set(0.125, 0, 0); knee.add(kneeStud);
    const greaveRim = rim(0.094, 0.012, MAT.gold, 1); greaveRim.position.y = -0.04; knee.add(greaveRim);
    const thighRim = rim(0.1, 0.011, MAT.gold, 1); thighRim.position.y = -BONES.thigh * 0.15; hip.add(thighRim);
    const shinA = cap(0.09, BONES.shin, MAT.steel), shinC = cap(0.075, BONES.shin, MAT.trousers); knee.add(shinA, shinC);
    const foot = pivot(knee, 0, -BONES.shin);
    // 足は母指球（足首から BALL 前・足の裏）で折れる: 後ろ（かかと〜母指球）は foot、前（母指球〜つま先）は ball に付ける
    const s = shapeOf([[-0.08, 0.04], [0.12, 0.06], [0.135, -0.06], [-0.09, -0.06]]), sf = shapeOf([[-0.01, 0.12], [0.08, 0.06], [0.07, 0.0], [0.0, 0.0]]);
    const ball = pivot(foot, BALL, -0.06);
    const footA = extrude(s, 0.12, MAT.steelDark, 0.015), footC = extrude(s, 0.11, MAT.leather, 0.01); foot.add(footA, footC);
    const foreA = extrude(sf, 0.12, MAT.steel, 0.015), foreC = extrude(sf, 0.11, MAT.leather, 0.01); ball.add(foreA, foreC);
    const toe = [];
    for (let i = 0; i < 3; i++) { const l = mesh(new THREE.CylinderGeometry(0.062, 0.066, 0.035, 12, 1, false, -Math.PI / 2, Math.PI), MAT.steel); l.rotation.z = Math.PI / 2 - 0.25 - i * 0.12; const x = 0.06 + i * 0.045, y = 0.0 - i * 0.012;
      if (x > BALL - 0.02) { l.position.set(x - BALL, y + 0.06, 0); ball.add(l); } else { l.position.set(x, y, 0); foot.add(l); } l.scale.set(1, 1, 0.95); toe.push(l); }
    return { hip, knee, foot, ball, armor: [thighA, shinA, kneeCap, footA, foreA, kneeWing, kneeStud, greaveRim, thighRim, ...toe], cloth: [thighC, shinC, footC, foreC] };
  };
  parts.legF = leg(1); parts.legB = leg(-1);
  // 胴: 胸当て（回転体を前後につぶす）と草摺
  const torso = pivot(body, 0, 0);
  parts.torso = torso;
  const chest = lathe([[0.0, 0.0], [0.17, 0.02], [0.21, 0.12], [0.24, 0.3], [0.23, 0.42], [0.16, 0.5], [0.0, 0.52]], MAT.steel, 20); chest.scale.set(1, 1, 0.72); torso.add(chest);
  const ridge = mesh(new THREE.BoxGeometry(0.03, 0.34, 0.03), MAT.gold, 0.2, 0.25, 0); ridge.rotation.z = -0.15; torso.add(ridge);
  const faulds = [];
  for (let i = 0; i < 2; i++) { const f = mesh(new THREE.CylinderGeometry(0.21 + i * 0.02, 0.23 + i * 0.03, 0.09, 18, 1, true), MAT.steelDark, 0, -0.02 - i * 0.08, 0); f.scale.z = 0.75; f.material = MAT.steelDark; torso.add(f); faulds.push(f); }
  const belt = mesh(new THREE.TorusGeometry(0.2, 0.02, 6, 20), MAT.leather, 0, 0.04, 0); belt.rotation.x = Math.PI / 2; belt.scale.y = 0.75; torso.add(belt);
  const tunic = lathe([[0.0, -0.12], [0.2, -0.12], [0.21, 0.2], [0.2, 0.45], [0.12, 0.5], [0, 0.5]], MAT.tunic, 16); tunic.scale.z = 0.7; torso.add(tunic);
  const neckRim = rim(0.15, 0.018, MAT.gold, 0.72); neckRim.position.y = 0.49; torso.add(neckRim);
  const gorget = []; for (let i = 0; i < 3; i++) { const b = band(0.13 - i * 0.012, 0.16 - i * 0.012, 0.045, MAT.steel, 0.85, 18); b.position.y = 0.5 + i * 0.035; torso.add(b); gorget.push(b); }
  const plack = lathe([[0.0, 0.0], [0.2, 0.02], [0.23, 0.12], [0.21, 0.2], [0.0, 0.22]], MAT.steelDark, 20); plack.scale.set(1.03, 1, 0.76); plack.position.y = 0.0; torso.add(plack);
  const plackRim = rim(0.215, 0.012, MAT.gold, 0.76); plackRim.position.y = 0.2; torso.add(plackRim);
  const studs = []; for (const z of [-0.09, 0.09]) for (const y of [0.3, 0.4]) { const st = sph(0.016, MAT.gold); st.position.set(0.21, y, z); torso.add(st); studs.push(st); }
  const emblem = extrude(shapeOf([[0, 0.07], [0.05, 0.02], [0.035, -0.06], [0, -0.08], [-0.035, -0.06], [-0.05, 0.02]]), 0.015, MAT.gold, 0.006); emblem.rotation.y = Math.PI / 2; emblem.position.set(0.235, 0.3, 0); torso.add(emblem);
  parts.armorTorso = [chest, ridge, ...faulds, belt, neckRim, ...gorget, plack, plackRim, ...studs, emblem]; parts.clothTorso = [tunic];
  // 肩と腕
  const neck = pivot(torso, 0, BONES.torso);
  parts.neck = neck;
  const arm = (side) => {
    const sh = pivot(torso, 0.0, BONES.torso * 0.88, side * 0.2);
    const pauldron = mesh(new THREE.SphereGeometry(0.13, 16, 10, 0, TAU, 0, Math.PI * 0.55), MAT.steel); pauldron.scale.set(1.15, 0.95, 1.05); sh.add(pauldron);
    const lames = []; for (let i = 0; i < 2; i++) { const l = band(0.135 - i * 0.012, 0.15 - i * 0.012, 0.05, i ? MAT.steel : MAT.steelDark, 1, 16); l.position.y = -0.03 - i * 0.045; sh.add(l); lames.push(l); }
    const pRim = rim(0.15, 0.012, MAT.gold, 1); pRim.position.y = -0.055; sh.add(pRim);
    const pStud = sph(0.02, MAT.gold); pStud.position.set(0, 0.12, side * 0.04); sh.add(pStud);
    const upA = cap(0.075, BONES.upper, MAT.steel), upC = cap(0.07, BONES.upper, MAT.skin); sh.add(upA, upC);
    const el = pivot(sh, 0, -BONES.upper);
    const foA = cap(0.07, BONES.fore, MAT.steelDark), foC = cap(0.062, BONES.fore, MAT.skin); el.add(foA, foC);
    const hand = pivot(el, 0, -BONES.fore);
    const gA = sph(0.07, MAT.steelDark, 1, 1.1, 1), gC = sph(0.06, MAT.skin); hand.add(gA, gC);
    const couter = sph(0.07, MAT.steel, 1, 0.85, 1); couter.position.x = -0.03; el.add(couter);
    const cFan = mesh(new THREE.SphereGeometry(0.08, 10, 8, 0, Math.PI, 0, Math.PI * 0.5), MAT.steelDark); cFan.rotation.set(0, -Math.PI / 2, 0.5); cFan.scale.set(1, 0.6, 0.3); cFan.position.x = -0.06; el.add(cFan);
    const cuff = band(0.07, 0.095, 0.08, MAT.steel, 1, 14); cuff.position.y = -BONES.fore * 0.82; el.add(cuff);
    const cuffRim = rim(0.095, 0.01, MAT.gold, 1); cuffRim.position.y = -BONES.fore * 0.82 - 0.04; el.add(cuffRim);
    return { sh, el, hand, armor: [pauldron, upA, foA, gA, ...lames, pRim, pStud, couter, cFan, cuff, cuffRim], cloth: [upC, foC, gC] };
  };
  parts.armF = arm(1); parts.armB = arm(-1);
  // 頭: 兜（丸い鉢＋面頬＋のぞき穴＋羽根）と素顔
  const head = pivot(neck, 0, 0.17);
  parts.head = head;
  const helm = lathe([[0, -0.2], [0.17, -0.2], [0.22, -0.08], [0.23, 0.06], [0.19, 0.18], [0.1, 0.24], [0, 0.25]], MAT.steel, 22); head.add(helm);
  const visorPlate = lathe([[0, -0.19], [0.12, -0.18], [0.16, -0.06], [0.14, 0.04], [0.0, 0.06]], MAT.steel, 14); visorPlate.rotation.z = -Math.PI / 2; visorPlate.position.set(0.17, -0.02, 0); visorPlate.scale.set(1, 0.6, 1.4); head.add(visorPlate);
  const slit = mesh(new THREE.BoxGeometry(0.06, 0.035, 0.26), MAT.visor, 0.24, 0.0, 0); head.add(slit);
  const eye = mesh(new THREE.BoxGeometry(0.02, 0.012, 0.05), MAT.eyeBlue.clone(), 0.27, 0.0, 0.05); head.add(eye); // 表情で色を変えるので騎士ごとの材質
  const crest = extrude(shapeOf([[-0.2, 0.0], [-0.12, 0.2], [0.02, 0.27], [0.16, 0.18], [0.2, 0.06], [0.1, 0.1], [-0.08, 0.08]]), 0.025, MAT.steelDark, 0.008); crest.position.y = 0.02; head.add(crest);
  const helmRim = rim(0.18, 0.016, MAT.gold, 1); helmRim.position.y = -0.18; head.add(helmRim);
  const browBand = band(0.225, 0.23, 0.035, MAT.gold, 1, 22); browBand.position.y = 0.035; head.add(browBand);
  const breaths = []; for (let i = 0; i < 3; i++) for (const z of [-1, 1]) { const b = mesh(new THREE.BoxGeometry(0.02, 0.012, 0.035), MAT.visor, 0.235 - i * 0.006, -0.07 - i * 0.03, z * 0.06); b.rotation.y = z * 0.4; head.add(b); breaths.push(b); }
  const plumeG = new THREE.Group(); plumeG.position.set(0.04, 0.24, 0); head.add(plumeG);
  const plumeHolder = cone(0.03, 0.06, MAT.gold, 10); plumeHolder.position.y = -0.03; plumeG.add(plumeHolder);
  for (let i = 0; i < 7; i++) { const z = (i - 3) * 0.022, s = 1 - Math.abs(i - 3) * 0.1;
    const f = tube([[0, 0.02, z * 0.3], [-0.06 * s, 0.15 * s, z], [-0.22 * s, 0.2 * s, z * 1.3], [-0.38 * s, 0.1 * s, z * 1.5], [-0.46 * s, -0.04 * s, z * 1.6]], 0.034, MAT.plume, 18); plumeG.add(f); }
  const face = sph(0.19, MAT.skin, 1, 1.05, 0.95); face.position.set(0.02, 0.0, 0); head.add(face);
  const hair = sph(0.2, MAT.hair, 1, 0.7, 0.98); hair.position.set(-0.03, 0.08, 0); head.add(hair);
  const eyeL = sph(0.03, MAT.visor); eyeL.position.set(0.18, 0.04, 0.07); head.add(eyeL);
  const nose = sph(0.04, MAT.skin); nose.position.set(0.21, -0.01, 0); head.add(nose);
  const mouthB = sph(0.03, MAT.socket); mouthB.position.set(0.19, -0.075, 0.03); mouthB.scale.set(0.5, 0.25, 1.2); head.add(mouthB); // 素顔の口（P.mouth で縦に開く）
  parts.armorHead = [helm, visorPlate, slit, eye, plumeG, crest, helmRim, browBand, ...breaths]; parts.clothHead = [face, hair, eyeL, nose, mouthB]; parts.mouthB = mouthB;
  parts.plume = plumeG; parts.eyeGlow = eye; parts.eyeL = eyeL;
  { const pf = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), KIAI.n); pf.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < KIAI.n; i++) pf.setColorAt(i, new THREE.Color(0, 0, 0)); pf.castShadow = false; pf.visible = false; pf.frustumCulled = false; head.add(pf); parts.puffs = pf; } // 兜の気合の白い息（visorBreath）
  // マント（頂点を毎フレーム曲げる 4×8 の板）
  const capeGeo = new THREE.PlaneGeometry(0.44, 0.9, 6, 14); capeGeo.translate(0, -0.425, 0);
  const capeM = mesh(capeGeo, MAT.cape); capeM.rotation.y = Math.PI / 2; capeM.position.set(-0.17, BONES.torso * 0.95, 0); torso.add(capeM);
  for (const z of [-1, 1]) { const cl = sph(0.032, MAT.gold, 1, 1, 0.6); cl.position.set(-0.05, BONES.torso * 0.97, z * 0.17); torso.add(cl); parts.armorTorso.push(cl); }
  parts.cape = capeM; parts.capeBase = capeGeo.attributes.position.array.slice();
  // 手に持つ武器（投げの瞬間に見せる）
  parts.held = {};
  for (const w of ['lance', 'dagger', 'axe', 'torch']) { const g = buildWeapon(w); g.rotation.z = Math.PI; g.scale.setScalar(0.8); g.visible = false; parts.armF.hand.add(g); parts.held[w] = g; }
  root.userData.parts = parts;
  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  mergeKnight(root, parts); smallNoShadow(root);
  return root;
}
// 小さな部品（鋲・目・爪など）は影を落とさない。影は輪郭だけで見分けがつかず、影の描画命令だけが増えるため
export function smallNoShadow(g, min = 0.09) {
  g.updateMatrixWorld(true); const v = new THREE.Vector3();
  g.traverse((o) => { if (!o.isMesh || !o.castShadow) return; if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); o.getWorldScale(v); if (o.geometry.boundingSphere.radius * Math.max(v.x, v.y, v.z) < min) o.castShadow = false; });
  return g;
}
// 騎士の部品（86 個）を、骨ごと・素材ごと・「鎧／服」の切り替えの組ごとに 1 つへまとめる。影の描画も同じ数だけ走るので、描画命令が半分以下になる（Quest 向け）
function mergeGroupOf(list) {
  const geos = list.map((m) => { m.updateMatrix(); let geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); geo.applyMatrix4(m.matrix);
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    if (!geo.attributes.normal) geo.computeVertexNormals();
    geo.morphAttributes = {}; return geo; });
  const merged = mergeGeometries(geos, false); geos.forEach((x) => x.dispose()); if (!merged) return null;
  const par = list[0].parent, m = new THREE.Mesh(merged, list[0].material); m.castShadow = true; m.visible = list[0].visible; par.add(m);
  for (const o of list) { par.remove(o); o.geometry.dispose(); }
  return m;
}
function mergeKnight(root, parts) {
  const lists = [];
  for (const l of [parts.legF, parts.legB, parts.armF, parts.armB]) if (l) { if (l.armor) lists.push([l, 'armor']); if (l.cloth) lists.push([l, 'cloth']); }
  for (const k of ['armorTorso', 'clothTorso', 'armorHead', 'clothHead']) if (parts[k]) lists.push([parts, k]);
  const inList = new Set(); lists.forEach(([o, k]) => o[k].forEach((m) => inList.add(m)));
  // 動かす・差し替える物（parts から参照される Object3D）は残す
  const keep = new Set(); const seen = new Set();
  const mark = (v, d) => { if (!v || d > 4 || seen.has(v)) return; if (typeof v !== 'object') return; seen.add(v); if (v.isObject3D) { keep.add(v); return; } if (Array.isArray(v)) v.forEach((x) => mark(x, d + 1)); else if (v.constructor === Object) Object.values(v).forEach((x) => mark(x, d + 1)); };
  mark(parts, 0);
  const groupBy = (arr) => { const mp = new Map(); for (const m of arr) { if (!m.isMesh || m.children.length || !m.parent) continue; const key = m.parent.uuid + '|' + (m.material ? m.material.uuid : 'none'); if (!mp.has(key)) mp.set(key, []); mp.get(key).push(m); } return [...mp.values()]; };
  // 1) 切り替えの組の中でまとめる
  for (const [o, k] of lists) { const out = o[k].filter((m) => !m.isMesh || m.children.length); for (const grp of groupBy(o[k])) { if (grp.length < 2) { out.push(...grp); continue; } const m = mergeGroupOf(grp); if (m) out.push(m); else out.push(...grp); } o[k] = out; }
  // 2) 切り替えも動きもしない部品をまとめる
  const rest = []; root.traverse((m) => { if (m.isMesh && !m.children.length && !inList.has(m) && !keep.has(m) && m.geometry && !m.geometry.morphAttributes?.position) rest.push(m); });
  const listed = new Set(); lists.forEach(([o, k]) => o[k].forEach((m) => listed.add(m)));
  for (const grp of groupBy(rest.filter((m) => !listed.has(m)))) if (grp.length >= 2) mergeGroupOf(grp);
}
const _pm = new THREE.Matrix4(), _pc = new THREE.Color();
export function poseKnight(model, p, time, weapon, pose) {
  const P = pose || knightPose(p, time), q = model.userData.parts;
  const armor = p.armor;
  for (const l of [q.legF, q.legB, q.armF, q.armB]) { l.armor.forEach((m) => (m.visible = armor)); l.cloth.forEach((m) => (m.visible = !armor)); }
  q.armorTorso.forEach((m) => (m.visible = armor)); q.clothTorso.forEach((m) => (m.visible = !armor));
  q.armorHead.forEach((m) => (m.visible = armor)); q.clothHead.forEach((m) => (m.visible = !armor));
  q.cape.visible = armor;
  q.body.position.y = P.hipY + P.bob; q.body.position.x = P.hipX || 0; // しゃがみは腰を後ろへ引く（前が +x）
  q.torso.rotation.z = -P.lean;
  q.body.rotation.y = P.pelvis || 0; q.torso.rotation.y = (P.twist || 0) - (P.pelvis || 0); // 骨盤（脚ごと）と肩の線は逆へ。胴は骨盤の子なので差だけ回す
  // // armF は z=+0.2 なので + で前の腕の肩が前へ。 // 走りの肩のひねり（2D は knightJoints の肩の前後）
  q.torso.scale.y = P.squash;
  q.head.rotation.z = -P.head * 0.6;
  q.head.rotation.y = -(P.twist || 0) - Math.PI * 0.85 * (P.lookBack || 0) * (P.lookBack || 0) * (3 - 2 * (P.lookBack || 0)); // 肩越しに振り向く（手前を通って後ろを見る）
  if (q.eyeGlow) { const b = 1 - 0.9 * (P.blink || 0), w = P.mood === 'brave' || P.mood === 'joy' || P.mood === 'win' || P.mood === 'effort' ? 1.5 : P.mood === 'hurt' || P.mood === 'sad' ? 0.6 : 1; q.eyeGlow.scale.set(1, b * (P.mood === 'brave' ? 0.7 : P.mood === 'sad' ? 0.55 : 1), w); q.eyeL.scale.y = b; // まばたき・構えは細く長くにらむ
    const c = MOOD_EYE[P.mood] || MOOD_EYE.calm; if (q.eyeGlow.material.userData.c !== c) { q.eyeGlow.material.color.set(c === MOOD_EYE.calm ? 0xa8dcff : c); q.eyeGlow.material.userData.c = c; } } // のぞき穴の光の色（喜び・勝ち 金・構え 橙・痛み 暗い）
  if (q.puffs) { const vb = armor ? visorBreath(P) : null, pf = q.puffs; pf.visible = !!vb; // 1 回の描画命令で 3 つ（加算なので色の明るさ＝濃さ）
    if (vb) { vb.puffs.forEach((f, i) => { _pm.makeScale(f.r, f.r, f.r * 1.6).setPosition(f.x, f.y, 0); pf.setMatrixAt(i, _pm); pf.setColorAt(i, _pc.setRGB(0.92 * f.a * 0.7, 0.95 * f.a * 0.7, f.a * 0.7)); }); pf.instanceMatrix.needsUpdate = true; pf.instanceColor.needsUpdate = true; }
    if (vb && q.eyeGlow && !(P.blink > 0.5)) { q.eyeGlow.scale.y *= 0.6 + 0.6 * vb.glow; q.eyeGlow.scale.z *= vb.glow; } } // 気合で光が太く長く
  if (q.mouthB) { const m = P.mouth || 0; q.mouthB.scale.set(0.5 + 0.4 * m, 0.25 + 1.1 * m, 1.2); }
  // 脚・腕（角度は「真下 0・前 +」。three の z 回転は反時計回りが + なので、そのまま前へ振れる）
  q.legF.hip.rotation.z = P.legF[0] + P.lean * 0; q.legF.knee.rotation.z = -P.legF[1];
  q.legB.hip.rotation.z = P.legB[0]; q.legB.knee.rotation.z = -P.legB[1];
  for (const [L, a, fl] of [[q.legF, P.ankF, P.flexF], [q.legB, P.ankB, P.flexB]]) { const F = footFlex(a || 0, fl || 0); // かかとを上げた足は母指球で折り、つま先の板は床に平ら
    L.foot.rotation.z = (L === q.legF ? P.legF[1] - P.legF[0] : P.legB[1] - P.legB[0]) - F.rear; if (L.ball) { L.ball.rotation.z = F.rear - F.fore; L.ball.position.x = F.len; } }
  // 腕は胴の中で付いているので、胴の傾きを打ち消して世界基準の角度にする
  q.armF.sh.rotation.z = P.armF[0] + P.lean; q.armF.el.rotation.z = -P.armF[1];
  q.armF.sh.rotation.x = 0.5 * Math.min(1, Math.max(0, (P.armF[0] - 1.8) / 1)); // 頭より上へ上げた腕（喜び・勝ち）は手前へ開く（横のカメラで頭と重ならない）
  q.armB.sh.rotation.z = P.armB[0] + P.lean; q.armB.el.rotation.z = -P.armB[1];
  q.legF.hip.rotation.z -= 0; // 腰は胴に付けていないので傾きの補正は不要
  if (P.climb) { q.armF.sh.position.z = 0.2; q.armB.sh.position.z = -0.2; }
  q.plume.rotation.z = P.plume;
  for (const k of Object.keys(q.held)) q.held[k].visible = P.throwK > 0.2 && k === weapon;
  // マント: 根元は固定、先ほど P.cape の角度で後ろへなびく
  const pos = q.cape.geometry.attributes.position, base = q.capeBase;
  for (let i = 0; i < pos.count; i++) {
    const y = base[i * 3 + 1], k = -y / 0.9; // 0（根元）〜1（裾）
    const a = P.cape * k * k * 1.2 + Math.sin(time * 6 + k * 3) * 0.05 * k;
    pos.array[i * 3 + 2] = base[i * 3 + 2] - Math.sin(a) * -y; // 板の法線方向（= 後ろ）へ
    pos.array[i * 3 + 1] = y * Math.cos(a);
  }
  pos.needsUpdate = true;
  return P;
}

// ================================================================ 武器
export function buildWeapon(kind) {
  const g = new THREE.Group();
  if (kind === 'lance') {
    const shaft = mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.0, 8), MAT.wood); shaft.rotation.z = Math.PI / 2; shaft.position.x = -0.15; g.add(shaft);
    const tip = cone(0.07, 0.32, MAT.steel, 8); tip.rotation.z = -Math.PI / 2; tip.position.x = 0.35; g.add(tip);
  } else if (kind === 'dagger') {
    const blade = cone(0.05, 0.36, MAT.steel, 4); blade.rotation.z = -Math.PI / 2; blade.scale.z = 0.3; g.add(blade);
    const guard = mesh(new THREE.BoxGeometry(0.04, 0.2, 0.05), MAT.gold, 0, 0, 0); g.add(guard);
    const grip = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.2, 6), MAT.leather); grip.rotation.z = Math.PI / 2; grip.position.x = -0.12; g.add(grip);
  } else if (kind === 'axe') {
    const h = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.62, 6), MAT.wood); g.add(h);
    const head = extrude(shapeOf([[0, 0.3], [0.28, 0.4], [0.32, 0.05], [0, 0.14]]), 0.04, MAT.steel, 0.01); g.add(head);
  } else if (kind === 'torch') {
    const h = mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.4, 6), MAT.wood); g.add(h);
    const f = sph(0.1, MAT.ember, 1, 1.4, 1); f.position.y = 0.25; g.add(f);
  }
  return g;
}

// ================================================================ 敵
const E = {};
E.ghoul = () => {
  // 亡者: 前かがみの痩せた体、破れた布から肋骨がのぞく。くぼんだ眼窩の奥に緑の光、歯の並んだ開いた口、長い鉤爪
  const g = new THREE.Group(), q = {};
  q.legs = [-1, 1].map((s) => {
    const p = pivot(g, 0, 0.75, s * 0.12), m = s > 0 ? MAT.ghoul : MAT.ghoulDark, { a, b } = BIPED3.ghoul;
    p.add(cap(0.075, a + 0.02, m)); const k = pivot(p, 0, -a); const kn = sph(0.075, m); kn.position.set(0.02, 0, 0); k.add(kn);
    const shin = cap(0.06, b + 0.03, m); k.add(shin);
    const ft = extrude(shapeOf([[-0.05, 0.03], [0.12, 0.02], [0.16, -0.03], [-0.06, -0.03]]), 0.09, m, 0.01); ft.position.y = -b; k.add(ft);
    p.userData.ft = ft; p.userData.knee = k; return p; }); // 足先は足の転がり（bipedLegs の roll）で回す
  q.body = pivot(g, 0, 0.72); q.body.rotation.z = -0.5;
  const t = lathe([[0, 0], [0.18, 0.02], [0.22, 0.25], [0.21, 0.5], [0.15, 0.64], [0, 0.66]], MAT.ghoul, 14); t.scale.z = 0.78; q.body.add(t);
  for (let i = 0; i < 4; i++) { const r = mesh(new THREE.TorusGeometry(0.19 - i * 0.012, 0.014, 5, 14, Math.PI * 0.9), MAT.ghoulDark, 0, 0.3 + i * 0.07, 0); r.rotation.set(Math.PI / 2, 0, -Math.PI * 0.45); r.scale.y = 0.8; q.body.add(r); }
  const spineK = []; for (let i = 0; i < 5; i++) { const v = sph(0.03, MAT.ghoulDark); v.position.set(-0.18, 0.15 + i * 0.1, 0); q.body.add(v); spineK.push(v); }
  // ぼろ布: 腰巻きと肩掛けを短冊で（裾がぎざぎざ）
  for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU, len = 0.22 + ((i * 37) % 7) * 0.025;
    const st = mesh(new THREE.PlaneGeometry(0.13, len), MAT.rag); st.position.set(Math.cos(a) * 0.22, -0.02 - len / 2, Math.sin(a) * 0.18); st.rotation.y = -a + Math.PI / 2; st.rotation.x = 0.12; q.body.add(st); }
  const sash = mesh(new THREE.TorusGeometry(0.21, 0.04, 5, 14, Math.PI * 1.1), MAT.rag, 0, 0.45, 0); sash.rotation.set(0.6, 0.3, 0); q.body.add(sash);
  q.head = pivot(q.body, 0.05, 0.75);
  q.head.add(sph(0.18, MAT.ghoul, 1.05, 1.0, 0.86));
  const brow = sph(0.1, MAT.ghoulDark, 0.6, 0.35, 1.5); brow.position.set(0.13, 0.07, 0); q.head.add(brow);
  for (const z of [0.065, -0.065]) {
    const sock = sph(0.045, MAT.socket, 1, 1.1, 1); sock.position.set(0.15, 0.02, z); q.head.add(sock);
    const ey = sph(0.02, MAT.eyeGreen); ey.position.set(0.18, 0.025, z); q.head.add(ey);
    const cheek = sph(0.04, MAT.ghoulDark); cheek.position.set(0.14, -0.04, z * 1.5); q.head.add(cheek); }
  const nose = mesh(new THREE.ConeGeometry(0.02, 0.05, 3), MAT.socket, 0.18, -0.03, 0); nose.rotation.z = -Math.PI / 2; q.head.add(nose);
  const mouth = sph(0.07, MAT.socket, 0.7, 0.6, 1); mouth.position.set(0.14, -0.1, 0); q.head.add(mouth);
  for (let i = 0; i < 5; i++) { const tth = mesh(new THREE.ConeGeometry(0.012, 0.035, 4), MAT.bone, 0.18, -0.08, (i - 2) * 0.024); tth.rotation.x = Math.PI; q.head.add(tth); }
  const jaw = sph(0.08, MAT.ghoul, 0.9, 0.4, 1.05); jaw.position.set(0.1, -0.15, 0); q.head.add(jaw);
  for (let i = 0; i < 4; i++) { const h = tube([[0, 0.12, (i - 1.5) * 0.06], [-0.08, 0.16, (i - 1.5) * 0.08], [-0.18, 0.05, (i - 1.5) * 0.1], [-0.2, -0.1, (i - 1.5) * 0.11]], 0.012, MAT.ghoulDark, 8); q.head.add(h); }
  q.arms = [-1, 1].map((s) => {
    const p = pivot(q.body, 0.05, 0.55, s * 0.2); const sh = sph(0.07, MAT.ghoulDark); p.add(sh);
    p.add(cap(0.05, 0.3, MAT.ghoul)); const el = sph(0.05, MAT.ghoulDark); el.position.y = -0.3; p.add(el);
    const fo = cap(0.042, 0.28, MAT.ghoul); fo.position.y = -0.3; p.add(fo);
    for (let k = 0; k < 3; k++) { const c = tube([[0, -0.56, 0], [0.02, -0.64, (k - 1) * 0.03], [0.06, -0.7, (k - 1) * 0.045]], 0.012, MAT.bone, 6); p.add(c); }
    p.rotation.z = 1.9; return p; });
  q.mound = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 6, 0, TAU, 0, Math.PI / 2), MAT.leather); q.mound.scale.y = 0.4; g.add(q.mound);
  for (let i = 0; i < 6; i++) { const c = sph(0.07, MAT.stoneDark, 1, 0.6, 1); c.position.set(Math.cos(i) * 0.5, 0.05, Math.sin(i * 1.7) * 0.4); q.mound.add(c); }
  g.userData.q = q; return g;
};
E.skeleton = () => {
  // 骸骨兵: 頭蓋（鼻の穴・歯・下顎）、鎖骨と肩の玉、胸骨付きの肋骨、骨盤、膝の関節、錆びた兜と腰の布
  const g = new THREE.Group(), q = {};
  q.legs = [-1, 1].map((s) => {
    const p = pivot(g, 0, 0.8, s * 0.1), { a, b } = BIPED3.skeleton;
    p.add(cap(0.032, a, MAT.bone)); const k = pivot(p, 0, -a); const kn = sph(0.045, MAT.bone); k.add(kn);
    const sh = cap(0.028, b, MAT.boneDark); k.add(sh);
    const ft = extrude(shapeOf([[-0.04, 0.02], [0.12, 0.015], [0.14, -0.02], [-0.05, -0.02]]), 0.07, MAT.bone, 0.008); ft.position.y = -b; k.add(ft);
    p.userData.ft = ft; p.userData.knee = k; return p; }); // 足先は足の転がり（bipedLegs の roll）で回す
  const pelvis = lathe([[0.04, -0.06], [0.13, -0.03], [0.15, 0.06], [0.1, 0.08]], MAT.bone, 12); pelvis.position.y = 0.8; pelvis.scale.z = 0.7; g.add(pelvis);
  const loin = mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.2, 10, 1, true), MAT.rag, 0, 0.76, 0); g.add(loin);
  for (let i = 0; i < 6; i++) { const v = sph(0.03, MAT.boneDark, 1.2, 0.8, 1.2); v.position.set(-0.02, 0.9 + i * 0.07, 0); g.add(v); }
  for (let i = 0; i < 5; i++) { const r = mesh(new THREE.TorusGeometry(0.15 - i * 0.008 - (i === 4 ? 0.03 : 0), 0.017, 5, 16, Math.PI * 1.5), MAT.bone, 0.0, 1.03 + i * 0.075, 0); r.rotation.set(Math.PI / 2, 0, Math.PI * 0.75); r.scale.y = 0.75; g.add(r); }
  const sternum = mesh(new THREE.BoxGeometry(0.03, 0.26, 0.04), MAT.bone, 0.13, 1.17, 0); sternum.rotation.z = 0.1; g.add(sternum);
  for (const z of [-1, 1]) { const cl = mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.17, 5), MAT.bone, 0.04, 1.36, z * 0.08); cl.rotation.x = Math.PI / 2 - z * 0.2; g.add(cl); const sb = sph(0.045, MAT.bone); sb.position.set(0.02, 1.33, z * 0.16); g.add(sb); }
  q.arm = pivot(g, 0.04, 1.32, 0.16); q.arm.add(cap(0.028, 0.26, MAT.bone)); const ae = sph(0.032, MAT.bone); ae.position.y = -0.26; q.arm.add(ae);
  const af = cap(0.024, 0.24, MAT.boneDark); af.position.y = -0.26; q.arm.add(af);
  q.held = buildBone(); q.held.position.y = -0.5; q.arm.add(q.held);
  const a2 = pivot(g, -0.04, 1.32, -0.16); a2.add(cap(0.028, 0.26, MAT.boneDark)); const a2f = cap(0.024, 0.22, MAT.boneDark); a2f.position.y = -0.26; a2f.rotation.z = 0.5; a2.add(a2f); a2.rotation.z = -0.3;
  q.head = pivot(g, 0.05, 1.56);
  q.head.add(sph(0.17, MAT.bone, 1.05, 0.95, 0.88));
  const face = sph(0.12, MAT.bone, 0.8, 0.9, 1); face.position.set(0.08, -0.06, 0); q.head.add(face);
  for (const z of [0.065, -0.065]) { const sc = sph(0.038, MAT.socket, 0.7, 1, 1); sc.position.set(0.155, 0.0, z); q.head.add(sc); const e = sph(0.018, MAT.eyeRed); e.position.set(0.18, 0.0, z); q.head.add(e); }
  const nas = mesh(new THREE.ConeGeometry(0.022, 0.05, 3), MAT.socket, 0.19, -0.07, 0); nas.rotation.z = Math.PI; q.head.add(nas);
  for (let i = 0; i < 6; i++) { const t = mesh(new THREE.BoxGeometry(0.016, 0.03, 0.018), MAT.bone, 0.17, -0.13, (i - 2.5) * 0.022); q.head.add(t); }
  const jaw = extrude(shapeOf([[-0.06, 0.02], [0.08, 0.0], [0.11, -0.04], [0.02, -0.06], [-0.06, -0.03]]), 0.15, MAT.bone, 0.01); jaw.position.set(0.07, -0.16, 0); q.head.add(jaw); q.jaw = jaw;
  const helm = mesh(new THREE.SphereGeometry(0.19, 16, 8, 0, TAU, 0, Math.PI * 0.42), MAT.iron); helm.position.y = 0.02; helm.rotation.z = 0.15; q.head.add(helm);
  const hrim = rim(0.17, 0.014, MAT.iron, 1); hrim.position.set(0.0, 0.06, 0); hrim.rotation.z = 0.15; q.head.add(hrim);
  const spike = cone(0.025, 0.08, MAT.iron, 6); spike.position.set(-0.02, 0.2, 0); q.head.add(spike);
  g.userData.q = q; return g;
};
export function buildBone() { const b = new THREE.Group(); b.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.32, 6), MAT.bone)); for (const y of [-0.17, 0.17]) for (const x of [-0.035, 0.035]) b.add(sph(0.045, MAT.bone).translateX(x).translateY(y)); return b; }
const batWing = () => { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.45, 0.35); s.lineTo(0.95, 0.15); s.quadraticCurveTo(0.8, -0.05, 0.65, 0.02); s.quadraticCurveTo(0.48, -0.15, 0.32, 0.0); s.quadraticCurveTo(0.18, -0.08, 0, -0.08); s.closePath(); return new THREE.ShapeGeometry(s); };
E.imp = () => {
  // 夜魔: 丸い腹の小悪魔。反った角・尖った耳・牙のにやけ口・指骨の通った翼膜・鉤爪の手足・先が矢じりの尻尾
  const g = new THREE.Group(), q = {};
  q.body = pivot(g, 0, 0.4);
  const belly = sph(0.2, MAT.imp, 0.95, 1.05, 0.88); belly.position.y = -0.06; q.body.add(belly);
  const bellyP = sph(0.15, MAT.horn, 0.6, 0.9, 0.8); bellyP.position.set(0.09, -0.08, 0); q.body.add(bellyP);
  const head = sph(0.17, MAT.imp, 1.05, 0.95, 0.95); head.position.set(0.05, 0.2, 0); q.body.add(head);
  const brow = sph(0.09, MAT.imp, 0.7, 0.35, 1.6); brow.position.set(0.15, 0.26, 0); brow.rotation.z = -0.2; q.body.add(brow);
  for (const s of [-1, 1]) {
    q.body.add(tube([[0.02, 0.32, s * 0.08], [0.0, 0.44, s * 0.13], [-0.1, 0.52, s * 0.16], [-0.2, 0.5, s * 0.15]], 0.038, MAT.horn, 10));
    const ear = cone(0.045, 0.16, MAT.imp, 4); ear.position.set(0.0, 0.22, s * 0.15); ear.rotation.set(s * 1.2, 0, 0.3); ear.scale.z = 0.4; q.body.add(ear);
    const e = sph(0.035, MAT.eyeGlow, 1, 0.8, 1); e.position.set(0.2, 0.22, s * 0.065); q.body.add(e);
    const pu = sph(0.012, MAT.socket); pu.position.set(0.232, 0.22, s * 0.065); q.body.add(pu);
    const fang = cone(0.014, 0.05, MAT.tusk, 4); fang.rotation.z = Math.PI; fang.position.set(0.205, 0.11, s * 0.04); q.body.add(fang);
    // 腕と脚（鉤爪）
    const arm = tube([[0.05, 0.02, s * 0.15], [0.14, -0.08, s * 0.2], [0.22, -0.02, s * 0.18]], 0.032, MAT.imp, 8, false); q.body.add(arm);
    for (let k = 0; k < 3; k++) q.body.add(tube([[0.22, -0.02, s * 0.18], [0.27, -0.03, s * 0.18 + (k - 1) * 0.02], [0.29, -0.07, s * 0.18 + (k - 1) * 0.03]], 0.01, MAT.horn, 5));
    const leg = tube([[-0.02, -0.2, s * 0.08], [0.06, -0.3, s * 0.1], [0.0, -0.38, s * 0.1]], 0.04, MAT.imp, 8, false); q.body.add(leg);
    const foot = sph(0.04, MAT.horn, 1.4, 0.5, 1); foot.position.set(0.03, -0.39, s * 0.1); q.body.add(foot);
  }
  const grin = mesh(new THREE.TorusGeometry(0.07, 0.014, 4, 12, Math.PI), MAT.socket, 0.19, 0.14, 0); grin.rotation.set(0, Math.PI / 2, Math.PI); q.body.add(grin);
  q.wings = [-1, 1].map((s) => {
    const p = pivot(q.body, -0.06, 0.12, s * 0.12); const w = mesh(batWing(), MAT.wing); w.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2; p.add(w);
    // 翼の指骨（翼膜の上を走る細い骨）
    for (const [x, y] of [[0.45, 0.35], [0.95, 0.15], [0.65, 0.02], [0.32, 0.0]]) { const bone = tube([[0, 0, 0], [x * 0.5, y * 0.5 + 0.05, 0], [x, y, 0]], 0.012, MAT.imp, 6); bone.rotation.y = w.rotation.y; p.add(bone); }
    return p; });
  q.body.add(tube([[-0.15, -0.12, 0], [-0.3, -0.2, 0], [-0.42, -0.1, 0], [-0.5, 0.05, 0]], 0.022, MAT.imp, 12));
  const tip = extrude(shapeOf([[0, 0.06], [0.05, -0.02], [0, 0.0], [-0.05, -0.02]]), 0.02, MAT.imp, 0.005); tip.position.set(-0.52, 0.09, 0); tip.rotation.z = 0.6; q.body.add(tip);
  g.userData.q = q; return g;
};
E.beast = () => {
  // 魔獣: 肩の盛り上がった猪狼。背のたてがみ、反り返った牙、尖った耳、関節のある脚と爪、房の尻尾
  const g = new THREE.Group(), q = {};
  q.body = pivot(g, 0, 0.62);
  const chest = sph(0.42, MAT.fur, 1.15, 1.0, 0.85); chest.position.set(0.15, 0.06, 0); q.body.add(chest); q.chest = chest;
  const mid = sph(0.36, MAT.fur, 1.3, 0.9, 0.8); mid.position.set(-0.4, 0.0, 0); q.body.add(mid); q.mid = mid; // 背骨のしなりで上下する
  const hips = sph(0.32, MAT.furDark, 1.1, 0.95, 0.85); hips.position.set(-0.85, 0.02, 0); q.body.add(hips); q.hips = hips;
  const belly = sph(0.28, MAT.furDark, 1.6, 0.6, 0.75); belly.position.set(-0.3, -0.2, 0); q.body.add(belly);
  for (let i = 0; i < 11; i++) { const x = 0.3 - i * 0.12, h = 0.24 - Math.abs(i - 3) * 0.015; const sp = cone(0.06, h, MAT.furDark, 5); sp.position.set(x, 0.32 + Math.sin((i / 10) * Math.PI) * 0.06 - (i > 6 ? (i - 6) * 0.03 : 0), 0); sp.rotation.z = 0.45; q.body.add(sp); }
  for (let i = 0; i < 6; i++) { const t = cone(0.07, 0.22, MAT.furDark, 5); const a = (i / 6) * Math.PI - Math.PI / 2; t.position.set(0.4, 0.05 + Math.sin(a) * 0.25, Math.cos(a) * 0.3); t.rotation.set(Math.cos(a) * 1.2, 0, -1.2); q.body.add(t); }
  q.head = pivot(q.body, 0.6, 0.12);
  const skull = sph(0.24, MAT.fur, 1.1, 0.9, 0.85); skull.position.x = 0.08; q.head.add(skull);
  const snout = mesh(new THREE.CylinderGeometry(0.11, 0.17, 0.32, 10), MAT.fur); snout.rotation.z = -Math.PI / 2; snout.position.set(0.32, -0.04, 0); snout.scale.z = 0.8; q.head.add(snout);
  const nose = sph(0.08, MAT.socket, 0.5, 0.8, 1.1); nose.position.set(0.48, -0.03, 0); q.head.add(nose);
  const jaw = sph(0.14, MAT.furDark, 1.6, 0.45, 0.8); jaw.position.set(0.25, -0.16, 0); q.head.add(jaw);
  const brow = sph(0.1, MAT.furDark, 1, 0.4, 2.2); brow.position.set(0.2, 0.1, 0); brow.rotation.z = -0.3; q.head.add(brow);
  for (const z of [0.1, -0.1]) {
    q.head.add(tube([[0.36, -0.12, z * 0.9], [0.44, -0.08, z * 1.4], [0.46, 0.06, z * 1.6], [0.4, 0.14, z * 1.5]], 0.032, MAT.tusk, 10));
    const e = sph(0.035, MAT.eyeGlow, 1, 0.7, 1); e.position.set(0.24, 0.05, z * 1.35); q.head.add(e); q.eyes = (q.eyes || []).concat(e);
    const ear = cone(0.07, 0.2, MAT.furDark, 4); ear.position.set(-0.02, 0.18, z * 1.6); ear.rotation.set(z * 4, 0, 0.6); ear.scale.z = 0.5; q.head.add(ear);
  }
  // 脚は肘／膝・手首／飛節で折れる 3 節（anim.js の beastLegJoints）。節は胴ではなく g の子にして、毎コマ関節の位置から置く
  const BL = BEAST_LEG;
  q.legs = [[-0.8, 1], [-0.8, -1], [0.3, 1], [0.3, -1]].map(([x, s]) => {
    const z = s * 0.22, seg = [cap(0.11, BL.a, MAT.furDark), cap(0.075, BL.b, MAT.fur), cap(0.06, BL.c, MAT.fur)];
    const kn = [sph(0.08, MAT.furDark), sph(0.06, MAT.fur)], paw = pivot(g, 0, 0, z);
    for (const m of [...seg, ...kn]) { m.position.z = z; g.add(m); }
    for (let k = 0; k < 3; k++) { const c = cone(0.02, 0.07, MAT.tusk, 4); c.position.set(0.05, 0, (k - 1) * 0.035); c.rotation.z = -Math.PI / 2; paw.add(c); }
    return { x, seg, kn, paw }; });
  q.body.add(tube([[-1.1, 0.1, 0], [-1.25, 0.15, 0], [-1.35, 0.05, 0]], 0.03, MAT.fur, 8, false));
  const tuft = sph(0.08, MAT.furDark, 1.4, 0.8, 0.8); tuft.position.set(-1.38, 0.02, 0); q.body.add(tuft);
  g.userData.q = q; return g;
};
E.caster = () => {
  // 術者: 裾の破れた二重の法衣、深い頭巾の奥に骨の仮面と赤い目、金の縁飾り・首飾り、骨ばった手の上に紫の宝玉と浮かぶ符
  const g = new THREE.Group(), q = {};
  q.body = pivot(g, 0, 0);
  const robe = lathe([[0.42, 0.0], [0.34, 0.4], [0.24, 0.9], [0.2, 1.25], [0.18, 1.4], [0.0, 1.62]], MAT.robe, 18); robe.scale.z = 0.8; q.body.add(robe);
  for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, h = 0.14 + ((i * 53) % 5) * 0.03; const f = cone(0.07, h, MAT.robe, 3); f.rotation.x = Math.PI; f.position.set(Math.cos(a) * 0.39, 0.0, Math.sin(a) * 0.31); q.body.add(f); }
  const over = lathe([[0.36, 0.55], [0.28, 0.9], [0.24, 1.2], [0.0, 1.3]], MAT.witch, 18); over.scale.z = 0.82; q.body.add(over);
  const hem = rim(0.35, 0.018, MAT.gold, 0.82); hem.position.y = 0.57; q.body.add(hem);
  const sashV = mesh(new THREE.BoxGeometry(0.02, 0.75, 0.1), MAT.gold, 0.25, 0.85, 0); sashV.rotation.z = -0.12; q.body.add(sashV);
  const hood = sph(0.24, MAT.robe, 1, 1.2, 1); hood.position.set(-0.02, 1.44, 0); q.body.add(hood);
  const hoodTip = cone(0.12, 0.3, MAT.robe, 8); hoodTip.position.set(-0.12, 1.58, 0); hoodTip.rotation.z = 1.2; q.body.add(hoodTip);
  const dark = sph(0.17, MAT.socket, 0.6, 1.0, 0.85); dark.position.set(0.12, 1.4, 0); q.body.add(dark);
  const m = sph(0.12, MAT.mask, 0.55, 1.05, 0.85); m.position.set(0.16, 1.37, 0); q.body.add(m);
  for (const z of [0.045, -0.045]) { const so = sph(0.025, MAT.socket); so.position.set(0.215, 1.4, z); q.body.add(so); const e = sph(0.014, MAT.eyeRed); e.position.set(0.228, 1.4, z); q.body.add(e); }
  for (let i = 0; i < 4; i++) { const t = mesh(new THREE.BoxGeometry(0.012, 0.025, 0.014), MAT.socket, 0.222, 1.3, (i - 1.5) * 0.02); q.body.add(t); }
  const neck = mesh(new THREE.TorusGeometry(0.15, 0.012, 5, 18, Math.PI), MAT.gold, 0.06, 1.27, 0); neck.rotation.set(Math.PI / 2, 0, -Math.PI / 2); q.body.add(neck);
  const amulet = sph(0.035, new THREE.MeshBasicMaterial({ color: 0xd8a0ff }), 1, 1.2, 0.5); amulet.position.set(0.2, 1.15, 0); q.body.add(amulet);
  q.arm = pivot(q.body, 0.12, 1.1, 0.12);
  const sleeve = lathe([[0.0, 0.0], [0.07, 0.0], [0.09, -0.25], [0.13, -0.42], [0, -0.42]], MAT.robe, 10); q.arm.add(sleeve);
  for (let k = 0; k < 4; k++) q.arm.add(tube([[0, -0.42, 0], [0.03, -0.48, (k - 1.5) * 0.025], [0.02, -0.53, (k - 1.5) * 0.035]], 0.009, MAT.bone, 5));
  q.arm.rotation.z = 1.3;
  q.orb = sph(0.12, new THREE.MeshBasicMaterial({ color: 0xd8a0ff, transparent: true, opacity: 0.9 })); q.orb.position.y = -0.62; q.arm.add(q.orb);
  const orbRing = mesh(new THREE.TorusGeometry(0.2, 0.008, 4, 24), new THREE.MeshBasicMaterial({ color: 0xf0d0ff })); orbRing.rotation.x = 1.2; q.orb.add(orbRing);
  for (let i = 0; i < 3; i++) { const sig = mesh(new THREE.PlaneGeometry(0.08, 0.12), new THREE.MeshBasicMaterial({ color: 0xf0e0b0, side: THREE.DoubleSide })); const a = (i / 3) * TAU; sig.position.set(Math.cos(a) * 0.32, 0.2 + i * 0.1, Math.sin(a) * 0.32); sig.rotation.y = a; q.orb.add(sig); }
  g.userData.q = q; return g;
};
E.hopper = () => {
  // 跳ね蛙: いぼの浮いた背、縞の腹、飛び出た目玉と縦長の瞳、大きな口と舌先、水かきのある後ろ脚、頭の小さな角
  const g = new THREE.Group(), q = {};
  q.body = pivot(g, 0, 0);
  q.body.add(sph(0.46, MAT.frog, 1, 0.78, 0.95).translateY(0.42));
  q.body.add(sph(0.3, MAT.belly, 1, 0.65, 0.85).translateY(0.3).translateX(0.15));
  for (let i = 0; i < 14; i++) { const a = i * 2.4, r = 0.36; const w = sph(0.035 + (i % 3) * 0.01, MAT.swamp); w.position.set(-0.15 + Math.cos(a) * 0.2, 0.62 + Math.sin(i) * 0.08, Math.sin(a) * r * 0.8); q.body.add(w); }
  const lip = mesh(new THREE.TorusGeometry(0.3, 0.025, 5, 20, Math.PI * 0.9), MAT.socket, 0.18, 0.4, 0); lip.rotation.set(Math.PI / 2, 0, -Math.PI * 0.45); lip.scale.y = 0.95; q.body.add(lip);
  const tongue = sph(0.06, MAT.imp, 1.4, 0.5, 1); tongue.position.set(0.44, 0.36, 0); q.body.add(tongue);
  for (const z of [0.18, -0.18]) {
    const e = sph(0.11, MAT.mask); e.position.set(0.24, 0.72, z); q.body.add(e);
    const lid = sph(0.115, MAT.frog, 1, 0.55, 1); lid.position.set(0.22, 0.78, z); q.body.add(lid);
    const p = sph(0.05, MAT.socket, 0.5, 1.2, 0.5); p.position.set(0.335, 0.71, z); q.body.add(p);
    const h = cone(0.04, 0.22, MAT.horn, 6); h.position.set(0.08, 0.8, z * 1.3); h.rotation.set(z * 1.5, 0, 0.3); q.body.add(h);
    const arm = cap(0.05, 0.22, MAT.frog); arm.position.set(0.3, 0.22, z * 1.2); arm.rotation.z = -0.2; q.body.add(arm);
    for (let k = 0; k < 3; k++) { const t = sph(0.022, MAT.belly); t.position.set(0.36 + k * 0.01, 0.0, z * 1.2 + (k - 1) * 0.04); q.body.add(t); }
  }
  q.legs = [-1, 1].map((s) => {
    const p = pivot(q.body, -0.1, 0.25, s * 0.32);
    const th = sph(0.17, MAT.frog, 1.3, 0.8, 0.8); th.position.set(-0.05, 0, 0); p.add(th);
    const sh = cap(0.07, 0.3, MAT.frog); sh.rotation.z = -1.0; sh.position.set(0.05, -0.02, 0); p.add(sh);
    const web = mesh(new THREE.CircleGeometry(0.12, 8, -0.6, 1.2), MAT.swamp); web.rotation.x = -Math.PI / 2; web.position.set(0.22, -0.2, 0); p.add(web);
    return p; });
  g.userData.q = q; return g;
};
E.brute = () => {
  // 巨人: 筋骨隆々の鬼。鋲打ちの胸当てと肩鎧、革帯、鉄兜からはみ出る牙と角、太い指の拳、棘付きの金棒
  const g = new THREE.Group(), q = {};
  q.legs = [-1, 1].map((s) => {
    const p = pivot(g, 0, 0.85, s * 0.24);
    const { a, b } = BIPED3.brute;
    p.add(cap(0.16, a + 0.02, MAT.brute)); const k = pivot(p, 0, -a); const kn = sph(0.12, MAT.iron); kn.position.set(0.05, 0, 0); k.add(kn);
    const sh = cap(0.13, b + 0.03, MAT.brute); k.add(sh);
    const boot = sph(0.15, MAT.leather, 1.4, 0.6, 1); boot.position.set(0.08, -b, 0); k.add(boot);
    const cuff = band(0.13, 0.15, 0.08, MAT.leather, 1, 12); cuff.position.y = 0.12 - b; k.add(cuff);
    p.userData.ft = boot; p.userData.knee = k; return p; });
  q.body = pivot(g, 0, 0.85);
  const torso = lathe([[0, 0], [0.5, 0.05], [0.62, 0.5], [0.55, 0.95], [0.3, 1.05], [0, 1.05]], MAT.brute, 16); torso.scale.z = 0.75; q.body.add(torso);
  for (const z of [-0.18, 0.18]) { const pec = sph(0.22, MAT.brute, 0.6, 0.7, 1); pec.position.set(0.42, 0.7, z); q.body.add(pec); }
  for (let i = 0; i < 3; i++) for (const z of [-0.09, 0.09]) { const ab = sph(0.08, MAT.brute, 0.5, 0.6, 0.9); ab.position.set(0.5, 0.2 + i * 0.13, z); q.body.add(ab); }
  const strap = mesh(new THREE.TorusGeometry(0.55, 0.04, 5, 22), MAT.leather, 0, 0.6, 0); strap.rotation.set(Math.PI / 2, 0.6, 0); strap.scale.set(1, 0.78, 1); q.body.add(strap);
  const belt = rim(0.53, 0.05, MAT.leather, 0.76); belt.position.y = 0.08; q.body.add(belt);
  const buckle = mesh(new THREE.BoxGeometry(0.05, 0.14, 0.18), MAT.iron, 0.53, 0.08, 0); q.body.add(buckle);
  const loin = mesh(new THREE.CylinderGeometry(0.5, 0.58, 0.32, 14, 1, true), MAT.fur, 0, -0.1, 0); loin.scale.z = 0.76; q.body.add(loin);
  const shPad = mesh(new THREE.SphereGeometry(0.3, 14, 8, 0, TAU, 0, Math.PI * 0.5), MAT.iron); shPad.position.set(0.1, 0.98, 0.42); q.body.add(shPad);
  for (let i = 0; i < 5; i++) { const sp = cone(0.035, 0.12, MAT.horn, 5); const a = (i / 4) * Math.PI - Math.PI / 2; sp.position.set(0.1 + Math.sin(a) * 0.2, 1.1, 0.42 + Math.cos(a) * 0.05); q.body.add(sp); }
  q.head = pivot(q.body, 0.12, 1.2);
  const face = sph(0.27, MAT.brute, 1, 0.95, 0.95); face.position.set(0.04, -0.06, 0); q.head.add(face);
  const helm = mesh(new THREE.SphereGeometry(0.31, 16, 10, 0, TAU, 0, Math.PI * 0.5), MAT.iron); helm.position.y = -0.02; q.head.add(helm);
  const hrim = rim(0.3, 0.025, MAT.blackIron, 1); hrim.position.y = -0.02; q.head.add(hrim);
  const nose = mesh(new THREE.BoxGeometry(0.06, 0.2, 0.05), MAT.iron, 0.3, -0.05, 0); q.head.add(nose);
  const jaw = sph(0.18, MAT.brute, 0.9, 0.55, 1.2); jaw.position.set(0.15, -0.22, 0); q.head.add(jaw);
  for (const z of [0.2, -0.2]) {
    q.head.add(tube([[0, 0.15, z], [0.02, 0.32, z * 1.5], [0.12, 0.45, z * 1.7], [0.22, 0.48, z * 1.6]], 0.05, MAT.horn, 10));
    const e = sph(0.035, MAT.eyeRed); e.position.set(0.27, -0.03, z * 0.5); q.head.add(e);
    const tusk = cone(0.03, 0.12, MAT.tusk, 5); tusk.position.set(0.28, -0.2, z * 0.6); tusk.rotation.z = -0.2; q.head.add(tusk);
  }
  q.arm = pivot(q.body, 0.25, 0.85, 0.48);
  q.arm.add(cap(0.13, 0.32, MAT.brute)); const el = sph(0.1, MAT.brute); el.position.y = -0.32; q.arm.add(el);
  const fo = cap(0.11, 0.26, MAT.brute); fo.position.y = -0.32; q.arm.add(fo);
  const bracer = band(0.12, 0.13, 0.14, MAT.iron, 1, 12); bracer.position.y = -0.45; q.arm.add(bracer);
  const fist = sph(0.11, MAT.brute, 1, 1, 0.9); fist.position.y = -0.58; q.arm.add(fist);
  const club = new THREE.Group(); club.position.y = -0.55; q.arm.add(club);
  club.add(mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.5, 8), MAT.wood).translateY(-0.2));
  const head = mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.85, 12), MAT.iron); head.position.y = -0.85; club.add(head);
  for (const y of [-0.5, -1.2]) { const r = rim(0.205, 0.025, MAT.blackIron, 1); r.position.y = y; club.add(r); }
  for (let i = 0; i < 12; i++) { const s = cone(0.045, 0.15, MAT.horn, 5); const a = (i / 6) * TAU + (i >= 6 ? 0.5 : 0); s.position.set(Math.cos(a) * 0.2, -0.68 - (i >= 6 ? 0.34 : 0), Math.sin(a) * 0.2); s.rotation.set(Math.sin(a) * 1.57, 0, -Math.cos(a) * 1.57); club.add(s); }
  // 構え（正面の槍・短剣を弾く範囲）: 鋼色に光る弧。mergeStatic でまとめられないよう userData.dynamic を付ける
  const gm = new THREE.MeshBasicMaterial({ color: 0xaac8ff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  q.guard = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.05, 6, 24, 2.1), gm); q.guard.rotation.z = -1.05; q.guard.scale.set(0.75, 1, 1); q.guard.position.set(0.35, 1.1, 0); q.guard.userData.dynamic = true; q.guard.castShadow = false; g.add(q.guard);
  g.userData.q = q; return g;
};
E.turret = () => {
  // 砲台: 苔むした石の魔像の首。割れ目と苔、石の牙の並ぶ口、角の生えた額、眉の奥で光る目、台座の古い紋様
  const g = new THREE.Group(), q = {};
  q.root = pivot(g, 0, 0);
  q.root.add(lathe([[0.5, 0], [0.5, 0.12], [0.4, 0.16], [0.42, 0.3], [0, 0.3]], MAT.stoneDark, 14));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; const glyph = mesh(new THREE.BoxGeometry(0.05, 0.06, 0.05), MAT.ember); glyph.position.set(Math.cos(a) * 0.5, 0.06, Math.sin(a) * 0.5); q.root.add(glyph); }
  const head = lathe([[0, 0.3], [0.42, 0.32], [0.48, 0.7], [0.42, 1.05], [0.2, 1.22], [0, 1.25]], MAT.stone, 16); head.scale.z = 0.85; q.root.add(head);
  const brow = sph(0.2, MAT.stoneDark, 0.6, 0.35, 2.2); brow.position.set(0.36, 1.03, 0); q.root.add(brow);
  for (const z of [0.18, -0.18]) { const so = sph(0.08, MAT.socket); so.position.set(0.37, 0.93, z); q.root.add(so); const e = sph(0.05, MAT.eyeGlow); e.position.set(0.41, 0.93, z); q.root.add(e); }
  for (const z of [0.25, -0.25]) q.root.add(tube([[-0.05, 1.05, z], [-0.1, 1.3, z * 1.5], [-0.3, 1.45, z * 1.7], [-0.45, 1.4, z * 1.6]], 0.07, MAT.stoneDark, 10));
  const snout = sph(0.16, MAT.stone, 0.8, 0.7, 1.2); snout.position.set(0.44, 0.78, 0); q.root.add(snout);
  q.mouth = sph(0.13, new THREE.MeshBasicMaterial({ color: 0x401010 }), 0.6, 0.6, 1.2); q.mouth.position.set(0.44, 0.6, 0); q.root.add(q.mouth);
  for (let i = 0; i < 5; i++) { const z = (i - 2) * 0.07; const t = cone(0.025, 0.08, MAT.bone, 4); t.rotation.z = Math.PI; t.position.set(0.5, 0.7, z); q.root.add(t); const b2 = cone(0.022, 0.07, MAT.bone, 4); b2.position.set(0.5, 0.5, z + 0.035); q.root.add(b2); }
  for (let i = 0; i < 7; i++) { const a = i * 1.9; const moss = sph(0.08 + (i % 3) * 0.03, MAT.swamp, 1.4, 0.5, 1.2); moss.position.set(Math.cos(a) * 0.36 - 0.05, 0.4 + (i % 4) * 0.22, Math.sin(a) * 0.34); q.root.add(moss); }
  for (let i = 0; i < 3; i++) { const cr = mesh(new THREE.BoxGeometry(0.015, 0.25, 0.02), MAT.socket, 0.3 - i * 0.2, 0.55 + i * 0.12, 0.35 - i * 0.1); cr.rotation.set(0.2 * i, -0.8 + i * 0.6, 0.4 - i * 0.3); q.root.add(cr); }
  g.userData.q = q; return g;
};
// 動かない部品（子を持たず、q から参照されていないメッシュ）を、親ごと・素材ごとに 1 つのジオメトリへまとめて描画命令を減らす
export function mergeStatic(g) {
  const keep = new Set();
  const mark = (v) => { if (!v) return; if (Array.isArray(v)) v.forEach(mark); else if (v.isObject3D) { if (keep.has(v)) return; keep.add(v); Object.values(v.userData || {}).forEach(mark); } else if (v.constructor === Object) Object.values(v).forEach(mark); }; // { seg: [...] } のような入れ物の中も
  Object.values(g.userData.q || {}).forEach(mark);
  const parents = []; g.traverse((o) => parents.push(o));
  for (const par of parents) {
    const groups = new Map();
    for (const c of par.children) if (c.isMesh && !c.children.length && !keep.has(c)) { if (!groups.has(c.material)) groups.set(c.material, []); groups.get(c.material).push(c); }
    for (const [mat, list] of groups) {
      if (list.length < 2) continue;
      const geos = list.map((m) => { m.updateMatrix(); let geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); geo.applyMatrix4(m.matrix);
        for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
        if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
        geo.morphAttributes = {}; return geo; });
      const merged = mergeGeometries(geos, false); if (!merged) continue;
      const m = new THREE.Mesh(merged, mat); m.castShadow = true; par.add(m);
      for (const o of list) { par.remove(o); o.geometry.dispose(); }
      geos.forEach((x) => x.dispose());
    }
  }
  return g;
}
export function buildEnemy(type) { const g = E[type](); g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); return smallNoShadow(mergeStatic(g)); }

// 二本足の雑魚の脚（腿・膝・足先）を bipedLeg3 の角度に置く（足首は 2D と同じ所の床に止まる）
const legPose3 = (l, J) => { l.rotation.z = J.th; l.userData.knee.rotation.z = J.kn; l.userData.ft.rotation.z = J.ft; };
export function poseEnemy(g, e, time) {
  const q = g.userData.q, A = enemyAnim(e, time);
  g.position.x += (A.shake + A.knock + A.jit) * (e.face || 1); // 体の座標の前 + を世界の x へ
  g.rotation.z = -A.lean; // 個体差の猫背（足元を支点に前へ。向きの rotation.y の内側で回る）
  // 溜めの沈み込みと攻撃の出だしの伸び（ローカルの x が向いている方向）
  const sz = A.size || 1; g.scale.set((1 + 0.05 * A.antic + 0.32 * A.smear) * sz, (1 - 0.07 * A.antic - 0.1 * A.smear) * sz, sz); // 個体差の背の高さ
  if (!g.userData.tinted && A.tint && (A.tint[0] !== 1 || A.tint[2] !== 1)) { g.userData.tinted = true; const T = A.tint; // 個体差の色（材質を自分用に写して掛ける）
    g.traverse((o) => { if (!o.isMesh || !o.material || !o.material.color) return; if (!o.userData.ownMat) { o.material = o.material.clone(); o.userData.ownMat = true; } o.material.color.setRGB(o.material.color.r * T[0], o.material.color.g * T[1], o.material.color.b * T[2]); }); }
  switch (e.type) {
    case 'ghoul': {
      let rise = 1; if (e.st === 'emerge') rise = Math.min(1, e.t / 0.7); if (e.st === 'sink') rise = 1 - Math.min(1, e.t / 0.6);
      q.body.position.y = 0.72 - 1.6 * (1 - rise); const G = bipedLegs(e, A, BIPED.ghoul.amp, BIPED.ghoul.lift); q.legs.forEach((l, i) => { l.position.y = 0.75 - 1.6 * (1 - rise); legPose3(l, bipedLeg3('ghoul', G[i])); }); // 足は床で止まり、振り出しで上がる
      q.arms.forEach((a, i) => (a.rotation.z = 1.9 + Math.sin(time * 4 + e.phase + i) * 0.2));
      q.head.rotation.z = (A.gaze || 0) * 0.8; // 騎士を目で追う（+ で見上げる）
      q.mound.visible = e.st === 'emerge' || e.st === 'sink'; q.mound.scale.set(rise < 1 ? 1 : 0.01, 0.4 * (rise < 1 ? 1 : 0.01), 1);
      break;
    }
    case 'skeleton': {
      const G = bipedLegs(e, A, BIPED.skeleton.amp, BIPED.skeleton.lift, e.st === 'walk'); q.legs.forEach((l, i) => legPose3(l, bipedLeg3('skeleton', G[i])));
      const raise = e.st === 'windup' ? Math.min(ANTIC, ANTIC * e.t / 0.4) : e.st === 'recover' ? Math.max(0, 1 - e.t * 4) : 0;
      q.arm.rotation.z = -0.3 + raise * 2.8; q.held.visible = raise > 0.2;
      q.head.rotation.z = Math.sin(time * 3 + e.phase) * 0.08 + (A.gaze || 0) * 0.8; if (q.jaw) q.jaw.rotation.z = -Math.max(0, Math.sin(time * 9 + e.phase)) * 0.25 - raise * 0.3;
      break;
    }
    case 'imp': {
      const warn = e.st === 'warn', dive = e.st === 'dive';
      const flap = Math.sin(time * (warn ? 30 : 14) + e.phase) * (dive ? 0.2 : 1);
      q.wings.forEach((w, i) => (w.rotation.x = (i ? -1 : 1) * (0.2 + flap * 0.7)));
      q.body.rotation.z = dive ? -0.6 : 0; q.body.scale.setScalar(warn ? 1 + Math.sin(time * 30) * 0.06 : 1);
      break;
    }
    case 'beast': {
      const ch = e.st === 'charge', wind = e.st === 'windup';
      const G = beastLegs(e, A); // 脚は [後・手前, 後・奥, 前・手前, 前・奥] の順に作ってある
      q.body.position.y = 0.62 - (wind ? 0.16 * ANTIC * Math.min(1, e.t * 3) : 0) + G.bob; q.body.rotation.z = G.pitch; // 駆け足の胴の上下と背のしなり
      q.mid.position.y = beastArch(G.flex, -0.4); q.chest.rotation.z = -1.6 * G.flex; q.hips.rotation.z = 1.6 * G.flex; // 背骨のしなり: まん中が上がり、胸と腰が外へ傾く
      // 付け根は胴の中の (x, −0.1) を胴の上下・傾きで動かした所、足先は床。間の関節は 2D と同じ beastLegJoints（溜めの間は前足で地面をかく）
      const by = q.body.position.y, cp = Math.cos(G.pitch), sp = Math.sin(G.pitch);
      q.legs.forEach((l, i) => {
        const scr = wind && i >= 2, dx = scr ? Math.sin(time * 18) * 0.1 : G[i].dx, h = scr ? 0 : G[i].h, sw = scr ? Math.max(0, Math.cos(time * 18)) * 0.6 : G[i].sw;
        const J = beastLegJoints([l.x * cp + 0.1 * sp, by + l.x * sp - 0.1 * cp], [l.x + dx, 0.02 + h], i >= 2, sw);
        l.seg.forEach((m, k) => { const a = J[k], b = J[k + 1]; m.position.x = a[0]; m.position.y = a[1]; m.rotation.z = Math.atan2(b[0] - a[0], a[1] - b[1]); });
        l.kn.forEach((m, k) => { m.position.x = J[k + 1][0]; m.position.y = J[k + 1][1]; });
        l.paw.position.x = J[3][0]; l.paw.position.y = J[3][1];
      });
      q.head.rotation.z = wind ? 0.25 : ch ? -0.15 : 0;
      q.eyes.forEach((m) => (m.material = wind || ch ? MAT.eyeRed : MAT.eyeGlow));
      break;
    }
    case 'caster': {
      let a = 1; if (e.st === 'appear') a = Math.min(1, e.t / 0.45); if (e.st === 'vanish') a = 1 - Math.min(1, e.t / 0.4); if (e.st === 'hidden') a = 0;
      g.visible = a > 0.02; q.body.scale.set(a, 1, a);
      q.body.position.y = Math.sin(time * 2.5) * 0.04;
      const cast = e.st === 'cast' ? Math.min(1, e.t / 0.85) : 0;
      q.arm.rotation.z = 1.3 + cast * 0.4; q.orb.scale.setScalar(0.6 + cast * 1.6 + Math.sin(time * 20) * 0.1);
      break;
    }
    case 'hopper': {
      g.visible = e.st !== 'under' && e.st !== 'bubble';
      const air = e.st === 'hop' || e.st === 'leap', sq = e.st === 'wait' ? 1 - 0.18 * Math.min(1, e.t / 0.6) : air ? 1.12 : 1;
      q.body.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
      q.legs.forEach((l) => (l.rotation.z = air ? -0.6 : 0.3));
      break;
    }
    case 'brute': {
      const wind = e.st === 'windup' ? Math.min(1, e.t / 0.6) : 0, smash = e.st === 'smash', rec = e.st === 'recover';
      const G = bipedLegs(e, A, BIPED.brute.amp, BIPED.brute.lift, e.st === 'walk'); q.legs.forEach((l, i) => legPose3(l, bipedLeg3('brute', G[i])));
      q.arm.rotation.z = smash ? 2.2 : wind ? -2.0 * ANTIC * wind - 0.4 : rec ? 2.2 - Math.min(1, e.t) * 1.6 : 0.5;
      q.body.rotation.z = smash ? -0.25 : wind ? 0.15 * wind : 0;
      q.head.rotation.z = (A.gaze || 0) * 0.6; // 騎士を目で追う
      if (q.guard) { const f = (e.guardT || 0) / 0.25; q.guard.visible = !!e.guard || f > 0; q.guard.material.opacity = (e.guard ? 0.22 + 0.08 * Math.sin(time * 4) : 0) + 0.7 * f; q.guard.scale.set(0.75 * (1 + 0.25 * f), 1 + 0.25 * f, 1); }
      break;
    }
    case 'turret': {
      const warn = e.st === 'warn' ? Math.min(1, e.t / 0.6) : 0;
      q.mouth.material.color.setRGB(0.25 + warn * 0.75, 0.06 + warn * 0.3, 0.05);
      q.root.rotation.z = e.down ? Math.PI : 0; q.root.position.y = e.down ? 1.2 : 0;
      break;
    }
  }
  const dead = A.dead;
  if (dead > 0) { g.scale.set((1 + dead * 0.4) * sz, (1 - dead * 0.7) * sz, (1 + dead * 0.4) * sz); g.position.y += dead * 0.3; }
  setFlash(g, A.flash * 0.9);
}

// ================================================================ ボス
const B = {};
B.gravekeeper = () => {
  // 墓守ガルム: 前かがみの巨体、つぎはぎの外套と頭巾、骨の首飾り、縄の帯、錆びたシャベル、鬼火のランタン
  const g = new THREE.Group(), q = {};
  q.legs = [-1, 1].map((s) => { const p = pivot(g, 0, 1.2, s * 0.4); p.add(cap(0.24, 1.15, MAT.coatDark));
    const boot = sph(0.3, MAT.leather, 1.5, 0.7, 1); boot.position.set(0.15, -1.1, 0); p.add(boot);
    const wrap = band(0.25, 0.25, 0.25, MAT.rope, 1, 10); wrap.position.y = -0.75; p.add(wrap); return p; });
  q.body = pivot(g, 0, 1.0);
  const coat = lathe([[0, 0], [1.05, 0.05], [1.18, 0.5], [1.15, 0.8], [1.0, 1.6], [0.6, 2.05], [0, 2.1]], MAT.coat, 18); coat.scale.z = 0.7; coat.rotation.z = -0.25; q.body.add(coat);
  // 裾のぼろ（三角の垂れ）
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2, f = cone(0.16, 0.42, MAT.coatDark, 3); f.rotation.x = Math.PI; f.position.set(Math.cos(a) * 1.08, 0.02, Math.sin(a) * 0.76); q.body.add(f); }
  // つぎはぎ（縫い目の鋲つき）
  for (const [x, y, z, w, h] of [[0.75, 0.9, 0.55, 0.35, 0.3], [-0.6, 1.2, 0.6, 0.3, 0.38], [0.2, 0.45, -0.75, 0.4, 0.28]]) {
    const pt = mesh(new THREE.BoxGeometry(w, h, 0.04), MAT.patch); pt.position.set(x, y, z); pt.lookAt(x * 3, y, z * 3); q.body.add(pt);
    for (const sx of [-1, 1]) { const st = sph(0.025, MAT.rope); st.position.set(x + sx * w * 0.45, y + h * 0.4, z * 1.03); q.body.add(st); } }
  const belt = rim(1.08, 0.06, MAT.rope, 0.72); belt.position.y = 0.55; belt.rotation.z = -0.25; q.body.add(belt);
  // 背中のこぶ
  const hump = sph(0.55, MAT.coat, 1.1, 0.75, 0.85); hump.position.set(-0.55, 1.65, 0); q.body.add(hump);
  q.head = pivot(q.body, 1.0, 1.95); q.head.scale.setScalar(1.25);
  const hood = sph(0.6, MAT.coatDark, 1.05, 0.95, 1); q.head.add(hood);
  const hoodTip = cone(0.28, 0.6, MAT.coatDark, 8); hoodTip.position.set(-0.35, 0.3, 0); hoodTip.rotation.z = 1.9; q.head.add(hoodTip);
  const face = sph(0.36, MAT.ghoul, 0.85, 0.9, 1); face.position.set(0.3, -0.1, 0); q.head.add(face);
  const nose = sph(0.11, MAT.ghoul, 1.3, 1, 1); nose.position.set(0.62, -0.08, 0); q.head.add(nose);
  const jaw = sph(0.26, MAT.ghoul, 1, 0.6, 1.1); jaw.position.set(0.42, -0.36, 0); q.head.add(jaw);
  for (const z of [0.12, -0.12]) { const t = cone(0.035, 0.12, MAT.tusk, 5); t.position.set(0.62, -0.32, z); q.head.add(t); }
  q.eyes = [0.14, -0.14].map((z) => { const sk = sph(0.1, MAT.socket); sk.position.set(0.52, 0.04, z); q.head.add(sk); const e = sph(0.065, MAT.eyeGlow); e.position.set(0.58, 0.04, z); q.head.add(e); return e; });
  // 骨の首飾り
  for (let i = 0; i < 7; i++) { const a = -0.9 + i * 0.3, bn = i % 2 ? sph(0.07, MAT.bone, 1, 1.3, 1) : cone(0.05, 0.16, MAT.bone, 5); bn.position.set(0.55 + Math.cos(a) * 0.25, 1.55 - Math.abs(Math.sin(a)) * 0.05, Math.sin(a) * 0.5); bn.rotation.x = Math.PI; q.body.add(bn); }
  q.arm = pivot(q.body, 0.85, 1.2, 0.6); q.arm.add(cap(0.17, 0.8, MAT.coat));
  const hand = sph(0.17, MAT.ghoul, 1, 1, 1); hand.position.y = -0.82; q.arm.add(hand);
  const shovel = new THREE.Group(); shovel.position.y = -0.8; q.arm.add(shovel);
  shovel.add(mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.2, 8), MAT.wood).translateY(-0.6));
  const grip = mesh(new THREE.BoxGeometry(0.34, 0.08, 0.08), MAT.wood); grip.position.y = 0.5; shovel.add(grip);
  const collar = band(0.09, 0.11, 0.25, MAT.rust, 1, 10); collar.position.y = -1.6; shovel.add(collar);
  const blade = extrude(shapeOf([[-0.4, 0], [0.4, 0], [0.34, -0.8], [0.05, -1.0], [-0.08, -0.9], [-0.34, -0.8]]), 0.06, MAT.rust, 0.02); blade.position.y = -1.7; shovel.add(blade);
  const edge = mesh(new THREE.BoxGeometry(0.5, 0.05, 0.075), MAT.iron); edge.position.y = -2.62; edge.rotation.z = 0.15; shovel.add(edge);
  q.lantern = new THREE.Group(); q.lantern.position.set(-0.9, 0.5, 0.6); q.body.add(q.lantern);
  const chain = mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.35, 4), MAT.blackIron); chain.position.y = 0.42; q.lantern.add(chain);
  q.lantern.add(cone(0.22, 0.14, MAT.blackIron, 4).translateY(0.22));
  for (const [x, z] of [[0.13, 0.13], [-0.13, 0.13], [0.13, -0.13], [-0.13, -0.13]]) q.lantern.add(mesh(new THREE.BoxGeometry(0.035, 0.45, 0.035), MAT.blackIron, x, 0, z));
  q.lantern.add(mesh(new THREE.BoxGeometry(0.32, 0.05, 0.32), MAT.blackIron, 0, -0.24, 0));
  q.lantern.add(sph(0.12, new THREE.MeshBasicMaterial({ color: 0x9cff9c })));
  q.lantern.add(sph(0.2, new THREE.MeshBasicMaterial({ color: 0x6aff8a, transparent: true, opacity: 0.25, depthWrite: false })));
  g.userData.q = q; return g;
};
B.witch = () => {
  // 宵の魔女ヘクセ: 曲がった帽子と星の飾り、乱れた白髪、裂けた二重の裾、骨ばった指、星の房のほうき
  const g = new THREE.Group(), q = {};
  q.root = pivot(g, 0, 0);
  q.broom = new THREE.Group(); q.root.add(q.broom);
  const stick = tube([[1.05, 0.72], [0.4, 0.66], [-0.3, 0.64], [-0.8, 0.58]], 0.05, MAT.wood, 12, false); q.broom.add(stick);
  const knot = sph(0.08, MAT.wood, 1.2, 1, 1); knot.position.set(1.05, 0.72, 0); q.broom.add(knot);
  const bind = band(0.13, 0.13, 0.12, MAT.rope, 1, 10); bind.rotation.z = Math.PI / 2; bind.position.set(-0.78, 0.58, 0); q.broom.add(bind);
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2, tw = tube([[-0.8, 0.58, 0], [-1.15, 0.58 + Math.cos(a) * 0.14, Math.sin(a) * 0.14], [-1.5, 0.55 + Math.cos(a) * 0.26, Math.sin(a) * 0.26]], 0.035, MAT.straw, 6); q.broom.add(tw); }
  const dress = lathe([[0.55, 0.38], [0.45, 0.75], [0.32, 1.25], [0.22, 1.5], [0, 1.55]], MAT.witch, 16); q.root.add(dress);
  const under = lathe([[0.62, 0.3], [0.5, 0.6], [0.36, 0.9], [0, 0.95]], MAT.witchLight, 16); q.root.add(under);
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, f = cone(0.1, 0.3 + (i % 3) * 0.08, i % 2 ? MAT.witch : MAT.witchLight, 3); f.rotation.x = Math.PI; f.position.set(Math.cos(a) * 0.56, 0.36, Math.sin(a) * 0.56); q.root.add(f); }
  const sash = rim(0.3, 0.03, MAT.gold, 1); sash.position.y = 1.18; q.root.add(sash);
  const cape = lathe([[0.4, 0.6], [0.36, 1.1], [0.26, 1.5], [0, 1.58]], MAT.witchLight, 12, ); cape.scale.set(0.6, 1, 1.25); cape.position.x = -0.12; q.root.add(cape);
  q.head = pivot(q.root, 0.1, 1.72); q.head.add(sph(0.24, MAT.hag, 1, 1.05, 0.95));
  const chin = cone(0.08, 0.22, MAT.hag, 6); chin.rotation.z = -2.4; chin.position.set(0.12, -0.18, 0); q.head.add(chin);
  const nose = tube([[0.14, 0.02], [0.3, -0.02], [0.38, -0.1]], 0.05, MAT.hag, 8); q.head.add(nose);
  const wart = sph(0.025, MAT.ghoulDark); wart.position.set(0.3, 0.0, 0.04); q.head.add(wart);
  for (const z of [0.09, -0.09]) { const sk = sph(0.055, MAT.socket); sk.position.set(0.17, 0.08, z); q.head.add(sk); const e = sph(0.035, MAT.eyeGlow); e.position.set(0.21, 0.08, z); q.head.add(e); }
  const grin = mesh(new THREE.BoxGeometry(0.03, 0.025, 0.16), MAT.socket); grin.position.set(0.21, -0.08, 0); q.head.add(grin);
  for (let i = 0; i < 9; i++) { const a = 0.6 + (i / 8) * 2.6, z = Math.cos(a) * 0.22, h = tube([[-0.05, 0.1, z * 0.8], [-0.2, -0.1, z * 1.2], [-0.32 - (i % 3) * 0.06, -0.4 - (i % 2) * 0.1, z * 1.5]], 0.035, MAT.hair2, 6); q.head.add(h); }
  const brim = mesh(new THREE.CylinderGeometry(0.5, 0.52, 0.03, 20), MAT.witch, 0, 0.14, 0); brim.rotation.z = 0.08; q.head.add(brim);
  const hband = band(0.24, 0.25, 0.08, MAT.witchLight, 1, 14); hband.position.y = 0.2; q.head.add(hband);
  const hat = tube([[0, 0.14], [-0.02, 0.5], [-0.12, 0.78], [-0.38, 0.92], [-0.5, 0.82]], 0.24, MAT.witch, 18); q.head.add(hat);
  const star = extrude(shapeOf(Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 0.035 : 0.08, a = (i / 10) * Math.PI * 2; return [Math.sin(a) * r, Math.cos(a) * r]; })), 0.02, MAT.gold, 0.005); star.position.set(0.18, 0.24, 0.1); star.rotation.y = -1.2; q.head.add(star);
  q.arm = pivot(q.root, 0.15, 1.35, 0.25); q.arm.add(cap(0.06, 0.5, MAT.witch)); q.arm.rotation.z = 1.2;
  const cuff = cone(0.12, 0.2, MAT.witchLight, 8); cuff.rotation.x = Math.PI; cuff.position.y = -0.32; q.arm.add(cuff);
  for (let i = 0; i < 4; i++) { const f = tube([[0, -0.45, 0], [(i - 1.5) * 0.04, -0.55, 0.03], [(i - 1.5) * 0.07, -0.62, 0.06]], 0.015, MAT.hag, 4); q.arm.add(f); }
  q.orb = sph(0.14, new THREE.MeshBasicMaterial({ color: 0xe0a0ff, transparent: true, opacity: 0.9 })); q.orb.position.y = -0.55; q.arm.add(q.orb);
  const halo = mesh(new THREE.TorusGeometry(0.2, 0.012, 4, 20), new THREE.MeshBasicMaterial({ color: 0xf0c0ff })); q.orb.add(halo);
  g.userData.q = q; return g;
};
B.riverbeast = () => {
  // 沼獣ヌマヅチ: 平たい頭のぬめった巨体、膜の背びれ、飛び出た目と瞼、歯の並ぶ大顎、ひげ、こぶとぬめりの滴、水かきの前脚、尾
  const g = new THREE.Group(), q = {};
  q.body = pivot(g, 0, 0);
  const b = sph(1.3, MAT.swamp, 1.2, 0.78, 0.85); b.position.set(0, 0.95, 0); q.body.add(b);
  const belly = sph(1.0, MAT.swampBelly, 1.15, 0.42, 0.8); belly.position.set(0.25, 0.45, 0); q.body.add(belly);
  for (let i = 0; i < 5; i++) { const r = band(0.95 - i * 0.05, 0.95 - i * 0.05, 0.04, MAT.swampDark, 0.75, 16); r.position.set(-0.3 + i * 0.25, 0.45, 0); r.rotation.z = Math.PI / 2; r.scale.set(1, 1, 0.42); q.body.add(r); }
  // 膜の背びれ（棘＋膜）
  const finPts = [[-1.5, 1.45], [-1.2, 2.1], [-0.8, 1.9], [-0.4, 2.35], [0.0, 2.0], [0.35, 2.25], [0.6, 1.75], [0.6, 1.55], [-1.5, 1.35]];
  const fin = extrude(shapeOf(finPts), 0.03, MAT.gum, 0.01); q.body.add(fin);
  for (const [x, y] of [[-1.2, 2.1], [-0.4, 2.35], [0.35, 2.25]]) { const sp = tube([[x * 0.9, 1.5], [x, y + 0.05]], 0.04, MAT.swampDark, 4); q.body.add(sp); }
  // こぶとぬめり
  for (const [x, y, z, r] of [[-0.5, 1.6, 0.5, 0.16], [0.2, 1.65, -0.5, 0.13], [-0.9, 1.25, -0.7, 0.18], [0.6, 1.45, 0.62, 0.12], [-1.1, 1.0, 0.75, 0.14]]) { const w = sph(r, MAT.swampDark); w.position.set(x, y, z); q.body.add(w); }
  for (const [x, y, z] of [[0.4, 1.7, 0.4], [-0.6, 1.62, -0.45], [1.0, 1.1, 0.5]]) { const d = sph(0.07, MAT.slime, 0.8, 1.4, 0.8); d.position.set(x, y, z); q.body.add(d); }
  q.eyes = [0.5, -0.5].map((z) => { const stalk = sph(0.22, MAT.swamp, 1, 1.1, 1); stalk.position.set(0.8, 1.5, z); q.body.add(stalk);
    const e = sph(0.18, MAT.mask); e.position.set(0.9, 1.55, z); q.body.add(e); const p = sph(0.09, MAT.socket, 0.6, 1.2, 1); p.position.set(1.05, 1.55, z); q.body.add(p);
    const lid = sph(0.2, MAT.swampDark, 1, 0.5, 1.05); lid.position.set(0.88, 1.7, z); q.body.add(lid); return e; });
  const lip = sph(0.75, MAT.swamp, 1.25, 0.3, 0.95); lip.position.set(0.95, 0.95, 0); q.body.add(lip);
  for (let i = 0; i < 7; i++) { const z = -0.55 + i * 0.18, t = cone(0.045, 0.16, MAT.tusk, 4); t.rotation.x = Math.PI; t.position.set(1.25 + Math.cos(z) * 0.2 - 0.2, 0.85, z); q.body.add(t); }
  q.jaw = pivot(q.body, 0.4, 0.6); const j = sph(0.7, MAT.swamp, 1.3, 0.35, 1.0); j.position.x = 0.5; q.jaw.add(j);
  const tongue = sph(0.4, MAT.gum, 1.4, 0.2, 0.7); tongue.position.set(0.5, 0.12, 0); q.jaw.add(tongue);
  for (let i = 0; i < 6; i++) { const z = -0.45 + i * 0.18, t = cone(0.04, 0.14, MAT.tusk, 4); t.position.set(0.95, 0.08, z); q.jaw.add(t); }
  for (const z of [0.55, -0.55]) for (const k of [0, 1]) { const w = tube([[1.4, 0.85 - k * 0.12, z * 0.8], [1.9, 0.55 - k * 0.2, z * 1.1], [2.2, 0.15 - k * 0.15, z * 1.3]], 0.035, MAT.swampDark, 10); q.body.add(w); }
  for (const z of [0.7, -0.7]) { const leg = cap(0.2, 0.6, MAT.swamp); leg.position.set(0.7, 0.6, z); leg.rotation.z = 0.3; q.body.add(leg);
    for (let i = 0; i < 3; i++) { const toe = cone(0.06, 0.25, MAT.swampDark, 5); toe.rotation.z = -Math.PI / 2; toe.position.set(0.95, 0.05, z + (i - 1) * 0.1); q.body.add(toe); }
    const web = extrude(shapeOf([[0.75, 0.05], [1.15, 0.05], [1.0, 0.18]]), 0.2, MAT.gum, 0.005); web.position.z = z; q.body.add(web); }
  const tail = tube([[-1.4, 0.7], [-2.0, 0.55, 0.2], [-2.5, 0.35, -0.1], [-2.8, 0.25, 0.1]], 0.32, MAT.swamp, 16); q.body.add(tail);
  g.userData.q = q; return g;
};
B.warden = () => {
  // 翼の守護者: 青銅の鳥の像。3 段の羽根の翼（外側は長い風切り）、胸の羽毛の段、冠羽、鋭い嘴、目の宝玉、鉤爪の脚、尾羽
  const g = new THREE.Group(), q = {};
  q.body = pivot(g, 0, 0);
  const torso = lathe([[0.45, 0.4], [0.58, 0.9], [0.55, 1.4], [0.42, 1.8], [0.25, 2.0], [0, 2.02]], MAT.bronze, 16); torso.scale.z = 0.8; q.body.add(torso);
  for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) { const a = -0.9 + i * 0.36, f = sph(0.14, r % 2 ? MAT.bronzeDark : MAT.bronze, 1, 1.3, 0.4); f.position.set(Math.cos(a) * (0.5 - r * 0.03), 1.55 - r * 0.25, Math.sin(a) * 0.42); f.rotation.y = -a; q.body.add(f); }
  const gem = sph(0.11, MAT.eyeBlue); gem.position.set(0.52, 1.45, 0); q.body.add(gem);
  const collar = rim(0.36, 0.05, MAT.gold, 0.8); collar.position.y = 1.9; q.body.add(collar);
  q.head = pivot(q.body, 0, 2.1); q.head.add(sph(0.45, MAT.bronze, 1, 0.85, 0.9));
  q.eyes = [0.17, -0.17].map((z) => { const r = sph(0.15, MAT.mask); r.position.set(0.32, 0.03, z); q.head.add(r); const e = sph(0.07, MAT.socket); e.position.set(0.44, 0.03, z); q.head.add(e);
    const brow = mesh(new THREE.BoxGeometry(0.22, 0.05, 0.08), MAT.bronzeDark); brow.position.set(0.36, 0.16, z); brow.rotation.z = -0.35; q.head.add(brow); return e; });
  const beakU = tube([[0.38, 0.0], [0.6, -0.04], [0.78, -0.16], [0.8, -0.26]], 0.1, MAT.gold, 10); q.head.add(beakU);
  const beakL = cone(0.06, 0.25, MAT.bronzeDark, 4); beakL.rotation.z = -Math.PI / 2 - 0.3; beakL.position.set(0.42, -0.14, 0); q.head.add(beakL);
  for (let i = 0; i < 5; i++) { const c = tube([[-0.05, 0.3], [-0.3 - i * 0.05, 0.55 + (i % 2) * 0.1, (i - 2) * 0.08], [-0.6 - i * 0.08, 0.6 - i * 0.05, (i - 2) * 0.13]], 0.05, i % 2 ? MAT.gold : MAT.bronze, 8); q.head.add(c); }
  q.wings = [-1, 1].map((s) => {
    const p = pivot(q.body, -0.1, 1.5, s * 0.35);
    const arm = tube([[0, 0, 0], [0.4, 0.3, 0], [1.2, 0.5, 0], [2.0, 0.35, 0]], 0.07, MAT.bronzeDark, 12, false); arm.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2; p.add(arm);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) {
      const L = [0.6, 0.9, 1.3][row] + i * 0.08, x0 = 0.25 + i * 0.32;
      const f = extrude(shapeOf([[0, 0], [0.09, -L * 0.15], [0.05, -L], [-0.03, -L * 0.85], [-0.07, -L * 0.1]]), 0.025, row === 2 ? MAT.bronze : row === 1 ? MAT.bronzeDark : MAT.bronze, 0.006);
      f.position.set(x0, 0.45 - row * 0.12 + Math.sin(i * 0.5) * 0.1, row * 0.01); f.rotation.z = -0.35 - i * 0.08; const h = new THREE.Group(); h.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2; h.updateMatrix(); f.updateMatrix(); f.applyMatrix4(h.matrix); p.add(f); // 回転を羽根に焼き込み、同じ翼の羽根をまとめられるようにする
    }
    return p;
  });
  for (let i = 0; i < 5; i++) { const f = extrude(shapeOf([[0, 0], [0.08, -0.1], [0.05, -0.9 - (i === 2 ? 0.25 : 0)], [-0.05, -0.85], [-0.08, -0.1]]), 0.025, i % 2 ? MAT.bronzeDark : MAT.bronze, 0.005); f.position.set(-0.4, 0.55, 0); f.rotation.set(Math.PI / 2 * 0, (i - 2) * 0.35, 0.9); q.body.add(f); }
  q.legs = [-1, 1].map((s) => { const p = pivot(q.body, 0, 0.45, s * 0.22); p.add(cap(0.08, 0.45, MAT.blackIron));
    for (let i = 0; i < 3; i++) { const t = tube([[0, -0.42, 0], [0.12, -0.46, (i - 1) * 0.08], [0.22, -0.52, (i - 1) * 0.12]], 0.03, MAT.blackIron, 6); p.add(t); }
    const back = tube([[0, -0.42], [-0.15, -0.5]], 0.03, MAT.blackIron, 4); p.add(back); return p; });
  g.userData.q = q; return g;
};
B.flameknight = () => {
  // 炎騎士ヴァルグ: 黒鉄の重装に溶岩の割れ目、角の兜と燃える目の細隙、肩の棘、腰当て、炎のマント、燃える大剣。第 2 段階で全身から炎
  const g = new THREE.Group(), q = {};
  q.legs = [-1, 1].map((s) => { const p = pivot(g, 0, 1.1, s * 0.24); p.add(cap(0.15, 1.1, MAT.blackIron));
    const knee = sph(0.16, MAT.blackIron, 1.2, 1, 1); knee.position.set(0.08, -0.5, 0); p.add(knee);
    const kspike = cone(0.05, 0.18, MAT.blackIron, 5); kspike.rotation.z = -Math.PI / 2; kspike.position.set(0.2, -0.5, 0); p.add(kspike);
    const crack = mesh(new THREE.BoxGeometry(0.03, 0.35, 0.03), MAT.lava, 0.15, -0.25, 0); crack.rotation.z = 0.3; p.add(crack);
    const boot = sph(0.2, MAT.blackIron, 1.6, 0.7, 1); boot.position.set(0.12, -1.05, 0); p.add(boot); return p; });
  q.body = pivot(g, 0, 1.0);
  const torso = lathe([[0, 0], [0.5, 0.05], [0.62, 0.55], [0.58, 1.05], [0.36, 1.25], [0, 1.27]], MAT.blackIron, 18); torso.scale.z = 0.78; q.body.add(torso);
  for (const [x, y, rz, h] of [[0.5, 0.65, 0.5, 0.9], [0.45, 0.4, -0.7, 0.5], [0.3, 0.95, 1.2, 0.4], [-0.45, 0.6, -0.4, 0.7]]) { const v = mesh(new THREE.BoxGeometry(0.045, h, 0.045), MAT.lava, x, y, 0); v.rotation.z = rz; q.body.add(v); }
  const core = sph(0.12, MAT.lava); core.position.set(0.55, 0.75, 0); q.body.add(core);
  const skirt = lathe([[0.52, 0.12], [0.62, -0.2], [0.68, -0.45], [0.5, -0.45]], MAT.blackIron, 14); skirt.scale.z = 0.8; q.body.add(skirt);
  const belt = rim(0.56, 0.05, MAT.gold, 0.8); belt.position.y = 0.1; q.body.add(belt);
  for (const z of [0.45, -0.45]) { const pad = sph(0.32, MAT.blackIron, 1, 0.7, 1); pad.position.set(0, 1.15, z); q.body.add(pad);
    for (let i = 0; i < 3; i++) { const sp = cone(0.06, 0.32 - i * 0.06, MAT.blackIron, 5); sp.position.set(-0.1 + i * 0.12, 1.3, z * 1.15); sp.rotation.x = z > 0 ? 0.4 : -0.4; q.body.add(sp); } }
  q.cape = new THREE.Group(); q.body.add(q.cape);
  for (let i = 0; i < 7; i++) { const z = -0.4 + i * 0.13, f = tube([[-0.35, 1.15, z], [-0.55, 0.5, z * 1.2], [-0.7, -0.2 - (i % 3) * 0.15, z * 1.35]], 0.09, i % 2 ? MAT.ember : MAT.flame, 8); q.cape.add(f); }
  q.head = pivot(q.body, 0.1, 1.5); q.head.add(lathe([[0, -0.27], [0.3, -0.27], [0.34, 0.05], [0.24, 0.3], [0, 0.34]], MAT.blackIron, 16));
  const visor = mesh(new THREE.BoxGeometry(0.14, 0.07, 0.42), MAT.lava, 0.26, 0, 0); q.head.add(visor);
  const chin = cone(0.16, 0.22, MAT.blackIron, 6); chin.rotation.z = Math.PI; chin.position.set(0.18, -0.2, 0); q.head.add(chin);
  for (const z of [0.26, -0.26]) { const h = tube([[0, 0.15, z * 0.8], [-0.05, 0.4, z * 1.4], [-0.25, 0.6, z * 1.6], [-0.4, 0.55, z * 1.5]], 0.07, MAT.blackIron, 10); q.head.add(h); }
  const crest = extrude(shapeOf([[-0.25, 0.3], [0.15, 0.32], [0.0, 0.55], [-0.35, 0.6]]), 0.04, MAT.ember, 0.005); q.head.add(crest);
  q.arm = pivot(q.body, 0.35, 0.95, 0.5); q.arm.add(cap(0.12, 0.5, MAT.blackIron));
  const gaunt = sph(0.14, MAT.blackIron, 1.1, 1, 1); gaunt.position.y = -0.48; q.arm.add(gaunt);
  const sword = new THREE.Group(); sword.position.y = -0.5; q.arm.add(sword);
  sword.add(mesh(new THREE.BoxGeometry(0.46, 0.08, 0.1), MAT.gold));
  for (const x of [-0.25, 0.25]) sword.add(sph(0.06, MAT.lava).translateX(x));
  sword.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.3, 6), MAT.leather).translateY(0.18));
  sword.add(sph(0.06, MAT.gold).translateY(0.36));
  const bl = extrude(shapeOf([[-0.08, 0], [0.08, 0], [0.1, -1.4], [0, -1.7], [-0.1, -1.4]]), 0.04, MAT.blackIron, 0.01); bl.position.y = -0.05; sword.add(bl);
  const edge = extrude(shapeOf([[-0.03, -0.05], [0.03, -0.05], [0.04, -1.4], [0, -1.62], [-0.04, -1.4]]), 0.06, MAT.lava, 0.005); edge.position.y = -0.05; sword.add(edge);
  q.blaze = new THREE.Group(); sword.add(q.blaze);
  for (let i = 0; i < 5; i++) { const f = cone(0.08, 0.35, MAT.flame, 6); f.position.set((i % 2 ? 0.1 : -0.1), -0.3 - i * 0.28, 0); f.rotation.z = (i % 2 ? -1 : 1) * 0.4; q.blaze.add(f); }
  q.sword = sword;
  q.aura = new THREE.Group(); g.add(q.aura);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, f = cone(0.14, 0.6 + (i % 3) * 0.25, MAT.flame, 6); f.position.set(Math.cos(a) * 0.55, 1.0 + (i % 2) * 0.6, Math.sin(a) * 0.45); q.aura.add(f); }
  g.userData.q = q; return g;
};
B.lord = () => {
  // 魔城の主ノクス: 赤い裏地の大外套と高い襟、骨の冠と角、多眼の仮面、胸の骨飾り、長い爪の手、渦巻く宝珠と周りを回る小珠
  const g = new THREE.Group(), q = {};
  q.body = pivot(g, 0, 0);
  q.cloak = lathe([[1.9, 0.1], [1.5, 0.8], [1.0, 1.8], [0.55, 2.7], [0.3, 3.1], [0, 3.15]], MAT.lordRobe, 24); q.cloak.scale.z = 0.6; q.body.add(q.cloak);
  const lining = lathe([[1.84, 0.12], [1.45, 0.8], [0.97, 1.8], [0.5, 2.7], [0, 2.75]], MAT.lordLining, 24); q.cloak.add(lining);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, f = cone(0.2, 0.4, MAT.lordRobe, 3); f.rotation.x = Math.PI; f.position.set(Math.cos(a) * 1.85, 0.12, Math.sin(a) * 1.85); q.cloak.add(f); }
  const hem = rim(1.85, 0.04, MAT.gold, 1); hem.position.y = 0.15; q.cloak.add(hem);
  for (const s of [-1, 1]) { const col = extrude(shapeOf([[0, 0], [0.45, 0.2], [0.6, 0.9], [0.2, 0.7]]), 0.03, MAT.lordLining, 0.01); col.position.set(-0.1, 2.9, s * 0.4); col.rotation.y = s * 0.6 + Math.PI / 2; q.body.add(col);
    const colB = extrude(shapeOf([[0, 0], [0.47, 0.2], [0.63, 0.92], [0.2, 0.72]]), 0.02, MAT.lordRobe, 0.005); colB.position.set(-0.13, 2.9, s * 0.42); colB.rotation.y = s * 0.6 + Math.PI / 2; q.body.add(colB); }
  for (let i = 0; i < 5; i++) { const r = cone(0.05, 0.2, MAT.bone, 4); r.rotation.z = -Math.PI / 2; r.position.set(0.4, 2.3 - i * 0.15, 0); r.scale.y = 1.6 - Math.abs(i - 2) * 0.25; q.body.add(r); }
  const brooch = sph(0.1, MAT.eyeRed); brooch.position.set(0.42, 2.6, 0); q.body.add(brooch);
  q.head = pivot(q.body, 0, 3.3); q.head.add(sph(0.5, MAT.lordFace, 1, 1.1, 0.95));
  const mask = sph(0.42, MAT.bone, 0.6, 1, 1); mask.position.set(0.18, -0.05, 0); q.head.add(mask);
  for (let i = 0; i < 5; i++) { const t = cone(0.03, 0.12, MAT.tusk, 4); t.rotation.x = Math.PI; t.position.set(0.42, -0.32, -0.12 + i * 0.06); q.head.add(t); }
  for (const s of [-1, 1]) { const h = tube([[0, 0.3, s * 0.3], [0.05, 0.75, s * 0.55], [-0.2, 1.1, s * 0.6], [-0.45, 1.15, s * 0.45]], 0.1, MAT.blackIron, 12); q.head.add(h); }
  for (let i = 0; i < 7; i++) { const c = cone(0.05, 0.25 + (i === 3 ? 0.25 : (i % 2) * 0.1), MAT.bone, 4); const a = -0.9 + i * 0.3; c.position.set(Math.cos(a) * 0.1, 0.42, Math.sin(a) * 0.42); q.head.add(c); }
  const crown = band(0.44, 0.46, 0.08, MAT.gold, 1, 20); crown.position.y = 0.42; q.head.add(crown);
  q.eyes = [[0.42, 0.05, 0.18], [0.42, 0.05, -0.18], [0.47, 0.25, 0], [0.4, 0.22, 0.32], [0.4, 0.22, -0.32]].map(([x, y, z]) => { const sk = sph(0.085, MAT.socket); sk.position.set(x - 0.02, y, z); q.head.add(sk); const e = sph(0.06, MAT.eyeGlow); e.position.set(x, y, z); q.head.add(e); return e; });
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const cl = tube([[1.05, 1.95, s * 0.35], [1.3, 1.85 - i * 0.04, s * (0.3 + i * 0.06)], [1.5, 1.65 - i * 0.05, s * (0.28 + i * 0.09)]], 0.03, MAT.lordFace, 6); q.body.add(cl); }
  for (const s of [-1, 1]) { const sl = tube([[0.5, 2.4, s * 0.3], [0.85, 2.15, s * 0.35], [1.1, 1.98, s * 0.33]], 0.13, MAT.lordRobe, 10, false); q.body.add(sl); }
  q.orb = sph(0.3, new THREE.MeshBasicMaterial({ color: 0xb080ff, transparent: true, opacity: 0.9 })); q.orb.position.set(1.55, 1.45, 0); q.body.add(q.orb);
  for (let i = 0; i < 2; i++) { const r = mesh(new THREE.TorusGeometry(0.45 + i * 0.12, 0.015, 4, 28), new THREE.MeshBasicMaterial({ color: 0xe0c0ff })); r.rotation.set(1.1 + i * 0.6, i * 0.8, 0); q.orb.add(r); }
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2, m = sph(0.07, MAT.eyeBlue); m.position.set(Math.cos(a) * 0.55, Math.sin(a) * 0.2, Math.sin(a) * 0.55); q.orb.add(m); }
  g.userData.q = q; return g;
};
export function buildBoss(type) { const g = B[type](); g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); return smallNoShadow(mergeStatic(g)); }
export function poseBoss(g, b, time) {
  const q = g.userData.q, st = b.st, t = b.t;
  const k = (s, d) => (st === s ? Math.min(1, t / d) : 0);
  g.visible = true;
  switch (b.type) {
    case 'gravekeeper': {
      const wind = k('chargeWind', 0.8), slamW = k('slamWind', 0.7), charge = st === 'charge';
      q.body.position.y = 1.0 - wind * 0.25;
      { const GL = bossLegs(b); q.legs.forEach((l, i) => { l.rotation.z = Math.atan2(GL[i].x, 1.15 - GL[i].h); l.position.y = 1.2 + GL[i].h; }); } // 進んだ距離で回す（足先が床で止まる）
      q.arm.rotation.z = slamW ? 2.4 * slamW : st === 'slam' || st === 'recover' ? -0.9 : charge ? -1.2 : -0.3;
      q.eyes.forEach((e) => (e.material = wind || charge ? MAT.eyeRed : MAT.eyeGlow));
      q.head.rotation.z = st === 'stun' ? Math.sin(time * 8) * 0.3 : wind * 0.3;
      { const lup = b.st === 'lanternWind' ? Math.min(1, b.t / 0.9) : b.st === 'lantern' ? 1 : 0; q.lantern.position.y = 0.5 + lup * 1.9 + Math.sin(time * 3) * 0.05; q.lantern.scale.setScalar(1 + lup * 0.4); } // 3 つ目の攻撃: ランタンを掲げる
      break;
    }
    case 'witch': {
      const fan = k('fanWind', 0.8), land = st === 'landed';
      q.broom.visible = !land; q.root.position.y = Math.sin(time * 4) * 0.05;
      const bolt = st === 'boltWind' ? Math.min(1, t / 0.5) : 0; // 落雷の詠唱は腕を高く
      q.arm.rotation.z = 1.2 + fan * 0.6 + bolt * 1.0; q.orb.scale.setScalar(0.7 + Math.max(fan, bolt) * 1.5);
      q.head.rotation.z = land ? Math.sin(time * 6) * 0.2 : 0;
      break;
    }
    case 'riverbeast': {
      g.visible = b.introT > 0 || (st !== 'submerged' && st !== 'ripple' && st !== 'geyserWind');
      const open = st === 'onLand' && t > 0.75 && t < 1.3 ? 1 : 0;
      q.jaw.rotation.z = -open * 0.5; q.body.rotation.z = st === 'leap' ? Math.atan2(b.vy, Math.abs(b.vx) + 1) * 0.5 : 0;
      break;
    }
    case 'warden': {
      const dw = k('diveWind', 0.8), perch = st === 'perch', dive = st === 'dive' || st === 'impact';
      const flap = perch ? 0.1 : dive ? -0.6 : st === 'rainWind' ? Math.sin(time * 22) * 1.0 + 0.3 : Math.sin(time * 9) * 0.6 + dw * 0.8; // 羽根の雨は大きく速く羽ばたく
      q.wings.forEach((w, i) => (w.rotation.x = (i ? -1 : 1) * (0.3 + flap * 0.5)));
      q.eyes.forEach((e) => (e.material = dw ? MAT.eyeRed : MAT.socket));
      q.body.rotation.z = dive ? -0.5 : 0;
      break;
    }
    case 'flameknight': {
      const ww = k('waveWind', 0.7), bw = k('ballWind', 0.6), sw = k('slashWind', 0.5), slash = st === 'slash', rec = st === 'recover';
      const ew = k('eruptWind', 0.7), plant = st === 'plant'; // 火柱: 剣を高く掲げ → 地に突き立てる
      q.arm.rotation.z = plant ? 0.25 : ew ? 3.0 * ew : slash ? -1.6 : sw ? 1.2 * sw : ww ? 2.8 * ww : bw ? 2.0 * bw : rec ? -1.3 : -0.5;
      { const GL = bossLegs(b); q.legs.forEach((l, i) => { l.rotation.z = Math.atan2(GL[i].x, 1.1 - GL[i].h); l.position.y = 1.1 + GL[i].h; }); } // 進んだ距離で回す（足先が床で止まる）
      // 第 2 段階から全身と剣が燃える（炎は揺らぐ）
      const hot = b.phase >= 2; q.aura.visible = hot; q.blaze.visible = hot || slash || sw > 0;
      if (hot) q.aura.children.forEach((f, i) => { f.scale.y = 0.8 + Math.sin(time * 9 + i * 1.7) * 0.25; });
      q.cape.children.forEach((f, i) => { f.rotation.x = Math.sin(time * 6 + i) * 0.08; });
      break;
    }
    case 'lord': {
      let a = 1; if (st === 'warpOut') a = 1 - Math.min(1, t / 0.45); if (st === 'warpIn') a = Math.min(1, t / 0.4);
      g.visible = a > 0.05; g.scale.set(a, 1, a);
      const ring = Math.max(k('ringWind', 0.8), k('boneWind', 0.8), k('hellWind', 0.9), st === 'channel' ? 1 : 0, k('quakeWind', 0.5) * 0.6);
      q.cloak.scale.set(1 + Math.sin(time * 2) * 0.05 + ring * 0.2, 1, 0.6);
      q.eyes.forEach((e, i) => { e.visible = i < (b.phase >= 3 ? 5 : b.phase >= 2 ? 3 : 2); e.material = st === 'sweepWind' ? MAT.eyeRed : MAT.eyeGlow; });
      q.orb.scale.setScalar(1 + ring + Math.sin(time * 6) * 0.1); q.orb.material.color.set(b.phase >= 3 ? 0xff5060 : 0xb080ff); q.orb.rotation.y = time * 1.5; q.orb.rotation.z = Math.sin(time) * 0.3;
      break;
    }
  }
  if (b.introT >= 0) { const I = bossIntro(b.type, b.introT); if (I.alpha < 1 || I.dx || I.dy || I.rot || I.sx !== 1 || I.sy !== 1) { g.scale.set(g.scale.x * I.sx, g.scale.y * I.sy, g.scale.z * I.sx); g.position.x += I.dx * (b.face || -1); g.position.y += I.dy; g.rotation.z = -I.rot * (b.face || -1); g.visible = g.visible && I.alpha > 0.15; } } // 登場の見せ場（2D と同じ表。地面・水面からの出現は地形の奥行きで隠れる）
  if (st === 'dying') { const X = bossDeath(b.type, b.deadT, time), f = 0.55 + 0.45 * X.alpha; g.scale.set(g.scale.x * X.sx * f, g.scale.y * X.sy * f, g.scale.z * X.sx * f); g.position.x += X.dx; g.position.y += X.dy; g.rotation.z = X.rot; g.visible = g.visible && X.alpha > 0.04; } // ボスごとのやられ方（2D と同じ表）
  setFlash(g, b.hitT > 0 ? (b.hitT / 0.1) * 0.7 : 0);
}
