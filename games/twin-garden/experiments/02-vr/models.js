// ツイン・ガーデン VR — 3D モデル（外部ファイルなし。回転体・押し出し・球の変形で組み立てる）
// 単位は盤面の論理単位（1 = 盤の 1 マス）。ワールドへは庭のグループの縮尺で写す。
import * as THREE from 'three';
import { MARKS } from '/shared/ui/marks.js';
import { makeRng } from '/shared/core/rng.js';

const TAU = Math.PI * 2;
const V2 = (x, y) => new THREE.Vector2(x, y);
const std = (o) => new THREE.MeshStandardMaterial(o);

export const MAT = {
  stone: std({ color: 0xcbb393, roughness: 0.85, metalness: 0 }),
  stoneDark: std({ color: 0x6b5238, roughness: 0.9 }),
  rope: std({ color: 0xc9a46a, roughness: 0.95 }),
  moss: std({ color: 0x5f9a4a, roughness: 1, flatShading: true }),
  red: std({ color: 0xff4f57, roughness: 0.38, metalness: 0.0 }),
  blue: std({ color: 0x3f9dff, roughness: 0.32, metalness: 0.05 }),
  white: std({ color: 0xffffff, roughness: 0.4 }),
  mark: std({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.3 }), // 印は光らせて形をはっきり見せる
  eye: std({ color: 0x15101c, roughness: 0.2 }),
  eyeVC: std({ color: 0xffffff, roughness: 0.3, vertexColors: true }),
  mouth: std({ color: 0x5a1020, roughness: 0.5, side: THREE.DoubleSide }),
  tongue: std({ color: 0xff7f95, roughness: 0.5, side: THREE.DoubleSide }),
  leaf: std({ color: 0x4fbf5a, roughness: 0.6, side: THREE.DoubleSide }),
  stem: std({ color: 0x2f7d32, roughness: 0.7 }),
  mushStem: std({ color: 0xfff0d2, roughness: 0.7 }),
  caps: [std({ color: 0xff5a3c, roughness: 0.45 }), std({ color: 0xffa040, roughness: 0.45 }), std({ color: 0xe8507f, roughness: 0.45 })],
  spot: std({ color: 0xfffbf2, roughness: 0.5 }),
  mushVC: std({ color: 0xffffff, roughness: 0.5, vertexColors: true }),
  beetle: std({ color: 0x7a2fb0, roughness: 0.25, metalness: 0.35 }),
  beetleDark: std({ color: 0x2a1636, roughness: 0.6 }),
  spike: std({ color: 0xffd1f0, roughness: 0.4 }),
  burr: std({ color: 0x4a2216, roughness: 0.5, emissive: 0x6a1a00, emissiveIntensity: 1 }), // 燃えさしの濃い芯（赤いキノコの子と明るさで見分ける）
  burrSpike: std({ color: 0x3e2618, roughness: 0.6 }), // 濃い栗色のとげ（赤いキノコの子と色が近すぎた〔tools/color-audit-3d.mjs で ΔE 3.6〕。光る芯は橙のまま）
  capRim: new THREE.MeshBasicMaterial({ color: 0x3a2414 }), // キノコの子のかさの濃い縁どり（かさの回転体は点の並びが上から下なので面の向きが内向き。表面だけ描けば奥側の殻だけが見える）（1・2 型の色覚で黄・橙のかさが芝に溶けないように明るさの差をつける）
  burrRim: new THREE.MeshBasicMaterial({ color: 0xffc83a, side: THREE.BackSide }), // イガ火の芯の黄色い縁どり（1・2 型の色覚で濃い赤の芯が夕暮れの芝・月夜の赤いキノコの子と近くなるため。黄は 1・2・3 型とも明るく残る）
  outline: new THREE.MeshBasicMaterial({ color: 0xfff6e0, side: THREE.BackSide }), // 自機の明るい縁どり（赤緑の色覚で芝に溶けないように）
  pegRim: new THREE.MeshBasicMaterial({ color: 0x2e1f12, transparent: true, opacity: 0.85, depthWrite: false }),
  glowEye: std({ color: 0xfff15a, emissive: 0xffe030, emissiveIntensity: 1.6 }),
  soil: std({ color: 0x6b4a2e, roughness: 1 }),
  petal: std({ color: 0xff8fc8, roughness: 0.5, side: THREE.DoubleSide }),
  pollen: std({ color: 0xffe14d, roughness: 0.5, emissive: 0x403000 }),
  wood: std({ color: 0xa96a36, roughness: 0.7 }),
  woodDark: std({ color: 0x6a3d1a, roughness: 0.8 }),
  gold: std({ color: 0xffcf40, roughness: 0.25, metalness: 0.9 }),
  shadow: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }),
};

// 接地影（柔らかい円）。リアルタイムの影に加えて、小物の接地感を確実に出す
let shadowTex = null;
function blobTexture() {
  if (shadowTex) return shadowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.22)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  shadowTex = new THREE.CanvasTexture(c); shadowTex.colorSpace = THREE.SRGBColorSpace;
  return shadowTex;
}
const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
// own = true は自機用（跳ねると大きさと濃さを変えるので自前の材質）。ほかは目印の Object3D だけ置き、
// scene の updateBlobs が濃さごとの InstancedMesh にまとめて描く（影 1 つで描画の呼び出し 1 回だったのを、濃さの種類の数に。改善 160）
export function blob(r, op = 1, own = false) {
  const m = own ? new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: op })) : new THREE.Object3D();
  m.scale.set(r * 2, 1, r * 2); m.position.y = 0.012; m.renderOrder = 1;
  if (!own) m.userData.blobOp = op;
  return m;
}
export function makeBlobBatch(op, max) {
  const mat = new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: op });
  const im = new THREE.InstancedMesh(blobGeo, mat, max);
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.renderOrder = 1; im.count = 0;
  return im;
}

const lathe = (pts, seg = 40) => new THREE.LatheGeometry(pts.map(([x, y]) => V2(x, y)), seg);
const sphere = (r, w = 32, h = 20) => new THREE.SphereGeometry(r, w, h);

