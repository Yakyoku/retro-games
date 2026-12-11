// 3D の描画（three.js）。通常 3D と VR で同じ世界を使い、視点と入力だけを切り替える。
// 土のセルは 1 つの InstancedMesh（1 セル = 1 個）で描き、掘られたセルだけ行列を 0 にする（全体を作り直さない）。
// 照明は焼き込みを使わず、半球光＋ヘッドランプ＋足元の補助光（掘った後の壁でも照明が食い違わない）。
import * as THREE from 'three';
import { TUNE3D as T, RULES } from './config.js';
import { THEMES } from './stages.js';
import { cellCenter, isOpen } from './game3d.js';
import { wallSqueezeSides, turnShuffle, emergeDrop, dustTint, catchSlide, popFlash, inflateAmount, inflateRecovering, airPunch, crushPose, emergePose, spreadOffsets, popPose, POP_SWELL, rockPose3d, popupPose, spawnCount, rockLoosePose, RUBBLE_STAY, pouncePose } from './rules.js';
import { makeChaser, makeFire, poseEnemy, makeRock, makeNozzle, poseNozzleHand, disposeTree } from './models3d.js';

const C = T.cell, H = T.height;

// ---------- 地層の質感（キャンバスで生成。表示面積に合わせた解像度） ----------
function makeTex(theme, size, kind) {
  const th = THEMES[theme];
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
  const h = document.createElement('canvas'); h.width = h.height = size; const y = h.getContext('2d'); // 高さ（凹凸用）
  let seed = (theme.length * 977 + (kind === 'floor' ? 31 : 7));
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const bands = th.bands;
  if (kind === 'wall') {
    // 横縞の地層（壁の高さ 2.7m の中に 4 層）
    for (let i = 0; i < 4; i++) {
      const y0 = i * size / 4;
      const gr = x.createLinearGradient(0, y0, 0, y0 + size / 4); gr.addColorStop(0, shadeHex(bands[i], 0.1)); gr.addColorStop(1, shadeHex(bands[i], -0.08));
      x.fillStyle = gr; x.fillRect(0, y0, size, size / 4 + 1);
    }
  } else { x.fillStyle = shadeHex(bands[kind === 'floor' ? 2 : 3], kind === 'floor' ? -0.1 : -0.25); x.fillRect(0, 0, size, size); }
  y.fillStyle = '#808080'; y.fillRect(0, 0, size, size);
  // 粒
  const n = size * size / 90;
  for (let i = 0; i < n; i++) {
    const px = rnd() * size, py = rnd() * size, r = (0.5 + rnd() * 1.6) * size / 512;
    const lite = rnd() < 0.5;
    x.fillStyle = lite ? 'rgba(255,240,220,0.09)' : 'rgba(0,0,0,0.12)'; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill();
    y.fillStyle = lite ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.25)'; y.beginPath(); y.arc(px, py, r, 0, 7); y.fill();
  }
  // 小石・結晶・溶岩の筋
  const m = size / 40;
  for (let i = 0; i < m; i++) {
    const px = rnd() * size, py = rnd() * size, r = (2.5 + rnd() * 5) * size / 512;
    if (theme === 'volcano' && rnd() < 0.5) {
      x.strokeStyle = 'rgba(255,120,40,0.75)'; x.lineWidth = size / 400; x.beginPath(); x.moveTo(px, py);
      let qx = px, qy = py; for (let k = 0; k < 5; k++) { qx += (rnd() - 0.4) * r * 3; qy += (rnd() - 0.5) * r * 2; x.lineTo(qx, qy); } x.stroke();
      continue;
    }
    const gr = x.createRadialGradient(px - r * 0.3, py - r * 0.3, r * 0.1, px, py, r);
    gr.addColorStop(0, theme === 'crystal' ? '#a8b4ff' : '#b8ab98'); gr.addColorStop(1, theme === 'crystal' ? '#3a3a7a' : '#4a3e30');
    x.fillStyle = gr; x.beginPath(); x.ellipse(px, py, r, r * 0.75, rnd() * 3, 0, 7); x.fill();
    y.fillStyle = '#e0e0e0'; y.beginPath(); y.ellipse(px, py, r, r * 0.75, 0, 0, 7); y.fill();
  }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  // 凹凸は少しぼかす（12/9: 粒が 1〜2 画素と細かく、視点を 0.09° 回すだけで結晶の地層の壁の 8% の画素がちらついていた）
  const hb = document.createElement('canvas'); hb.width = hb.height = size; const yb = hb.getContext('2d');
  yb.filter = `blur(${(size / 512 * 1.2).toFixed(2)}px)`; for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) yb.drawImage(h, ox, oy); // 周りにも並べてぼかし、継ぎ目を出さない
  const bump = new THREE.CanvasTexture(hb); bump.anisotropy = 8;
  for (const t of [map, bump]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; }
  let emissiveMap = null;
  if (theme === 'volcano') { // 溶岩の筋だけ光らせる
    const e = document.createElement('canvas'); e.width = e.height = size; const ex = e.getContext('2d');
    ex.drawImage(c, 0, 0); const d = ex.getImageData(0, 0, size, size);
    for (let i = 0; i < d.data.length; i += 4) { const hot = d.data[i] > 200 && d.data[i + 1] < 160; d.data[i] = hot ? 255 : 0; d.data[i + 1] = hot ? 110 : 0; d.data[i + 2] = hot ? 30 : 0; }
    ex.putImageData(d, 0, 0); emissiveMap = new THREE.CanvasTexture(e); emissiveMap.colorSpace = THREE.SRGBColorSpace; emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  }
  return { map, bump, emissiveMap };
}
// 壁の模様を世界座標で貼る（セルごとに同じ模様が繰り返して壁紙のように見えるのを防ぐ）。
// 横方向は 3.7m 周期（セル幅 2.4m と割り切れない）、縦は壁の高さに地層 4 層を合わせる。面の向きで x・z の投影をまぜる
function worldMapped(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNrm;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        mat4 wm = modelMatrix;
        #ifdef USE_INSTANCING
          wm = modelMatrix * instanceMatrix;
        #endif
        vWPos = (wm * vec4(transformed, 1.0)).xyz; vWNrm = normalize(mat3(wm) * objectNormal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNrm;')
      .replace('#include <map_fragment>', `
        vec3 an = abs(vWNrm); float wx = an.x / max(1e-4, an.x + an.z);
        vec2 uvx = vec2(vWPos.z / 3.7, vWPos.y / ${H.toFixed(2)});
        vec2 uvz = vec2(vWPos.x / 3.7 + 0.37, vWPos.y / ${H.toFixed(2)});
        vec4 sampledDiffuseColor = mix(texture2D(map, uvz), texture2D(map, uvx), wx);
        diffuseColor *= sampledDiffuseColor;
        // 床・天井との境目の暗がり（環境遮蔽のかわり）: 下 0.5m と上 0.35m をなめらかに暗く
        float aoB = mix(0.5, 1.0, smoothstep(0.0, 0.55, vWPos.y));
        float aoT = mix(0.65, 1.0, smoothstep(${H.toFixed(2)}, ${(H - 0.4).toFixed(2)}, vWPos.y));
        diffuseColor.rgb *= aoB * aoT;`)
      .replace('#include <emissivemap_fragment>', `#ifdef USE_EMISSIVEMAP
        vec3 an2 = abs(vWNrm); float wx2 = an2.x / max(1e-4, an2.x + an2.z);
        totalEmissiveRadiance *= mix(texture2D(emissiveMap, vec2(vWPos.x / 3.7 + 0.37, vWPos.y / ${H.toFixed(2)})), texture2D(emissiveMap, vec2(vWPos.z / 3.7, vWPos.y / ${H.toFixed(2)})), wx2).rgb;
        #endif`);
  };
}
// 坑道の小物: 天井の梁と柱、梁から下がるランタン（光る玉＋にじみ。光源は増やさない）、床の小石、土の地層は垂れる根。
// 面の開始時に開いているセルだけに置く（あとから掘った穴は素掘りのまま）。種類ごとに 1 回の描画（InstancedMesh）
let glowTex = null;
function buildProps(m, g) {
  const grp = new THREE.Group();
  const open = (x, z) => x >= 0 && z >= 0 && x < m.w && z < m.h && !m.solid[z * m.w + x];
  const rockCell = new Set(g.rocks.map((r) => r.gz * m.w + r.gx));
  let seed = m.w * 31 + m.theme.length * 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const beams = [], posts = [], lamps = [], pebbles = [], roots = [];
  for (let z = 0; z < m.h; z++) for (let x = 0; x < m.w; x++) {
    if (!open(x, z)) continue;
    const i = z * m.w + x; const [cx, cz] = cellCenter(x, z);
    const ew = open(x - 1, z) || open(x + 1, z), ns = open(x, z - 1) || open(x, z + 1);
    // 通る向きに直交する梁（交差点と岩のセルには置かない）
    if (!rockCell.has(i) && ew !== ns && (x + z) % 2 === 0) {
      const alongX = ew; // 東西に通る坑道 → 梁は南北方向
      beams.push({ x: cx, z: cz, rot: alongX ? 0 : Math.PI / 2 });
      for (const sd of [-1, 1]) {
        const px = alongX ? cx : cx + sd * (C / 2 - 0.12), pz = alongX ? cz + sd * (C / 2 - 0.12) : cz;
        posts.push({ x: px, z: pz });
      }
      if ((x * 7 + z * 3) % 3 === 0) lamps.push({ x: cx + (alongX ? 0 : 0.0), z: cz, y: H - 0.55 });
    }
    for (let k = 0; k < 4; k++) pebbles.push({ x: cx + (rnd() - 0.5) * C * 0.85, z: cz + (rnd() - 0.5) * C * 0.85, s: 0.04 + rnd() * 0.09, r: rnd() * 6 });
    if (m.theme === 'soil' && rnd() < 0.5) roots.push({ x: cx + (rnd() - 0.5) * C * 0.7, z: cz + (rnd() - 0.5) * C * 0.7, len: 0.25 + rnd() * 0.45, r: rnd() * 6 });
  }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), SC = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const inst = (geo, mat, list, fn) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, k) => { fn(it, V, Q, SC); im.setMatrixAt(k, M.compose(V, Q, SC)); });
    im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); grp.add(im);
  };
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a4e24, roughness: 0.85 });
  inst(new THREE.BoxGeometry(0.2, 0.22, C), wood, beams, (b, v, q, s) => { v.set(b.x, H - 0.11, b.z); q.setFromAxisAngle(Y, b.rot); s.set(1, 1, 1); });
  inst(new THREE.BoxGeometry(0.16, H, 0.16), wood, posts, (p, v, q, s) => { v.set(p.x, H / 2, p.z); q.identity(); s.set(1, 1, 1); });
  // ランタン: 金具＋光る玉＋にじみの板（加算合成）
  inst(new THREE.CylinderGeometry(0.01, 0.01, 0.45, 6), new THREE.MeshStandardMaterial({ color: 0x333333 }), lamps, (l, v, q, s) => { v.set(l.x, H - 0.33, l.z); q.identity(); s.set(1, 1, 1); });
  inst(new THREE.CylinderGeometry(0.08, 0.1, 0.18, 10), new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb347, emissiveIntensity: 1.6, roughness: 0.4 }), lamps, (l, v, q, s) => { v.set(l.x, l.y, l.z); q.identity(); s.set(1, 1, 1); });
  if (!glowTex) { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); const gr = x.createRadialGradient(64, 64, 2, 64, 64, 62); gr.addColorStop(0, 'rgba(255,210,130,0.9)'); gr.addColorStop(0.35, 'rgba(255,170,80,0.35)'); gr.addColorStop(1, 'rgba(255,150,60,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); glowTex = new THREE.CanvasTexture(c); glowTex.colorSpace = THREE.SRGBColorSpace; }
  for (const l of lamps) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); sp.position.set(l.x, l.y, l.z); sp.scale.set(1.3, 1.3, 1); sp.userData.glow = true; grp.add(sp);
    // 天井と壁に落ちる、ランタンのほのかな明かり（床の丸い明るみ）
    const pool = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 })); pool.rotation.x = -Math.PI / 2; pool.position.set(l.x, 0.015, l.z); grp.add(pool); }
  const pebColor = THEMES[m.theme].bands[2];
  inst(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: pebColor, roughness: 0.9, flatShading: true }), pebbles, (p, v, q, s) => { v.set(p.x, p.s * 0.5, p.z); q.setFromAxisAngle(Y, p.r); s.set(p.s * 1.3, p.s * 0.7, p.s); });
  inst(new THREE.ConeGeometry(0.025, 1, 5), new THREE.MeshStandardMaterial({ color: 0x5a3a1c, roughness: 0.9 }), roots, (r, v, q, s) => { v.set(r.x, H - r.len / 2, r.z); q.setFromEuler(new THREE.Euler(Math.PI + Math.sin(r.r) * 0.2, r.r, Math.cos(r.r) * 0.2)); s.set(1, r.len, 1); });
  return grp;
}
function shadeHex(hex, k) { const c = new THREE.Color(hex); if (k >= 0) c.lerp(new THREE.Color(1, 1, 1), k); else c.multiplyScalar(1 + k); return '#' + c.getHexString(); }

