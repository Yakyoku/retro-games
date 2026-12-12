// 鉄骨レスキュー — 面の 3D 表示（2D 版・VR 版で共通）。ゲームの状態を読んで表示するだけで、論理には書き込まない。
// root: 舞台（メートル）。env: 空と街の遠景（VR の模型表示では舞台と別の縮尺で置く）。
// 補間: 論理は 60Hz。capture(g) を tick ごとに呼び、update(g, alpha, dt) で前 tick との間を補間して描く。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceY, liftCars, ventState } from '../core.js';
import { BARREL, MOVE } from '../config.js';
const SKY_K = 0.6, SKY_FOLLOW = 0.85;   // 2D の遠景の板の縮尺（buildEnv）と、カメラの上下について動く割合（skyFollow）
const TRAIL_N = 8, TRAIL_LIFE = 0.12;   // ハンマーの残像: 帯の節の数・薄れて消えるまでの秒数
import { getTextures, skylineTexture, THEMES } from './textures.js';
import { makeHero, poseHero, makeGiant, poseGiant, makeCaptive, poseCaptive, makeBarrel, kickBarrel, poseBarrel, makeCrate, makeBolt, makeBot, poseBot, breakBot, BOT_BREAK_S, makeHammer } from './models.js';

export const DEPTH = 1.6;           // 足場の奥行き（m）
const BEAM_Z = DEPTH / 2 - 0.06;
const LADDER_Z = -0.28;

const mat = {};
function sm(key, o) { return mat[key] || (mat[key] = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.2, ...o })); }

function placed(g, m4) { const c = g.clone(); c.applyMatrix4(m4); return c; }
const M4 = (x, y, z, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), new THREE.Vector3(sx, sy, sz));

// 主人公のおびえの強さ（0〜1）と、いちばん近い危険への向き（dx, dy: 主人公の胸から見た m）。
// 近くの樽・ボルト・木箱・ロボとの距離で段階的に（1.6m で 0、0.6m で 1）。プレイ中だけ
function heroThreat(g) {
  const p = g.player; if (g.phase !== 'play' || p.state === 'dead') return { f: 0 };
  let d = 9, best = null; const cy = p.y + 0.45;
  for (const list of [g.barrels, g.bolts, g.crates, g.bots]) for (const o of list) { if (o.alive === false || o.gone) continue; const e = Math.hypot(o.x - p.x, (o.y + 0.25 - cy) * 1.5); if (e < d) { d = e; best = o; } }
  return { f: Math.max(0, Math.min(1, (1.6 - d) / 1.0)), dx: best ? best.x - p.x : 0, dy: best ? best.y + 0.25 - (p.y + 0.85) : 0 };
}

// 足場の端で止まったとき、つま先の先が空（隣の足場に続かない）なら、その向き（+1 右／-1 左）と端までの距離を返す。見た目だけ
function heroEdge(g) {
  const p = g.player; if (g.phase !== 'play' || p.state !== 'ground' || p.moving || p.swingT > 0 || p.pullT > 0) return 0;
  const cur = g.stage.byId[p.plat]; if (!cur) return 0;
  const dir = p.facing > 0 ? 1 : -1, edge = dir > 0 ? cur.x1 : cur.x0, d = (edge - p.x) * dir;
  if (d > 0.16 || d < -0.05) return 0;
  if (edge <= 0.05 || edge >= g.stage.width - 0.05) return 0;   // 面の左右の端は壁（落ちない）
  const ax = edge + dir * 0.12, y = surfaceY(cur, edge);
  for (const q of Object.values(g.stage.byId)) if (q !== cur && ax >= q.x0 && ax <= q.x1 && Math.abs(surfaceY(q, ax) - y) <= 0.3) return 0;
  return dir;
}

export class World {
  constructor({ quality = 'high', vr = false } = {}) {
    this.quality = quality; this.vr = vr;
    this.root = new THREE.Group(); this.root.name = 'stage';
    this.env = new THREE.Group(); this.env.name = 'env';
    this.dyn = new THREE.Group(); this.root.add(this.dyn);
    this.T = getTextures();
    this.pool = new Map();
    this.prev = new Map();
    this.belts = []; this.vents = []; this.deviceMeshes = []; this.hammerItems = []; this.liftMeshes = []; this.glows = []; this.pops = [];
    this.hero = makeHero(); this.dyn.add(this.hero);
    // ハンマーの振りの残像（スミア）: 振っている間、ハンマーの頭から柄の中ほどまでの通り道を帯にし、加算の光で 0.12 秒かけて薄れさせる
    { const N = TRAIL_N, geo = new THREE.BufferGeometry(), idx = [];
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
      for (let i = 0; i < N - 1; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } geo.setIndex(idx);
      this.trail = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      this.trail.frustumCulled = false; this.trail.visible = false; this.trail.userData.pts = []; this.dyn.add(this.trail); }
    this.firstPerson = false;
    this.lights();
  }

  lights() {
    this.hemi = new THREE.HemisphereLight(0xcfe8ff, 0x4a3a2a, 1.2);
    this.sun = new THREE.DirectionalLight(0xfff2dc, 2.6);
    this.sun.castShadow = true;
    const sz = this.quality === 'ultra' ? 4096 : this.quality === 'standard' ? 1024 : 2048;
    this.sun.shadow.mapSize.set(sz, sz);
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 2;
    this.fill = new THREE.DirectionalLight(0xbfd6ff, 0.55);
    this.root.add(this.hemi, this.sun, this.sun.target, this.fill, this.fill.target);
  }
  setShadowFrame(scale = 1) {
    const c = this.sun.shadow.camera, W = this.stage.width, H = this.stage.height;
    c.left = -W * 0.62 * scale; c.right = W * 0.62 * scale; c.top = H * 0.7 * scale; c.bottom = -H * 0.7 * scale; c.near = 0.5 * scale; c.far = 60 * scale;
    c.updateProjectionMatrix();
  }