// ───────── 共有ジオメトリ ─────────
const G = {
  peg: lathe([[0, 0], [0.27, 0], [0.29, 0.06], [0.24, 0.12], [0.22, 0.62], [0.26, 0.68], [0.27, 0.78], [0.22, 0.86], [0.1, 0.9], [0, 0.91]], 36),
  pegRing: new THREE.TorusGeometry(0.235, 0.025, 10, 40).rotateX(Math.PI / 2),
  pegRope: new THREE.TorusGeometry(0.235, 0.018, 8, 40),
  moss: new THREE.IcosahedronGeometry(0.075, 0),
  eyeW: sphere(0.075, 16, 12), eyeP: sphere(0.04, 12, 8), eyeHL: sphere(0.013, 8, 6),
  smile: new THREE.TorusGeometry(0.05, 0.012, 6, 16, Math.PI * 0.8).rotateZ(Math.PI * 0.1),
  mouthOpen: new THREE.CircleGeometry(0.065, 24, Math.PI, Math.PI), // 下向きの半月（大きく開けた口）
  ohMouth: new THREE.CircleGeometry(0.05, 20), // 丸い「お」の口（キノコの子の驚き）
  tongue: new THREE.CircleGeometry(0.035, 16, 0, Math.PI),
  happyEye: new THREE.TorusGeometry(0.05, 0.014, 6, 16, Math.PI), // ∩ の形（笑った目）
  brow: new THREE.BoxGeometry(0.1, 0.022, 0.02),
  cheek: new THREE.CircleGeometry(0.06, 20),
  redBody: lathe(Array.from({ length: 21 }, (_, i) => { const t = i / 20, a = -Math.PI / 2 + t * Math.PI; return [Math.max(0, Math.cos(a) * 0.42 * (1 - 0.12 * t)), 0.42 + Math.sin(a) * 0.42 + t * 0.06]; }), 48),
  leaf: (() => { const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(0.12, 0.1, 0, 0.3); s.quadraticCurveTo(-0.12, 0.1, 0, 0); return new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 12 }); })(),
  tri: (() => { const s = new THREE.Shape(); s.moveTo(0, 0.13); s.lineTo(0.12, -0.08); s.lineTo(-0.12, -0.08); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2 }); })(),
  ring: new THREE.TorusGeometry(0.075, 0.022, 10, 32),
  mushCap: lathe([[0, 0.5], [0.12, 0.49], [0.22, 0.44], [0.29, 0.36], [0.31, 0.3], [0.27, 0.27], [0.1, 0.28], [0, 0.28]], 32),
  mushStem: lathe([[0, 0], [0.13, 0], [0.15, 0.08], [0.13, 0.22], [0.1, 0.3], [0, 0.3]], 24),
  spot: sphere(0.05, 12, 8),
  beetle: sphere(0.33, 32, 20),
  spike: new THREE.ConeGeometry(0.06, 0.2, 10),
  leg: new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6),
  burr: sphere(0.26, 28, 18),
  burrSpike: new THREE.ConeGeometry(0.07, 0.3, 10),
  burrBrow: new THREE.BoxGeometry(0.13, 0.03, 0.03),
  soil: sphere(0.32, 24, 12).scale(1, 0.35, 1),
  seed: sphere(0.06, 12, 8),
  stem: new THREE.CylinderGeometry(0.025, 0.035, 0.55, 8).translate(0, 0.275, 0),
  petal: sphere(0.12, 16, 10).scale(1, 0.35, 0.6),
  pollen: sphere(0.09, 16, 10),
  chestBody: (() => { const s = roundRectShape(0.9, 0.4, 0.06); return new THREE.ExtrudeGeometry(s, { depth: 0.6, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 }).translate(0, 0.2, -0.3); })(),
  chestLid: new THREE.CylinderGeometry(0.31, 0.31, 0.92, 28, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).translate(0, 0, 0.31),
  band: new THREE.BoxGeometry(0.94, 0.07, 0.64),
  pegRim: new THREE.RingGeometry(0.27, 0.46, 36).rotateX(-Math.PI / 2),
  lock: new THREE.BoxGeometry(0.12, 0.16, 0.06),
};
/** 面ごとに作り直すものを片付けるとき、共有のジオメトリ・素材は残す（他の面・他の物でも使うため） */
export const SHARED_GEO = new Set(Object.values(G));
export const SHARED_MAT = new Set(Object.values(MAT).flat());
/** 庭から外したものの、使い捨てのジオメトリ・素材・テクスチャを解放する */
export function disposeUnique(obj) {
  obj.traverse((o) => {
    if (o.geometry && !SHARED_GEO.has(o.geometry)) o.geometry.dispose();
    for (const m of [].concat(o.material || [])) if (!SHARED_MAT.has(m)) { if (m.map) m.map.dispose(); m.dispose(); }
  });
}

function roundRectShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

// merge: 白目と光の点を 1 つの形に（光の点を動かさないキノコの子・敵。自機は視線で光の点を動かすので分けたまま）
let eyeWHL = null;
function eyes(parent, y, z, spread, scale = 1, merge = false) {
  const out = [];
  // キノコの子・トゲムシの目は黒目を動かさないので、白目・黒目・光を頂点色で 1 つにまとめる（1 つの目で描画の呼び出し 1 回。改善 159・160）
  if (merge && !eyeWHL) { eyeWHL = mergeParts([[G.eyeW, new THREE.Matrix4(), 0xffffff], [G.eyeP, mat4(0, 0, 0.055), 0x15101c], [G.eyeHL, mat4(-0.015, 0.02, 0.09), 0xffffff]]); SHARED_GEO.add(eyeWHL); }
  for (const s of [-1, 1]) {
    // 白目と黒目をまとめたグループ（まばたき・表情で縦に縮める）
    const e = new THREE.Group(); e.position.set(s * spread, y, z); e.scale.setScalar(scale); parent.add(e);
    const w = new THREE.Mesh(merge ? eyeWHL : G.eyeW, merge ? MAT.eyeVC : MAT.white); e.add(w);
    if (!merge) { const p = new THREE.Mesh(G.eyeP, MAT.eye); p.position.z = 0.055; e.add(p); }
    if (!merge) { const hl = new THREE.Mesh(G.eyeHL, MAT.white); hl.position.set(-0.015, 0.02, 0.09); e.add(hl); }
    const arc = new THREE.Mesh(G.happyEye, MAT.eye); arc.position.set(s * spread, y - 0.02, z + 0.06); arc.scale.setScalar(scale); arc.visible = false; parent.add(arc);
    e.userData.arc = arc;
    out.push(e);
  }
  return out;
}

/** 顔（オリジナルのキャラクター用）: 口（にっこり／大きく開く）・ほっぺ。y, z は顔の中心 */
function face(parent, y, z, cheekCol) {
  const smile = new THREE.Mesh(G.smile, MAT.eye); smile.position.set(0, y, z); smile.rotation.z = Math.PI; parent.add(smile);
  const open = new THREE.Group(); open.position.set(0, y + 0.01, z + 0.002); open.visible = false; parent.add(open);
  open.add(new THREE.Mesh(G.mouthOpen, MAT.mouth));
  const tg = new THREE.Mesh(G.tongue, MAT.tongue); tg.position.set(0, -0.05, 0.001); open.add(tg);
  const cheeks = [-1, 1].map((sd) => { const c = new THREE.Mesh(G.cheek, new THREE.MeshStandardMaterial({ color: cheekCol, roughness: 0.6, transparent: true, opacity: 0.8 })); c.position.set(sd * 0.25, y + 0.05, z - 0.04); c.lookAt(sd * 0.25 * 3, y + 0.05, z + 1); parent.add(c); return c; });
  return { smile, open, cheeks };
}

