// 月影の魔城 — 3D / VR 描画（three.js r187・WebXR）
// 通常のブラウザ: 横から見る三人称の立体ジオラマ（カメラは緩やかに追従）。
// VR（Quest 3）: 目の前に「区画ごとの箱庭」を固定して置く。頭の動きはそのまま（追跡を上書きしない）、
//   キャラクターのジャンプや被弾をカメラに伝えない。区画の切り替えは 0.2 秒の暗転、その間ゲームは止まる。
// 論理座標（1u）と表示の大きさ（VR は 1u = 8.5cm × 表示スケール）は分けている。
import { shakeK } from '../shared/save.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { T as TT, tileAt } from '../shared/stages.js';
import { hitFx } from '../shared/hitfx.js';
import { QUALITY, VR } from '../shared/config.js';
import { UI } from '../shared/ui.js';
import { stickDir } from '../shared/input.js';
import { vrFollowY } from './vrfollow.js';
import { disposeModel } from './dispose.js';
import { camFollow } from '../shared/camfollow.js';
import { WORLD_G, HELD, heldItem, bossTell, knightStretch, knightPose, smoothPose, knightJoints, BOSS_DROPS, ENEMY_DROPS } from '../shared/anim.js';
import { CapeSim } from '../shared/cape.js';
import { tile as coreTile, thumpY } from '../shared/core.js';
import { THEMES3 } from './themes.js';
import { LANDMARKS, groundY, landmarkBoard, LM_BOARD } from '../shared/landmarks.js';
import { makeMaterials, MAT, buildKnight, poseKnight, buildEnemy, poseEnemy, buildBoss, poseBoss, buildWeapon, buildBone } from './models.js';

const VW = 24, VH = 13.5;
const TAU = Math.PI * 2;
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }

// 待ち伏せの壁の質感（縦に流れる霧の筋。縦方向に繰り返す）
// 土ぼこりの丸い粒（ふちがぼけた円）。一度だけ作って使い回す
let _dustTex = null;
function dustTex() {
  if (_dustTex) return _dustTex;
  const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
  _dustTex = new THREE.CanvasTexture(c); _dustTex.userData.shared = true; return _dustTex;
}
function ambushTex() {
  const c = document.createElement('canvas'); c.width = 32; c.height = 128; const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 32, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 32, 128);
  for (let i = 0; i < 14; i++) { x.fillStyle = `rgba(255,255,255,${0.3 + (i % 3) * 0.2})`; x.fillRect(6 + ((i * 11) % 20), (i * 37) % 128, 2, 10 + (i % 4) * 6); }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 2); return t;
}
export class Renderer3D {
  constructor(host, app) {
    this.app = app; this.host = host; this.ui = new UI(); this.time = 0; this.quality = app.save.quality;
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: false });
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.xr.enabled = true; r.localClippingEnabled = true;
    r.domElement.id = 'gl';
    // 箱庭の切り抜き面（VR のときだけ近づける。通常は遠くに置いて何も切らない）。ステージ・キャラクターの材質だけが参照する
    this.clip = [0, 1, 2, 3].map(() => new THREE.Plane(new THREE.Vector3(1, 0, 0), 1e6));
    host.appendChild(r.domElement);
    // HUD・メニューを描く 2D キャンバス（通常は画面に重ね、VR では板に貼る）
    this.uiCanvas = document.createElement('canvas'); this.uiCanvas.id = 'ui';
    host.appendChild(this.uiCanvas);
    this.uiCtx = this.uiCanvas.getContext('2d');
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.05, 400);
    this.scene.add(this.camera);
    // 光: 月光（影を落とす）・空と地面の環境光・弱い補助光
    this.hemi = new THREE.HemisphereLight(0x8aa0e0, 0x201820, 1.1); this.scene.add(this.hemi);
    this.moon = new THREE.DirectionalLight(0xcfe0ff, 2.2); this.moon.position.set(-8, 14, 12); this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(2048, 2048); this.moon.shadow.bias = -0.0008; this.moon.shadow.normalBias = 0.03;
    const sc = this.moon.shadow.camera; sc.left = -16; sc.right = 16; sc.top = 11; sc.bottom = -11; sc.near = 1; sc.far = 60;
    this.scene.add(this.moon, this.moon.target);
    this.fill = new THREE.DirectionalLight(0xffc8a0, 0.35); this.fill.position.set(10, 4, 8); this.scene.add(this.fill);
    // 金属の映り込み用の環境マップ（空のグラデーションから作る。外部画像なし）
    const pm = new THREE.PMREMGenerator(r);
    const envScene = new THREE.Scene();
    const envGeo = new THREE.SphereGeometry(10, 32, 16);
    const cols = []; const pos = envGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 10; const c = new THREE.Color().setHSL(0.62, 0.45, y > 0 ? 0.25 + y * 0.55 : 0.08); cols.push(c.r, c.g, c.b); }
    envGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    envScene.add(new THREE.Mesh(envGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.2, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })); lamp.position.set(-5, 6, 5); envScene.add(lamp);
    this.env = pm.fromScene(envScene, 0.04).texture;
    makeMaterials(this.env);
    // ステージを入れる箱庭
    this.vrRoot = new THREE.Group(); this.scene.add(this.vrRoot);
    this.world = new THREE.Group(); this.vrRoot.add(this.world);
    this.stageGroup = new THREE.Group(); this.world.add(this.stageGroup);
    this.entGroup = new THREE.Group(); this.world.add(this.entGroup);
    this.knight = buildKnight(); this.entGroup.add(this.knight);
    this.models = new Map(); // ゲームの物体 → 3D モデル
    this.pools = {};
    this.parts = this.makeParticles();
    this.world.add(this.parts.points);
    this.dustP = this.makeParticles(true); // 土ぼこりは光らせず、丸い粒が薄れて消える（加算の光る粒だと暗い茶色が見えない）
    this.world.add(this.dustP.points);
    // VR 用: HUD の板・暗転・コントローラー
    this.makeVR();
    this.titleScene();
    this.resize();
    addEventListener('resize', () => this.resize());
    this.xrSupported = false;
    if (navigator.xr && navigator.xr.isSessionSupported) navigator.xr.isSessionSupported('immersive-vr').then((ok) => { this.xrSupported = ok; if (this.app.screen === 'title') this.app.openTitle(); }).catch(() => {});
  }
  setQuality(q) { this.quality = q; this.resize(); }
  resize() {
    const w = this.host.clientWidth || innerWidth, h = this.host.clientHeight || innerHeight;
    const q = QUALITY[this.quality === 'auto' ? this.autoQ || 'ultra' : this.quality] || QUALITY.ultra;
    const dpr = window.devicePixelRatio || 1;
    let pr = dpr * q.scale; if (w * h * pr * pr > q.maxPixels) pr = Math.sqrt(q.maxPixels / (w * h));
    if (!this.r.xr.isPresenting) { this.r.setPixelRatio(pr); this.r.setSize(w, h, false); }
    this.r.domElement.style.width = this.uiCanvas.style.width = w + 'px'; this.r.domElement.style.height = this.uiCanvas.style.height = h + 'px';
    this.r.shadowMap.enabled = q.shadows; this.moon.castShadow = q.shadows;
    const us = Math.min(2, dpr); this.uiCanvas.width = Math.round(w * us); this.uiCanvas.height = Math.round(h * us); this.uiScale = us;
    this.camera.aspect = w / h;
    // 盤面 24u がちょうど収まる距離（横長でも縦長でも、16:9 の範囲が必ず見える）
    const vfov = THREE.MathUtils.degToRad(this.camera.fov);
    const needH = Math.max(VH * 0.86, (VW * 0.84) / this.camera.aspect); // 3D は少し寄る（横 20u）。進行方向の先は追従のずらしで見せる
    this.camDist = needH / 2 / Math.tan(vfov / 2);
    this.camera.updateProjectionMatrix();
    this.info = { css: `${w}×${h}`, dpr, internal: `${Math.round(w * pr)}×${Math.round(h * pr)}`, quality: this.quality === 'auto' ? `自動(${this.autoQ || 'ultra'})` : this.quality };
  }
  // ---------------------------------------------------------------- ステージの組み立て
  setStage(g) {
    if (this.def === g.def && this.built) return;
    this.def = g.def; this.built = true; if (this.chunks) this.chunks.list = [];
    for (const m of this.models.values()) { this.entGroup.remove(m); this.disposeModel(m); }
    this.models.clear();
    this.disposeGroup(this.stageGroup);
    const th = THEMES3[g.def.theme];
    this.th = th;
    this.scene.fog = new THREE.Fog(th.fog, 28, 90);
    this.scene.background = new THREE.Color(th.sky[0]);
    this.hemi.color.set(th.hemi[0]); this.hemi.groundColor.set(th.hemi[1]);
    this.moon.color.set(th.moonLight);
    this.lightAnchors = [];
    this.buildTerrain(g);
    this.buildBackdrop(g);
    this.buildDeco(g);
    this.buildLandmarks(g);
    this.buildFarMotion(g);
    this.mergeStatic(this.stageGroup);
    this.applyClip(this.stageGroup); this.applyClip(this.knight); this.applyClip(this.parts.points); this.applyClip(this.dustP.points);
    this.vrSection = null;
  }
  // 3D のマントも 2D と同じ鎖（shared/cape.js の CapeSim: 1/120 秒刻み・重力と慣性・体の前へ回らない・地形の固い升目に当たる）で動かす（2026-12-11）。
  // 以前は姿勢の角度の式（P.cape）で板を曲げるだけで、床や壁にめり込み、低い fps で揺れ方も変わらなかった。
  // 板の各行（根元 0〜裾 1）を鎖の同じ割合の点へ置き、行の中の幅（世界での向き）は静止の形から借りる
  capeFollow(g, p, px, py, dt) {
    const q = this.knight.userData.parts, cm = q.cape; if (!cm) return;
    this.knight.updateMatrixWorld(true);
    const v = this._cv || (this._cv = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);
    const top = cm.localToWorld(v[0].set(0, 0, 0));
    const J = knightJoints(this.kp || knightPose(p, this.time), 1), face = p.face;
    const solid = (wx, wy) => coreTile(g, wx, wy) === TT.SOLID;
    const C = (this.capeSim || (this.capeSim = new CapeSim())).step(Math.min(0.1, dt || 1 / 60), top.x, top.y, face, px + (J.sh[0] - 0.05) * face, py, this.time, solid);
    const pos = cm.geometry.attributes.position, base = q.capeBase, n = C.length - 1;
    for (let i = 0; i < pos.count; i++) {
      const bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2], k = Math.min(1, Math.max(0, -by / 0.9)) * n, j = Math.min(n - 1, Math.floor(k)), a = k - j;
      const cx = C[j].x + (C[j + 1].x - C[j].x) * a, cy = C[j].y + (C[j + 1].y - C[j].y) * a;
      const w0 = cm.localToWorld(v[1].set(bx, by, bz)), r0 = cm.localToWorld(v[2].set(0, by, 0)); // 幅の向き（世界）＝静止の形の点 − 行の中心
      const out = cm.worldToLocal(v[1].set(cx + w0.x - r0.x, cy + w0.y - r0.y, w0.z));
      pos.array[i * 3] = out.x; pos.array[i * 3 + 1] = out.y; pos.array[i * 3 + 2] = out.z;
    }
    pos.needsUpdate = true; cm.geometry.computeBoundingSphere();
    this.capeOut = C;
  }
  // 動かない飾りを「材質ごとに 1 つ」へまとめて描画の回数を減らす（Quest の負荷対策）
  mergeStatic(group) {
    group.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
    const byMat = new Map(), victims = [];
    group.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.userData.dynamic || Array.isArray(o.material) || o === this.sky || o === this.moonMesh) return;
      if (this.moverMeshes && this.moverMeshes.includes(o)) return;
      if (this.jetMeshes && this.jetMeshes.includes(o)) return;
      if (this.liquids && this.liquids.some((l) => l.m === o)) return;
      if (this.gate && (o.parent === this.gate)) return;
      let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
      if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
      if (!geo.attributes.normal) geo.computeVertexNormals();
      geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      const key = o.material;
      if (!byMat.has(key)) byMat.set(key, { geos: [], cast: false, recv: false });
      const e = byMat.get(key); e.geos.push(geo); e.cast ||= o.castShadow; e.recv ||= o.receiveShadow;
      victims.push(o);
    });
    for (const o of victims) o.parent.remove(o);
    for (const [mat, e] of byMat) {
      const merged = mergeGeometries(e.geos, false);
      if (!merged) continue;
      const m = new THREE.Mesh(merged, mat); m.castShadow = e.cast; m.receiveShadow = e.recv; group.add(m);
    }
  }
  // 点光源は 3 つだけ用意し、画面の中心に近い光の場所（溶岩・松明）へ毎フレーム割り当てる
  updateLights(cx, cy) {
    if (!this.lights) { this.lights = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffffff, 0, 6, 1.7); this.world.add(l); return l; }); }
    const list = (this.lightAnchors || []).slice().sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
    this.lights.forEach((l, i) => { const a = list[i]; if (!a || Math.hypot(a.x - cx, a.y - cy) > 20) { l.intensity = 0; return; } l.position.set(a.x, a.y, a.z); l.color.set(a.color); l.intensity = a.i * (0.9 + 0.1 * Math.sin(this.time * 9 + i)); l.distance = a.d; });
  }
  applyClip(obj) { obj.traverse((o) => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) m.clippingPlanes = this.clip; }); }
  // 消えた敵・弾・アイテムのモデルの形（と、そのモデルだけの材質）を GPU から片付ける。以前は捨てずに残り、
  // 敵が湧いては消えるたびに形が増え続けていた（30 秒で 72→285）。共有の材質（MAT）と共有の印の付いた形は残す
  disposeModel(m) { disposeModel(m, new Set(Object.values(MAT)), this.vr && this.vr.uiTex); } // MAT は作り直されることがあるので毎回取る（50 個ほど）
  // ステージ・VR の額縁を作り直すときは、形だけでなくそのステージで作った材質と絵（地形の質感・空の幕・月・水と溶岩・隠し部屋）も捨てる。
  // 以前は形だけで、ステージを進むたびに GPU の絵が 13→48 と増え続けた（Quest のメモリ対策・2026-12-10）。光の粒の絵 _glowTex は使い回すので userData.shared
  disposeGroup(grp) { const sh = new Set(Object.values(MAT)); for (const c of [...grp.children]) { grp.remove(c); disposeModel(c, sh, this.vr && this.vr.uiTex); } }
  // 地形の質感: 1 マス 32 ドットのドット絵（石積み／岩肌・上面の草）。拡大しても滲ませない
  stoneTexture(th, kind, v = 0) { // v: 模様の種類（同じ素材で 4 通り。地形はマスごとに選んで繰り返しを目立たなくする）
    const N = 32, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d');
    const r = rng(th.seed + (kind === 'top' ? 3 : 1) + v * 101);
    const hex = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
    const mix = (a, b, t) => `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * t)).join(',')})`;
    const A = hex(kind === 'top' ? th.top : th.rock[0]), B = hex(th.rock[1]), Wt = [255, 246, 226], K = [8, 6, 12];
    const px = (X, Y, col) => { x.fillStyle = col; x.fillRect(((X % N) + N) % N, ((Y % N) + N) % N, 1, 1); };
    x.fillStyle = mix(A, B, 0.1); x.fillRect(0, 0, N, N);
    if (kind === 'top') {
      // 上面: 土の上に草（明るい葉先・暗い根元の 2 段）と小石
      for (let y = 0; y < N; y++) for (let X = 0; X < N; X++) if ((X + y) % 2 === 0 && r() < 0.35) px(X, y, mix(A, B, 0.35));
      for (let k = 0; k < 46; k++) { const X = (r() * N) | 0, Y = (r() * N) | 0, h = 2 + ((r() * 3) | 0); for (let t = 0; t < h; t++) px(X, Y + t, t === 0 ? 'rgb(150,190,140)' : t === h - 1 ? 'rgb(24,44,30)' : 'rgb(70,110,70)'); }
      for (let k = 0; k < 6; k++) { const X = (r() * N) | 0, Y = (r() * N) | 0; px(X, Y, mix(A, Wt, 0.45)); px(X + 1, Y, mix(A, B, 0.6)); }
    } else if (th.brick) {
      // 石積み: 段ごとに半分ずらした切石。左上に光、右下に影、目地は暗く、ところどころ欠けと苔
      const rows = 4, bh = N / rows;
      for (let row = 0; row < rows; row++) {
        const off = row % 2 ? N / 4 : 0, y0 = row * bh;
        for (let k = 0; k < 2; k++) {
          const x0 = off + k * (N / 2), w = N / 2, tone = r();
          for (let yy = 1; yy < bh; yy++) for (let xx = 1; xx < w; xx++) {
            let t = 0.05 + tone * 0.25; if ((xx + yy) % 2 === 0 && r() < 0.25) t += 0.18;
            px(x0 + xx, y0 + yy, mix(A, B, Math.min(1, t)));
          }
          for (let xx = 1; xx < w; xx++) { px(x0 + xx, y0 + 1, mix(A, Wt, 0.28)); px(x0 + xx, y0 + bh - 1, mix(A, B, 0.75)); }
          for (let yy = 1; yy < bh; yy++) { px(x0 + 1, y0 + yy, mix(A, Wt, 0.18)); px(x0 + w - 1, y0 + yy, mix(A, B, 0.65)); }
          for (let xx = 0; xx < w; xx++) px(x0 + xx, y0, mix(B, K, 0.45));
          for (let yy = 0; yy < bh; yy++) px(x0, y0 + yy, mix(B, K, 0.45));
          if (r() < 0.35) { const cx = x0 + 2 + ((r() * (w - 5)) | 0), cy = y0 + 2 + ((r() * (bh - 4)) | 0); px(cx, cy, mix(B, K, 0.5)); px(cx + 1, cy + 1, mix(B, K, 0.5)); px(cx + 2, cy + 1, mix(B, K, 0.3)); }
          if (r() < 0.2) for (let t = 0; t < 4; t++) px(x0 + 1 + t + ((r() * 3) | 0), y0 + bh - 1 - (t % 2), 'rgb(60,96,62)');
        }
      }
    } else {
      // 岩肌: 不揃いな塊（丸い明るい面と暗い割れ目）を重ねる
      for (let y = 0; y < N; y++) for (let X = 0; X < N; X++) px(X, y, mix(A, B, 0.25 + ((X * 7 + y * 13) % 5) * 0.03));
      for (let k = 0; k < 9; k++) {
        const cx = r() * N, cy = r() * N, rx = 4 + r() * 5, ry = 3 + r() * 4;
        for (let y = -6; y <= 6; y++) for (let X = -9; X <= 9; X++) {
          const d = (X / rx) ** 2 + (y / ry) ** 2; if (d > 1) continue;
          const lit = (-X / rx - y / ry) * 0.5;
          let t = 0.3 - lit * 0.35 + d * 0.15; if ((X + y) % 2 === 0) t += 0.06;
          px(Math.round(cx + X), Math.round(cy + y), d > 0.8 ? mix(B, K, 0.35) : t < 0.12 ? mix(A, Wt, 0.2) : mix(A, B, Math.min(1, t)));
        }
      }
      for (let k = 0; k < 3; k++) { let X = (r() * N) | 0, Y = (r() * N) | 0; for (let t = 0; t < 7; t++) { px(X, Y, mix(B, K, 0.55)); X += r() < 0.5 ? 1 : 0; Y += 1; } }
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter; t.anisotropy = 4; return t;
  }
  // 岩肌（左半分）と上面（右半分）を 1 枚に並べた質感。地形の区画を 1 回の描画命令で描くため
  // 上段＝岩肌 4 通り、下段＝上面 4 通り（128×64）
  stoneAtlas(th) {
    const N = 32, c = document.createElement('canvas'); c.width = N * 4; c.height = N * 2; const x = c.getContext('2d');
    for (let v = 0; v < 4; v++) { x.drawImage(this.stoneTexture(th, 'side', v).image, v * N, 0); x.drawImage(this.stoneTexture(th, 'top', v).image, v * N, N); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter; t.anisotropy = 4; return t;
  }
  buildTerrain(g) {
    const def = g.def, th = this.th, W = def.W, H = def.H;
    // 箱の奥行き: 手前 +0.9 〜 奥 −1.7（キャラクターは z=0 の上を歩く）
    const solids = [], tops = [], plats = [], ladders = [];
    const skip = new Set();
    for (const d of def.deco) if (d.type === 'grave') for (let k = 0; k < (d.h || 1); k++) skip.add((d.y + k) * W + d.x);
    const secRect = (sc) => [Math.min(sc.x0, sc.wallX), Math.max(sc.x1, sc.wallX + 1)];
    for (const sc of def.secrets || []) { const [lo, hi] = secRect(sc); for (let y = sc.y; y < sc.y + 2; y++) for (let x = lo; x < hi; x++) skip.add(y * W + x); } // 隠し部屋は別の箱で描き、開いたら消す
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const t = def.tiles[y * W + x];
      if (t === TT.SOLID && !skip.has(y * W + x)) {
        const up = y + 1 < H ? def.tiles[(y + 1) * W + x] : 0;
        // 四方を固い地形に囲まれ、手前からしか見えない内側は浅い箱でよい（描画量を減らす）
        (up === TT.SOLID ? solids : tops).push([x, y]);
      } else if (t === TT.PLAT) plats.push([x, y]);
      else if (t === TT.LADDER) ladders.push([x, y]);
    }
    const inst = (geo, mat, list) => {
      const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
      const o = new THREE.Object3D();
      list.forEach(([x, y], i) => { o.position.set(x, y, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
      m.count = list.length; m.receiveShadow = true; m.castShadow = true; m.frustumCulled = false;
      this.stageGroup.add(m); return m;
    };
    // 固い地形は 24 列ずつの区画にまとめ、見える面（手前・空いた側の横・上・下）だけを作る。
    // 区画ごとに画面の外なら描かない（背面や隣と接した面は最初から作らない）。質感は 1 枚にまとめ、下面は頂点の色で暗くする（区画 1 つ = 描画命令 1 回）
    const solidAt = (x, y) => x < 0 || x >= W || y < 0 ? true : y >= H ? false : def.tiles[y * W + x] === TT.SOLID && !skip.has(y * W + x);
    const Z0 = -1.7, Z1 = 0.9, CW = 24, terrMat = new THREE.MeshStandardMaterial({ map: this.stoneAtlas(th), vertexColors: true, roughness: 0.95 });
    for (let c0 = 0; c0 < W; c0 += CW) {
      const P = [], Nn = [], U = [], C = [];
      const eu = 0.5 / 128, ev = 0.5 / 64; // 半ドット内側から取り、隣の模様の色がにじまないように
      let hv = 0, flip = false, tint = 1, deep = 1;
      // m: 0＝横・手前（岩肌）、1＝上面、2＝下面（岩肌を暗く）。模様の種類・左右反転・明るさの揺らぎはマスごとに決まる（深い所ほど少し暗い）
      const quad = (m, p, n, uv) => { const u0 = hv * 0.25, v0 = m === 1 ? 0 : 0.5, sh = (m === 2 ? 0.42 : 1) * tint * (m === 1 ? 1 : deep); for (const k of [0, 1, 2, 0, 2, 3]) { P.push(...p[k]); Nn.push(...n); const uu = flip ? 1 - uv[k][0] : uv[k][0]; U.push(u0 + eu + uu * (0.25 - 2 * eu), v0 + ev + uv[k][1] * (0.5 - 2 * ev)); C.push(sh, sh, sh * (0.97 + 0.03 * tint)); } };
      for (const list of [solids, tops]) for (const [x, y] of list) {
        if (x < c0 || x >= c0 + CW) continue;
        const h = ((x * 73856093) ^ (y * 19349663)) >>> 0; hv = h & 3; flip = !!(h & 4); tint = 0.9 + ((h >> 3) & 7) / 7 * 0.16;
        let d = 0; while (d < 5 && solidAt(x, y + d + 1)) d++; deep = 1 - d * 0.06;
        quad(0, [[x, y, Z1], [x + 1, y, Z1], [x + 1, y + 1, Z1], [x, y + 1, Z1]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
        if (!solidAt(x, y + 1)) quad(1, [[x, y + 1, Z1], [x + 1, y + 1, Z1], [x + 1, y + 1, Z0], [x, y + 1, Z0]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
        if (!solidAt(x, y - 1)) quad(2, [[x, y, Z0], [x + 1, y, Z0], [x + 1, y, Z1], [x, y, Z1]], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
        if (!solidAt(x - 1, y)) quad(0, [[x, y, Z0], [x, y, Z1], [x, y + 1, Z1], [x, y + 1, Z0]], [-1, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
        if (!solidAt(x + 1, y)) quad(0, [[x + 1, y, Z1], [x + 1, y, Z0], [x + 1, y + 1, Z0], [x + 1, y + 1, Z1]], [1, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      }
      if (!P.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, terrMat); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.terrainChunk = true; mesh.userData.dynamic = true; /* 区画ごとに画面外を省くので、まとめ処理（mergeStatic）に入れない */
      this.stageGroup.add(mesh);
    }
    const plat = new THREE.BoxGeometry(1, 0.3, 1.8); plat.translate(0.5, 0.85, -0.3);
    inst(plat, new THREE.MeshStandardMaterial({ color: th.plat, roughness: 0.85 }), plats);
    // はしご（キャラクターの少し奥）
    const lg = new THREE.Group();
    const rail = new THREE.BoxGeometry(0.1, 1, 0.1), rung = new THREE.BoxGeometry(0.72, 0.07, 0.07);
    const wood = MAT.wood;
    const rails = new THREE.InstancedMesh(rail, wood, ladders.length * 2 || 1), rungs = new THREE.InstancedMesh(rung, wood, ladders.length * 2 || 1);
    const o = new THREE.Object3D();
    ladders.forEach(([x, y], i) => {
      for (const k of [0, 1]) { o.position.set(x + 0.2 + k * 0.6, y + 0.5, -0.3); o.updateMatrix(); rails.setMatrixAt(i * 2 + k, o.matrix); o.position.set(x + 0.5, y + 0.25 + k * 0.5, -0.3); o.updateMatrix(); rungs.setMatrixAt(i * 2 + k, o.matrix); }
    });
    rails.count = rungs.count = ladders.length * 2; rails.castShadow = rungs.castShadow = true; rails.frustumCulled = rungs.frustumCulled = false;
    lg.add(rails, rungs); this.stageGroup.add(lg);
    // 隠し部屋: 奥の暗い壁（いつもある）と、部屋をふさぐ岩の箱（ひびの入った壁の列だけ前面に割れ目の板）。開いたら箱を隠す
    this.secretMeshes = [];
    for (const sc of def.secrets || []) {
      const [lo, hi] = secRect(sc), w = hi - lo;
      const back = new THREE.Mesh(new THREE.PlaneGeometry(w, 2), new THREE.MeshStandardMaterial({ color: '#120c1c', roughness: 1 })); back.position.set(lo + w / 2, sc.y + 1, Z0 + 0.02); this.stageGroup.add(back);
      const tex = this.stoneTexture(th, 'side', 1); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(w, 2);
      const grp = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(w, 2, Z1 - Z0), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 })); box.position.set(lo + w / 2, sc.y + 1, (Z0 + Z1) / 2); box.castShadow = box.receiveShadow = true; box.userData.dynamic = true;
      const cc = document.createElement('canvas'); cc.width = 16; cc.height = 32; const cx = cc.getContext('2d');
      cx.fillStyle = 'rgba(8,6,12,0.9)'; for (const [x0, y0, x1, y1] of [[8, 0, 6, 9], [6, 9, 10, 16], [10, 16, 5, 24], [5, 24, 9, 32], [6, 9, 2, 13], [10, 16, 14, 19]]) { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let k = 0; k <= n; k++) cx.fillRect(Math.round(x0 + (x1 - x0) * k / n), Math.round(y0 + (y1 - y0) * k / n), 1, 1); }
      const ct = new THREE.CanvasTexture(cc); ct.magFilter = THREE.NearestFilter; ct.colorSpace = THREE.SRGBColorSpace;
      const crack = new THREE.Mesh(new THREE.PlaneGeometry(1, 2), new THREE.MeshBasicMaterial({ map: ct, transparent: true })); crack.position.set(sc.wallX + 0.5, sc.y + 1, Z1 + 0.01); crack.userData.dynamic = true;
      grp.add(box, crack); this.stageGroup.add(grp); this.secretMeshes.push(grp);
    }
    // 水と溶岩（光る面。溶岩は自分で光るので照明を足さない）
    this.liquids = [];
    for (const d of def.deco) {
      if (d.type !== 'lava' && d.type !== 'water') continue;
      const lava = d.type === 'lava', surf = lava ? d.y : 2;
      const mat = lava ? new THREE.MeshStandardMaterial({ color: 0x7a1004, emissive: 0xff5a1a, emissiveIntensity: 1.6, roughness: 0.6 })
        : new THREE.MeshStandardMaterial({ color: 0x1a5a70, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.85, envMap: this.env });
      const geo = new THREE.BoxGeometry(d.w, surf + 1, 2.6, Math.max(1, d.w * 2), 1, 4); geo.translate(d.w / 2, (surf + 1) / 2 - 1, -0.4);
      const m = new THREE.Mesh(geo, mat); m.position.x = d.x; m.receiveShadow = !lava; this.stageGroup.add(m);
      this.liquids.push({ m, lava, base: geo.attributes.position.array.slice(), surf, x0: d.x, mat });
      if (lava) for (let x = d.x + 2; x < d.x + d.w; x += 6) this.lightAnchors.push({ x, y: surf + 1.2, z: 1, color: 0xff6a20, i: 6, d: 7 });
    }
    // 炎の柱の口
    for (const j of def.jets) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.45, 0.2, 10), MAT.blackIron); m.position.set(j.x + 0.5, j.y + 0.05, 0); this.stageGroup.add(m); }
  }
  buildBackdrop(g) {
    const def = g.def, th = this.th, W = def.W, H = def.H;
    // 空: 大きな球の内側にグラデーション
    const sky = new THREE.Mesh(new THREE.SphereGeometry(160, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { c0: { value: new THREE.Color(th.sky[0]) }, c1: { value: new THREE.Color(th.sky[1]) }, c2: { value: new THREE.Color(th.sky[2]) } },
      vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 c0,c1,c2; varying vec3 vp; void main(){ float y = vp.y; vec3 c = y > 0.1 ? mix(c1, c0, smoothstep(0.1, 0.7, y)) : mix(c2, c1, smoothstep(-0.2, 0.1, y)); gl_FragColor = vec4(c,1.0); }',
    }));
    sky.renderOrder = -10; this.sky = sky;
    this.stageGroup.add(sky);
    // 箱庭の奥の幕（空のグラデーション）。VR では窓の中にだけ見える
    { const c = document.createElement('canvas'); c.width = 8; c.height = 256; const x = c.getContext('2d'); const gr = x.createLinearGradient(0, 0, 0, 256); th.sky.forEach((col, i) => gr.addColorStop(i / (th.sky.length - 1), col)); x.fillStyle = gr; x.fillRect(0, 0, 8, 256);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      this.backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, fog: false, depthWrite: false })); this.backdrop.renderOrder = -8; this.stageGroup.add(this.backdrop); }
    if (th.moon) {
      const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
      const gr = x.createRadialGradient(128, 128, 30, 128, 128, 128); gr.addColorStop(0, th.moon); gr.addColorStop(0.45, th.moon); gr.addColorStop(0.47, 'rgba(200,220,255,0.35)'); gr.addColorStop(1, 'rgba(200,220,255,0)');
      x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
      x.fillStyle = 'rgba(120,130,170,0.35)'; for (const [a, b, rr] of [[150, 110, 14], [100, 140, 10], [130, 160, 7]]) { x.beginPath(); x.arc(a, b, rr, 0, TAU); x.fill(); }
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const moon = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
      moon.position.set(0, 30, -120); moon.renderOrder = -9; this.moonMesh = moon; this.stageGroup.add(moon);
    } else this.moonMesh = null;
    // 遠景（丘と魔城の影）: 奥 z=−48 に押し出した板
    const r = rng(def.id * 131 + 7);
    const farShape = new THREE.Shape(); const span = W + 120;
    farShape.moveTo(-60, -10);
    for (let i = 0; i <= 60; i++) farShape.lineTo(-60 + (i / 60) * span, (def.vertical ? 0 : 6) + Math.sin(i * 0.9 + def.id) * 3 + (i % 7 === 3 ? 3 : 0));
    farShape.lineTo(W + 60, -10); farShape.closePath();
    const farMat = new THREE.MeshBasicMaterial({ color: th.far, fog: true });
    const far = new THREE.Mesh(new THREE.ShapeGeometry(farShape), farMat); far.position.z = -48; this.stageGroup.add(far);
    if (!def.vertical && def.theme !== 'cave') {
      const castle = new THREE.Group();
      for (const [dx, w, h] of [[-5, 2.4, 10], [-2, 2, 14], [0, 3, 18], [2.6, 2, 12], [5, 2.4, 9]]) {
        const t = new THREE.Mesh(new THREE.BoxGeometry(w, h, 2), farMat); t.position.set(dx, h / 2 + 6, 0); castle.add(t);
        const sp = new THREE.Mesh(new THREE.ConeGeometry(w * 0.7, 4, 4), farMat); sp.position.set(dx, h + 8, 0); castle.add(sp);
      }
      castle.position.set(W * 0.75, 0, -60); this.stageGroup.add(castle);
    }
    // 中景（奥行き z=−14〜−22）: 枯れ木・十字架・家・石筍・柱など
    const midMat = new THREE.MeshStandardMaterial({ color: th.mid, roughness: 1 });
    const n = Math.floor((def.vertical ? H : W) / 5);
    for (let i = 0; i < n; i++) {
      const z = -14 - r() * 8;
      const x = def.vertical ? 2 + r() * (W - 4) : i * 5 + r() * 4, y = def.vertical ? i * 5 : (th.groundY ?? 3) - 0.5;
      const o = this.midProp(def.theme, midMat, r);
      if (o) { o.position.set(x, y, z); this.stageGroup.add(o); }
    }
  }
  midProp(theme, mat, r) {
    const g = new THREE.Group();
    if (theme === 'graveyard') {
      if (r() < 0.5) g.add(this.deadTree(mat, 3 + r() * 3, r));
      else { const c = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.4, 0.25), mat); c.position.y = 0.7; g.add(c); const b = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.22, 0.25), mat); b.position.y = 1.0; g.add(b); }
    } else if (theme === 'village') {
      const w = 3 + r() * 3, h = 3 + r() * 3; const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 3), mat); b.position.y = h / 2; g.add(b);
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, w * 0.75, 2, 4, 1), mat); roof.rotation.y = Math.PI / 4; roof.position.y = h + 1; roof.scale.z = 0.6; g.add(roof);
      if (r() < 0.6) { const win = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.7), new THREE.MeshBasicMaterial({ color: 0xffb060 })); win.position.set(0, h * 0.55, 1.51); g.add(win); }
    } else if (theme === 'cave') {
      const h = 2 + r() * 5; const s = new THREE.Mesh(new THREE.ConeGeometry(0.8 + r(), h, 6), mat); s.position.y = h / 2; g.add(s);
      const s2 = new THREE.Mesh(new THREE.ConeGeometry(0.6 + r() * 0.6, h * 0.8, 6), mat); s2.rotation.x = Math.PI; s2.position.y = 17 - h * 0.4; g.add(s2);
      if (r() < 0.4) { const cr = new THREE.Mesh(new THREE.OctahedronGeometry(0.3), new THREE.MeshBasicMaterial({ color: 0x6ad8ff })); cr.position.set(0.8, 0.4, 0.5); g.add(cr); }
    } else if (theme === 'tower') {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 5, 8), mat); p.position.y = 2.5; g.add(p);
      const win = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.8), new THREE.MeshBasicMaterial({ color: 0x3a4a90 })); win.position.set(2.5, 2.6, 0); g.add(win);
    } else if (theme === 'fortress') {
      const w = 3 + r() * 3, h = 4 + r() * 4; const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 3), mat); b.position.y = h / 2; g.add(b);
      for (let k = 0; k < w - 0.5; k += 1.2) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 3), mat); m.position.set(-w / 2 + 0.3 + k, h + 0.3, 0); g.add(m); }
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.6), new THREE.MeshBasicMaterial({ color: 0xff8030 })); f.position.set(0, h * 0.5, 1.51); g.add(f);
    } else if (theme === 'citadel') {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 14, 10), mat); p.position.y = 7; g.add(p);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.4, 2.4), MAT.gold); cap.position.y = 14; g.add(cap);
    } else return null;
    return g;
  }
  deadTree(mat, h, r) {
    const g = new THREE.Group();
    const br = (parent, len, rad, depth) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.6, rad, len, 5), mat); m.position.y = len / 2; parent.add(m);
      if (depth <= 0) return;
      const n = 2 + (r() < 0.4 ? 1 : 0);
      for (let i = 0; i < n; i++) { const p = new THREE.Object3D(); p.position.y = len * (0.7 + r() * 0.3); p.rotation.z = (r() - 0.5) * 1.8; p.rotation.y = r() * TAU; parent.add(p); br(p, len * (0.55 + r() * 0.2), rad * 0.55, depth - 1); }
    };
    br(g, h * 0.45, h * 0.06, 3);
    return g;
  }
  // 区画の目印（2D と同じドット絵の板）を地形の奥に立てる。月明かりの縁・陰・素材は板に描いてあるので光を当てない
  buildLandmarks(g) {
    this.lm3 = [];
    const list = LANDMARKS[g.def.id]; if (!list) return;
    const { PX, BX, BY0, BY1 } = LM_BOARD;
    for (const m of list) {
      const b = landmarkBoard(g.def, m, this.time || 0); if (!b) continue;
      const tex = new THREE.CanvasTexture(b.cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
      const w = BX * 2, h = BY1 - BY0, y = m.y != null ? m.y : groundY(g.def, m.x);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.35, depthWrite: true }));
      mesh.position.set(m.x, y + BY0 + h / 2, -4.2); mesh.userData.dynamic = true; mesh.renderOrder = -2;
      this.stageGroup.add(mesh); this.lm3.push({ m, b, tex, mesh });
    }
    void PX;
  }
  // 遠景の動き（2D の farMotion と同じ題材）: 点の集まり 1 つを毎フレーム動かす。カメラの高さに少し遅れて付いてくる
  buildFarMotion(g) {
    const theme = g.def.theme, W = g.def.W, H = (a, b = 0) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const N = { graveyard: 9, village: 30, cave: 40, tower: 1, fortress: 22, citadel: 84 }[theme] || 0;
    this.farFx = null; if (!N) return;
    if (!this._glowTex) { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32); this._glowTex = new THREE.CanvasTexture(c); this._glowTex.userData.shared = true; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(N * 4), 4));
    const smoke = theme === 'village';
    const mat = new THREE.PointsMaterial({ size: { graveyard: 3.2, village: 7, cave: 2.2, tower: 9, fortress: 3.6, citadel: 3.4 }[theme], map: this._glowTex, transparent: true, depthWrite: false, vertexColors: true, blending: smoke ? THREE.NormalBlending : THREE.AdditiveBlending, fog: false });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.userData.dynamic = true; pts.renderOrder = -5;
    const grp = new THREE.Group(); grp.add(pts); this.stageGroup.add(grp);
    const fx = this.farFx = { theme, N, pts, grp, H, W, z: -34, extra: null };
    if (theme === 'tower') { // 灯台の光: 回る光の帯（奥と手前を回るので横に伸び縮み）
      const beam = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, -0.06, 0, 1, 0.06, 0, 0, 0, 0, -1, 0.06, 0, -1, -0.06, 0], 3)), new THREE.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      beam.scale.set(40, 40, 1); grp.add(beam); fx.extra = beam;
    } else if (theme === 'fortress') { // 火山の赤い照り返し
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this._glowTex, color: 0xff6a28, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); glow.scale.set(26, 26, 1); grp.add(glow); fx.extra = glow;
    }
  }
  updateFarMotion(cx, cy) {
    const fx = this.farFx; if (!fx) return;
    const t = this.time, H = fx.H, P = fx.pts.geometry.attributes.position, C = fx.pts.geometry.attributes.color, p = P.array, c = C.array, z = fx.z;
    fx.grp.position.set(0, cy * 0.75, 0); // 高さはほぼカメラに付いてくる
    const span = 70, ox = -span / 2; // 群の幅（カメラの周り）
    const wx = (x) => cx + ((((x - ox) - cx * 0.12) % span) + span) % span - span / 2; // 横は 2D と同じく視差つきで回り込む
    const set = (i, x, y, zz, r, g, b, a) => { p[i * 3] = wx(x); p[i * 3 + 1] = y; p[i * 3 + 2] = zz; c[i * 4] = r; c[i * 4 + 1] = g; c[i * 4 + 2] = b; c[i * 4 + 3] = Math.max(0, a); };
    switch (fx.theme) {
      case 'graveyard': for (let i = 0; i < fx.N; i++) { const a = 0.55 + 0.4 * Math.sin(t * 2 + i * 1.7); set(i, ox + span * H(i, 31) + Math.sin(t * 0.3 + i) * 2, -1 + 2 * H(i, 32) + Math.sin(t * 1.1 + i * 2) * 0.5, z + H(i, 33) * 8, 0.5, 1, 0.7, a); } break;
      case 'village': for (let i = 0; i < fx.N; i++) { const ch = i % 5, k = (i / 5) | 0, q = (t * 0.12 + k / 6 + H(ch, 43)) % 1; set(i, ox + span * (0.1 + 0.2 * ch + 0.05 * H(ch, 41)) + Math.sin(q * 4 + ch) * 0.8 + q * 3, 4 + q * 10, z, 0.62, 0.6, 0.7, 0.5 * (1 - q)); } break;
      case 'cave': for (let i = 0; i < fx.N; i++) {
        if (i < 24) { const w = i % 2, k = (i / 2) | 0, q = (t * 0.6 + k / 12) % 1; set(i, ox + span * (0.3 + 0.4 * w) + (k % 2) * 0.3, 10 - q * 14, z, 0.75, 0.9, 1, 0.55); } // 滝
        else if (i < 30) { const w = i % 2, k = i - 24, q = (t * 0.8 + k / 6) % 1; set(i, ox + span * (0.3 + 0.4 * w) + (q - 0.5) * 3, -4 + q * 1.2, z, 0.8, 0.9, 1, 0.3 * (1 - q)); } // しぶき
        else { const tw = Math.max(0, Math.sin(t * 1.3 + i * 2.1)) ** 6; set(i, ox + span * H(i, 51), 2 + 8 * H(i, 52), z + 2, 0.6, 0.95, 1, tw); } } break;
      case 'tower': { const a = t * 0.7, x = ox + span * 0.6, y = 8; set(0, x, y, z - 10, 1, 0.94, 0.75, 0.6 + 0.4 * Math.abs(Math.sin(a))); fx.extra.position.set(wx(x), y, z - 10.5); fx.extra.scale.x = 40 * Math.cos(a); fx.extra.material.opacity = 0.05 + 0.08 * Math.abs(Math.cos(a)); break; }
      case 'fortress': { const x = ox + span * 0.45, y = -1, pp = 0.5 + 0.5 * Math.sin(t * 0.9); fx.extra.position.set(wx(x), y, z - 12); fx.extra.material.opacity = 0.45 + 0.3 * pp;
        const cyc = 6, k = Math.floor(t / cyc), q = t / cyc - k; // 6 秒ごとに噴火
        for (let i = 0; i < fx.N; i++) { if (q > 0.33) { set(i, 0, 0, 0, 0, 0, 0, 0); continue; } const s2 = q / 0.33, vx = (H(k, i) - 0.5) * 8, vy = 10 + H(i, k) * 8; set(i, x + vx * s2 * 2, y + vy * s2 * 1.6 - 18 * s2 * s2, z - 11, 1, (150 + 80 * (1 - s2)) / 255, 0.25, 1 - s2); } break; }
      case 'citadel': { const x = ox + span * 0.5, y = 9; for (let i = 0; i < fx.N; i++) { const arm = i % 3, k = (i / 3) | 0, q = k / 28, a = t * 0.15 + arm * Math.PI * 2 / 3 + q * 4, rr = q * 9; set(i, x + Math.cos(a) * rr * 1.6, y + Math.sin(a) * rr * 0.5, z - 12, 0.75, 0.45, 1, 0.85 * (1 - q) + (k === 0 ? 0.5 : 0)); } break; }
    }
    P.needsUpdate = true; C.needsUpdate = true;
  }
  // 目印の動く部分（風車・振り子・炎など）: 画面の近くの板だけ 1/15 秒ごとに描き直す
  updateLandmarks(cx) {
    if (!this.lm3 || !this.app.g) return;
    for (const L of this.lm3) {
      if (Math.abs(L.m.x - cx) > 30) continue;
      landmarkBoard(this.app.g.def, L.m, this.time);
      if (L.b.fresh) { L.b.fresh = false; L.tex.needsUpdate = true; }
    }
  }
  buildDeco(g) {
    const def = g.def, r = rng(def.id * 17);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8a8698, roughness: 0.9, envMap: this.env, envMapIntensity: 0.3 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x241e2a, roughness: 1 });
    this.gate = null;
    for (const d of def.deco) {
      const o = new THREE.Group(); o.position.set(d.x, d.y, 0);
      switch (d.type) {
        case 'grave': {
          const h = d.h || 1;
          if (d.v === 0) { const s = new THREE.Shape(); s.moveTo(0.08, 0); s.lineTo(0.08, h * 0.75); s.absarc(0.5, h * 0.75, 0.42, Math.PI, 0, true); s.lineTo(0.92, 0); s.closePath(); const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }), stoneMat); m.position.z = -0.15; o.add(m); }
          else if (d.v === 1) { const a = new THREE.Mesh(new THREE.BoxGeometry(0.2, h + 0.35, 0.22), stoneMat); a.position.set(0.5, (h + 0.35) / 2, 0); const b = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 0.22), stoneMat); b.position.set(0.5, h * 0.8, 0); o.add(a, b); const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 0.5), stoneMat); base.position.set(0.5, 0.12, 0); o.add(base); }
          else { const m = new THREE.Mesh(new THREE.BoxGeometry(0.85, h + 0.1, 0.35), stoneMat); m.position.set(0.5, (h + 0.1) / 2, 0); m.rotation.z = 0.06; o.add(m); }
          break;
        }
        case 'tree': { const t = this.deadTree(dark, 4 * (d.s || 1), rng(d.x * 31 + 5)); t.position.set(0, 0, -1.4); o.add(t); break; }
        case 'fence': for (let x = 0; x < d.w; x += 0.5) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.2, 5), MAT.blackIron); p.position.set(x, 0.6, -1.2); o.add(p); const tip = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 4), MAT.blackIron); tip.position.set(x, 1.3, -1.2); o.add(tip); } { const bar = new THREE.Mesh(new THREE.BoxGeometry(d.w, 0.06, 0.06), MAT.blackIron); bar.position.set(d.w / 2, 0.85, -1.2); o.add(bar); } break;
        case 'crypt': { const m = new THREE.Mesh(new THREE.BoxGeometry(d.w + 0.4, 0.3, 2.9), stoneMat); m.position.set(d.w / 2, d.h + 0.1, -0.4); o.add(m); const cr = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.1, 0.15), stoneMat); cr.position.set(d.w / 2, d.h + 0.8, -0.6); o.add(cr); const crb = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.15), stoneMat); crb.position.set(d.w / 2, d.h + 1.0, -0.6); o.add(crb); break; }
        case 'house': {
          const back = new THREE.Mesh(new THREE.BoxGeometry(d.w, d.h, 0.3), new THREE.MeshStandardMaterial({ color: 0x3a2e34, roughness: 0.95 })); back.position.set(d.w / 2, d.h / 2, -1.8); o.add(back);
          const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, d.w * 0.72, 2.4, 4, 1), new THREE.MeshStandardMaterial({ color: 0x20141a, roughness: 1 })); roof.rotation.y = Math.PI / 4; roof.scale.z = 0.5; roof.position.set(d.w / 2, d.h + 1.2, -1.2); o.add(roof);
          for (let i = 1; i < d.w - 1; i += 3) { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.0), new THREE.MeshBasicMaterial({ color: 0xffb060 })); w.position.set(i + 0.4, 1.7, -1.64); o.add(w); }
          break;
        }
        case 'catacomb': {
          const back = new THREE.Mesh(new THREE.BoxGeometry(d.w, d.h, 0.3), new THREE.MeshStandardMaterial({ color: 0x1c1620, roughness: 1 })); back.position.set(d.w / 2, d.h / 2, -1.6); o.add(back);
          for (let x = 1; x < d.w; x += 3) { const sk = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), MAT.bone); sk.position.set(x + 0.6, 1.75, -1.4); o.add(sk); }
          for (let x = 2; x < d.w; x += 9) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), MAT.ember); f.position.set(x, 3.3, -1.3); o.add(f); this.lightAnchors.push({ x: d.x + x, y: d.y + 3.3, z: -0.8, color: 0xff9a40, i: 2.5, d: 5 }); }
          break;
        }
        case 'gate': {
          const posts = [-0.35, 1.35].map((x) => { const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6, 2.8), stoneMat); p.position.set(x, 3, -0.4); return p; });
          o.add(...posts); const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.6, 2.8), stoneMat); lintel.position.set(0.5, 5.9, -0.4); o.add(lintel);
          const bars = new THREE.Group(); for (let x = -0.05; x < 1.1; x += 0.28) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.08, 5.6, 0.08), MAT.blackIron); b.position.set(x, 2.8, 0.6); bars.add(b); } for (let y = 0.5; y < 5.6; y += 0.9) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.08), MAT.blackIron); b.position.set(0.5, y, 0.6); bars.add(b); }
          o.add(bars); this.gate = bars; this.gateK = 0;
          break;
        }
        case 'stalactites': for (let x = 0; x < d.w; x += 1.3) { const h = 0.5 + r() * 1.2; const c = new THREE.Mesh(new THREE.ConeGeometry(0.3, h, 6), dark); c.rotation.x = Math.PI; c.position.set(x, -h / 2, -0.4 + (r() - 0.5)); o.add(c); } break;
        case 'battlement': case 'pillars': {
          for (let x = 0; x < d.w; x += 6) {
            if (d.type === 'battlement') { const w = new THREE.Mesh(new THREE.BoxGeometry(4, 6, 0.6), new THREE.MeshStandardMaterial({ color: 0x3a1410, roughness: 1 })); w.position.set(x + 2, 3, -2.2); o.add(w); }
            else { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 12, 10), new THREE.MeshStandardMaterial({ color: 0x2a1a3a, roughness: 0.8, envMap: this.env, envMapIntensity: 0.4 })); p.position.set(x + 1.6, 6, -2.4); o.add(p); }
          }
          break;
        }
        case 'well': { const ring = new THREE.Mesh(new THREE.TorusGeometry(d.w / 2 + 0.2, 0.2, 6, 16, Math.PI), stoneMat); ring.rotation.x = -Math.PI / 2; ring.position.set(d.w / 2, 0.1, -0.4); o.add(ring); break; }
        case 'rubble': for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45 + r() * 0.2), stoneMat); s.position.set(0.5 + (i % 3), 0.4 + Math.floor(i / 3) * 0.9, -0.3); o.add(s); } break;
        default: continue;
      }
      o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      this.stageGroup.add(o);
    }
    // 移動床
    this.moverMeshes = g.movers.map((m) => { if (m.bell) { const pts = [[0.02, 0], [0.22, 0], [0.44, -0.3], [0.48, -0.75], [0.62, -1.24], [0.7, -1.3], [0.02, -1.3]].map(([x, y]) => new THREE.Vector2(x, y)); const mm = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), new THREE.MeshStandardMaterial({ color: 0xa8843c, metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide })); mm.geometry.translate(m.w / 2, 0, 0); mm.castShadow = true; mm.userData.bell = true; this.stageGroup.add(mm); return mm; } // 落ちる鐘
      const mm = new THREE.Mesh(new THREE.BoxGeometry(m.w, 0.45, 1.6), new THREE.MeshStandardMaterial({ color: m.sink ? 0x4a3828 : m.crumble ? 0x8a8496 : m.blink ? 0x7a5ad0 : this.th.plat, roughness: m.crumble ? 1 : 0.8, emissive: m.blink ? 0x2a1460 : 0x000000 })); mm.geometry.translate(m.w / 2, -0.225, -0.2); mm.castShadow = mm.receiveShadow = true; this.stageGroup.add(mm);
      if (m.swing) { mm.userData.ropes = [0.2, m.w - 0.2].map((x) => { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6), new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 1 })); r.userData.x = x; return r; }); } // 吊り足場の縄（板と同じ親に後から付ける。地形の結合で外されないように）
      return mm; });
    // 炎の柱（光る円柱）
    this.ambWalls = (g.ambushes || []).map((a) => [a.x0, a.x1].map((x) => { // 待ち伏せの霧の壁（縦長の加算の板 2 枚を十字に）
      const grp = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ map: this.ambTex || (this.ambTex = ambushTex()), color: 0xb070ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      for (const r of [0, Math.PI / 2]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 9), mat); m.position.y = 4.5; m.rotation.y = r; m.userData.dynamic = true; grp.add(m); }
      grp.position.set(x, a.y, 0); grp.visible = false; grp.userData.dynamic = true; grp.userData.mat = mat; this.stageGroup.add(grp); return grp;
    }));
    this.jetMeshes = g.jets.map((j) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, j.h, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })); m.geometry.translate(0, j.h / 2, 0); m.position.set(j.x + 0.5, j.y, 0); this.stageGroup.add(m); return m; });
  }
  titleScene() {
    // タイトル画面: 第 1 ステージの景色をゆっくり流す
    this.titleMode = true;
  }

  // ---------------------------------------------------------------- 毎フレーム
  render(g, alpha, dt) {
    this.time += dt;
    const t = this.time;
    if (!g) { this.renderTitle(dt); return; }
    if (!this.def || this.def !== g.def) this.setStage(g);
    const L = (o) => [o.px + (o.x - o.px) * alpha, o.py + (o.y - o.py) * alpha];
    // 移動床・炎・液体
    g.movers.forEach((m, i) => { const mm = this.moverMeshes[i]; if (!mm) return; mm.visible = m.st !== 'gone' && !(m.blink && (m.off || (m.warn && Math.sin(performance.now() * 0.04) < 0))); const sh = m.st === 'shake' && !m.bell ? Math.sin(performance.now() * 0.07) * 0.05 : 0; if (m.bell) mm.rotation.z = m.st === 'shake' ? Math.sin(performance.now() * 0.04) * 0.15 : 0; mm.position.set(m.pcx + (m.cx - m.pcx) * alpha + sh, m.pcy + (m.cy - m.pcy) * alpha, 0); if (m.crumble) { mm.rotation.z = m.st === 'fall' ? -m.t * 0.6 : 0; mm.scale.setScalar(m.back > 0 ? 1 - m.back : 1); }
      if (mm.userData.ropes) { const px = m.x + m.w / 2, py = m.y + m.swing.len; for (const r of mm.userData.ropes) { if (r.parent !== mm.parent && mm.parent) mm.parent.add(r); const ax = mm.position.x + r.userData.x, ay = mm.position.y, dx = px - ax, dy = py - ay, L = Math.hypot(dx, dy); r.position.set((ax + px) / 2, (ay + py) / 2, -0.2); r.scale.set(1, L, 1); r.rotation.set(0, 0, -Math.atan2(dx, dy)); } } });
    (this.ambWalls || []).forEach((pair, i) => { const a = g.ambushes && g.ambushes[i], on = !!(a && g.amb === a); for (const w of pair) { w.visible = on; if (on) { const grow = a.st === 'warn' && a.wave === 0 ? Math.min(1, a.t / 0.5) : 1; w.scale.y = Math.max(0.01, grow); w.position.y = a.y; w.userData.mat.map.offset.y = -t * 0.35; w.userData.mat.opacity = 0.65 + Math.sin(t * 5 + i) * 0.15; } } });
    g.jets.forEach((j, i) => { const m = this.jetMeshes[i]; if (!m) return; m.visible = j.on || j.warn; m.scale.set(j.on ? 1 + Math.sin(t * 30) * 0.1 : 0.3, j.on ? 1 : 0.15, j.on ? 1 + Math.cos(t * 27) * 0.1 : 0.3); m.material.opacity = j.on ? 0.85 : 0.5; });
    for (const lq of this.liquids) {
      const p = lq.m.geometry.attributes.position, b = lq.base;
      const td = lq.lava && g.tides ? g.tides.find((q) => q.x0 === lq.x0) : null, rise = td ? Math.max(0, td.level - lq.surf) : 0; // 満ち引きする溶岩は上面ごと持ち上げる
      if (td) lq.mat.emissiveIntensity = 1.6 + (td.warn ? 0.8 + 0.6 * Math.sin(t * 14) : td.rising ? 1.0 : 0);
      for (let i = 0; i < p.count; i++) { const y0 = b[i * 3 + 1]; if (y0 > lq.surf - 1.01 - 1e-3 + 0.99) p.array[i * 3 + 1] = y0 + rise + Math.sin(b[i * 3] * 2.4 + t * (lq.lava ? 2 : 3)) * (td && td.warn ? 0.14 : 0.05); }
      p.needsUpdate = true;
    }
    if (this.gate) { this.gateK += ((g.lockCam ? 1 : 0) - this.gateK) * 0.1; this.gate.position.y = (1 - this.gateK) * 5.4; }
    // 騎士
    const p = g.player, [px, py] = L(p);
    this.knight.position.set(px, py, 0);
    // 向きの切り替えは 1 フレームで裏返さず、手前（カメラ側）を通って約 0.1 秒で回る（右 −0.45 ⇄ 左 −π+0.45 の間に正面 −π/2 がある）
    { let want = p.state === 'climb' ? Math.PI / 2 : p.face > 0 ? -0.45 : -Math.PI + 0.45;
      if (this.kyaw != null) want += Math.round((this.kyaw - want) / (2 * Math.PI)) * 2 * Math.PI; // いちばん近い回り方（梯子へは背中側から）
      if (this.kyaw == null || p.state === 'dead') this.kyaw = want; else this.kyaw += (want - this.kyaw) * (1 - Math.exp(-Math.min(0.05, dt || 1 / 60) * 30));
      this.knight.rotation.y = this.kyaw; }
    { const tr = this.app.pose; this.kp = (tr && tr.kp ? tr.pose(alpha) : null) || smoothPose(this.kp, knightPose(p, t), dt || 1 / 60, p); } // 2D と同じ描く前の補間（app が 1 歩ごとに進める PoseTrack。切り替わりで関節が飛ばない）
    poseKnight(this.knight, p, t, g.weapon, this.kp);
    { const sy = knightStretch(p), sx = 1 / Math.sqrt(sy); this.knight.scale.set(sx, sy, sx); } // 踏み切りで伸び、着地でつぶれる
    if (p.armor) this.capeFollow(g, p, px, py, dt); else if (this.capeSim) this.capeSim.reset();
    this.knight.visible = !(p.inv > 0 && g.mode === 'play' && Math.floor(t * 20) % 2 === 0);
    if (this.secretMeshes && g.secrets) g.secrets.forEach((sc, i) => { const m = this.secretMeshes[i]; if (m) m.visible = !sc.open; });
    // 敵・ボス・弾・アイテム（ゲームの物体ごとにモデルを 1 つ。消えた物体のモデルは片付ける）
    const seen = new Set();
    const sync = (obj, make, place) => { let m = this.models.get(obj); if (!m) { m = make(); this.applyClip(m); this.models.set(obj, m); this.entGroup.add(m); } seen.add(obj); place(m); };
    for (const e of g.enemies) sync(e, () => buildEnemy(e.type), (m) => {
      const [x, y] = L(e); m.position.set(x, y, 0); m.scale.set(1, 1, 1); m.visible = true;
      m.rotation.y = (e.face || 1) > 0 ? -0.3 : Math.PI + 0.3; poseEnemy(m, e, t);
    });
    if (g.boss) sync(g.boss, () => buildBoss(g.boss.type), (m) => {
      const b = g.boss, [x, y] = L(b); m.position.set(x, y, b.type === 'lord' ? -0.4 : 0); m.scale.set(1, 1, 1); m.rotation.set(0, (b.face || -1) > 0 ? -0.25 : Math.PI + 0.25, 0); poseBoss(m, b, t);
      this.bossTell3(b, x, y, t, dt);
    });
    if (!g.boss && this.tellSpr) this.tellSpr.visible = false;
    for (const s of g.shots) sync(s, () => buildWeapon(s.kind), (m) => {
      const [x, y] = L(s); m.position.set(x, y, 0.1);
      m.rotation.set(0, s.face > 0 ? 0 : Math.PI, s.kind === 'axe' || s.kind === 'torch' ? -s.t * 14 : 0);
    });
    for (const s of g.eshots) sync(s, () => this.eshotModel(s), (m) => {
      const [x, y] = L(s); m.position.set(x, y, 0.05);
      if (s.kind === 'bone' || s.kind === 'clod') m.rotation.z = s.t * 10;
      if (s.kind === 'feather') m.rotation.z = Math.atan2(s.vy, s.vx);
      if (s.kind === 'geyser') { m.children[0].visible = !s.active; m.children[0].scale.setScalar(0.8 + 0.3 * Math.sin(t * 18)); const e = s.active ? Math.min(1, (s.t - s.warn) / 0.12) : 0; m.children[1].visible = !!s.active; m.children[1].scale.y = Math.max(0.01, e); }
      if (s.kind === 'pillar') { m.children[0].visible = !s.active; m.children[1].visible = !!s.active; }
      if (s.kind === 'mark') m.scale.setScalar(0.8 + 0.2 * Math.sin(t * 20));
      if (s.kind === 'orb' || s.kind === 'fireball') m.scale.setScalar(1 + 0.15 * Math.sin(t * 30));
    });
    for (const it of g.items) sync(it, () => this.itemModel(it), (m) => { m.position.set(it.x, it.y + 0.15 + Math.sin(t * 3) * 0.06, 0); m.rotation.y = t * 2; });
    { const H = heldItem(p); // 拾った物を前の手へ寄せて持つ（2D と同じ割合・大きさ）
      if (H) sync(p.joyItem, () => this.itemModel(H.item), (m) => { this.knight.updateMatrixWorld(true); const hp = this.knight.userData.parts.armF.hand.getWorldPosition(this._hv || (this._hv = new THREE.Vector3()));
        const ox = px + p.face * H.ox, oy = py + H.oy; m.position.set(ox + (hp.x - ox) * H.e, oy + (hp.y - HELD.c * H.s - oy) * H.e, hp.z * H.e); m.scale.setScalar(Math.max(0.001, H.s)); m.rotation.y = t * 2; }); }
    for (const f of g.burns) sync(f, () => this.burnModel(), (m) => { m.position.set(f.x, f.y, 0); const k = Math.min(1, f.t / 0.3); m.scale.set(1, (0.7 + 0.3 * Math.sin(t * 20)) * k, 1); });
    for (const [obj, m] of this.models) if (!seen.has(obj)) { this.entGroup.remove(m); this.models.delete(obj); this.disposeModel(m); }
    // 得点の表示は HUD 側。粒子
    this.updateParticles(dt); this.updateChunks(dt);
    // カメラ
    let cx = g.pcam.x + (g.cam.x - g.pcam.x) * alpha, cy = g.pcam.y + (g.cam.y - g.pcam.y) * alpha;
    if (!this.r.xr.isPresenting) { this.cam = camFollow(this.cam, cx, cy, dt); cx = this.cam.rx; cy = this.cam.ry; } else this.cam = null; // 通常画面のカメラも 2D と同じばねで追う（論理カメラの速さの跳びで画面が揺れていた）。VR は箱庭が別に追う
    if (this.r.xr.isPresenting) this.updateVR(g, dt, px, py);
    else {
      const shake = 0.08 * Math.min(1, g.fx.reduce((m, f) => (f.kind === 'shake' ? Math.max(m, f.t) : m), 0) / 0.2) * shakeK(this.app.save); // 揺れの大きさは残り時間に比例（鉄塊鬼の足音の 0.07 は 3cm ほど、ボスの 0.2 以上は 8cm）; // 設定「画面の揺れ」
      cy -= thumpY(g.fx) * shakeK(this.app.save); // 高い所からの着地で一度沈んで戻る（2D と同じ）
      this.camera.position.set(cx + Math.sin(t * 70) * shake, cy + 1.6, this.camDist);
      this.camera.lookAt(cx, cy - 0.2, 0);
      this.vrRoot.position.set(0, 0, 0); this.vrRoot.scale.setScalar(1); this.vrRoot.quaternion.identity(); this.world.position.set(0, 0, 0);
      for (const pl of this.clip) pl.constant = 1e6;
    }
    // 影を落とす範囲をカメラに合わせて動かす
    const fx = this.r.xr.isPresenting && this.vrSection ? this.vrSection.x : cx, fy = this.r.xr.isPresenting && this.vrSection ? this.vrSection.y : cy;
    this.moon.position.set(fx - 8, fy + 14, 12); this.moon.target.position.set(fx, fy, 0);
    this.updateLights(fx, fy);
    this.updateLandmarks(fx);
    this.updateFarMotion(fx, fy);
    const vrOn = this.r.xr.isPresenting && this.vrSection;
    const bx = vrOn ? this.vrSection.x : cx, by = vrOn ? this.vrSection.y : cy;
    if (this.sky) { this.sky.position.set(cx, cy, 0); if (this.moonMesh) this.moonMesh.position.set(bx + (vrOn ? 7 : 30), by + (vrOn ? 3 : 26), vrOn ? -40 : -110); if (this.moonMesh) this.moonMesh.scale.setScalar(vrOn ? 0.45 : 1); }
    if (this.backdrop) { this.backdrop.position.set(bx, by, vrOn ? -50 : -130); this.backdrop.scale.set(vrOn ? 200 : 600, vrOn ? 110 : 330, 1); }
    this.r.toneMappingExposure = this.r.xr.isPresenting ? 1.3 : 1.05;
    this.drawUI(g);
    this.r.render(this.scene, this.camera);
  }
  renderTitle(dt) {
    if (!this.def) {
      // タイトルの背景: 第 1 ステージを読み込んで、騎士なしでゆっくり流す
      import('../shared/core.js').then(({ createGame }) => { if (!this.def) { const g = createGame({ stage: 0, noEnemies: true }); this.titleG = g; this.setStage(g); } });
      this.drawUI(null); this.r.render(this.scene, this.camera); return;
    }
    const x = 14 + ((this.time * 1.2) % 150);
    this.knight.visible = false;
    for (const [obj, m] of this.models) { this.entGroup.remove(m); this.models.delete(obj); }
    if (!this.r.xr.isPresenting) { this.camera.position.set(x, 8.4, this.camDist * 0.9); this.camera.lookAt(x + 2, 7.5, 0); for (const pl of this.clip) pl.constant = 1e6; }
    else this.updateVR({ def: this.def, player: { x, y: 3, face: 1 }, cam: { x, y: 6.75 }, lockCam: false, mode: 'title' }, dt, x, 3);
    if (this.sky) this.sky.position.set(x, 7, 0);
    this.drawUI(null);
    this.r.render(this.scene, this.camera);
  }
  eshotModel(s) {
    const g = new THREE.Group(); const k = s.kind;
    const glow = (col, r) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshBasicMaterial({ color: col })); const h = new THREE.Mesh(new THREE.SphereGeometry(r * 2.1, 12, 8), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false })); g.add(m, h); };
    if (k === 'bone') g.add(buildBone());
    else if (k === 'orb') glow(0xc070ff, 0.22);
    else if (k === 'wisp') glow(0x70ff90, 0.22);
    else if (k === 'fireball') glow(0xff8030, s.r || 0.25);
    else if (k === 'water') glow(0x70c8ff, 0.24);
    else if (k === 'feather') { const f = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.6, 4), MAT.bronze); f.rotation.z = -Math.PI / 2; g.add(f); }
    else if (k === 'clod') { const c = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42), MAT.leather); g.add(c); }
    else if (k === 'wave') { for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.16, s.box.h * (0.7 + (i % 2) * 0.3), 5), s.fire ? new THREE.MeshBasicMaterial({ color: 0xff8030, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending }) : MAT.leather); c.position.set(-s.box.w / 2 + 0.1 + i * s.box.w / 4, (s.box.h * (0.7 + (i % 2) * 0.3)) / 2, 0); g.add(c); } }
    else if (k === 'mark') { const r = new THREE.Mesh(new THREE.TorusGeometry(s.safe ? 1.45 : 0.5, s.safe ? 0.07 : 0.05, 6, 32), new THREE.MeshBasicMaterial({ color: s.safe ? 0xffe08a : 0xff5a3c })); r.rotation.x = Math.PI / 2; r.position.y = 0.05; g.add(r); }
    else if (k === 'geyser') {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 6, 24), new THREE.MeshBasicMaterial({ color: s.fire ? 0xff7030 : 0xc8f0ff, transparent: true, opacity: 0.8 })); r.rotation.x = Math.PI / 2; r.position.y = s.fire ? 0.05 : 1; g.add(r);
      const col = new THREE.Group(); const c = new THREE.Mesh(new THREE.CylinderGeometry(s.fire ? 0.3 : 0.55, s.fire ? 0.55 : 0.75, s.box.h, 12, 1, true), new THREE.MeshBasicMaterial(s.fire ? { color: 0xffa040, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending } : { color: 0xbfeaff, transparent: true, opacity: 0.75, depthWrite: false })); c.position.y = s.box.h / 2; col.add(c); g.add(col);
    }
    else if (k === 'pillar') {
      const warn = new THREE.Mesh(new THREE.BoxGeometry(1, 12, 1), new THREE.MeshBasicMaterial({ color: 0xc8a0ff, transparent: true, opacity: 0.18, depthWrite: false })); warn.position.y = 6;
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 12, 10), new THREE.MeshBasicMaterial({ color: 0xf0e8ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending })); bolt.position.y = 6;
      g.add(warn, bolt);
    } else if (k === 'beam') { const b = new THREE.Mesh(new THREE.BoxGeometry(s.box.w, s.box.h, 0.4), new THREE.MeshBasicMaterial({ color: 0xff5040, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending })); b.position.y = s.box.h / 2; g.add(b); }
    else glow(0xff6050, 0.22);
    return g;
  }
  itemModel(it) {
    const g = new THREE.Group();
    if (it.kind === 'weapon') { const w = buildWeapon(it.weapon); w.position.y = 0.45; w.rotation.z = 0.6; g.add(w); const h = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd880, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false })); h.position.y = 0.45; g.add(h); }
    else if (it.kind === 'treasure') { const b = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.36, 0.45), MAT.wood); b.position.y = 0.18; const l = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.64, 10, 1, false, 0, Math.PI), MAT.gold); l.rotation.z = Math.PI / 2; l.position.y = 0.36; l.scale.z = 1.0; g.add(b, l); }
    else if (it.kind === 'armor') { const a = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.22, 0.05], [0.28, 0.3], [0.24, 0.55], [0, 0.6]].map(([x, y]) => new THREE.Vector2(x, y)), 14), MAT.steel); a.scale.z = 0.7; a.position.y = 0.15; g.add(a); }
    return g;
  }
  burnModel() {
    const g = new THREE.Group();
    for (let i = 0; i < 5; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.1, 6), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffa040 : 0xffe080, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })); c.position.set((i - 2) * 0.3, 0.55, (i % 2) * 0.2 - 0.1); g.add(c); }
    return g;
  }
  // ---------------------------------------------------------------- 粒子（点。VR でも左右の目で同じに見える）
  // ボスの予兆の光（2D と同じ色・同じ強まり方）: 加算の光の板を体の後ろに置き、攻撃が出た瞬間は大きく白く光って消える
  bossTell3(b, x, y, t, dt) {
    if (!this.tellSpr) {
      const c = document.createElement('canvas'); c.width = c.height = 64; const x2 = c.getContext('2d'), gr = x2.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x2.fillStyle = gr; x2.fillRect(0, 0, 64, 64);
      this.tellSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); this.entGroup.add(this.tellSpr);
    }
    const s = this.tellSpr, tl = bossTell(b, t);
    if (tl) { this.tellCol = tl.col; this.tellWas = true; } else if (this.tellWas) { this.tellWas = false; this.tellFlash = 0.22; }
    if (this.tellFlash > 0) this.tellFlash -= dt || 1 / 60;
    if (!tl && !(this.tellFlash > 0)) { s.visible = false; return; }
    const [R, G, B] = this.tellCol, w = b.w || 2;
    s.visible = true; s.position.set(x, y + (b.h || 2) * 0.55, -0.6);
    if (tl) { s.material.color.setRGB(R / 255, G / 255, B / 255); s.material.opacity = (0.35 + 0.5 * tl.k) * tl.pulse; s.scale.setScalar(tl.r * w * 1.4); }
    else { const q = 1 - this.tellFlash / 0.22; s.material.color.setRGB(1, 1, 1); s.material.opacity = 0.9 * (1 - q); s.scale.setScalar(w * (1.5 + q * 2.5)); }
  }
  makeParticles(dust = false) {
    const N = dust ? 240 : 600, C = dust ? 4 : 3, geo = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3), col = new Float32Array(N * C);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, C));
    const mat = dust
      ? new THREE.PointsMaterial({ size: 0.5, map: dustTex(), fog: false, vertexColors: true, transparent: true, depthWrite: false })
      : new THREE.PointsMaterial({ size: 0.18, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
    const points = new THREE.Points(geo, mat); points.frustumCulled = false;
    return { points, list: [], N, C };
  }
  // やられたときの持ち物・残骸（2D と同じ表）: 形ごとの InstancedMesh に入れ、跳ねて転がり、最後は縮んで消える
  makeChunks() {
    const G = {
      stick: new THREE.BoxGeometry(0.14, 1, 0.14), cone: new THREE.ConeGeometry(0.5, 1, 8), ring: new THREE.TorusGeometry(0.4, 0.13, 6, 12),
      ball: new THREE.SphereGeometry(0.5, 10, 8), rock: new THREE.DodecahedronGeometry(0.5), flat: new THREE.PlaneGeometry(1, 0.6), gem: new THREE.OctahedronGeometry(0.5), slab: new THREE.BoxGeometry(1, 0.3, 0.7),
      shovel: mergeGeometries([new THREE.BoxGeometry(0.08, 0.75, 0.08).translate(0, 0.12, 0), new THREE.BoxGeometry(0.3, 0.34, 0.05).translate(0, -0.4, 0), new THREE.BoxGeometry(0.22, 0.06, 0.08).translate(0, 0.5, 0)]), // 柄・刃・握り
      sword: mergeGeometries([new THREE.BoxGeometry(0.09, 0.72, 0.03).translate(0, 0.14, 0), new THREE.BoxGeometry(0.3, 0.06, 0.08).translate(0, -0.24, 0), new THREE.BoxGeometry(0.06, 0.22, 0.06).translate(0, -0.38, 0)]), // 刃・鍔・柄
    };
    const meshes = {};
    for (const [k, geo] of Object.entries(G)) {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.1, side: k === 'flat' ? THREE.DoubleSide : THREE.FrontSide }), 48);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(48 * 3), 3); m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = true;
      this.world.add(m); meshes[k] = m;
    }
    return { meshes, list: [], o: new THREE.Object3D(), c: new THREE.Color() };
  }
  spawnChunks(D, x, y, floor, face, boss) {
    const C = this.chunks || (this.chunks = this.makeChunks());
    const GEO = { shovel: 'shovel', sword: 'sword', bone: 'stick', hat: 'cone', horn: 'cone', tuft: 'cone', crown: 'ring', skull: 'ball', helm: 'ball', drop: 'ball', clod: 'rock', rock: 'rock', rag: 'flat', feather: 'flat', scale: 'flat', wing: 'flat', mask: 'flat', gem: 'gem', plate: 'slab' };
    for (const [shape, n, col] of D) for (let i = 0; i < n && C.list.length < 160; i++) {
      const big = shape === 'shovel' || shape === 'hat' || shape === 'sword' || shape === 'crown', head = shape === 'skull' || shape === 'helm' || shape === 'mask';
      const s = big ? 0.55 : head ? 0.34 : shape === 'feather' ? 0.24 : shape === 'drop' ? 0.1 : 0.18 + Math.random() * 0.1;
      const f = boss ? 0 : -(face || 1);
      C.list.push({ geo: GEO[shape] || 'rock', shape, col, x: x + (Math.random() - 0.5) * (boss ? 1.2 : 0.6), y: y + (Math.random() - 0.3) * (boss ? 1.2 : 0.8), z: (Math.random() - 0.5) * 0.8,
        vx: f * 1.5 + (Math.random() - 0.5) * (big ? 3 : boss ? 6 : 4), vy: boss ? (big ? 6 : 3) + Math.random() * 4 : shape === 'drop' ? 5 + Math.random() * 3 : 3 + Math.random() * 4, vz: (Math.random() - 0.5) * 2,
        rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6, vr: (Math.random() - 0.5) * (big ? 8 : 14), t: 0,
        life: big ? 2.6 : shape === 'feather' ? 2.2 : shape === 'drop' ? 0.7 : 1.4 + Math.random() * 0.5, s: s * (shape === 'shovel' || shape === 'sword' ? 2 : 1), floor, bounce: 0, float: shape === 'feather' || shape === 'hat' });
    }
  }
  updateChunks(dt) {
    const C = this.chunks; if (!C) return;
    const cnt = {};
    for (const q of C.list) {
      q.t += dt;
      if (q.float && q.vy < 0) { q.vy = Math.max(q.vy - 3 * dt, -1.2); q.vx += Math.sin(q.t * 5 + q.rx) * 6 * dt; q.vx *= 1 - 2 * dt; } // 羽と帽子はひらひら
      else q.vy -= WORLD_G * dt; // 鎧の破片は騎士と同じ重力
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      q.rz += q.vr * dt; q.rx += q.vr * 0.4 * dt;
      if (q.y < q.floor + q.s * 0.25 && q.vy < 0) { q.y = q.floor + q.s * 0.25; if (q.bounce < 3 && q.vy < -1.5) { q.vy = -q.vy * 0.42; q.vx *= 0.7; q.vr *= 0.6; q.bounce++; } else { q.vy = 0; q.vx *= 1 - 6 * dt; q.vr = q.vx * -3; q.vz = 0; } }
    }
    C.list = C.list.filter((q) => q.t < q.life);
    for (const q of C.list) {
      const m = C.meshes[q.geo], i = cnt[q.geo] = (cnt[q.geo] || 0); if (i >= 48) continue; cnt[q.geo]++;
      const fade = Math.min(1, (q.life - q.t) / 0.3);
      C.o.position.set(q.x, q.y, q.z); C.o.rotation.set(q.rx, q.ry, q.rz); C.o.scale.setScalar(q.s * fade); C.o.updateMatrix();
      m.setMatrixAt(i, C.o.matrix); m.setColorAt(i, C.c.set(q.col));
    }
    for (const [k, m] of Object.entries(C.meshes)) { m.count = cnt[k] || 0; m.visible = m.count > 0; if (m.count) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } }
  }
  onEvents(evs, g) {
    const add = (x, y, n, c, sp, grav) => { for (let i = 0; i < n && this.parts.list.length < this.parts.N; i++) { const a = Math.random() * TAU, v = sp * (0.3 + Math.random() * 0.7); this.parts.list.push({ x, y, z: (Math.random() - 0.5) * 0.8, vx: Math.cos(a) * v, vy: Math.sin(a) * v + grav * 0.15, vz: (Math.random() - 0.5) * 2, t: 0, life: 0.5 + Math.random() * 0.5, c: new THREE.Color(c[i % c.length]), grav }); } };
    // 足もとの土ぼこり: 横へ低く広がって、ゆっくり持ち上がる（木の床は立たない）
    const dust = (x, y, n, sp) => { const D = this.dustP; for (let i = 0; i < n && D.list.length < D.N; i++) { const s = i % 2 ? 1 : -1, v = sp * (0.4 + Math.random() * 0.6); D.list.push({ x: x + s * Math.random() * 0.15, y, z: (Math.random() - 0.5) * 0.6, vx: s * v, vy: 0.4 + Math.random() * 0.8, vz: (Math.random() - 0.5) * 1.2, t: 0, life: 0.45 + Math.random() * 0.35, c: new THREE.Color(['#b8ac9a', '#9a8e7c', '#d0c4b2'][i % 3]), grav: -0.6, drag: 4 }); } };
    for (const e of evs) {
      if (e.type === 'land' && e.mat !== 'wood') { const p = g.player; dust(p.x, p.y + 0.06, Math.round(4 + 6 * (e.k || 1)) * (e.mat === 'stone' ? 0.5 : 1), 1.2 + 1.6 * (e.k || 1)); }
      else if (e.type === 'enemyDie') { add(e.x, e.y, 14, ['#d8d0ff', '#ffe9a0', '#a090c0'], 5, 2); const D = ENEMY_DROPS[e.kind]; if (D) this.spawnChunks(D, e.x, e.y, e.foot ?? e.y - 0.8, e.face, false); } // 種類ごとの残骸
      else if (e.type === 'enemyHit' || e.type === 'bossHit') { const f = hitFx(e.weapon); add(e.x ?? g.boss.x, e.y ?? g.boss.y + 1, f.n + 2 + (f.extra || 0), f.cols, f.sp, f.rise ? -3 : 6); }
      else if (e.type === 'armorBreak') add(e.x, e.y, 30, ['#eef4ff', '#9fb2c8'], 8, WORLD_G);
      else if (e.type === 'bossDie') { add(e.x, e.y, 70, ['#fff6d0', '#ff9a40', '#ff4020'], 10, 3); const D = BOSS_DROPS[e.boss]; if (D) { let floor = Math.floor(e.y); while (floor > 0 && !tileAt(g.def, e.x, floor - 0.5)) floor--; this.spawnChunks(D, e.x, e.y, floor, 1, true); } } // ボスの持ち物が跳ねて転がる
      else if (e.type === 'ghoulEmerge') add(e.x, e.y + 0.1, 14, ['#8a6a48', '#6a5238'], 4, WORLD_G);
      else if (e.type === 'wallHit') add(e.x, e.y, 6, ['#a59fb0', '#6c6678'], 3, WORLD_G);
      else if (e.type === 'skid') { if (e.mat !== 'wood') dust(e.x + e.dir * 0.25, e.y + 0.06, e.mat === 'stone' ? 4 : 8, 2.2); } // 急停止・切り返しの土ぼこり
      else if (e.type === 'secretOpen') { for (let x = e.x0; x < e.x1; x++) add(x + 0.5, e.y0 + 1, 10, ['#a59fb0', '#6c6678', '#d8d0c0'], 4, WORLD_G); }
      else if (e.type === 'graze') add(e.x, e.y + 0.1, 4, ['#ffffff', '#ffe9a0', '#9fd0ff'], 4, 0);
      else if (e.type === 'splash') add(e.x, e.y, 20, ['#cfefff', '#7ac8ff'], 6, WORLD_G);
      else if (e.type === 'burn' || e.type === 'jet') add(e.x + 0.5, e.y + 0.3, 10, ['#ffcf6a', '#ff6a20'], 3, -2);
    }
  }
  updateParticles(dt) {
    for (const P of [this.parts, this.dustP]) {
      const pos = P.points.geometry.attributes.position, col = P.points.geometry.attributes.color, C = P.C;
      let n = 0;
      for (const q of P.list) { q.t += dt; q.vy -= q.grav * dt; if (q.drag) { const f = Math.exp(-q.drag * dt); q.vx *= f; q.vz *= f; } q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; }
      P.list = P.list.filter((q) => q.t < q.life);
      for (const q of P.list) {
        const k = 1 - q.t / q.life; pos.array[n * 3] = q.x; pos.array[n * 3 + 1] = q.y; pos.array[n * 3 + 2] = q.z;
        if (C === 4) { col.array[n * 4] = q.c.r; col.array[n * 4 + 1] = q.c.g; col.array[n * 4 + 2] = q.c.b; col.array[n * 4 + 3] = 0.75 * k * Math.min(1, q.t / 0.05); } // 薄れて消える
        else { col.array[n * 3] = q.c.r * k; col.array[n * 3 + 1] = q.c.g * k; col.array[n * 3 + 2] = q.c.b * k; }
        n++;
      }
      P.points.geometry.setDrawRange(0, n); pos.needsUpdate = true; col.needsUpdate = true;
    }
  }

  // ---------------------------------------------------------------- HUD・メニュー
  drawUI(g) {
    const c = this.uiCanvas, ctx = this.uiCtx, vr = this.r.xr.isPresenting;
    if (vr) {
      // VR: 板に貼る絵は 15〜30Hz で更新（毎フレームの転送を避ける）
      this.uiAcc = (this.uiAcc || 0) + 1;
      const fast = !!this.app.menu && this.app.screen !== 'play';
      if (this.uiAcc % (fast ? 3 : 5) !== 0) return;
      const tc = this.vr.uiTexCanvas, tx = tc.getContext('2d');
      tx.clearRect(0, 0, tc.width, tc.height);
      // 文字の最小: 板の高さと目から上の角までの距離から、見かけ 0.85°（Quest 3 で約 21 画素）になる高さ
      const P = this.vr.uiPlane, eye = this._eyeV || (this._eyeV = new THREE.Vector3()), pp = this._ppV || (this._ppV = new THREE.Vector3()), sc = this._scV || (this._scV = new THREE.Vector3());
      this.r.xr.getCamera().getWorldPosition(eye); P.updateMatrixWorld(); pp.set(0.46, 9 / 32 * 0.9, 0).applyMatrix4(P.matrixWorld); P.getWorldScale(sc); // HUD のある上の角（中央より遠い）で測る
      const planeH = sc.y * 9 / 16, d = Math.max(0.3, eye.distanceTo(pp)), minText = planeH > 0 ? Math.min(30 * tc.height / 1080, tc.height * 2 * d * Math.tan((0.85 / 2) * Math.PI / 180) / planeH) : 0; // 上限 30（1080 基準）: それ以上は枠からはみ出して重なる（表示を小さく・遠くした設定では 0.85° に届かない）
      this.ui.draw(tx, this.app, { x: 0, y: 0, w: tc.width, h: tc.height }, { minText });
      this.vr.uiTex.needsUpdate = true;
      return;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height);
    if (!g && this.app.screen !== 'title') { /* なし */ }
    // 16:9 の範囲に HUD を描く
    let fw = c.width, fh = (c.width * 9) / 16; if (fh > c.height) { fh = c.height; fw = (c.height * 16) / 9; }
    const rect = this.app.screen === 'play' || this.app.screen === 'paused' || this.app.screen === 'gameover' ? { x: (c.width - fw) / 2, y: (c.height - fh) / 2, w: fw, h: fh } : { x: 0, y: 0, w: c.width, h: c.height };
    if (this.app.screen === 'title' || this.app.screen === 'settings' || this.app.screen === 'howto') { ctx.fillStyle = 'rgba(4,6,16,0.35)'; ctx.fillRect(0, 0, c.width, c.height); }
    this.ui.draw(ctx, this.app, rect, { cssPx: c.width / (c.clientWidth || c.width), reserveBottom: this.reserveBottom || 0, debugText: this.debugText(g) });
  }
  debugText(g) {
    if (!this.app.debug) return '';
    const ri = this.r.info;
    return `FPS ${(this.fps || 0).toFixed(0)}  描画 ${ri.render.calls} 回 ${ri.render.triangles} 三角形  ${this.info.css} dpr ${this.info.dpr} → ${this.info.internal} ${this.info.quality}` + (g ? `\n敵 ${g.enemies.length} 弾 ${g.eshots.length} 粒子 ${this.parts.list.length}` : '') + (this.r.xr.isPresenting ? `\nVR 区画 ${this.vrSection && this.vrSection.i}` : '');
  }

  // ---------------------------------------------------------------- VR
  makeVR() {
    const vr = this.vr = {};
    // HUD・メニューの板（盤面のすぐ手前。奥行きテストなしで地形に隠れない）
    vr.uiTexCanvas = document.createElement('canvas'); vr.uiTexCanvas.width = 2048; vr.uiTexCanvas.height = 1152;
    vr.uiTex = new THREE.CanvasTexture(vr.uiTexCanvas); vr.uiTex.colorSpace = THREE.SRGBColorSpace; vr.uiTex.anisotropy = 8; vr.uiTex.generateMipmaps = true; vr.uiTex.minFilter = THREE.LinearMipmapLinearFilter;
    vr.uiPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 9 / 16), new THREE.MeshBasicMaterial({ map: vr.uiTex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    vr.uiPlane.renderOrder = 100; vr.uiPlane.visible = false; this.vrRoot.add(vr.uiPlane);
    // 箱庭の台座と額縁
    vr.frame = new THREE.Group(); vr.frame.visible = false; this.vrRoot.add(vr.frame);
    // 暗転（頭に付ける小さな球）
    vr.fade = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 8), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false }));
    vr.fade.renderOrder = 200; vr.fade.visible = false; this.camera.add(vr.fade);
    vr.fadeK = 0; vr.fading = null;
    // コントローラー（簡易な形とレーザー。外部の型データは読み込まない）
    vr.ctrl = [0, 1].map((i) => {
      const c = this.r.xr.getController(i);
      const ray = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 1, 6), new THREE.MeshBasicMaterial({ color: 0xf3c86a, transparent: true, opacity: 0.8 }));
      ray.geometry.translate(0, -0.5, 0); ray.rotation.x = Math.PI / 2; ray.visible = false; c.add(ray);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff })); dot.visible = false; this.scene.add(dot);
      c.addEventListener('connected', (e) => { c.userData.src = e.data; c.userData.hand = e.data.handedness; });
      c.addEventListener('disconnected', () => { c.userData.src = null; });
      c.addEventListener('selectstart', () => this.vrSelect(c));
      this.scene.add(c);
      const grip = this.r.xr.getControllerGrip(i);
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.08, 4, 8), new THREE.MeshStandardMaterial({ color: 0x30344a, roughness: 0.6 })); body.rotation.x = Math.PI / 2; grip.add(body); this.scene.add(grip);
      // 手元の表示（移動の手の甲の上に小さな板: 武器・鎧・残機）。板の絵は変わったときだけ描き直す
      const wrist = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.06), new THREE.MeshBasicMaterial({ map: this.wristTex(), transparent: true, depthWrite: false }));
      wrist.position.set(0, 0.045, 0.03); wrist.rotation.x = -1.0; wrist.renderOrder = 150; wrist.visible = false; grip.add(wrist);
      grip.userData.wrist = wrist; c.userData.grip = grip;
      return { c, ray, dot, grip, wrist };
    });
    this.r.xr.addEventListener('sessionstart', () => this.onSessionStart());
    this.r.xr.addEventListener('sessionend', () => this.onSessionEnd());
  }
  // 手元の表示の絵（256×128）。武器の形・鎧の有無・残機を大きく
  wristTex() {
    if (this._wrist) return this._wrist.tex;
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    this._wrist = { cv, tex, key: '' };
    return tex;
  }
  drawWrist(g) {
    const W = this._wrist; if (!W || !g) return;
    const key = `${g.weapon}|${g.player.armor ? 1 : 0}|${g.lives}`; if (key === W.key) return; W.key = key;
    const c = W.cv.getContext('2d'); c.clearRect(0, 0, 256, 128);
    c.fillStyle = 'rgba(8,10,22,0.85)'; c.strokeStyle = 'rgba(243,200,106,0.9)'; c.lineWidth = 4; c.beginPath(); c.roundRect(4, 4, 248, 120, 22); c.fill(); c.stroke();
    // 武器の形
    c.save(); c.translate(64, 64); c.lineCap = 'round'; c.lineJoin = 'round';
    const wp = g.weapon;
    if (wp === 'lance') { c.strokeStyle = '#c8b090'; c.lineWidth = 7; c.beginPath(); c.moveTo(-40, 22); c.lineTo(30, -16); c.stroke(); c.fillStyle = '#e8eef8'; c.beginPath(); c.moveTo(46, -26); c.lineTo(22, -20); c.lineTo(30, -6); c.closePath(); c.fill(); }
    else if (wp === 'dagger') { for (const dy of [-16, 4, 24]) { c.fillStyle = '#e8eef8'; c.beginPath(); c.moveTo(-12, dy - 4); c.lineTo(34, dy); c.lineTo(-12, dy + 4); c.closePath(); c.fill(); c.fillStyle = '#9a7a50'; c.fillRect(-26, dy - 4, 14, 8); } }
    else if (wp === 'axe') { c.strokeStyle = '#9a7a50'; c.lineWidth = 7; c.beginPath(); c.moveTo(-26, 34); c.lineTo(14, -24); c.stroke(); c.fillStyle = '#d8dee8'; c.beginPath(); c.moveTo(8, -36); c.quadraticCurveTo(44, -30, 34, 2); c.lineTo(14, -12); c.closePath(); c.fill(); }
    else { c.fillStyle = '#9a7a50'; c.fillRect(-6, 0, 12, 40); const gr = c.createRadialGradient(0, -12, 2, 0, -12, 30); gr.addColorStop(0, '#fff2b0'); gr.addColorStop(0.5, '#ff9a30'); gr.addColorStop(1, 'rgba(255,60,20,0)'); c.fillStyle = gr; c.beginPath(); c.arc(0, -12, 30, 0, Math.PI * 2); c.fill(); }
    c.restore();
    // 鎧と残機
    c.fillStyle = g.player.armor ? '#bcd4ff' : 'rgba(255,140,110,0.9)';
    c.beginPath(); c.moveTo(150, 30); c.lineTo(186, 30); c.lineTo(182, 70); c.quadraticCurveTo(168, 84, 154, 70); c.closePath(); c.fill();
    if (!g.player.armor) { c.strokeStyle = '#1a0a0a'; c.lineWidth = 4; c.beginPath(); c.moveTo(160, 34); c.lineTo(170, 52); c.lineTo(162, 66); c.stroke(); }
    c.fillStyle = '#f4eee0'; c.font = '700 34px sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillText(`×${Math.max(0, g.lives)}`, 194, 52);
    c.font = '600 22px sans-serif'; c.fillStyle = 'rgba(243,200,106,0.95)'; c.textAlign = 'center';
    c.fillText({ lance: '槍', dagger: '短剣', axe: '斧', torch: '火炎' }[wp] || '', 64, 106); c.fillText(g.player.armor ? '鎧あり' : '鎧なし', 192, 106);
    W.tex.needsUpdate = true;
  }
  async enterVR() {
    if (!navigator.xr) { this.app.say('このブラウザは WebXR に対応していません'); return; }
    const vq = this.app.save.vr.quality;
    const prof = { quality: { fb: 1.3, fov: 0.3, hz: 90 }, balanced: { fb: 1.1, fov: 0.5, hz: 90 }, stable: { fb: 0.9, fov: 0.8, hz: 72 } }[vq] || { fb: 1.1, fov: 0.5, hz: 90 };
    this.vrProfile = prof;
    try {
      this.app.unlock();
      this.r.xr.setFramebufferScaleFactor(prof.fb);
      this.r.xr.setReferenceSpaceType('local-floor');
      const session = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['bounded-floor'] });
      await this.r.xr.setSession(session);
    } catch (err) { this.app.say('VR を開始できませんでした: ' + (err && err.message || err), 4); }
  }
  onSessionStart() {
    const s = this.r.xr.getSession(), prof = this.vrProfile || { fov: 0.5, hz: 90 };
    // Quest のメニューボタンでシステムの画面を開いた（visible-blurred）・ヘッドセットを外した（hidden）ときは、遊び中ならポーズする。
    // 以前は後ろでゲームが進み続け、メニューを閉じたら死んでいることがあった。音も下げる（ポーズの音量）
    s.addEventListener('visibilitychange', () => this.onXRVisibility(s.visibilityState));
    try { this.r.xr.setFoveation(prof.fov); } catch (e) { /* 対応なし */ }
    this.vrHz = null;
    if (s.supportedFrameRates && s.updateTargetFrameRate) {
      const rates = Array.from(s.supportedFrameRates); const want = rates.includes(prof.hz) ? prof.hz : rates.includes(72) ? 72 : rates[0];
      s.updateTargetFrameRate(want).then(() => { this.vrHz = want; }).catch(() => {});
    }
    this.vr.uiPlane.visible = true; this.vr.frame.visible = true; this.vr.fade.visible = true; if (this.vr.floor) this.vr.floor.visible = true;
    this.uiCanvas.style.display = 'none';
    this.r.shadowMap.enabled = this.app.save.vr.quality !== 'stable';
    this.needPlace = true; this.vrSection = null;
    this.app.input.releaseAll(); this.app.audio.resume();
    this.app.say('VR: 左スティック 移動・右 A ジャンプ・右トリガー 攻撃・右 B ポーズ', 4);
    if (this.app.screen === 'title') this.app.openTitle();
  }
  onXRVisibility(state) {
    this.xrVisibility = state;
    if (state !== 'visible') { this.app.input.releaseAll(); if (this.app.screen === 'play') this.app.pause(); }
  }
  onSessionEnd() {
    this.vr.uiPlane.visible = false; this.vr.frame.visible = false; this.vr.fade.visible = false; if (this.vr.floor) this.vr.floor.visible = false;
    this.uiCanvas.style.display = '';
    this.app.input.releaseAll(); this.app.hold = false; this.vr.fading = null;
    if (this.app.screen === 'play') this.app.pause();
    this.app.audio.resume();
    for (const pl of this.clip) pl.constant = 1e6;
    this.resize();
    if (this.app.screen === 'title') this.app.openTitle();
  }
  // 箱庭を、いま見ている方向の正面に置く（頭の追跡は上書きしない。置き場所を動かすだけ）
  placeVR() {
    const cam = this.r.xr.getCamera(), vr = this.app.save.vr;
    const p = new THREE.Vector3(), q = new THREE.Quaternion(); cam.matrixWorld.decompose(p, q, new THREE.Vector3());
    if (p.lengthSq() === 0 && cam.position) p.copy(cam.position);
    const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
    const yaw = e.y;
    const d = vr.distance;
    const baseH = vr.seated ? Math.max(0.9, p.y) : Math.max(1.2, p.y);
    this.vrRoot.position.set(p.x - Math.sin(yaw) * d, baseH - 0.08 + vr.height, p.z - Math.cos(yaw) * d);
    this.vrRoot.rotation.set(0, yaw, 0);
    this.needPlace = false;
  }
  recenter() { if (this.r.xr.isPresenting) { this.needPlace = true; this.app.say('正面を合わせ直しました'); } else this.app.say('VR 中に使えます'); }
  applyVR() { if (this.r.xr.isPresenting) this.needPlace = true; }
  // 区画: 横長のステージは 16u ごと、縦のステージは 9u ごとに観察位置を変える。端に近づいたら暗転して切り替える
  sectionFor(def, x, y, cur) {
    const vert = def.vertical;
    if (vert) {
      const i = Math.round((y - 4) / 9); const c = cur && Math.abs(y - cur.y) < VH / 2 - 2.5 ? cur : null; if (c) return c;
      return { i, x: def.W / 2, y: Math.min(def.H - VH / 2, Math.max(VH / 2, 4 + i * 9 + 1.5)) };
    }
    const c = cur && x > cur.x - VW / 2 + 2.5 && x < cur.x + VW / 2 - 2.5 ? cur : null; if (c) return c;
    const i = Math.round((x - 12) / 16);
    return { i, x: Math.min(def.W - VW / 2, Math.max(VW / 2, 12 + i * 16)), y: VH / 2 };
  }
  updateVR(g, dt, px, py) {
    const vr = this.vr, s = VR.unitMeters * this.app.save.vr.scale;
    if (this.needPlace) this.placeVR();
    // 区画の決定（ボス戦はボスの間に固定）
    let want;
    if (g.lockCam && g.def.boss) want = { i: 'boss', x: g.def.boss.x0 + VW / 2, y: g.def.boss.y0 + VH / 2 };
    else {
      want = this.sectionFor(g.def, px, py, this.vrSection);
      if (!g.def.vertical) want = { ...want, y: Math.min(g.def.H - VH / 2, Math.max(VH / 2, g.cam.y)) };
    }
    if (!this.vrSection) { this.vrSection = want; if (this._vrF) this._vrF.ty = null; }
    else if (want.i !== this.vrSection.i && !vr.fading) { vr.fading = { t: 0, to: want }; this.app.hold = true; }
    if (!g.def.vertical && this.vrSection && want.i === this.vrSection.i) {
      // 縦の追従: 跳んでいる間は箱庭を動かさない（体を動かしていないのに景色が動くと酔う）。地面に立っているか、盤面の端に近づいたときだけ、
      // 1.5 マス以上ずれたら目標を決め直し、そこまでゆっくり動かす（以前は跳ぶたびに追従して 22 秒で 19 回動き出していた）
      const f = this._vrF || (this._vrF = {}); if (this._vrSecI !== want.i) { f.ty = null; this._vrSecI = want.i; }
      this.vrSection.y = vrFollowY(f, this.vrSection.y, want.y, g.player, py, dt, VH);
    }
    if (vr.fading) {
      const f = vr.fading; f.t += dt;
      const half = VR.fade / 2;
      vr.fade.material.opacity = f.t < half ? f.t / half : Math.max(0, 1 - (f.t - half) / half);
      if (f.t >= half && !f.done) { this.vrSection = f.to; f.done = true; }
      if (f.t >= VR.fade) { vr.fading = null; vr.fade.material.opacity = 0; this.app.hold = false; }
    }
    const sec = this.vrSection;
    this.world.scale.setScalar(s);
    this.world.position.set(-sec.x * s, -sec.y * s, 0);
    // HUD の板（盤面と同じ大きさ、少し手前）
    vr.uiPlane.scale.set(VW * s, VW * s, 1); vr.uiPlane.position.set(0, 0, 0.9 * s);
    { // 表示を小さく・遠くして板の見かけが小さいとき（縦 34° 未満）は、文字の板だけを 34° まで広げる（箱庭より外へはみ出してよい。文字の読みやすさを優先）
      const P = vr.uiPlane, eye = this._eyeL || (this._eyeL = new THREE.Vector3()), pc = this._pcL || (this._pcL = new THREE.Vector3()), ws = this._wsL || (this._wsL = new THREE.Vector3());
      this.r.xr.getCamera().getWorldPosition(eye); P.updateMatrixWorld(true); P.getWorldPosition(pc); P.getWorldScale(ws);
      const h = ws.y * 9 / 16, d = Math.max(0.3, eye.distanceTo(pc)), ang = 2 * Math.atan(h / 2 / d), MIN = 34 * Math.PI / 180;
      vr.uiBoost = ang > 0 && ang < MIN ? Math.tan(MIN / 2) / Math.tan(ang / 2) : 1;
      if (vr.uiBoost > 1) P.scale.multiplyScalar(vr.uiBoost);
    }
    this.buildFrame(s);
    // 箱庭の外を切り落とす（左右・上下）。奥の背景は窓の中だけに見える
    this.vrRoot.updateMatrixWorld(true);
    const m = this.vrRoot.matrixWorld;
    const mk = (nx, ny, d) => { const n = new THREE.Vector3(nx, ny, 0).transformDirection(m); const pt = new THREE.Vector3(-nx * d, -ny * d, 0).applyMatrix4(m); return new THREE.Plane().setFromNormalAndCoplanarPoint(n, pt); };
    const hw = (VW / 2 + 0.6) * s, hh = (VH / 2 + 0.6) * s;
    [mk(1, 0, hw), mk(-1, 0, hw), mk(0, 1, hh), mk(0, -1, hh)].forEach((pl, i) => this.clip[i].copy(pl));
    this.readXRInput();
    this.updateRays();
    { const g = this.app.g, moveHand = this.app.save.controls.leftHanded ? 'right' : 'left', show = !!g && this.app.screen === 'play' && this.app.save.vr.wrist !== false; // 手元の表示
      if (show) this.drawWrist(g);
      for (const k of vr.ctrl) if (k.wrist) { k.wrist.visible = show && k.c.userData.hand === moveHand; if (k.wrist.visible) { this.camera.getWorldPosition(this._wv || (this._wv = new THREE.Vector3())); k.wrist.lookAt(this._wv); } } } // 板はいつも目の方を向く
  }
  buildFrame(s) {
    if (this.frameScale === s) return;
    this.frameScale = s;
    const f = this.vr.frame; this.disposeGroup(f);
    const mat = new THREE.MeshStandardMaterial({ color: 0x2a2030, roughness: 0.6, metalness: 0.3, envMap: this.env });
    const gold = MAT.gold.clone();
    const w = (VW + 1.4) * s, h = (VH + 1.4) * s, t = 0.5 * s, d = 4 * s;
    const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); f.add(o); };
    add(new THREE.BoxGeometry(w + t, t, d), mat, 0, -h / 2, -0.8 * s);
    add(new THREE.BoxGeometry(w + t, t * 0.6, d * 0.6), mat, 0, h / 2, -1.2 * s);
    add(new THREE.BoxGeometry(t, h, d * 0.6), mat, -w / 2, 0, -1.2 * s); add(new THREE.BoxGeometry(t, h, d * 0.6), mat, w / 2, 0, -1.2 * s);
    add(new THREE.BoxGeometry(w + t, 0.06 * s, 0.06 * s), gold, 0, -h / 2 + t / 2, 1.2 * s);
    // 足元の床（VR のときだけ。宙に浮いた感じを避ける）
    if (!this.vr.floor) { const fl = new THREE.Mesh(new THREE.CircleGeometry(4, 48), new THREE.MeshStandardMaterial({ color: 0x14121c, roughness: 1 })); fl.rotation.x = -Math.PI / 2; this.scene.add(fl); this.vr.floor = fl; }
  }
  readXRInput() {
    const s = this.r.xr.getSession(); if (!s) return;
    const lefty = this.app.save.controls.leftHanded;
    const moveHand = lefty ? 'right' : 'left', actHand = lefty ? 'left' : 'right';
    const out = { left: false, right: false, up: false, down: false, jump: false, attack: false, pause: false, ok: false, back: false };
    for (const src of s.inputSources) {
      const gp = src.gamepad; if (!gp) continue;
      // xr-standard: axes[2],[3] がスティック、buttons 0 トリガー・1 グリップ・3 スティック押し込み・4 A/X・5 B/Y
      const ax = gp.axes.length >= 4 ? gp.axes[2] : gp.axes[0] || 0, ay = gp.axes.length >= 4 ? gp.axes[3] : gp.axes[1] || 0;
      const b = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
      if (src.handedness === moveHand) {
        const dz = 0.15, mag = Math.hypot(ax, ay);
        if (mag > dz) Object.assign(out, stickDir(ax, ay, dz)); // 8 方向は角度で（shared/input.js）
      }
      if (src.handedness === actHand) { out.jump = b(4); out.attack = b(0) && !this.rayOnMenu; out.pause = b(5); out.back = b(5); out.ok = b(4); }
    }
    if (!this.app.input.xrHaptic) this.app.input.xrHaptic = (ms, k) => { const ss = this.r.xr.getSession(); if (!ss) return; for (const src of ss.inputSources) { const h = src.gamepad && src.gamepad.hapticActuators && src.gamepad.hapticActuators[0]; const ah = this.app.save.controls.leftHanded ? 'left' : 'right'; if (h && h.pulse && (src.handedness === ah || k >= 0.5)) h.pulse(Math.min(1, k), ms); } }; // Quest のコントローラーの振動（強い出来事は両手）
    this.app.input.setXR(out);
    if (Object.values(out).some(Boolean)) this.app.input.lastDevice = 'xr';
  }
  updateRays() {
    const menuOpen = !!this.app.menu && this.app.screen !== 'play';
    this.rayOnMenu = false;
    for (const k of this.vr.ctrl) {
      const vis = menuOpen && !!k.c.userData.src;
      k.ray.visible = vis; k.dot.visible = false;
      if (!vis) continue;
      const hit = this.rayHit(k.c);
      if (hit) {
        k.ray.scale.y = hit.distance; k.dot.position.copy(hit.point); k.dot.visible = true; this.rayOnMenu = true;
        const pick = this.ui.pick(hit.uv.x * 2048, (1 - hit.uv.y) * 1152);
        // レーザーが別の項目へ移ったときだけ選択を動かす（スティックで選んだ項目を上書きし続けない）
        const hi = pick ? pick.i : -1;
        if (hi !== k.hover) { k.hover = hi; if (pick && this.app.menu) { this.app.menu.sel = pick.i; this.app.audio.sfx('uiMove'); } }
      } else { k.ray.scale.y = 3; k.hover = -1; }
    }
  }
  rayHit(c) {
    const ray = new THREE.Raycaster(); const m = new THREE.Matrix4().extractRotation(c.matrixWorld);
    ray.ray.origin.setFromMatrixPosition(c.matrixWorld); ray.ray.direction.set(0, 0, -1).applyMatrix4(m);
    const hits = ray.intersectObject(this.vr.uiPlane);
    return hits[0] || null;
  }
  vrSelect(c) {
    if (!this.app.menu || this.app.screen === 'play') return;
    const hit = this.rayHit(c); if (!hit) return;
    const pick = this.ui.pick(hit.uv.x * 2048, (1 - hit.uv.y) * 1152);
    if (pick) this.app.pointerPick(pick.i, pick.side);
  }
}