  // ------------------------------------------------------------ 面の組み立て
  build(stage) {
    this.clearStatic();
    this.stage = stage;
    const W = stage.width, H = stage.height;
    const theme = THEMES[stage.id] || THEMES.girders;
    this.theme = theme;
    this.static = new THREE.Group(); this.root.add(this.static);
    this.sun.position.set(W * 0.5 - 6, H + 10, 14); this.sun.target.position.set(W / 2, H / 2, 0);
    this.fill.position.set(W + 6, H * 0.6, 10); this.fill.target.position.set(W / 2, H / 2, 0);
    this.hemi.color.set(theme.sky[1][1]); this.hemi.intensity = stage.id === 'summit' ? 1.5 : stage.id === 'elevators' ? 1.35 : 1.15;
    this.sun.intensity = stage.id === 'summit' ? 2.6 : stage.id === 'elevators' ? 2.5 : 2.6;
    if (stage.id === 'summit' || stage.id === 'elevators') this.sun.color.set(0xdfe6ff); else this.sun.color.set(0xfff2dc);
    this.setShadowFrame(1);
    const T = this.T;
    const paintCol = stage.id === 'conveyors' ? 0x2f7fd6 : stage.id === 'elevators' ? 0x7a52c8 : stage.id === 'summit' ? 0xd9a21b : stage.id === 'tower' ? 0xe07a1f : stage.id === 'tutorial' ? 0x3aa36a : 0xe0472d;
    const girderM = sm('girder' + paintCol, { color: paintCol, map: T.paint, normalMap: T.paintN, roughness: 0.52, metalness: 0.35 });
    const deckM = sm('deck', { color: 0x8d949c, map: T.tread, normalMap: T.treadN, roughness: 0.45, metalness: 0.75 });
    const boltM = sm('rivet', { color: 0xd8d8d8, roughness: 0.3, metalness: 0.9 });
    const concreteM = sm('concrete', { color: 0x9a968e, map: T.paint, normalMap: T.paintN, roughness: 0.9, metalness: 0 });
    const hazardM = sm('hazard', { map: T.hazard, roughness: 0.6, metalness: 0.1 });

    const beamParts = [], deckParts = [], concreteParts = [], hazardParts = [];
    const rivets = [];
    const flange = new THREE.BoxGeometry(1, 0.05, 0.16), web = new THREE.BoxGeometry(1, 1, 0.04), strut = new THREE.BoxGeometry(0.05, 1, 0.05);
    for (const p of stage.platforms) {
      const L = p.x1 - p.x0, ang = Math.atan2(p.y1 - p.y0, L), len = L / Math.cos(ang);
      const base = new THREE.Matrix4().compose(new THREE.Vector3(p.x0, p.y0, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, ang)), new THREE.Vector3(1, 1, 1));
      const th = p.thick;
      const at = (x, y, z, sx, sy, sz, rz = 0) => base.clone().multiply(M4(x, y, z, rz, sx, sy, sz));
      if (p.kind === 'floor') {
        concreteParts.push(placed(new THREE.BoxGeometry(1, 1, 1), at(len / 2, -th / 2, 0, len, th, DEPTH + 0.6)));
        continue;
      }
      if (p.kind === 'conveyor') {
        // ベルト: 上面はベルト（向きを示す矢印が流れる）、両側は警告縞の枠、端にローラー
        const beltG = new THREE.BoxGeometry(len, 0.08, DEPTH - 0.3);
        const uv = beltG.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len / 1.2);
        const beltTex = T.belt.clone(); beltTex.needsUpdate = true; beltTex.wrapS = beltTex.wrapT = THREE.RepeatWrapping;
        const bm = new THREE.MeshStandardMaterial({ map: beltTex, roughness: 0.8, metalness: 0.1 });
        const belt = new THREE.Mesh(beltG, bm); belt.applyMatrix4(at(len / 2, -0.04, 0, 1, 1, 1)); belt.receiveShadow = true; this.static.add(belt);
        if (p.belt < 0) beltTex.repeat.x = -1;
        this.belts.push({ tex: beltTex, speed: p.belt });
        for (const z of [-1, 1]) hazardParts.push(placed(new THREE.BoxGeometry(1, 1, 1), at(len / 2, -0.12, z * (DEPTH / 2 - 0.07), len, 0.26, 0.12)));
        for (const x of [0.12, len - 0.12]) { const r = new THREE.CylinderGeometry(0.14, 0.14, DEPTH - 0.32, 18); r.rotateX(Math.PI / 2); beamParts.push(placed(r, at(x, -0.15, 0, 1, 1, 1))); }
        for (let x = 0.6; x < len - 0.3; x += 1.2) for (const z of [-1, 1]) beamParts.push(placed(strut, at(x, -0.32 - 0.15, z * (DEPTH / 2 - 0.12), 1, 0.4, 1)));
        continue;
      }
      // 鉄骨: 手前と奥の I 形梁（上下のフランジ・ウェブ・斜めの補強）＋間の縞鋼板
      for (const z of [-BEAM_Z, BEAM_Z]) {
        beamParts.push(placed(flange, at(len / 2, -0.025, z, len, 1, 1)));
        beamParts.push(placed(flange, at(len / 2, -th + 0.025, z, len, 1, 1)));
        const webH = th - 0.1;
        // ウェブは三角の格子（見る角度で抜けて見える）
        const n = Math.max(1, Math.round(len / (th * 1.6)));
        const step = len / n;
        const yb = -th + 0.05, yt = -0.05;
        const diag = (xa, ya, xb, yb2) => { const dx = xb - xa, dy = yb2 - ya; beamParts.push(placed(strut, at((xa + xb) / 2, (ya + yb2) / 2, z, 1, Math.hypot(dx, dy), 1, -Math.atan2(dx, dy)))); };
        for (let i = 0; i < n; i++) { const xa = i * step, xm = xa + step / 2, xb = xa + step; diag(xa, yb, xm, yt); diag(xm, yt, xb, yb); }
        beamParts.push(placed(web, at(0.03, -th / 2, z, 0.06, webH, 1))); beamParts.push(placed(web, at(len - 0.03, -th / 2, z, 0.06, webH, 1)));
        for (let x = 0.15; x < len; x += 0.4) for (const dz of [-0.05, 0.05]) rivets.push(at(x, 0.002, z + dz, 1, 1, 1));
      }
      deckParts.push(placed(new THREE.BoxGeometry(1, 1, 1), at(len / 2, -0.02, 0, len, 0.04, DEPTH - 0.2)));
      for (let x = 0.5; x < len; x += 1.5) beamParts.push(placed(new THREE.BoxGeometry(1, 1, 1), at(x, -th + 0.03, 0, 0.06, 0.06, DEPTH - 0.1)));
    }
    const add = (parts, m) => { if (!parts.length) return; const g = mergeGeometries(parts.map((q) => (q.index ? q.toNonIndexed() : q)), false); const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; this.static.add(o); };
    add(beamParts, girderM); add(deckParts, deckM); add(concreteParts, concreteM); add(hazardParts, hazardM);
    if (rivets.length) {
      const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.02, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), boltM, rivets.length /* 半球・低い分割（小さく映るので形は十分。三角形を 1/4 に） */);
      rivets.forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = false; im.receiveShadow = true; this.static.add(im);
    }
    // 2D: 足場の手前の縁に黄黒の注意の帯（縁がはっきりし、足場と背景を分ける）
    if (!this.vr) {
      const bands = [];
      for (const p of stage.platforms) {
        if (p.kind === 'floor' || p.kind === 'conveyor') continue;
        const L = p.x1 - p.x0, ang = Math.atan2(p.y1 - p.y0, L), len = L / Math.cos(ang);
        const g = new THREE.BoxGeometry(len, 0.018, 0.14); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len / 0.5);
        bands.push(placed(g, new THREE.Matrix4().compose(new THREE.Vector3((p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2 + 0.009, DEPTH / 2 - 0.16), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, ang)), new THREE.Vector3(1, 1, 1))));
      }
      if (bands.length) { const t = T.hazard.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; const e = new THREE.Mesh(mergeGeometries(bands.map((q) => q.toNonIndexed())), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 })); e.receiveShadow = true; this.static.add(e); }
    }
    // VR: 足場の手前と奥の上の縁を細く光らせる（一人称で落ちる場所が分かる）
    if (this.vr) {
      const edges = [];
      for (const p of stage.platforms) {
        if (p.kind === 'floor') continue;
        const L = p.x1 - p.x0, ang = Math.atan2(p.y1 - p.y0, L), len = L / Math.cos(ang);
        for (const z of [-DEPTH / 2 + 0.04, DEPTH / 2 - 0.04]) edges.push(placed(new THREE.BoxGeometry(len, 0.025, 0.04), new THREE.Matrix4().compose(new THREE.Vector3((p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2 + 0.012, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, ang)), new THREE.Vector3(1, 1, 1))));
        for (const x of [p.x0, p.x1]) edges.push(placed(new THREE.BoxGeometry(0.04, 0.025, DEPTH - 0.08), M4(x, surfaceY(p, x) + 0.012, 0)));   // 端（落ちる所）
      }
      if (edges.length) { const e = new THREE.Mesh(mergeGeometries(edges.map((q) => q.toNonIndexed())), new THREE.MeshBasicMaterial({ color: 0xffd34a, toneMapped: false })); this.static.add(e); }
    }
    this.buildLadders(stage);
    this.buildProps(stage, girderM, hazardM);
    this.buildEnv(stage, theme);
    // キャラクター
    if (this.giant) this.dyn.remove(this.giant); this.giant = null;
    if (this.captive) this.dyn.remove(this.captive); this.captive = null;
    if (stage.boss) { this.giant = makeGiant(); this.dyn.add(this.giant); }
    if (stage.captive) { this.captive = makeCaptive(); this.dyn.add(this.captive); }
    for (const [, o] of this.pool) this.dyn.remove(o.obj);
    this.pool.clear(); this.prev.clear();
  }

  clearStatic() {
    if (this.static) { this.root.remove(this.static); this.static.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); }); }
    if (this.envStatic) { this.env.remove(this.envStatic); this.envStatic.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map && o.material.userData.own) o.material.map.dispose(); }); }
    this.belts = []; this.vents = []; this.deviceMeshes = []; this.hammerItems = []; this.liftMeshes = []; this.glows = [];
  }

  buildLadders(stage) {
    const ok = sm('ladder', { color: 0x27b4c4, roughness: 0.4, metalness: 0.5 });
    const bad = sm('ladderBad', { color: 0x6f747b, roughness: 0.7, metalness: 0.4 });
    const tagM = new THREE.MeshStandardMaterial({ map: this.T.tag, roughness: 0.6 });
    const okParts = [], badParts = [];
    const rail = (h) => new THREE.CylinderGeometry(0.032, 0.032, h, 10);
    const rung = new THREE.CylinderGeometry(0.022, 0.022, 0.42, 8); rung.rotateZ(Math.PI / 2);
    for (const l of stage.ladders) {
      const h = l.y1 - l.y0 + (l.broken ? -0.1 : 0.6);
      const parts = l.broken ? badParts : okParts;
      for (const s of [-1, 1]) parts.push(placed(rail(h), M4(l.x + s * 0.21, l.y0 + h / 2, LADDER_Z)));
      let k = 0;
      for (let y = l.y0 + 0.25; y < l.y1 - 0.05 + (l.broken ? 0 : 0.3); y += 0.3, k++) {
        if (l.broken && (k % 3 === 1 || k === 3 || k === 4)) continue; // 抜けた横木
        parts.push(placed(rung, M4(l.x, y, LADDER_Z, l.broken && k % 4 === 2 ? 0.25 : 0)));
      }
      if (l.broken) {
        const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.28), tagM); tag.position.set(l.x, l.y0 + 1.1, LADDER_Z + 0.06); tag.rotation.z = 0.08; this.static.add(tag);
      }
    }
    for (const [parts, m] of [[okParts, ok], [badParts, bad]]) {
      if (!parts.length) continue;
      const o = new THREE.Mesh(mergeGeometries(parts.map((q) => q.toNonIndexed())), m); o.castShadow = true; o.receiveShadow = true; this.static.add(o);
    }
  }

  buildProps(stage, girderM, hazardM) {
    const T = this.T, W = stage.width, H = stage.height;
    // 両端の柱と筋交い
    const colM = sm('column', { color: 0x59606a, map: T.paint, normalMap: T.paintN, roughness: 0.55, metalness: 0.5 });
    const parts = [];
    for (const x of [-0.55, W + 0.55]) for (const z of [-0.85, 0.85]) {
      parts.push(placed(new THREE.BoxGeometry(0.3, H + 2, 0.3), M4(x, H / 2 - 0.5, z)));
    }
    for (let y = 1; y < H; y += 3) for (const x of [-0.55, W + 0.55]) parts.push(placed(new THREE.BoxGeometry(0.06, 2.4, 0.06), M4(x, y + 1.2, -0.85, 0.9)));
    const cols = new THREE.Mesh(mergeGeometries(parts.map((q) => q.toNonIndexed())), colM); cols.castShadow = cols.receiveShadow = true; this.static.add(cols);
    // 地面（舞台の下へ広い土台）
    // 手前（カメラ側）へ z=+30 まで伸ばす（前は z=+7 までで、縦長の画面では土台の手前の端の下が黒い帯になった。ui-audit で検出）
    const ground = new THREE.Mesh(new THREE.BoxGeometry(W + 40, 0.6, 53), sm('earth', { color: 0x6d6457, map: T.paint, normalMap: T.paintN, roughness: 0.95, metalness: 0 }));
    ground.position.set(W / 2, (stage.pitY ?? 0) - 1.9, 3.5); ground.receiveShadow = true; this.static.add(ground);
    // 作業灯（柱の上）
    const lampM = sm('lampHead', { color: 0xfff7d6, emissive: 0xffe6a0, emissiveIntensity: 2.5, roughness: 0.3 });
    for (const [x, y] of [[-0.55, H * 0.55], [W + 0.55, H * 0.35], [-0.55, H * 0.15], [W + 0.55, H * 0.8]]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.14), lampM); l.position.set(x, y, 1.0); this.static.add(l);
      this.addGlow(x, y, 1.12, 1.4, 0xffe2a0);
    }
    // 配管（背面を這う）
    const pipeM = sm('pipe', { color: 0x9aa6ae, roughness: 0.35, metalness: 0.85 });
    const pp = [];
    // 横の配管は背景を横切って足場と紛らわしかったので置かない（縦の 1 本だけ、端の柱に沿わせる）
    const v = new THREE.CylinderGeometry(0.07, 0.07, H, 12); pp.push(placed(v, M4(-0.2, H * 0.5, -1.5)));
    const pipes = new THREE.Mesh(mergeGeometries(pp.map((q) => q.toNonIndexed())), pipeM); pipes.receiveShadow = true; this.static.add(pipes);

    // 樽を回収する炉（第1面・第2面・第4面の左下）
    for (const p of stage.platforms) if (p.sink != null && !stage.tutorial) {
      const g = new THREE.Group();
      const drumM = sm('furnace', { color: 0x30558a, roughness: 0.45, metalness: 0.6 });
      const d = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.9, 24), drumM); d.position.y = 0.45; d.castShadow = true; g.add(d);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.03, 8, 24), sm('iron2', { color: 0x222, metalness: 0.8, roughness: 0.4 })); band.rotation.x = Math.PI / 2; band.position.y = 0.7; g.add(band);
      const fire = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 20), sm('fire', { color: 0xff8a2a, emissive: 0xff5a10, emissiveIntensity: 3 })); fire.position.y = 0.9; g.add(fire);
      g.position.set(Math.max(0.5, p.sink - 0.2), surfaceY(p, p.sink), 0.2); this.static.add(g);
      this.addGlow(g.position.x, g.position.y + 1.1, 0.4, 1.4, 0xff7a30);
    }
    // チュートリアル: 「右の旗まで」の旗（移動の課題のゴール）
    if (stage.tutorial && stage.steps && stage.steps[0].zone) {
      const fx = stage.steps[0].zone.x;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 8), sm('pole', { color: 0xdddddd, metalness: 0.8, roughness: 0.3 }));
      pole.position.set(fx, 0.8, -0.5); this.static.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.36), sm('flagT', { color: 0x27b4c4, side: THREE.DoubleSide, roughness: 0.7 })); flag.position.set(fx + 0.3, 1.42, -0.5); this.static.add(flag);
    }
    // ゴールの足場の旗
    for (const p of stage.platforms) if (p.goal) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 8), sm('pole', { color: 0xdddddd, metalness: 0.8, roughness: 0.3 }));
      pole.position.set(p.x1 - 0.2, p.y0 + 0.8, -0.5); this.static.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.36), sm('flag', { color: 0x2fae4e, side: THREE.DoubleSide, roughness: 0.7 })); flag.position.set(p.x1 + 0.1, p.y0 + 1.42, -0.5); this.static.add(flag);
    }
    // 第2面: ホッパー（木箱の行き先）
    for (const d of stage.dispensers || []) {
      const p = stage.byId[d.plat];
      const end = p.belt > 0 ? p.x1 : p.x0;
      const hop = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.25, 0.7, 4, 1, true), sm('hopper', { color: 0x5b6168, metalness: 0.7, roughness: 0.45, side: THREE.DoubleSide }));
      hop.rotation.y = Math.PI / 4; hop.position.set(end + Math.sign(p.belt) * 0.45, p.y0 - 0.85, 0); this.static.add(hop);
      const disp = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 1.0), hazardM); disp.position.set(d.x, p.y0 + 1.6, 0); disp.castShadow = true; this.static.add(disp);
      const chute = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.5, 0.8), sm('chute', { color: 0x3a3f46, metalness: 0.6, roughness: 0.5 })); chute.position.set(d.x, p.y0 + 0.95, 0); this.static.add(chute);
    }
    // 第2面: 蒸気口
    for (const v of stage.vents || []) {
      const p = stage.byId[v.plat], y = surfaceY(p, v.x);
      const g = new THREE.Group(); g.position.set(v.x, y, 0); this.static.add(g);
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.16, 20), sm('vent', { color: 0x777f88, metalness: 0.8, roughness: 0.35 })); pipe.position.y = 0.08; g.add(pipe);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.035, 8, 24), new THREE.MeshStandardMaterial({ color: 0x552200, emissive: 0xff5a00, emissiveIntensity: 0 })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.17; g.add(ring);
      const pipeUp = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.0, 12), sm('pipe2', { color: 0x9aa6ae, roughness: 0.35, metalness: 0.85 })); pipeUp.position.set(0, -1.0, -0.6); g.add(pipeUp);
      const puffs = [];
      const pm = new THREE.SpriteMaterial({ map: this.T.puff, transparent: true, depthWrite: false, opacity: 0 });
      for (let i = 0; i < 10; i++) { const s = new THREE.Sprite(pm.clone()); s.scale.setScalar(0.6); g.add(s); puffs.push(s); }
      this.vents.push({ v, ring, puffs, g });
    }
    // 第2面: 蒸気の届く範囲を赤、噴き出し口のあいだで待てる場所を緑の帯で、ベルトの上に示す（帯は動かない）
    if (stage.vents && stage.vents.length) {
      const byPlat = {};
      for (const v of stage.vents) (byPlat[v.plat] ||= []).push(v);
      for (const [pid, vs] of Object.entries(byPlat)) {
        const p = stage.byId[pid], y = surfaceY(p, p.x0) + 0.006;
        const strip = (x0, x1, color, op) => { if (x1 - x0 < 0.3) return; const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, DEPTH - 0.4), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, y, 0); m.renderOrder = 3; this.static.add(m); };
        const sorted = vs.slice().sort((a, b) => a.x - b.x);
        let prev = p.x0;
        for (const v of sorted) {
          const r = v.w / 2 + 0.25;   // 当たりの幅＋主人公の半分
          strip(prev + 0.15, v.x - r - 0.15, 0x2fd06a, 0.32);
          strip(v.x - r, v.x + r, 0xff3a2a, 0.38);
          prev = v.x + r;
        }
        strip(prev + 0.15, p.x1, 0x2fd06a, 0.32);
      }
    }
    // 落ちたら戻れない穴（第3面）: 暗い奈落・縁の警告縞・点滅する赤い灯・「落下注意」の札
    this.pitLamps = [];
    if (stage.pitY != null) {
      const floors = stage.platforms.filter((p) => p.kind === 'floor').sort((a, b) => a.x0 - b.x0);
      for (let i = 0; i + 1 < floors.length; i++) {
        const x0 = floors[i].x1, x1 = floors[i + 1].x0, w = x1 - x0;
        const pit = new THREE.Mesh(new THREE.BoxGeometry(w, 2.6, DEPTH + 0.6), sm('pitDark', { color: 0x07080c, roughness: 1, metalness: 0 }));
        pit.position.set((x0 + x1) / 2, -1.7, 0); this.static.add(pit);
        for (const [x, d] of [[x0, -1], [x1, 1]]) {
          const edge = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.42, DEPTH + 0.6), hazardM); edge.position.set(x + d * -0.0 + (d < 0 ? 0.11 : -0.11), -0.2, 0); this.static.add(edge);
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), new THREE.MeshStandardMaterial({ color: 0xff2a20, emissive: 0xff1a10, emissiveIntensity: 2.5 }));
          lamp.position.set(x + (d < 0 ? 0.12 : -0.12), 0.32, DEPTH / 2 + 0.25); this.static.add(lamp);
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 8), sm('pole', { color: 0xdddddd, metalness: 0.8, roughness: 0.3 })); post.position.set(lamp.position.x, 0.15, lamp.position.z); this.static.add(post);
          this.pitLamps.push({ lamp, glow: this.addGlow(lamp.position.x, lamp.position.y, lamp.position.z + 0.05, 0.9, 0xff3020), ph: d > 0 ? Math.PI : 0 });
        }
        const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g2 = c.getContext('2d');
        g2.fillStyle = '#f2b705'; g2.fillRect(0, 0, 256, 128); g2.fillStyle = '#1d1d1d'; g2.fillRect(8, 8, 240, 112); g2.fillStyle = '#f2b705';
        g2.font = 'bold 50px "Noto Sans CJK JP","Hiragino Sans",sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText('落下注意', 128, 66);
        const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.45), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.6 }));
        sign.position.set(x0 - 0.75, 0.9, DEPTH / 2 + 0.1); this.static.add(sign);
      }
    }
    // 第3面: 昇降機の軸・上の機械（天井＝危険の縞）
    for (const l of stage.lifts || []) {
      const railM = sm('liftRail', { color: 0x4f5660, metalness: 0.8, roughness: 0.35 });
      const rp = [];
      for (const s of [-1, 1]) for (const z of [-0.65, 0.65]) rp.push(placed(new THREE.BoxGeometry(0.08, l.crushY - l.yMin + 1.4, 0.08), M4(l.x + s * (l.w / 2 + 0.08), (l.crushY + l.yMin) / 2 + 0.3, z)));
      const rails = new THREE.Mesh(mergeGeometries(rp.map((q) => q.toNonIndexed())), railM); rails.castShadow = true; this.static.add(rails);
      const house = new THREE.Mesh(new THREE.BoxGeometry(l.w + 0.5, 0.9, DEPTH), hazardM); house.position.set(l.x, l.crushY + 0.45, 0); house.castShadow = true; this.static.add(house);
      const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.6, 20), sm('motor', { color: 0x2c6e3e, metalness: 0.5, roughness: 0.4 })); motor.rotation.x = Math.PI / 2; motor.position.set(l.x, l.crushY + 1.2, 0); this.static.add(motor);
      const dir = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.4, 3), sm('arrow' + l.dir, { color: 0xffffff, emissive: l.dir > 0 ? 0x30ff70 : 0xff5040, emissiveIntensity: 1.6 }));
      dir.rotation.z = l.dir > 0 ? 0 : Math.PI; dir.position.set(l.x, l.crushY + 0.45, DEPTH / 2 + 0.02); this.static.add(dir);
      const cars = [];
      const carM = sm('car', { color: 0xf2b705, metalness: 0.4, roughness: 0.45 });
      for (const c of [0, 1, 2, 3, 4, 5]) {
        const g = new THREE.Group();
        const top = new THREE.Mesh(new THREE.BoxGeometry(l.w, 0.22, DEPTH - 0.2), carM); top.position.y = -0.11; top.castShadow = top.receiveShadow = true; g.add(top);
        const edge = new THREE.Mesh(new THREE.BoxGeometry(l.w, 0.06, 0.06), hazardM); edge.position.set(0, -0.03, (DEPTH - 0.2) / 2); g.add(edge);
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), railM); cable.position.y = 0.5; cable.scale.y = 1; g.add(cable);
        g.visible = false; this.static.add(g); cars.push({ g, cable });
      }
      this.liftMeshes.push({ l, cars });
      // 落ちたら戻れない穴（暗い縁と赤い灯）
      this.addGlow(l.x, (stage.pitY ?? 0) - 0.6, 0.6, 1.2, 0xff2a20);
    }
    // 装置（最終面・チュートリアル）
    for (const d of stage.devices || []) {
      const p = stage.byId[d.plat], y = surfaceY(p, d.x);
      const g = new THREE.Group(); g.position.set(d.x, y, -0.45); this.static.add(g);
      const boxM = sm('panel', { color: 0x3b4450, metalness: 0.6, roughness: 0.4 });
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.95, 0.36), boxM); b.position.y = 0.5; b.castShadow = true; g.add(b);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), new THREE.MeshBasicMaterial({ map: this.T.num[d.order - 1], toneMapped: false })); face.position.set(0, 0.75, 0.185); g.add(face);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, emissiveIntensity: 2 })); lamp.position.set(0, 1.05, 0); g.add(lamp);
      const lever = new THREE.Group(); lever.position.set(0.22, 0.4, 0.2); g.add(lever);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.32, 8), sm('steelL', { color: 0xbfc5cc, metalness: 0.9, roughness: 0.3 })); stick.position.y = 0.16; lever.add(stick);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), sm('knob', { color: 0xd8262f, roughness: 0.4 })); knob.position.y = 0.33; lever.add(knob);
      lever.rotation.z = 0.6;
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.3, 4), new THREE.MeshStandardMaterial({ color: 0xfff15a, emissive: 0xffd000, emissiveIntensity: 1.8 })); arrow.rotation.x = Math.PI; arrow.position.set(0, 1.55, 0.2); g.add(arrow);
      this.deviceMeshes.push({ order: d.order, g, lamp, lever, arrow });
    }
    // ミナの落とし物（工具箱: 赤い箱に持ち手と留め金。光って浮かぶ）
    this.bonusItems = [];
    (stage.bonuses || []).forEach((b, i) => {
      const g = new THREE.Group(), red = new THREE.MeshStandardMaterial({ color: 0xd8262f, roughness: 0.45, metalness: 0.3 }), steel = new THREE.MeshStandardMaterial({ color: 0xc9d0d6, roughness: 0.3, metalness: 0.9 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.26, 0.24), red); g.add(body);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.06, 0.26), red); lid.position.y = 0.16; g.add(lid);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.018, 8, 16, Math.PI), steel); handle.position.y = 0.19; g.add(handle);
      for (const x of [-0.16, 0.16]) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.02), steel); c.position.set(x, 0.1, 0.125); g.add(c); }
      const p = stage.byId[b.plat]; g.position.set(b.x, surfaceY(p, b.x) + 0.45, 0.1);
      this.static.add(g); this.bonusItems.push({ g, i, y0: g.position.y, glow: this.addGlow(b.x, g.position.y - 0.2, 0.1, 1.0, 0xffe08a) });
    });
    // ハンマー
    stage.hammers && stage.hammers.forEach((h, i) => {
      const m = makeHammer(); m.scale.setScalar(1.25); const g = new THREE.Group(); g.add(m); m.rotation.z = 0.5;
      const p = stage.byId[h.plat]; g.position.set(h.x, surfaceY(p, h.x) + 0.9, 0.1);
      this.static.add(g); this.hammerItems.push({ g, i, glow: this.addGlow(h.x, g.position.y - 0.25, 0.1, 0.9, 0xfff0a0) });
    });
  }

  // 最終面: 次の装置への道しるべ。同じ段なら装置の方へ、違う段なら上へ行けるいちばん近いはしごの方へ、主人公の前に黄色の矢印
  deviceGuide(g, hx, hy, t) {
    if (!this.guide) {
      const sh = new THREE.Shape(); sh.moveTo(0.28, 0); sh.lineTo(-0.1, 0.22); sh.lineTo(-0.1, 0.09); sh.lineTo(-0.3, 0.09); sh.lineTo(-0.3, -0.09); sh.lineTo(-0.1, -0.09); sh.lineTo(-0.1, -0.22); sh.closePath();
      this.guide = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshBasicMaterial({ color: 0xffd34a, transparent: true, opacity: 0.85, depthTest: false, toneMapped: false }));
      this.guide.renderOrder = 25; this.root.add(this.guide);
    }
    const a = this.guide, p = g.player;
    a.visible = false;
    if (!g.devices.length || g.stage.tutorial || this.firstPerson || g.phase !== 'play' || p.state === 'climb') return;
    const d = g.devices.find((q) => q.order === g.nextDevice); if (!d) return;
    let tx = null, up = false;
    if (p.state === 'ground' && d.plat === p.plat) tx = d.x;
    else if (p.state === 'ground') {
      // 装置が上の段にあるとき: 今の段から上へ行ける（壊れていない）はしごのうち近いもの
      const ls = g.stage.ladders.filter((l) => !l.broken && l.lo === p.plat);
      if (d.y > p.y + 0.5 && ls.length) { tx = ls.reduce((m, l) => (Math.abs(l.x - p.x) < Math.abs(m.x - p.x) ? l : m)).x; up = true; }
    }
    if (tx == null || Math.abs(tx - p.x) < 0.35) {
      if (tx != null && up) { a.visible = true; a.position.set(hx, hy + 1.35 + Math.sin(t * 5) * 0.06, 0.8); a.rotation.set(0, 0, Math.PI / 2); }   // はしごの前: 上向き
      return;
    }
    const dir = Math.sign(tx - p.x);
    a.visible = true; a.rotation.set(0, 0, dir > 0 ? 0 : Math.PI);
    a.position.set(hx + dir * (0.75 + Math.sin(t * 6) * 0.08), hy + 0.55, 0.8);
  }
  // 面の始まり（READY の間と GO の直後 0.8 秒）: その面の仕掛けを光らせて見せる。
  // 第1面＝樽が転がる向き（橙）、第2面＝ベルトの運ぶ向き（黄）、第3面＝昇降機の動く向き（水色）、第4面＝装置の順番 ①〜④
  introCues(g, t) {
    if (!this.cues) {
      const sh = new THREE.Shape(); sh.moveTo(0.28, 0); sh.lineTo(-0.06, 0.24); sh.lineTo(-0.06, 0.1); sh.lineTo(-0.28, 0.1); sh.lineTo(-0.28, -0.1); sh.lineTo(-0.06, -0.1); sh.lineTo(-0.06, -0.24); sh.closePath();
      const geo = new THREE.ShapeGeometry(sh);
      const mat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthTest: false, toneMapped: false });
      this.cueMats = { flow: mat(0xff8a2a), belt: mat(0xffd34a), lift: mat(0x6fe3ff) };
      this.cues = []; for (let i = 0; i < 48; i++) { const m = new THREE.Mesh(geo, this.cueMats.flow); m.visible = false; m.renderOrder = 24; this.root.add(m); this.cues.push(m); }
      this.cueNums = [1, 2, 3, 4].map((n) => {
        const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
        x.fillStyle = 'rgba(20,24,36,0.85)'; x.beginPath(); x.arc(64, 64, 58, 0, Math.PI * 2); x.fill();
        x.lineWidth = 8; x.strokeStyle = '#ffd34a'; x.stroke();
        x.fillStyle = '#ffd34a'; x.font = 'bold 84px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), 64, 70);
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, toneMapped: false }));
        sp.scale.setScalar(0.7); sp.renderOrder = 26; sp.visible = false; this.root.add(sp); return sp;
      });
    }
    const st = g.stage;
    let k = g.phase === 'intro' ? Math.min(1, g.phaseT / 0.3) : g.phase === 'play' && g.phaseT < 0.8 ? 1 - g.phaseT / 0.8 : 0;
    let n = 0;
    const put = (mat, x, y, ang, phase) => {
      if (n >= this.cues.length) return; const m = this.cues[n++];
      m.material = mat; m.visible = true; m.position.set(x, y, 0.8); m.rotation.set(0, 0, ang);
      m.scale.setScalar(0.85 + 0.15 * Math.sin(t * 8 - phase));
    };
    if (this.demoMode) k = 0;
    if (k > 0 && !st.tutorial && !this.firstPerson) {
      const wave = (x) => x * 1.4;
      if (st.lifts && st.lifts.length) {
        for (const l of st.lifts) for (let y = l.yMin + 1.5; y < l.yMax - 0.5; y += 3.2) put(this.cueMats.lift, l.x, y + ((t * 1.2 * l.dir) % 1.6 + 1.6) % 1.6 - 0.8, l.dir > 0 ? Math.PI / 2 : -Math.PI / 2, y);
      } else if (st.platforms.some((p) => p.belt)) {
        for (const p of st.platforms) if (p.belt) for (let x = p.x0 + 0.9; x < p.x1 - 0.5; x += 1.8) {
          const ox = ((t * p.belt) % 0.6 + 0.6) % 0.6; put(this.cueMats.belt, x + ox, surfaceY(p, x) + 0.45, p.belt > 0 ? 0 : Math.PI, wave(x));
        }
      } else if (!g.devices.length) {
        for (const p of st.platforms) if (p.kind === 'girder' && p.y0 !== p.y1) for (let x = p.x0 + 1.0; x < p.x1 - 0.6; x += 2.4) {
          const ang = Math.atan2((p.y1 - p.y0) / (p.x1 - p.x0) * p.flow, p.flow);   // 坂に沿って下る向き
          put(this.cueMats.flow, x, surfaceY(p, x) + 0.42, ang, wave(x * p.flow));
        }
      }
    }
    for (let i = n; i < this.cues.length; i++) this.cues[i].visible = false;
    for (const m of Object.values(this.cueMats)) m.opacity = 0.9 * k;
    this.cueNums.forEach((sp, i) => {
      const d = k > 0 && !this.firstPerson && g.devices.find((q) => q.order === i + 1);
      sp.visible = !!d; if (!d) return;
      const top = d.y >= Math.max(...g.devices.map((q) => q.y)) - 0.1;   // 最上段の装置は HUD に重ならないよう左の低い位置に
      sp.position.set(d.x + (top ? -0.85 : 0.8), d.y + (top ? 0.5 : 0.95) + Math.sin(t * 5 + i) * 0.06, 0.9);   // ふだんは装置の右上
      sp.material.opacity = k * (g.phase === 'intro' ? Math.min(1, Math.max(0, g.phaseT * 2.5 - i * 0.35)) : 1);   // ①→④ の順に現れる
    });
  }
  // 跳んでいる主人公の真下の足場に丸い影（どこに降りるか読める。高いほど小さく薄く）
  heroShadow(g, hx, hy) {
    if (!this.hShadow) {
      const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
      const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,0.9)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
      x.strokeStyle = 'rgba(127,243,255,0.95)'; x.lineWidth = 4; x.beginPath(); x.arc(32, 32, 26, 0, Math.PI * 2); x.stroke();   // 暗い床でも見える水色の縁
      this.hShadow = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
      this.hShadow.rotation.x = -Math.PI / 2; this.hShadow.renderOrder = 4; this.root.add(this.hShadow);
    }
    const p = g.player, sh = this.hShadow;
    sh.visible = false;
    if (p.state !== 'air' || this.firstPerson) return;
    let by = -Infinity;
    for (const q of g.stage.platforms) { if (hx < q.x0 || hx > q.x1) continue; const y = surfaceY(q, hx); if (y <= hy + 0.01 && y > by) by = y; }
    if (by === -Infinity) return;
    const h = hy - by; sh.visible = true; sh.position.set(hx, by + 0.015, 0.1);
    sh.scale.setScalar(Math.max(0.55, 1.05 - h * 0.22)); sh.material.opacity = Math.max(0.5, 1 - h * 0.2);
  }
  // 落ちてくる樽の着地点（下の足場に赤い輪と影。どこへ落ちるか読める）
  landMarks(g, t) {
    if (!this.marks) {
      this.marks = [];
      for (let i = 0; i < 6; i++) {
        const m = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.32, 24), new THREE.MeshBasicMaterial({ color: 0xff4030, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
        m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 6; this.root.add(m); this.marks.push(m);
      }
    }
    let k = 0;
    for (const b of g.barrels) {
      if (b.state !== 'fall' && b.state !== 'ladder' && b.state !== 'ladderWait' || k >= this.marks.length) continue;   // ためらい中から下の着地点を示す
      const x = b.state === 'ladder' || b.state === 'ladderWait' ? b.x : b.x + (b.vx || 0) * 0.25;
      let best = null, by = -Infinity;
      for (const p of g.stage.platforms) { if (x < p.x0 || x > p.x1) continue; const y = surfaceY(p, x); if (y < b.y - 0.05 && y > by) { by = y; best = p; } }
      if (!best) continue;
      const m = this.marks[k++]; m.visible = true; m.position.set(x, by + 0.02, 0.2);
      const near = Math.max(0, 1 - (b.y - by) / 4); m.material.opacity = 0.35 + near * 0.5 * (0.7 + 0.3 * Math.sin(t * 16)); m.scale.setScalar(1.3 - near * 0.4);
    }
    for (; k < this.marks.length; k++) this.marks[k].visible = false;
  }
  // 土ぼこり・火花（着地・ハンマー・樽の着地・投げ・装置）。24 枚の板を使い回す
  ensureDust() {
    if (this.dust) return;
    this.dust = [];
    for (let i = 0; i < 28; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.T.puff, color: 0xd9c7a6, transparent: true, depthWrite: false, opacity: 0 }));
      s.visible = false; s.renderOrder = 8; this.root.add(s);
      this.dust.push({ s, t: 1, life: 0.45, vx: 0, vy: 0, size: 0.3 });
    }
    this.dustIdx = 0;
  }
  // 2D の遠景の視差: カメラが上下に動いた分の 85% だけ遠景の板も動かす（遠くの街はほとんど動かない）。主人公を追い始めたときのカメラの高さが基準
  skyFollow(cy) {
    const k = this.sky; if (!k) return;
    if (cy == null) { k.ref = null; k.plane.position.y = k.haze.position.y = k.PY; return; }
    if (k.ref == null) k.ref = cy;
    const y = k.PY + (cy - k.ref) * SKY_FOLLOW; k.plane.position.y = y; k.haze.position.y = y;
  }

  updateTrail(p, dt) {
    const tr = this.trail, pts = tr.userData.pts, hm = this.hero.userData.hammer;
    for (const q of pts) q.age += dt;
    while (pts.length && pts[pts.length - 1].age > TRAIL_LIFE) pts.pop();
    if (p.swingT > 0 && hm.visible && dt > 0) {
      this.hero.updateMatrixWorld(true);
      const a = this.dyn.worldToLocal(hm.localToWorld(new THREE.Vector3(0, -0.49, 0))), b = this.dyn.worldToLocal(hm.localToWorld(new THREE.Vector3(0, -0.28, 0)));
      pts.unshift({ a, b, age: 0 }); if (pts.length > TRAIL_N) pts.pop();
    }
    tr.visible = pts.length > 1; if (!tr.visible) return;
    const P = tr.geometry.attributes.position, C = tr.geometry.attributes.color;
    for (let i = 0; i < TRAIL_N; i++) {
      const q = pts[Math.min(i, pts.length - 1)], f = i < pts.length ? Math.max(0, 1 - q.age / TRAIL_LIFE) * (1 - i / (TRAIL_N - 1)) ** 1.5 * 0.4 : 0;
      P.setXYZ(i * 2, q.a.x, q.a.y, q.a.z); P.setXYZ(i * 2 + 1, q.b.x, q.b.y, q.b.z);
      C.setXYZ(i * 2, f, f * 0.93, f * 0.75); C.setXYZ(i * 2 + 1, f * 0.25, f * 0.23, f * 0.18);   // 頭の側を明るく、柄の側は暗く（加算なので黒は見えない）
    }
    P.needsUpdate = true; C.needsUpdate = true;
  }

  puff(x, y, n = 4, { spread = 0.35, color = 0xd9c7a6, size = 0.32, up = 0.6, life = 0.45 } = {}) {
    this.ensureDust();
    for (let i = 0; i < n; i++) {
      const d = this.dust[this.dustIdx++ % this.dust.length];
      const a = (i / n) * Math.PI + Math.PI * 0.08;
      d.s.position.set(x + Math.cos(a) * 0.05 * (i % 2 ? 1 : -1), y + 0.06, 0.35);
      d.vx = Math.cos(a) * spread * (i % 2 ? 1 : -1) * 2.2; d.vy = up * (0.6 + (i % 3) * 0.25);
      d.t = 0; d.life = life; d.size = size; d.s.material.color.set(color); d.s.visible = true;
    }
  }
  // 樽の木片（回りながら飛んで落ちる）
  chips(x, y) {
    if (!this.chipPool) {
      const m = new THREE.MeshStandardMaterial({ map: this.T.wood, roughness: 0.6 });
      this.chipPool = []; for (let i = 0; i < 16; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.08), m); c.visible = false; c.castShadow = true; this.root.add(c); this.chipPool.push({ c, t: 9, vx: 0, vy: 0, w: 0 }); }
      this.chipIdx = 0;
    }
    for (let i = 0; i < 6; i++) { const q = this.chipPool[this.chipIdx++ % 16]; q.c.position.set(x, y, 0.1 + (i % 3) * 0.1); q.vx = (i - 2.5) * 0.9; q.vy = 2.6 + (i % 3) * 0.7; q.w = (i % 2 ? 1 : -1) * (8 + i * 2); q.t = 0; q.c.visible = true; }
  }
  updateDust(dt) {
    if (this.chipPool) for (const q of this.chipPool) { if (q.t > 0.9) { q.c.visible = false; continue; } q.t += dt; q.vy -= 14 * dt; q.c.position.x += q.vx * dt; q.c.position.y += q.vy * dt; q.c.rotation.z += q.w * dt; q.c.rotation.x += q.w * 0.6 * dt; }
    if (!this.dust) return;
    for (const d of this.dust) {
      if (d.t >= d.life) { d.s.visible = false; continue; }
      d.t += dt; const k = d.t / d.life;
      d.s.position.x += d.vx * dt; d.s.position.y += d.vy * dt; d.vx *= Math.exp(-5 * dt); d.vy *= Math.exp(-4 * dt);
      d.s.scale.setScalar(d.size * (0.6 + k * 1.2)); d.s.material.opacity = 0.85 * (1 - k * k);
    }
  }
  // ゲームのイベントから演出を出す（tick ごとに 1 回。同じ出来事で何度も出さない）
  onEvents(g) {
    for (const e of g.events) {
      if (e.type === 'land' && e.drop > 0.25) this.puff(g.player.x, g.player.y, Math.min(6, 3 + Math.round(e.drop * 2)), { spread: 0.3 + Math.min(0.3, e.drop * 0.15) });
      else if (e.type === 'smash' && e.kind === 'bot') { this.puff(e.x, e.y - 0.25, 6, { spread: 0.55, color: 0x9aa0a8, size: 0.42, up: 0.9, life: 0.6 }); this.puff(e.x, e.y + 0.1, 4, { spread: 0.7, color: 0xffd040, size: 0.18, up: 1.6, life: 0.35 }); const en = this.pool.get(e.id); if (en) breakBot(en.obj, e.dir); }   /* ロボは木片ではなく煙と火花。体は poseBot が壊れる動きにする */
      else if (e.type === 'whiff') { this.puff(e.x, e.y, 3, { spread: 0.25, color: 0xb8b2a6, size: 0.2, up: 0.35, life: 0.35 }); this.puff(e.x, e.y + 0.02, 3, { spread: 0.5, color: 0xffd35a, size: 0.08, up: 1.2, life: 0.2 }); this.hero.userData.whiffT = 0.3; }   /* 空振り: 床を打って小さな火花、手がしびれて反動が大きい */
      else if (e.type === 'smash') { this.puff(e.x, e.y - 0.25, 7, { spread: 0.6, color: 0xc9b08a, size: 0.5, up: 1.0, life: 0.7 }); this.chips(e.x, e.y); }
      else if (e.type === 'barrelBounce') { this.puff(e.x, e.y, 2, { spread: 0.25, size: 0.26, up: 0.4 }); const en = this.pool.get(e.id); if (en) kickBarrel(en.obj, e.v || 0); }   /* 着地の速さに応じてつぶれる */
      else if (e.type === 'throw' && g.boss) this.puff(g.boss.x, g.boss.y, 5, { spread: 0.5, size: 0.4, up: 0.5 });
      else if (e.type === 'closeCall') this.hero.userData.closeT = 0.9;   // ぎりぎりの跳び越し: 空中で脚を抱え込み、着地で「ほっ」
      else if (e.type === 'device') { this.puff(e.x, e.y + 0.9, 5, { spread: 0.45, color: 0x9dffb0, size: 0.2, up: 1.4, life: 0.5 }); this.hero.userData.thumbT = 0.9; }   // 装置を正しく入れた: 親指を立てる
      else if (e.type === 'miss' && g.player) this.puff(g.player.x, g.player.y + 0.4, 4, { spread: 0.5, color: 0xffffff, size: 0.3, up: 0.8 });
    }
  }
  addGlow(x, y, z, s, color) {
    const m = new THREE.SpriteMaterial({ map: this.T.glow, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 });
    const sp = new THREE.Sprite(m); sp.position.set(x, y, z); sp.scale.setScalar(s); (this.static || this.root).add(sp); this.glows.push(sp);
    return sp;
  }

  // 遠景: 2D は舞台の後ろの大きな板、VR は周囲の円筒と立体のビル
  buildEnv(stage, theme) {
    this.envStatic = new THREE.Group(); this.env.add(this.envStatic); this.sky = null;
    const W = stage.width, H = stage.height;
    const tex = skylineTexture(theme, this.quality === 'standard' ? 2048 : 4096, this.quality === 'standard' ? 512 : 1024);
    if (!this.vr) {
      const m = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false }); m.userData.own = true;
      // 板の大きさ: 前（W×4.2・H×1.6）は画面に絵の下半分（窓の壁）しか映らず、屋上の並びも空も見えなかった。0.6 倍にして、
      // 街の地平（絵の 92% の高さ）は同じ位置のまま、屋上・面ごとの目印・空まで映す
      // 縦に長い面（第4面 鉄塔 26m）も板の高さは普通の面（16m）と同じにし、カメラの上下に合わせて板を動かす（skyFollow。遠いものほど動かない）
      const Hn = Math.min(H, 16), PW = W * 4.2 * SKY_K, PH = Hn * 1.6 * SKY_K, PY = -0.122 * Hn + 0.42 * PH;
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), m); plane.position.set(W / 2, PY, -24); this.envStatic.add(plane);
      // 遠景のかすみ: 空の地平の色を薄く重ね、手前の足場・人物を浮かせる（夜は弱め）
      const night = stage.id === 'summit' || stage.id === 'elevators';
      const haze = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), new THREE.MeshBasicMaterial({ color: theme.sky[2][1], transparent: true, opacity: night ? 0.16 : 0.3, depthWrite: false, toneMapped: false, fog: false }));
      haze.position.set(W / 2, PY, -23.5); this.envStatic.add(haze);
      // 板の下に、いちばん手前の街の色の板を続ける（高い所までカメラが上がると、遠景の板の下端が見えて黒くなったため）
      for (const [o, mat] of [[plane, new THREE.MeshBasicMaterial({ color: theme.city[2], toneMapped: false, fog: false })], [haze, haze.material]]) {
        const fill = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), mat); fill.position.y = -PH + 0.001; o.add(fill); }
      // 板の上にも、空のいちばん上の色の板を続ける（縦長の画面や面の全体表示では、見える範囲が遠景の板より上に出て、上端が黒い帯になったため。ui-audit で検出）
      for (const [o, mat] of [[plane, new THREE.MeshBasicMaterial({ color: theme.sky[0][1], toneMapped: false, fog: false })], [haze, haze.material]]) {
        const fill = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH * 3), mat); fill.position.y = PH * 2 - 0.001; o.add(fill); }
      this.sky = { plane, haze, PY, ref: null };
    } else {
      const m = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, toneMapped: false }); m.userData.own = true;
      tex.repeat.set(2, 1);
      const cylG = new THREE.CylinderGeometry(160, 160, 120, 64, 1, true);
      const c = new THREE.Mesh(cylG, m); c.position.y = 30; this.envStatic.add(c);
      const top = new THREE.Mesh(new THREE.SphereGeometry(170, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: theme.sky[0][1], side: THREE.BackSide, toneMapped: false }));
      top.position.y = 89; this.envStatic.add(top);
    }
    // 立体のビル（窓の明かり）: 舞台の奥と左右。描画をまとめるため 1 つの InstancedMesh
    const n = this.vr ? 90 : 0;   // 2D は背景の板に街が描いてあるので立体のビルは置かない
    const night = stage.id === 'summit' || stage.id === 'elevators';
    const bm = night ? new THREE.MeshStandardMaterial({ map: this.T.windows, color: 0xffffff, emissive: 0xffffff, emissiveMap: this.T.windows, emissiveIntensity: 0.9, roughness: 0.8, metalness: 0.1 })
      : new THREE.MeshStandardMaterial({ map: this.T.windowsDay, color: 0xffffff, roughness: 0.75, metalness: 0.15 });   // 昼は明るい外壁とガラス（灯りなし）
    if (!n) { this.fogColor = new THREE.Color(theme.sky[2][1]); return; }
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), bm, n);
    const m4 = new THREE.Matrix4(); let k = 0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, r = this.vr ? 45 + ((i * 37) % 40) : 0;
      const x = this.vr ? W / 2 + Math.cos(a) * r : -30 + (i / n) * (W + 60), z = this.vr ? Math.sin(a) * r : -14 - ((i * 13) % 9);
      if (this.vr && Math.abs(z) < 12 && Math.abs(x - W / 2) < 20) continue;
      const w = 4 + ((i * 7) % 6), h = 10 + ((i * 29) % 34), d = 4 + ((i * 11) % 5);
      m4.compose(new THREE.Vector3(x, h / 2 - 2.5, z), new THREE.Quaternion(), new THREE.Vector3(w, h, d)); im.setMatrixAt(k++, m4);
    }
    im.count = k; this.envStatic.add(im);
    // 霧（遠景を空になじませる）
    this.fogColor = new THREE.Color(theme.sky[2][1]);
  }

  // ------------------------------------------------------------ 動くもの
  entity(id, make) {
    let e = this.pool.get(id);
    if (!e) { e = { obj: make(), seen: 0 }; this.dyn.add(e.obj); this.pool.set(id, e); }
    e.seen = this.frame;
    return e;
  }
  capture(g) {
    // 論理の tick ごとに、前の位置を覚えておく
    const keep = (id, x, y) => { const p = this.prev.get(id); if (p) { p.px = p.x; p.py = p.y; p.x = x; p.y = y; } else this.prev.set(id, { px: x, py: y, x, y }); };
    for (const b of g.barrels) keep(b.id, b.x, b.y);
    for (const c of g.crates) keep(c.id, c.x, c.y);
    for (const b of g.bolts) keep(b.id, b.x, b.y);
    for (const b of g.bots) keep(b.id, b.x, b.y);
    keep('hero', g.player.x, g.player.y);
    for (const l of g.lifts) for (const c of l.cars) keep(c.id, l.x, c.y);
  }
  lerp(id, alpha, x, y) {
    const p = this.prev.get(id);
    if (!p) return [x, y];
    if (Math.abs(p.x - p.px) > 2 || Math.abs(p.y - p.py) > 2) return [p.x, p.y]; // 復帰などの跳びは補間しない
    return [p.px + (p.x - p.px) * alpha, p.py + (p.y - p.py) * alpha];
  }

  update(g, alpha, dt, t) {
    this.frame = (this.frame || 0) + 1;
    const st = g.stage;
    // ---- 主人公
    const p = g.player;
    const [hx, hy] = this.lerp('hero', alpha, p.x, p.y);
    this.hero.position.set(hx, hy, 0);
    const climbing = p.state === 'climb';
    // 止まっているときは顔をこちらへ 3/4 ほど向ける（表情が読める）。走る・跳ぶときは進む向きへ
    // ハンマーを振る間は真横（進む向き）へ向ける: 振りかぶり→振り下ろしの弧が横から見える（正面寄りだと奥行き方向に振って見えなかった）
    const teeter = heroEdge(g);   // 端でよろけるときは端（空）の方を向く
    const turn = p.swingT > 0 ? Math.PI / 2 - 0.12 : p.moving || p.state === 'air' || teeter ? Math.PI / 2 - 0.5 : 0.62;
    const targetYaw = climbing ? Math.PI : p.facing > 0 ? turn : -turn;
    let dy = targetYaw - this.hero.rotation.y; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    // 向き変えはばね（臨界減衰・ω=13）で、1 フレーム 20° まで。左右の切り返し（約 120°）は 0.3 秒ほどかけて正面を通って回る
    // （前は 1 次の減衰で最初の 1 フレームに 32° 回り、ぱっと向きが変わって見えた）
    { const w = 13, h = this.hero; let v = h.userData.yawV || 0; v += (w * w * dy - 2 * w * v) * dt;
      const step = Math.max(-0.35, Math.min(0.35, v * dt)); h.rotation.y += step; h.userData.yawV = step / Math.max(dt, 1e-6); }
    if (climbing) this.hero.position.z = LADDER_Z + 0.24;
    const blink = p.invT > 0 && g.phase === 'play' && Math.floor(t * 12) % 2 === 0;
    this.hero.visible = !this.firstPerson && !blink;
    // 止まり際の余韻（見た目だけ）: 速く走っていて止まったら 0.35 秒、勢いで体が前へ流れてから踏ん張って戻る。論理の停止（0.08 秒）は変えない
    { const sp = Math.min(1, Math.abs(p.vx) / 3), hu = this.hero.userData;
      if (p.state !== 'ground' || (p.moving && !p.braking)) { hu.runK = p.state === 'ground' ? Math.max(sp, (hu.runK || 0) - dt * 3) : 0; if (p.state !== 'ground') hu.settleT = 0; }
      else if (sp < 0.05 && (hu.runK || 0) > 0.5) { hu.settleK = hu.runK; hu.settleT = 0.35; hu.runK = 0; }
      hu.settleT = Math.max(0, (hu.settleT || 0) - dt); }
    poseHero(this.hero, { state: p.state, settle: this.hero.userData.settleT > 0 ? { k: this.hero.userData.settleK, t: 1 - this.hero.userData.settleT / 0.35 } : null, vy: p.vy, moving: p.moving, speedK: Math.min(1, Math.abs(p.vx) / 3), braking: !!p.braking, walkPhase: p.walkPhase, climbPhase: p.y * 4.5, hammer: p.hammerT, swingT: p.swingT, landT: p.landT, landV: p.landV || 0, bonkT: p.bonkT || 0, grabT: p.grabT || 0, mountT: p.mountT || 0, beltV: p.state === 'ground' ? (g.stage.byId[p.plat]?.belt || 0) : 0, slope: p.state === 'ground' ? (() => { const q = g.stage.byId[p.plat]; return q && q.x1 > q.x0 ? (q.y1 - q.y0) / (q.x1 - q.x0) : 0; })() : 0, pullT: p.pullT || 0,
      groundH: p.state === 'air' ? (() => { let by = -Infinity; for (const q of g.stage.platforms) { if (hx < q.x0 || hx > q.x1) continue; const y = surfaceY(q, hx); if (y <= hy + 0.01 && y > by) by = y; } return by === -Infinity ? 9 : hy - by; })() : 0,   // 真下の足場までの高さ（着地の構え用）
      deadT: p.deadT, deathCause: p.deathCause, hitDir: p.hitDir || 0, heroY: hy, rungBase: climbing && p.ladder && !p.ladder.broken ? p.ladder.y0 + 0.25 : null, ladderTop: climbing && p.ladder ? p.ladder.y1 : null, facing: p.facing, teeter, victory: g.phase === 'clear' || g.phase === 'rescue' || g.phase === 'ending', scared: false, ...(() => { const th = heroThreat(g); return { fear: th.f, look: th.f > 0.05 ? { dx: th.dx, dy: th.dy } : null }; })() }, dt);
    this.updateTrail(p, dt);
    // ---- 巨大な敵
    if (this.giant && g.boss) {
      const b = g.boss;
      this.giant.position.set(b.x, b.y - (b.fallY || 0), -0.15);
      if (b.state === 'flee') this.giant.position.y = b.y + Math.min(6, b.t * b.t * 2.5);
      this.giant.rotation.y = 0.35 * (st.boss.throwDir || 1);
      if (b.state === 'defeat') this.giant.rotation.z = Math.min(Math.PI * 0.8, (b.t > 1.2 ? (b.t - 1.2) * 2 : 0));
      else this.giant.rotation.z = 0;
      poseGiant(this.giant, { state: b.state, t: b.t, mood: b.mood, kind: st.boss.kind }, dt);
      this.giant.visible = this.giant.position.y > -6;
    }
    if (this.captive && g.captive) {
      const c = g.captive;
      // 救出: 0.5 秒喜んでから、テツの前（0.75m 手前）まで駆け寄り、手を振って「ありがとう！」
      let cx = c.x, st2 = g.phase === 'clear' || g.phase === 'rescue' || g.phase === 'ending' ? 'happy' : g.phase === 'dying' ? 'worried' : c.state, thanks = false, runDir = 0;
      if (g.phase === 'rescue' || g.phase === 'ending') {
        if (this.rescueFrom == null) {
          const cp = st.captive && st.byId[st.captive.plat];   // 自分の足場の上だけを走る（テツが下の段なら、その真上の端まで来て手を振る）
          let to = p.x - Math.sign(p.x - c.x || 1) * 0.75; if (cp) to = Math.min(cp.x1 - 0.35, Math.max(cp.x0 + 0.35, to));
          this.rescueFrom = c.x; this.rescueTo = to;
        }
        const T = g.phase === 'ending' ? 99 : g.phaseT, dist = this.rescueTo - this.rescueFrom, dur = Math.abs(dist) / 2.2;
        const k = Math.min(1, Math.max(0, (T - 0.5) / Math.max(0.01, dur)));
        cx = this.rescueFrom + dist * k;
        if (T > 0.5 && k < 1) { st2 = 'run'; runDir = Math.sign(dist); }
        else if (k >= 1) thanks = true;
      } else this.rescueFrom = null;
      this.captive.position.set(cx, c.y, -0.2);
      const look = runDir ? runDir * 1.35 : (p.x - cx) > 0 ? 0.6 : -0.6;
      this.captive.rotation.y += (look - this.captive.rotation.y) * (1 - Math.exp(-(runDir ? 12 : 4) * dt));
      poseCaptive(this.captive, { state: st2, thanks, yaw: this.captive.rotation.y }, dt);
    }
    // ---- 樽
    for (const b of g.barrels) {
      const e = this.entity(b.id, makeBarrel);
      const [x, y] = this.lerp(b.id, alpha, b.x, b.y);
      e.obj.position.set(x, y, 0);
      const u = e.obj.userData;
      u.spin.rotation.z = -b.spin;
      if (b.state === 'ladder') { u.spin.rotation.y = Math.PI / 2; } else if (b.state === 'ladderWait') { u.spin.rotation.y = 0; u.spin.rotation.z = Math.sin(t * 40) * 0.25; } else u.spin.rotation.y = 0;   // ためらい中はぐらぐら揺れる
      poseBarrel(e.obj, dt);
      const w = Math.max(b.warn || 0, 0);
      u.warn.opacity = w > 0 ? 0.35 * (0.5 + 0.5 * Math.sin(t * 30)) : 0; u.warn.emissiveIntensity = w > 0 ? 2 : 0;
    }
    this.landMarks(g, t);
    this.heroShadow(g, hx, hy);
    this.deviceGuide(g, hx, hy, t);
    this.introCues(g, t);
    for (const c of g.crates) {
      const e = this.entity(c.id, makeCrate);
      const [x, y] = this.lerp(c.id, alpha, c.x, c.y);
      e.obj.position.set(x, y, 0); e.obj.rotation.z = -c.spin;
    }
    for (const b of g.bolts) {
      const e = this.entity(b.id, makeBolt);
      const [x, y] = this.lerp(b.id, alpha, b.x, b.y);
      e.obj.position.set(x, y, 0); e.obj.userData.spin.rotation.z = -b.spin;
    }
    for (const b of g.bots) {
      { const old = this.pool.get(b.id); if (old && b.alive && old.obj.userData.brk) { this.dyn.remove(old.obj); this.pool.delete(b.id); } }   // ミスで復帰点に戻りロボが生き返ったら、壊れた模型を作り直す
      const e = this.entity(b.id, makeBot);
      const brk = e.obj.userData.brk; e.obj.visible = b.alive || (!!brk && brk.t < BOT_BREAK_S);
      const [x, y] = this.lerp(b.id, alpha, b.x, b.y);
      e.obj.position.set(x, y, 0);
      // 気づき: 主人公が同じ階の 2.5m 以内なら主人公を、そうでなく別のロボが 1.5m 以内ならそのロボを目で追う
      let watch = null; { const p = g.player; if (g.phase === 'play' && p.state !== 'dead' && Math.abs(p.x - b.x) < 2.5 && Math.abs(p.y - b.y) < 0.8) watch = { dx: p.x - b.x, hero: true };
        else for (const o of g.bots) if (o !== b && o.alive && Math.abs(o.x - b.x) < 1.5 && Math.abs(o.y - b.y) < 0.8) { watch = { dx: o.x - b.x, hero: false }; break; } }
      poseBot(e.obj, { x, dir: b.dir, idx: +b.id.slice(3) || 0, paused: b.pause > 0, watch }, dt, t);
      const u = e.obj.userData;
      u.sparks.forEach((s, i) => { const a = t * 13 + i * 1.7; s.position.set(Math.cos(a) * 0.12, 0.6 + Math.abs(Math.sin(a * 1.3)) * 0.12, Math.sin(a) * 0.12); s.visible = Math.sin(a * 3) > -0.3; });
    }
    // 使われなくなった物を片付ける
    for (const [id, e] of this.pool) if (e.seen !== this.frame) { this.dyn.remove(e.obj); this.pool.delete(id); this.prev.delete(id); }
    // ---- 昇降機
    const cars = liftCars(g);
    for (const lm of this.liftMeshes) {
      const mine = cars.filter((c) => c.lift.x === lm.l.x);
      lm.cars.forEach((cm, i) => {
        const c = mine[i];
        cm.g.visible = !!c;
        if (c) { const [, y] = this.lerp(c.id, alpha, lm.l.x, c.y0); cm.g.position.set(lm.l.x, y, 0); const len = lm.l.crushY - y; cm.cable.scale.y = Math.max(0.01, len); cm.cable.position.y = len / 2; }
      });
    }
    // ---- ベルト
    for (const b of this.belts) b.tex.offset.x -= (b.speed / 1.2) * dt * Math.sign(b.tex.repeat.x || 1) * (g.phase === 'play' || g.phase === 'intro' ? 1 : 0);
    // ---- 蒸気
    for (const v of this.vents) {
      const s = ventState(g, v.v);
      v.ring.material.emissiveIntensity = s.state === 'warn' ? 1.5 + Math.sin(t * 40) * 1.2 : s.state === 'on' ? 2.5 : 0;
      v.puffs.forEach((pf, i) => {
        if (s.state === 'on') {
          const k = ((t * 1.6 + i / v.puffs.length) % 1);
          pf.position.set(Math.sin(i * 2.1 + t) * 0.12 * k, 0.2 + k * v.v.h, 0.05);
          pf.scale.setScalar(0.4 + k * 0.9); pf.material.opacity = 0.75 * (1 - k * 0.7);
        } else if (s.state === 'warn') {
          const k = ((t * 1.2 + i / v.puffs.length) % 1);
          pf.position.set(Math.sin(i * 2.1) * 0.08, 0.2 + k * 0.35, 0.05); pf.scale.setScalar(0.25); pf.material.opacity = i % 3 === 0 ? 0.4 * (1 - k) : 0;
        } else pf.material.opacity = 0;
      });
    }
    // ---- 装置
    for (const dm of this.deviceMeshes) {
      const d = g.devices.find((q) => q.order === dm.order); if (!d) continue;
      dm.lamp.material.color.set(d.done ? 0x30ff70 : 0xff3020); dm.lamp.material.emissive.set(d.done ? 0x20e050 : 0xff2010);
      dm.lever.rotation.z += ((d.done ? -0.6 : 0.6) - dm.lever.rotation.z) * (1 - Math.exp(-10 * dt));
      const next = !d.done && d.order === g.nextDevice;
      dm.arrow.visible = next; dm.arrow.position.y = 1.55 + Math.sin(t * 5) * 0.08; dm.arrow.rotation.y = t * 2;
    }
    // ---- 落とし物
    for (const bi of this.bonusItems || []) {
      const b = g.bonuses && g.bonuses[bi.i], show = !!b && !b.taken;
      bi.g.visible = show; bi.glow.visible = show;
      bi.g.rotation.y = Math.sin(t * 1.6) * 0.6; bi.g.position.y = bi.y0 + Math.sin(t * 3) * 0.05;
    }
    // ---- ハンマー
    for (const hi of this.hammerItems) {
      const h = g.hammers[hi.i]; const show = h && !h.taken && !h.locked;
      hi.g.visible = show; hi.glow.visible = show;
      hi.g.rotation.y = t * 2.2; hi.g.position.y += (Math.sin(t * 3) * 0.002);
    }
    // ---- 作業灯のちらつき（ごく弱く）
    this.updateDust(dt);
    for (const gl of this.glows) gl.material.opacity = 0.7 + Math.sin(t * 7 + gl.position.x) * 0.04;
    for (const pl of this.pitLamps || []) { const on = Math.sin(t * 6 + pl.ph) > 0; pl.lamp.material.emissiveIntensity = on ? 3 : 0.3; pl.glow.material.opacity = on ? 0.9 : 0.05; }
  }
}