let pegExtra = null;
export function makePeg() {
  const g = new THREE.Group();
  const m = new THREE.Mesh(G.peg, MAT.stone); m.castShadow = true; m.receiveShadow = true; g.add(m);
  const rim = new THREE.Mesh(G.pegRim, MAT.pegRim); rim.position.y = 0.02; g.add(rim); // 根もとの濃い輪（赤緑の色覚で杭が芝に溶けないように）
  const r = new THREE.Mesh(G.pegRing, MAT.stoneDark); r.position.y = 0.66; g.add(r);
  // 縄を巻いた帯（ねじれた輪を 2 本）と、根もとの苔
  // 縄の帯 2 本・苔 7 つはそれぞれ 1 つの形にまとめて使い回す（杭 1 本で描画の呼び出し 9 回 → 2 回。改善 159）
  if (!pegExtra) {
    pegExtra = {
      rope: mergeParts([[0.46, 0.3], [0.5, -0.3]].map(([y, rot]) => [G.pegRope, mat4(0, y, 0, 1, 1, 1, Math.PI / 2 + rot * 0.15, 0, rot)])),
      moss: mergeParts(Array.from({ length: 7 }, (_, i) => { const a = (i / 7) * TAU + 0.3; return [G.moss, mat4(Math.cos(a) * 0.25, 0.04, Math.sin(a) * 0.25, 1 + (i % 3) * 0.25, 0.55, 1)]; })),
    };
    SHARED_GEO.add(pegExtra.rope); SHARED_GEO.add(pegExtra.moss);
  }
  g.add(new THREE.Mesh(pegExtra.rope, MAT.rope)); g.add(new THREE.Mesh(pegExtra.moss, MAT.moss));
  const glow = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.035, 8, 40).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0 }));
  glow.position.y = 0.36; g.add(glow); g.userData.glow = glow;
  g.add(blob(0.42, 0.9));
  return g;
}

/** 縁どりの殻: 体のジオメトリを中心から少し大きくした裏面だけの面（上から見ると体のまわりに明るい輪が出る） */
function shell(geo, k) {
  const g2 = geo.clone(); g2.computeBoundingBox(); const c = new THREE.Vector3(); g2.boundingBox.getCenter(c);
  g2.translate(-c.x, -c.y, -c.z).scale(k, k, k).translate(c.x, c.y, c.z);
  return new THREE.Mesh(g2, MAT.outline);
}
let _capRim = null; // かさの縁どりのジオメトリはすべてのキノコの子で使い回す（面を移っても解放しない）
let _burrRim = null; // イガ火の芯の縁どりのジオメトリも使い回す
function burrRimGeo() { if (!_burrRim) { _burrRim = shell(G.burr, 1.18).geometry; SHARED_GEO.add(_burrRim); } return _burrRim; }
function capRimGeo() { if (!_capRim) { _capRim = shell(G.mushCap, 1.12).geometry; SHARED_GEO.add(_capRim); } return _capRim; }
// からまりの案内で首をかしげる「？」（材質は 2 人で 1 つ）
let _askMat = null;
function askMat() {
  if (_askMat) return _askMat;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.font = '900 56px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 8; x.strokeStyle = 'rgba(40,25,10,0.85)'; x.fillStyle = '#ffe9a8';
  x.strokeText('?', 32, 34); x.fillText('?', 32, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  _askMat = new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }); SHARED_MAT.add(_askMat);
  return _askMat;
}
function addAsk(g) { const s = new THREE.Sprite(askMat()); SHARED_GEO.add(s.geometry); s.visible = false; s.scale.setScalar(0.42); g.add(s); g.userData.ask = s; }
// むっとした顔のこめかみの怒りの印と、ミスの頭の上を回る星（2D と同じ印。上から見下ろす卓上でも Sprite はこちらを向くので読める。材質は 2 人で 1 つずつ）
let _angerMat = null, _starMat = null;
function signMat(draw) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); draw(x);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }); SHARED_MAT.add(m); return m;
}
function angerMat() {
  return (_angerMat = _angerMat || signMat((x) => {
    for (const [col, lw] of [['#3a0610', 17], ['#ffffff', 11], ['#e8283c', 5]]) /* 外側を濃く縁どる（小さく写ると白と赤が芝と同じ明るさに混ざって見えなかった） */ { x.strokeStyle = col; x.lineWidth = lw; x.lineCap = 'round';
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; x.beginPath(); x.arc(32 + Math.cos(a) * 15, 32 + Math.sin(a) * 15, 10, a + Math.PI * 0.75, a + Math.PI * 1.25); x.stroke(); } }
  }));
}
function starMat() {
  return (_starMat = _starMat || signMat((x) => {
    x.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 12 : 28, b = -Math.PI / 2 + (k / 10) * Math.PI * 2; x.lineTo(32 + Math.cos(b) * r, 33 + Math.sin(b) * r); } x.closePath();
    x.lineJoin = 'round'; x.lineWidth = 5; x.strokeStyle = 'rgba(80,60,0,0.8)'; x.stroke(); x.fillStyle = '#ffe14d'; x.fill();
  }));
}
let _sparkMat = null;
function sparkMat() { // 4 つ角のきらめき（予告の形に入ったキノコの子の頭の上。2D と同じ形）
  return (_sparkMat = _sparkMat || signMat((x) => {
    x.beginPath(); for (let q = 0; q < 8; q++) { const a = q * Math.PI / 4 - Math.PI / 2, r = q % 2 ? 7 : 29; x.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } x.closePath();
    x.lineJoin = 'round'; x.lineWidth = 4; x.strokeStyle = 'rgba(90,60,0,0.7)'; x.stroke(); x.fillStyle = '#ffec8c'; x.fill();
  }));
}
function addSigns(g) {
  const an = new THREE.Sprite(angerMat()); SHARED_GEO.add(an.geometry); an.visible = false; an.scale.setScalar(0.34); g.add(an); g.userData.anger = an;
  g.userData.stars = [0, 1, 2].map(() => { const s = new THREE.Sprite(starMat()); SHARED_GEO.add(s.geometry); s.visible = false; s.scale.setScalar(0.26); g.add(s); return s; });
}
export function makeRed() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const m = new THREE.Mesh(G.redBody, MAT.red); m.castShadow = true; body.add(m); body.add(shell(G.redBody, 1.16));
  const redEyes = eyes(body, 0.52, 0.37, 0.13);
  const redFace = face(body, 0.41, 0.405, 0xffb4c0);
  const tri = new THREE.Mesh(G.tri, MAT.mark); tri.position.set(0, 0.25, 0.36); tri.rotation.x = -0.25; body.add(tri);
  const triTop = new THREE.Mesh(G.tri, MAT.mark); triTop.position.set(0, 0.905, 0.05); triTop.rotation.x = -Math.PI / 2; triTop.scale.setScalar(0.8); body.add(triTop);
  const lfPivot = new THREE.Group(); lfPivot.position.set(0, 0.84, -0.06); body.add(lfPivot); // 葉っぱは根もとを軸に揺れる
  const lf = new THREE.Mesh(G.leaf, MAT.leaf); lf.position.set(0.03, 0.04, -0.02); lf.rotation.set(-0.3, 0, -0.5); lfPivot.add(lf);
  const sh = blob(0.45, 1, true); g.add(sh); g.userData.blob = sh; // 影は跳ねても地面に残す（scene の groundShadow）
  g.userData.body = body; g.userData.eyes = redEyes; g.userData.face = redFace; g.userData.bob = lfPivot; addAsk(g); addSigns(g);
  return g;
}