// 土のセル: 側面を少し波打たせた箱（辺は動かさないので隣のセルと隙間ができない）
function wallGeometry() {
  const g = new THREE.BoxGeometry(C, H, C, 6, 6, 6);
  const p = g.attributes.position; const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const ex = Math.abs(Math.abs(v.x) - C / 2) < 1e-3, ez = Math.abs(Math.abs(v.z) - C / 2) < 1e-3;
    const edge = (ex && ez) || Math.abs(Math.abs(v.y) - H / 2) < 1e-3;
    if (edge) continue;
    const n = Math.sin(v.x * 3.1 + v.y * 2.3) * Math.cos(v.z * 2.7 - v.y * 1.9) * 0.09 + Math.sin(v.y * 7 + v.x * 5 + v.z * 3) * 0.03;
    if (ex) v.x += Math.sign(v.x) * n; if (ez) v.z += Math.sign(v.z) * n;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  // UV を実寸に合わせる（1 枚 = 2.4m 幅 × 2.7m 高）
  g.computeVertexNormals();
  return g;
}

export function createWorld3D(renderer, { quality = 'high' } = {}) {
  const scene = new THREE.Scene();
  const rig = new THREE.Group(); scene.add(rig);
  const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 80);
  rig.add(camera);
  const hemi = new THREE.HemisphereLight(0xfff1dc, 0x3a2414, 0.85); scene.add(hemi);
  const lamp = new THREE.SpotLight(0xfff4d6, 13, 20, 0.8, 0.65, 2.0); camera.add(lamp); lamp.position.set(0.1, 0.05, 0); lamp.target.position.set(0, -0.15, -1); camera.add(lamp.target);
  const crystalLight = new THREE.PointLight(0x7fe8ff, 0, 7, 1.4); scene.add(crystalLight);
  const fill = new THREE.PointLight(0xffd9a0, 3.5, 8, 2.0); camera.add(fill); fill.position.set(0, -0.6, 0.2);
  // 炎の明かりは最初から決まった数だけ置いて使い回す（12/9: 炎のたびに光源を足し引きしていたので光源の数が変わり、
  // 明かりを受ける材質がすべて作り直されて最初の炎で 1 コマ 269ms 止まっていた。材質も炎ごとに作って捨てていた）
  const FLAME_LIGHTS = 3;
  const flameLights = Array.from({ length: FLAME_LIGHTS }, () => { const l = new THREE.PointLight(0xff8a3a, 0, 8, 1.5); l.userData.busy = false; scene.add(l); return l; });
  const flameMats = [[0xff5a1e, 1], [0xffaa28, 0.7], [0xfff0b4, 0.4]].map(([col, s]) => ({ s, m: new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }) }));
  const texSize = quality === 'high' ? 2048 : 1024;

  let built = null; // 面ごとの物
  let built_crystals = []; // 結晶の束の位置（近づくと手元の光が結晶の色に染まる）
  let tintOff = false; const hemiBase = new THREE.Color(0xfff1dc); const fillBase = new THREE.Color(0xffd9a0), tintA = new THREE.Color(0x7fe8ff), tintB = new THREE.Color(0xc09cff), tmpC = new THREE.Color();
  const enemyObjs = new Map();
  const rockObjs = new Map();
  const nozzle = makeNozzle();
  const hoseMat = new THREE.MeshStandardMaterial({ color: 0xff6b4a, roughness: 0.5, emissive: 0x401008 });
  let hose = null;
  // 照準: 点（掘る=琥珀、ポンプ=ミント）とひび割れ
  const reticle = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.075, 32), new THREE.MeshBasicMaterial({ color: 0xffc93c, depthTest: false, transparent: true }));
  reticle.renderOrder = 10; scene.add(reticle);
  const crackTex = makeCrackTex();
  const crack = new THREE.Mesh(new THREE.PlaneGeometry(C * 0.9, H * 0.85), new THREE.MeshBasicMaterial({ map: crackTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  crack.visible = false; scene.add(crack);
  const highlight = new THREE.Mesh(new THREE.BoxGeometry(C * 1.01, H * 1.002, C * 1.01), new THREE.MeshBasicMaterial({ color: 0xffc93c, transparent: true, opacity: 0.18, depthWrite: false }));
  highlight.visible = false; scene.add(highlight);
  // 破片・粉じん（使い回しの小さな板）
  const PN = 260;
  const partGeo = new THREE.TetrahedronGeometry(0.06, 0);
  const parts = new THREE.InstancedMesh(partGeo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), PN);
  parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage); parts.frustumCulled = false; scene.add(parts);
  const PART = []; for (let i = 0; i < PN; i++) PART.push({ life: 0, t: 0, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, s: 1, c: new THREE.Color() });
  let pHead = 0;
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3(), tmpE = new THREE.Euler();
  function spawn(x, y, z, n, color, speed = 2.5, up = 2.5, size = 1, life = 0.9) {
    for (let i = 0; i < n; i++) {
      const p = PART[pHead]; pHead = (pHead + 1) % PN;
      p.x = x; p.y = y; p.z = z; p.vx = (Math.random() - 0.5) * speed; p.vz = (Math.random() - 0.5) * speed; p.vy = Math.random() * up;
      p.t = 0; p.life = life * (0.6 + Math.random() * 0.6); p.s = size * (0.5 + Math.random()); p.c.set(color);
      parts.setColorAt(PART.indexOf(p), p.c);
    }
    if (parts.instanceColor) parts.instanceColor.needsUpdate = true;
  }
  // 床の警告の輪（岩の落ちる場所）
  const warnRings = new Map();
  const ringGeo = new THREE.RingGeometry(0.75, 1.05, 48);
  // 得点の表示
  const popups = new Map();
  const popLight = new THREE.PointLight(0xffffff, 0, 6, 1.6); scene.add(popLight);
  const rings = []; const ringFxGeo = new THREE.RingGeometry(0.42, 0.55, 40); let big = null;
  // 炎
  const flameObjs = new Map();
  const flameGeo = new THREE.ConeGeometry(0.42, 1, 20, 1, true); flameGeo.translate(0, -0.5, 0); flameGeo.rotateX(-Math.PI / 2);
  // 目印（チュートリアル）
  const target = new THREE.Mesh(new THREE.BoxGeometry(C * 1.02, H * 1.0, C * 1.02), new THREE.MeshBasicMaterial({ color: 0xffd35a, transparent: true, opacity: 0.3, depthWrite: false }));
  target.visible = false; scene.add(target);
  // 頭が壁に入ったときの暗転・快適移動のフェード
  const fade = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
  fade.renderOrder = 100; camera.add(fade);
  const vignette = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.3, 64), new THREE.MeshBasicMaterial({ map: makeVignetteTex(), transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
  vignette.position.z = -0.1; vignette.renderOrder = 99; camera.add(vignette);

  function build(g) {
    if (built) disposeBuilt();
    const m = g.map, th = THEMES[m.theme];
    const wallT = makeTex(m.theme, texSize, 'wall'), floorT = makeTex(m.theme, texSize / 2, 'floor'), ceilT = makeTex(m.theme, texSize / 2, 'ceil');
    scene.background = new THREE.Color(shadeHex(th.bands[3], -0.85));
    scene.fog = new THREE.FogExp2(scene.background.getHex(), 0.045);
    const wallMat = new THREE.MeshStandardMaterial({ map: wallT.map, bumpMap: wallT.bump, bumpScale: 1.8, roughness: 0.92, emissiveMap: wallT.emissiveMap, emissive: wallT.emissiveMap ? 0xffffff : 0x000000, emissiveIntensity: wallT.emissiveMap ? 0.9 : 0 });
    worldMapped(wallMat);
    const geo = wallGeometry();
    const cells = m.w * m.h;
    const walls = new THREE.InstancedMesh(geo, wallMat, cells);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let z = 0; z < m.h; z++) for (let x = 0; x < m.w; x++) {
      const i = z * m.w + x; const [cx, cz] = cellCenter(x, z);
      if (!m.solid[i] || (m.hard && m.hard[i])) { walls.setMatrixAt(i, zero); continue; }
      tmpQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ((x * 7 + z * 13) % 4) * Math.PI / 2);
      walls.setMatrixAt(i, tmpM.compose(tmpV.set(cx, H / 2, cz), tmpQ, tmpS.set(1, 1, 1)));
    }
    walls.instanceMatrix.needsUpdate = true; walls.computeBoundingSphere(); scene.add(walls);
    // 黒い岩盤（X）: 六角の玄武岩の柱を束ねた塊。掘れない（照準も「掘れない」になる）
    const basalt = new THREE.Group();
    if (m.hard) {
      const colGeo = new THREE.CylinderGeometry(0.42, 0.46, 1, 6);
      const colMat = new THREE.MeshStandardMaterial({ color: 0x24202a, roughness: 0.55, metalness: 0.15, flatShading: true });
      const topMat = new THREE.MeshStandardMaterial({ color: 0x4a4458, roughness: 0.35, metalness: 0.2, flatShading: true });
      const capGeo = new THREE.CylinderGeometry(0.41, 0.42, 0.06, 6);
      for (let z = 0; z < m.h; z++) for (let x = 0; x < m.w; x++) {
        if (!m.hard[z * m.w + x]) continue; const [cx, cz] = cellCenter(x, z);
        for (let k = 0; k < 4; k++) {
          const ox = (k % 2 ? 0.48 : -0.48) + ((x + k) % 3 - 1) * 0.04, oz = (k < 2 ? -0.48 : 0.48);
          const hgt = H * (0.82 + ((x * 5 + z * 3 + k * 7) % 5) * 0.045);
          const col = new THREE.Mesh(colGeo, colMat); col.scale.set(1.12, hgt, 1.12); col.position.set(cx + ox, hgt / 2, cz + oz); col.rotation.y = k * 0.5;
          const cap = new THREE.Mesh(capGeo, topMat); cap.scale.set(1.12, 1, 1.12); cap.position.set(cx + ox, hgt + 0.02, cz + oz); cap.rotation.y = k * 0.5;
          basalt.add(col, cap);
        }
        const fill = new THREE.Mesh(new THREE.BoxGeometry(1.7, H, 1.7), colMat); fill.position.set(cx, H / 2, cz); basalt.add(fill); // 柱のすき間の芯
      }
    }
    scene.add(basalt);
    // 外周の岩盤（掘れない。少し暗い色）
    const border = new THREE.Group();
    const bmat = new THREE.MeshStandardMaterial({ map: wallT.map, bumpMap: wallT.bump, bumpScale: 2, roughness: 0.95, color: 0x777777 });
    for (const [bx, bz, bw, bd] of [[-1, -1, m.w + 2, 1], [-1, m.h, m.w + 2, 1], [-1, 0, 1, m.h], [m.w, 0, 1, m.h]]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(bw * C, H, bd * C), bmat); box.position.set((bx + bw / 2) * C, H / 2, (bz + bd / 2) * C); border.add(box);
    }
    scene.add(border);
    // 床と天井
    for (const t of [floorT, ceilT]) { t.map.repeat.set(m.w * C / 3, m.h * C / 3); t.bump.repeat.copy(t.map.repeat); }
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(m.w * C, m.h * C), new THREE.MeshStandardMaterial({ map: floorT.map, bumpMap: floorT.bump, bumpScale: 1.5, roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(m.w * C / 2, 0, m.h * C / 2); scene.add(floor);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(m.w * C, m.h * C), new THREE.MeshStandardMaterial({ map: ceilT.map, bumpMap: ceilT.bump, bumpScale: 1.5, roughness: 0.95 }));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(m.w * C / 2, H, m.h * C / 2); scene.add(ceil);
    // 支え（木の枠）と結晶の飾り: セルごとの物にして、掘られたら消す
    const perCell = new Map();
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.8 });
    const woodDark = new THREE.MeshStandardMaterial({ color: 0x5a3818, roughness: 0.85 });
    const crystalSpots = [];
    const crystalMat = new THREE.MeshStandardMaterial({ color: 0x9ff4ff, emissive: 0x4fc8ff, emissiveIntensity: 0.7, roughness: 0.15, transparent: true, opacity: 0.92 });
    const crystalMat2 = new THREE.MeshStandardMaterial({ color: 0xd6b8ff, emissive: 0xa070ff, emissiveIntensity: 0.6, roughness: 0.15 });
    const octGeo = new THREE.OctahedronGeometry(0.16, 0);
    for (let z = 0; z < m.h; z++) for (let x = 0; x < m.w; x++) {
      const i = z * m.w + x; if (!m.solid[i]) continue;
      const grp = new THREE.Group(); const [cx, cz] = cellCenter(x, z);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!isOpen(m, x + dx, z + dz)) continue;
        const fx = cx + dx * C / 2, fz = cz + dz * C / 2; const rotY = Math.atan2(dx, dz);
        if (m.support[i]) {
          // 木の支え: 2 本の柱と梁（開いている面ごと）
          const f = new THREE.Group(); f.position.set(fx + dx * 0.12, 0, fz + dz * 0.12); f.rotation.y = rotY;
          for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, H, 0.22), wood); post.position.set(s * 0.85, H / 2, 0); f.add(post); }
          const beam = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.26, 0.26), woodDark); beam.position.y = H - 0.2; f.add(beam);
          const brace = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 0.14), woodDark); brace.position.set(0, H / 2, 0.02); brace.rotation.z = 0.62; f.add(brace);
          grp.add(f);
        } else if (m.theme === 'crystal' && ((x * 31 + z * 17 + dx * 5 + dz * 3) % 3 === 0)) {
          for (let k = 0; k < 3; k++) {
            const c = new THREE.Mesh(octGeo, k % 2 ? crystalMat2 : crystalMat);
            const off = ((k - 1) * 0.35); const hy = 0.5 + ((x + z + k) % 4) * 0.45;
            c.position.set(fx + dz * off + dx * 0.02, hy, fz + dx * off + dz * 0.02);
            c.scale.set(0.7, 1.6 + k * 0.3, 0.7); c.rotation.set(dz * 0.6, 0, -dx * 0.6 + (k - 1) * 0.3);
            grp.add(c);
          }
          crystalSpots.push({ x: fx, z: fz, grp, hue: (x + z) % 2 });
        }
      }
      if (grp.children.length) { scene.add(grp); perCell.set(i, grp); }
    }
    built_crystals = crystalSpots;
    // 結晶の地層は光が足りないので、坑道に淡い色の光を少し
    hemiBase.set(m.theme === 'crystal' ? 0xdfe6ff : m.theme === 'volcano' ? 0xffe0c8 : 0xfff1dc); hemi.color.copy(hemiBase);
    const props = buildProps(m, g);
    scene.add(props);
    built = { walls, floor, ceil, border, basalt, perCell, props, wallMat, version: m.version, changedN: 0, mats: [wallMat], texs: [wallT, floorT, ceilT] };
    // 敵・岩
    for (const o of enemyObjs.values()) { scene.remove(o); disposeTree(o); } enemyObjs.clear();
    for (const o of rockObjs.values()) { scene.remove(o); disposeTree(o); } rockObjs.clear();
    for (const o of warnRings.values()) { scene.remove(o); disposeTree(o); } warnRings.clear();
    for (const e of g.enemies) { const o = e.type === 'chaser' ? makeChaser() : makeFire(); if (o.userData.dustM) o.userData.dustM.color.setRGB(...dustTint(THEMES[g.map.theme].bands[1]).map((v) => v / 255), THREE.SRGBColorSpace); /* 自走 179 回目: 土ぼこりは地層の色 */ scene.add(o); enemyObjs.set(e, o); }
    for (const r of g.rocks) { const o = makeRock(m.theme); scene.add(o); rockObjs.set(r, o); }
    // 炎の材質を面の始まりに前もって準備しておく（最初の炎で 1 コマ止まらないように。炎の出ない面でも軽い）
    const warm = new THREE.Group(); for (const { m: mat } of flameMats) warm.add(new THREE.Mesh(flameGeo, mat));
    scene.add(warm); try { renderer.compile(scene, camera); } catch {} scene.remove(warm);
  }
  function disposeBuilt() {
    const olds = [built.walls, built.floor, built.ceil, built.border, built.props, built.basalt, ...(built.dugFrames || []), ...built.perCell.values()].filter(Boolean);
    for (const o of olds) { scene.remove(o); disposeTree(o); }
    for (const t of built.texs) for (const k of ['map', 'bump', 'emissiveMap']) if (t[k]) t[k].dispose();
    built.walls.geometry.dispose();
    built = null;
  }
  function syncTerrain(g) {
    const m = g.map;
    if (built.changedN === m.changed.length) return;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (; built.changedN < m.changed.length; built.changedN++) {
      const i = m.changed[built.changedN];
      built.walls.setMatrixAt(i, zero);
      const grp = built.perCell.get(i); if (grp) { scene.remove(grp); built.perCell.delete(i); }
      // 掘り抜いたセルにも、ひとつおきに木の枠（柱 2 本と梁）を組む（掘り進んだ手応え。支えの土ではないので掘る対象にはならない）
      { const x0 = i % m.w, z0 = (i / m.w) | 0;
        if ((x0 + z0) % 2 === 0) {
          const ew = isOpen(m, x0 - 1, z0) || isOpen(m, x0 + 1, z0), ns = isOpen(m, x0, z0 - 1) || isOpen(m, x0, z0 + 1);
          if (ew !== ns) {
            const frame = new THREE.Group(); const [cx, cz] = cellCenter(x0, z0);
            frame.position.set(cx, 0, cz); frame.rotation.y = ew ? 0 : Math.PI / 2; // 通る向きに直交
            const woodN = new THREE.MeshStandardMaterial({ color: 0x9a6a35, roughness: 0.8 }); // 新しい木は少し明るい
            for (const sd of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, H, 0.15), woodN); post.position.set(0, H / 2, sd * (C / 2 - 0.12)); frame.add(post); }
            const beam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, C), woodN); beam.position.y = H - 0.1; frame.add(beam);
            frame.scale.set(1, 0.01, 1); frame.userData.grow = 0; // 下から組み上がる
            scene.add(frame); built.dugFrames = built.dugFrames || []; built.dugFrames.push(frame);
          }
        } }
      // 隣のセルに新しく見える面ができたら、支えの枠・結晶を作り直す（そのセルだけ）
      const x = i % m.w, z = (i / m.w) | 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const j = (z + dz) * m.w + (x + dx);
        if (x + dx < 0 || z + dz < 0 || x + dx >= m.w || z + dz >= m.h || !m.solid[j] || !m.support[j]) continue;
        const old = built.perCell.get(j); if (old) scene.remove(old);
        const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.8 });
        const f = new THREE.Group(); const [cx, cz] = cellCenter(x + dx, z + dz);
        const ox = -dx, oz = -dz; f.position.set(cx + ox * (C / 2 + 0.12), 0, cz + oz * (C / 2 + 0.12)); f.rotation.y = Math.atan2(ox, oz);
        for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, H, 0.22), wood); post.position.set(s * 0.85, H / 2, 0); f.add(post); }
        const beam = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.26, 0.26), wood); beam.position.y = H - 0.2; f.add(beam);
        const grp2 = old || new THREE.Group(); grp2.add(f); scene.add(grp2); built.perCell.set(j, grp2);
      }
    }
    built.walls.instanceMatrix.needsUpdate = true;
  }

  // ---------- 毎フレーム ----------
  // view: { aimO: Vector3, aimD: Vector3, handPos?: Vector3（ホースの根元）, vr: bool }
  // 結晶の近くでは手元の補助光が結晶の色（水色／紫）にほんのり染まり、ゆっくり脈打つ
  function crystalTint(t) {
    let best = null, bd = 9;
    if (built_crystals.length) { const o = new THREE.Vector3(); camera.getWorldPosition(o);
      const f = new THREE.Vector3(); camera.getWorldDirection(f);
      for (const c of built_crystals) { if (!c.grp.parent) continue; const dx = c.x - o.x, dz = c.z - o.z, d = Math.hypot(dx, dz);
        const front = d > 0.01 ? (dx * f.x + dz * f.z) / d : 1; const w = d * (front > 0.2 ? 1 : 1.8); // 目の前の束を優先
        if (w < bd) { bd = w; best = c; } } }
    const k = tintOff ? 0 : best ? Math.max(0, 1 - bd / 6) * (0.75 + 0.25 * Math.sin(t * 1.7)) : 0;
    const tc = best && best.hue ? tintB : tintA;
    fill.color.copy(fillBase).lerp(tc, k * 0.5);
    hemi.color.copy(hemiBase).lerp(tc, k * 0.25);
    // いちばん近い結晶の束そのものに色の光を置き、まわりの壁・床をその色で照らす
    if (best && !tintOff) { crystalLight.position.set(best.x, 1.3, best.z); crystalLight.color.copy(tc); crystalLight.intensity = 11 * (0.8 + 0.2 * Math.sin(t * 1.7)); }
    else crystalLight.intensity = 0;
    return k;
  }
  function update(g, alpha, t, dt, view) {
    crystalTint(t);
    if (!built || built.mapRef !== g.map) { build(g); built.mapRef = g.map; }
    syncTerrain(g);
    const L = (a, b) => a + (b - a) * alpha;
    // 敵
    const P = g.player;
    // 12/9: 重なった敵は見た目だけ押し離す（0.1 秒でならす。当たり判定はそのまま）
    const solid = g.enemies.filter((e) => e.alive && e.state !== 'ghost' && e.state !== 'ghostWarn' && e.state !== 'pop' && e.state !== 'crushed');
    const sp = spreadOffsets(solid, (e) => [L(e.px, e.x), L(e.pz, e.z)], 0.75 * C, 0.3 * C);
    for (const e of g.enemies) {
      const o = enemyObjs.get(e); if (!o) continue;
      const so = o.userData.spread || (o.userData.spread = { x: 0, z: 0 }), tg = sp.get(e) || [0, 0], kk = Math.min(1, dt * 10);
      so.x += (tg[0] - so.x) * kk; so.z += (tg[1] - so.z) * kk;
      const amt = inflateAmount(e.inf, g.diff.pumpsToPop), rec = inflateRecovering(e.inf);
      const popT = e.state === 'pop' ? e.t : 0;
      const pp = e.state === 'pop' ? popPose(popT) : null; // 12/9: 破裂の前にもうひと回り膨らんで震えてから消える
      o.visible = !(e.state === 'pop' && !pp);
      if (e.state === 'crushed') { o.visible = e.t < 1.2; const c = crushPose(e.t); o.scale.set(1.3 * c.sx / 1.35, 0.2 * c.sy / 0.32, 1.3 * c.sx / 1.35); /* 12/9: 0.06 秒でつぶれてはね返る */ o.position.set(e.x, 0, e.z); continue; }
      const pu = airPunch(e.inf), em = e.state === 'land' ? emergeDrop(e.t) : { sx: 1, sy: 1, dy: 0 }; // 自走 179 回目: 上から落ちて大きくつぶれる o.scale.set((1 + pu) * em.sx, (1 + pu * 0.5) * em.sy, (1 + pu) * em.sx); if (pp) { o.scale.multiplyScalar(1 + pp.punch); } // 空気を入れた直後の弾み・土から出た直後の伸び縮み（12/9）
      const gy = e.state === 'ghost' ? 0.35 + Math.sin(t * 3 + e.id) * 0.15 : 0;
      if (g.phase === 'play') { so.vx = (e.x - (e.px ?? e.x)) / RULES.tick; so.vz = (e.z - (e.pz ?? e.z)) / RULES.tick; } // 自走 178 回目: 追いついた瞬間は勢いで少し滑って止まる
      const CS = g.phase === 'miss' ? catchSlide(g.phaseT, so.vx || 0, so.vz || 0) : [0, 0];
      o.position.set(L(e.px, e.x) + so.x + CS[0], gy - (em.dy || 0) * 2.2, L(e.pz, e.z) + so.z + CS[1]); if (pp) o.position.x += pp.jit * 1.2;
      if (amt > 0 && e.state !== 'ghost') { // 自走 184 回目: 膨らむと坑道の壁に押されて横が縮み縦に伸びる（以前はボイランの釜が最大 1.4m で半幅 1.2m の壁にめり込んだ）
        const gx = Math.floor(e.x / C), gz = Math.floor(e.z / C), r3 = (e.type === 'fire' ? 0.64 : 0.5) * (1 + amt) * (1 + pu) * 1.06;
        const SQ = wallSqueezeSides(r3, { l: !isOpen(g.map, gx - 1, gz), r: !isOpen(g.map, gx + 1, gz), u: !isOpen(g.map, gx, gz - 1), d: !isOpen(g.map, gx, gz + 1) }, { x: e.x - (gx + 0.5) * C, y: e.z - (gz + 0.5) * C }, C / 2 - 0.04);
        const k = Math.min(SQ.sx, SQ.sy); if (k < 1) { o.scale.x *= k; o.scale.z *= k; o.scale.y *= Math.min(1.3, 1 / Math.sqrt(k)); } o.position.x += SQ.dx; o.position.z += SQ.dy; }
      // 体は主人公の方を見る（歩くときは進行方向）
      const toP = Math.atan2(P.x - e.x, P.z - e.z);
      const want = e.state === 'walk' ? e.yaw : e.state === 'charge' || e.state === 'breath' ? e.yaw : toP;
      let d = want - o.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); o.rotation.y += d * Math.min(1, dt * 8);
      const local = Math.atan2(Math.sin(toP - o.rotation.y), Math.cos(toP - o.rotation.y));
      const lookUp = Math.max(0, Math.min(1, (T.eye - 0.85) / Math.max(1, Math.hypot(P.x - e.x, P.z - e.z)))); // 自走 172 回目: 近いほど主人公の顔（目の高さ）を見上げる
      poseEnemy(o, e, amt, rec, t, [Math.max(-1, Math.min(1, local)), lookUp], rockFright3d(g, e), Math.max(0.6, g.diff.warn));
      if (!amt && e.state !== 'ghost' && o.userData.feet) { const rem = Math.atan2(Math.sin(want - o.rotation.y), Math.cos(want - o.rotation.y)), TSH = turnShuffle(rem, t); // 自走 181 回目: 向き変えで足を交互に踏み替える（着いた足は元の向きに残る）
        o.userData.feet.forEach((f, i) => { f.position.y += TSH[i].lift; f.rotation.y = TSH[i].yaw; }); }
      if (e.type !== 'fire' && e.state === 'walk' && !amt && !P.dead) { // 自走 170 回目: 2D と同じ飛びかかり（低く溜め → 主人公の方へ伸びて飛び出す。見た目だけ）
        const dd = Math.hypot(P.x - e.x, P.z - e.z), PO = pouncePose(dd / C);
        if (PO.crouch > 0.01 || PO.lunge > 0.01) { o.position.x += Math.sin(toP) * PO.off * C; o.position.z += Math.cos(toP) * PO.off * C; o.scale.x *= PO.cx * PO.lw; o.scale.y *= PO.cy * PO.lw; o.scale.z *= PO.cx * PO.ln; }
      }
      // 目立たせる: 膨張中は白く光る縁
    }
    // 岩
    for (const r of g.rocks) {
      const o = rockObjs.get(r); if (!o) continue;
      o.visible = r.state !== 'gone';
      const RL = r.state === 'loose' ? rockLoosePose(r.t, g.diff.warn, t) : null; // 自走 166 回目: 揺れが強まり、最後に持ち上がってためてから落ちる（2D と共通、1 セル 1.25m）
      const shake = RL ? RL.dx * 1.25 : r.creakT > 0 ? Math.sin(t * 50) * 0.04 * r.creakT : 0;
      for (let n = r.creakT > 0.5 ? spawnCount(0.6, dt) : 0; n > 0; n--) spawn(r.x + (Math.random() - 0.5) * 0.8, H - 0.3, r.z + (Math.random() - 0.5) * 0.8, 1, THEMES[g.map.theme].bands[0], 0.2, 0, 0.5, 1.0);
      o.position.set(r.x + shake, r.y, r.z + shake * 0.5);
      // 自走 148 回目: 3D の岩も 2D と同じく、落ちる速さで縦に伸び、着地でつぶれて揺れ戻り（土ぼこりは g.fx の dust）、落ち着いてから破片を散らして崩れる（以前は着地の瞬間から一様に縮むだけ）
      { const RP = rockPose3d(r.state, r.t, (r.vy || 0) / T.rockFall); o.scale.set(RP.sx * (RL ? RL.sx : 1), RP.sy * (RL ? RL.sy : 1), RP.sx * (RL ? RL.sx : 1)); o.position.y = r.y + RP.dy + (RL ? -RL.dy * 1.25 - 0.78 * (1 - RL.sy) : 0); o.rotation.z = RP.rz;
        for (let n = RP.crumble > 0 && RP.crumble < 0.9 ? spawnCount(0.45, dt) : 0; n > 0; n--) spawn(r.x + (Math.random() - 0.5) * 1.0, r.y - 0.5, r.z + (Math.random() - 0.5) * 1.0, 1, o.userData.mat.color.getHex(), 2.2, 2.6, 0.9, RUBBLE_STAY); } // 自走 169 回目: 破片は床に残って小さくなりながら消える（2D と同じ 2.4 秒）
      // 床の警告の輪
      let ring = warnRings.get(r);
      const show = r.state === 'loose' || r.state === 'fall';
      if (show && !ring) { ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xff5a3a, transparent: true, opacity: 0.8, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.set(r.x, 0.03, r.z); scene.add(ring); warnRings.set(r, ring); }
      if (ring) { ring.visible = show; ring.material.opacity = 0.5 + 0.4 * Math.sin(t * 18); ring.scale.setScalar(1 + 0.08 * Math.sin(t * 18)); }
      for (let n = r.state === 'loose' ? spawnCount(0.5, dt) : 0; n > 0; n--) spawn(r.x + (Math.random() - 0.5) * 1.2, H - 0.3, r.z + (Math.random() - 0.5) * 1.2, 1, THEMES[g.map.theme].bands[0], 0.2, 0, 0.6, 1.2);
    }
    // 炎
    const live = new Set();
    for (const f of g.fires) {
      live.add(f);
      let o = flameObjs.get(f);
      if (!o) {
        o = new THREE.Group();
        for (const { s, m: mat } of flameMats) { const m = new THREE.Mesh(flameGeo, mat); m.scale.set(s, s, 1); o.add(m); }
        o.add(new THREE.Object3D()); // children[3]: 炎の中ほどの目印（以前の光源の位置）
        const light = flameLights.find((l) => !l.userData.busy); if (light) { light.userData.busy = true; o.userData.light = light; }
        scene.add(o); flameObjs.set(f, o);
      }
      const [ox, oz] = cellCenter(f.gx, f.gz);
      o.position.set(ox + f.dir[0] * 0.6, 0.5, oz + f.dir[1] * 0.6);
      o.rotation.y = Math.atan2(f.dir[0], f.dir[1]) + Math.PI;
      const len = Math.max(0.05, f.reach * C - 0.4);
      o.children.forEach((m, i) => { if (m.isMesh) { m.scale.z = len * (1 + 0.06 * Math.sin(t * 40 + i)); m.scale.x = m.scale.y = (i ? 0.7 / i : 1) * (1 + 0.1 * Math.sin(t * 33 + i * 2)); } });
      o.children[3].position.set(0, 0, -len / 2);
      const fl = o.userData.light; if (fl) { o.updateMatrixWorld(); o.children[3].getWorldPosition(fl.position); fl.intensity = 12; }
    }
    for (const [f, o] of flameObjs) if (!live.has(f)) { const fl = o.userData.light; if (fl) { fl.intensity = 0; fl.userData.busy = false; } scene.remove(o); flameObjs.delete(f); }
    // 効果（破裂・掘削の破片・着地の粉じん）
    for (const f of g.fx) if (!f.spawned && !(f.kind === 'pop' && f.t < POP_SWELL)) { // 12/9: 破裂の破片は前ぶれ（もうひと膨らみ）の後に飛ぶ
      f.spawned = true;
      if (f.kind === 'pop') { spawn(f.x, f.y, f.z, 40, f.type === 'fire' ? 0xffb347 : 0x7dffd0, 5, 4, 1.4, 0.9); spawn(f.x, f.y, f.z, 20, 0xffffff, 4, 3, 1, 0.6); ringFx(f.x, f.y, f.z, f.type); }
      if (f.kind === 'debris') spawn(f.x, f.y, f.z, 30, THEMES[g.map.theme].bands[1], 3, 2.5, 1.6, 1.1);
      if (f.kind === 'hit') spawn(f.x, f.y, f.z, 14, 0xfffbe6, 3.5, 1.5, 0.9, 0.35); // ポンプが刺さった瞬間の白い火花
      if (f.kind === 'dust') spawn(f.x, f.y + 0.2, f.z, 40, THEMES[g.map.theme].bands[0], 4, 1.2, 1.2, 1.2);
    }
    for (let n = g.dig ? spawnCount(0.5, dt) : 0; n > 0; n--) { const p = g.dig.point; spawn(p[0], p[1], p[2], 1, THEMES[g.map.theme].bands[0], 1.5, 1.5, 0.8, 0.5); }
    for (let i = 0; i < PN; i++) {
      const p = PART[i];
      if (p.t >= p.life) { tmpM.makeScale(0, 0, 0); parts.setMatrixAt(i, tmpM); continue; }
      p.t += dt; p.vy -= 9.8 * dt; p.x += p.vx * dt; p.y = Math.max(0.02, p.y + p.vy * dt); p.z += p.vz * dt;
      if (p.y <= 0.02) { p.vx *= 0.8; p.vz *= 0.8; p.vy = 0; }
      const s = p.s * (1 - p.t / p.life);
      tmpE.set(p.t * 7 + i, p.t * 5, 0); tmpQ.setFromEuler(tmpE);
      parts.setMatrixAt(i, tmpM.compose(tmpV.set(p.x, p.y, p.z), tmpQ, tmpS.set(s, s, s)));
    }
    parts.instanceMatrix.needsUpdate = true;
    // 得点の表示（板の文字。カメラの方を向く）
    const liveP = new Set();
    for (const p of g.popups) {
      liveP.add(p);
      let s = popups.get(p);
      const hit = /HIT/.test(p.text);
      if (!s) { s = textSprite(p.text, hit ? '#ffffff' : p.big ? '#ffe66b' : '#ffffff'); scene.add(s); popups.set(p, s); }
      if (hit) s.material.color.setHSL((p.t * 1.6) % 1, 0.95, 0.65); // 複数撃破は色が変わる
      const PP = popupPose(p.t, 1.4); // 12/10: つぶれて飛び出し、ゆっくり止まる（2D と同じ関数）
      const sc = p.big ? 1.2 : 0.8; s.scale.set(sc * s.userData.aspect * PP.sx, sc * PP.sy, 1);
      s.position.set(p.x, p.y + PP.rise * 0.84 + sc * (PP.sy - 1) / 2, p.z); s.material.opacity = Math.min(1, (1.4 - p.t) * 2);
    }
    for (const [p, s] of popups) if (!liveP.has(p)) { scene.remove(s); s.material.map.dispose(); popups.delete(p); }
    // 破裂の光の輪（広がりながら消える。カメラの方を向く）
    for (let i = rings.length - 1; i >= 0; i--) { const r = rings[i]; r.t += dt; const k = r.t / 0.45; if (k >= 1) { scene.remove(r.m); r.m.material.dispose(); rings.splice(i, 1); continue; } const PF = popFlash(r.type, k); r.m.scale.set(PF.sx, PF.sy, 1); r.m.material.opacity = PF.opacity; r.m.lookAt(view.aimO); if (r === rings[rings.length - 1]) { popLight.position.copy(r.m.position); popLight.color.setHex(PF.color); popLight.intensity = PF.light; } } // 自走 177 回目: 輪の形・色・周りの光を敵の体に合わせる
    if (!rings.length) popLight.intensity = 0;
    // 空間に浮かぶ大きな文字（STAGE CLEAR!）: はずんで現れ、2.2 秒で消える
    if (big) { big.t += dt; const k = big.t; const pop = Math.min(1, k / 0.25); const sc = (pop < 1 ? 0.5 + 0.6 * pop : 1 + 0.04 * Math.sin(k * 8)) * 0.9; big.s.scale.set(sc * big.s.userData.aspect, sc, 1); big.s.material.opacity = Math.min(1, (2.2 - k) * 3); if (k > 2.2) { scene.remove(big.s); big.s.material.map.dispose(); big = null; } }
    // 照準
    const aim = g.aim;
    reticle.visible = false; crack.visible = false; highlight.visible = false;
    if (aim && g.phase === 'play') {
      const kind = g.act === 'dig' ? 'dig' : g.act === 'pump' ? 'pump' : aim.kind;
      let pt = null;
      if (aim.enemy && kind !== 'dig') pt = new THREE.Vector3(aim.enemy.x, 0.75, aim.enemy.z);
      else if (aim.cell && aim.cell.t <= 6) pt = new THREE.Vector3(...aim.cell.point);
      if (pt) {
        reticle.visible = true; reticle.position.copy(pt);
        reticle.material.color.set(kind === 'pump' ? 0x5fe0b5 : kind === 'dig' ? 0xffc93c : 0x9a9a9a);
        reticle.lookAt(view.aimO); const dd = view.aimO.distanceTo(pt); reticle.scale.setScalar(Math.max(0.6, dd * 0.35));
      }
      if (aim.dig && kind !== 'pump') {
        const [cx, cz] = cellCenter(aim.dig.gx, aim.dig.gz);
        highlight.visible = true; highlight.position.set(cx, H / 2, cz); highlight.material.opacity = 0.08 + 0.06 * Math.sin(t * 6);
      }
      if (g.dig) {
        const f = g.dig.face || [0, 1]; const [cx, cz] = cellCenter(g.dig.gx, g.dig.gz);
        crack.visible = true; crack.position.set(cx + f[0] * (C / 2 + 0.12), H / 2, cz + f[1] * (C / 2 + 0.12)); crack.rotation.set(0, Math.atan2(f[0], f[1]), 0);
        crack.material.opacity = Math.min(1, g.dig.p * 1.3);
      }
    }
    // チュートリアルの目印
    const tg = g.tut && !g.tut.done && g.tutTargets ? g.tutTargets[g.tut.step] : null;
    target.visible = !!tg && g.map.solid[tg[1] * g.map.w + tg[0]] === 1;
    if (target.visible) { const [cx, cz] = cellCenter(tg[0], tg[1]); target.position.set(cx, H / 2, cz); target.material.opacity = 0.18 + 0.15 * Math.sin(t * 5); }
    // ホース（ノズル → 先端／敵）。たるみのある曲線
    if (hose) { scene.remove(hose); hose.geometry.dispose(); hose = null; }
    const hand = view.handPos;
    if (hand && g.pump.state !== 'idle') {
      let end = null;
      if (g.pump.state === 'attached' && g.pump.target) { const so = enemyObjs.get(g.pump.target)?.userData.spread; end = new THREE.Vector3(g.pump.target.x + (so?.x || 0), 0.75 + g.pump.target.y, g.pump.target.z + (so?.z || 0)); }
      else if (g.pumpRay) { const r = g.pumpRay; end = new THREE.Vector3(r.o[0] + r.d[0] * g.pump.len, r.o[1] + r.d[1] * g.pump.len, r.o[2] + r.d[2] * g.pump.len); }
      if (end && end.distanceTo(hand) > 0.05) {
        const mid = hand.clone().lerp(end, 0.5); mid.y -= Math.min(0.6, hand.distanceTo(end) * 0.08);
        const curve = new THREE.QuadraticBezierCurve3(hand.clone(), mid, end);
        hose = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.025, 6, false), hoseMat);
        scene.add(hose);
        hoseMat.emissiveIntensity = g.pump.state === 'attached' ? 0.6 + 0.6 * Math.max(0, 1 - g.pump.cool / RULES.pumpInterval) : 0.2;
      }
    }
    if (built.dugFrames) for (const f of built.dugFrames) if (f.userData.grow < 1) { f.userData.grow = Math.min(1, f.userData.grow + dt * 2.5); f.scale.y = 0.01 + 0.99 * (1 - (1 - f.userData.grow) ** 3); }
    // ランタンの光のにじみ: 近づくほど控えめに（目の前で白く飛ばない）
    if (built && built.props) { const cp = view.aimO; for (const o of built.props.children) if (o.userData.glow) { const d = o.position.distanceTo(cp); o.material.opacity = Math.max(0.25, Math.min(1, (d - 0.6) / 2.4)); } }
    // ノズルの目盛り（送気の進み）
    poseNozzleHand(nozzle, g.pump.state === 'attached' ? Math.sin(Math.PI * Math.min(1, Math.max(0, 1 - g.pump.cool / RULES.pumpInterval))) : g.pump.state === 'shoot' ? 0.6 : 0); // 送気のたびにぎゅっと握る
    nozzle.userData.gauge.material.emissiveIntensity = g.pump.state === 'attached' ? 0.4 + 1.2 * (1 - g.pump.cool / RULES.pumpInterval) : 0.3;
  }

  function setFade(a) { fade.material.opacity = a; fade.visible = a > 0.001; }
  // 周辺暗転: 強さの段階で、暗くする輪の内側の半径も狭める（強いほど視野が細くなる）
  function setVignette(a, level = 2) { vignette.material.opacity = a; vignette.visible = a > 0.001; const sc = [1, 1.45, 1.15, 0.95][level] || 1; vignette.scale.setScalar(sc); }
  function resize(w, h) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
  let ringsMade = 0;
  function ringFx(x, y, z, type) { ringsMade++; const m = new THREE.Mesh(ringFxGeo, new THREE.MeshBasicMaterial({ color: popFlash(type, 0).color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); m.position.set(x, y, z); scene.add(m); rings.push({ m, t: 0, type }); }
  function bigText(text, color) {
    if (big) { scene.remove(big.s); big = null; }
    const s = textSprite(text, color); const p = new THREE.Vector3(); camera.getWorldPosition(p); const d = new THREE.Vector3(); camera.getWorldDirection(d); d.y = 0; d.normalize();
    s.position.copy(p).addScaledVector(d, 2.6); s.position.y = p.y + 0.15; scene.add(s); big = { s, t: 0 };
  }
  return { scene, rig, camera, nozzle, update, build, setFade, setVignette, resize, spawn, bigText, get built() { return built; }, set tintOff(v) { tintOff = !!v; }, get fillInfo() { return fill.color.getHexString() + ' ' + fill.intensity.toFixed(2) + ' n=' + built_crystals.length; }, get big() { return big; }, get rings() { return rings; }, get ringsMade() { return ringsMade; } };
}

function makeCrackTex() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
  x.strokeStyle = 'rgba(20,10,5,0.9)'; x.lineCap = 'round';
  let s = 5; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let k = 0; k < 9; k++) {
    x.lineWidth = 6 - k * 0.4; x.beginPath(); let px = 256, py = 256; x.moveTo(px, py);
    const a = k / 9 * Math.PI * 2 + r() * 0.5;
    for (let i = 0; i < 7; i++) { px += Math.cos(a + (r() - 0.5) * 1.2) * 34; py += Math.sin(a + (r() - 0.5) * 1.2) * 34; x.lineTo(px, py); }
    x.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function makeVignetteTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  // 板は距離 0.1m・半径 0.3m。視線から約 25° までは素通し、約 50° より外は真っ暗
  const g = x.createRadialGradient(128, 128, 20, 128, 128, 56); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,1)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c);
}
export function textSprite(text, color = '#fff') {
  const c = document.createElement('canvas'); const x = c.getContext('2d');
  const fs = 96; x.font = `900 ${fs}px ui-monospace, Consolas, monospace`;
  const w = Math.ceil(x.measureText(text).width) + 40; c.width = w; c.height = fs + 40;
  x.font = `900 ${fs}px ui-monospace, Consolas, monospace`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 14; x.strokeStyle = '#1a0d05'; x.strokeText(text, w / 2, c.height / 2); x.fillStyle = color; x.fillText(text, w / 2, c.height / 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false })); s.renderOrder = 20;
  s.userData.aspect = w / c.height; return s;
}

// 真上（同じセル）の天井の岩が揺れ始めた／落ちてくる敵の「怖がり度」0〜1（見上げて目を見開き、震える。12/9: 頭上の岩に誰も反応していなかった）
export function rockFright3d(g, e) {
  if (!e.alive || e.state === 'ghost' || e.state === 'ghostWarn' || e.state === 'pop' || e.state === 'crushed' || e.state === 'charge' || e.state === 'breath') return 0;
  let f = 0; const C = 2.4;
  for (const rk of g.rocks) {
    if (rk.state !== 'loose' && rk.state !== 'fall') continue;
    if (Math.hypot(e.x - rk.x, e.z - rk.z) < C * 0.75) f = Math.max(f, rk.state === 'fall' ? 1 : Math.min(1, rk.t * 4));
  }
  return f;
}