export function makeBlue() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const geo = new THREE.ExtrudeGeometry(roundRectShape(0.62, 0.62, 0.16), { depth: 0.56, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.08, bevelSegments: 5, curveSegments: 10 });
  geo.translate(0, 0.42, -0.28);
  const m = new THREE.Mesh(geo, MAT.blue); m.castShadow = true; body.add(m); body.add(shell(geo, 1.14));
  const blueEyes = eyes(body, 0.57, 0.4, 0.14);
  const blueFace = face(body, 0.45, 0.425, 0xffc8e6);
  const ring = new THREE.Mesh(G.ring, MAT.mark); ring.position.set(0, 0.26, 0.39); body.add(ring);
  const ringTop = new THREE.Mesh(G.ring, MAT.mark); ringTop.position.set(0, 0.84, 0); ringTop.rotation.x = Math.PI / 2; body.add(ringTop);
  const antPivot = new THREE.Group(); antPivot.position.set(0, 0.82, -0.1); body.add(antPivot); // アンテナは根もとを軸に揺れる
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.16, 6), MAT.eye); ant.position.set(0, 0.08, 0); antPivot.add(ant);
  const ball = new THREE.Mesh(sphere(0.06, 16, 10), std({ color: 0xffe48a, emissive: 0x806000, roughness: 0.3 })); ball.position.set(0, 0.17, 0); antPivot.add(ball);
  const sh = blob(0.45, 1, true); g.add(sh); g.userData.blob = sh;
  g.userData.body = body; g.userData.eyes = blueEyes; g.userData.face = blueFace; g.userData.bob = antPivot; addAsk(g); addSigns(g);
  return g;
}

// なかまよびの ♪（呼ぶ子は 2 つ、寄る子は 1 つ。材質とテクスチャは全員で 1 つ）
let _noteMat = null;
function noteMat() {
  if (_noteMat) return _noteMat;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.font = 'bold 54px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 7; x.strokeStyle = 'rgba(60,30,10,0.85)'; x.fillStyle = '#ffd27a';
  x.strokeText('♪', 32, 34); x.fillText('♪', 32, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  _noteMat = new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }); SHARED_MAT.add(_noteMat);
  return _noteMat;
}

// かさの斑点 5 つを 1 つの形にまとめる（1 匹で描画の呼び出しが 5 回 → 1 回）。並びは id から決まり、8 通りを使い回す（SHARED_GEO）
const SPOTS = new Map();
// 同じ材質の部品をまとめる: parts は [形, 行列] の列（位置と法線だけを持つ 1 つの形にする）
function mergeParts(parts) {
  const ix = (g) => (g.index ? g.index.array : Array.from({ length: g.attributes.position.count }, (_, i) => i)); // 番号の無い形（Icosahedron など）は順に並べる
  const total = parts.reduce((a, [g]) => a + g.attributes.position.count, 0), itotal = parts.reduce((a, [g]) => a + ix(g).length, 0);
  const P = new Float32Array(total * 3), N = new Float32Array(total * 3), I = new Uint32Array(itotal);
  const hasCol = parts.some((q) => q[2] !== undefined), C = hasCol ? new Float32Array(total * 3) : null, col = new THREE.Color(); // 3 つめに色があれば頂点色（材質を 1 つにまとめる）
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(); let vo = 0, io = 0;
  for (const [src, m, hex] of parts) {
    const pos = src.attributes.position, nor = src.attributes.normal, idx = ix(src), n = pos.count;
    nm.getNormalMatrix(m);
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m); P[(vo + i) * 3] = v.x; P[(vo + i) * 3 + 1] = v.y; P[(vo + i) * 3 + 2] = v.z;
      v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); N[(vo + i) * 3] = v.x; N[(vo + i) * 3 + 1] = v.y; N[(vo + i) * 3 + 2] = v.z;
    }
    if (C) { col.setHex(hex ?? 0xffffff); for (let i = 0; i < n; i++) { C[(vo + i) * 3] = col.r; C[(vo + i) * 3 + 1] = col.g; C[(vo + i) * 3 + 2] = col.b; } }
    for (let j = 0; j < idx.length; j++) I[io + j] = idx[j] + vo;
    vo += n; io += idx.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(new THREE.BufferAttribute(I, 1));
  if (C) g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.computeBoundingSphere();
  return g;
}
const mat4 = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
export function spotsGeo(id) {
  const key = id % 8;
  if (SPOTS.has(key)) return SPOTS.get(key);
  const r = makeRng(key * 97 + 3), o = new THREE.Object3D(), mats = [];
  for (let i = 0; i < 5; i++) {
    const a = r.next() * TAU, el = 0.35 + r.next() * 0.5;
    o.position.set(Math.cos(a) * 0.29 * Math.cos(el * 0.9), 0.3 + Math.sin(el) * 0.17, Math.sin(a) * 0.29 * Math.cos(el * 0.9));
    o.scale.set(1, 0.4, 1); o.rotation.set(0, 0, 0); o.lookAt(0, -0.5, 0); o.updateMatrix(); mats.push(o.matrix.clone());
  }
  const g = mergeParts(mats.map((m) => [G.spot, m])); SHARED_GEO.add(g); SPOTS.set(key, g);
  return g;
}

const MUSH_BODY = new Map(), CAP_HEX = [0xff5a3c, 0xffa040, 0xe8507f];
function mushBodyGeo(id) {
  const key = id % 24;
  if (!MUSH_BODY.has(key)) {
    const I = new THREE.Matrix4(), g = mergeParts([[G.mushStem, I, 0xfff0d2], [G.mushCap, I, CAP_HEX[key % 3]], [spotsGeo(key), I, 0xfffbf2]]);
    SHARED_GEO.add(g); MUSH_BODY.set(key, g);
  }
  return MUSH_BODY.get(key);
}
export function makeMush(id) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  // 影は足もとの影の板（blob）で描くので、軸とかさは影を落とさない（影の描画が 28 匹×2 回ぶん増えていた。改善 159）
  // 軸・かさ・斑点は色を頂点色にして 1 つの形に（かさの色 3 通り×斑点 8 通り＝24 通りを共有。縁は面のテーマで色が変わるので別。改善 160）
  body.add(new THREE.Mesh(mushBodyGeo(id), MAT.mushVC));
  body.add(new THREE.Mesh(capRimGeo(), MAT.capRim));
  const me = eyes(body, 0.17, 0.12, 0.055, 0.45, true);
  // 口: ふだんは小さなにっこり、自機が近いと「お」の口（驚き）
  const sm = new THREE.Mesh(G.smile, MAT.eye); sm.position.set(0, 0.115, 0.152); sm.rotation.z = Math.PI; sm.scale.setScalar(0.32); body.add(sm);
  const oh = new THREE.Mesh(G.ohMouth, MAT.mouth); oh.position.set(0, 0.11, 0.155); oh.scale.set(0.4, 0.5, 0.4); oh.visible = false; body.add(oh);
  g.add(blob(0.3, 0.8));
  const notes = [0, 1].map(() => { const s = new THREE.Sprite(noteMat()); SHARED_GEO.add(s.geometry); s.visible = false; s.scale.setScalar(0.3); g.add(s); return s; });
  const sparks = [0, 1].map(() => { const s = new THREE.Sprite(sparkMat()); SHARED_GEO.add(s.geometry); s.visible = false; s.scale.setScalar(0.2); g.add(s); return s; });
  g.userData.body = body; g.userData.eyes = me; g.userData.smile = sm; g.userData.oh = oh; g.userData.notes = notes; g.userData.sparks = sparks;
  return g;
}

// 敵のとげは 1 本ずつの部品だと描画の呼び出しが トゲムシ 9・イガ火 18 ずつ増えるので、1 つの形に結合して全員で共有する（改善 160）
let beetleSpikes = null, burrSpikes = null;
function beetleSpikesGeo() {
  if (beetleSpikes) return beetleSpikes;
  const parts = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU, o = new THREE.Object3D();
    o.position.set(Math.cos(a) * 0.28, 0.25, Math.sin(a) * 0.34); o.lookAt(Math.cos(a) * 2, 0.5, Math.sin(a) * 2); o.rotateX(Math.PI / 2); o.updateMatrix();
    parts.push([G.spike, o.matrix.clone()]);
  }
  beetleSpikes = mergeParts(parts); SHARED_GEO.add(beetleSpikes); return beetleSpikes;
}
function burrSpikesGeo(n, gold) {
  if (burrSpikes) return burrSpikes;
  const parts = [], up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2, r = Math.sqrt(1 - y * y), a = i * gold, o = new THREE.Object3D();
    const d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    o.position.copy(d).multiplyScalar(0.3); o.quaternion.setFromUnitVectors(up, d); o.updateMatrix();
    parts.push([G.burrSpike, o.matrix.clone()]);
  }
  burrSpikes = mergeParts(parts); SHARED_GEO.add(burrSpikes); return burrSpikes;
}

export function makeBeetle() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const shell = new THREE.Mesh(G.beetle, MAT.beetle); shell.scale.set(0.9, 0.55, 1.1); shell.position.y = 0.22; shell.castShadow = true; body.add(shell);
  body.add(new THREE.Mesh(beetleSpikesGeo(), MAT.spike));
  const legs = [];
  for (let i = 0; i < 3; i++) for (const sd of [-1, 1]) { const l = new THREE.Mesh(G.leg, MAT.beetleDark); l.position.set(sd * 0.32, 0.08, 0.15 - i * 0.15); l.rotation.z = sd * 1.1; l.userData = { i, sd, z: 0.15 - i * 0.15 }; body.add(l); legs.push(l); } // i: 0 前（+z が顔の向き）・1 中・2 後ろ
  // 憎めない悪役の顔（2D と同じ）: 白目・黒目・ハイライト・への字の眉
  eyes(body, 0.32, 0.33, 0.1, 1.05, true);
  for (const sd of [-1, 1]) { const br = new THREE.Mesh(G.brow, MAT.eye); br.position.set(sd * 0.11, 0.43, 0.36); br.rotation.z = sd * 0.35; body.add(br); }
  g.add(blob(0.48));
  g.userData.body = body; g.userData.legs = legs;
  return g;
}

export function makeBurr() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const core = new THREE.Mesh(G.burr, MAT.burr); core.position.y = 0.45; core.castShadow = true; body.add(core);
  const rim = new THREE.Mesh(burrRimGeo(), MAT.burrRim); rim.position.y = 0.45; body.add(rim);
  const spikes = new THREE.Group(); spikes.position.y = 0.45; body.add(spikes);
  const n = 18, gold = Math.PI * (3 - Math.sqrt(5));
  spikes.add(new THREE.Mesh(burrSpikesGeo(n, gold), MAT.burrSpike));
  // 顔: 白目と黒目、への字の口、つり上がる眉（自機が近いと怒り顔になる。scene.js で動かす）
  const eyesB = [], brows = [];
  for (const sd of [-1, 1]) {
    const e = new THREE.Group(); e.position.set(sd * 0.1, 0.5, 0.23); body.add(e);
    const w = new THREE.Mesh(G.eyeW, MAT.white); w.scale.set(0.9, 0.7, 0.6); e.add(w);
    const p = new THREE.Mesh(G.eyeP, MAT.eye); p.position.z = 0.05; e.add(p);
    eyesB.push(e);
    const b = new THREE.Mesh(G.burrBrow, MAT.eye); b.position.set(sd * 0.1, 0.6, 0.26); b.userData.sd = sd; body.add(b); brows.push(b);
  }
  const frown = new THREE.Mesh(G.smile, MAT.eye); frown.position.set(0, 0.39, 0.29); frown.scale.setScalar(0.8); body.add(frown);
  g.add(blob(0.42));
  g.userData.body = body; g.userData.spikes = spikes; g.userData.eyes = eyesB; g.userData.brows = brows; g.userData.frown = frown;
  return g;
}

export function makePlant() {
  const g = new THREE.Group();
  const soil = new THREE.Mesh(G.soil, MAT.soil); soil.receiveShadow = true; g.add(soil);
  const seed = new THREE.Mesh(G.seed, std({ color: 0xc9a06a, roughness: 0.8 })); seed.position.y = 0.1; g.add(seed);
  const sprout = new THREE.Group(); g.add(sprout);
  const stem = new THREE.Mesh(G.stem, MAT.stem); stem.castShadow = true; sprout.add(stem);
  for (const sd of [-1, 1]) { const l = new THREE.Mesh(G.leaf, MAT.leaf); l.position.set(0, 0.18, 0); l.rotation.set(0.2, sd > 0 ? 0 : Math.PI, -1.0); l.scale.setScalar(1.1); l.castShadow = true; sprout.add(l); }
  const bud = new THREE.Mesh(sphere(0.07, 12, 8), std({ color: 0xa6f58a, roughness: 0.6 })); bud.position.y = 0.58; sprout.add(bud);
  const flower = new THREE.Group(); flower.position.y = 0.58; sprout.add(flower);
  for (let i = 0; i < 6; i++) { const p = new THREE.Mesh(G.petal, MAT.petal); const a = (i / 6) * TAU; p.position.set(Math.cos(a) * 0.14, 0, Math.sin(a) * 0.14); p.rotation.y = -a; p.rotation.z = 0.25; flower.add(p); }
  const pc = new THREE.Mesh(G.pollen, MAT.pollen); flower.add(pc);
  g.add(blob(0.4, 0.6));
  g.userData = { seed, sprout, bud, flower };
  return g;
}

/** 月光花（オリジナル）: 青く光る花びら。makePlant の花を青い発光素材に替える */
export function makeBloom() {
  const g = makePlant();
  const blue = std({ color: 0x9fd4ff, emissive: 0x4fa8ff, emissiveIntensity: 0.9, roughness: 0.4, side: THREE.DoubleSide });
  g.userData.flower.traverse((o) => { if (o.isMesh && o.material === MAT.petal) o.material = blue; });
  g.userData.seed.visible = false; g.userData.bud.visible = false;
  // 点光源は使わない（届く距離が m 単位のため、卓上の縮尺では庭全体が白く飛ぶ）。花びらの発光だけで光らせる
  const halo = new THREE.Mesh(new THREE.CircleGeometry(0.6, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7fc4ff, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  halo.position.y = 0.02; g.add(halo); g.userData.halo = halo;
  return g;
}
/** ばね草（オリジナル）: 若草色のつる巻きばねと双葉。userData.coil を縦に縮めて使う */
export function makeSpring() {
  const g = new THREE.Group();
  const pts = []; for (let i = 0; i <= 60; i++) { const u = i / 60, a = u * TAU * 3.5; pts.push(new THREE.Vector3(Math.cos(a) * 0.16, 0.04 + u * 0.5, Math.sin(a) * 0.16)); }
  const green = std({ color: 0x9fe05a, emissive: 0x2a4a10, roughness: 0.5 });
  const coil = new THREE.Group(); g.add(coil);
  const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.035, 8), green); tube.castShadow = true; coil.add(tube);
  const top = new THREE.Group(); top.position.y = 0.56; coil.add(top);
  const leafM = std({ color: 0xc8f57a, roughness: 0.5, side: THREE.DoubleSide });
  for (const sd of [-1, 1]) { const l = new THREE.Mesh(sphere(0.12, 12, 8), leafM); l.scale.set(1.5, 0.35, 0.8); l.position.set(sd * 0.15, 0.02, 0); l.rotation.z = sd * 0.4; top.add(l); }
  const bud = new THREE.Mesh(sphere(0.06, 12, 8), std({ color: 0xffe27a, emissive: 0x806000, roughness: 0.4 })); bud.position.y = 0.05; top.add(bud);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.06, 20), std({ color: 0x5c8f2e, roughness: 0.8 })); base.position.y = 0.03; base.receiveShadow = true; g.add(base);
  g.userData.coil = coil;
  return g;
}
/** 止まっている敵を包む氷の膜 */
export function makeFrost() {
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 1), std({ color: 0xbfe3ff, emissive: 0x335577, transparent: true, opacity: 0.35, roughness: 0.1, flatShading: true, depthWrite: false }));
  m.position.y = 0.35; m.visible = false;
  return m;
}

export function makeChest() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(G.chestBody, MAT.wood); body.castShadow = true; body.receiveShadow = true; g.add(body);
  for (const x of [-0.3, 0.3]) { const b = new THREE.Mesh(G.band, MAT.gold); b.scale.set(0.12, 6.3, 1); b.position.set(x, 0.2, 0); g.add(b); }
  const hinge = new THREE.Group(); hinge.position.set(0, 0.42, -0.31); g.add(hinge);
  const lid = new THREE.Mesh(G.chestLid, MAT.woodDark); lid.castShadow = true; hinge.add(lid);
  for (const x of [-0.3, 0.3]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 24, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).translate(0, 0, 0.31), MAT.gold); b.position.x = x; hinge.add(b); }
  const lock = new THREE.Mesh(G.lock, MAT.gold); lock.position.set(0, 0.38, 0.33); g.add(lock);
  const light = new THREE.PointLight(0xfff0a0, 0, 4, 2); light.position.set(0, 0.8, 0); g.add(light);
  g.add(blob(0.65));
  g.userData = { hinge, light };
  return g;
}

const gemGeo = {};
export function makeGem(mark) {
  const m = MARKS[mark];
  if (!gemGeo[mark]) {
    const s = new THREE.Shape(m.pts.map(([x, y]) => V2(x, -y)));
    gemGeo[mark] = new THREE.ExtrudeGeometry(s, { depth: 0.35, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 3, curveSegments: 8 }).center();
  }
  const g = new THREE.Group();
  const mat = std({ color: m.color, emissive: m.color, emissiveIntensity: 0.35, roughness: 0.2, metalness: 0.3 });
  const mesh = new THREE.Mesh(gemGeo[mark], mat); mesh.scale.setScalar(0.3); mesh.position.y = 0.45; mesh.castShadow = true; g.add(mesh);
  g.add(blob(0.3, 0.7));
  g.userData.mesh = mesh;
  return g;
}

// ───────── 庭（芝のテクスチャ・枠・台・遠景） ─────────
const THEME3 = {
  meadow: { g1: '#6dbb55', g2: '#4f9c42', g3: '#3c7f34', blade: ['#7fcf62', '#5daa48', '#94dc75'], flowers: ['#ffffff', '#ffd3ea', '#ffe27a', '#c9e7ff'], sky: [0x8fd3ff, 0xe6f6ff], fog: 0xcfe9f5, sun: 0xfff2d6, sunI: 2.6, hemi: [0xdff4ff, 0x4a6a3a, 1.1], frame: 0x8a5a34 },
  dusk: { g1: '#5c9a6c', g2: '#457f58', g3: '#356748', blade: ['#6fae7b', '#4f8d60', '#86c08c'], flowers: ['#ffd9a8', '#ffb3c1', '#fff2c2', '#d8c2ff'], sky: [0x5a4a8a, 0xffb07a], fog: 0xd8a890, sun: 0xffc08a, sunI: 2.0, hemi: [0xffd0b0, 0x3a3048, 0.9], frame: 0x6a4f6e },
  moon: { g1: '#3d6b62', g2: '#2f574f', g3: '#23443f', blade: ['#4d8277', '#3a6a60', '#5f9488'], flowers: ['#e6f0ff', '#bfe3ff', '#fff6c8', '#d7c8ff'], sky: [0x08102a, 0x2a3a6a], fog: 0x1a2440, sun: 0xb8ccff, sunI: 1.4, hemi: [0x8aa4ff, 0x10182a, 0.7], frame: 0x36405e },
};
export { THEME3 };

const grassCache = {};
export function grassTexture(theme, maxAniso, size = 2048) {
  const key = theme + size;
  if (grassCache[key]) return grassCache[key];
  const th = THEME3[theme];
  const W = size, H = Math.round(size * 0.75), k = W / 24;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const gg = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W * 0.66);
  gg.addColorStop(0, th.g1); gg.addColorStop(0.7, th.g2); gg.addColorStop(1, th.g3);
  g.fillStyle = gg; g.fillRect(0, 0, W, H);
  g.globalAlpha = 0.07; g.fillStyle = '#fff';
  for (let x = 0; x < 24; x += 2) g.fillRect(x * k, 0, k, H);
  g.globalAlpha = 1;
  const r = makeRng(theme.length * 999);
  g.lineCap = 'round';
  const n = Math.round(W * H / 90);
  for (let i = 0; i < n; i++) {
    const x = r.next() * W, y = r.next() * H, l = (0.08 + r.next() * 0.16) * k, a = -Math.PI / 2 + r.range(-0.6, 0.6);
    g.strokeStyle = th.blade[i % 3]; g.globalAlpha = 0.3 + r.next() * 0.45; g.lineWidth = (0.018 + r.next() * 0.02) * k;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  g.globalAlpha = 0.8;
  for (let i = 0; i < 90; i++) {
    const x = r.next() * W, y = r.next() * H; g.fillStyle = th.flowers[i % 4];
    for (let j = 0; j < 5; j++) { const a = (j / 5) * TAU; g.beginPath(); g.arc(x + Math.cos(a) * 0.06 * k, y + Math.sin(a) * 0.06 * k, 0.045 * k, 0, TAU); g.fill(); }
    g.fillStyle = '#ffd34d'; g.beginPath(); g.arc(x, y, 0.035 * k, 0, TAU); g.fill();
  }
  g.globalAlpha = 1;
  const v = g.createRadialGradient(W / 2, H / 2, W * 0.3, W / 2, H / 2, W * 0.7);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.25)');
  g.fillStyle = v; g.fillRect(0, 0, W, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  grassCache[key] = t;
  return t;
}

export function makeFrame() {
  const outer = roundRectShape(24 + 1.4, 18 + 1.4, 0.6);
  const hole = new THREE.Path(); hole.moveTo(-12, -9); hole.lineTo(12, -9); hole.lineTo(12, 9); hole.lineTo(-12, 9); hole.lineTo(-12, -9);
  outer.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(outer, { depth: 0.55, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 4, curveSegments: 12 });
  geo.rotateX(-Math.PI / 2); geo.translate(0, -0.45, 0);
  const m = new THREE.Mesh(geo, std({ color: 0x8a5a34, roughness: 0.65 }));
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

export function makeTable() {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.ExtrudeGeometry(roundRectShape(29, 23, 1.2), { depth: 0.7, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 4 }).rotateX(-Math.PI / 2).translate(0, -1.3, 0), std({ color: 0x5a3a24, roughness: 0.55 }));
  top.receiveShadow = true; g.add(top);
  const legGeo = new THREE.CylinderGeometry(0.55, 0.45, 18, 16);
  for (const [x, z] of [[-12.5, -9.5], [12.5, -9.5], [-12.5, 9.5], [12.5, 9.5]]) { const l = new THREE.Mesh(legGeo, std({ color: 0x4a2e1c, roughness: 0.6 })); l.position.set(x, -10.4, z); g.add(l); }
  return g;
}

/** 遠景（空・丘・木）。ワールドの単位（m）で作る */
export function makeScenery(theme) {
  const th = THEME3[theme];
  const g = new THREE.Group();
  const skyGeo = new THREE.SphereGeometry(60, 32, 16);
  const cols = [], pos = skyGeo.attributes.position, top = new THREE.Color(th.sky[0]), bot = new THREE.Color(th.sky[1]);
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 60; const c = bot.clone().lerp(top, Math.max(0, y) ** 0.6); cols.push(c.r, c.g, c.b); }
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.add(new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })));
  const lawn = new THREE.Mesh(new THREE.CircleGeometry(40, 64).rotateX(-Math.PI / 2), std({ color: new THREE.Color(th.g3).multiplyScalar(0.85), roughness: 1 }));
  lawn.position.y = -0.01; lawn.receiveShadow = true; g.add(lawn);
  // 木（低い多面体を並べる。GPU インスタンシング）
  const r = makeRng(theme.length * 31);
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.18, 1.2, 6).translate(0, 0.6, 0), std({ color: 0x5a3a24, roughness: 1 }), 48);
  // 樹冠は葉の塊 4 つの重ね（下ほど暗く、上ほど明るい頂点色）。1 つの多面体より木らしく見える
  const crownGeo = (() => {
    const parts = [[0, 1.55, 0, 0.78], [0.5, 1.95, 0.15, 0.6], [-0.45, 2.0, -0.2, 0.62], [0.05, 2.45, 0, 0.55]].map(([x, y, z, rr]) => new THREE.IcosahedronGeometry(rr, 1).translate(x, y, z));
    const pos = [], nor = [];
    for (const g2 of parts) { pos.push(...g2.attributes.position.array); nor.push(...g2.attributes.normal.array); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const base = new THREE.Color(th.g2), col = [], c = new THREE.Color();
    for (let i = 0; i < pos.length; i += 3) { const k = 0.55 + 0.45 * Math.min(1, Math.max(0, (pos[i + 1] - 0.9) / 2.0)); c.copy(base).multiplyScalar(k); col.push(c.r, c.g, c.b); }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return geo;
  })();
  const crown = new THREE.InstancedMesh(crownGeo, std({ color: 0xffffff, vertexColors: true, roughness: 0.9, flatShading: true }), 48);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU + r.range(-0.05, 0.05), d = 12 + r.next() * 14, sc = 0.8 + r.next() * 1.4;
    p.set(Math.cos(a) * d, 0, Math.sin(a) * d); s.setScalar(sc); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r.next() * TAU);
    m4.compose(p, q, s); trunk.setMatrixAt(i, m4); crown.setMatrixAt(i, m4);
  }
  g.add(trunk, crown);
  // 生け垣と花壇（庭を囲んで奥行きを出す。うしろは空ける）。GPU インスタンシングで 1 種類 1 回の描画
  const hedgePts = [];
  for (let x = -5; x <= 5.01; x += 0.55) hedgePts.push([x, -7.5]);
  for (let z = -7.5; z <= 2.5; z += 0.55) { hedgePts.push([-5.2, z]); hedgePts.push([5.2, z]); }
  const hedge = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.42, 1).scale(1, 0.85, 1).translate(0, 0.32, 0), std({ color: new THREE.Color(th.g2).multiplyScalar(0.75), roughness: 0.95, flatShading: true }), hedgePts.length);
  hedge.castShadow = true; hedge.receiveShadow = true;
  const flowers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 8, 6), std({ color: 0xffffff, roughness: 0.6 }), hedgePts.length * 4);
  let fi = 0; const fc = new THREE.Color();
  hedgePts.forEach(([x, z], i) => {
    const sc = 0.85 + r.next() * 0.35;
    p.set(x + r.range(-0.08, 0.08), 0, z + r.range(-0.08, 0.08)); s.set(sc, sc * (0.9 + r.next() * 0.3), sc); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r.next() * TAU);
    m4.compose(p, q, s); hedge.setMatrixAt(i, m4);
    // 生け垣の内側（庭の側）に小花を 4 つ
    const inward = x <= -5 ? 1 : x >= 5 ? -1 : 0, inz = z <= -7.4 ? 1 : 0;
    for (let k = 0; k < 4; k++) {
      p.set(x + inward * (0.5 + r.next() * 0.3) + (inward ? 0 : r.range(-0.25, 0.25)), 0.06 + r.next() * 0.08, z + inz * (0.5 + r.next() * 0.3) + (inz ? 0 : r.range(-0.25, 0.25)));
      s.setScalar(0.8 + r.next() * 0.6); m4.compose(p, q, s); flowers.setMatrixAt(fi, m4);
      flowers.setColorAt(fi, fc.set(th.flowers[(i + k) % th.flowers.length])); fi++;
    }
  });
  g.add(hedge, flowers);
  if (theme === 'moon') {
    const moon = new THREE.Mesh(new THREE.SphereGeometry(2.2, 24, 16), new THREE.MeshBasicMaterial({ color: 0xf2f6ff, fog: false }));
    moon.position.set(18, 22, -40); g.add(moon);
  }
  return g;
}

export { G, roundRectShape };

// 面ごとの背景の目印（2D の bakeMotifs と同じ種類・同じ場所。shared/core/motifs.js）。見た目だけで判定に無関係。
// 材質は使い回し、ジオメトリは面ごとに作る（scene.js の props と一緒に解放される）
const MOTIF_MAT = {};
const mm = (key, color, opts = {}) => MOTIF_MAT[key] || (MOTIF_MAT[key] = new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...opts }));
export function makeMotif(kind, r) {
  const g = new THREE.Group(), S = 1.6; // 2D と同じ 1.6 倍
  const add = (geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x * S, y, z * S); m.rotation.y = ry; g.add(m); return m; };
  if (kind === 'stones') { // 飛び石の小道
    const a0 = r.next() * Math.PI * 2;
    for (let i = 0; i < 5; i++) { const u = (i - 2) * 0.62; add(new THREE.CylinderGeometry(0.27 * S, 0.29 * S, 0.06, 16).scale(1, 1, 0.63), mm('stone', 0xc4c4b4), Math.cos(a0) * u + Math.sin(u) * 0.25, 0.03, Math.sin(a0) * u, -a0); }
  } else if (kind === 'clover') { // クローバー（ひとつだけ四つ葉）
    const leaf = new THREE.SphereGeometry(0.075 * S, 8, 5).scale(1, 0.25, 0.8);
    for (let i = 0; i < 9; i++) { const px = (r.next() - 0.5) * 1.4, pz = (r.next() - 0.5) * 1.0, n = i === 0 ? 4 : 3; for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + i; add(leaf, i === 0 ? mm('clover4', 0x96e66e) : mm('clover', 0x46963c), px + Math.cos(a) * 0.07, 0.06, pz + Math.sin(a) * 0.07, -a); } }
  } else if (kind === 'puffs') { // たんぽぽの綿毛
    const stem = new THREE.CylinderGeometry(0.012, 0.012, 0.45, 5).translate(0, 0.225, 0), ball = new THREE.SphereGeometry(0.15 * S, 12, 8);
    for (let i = 0; i < 4; i++) { const px = (r.next() - 0.5) * 1.6, pz = (r.next() - 0.5) * 1.1; add(stem, mm('stem', 0x467832), px, 0, pz); add(ball, mm('puff', 0xffffff, { transparent: true, opacity: 0.75, emissive: 0x333333 }), px, 0.45 + 0.1, pz); }
  } else if (kind === 'petals') { // 散った桜の花びら
    const pe = new THREE.SphereGeometry(0.08 * S, 8, 4).scale(1, 0.15, 0.56);
    for (let i = 0; i < 14; i++) add(pe, mm('petal', 0xffbed2, { emissive: 0x301018 }), (r.next() - 0.5) * 2, 0.03, (r.next() - 0.5) * 1.4, r.next() * Math.PI * 2);
  } else if (kind === 'reeds') { // 葦と蒲の穂
    for (let i = 0; i < 7; i++) { const px = (i - 3) * 0.13 + (r.next() - 0.5) * 0.06, h = (0.5 + r.next() * 0.35) * S, lean = (r.next() - 0.5) * 0.25; const st = add(new THREE.CylinderGeometry(0.018, 0.025, h, 5).translate(0, h / 2, 0), mm('reed', 0x507838), px, 0, 0); st.rotation.z = lean; if (i % 2) { const c = add(new THREE.CapsuleGeometry(0.045, 0.14, 3, 6), mm('cattail', 0x82502a), 0, 0, 0); c.position.set(px * S - Math.sin(lean) * h, Math.cos(lean) * h, 0); c.rotation.z = lean; } }
  } else if (kind === 'pebbles') { // 小石の浅瀬
    const cols = [0xaaafb9, 0x8c8278, 0xc8c8be];
    for (let i = 0; i < 12; i++) { const s = (0.06 + r.next() * 0.06) * S; add(new THREE.SphereGeometry(s, 8, 5).scale(1, 0.45, 0.7), mm('pebble' + (i % 3), cols[i % 3]), (r.next() - 0.5) * 1.6, 0.02, (r.next() - 0.5) * 1.0, r.next() * Math.PI * 2); }
  } else if (kind === 'leaves') { // 落ち葉
    const lf = new THREE.SphereGeometry(0.13 * S, 10, 4).scale(1, 0.08, 0.5), cols = [0xe68c32, 0xc85a28, 0xe6be46];
    for (let i = 0; i < 9; i++) { const m = add(lf, mm('leaf' + (i % 3), cols[i % 3]), (r.next() - 0.5) * 1.8, 0.03, (r.next() - 0.5) * 1.2, r.next() * Math.PI * 2); m.rotation.z = (r.next() - 0.5) * 0.4; }
  } else if (kind === 'moss') { // 苔むした平たい岩
    add(new THREE.SphereGeometry(0.5 * S, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.32, 0.52), mm('rock', 0x787d82), 0, 0, 0, -0.2);
    const ms = new THREE.SphereGeometry(0.12 * S, 8, 5).scale(1, 0.35, 0.5);
    for (let i = 0; i < 6; i++) add(ms, mm('moss', 0x5aa050), (r.next() - 0.5) * 0.7, 0.2 + r.next() * 0.05, (r.next() - 0.6) * 0.3, -0.2);
  } else if (kind === 'star') { // 星の形の小さな白い花（夜に光る）
    const sh = new THREE.Shape(); for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 - Math.PI / 2, rr = (k % 2 ? 0.04 : 0.1) * S; k ? sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    const geo = new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) add(geo, mm('star', 0xffffe6, { emissive: 0x8a8a60, side: THREE.DoubleSide }), (r.next() - 0.5) * 1.6, 0.04, (r.next() - 0.5) * 1.1, r.next());
  }
  return compactByMaterial(g);
}
/** 動かない飾りの部品を材質ごとに 1 つの形へ結合する（目印 1 つで 5〜18 回だった描画の呼び出しが材質の数に。改善 160） */
function compactByMaterial(g) {
  const by = new Map(), olds = new Set();
  for (const c of g.children) { c.updateMatrix(); if (!by.has(c.material)) by.set(c.material, []); by.get(c.material).push([c.geometry, c.matrix.clone()]); olds.add(c.geometry); }
  g.clear();
  for (const [mat, parts] of by) g.add(new THREE.Mesh(mergeParts(parts), mat));
  for (const geo of olds) geo.dispose();
  return g;
}
