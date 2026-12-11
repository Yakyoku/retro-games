// ツイン・ガーデン VR — 3D の描画（通常の 3D 画面と WebXR の両方）。ゲームの判定は共通コアの 2D 座標で行い、ここは写すだけ。
// 庭のグループ garden: 盤面の (x, y) → ローカル (x-12, 0, y-9)。縮尺 s（m/単位）は卓上・没入スケールで変える。
import * as THREE from 'three';
import * as M from './models.js';
import { MARKS } from '/shared/ui/marks.js';
import { closePreview, previewCatch, previewHopeIds } from '/shared/core/preview.js';
import { motifSpots } from '/shared/core/motifs.js';
import { C } from '/shared/core/config.js';
import { windAt, gustAt, LAND_KICK, stepWobble, makeWobble, LEAN, INERTIA_KICK } from '/shared/anim/wobble.js';
import { makeGait, advanceGait, tripodLeg, makeRoll, advanceRoll, strobeFade, struggle, burrBob } from '/shared/anim/gait.js';
import { turnToward } from '/shared/anim/turn.js';
import { gazeLead, makeGaze, stepGaze, GAZE } from '/shared/anim/gaze.js';
import { advanceHop, makeHopClock, hopPose, joyLevel, joySpin, joyDance, bestJoy } from '/shared/anim/hop.js';
import { hurtPose, HURT, knockDirs } from '/shared/anim/hurt.js';
import { makeBlink, stepBlink } from '/shared/anim/blink.js';
import { ringOut, PEG_POP, SPRING_BOING, makePegs, stepPegs, PEG_TWANG, SPLASH, inStream, stepSplash } from '/shared/anim/react.js';
import { personaPose, PERSONA, makeStop, stepStop, TURN_STYLE } from '/shared/anim/persona.js';
import { talkOpen, chantOpen, exhaleOpen } from '/shared/anim/mouth.js';
import { makeIdle, stepIdle, IDLE, yawnK } from '/shared/anim/idle.js';
import { makeBump, stepBump, BUMP, makeReverse, stepReverse, REVERSE, makeStart, stepStart, START } from '/shared/anim/bump.js';
// 画面の 3D のカメラの見下ろす角度: 縦横比 from（1.2）以上は base、to（0.6）以下は portrait、その間はなめらかに
export const CAM_EL = { base: 0.98, portrait: 1.25, from: 1.2, to: 0.6 };
import { makeFright, stepFright, makeBackoff, stepBackoff } from '/shared/anim/crowd.js';
const FACE_TAU = 0.05; // 表情の部品の出入りの時定数（秒）。3τ ≈ 0.15 秒で 95%

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const MAX_SEG = 220; // 線分を細かく分けた数の上限（色のグラデーション用）
const ROPE_Y = 0.34;

const LEAVE_SEC = 0.8; // 捕まえたもののお別れの長さ（秒。2D の GHOST_SEC と同じ）

// 自機の影（丸い blob）は自機の Group の子なので、跳ねると一緒に浮いていた。地面（y 0.012）に戻し、高いほど小さく薄く（2D と同じ 1/(1+高さ×0.9)）
export function groundShadow(o) {
  const sh = o.userData.blob; if (!sh) return;
  const h = Math.max(0, o.position.y + (o.userData.body ? o.userData.body.position.y : 0)), k = 1 / (1 + h * 0.9);
  sh.position.y = 0.012 - o.position.y; sh.scale.set(0.9 * k, 1, 0.9 * k); sh.material.opacity = k;
}

export class Renderer3D {
  constructor(renderer) {
    this.r = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.03, 200);
    this.scene.add(this.camera);
    this.garden = new THREE.Group();
    this.scene.add(this.garden);
    this.maxAniso = renderer.capabilities.getMaxAnisotropy();
    this.t = 0;
    this.mode = { scale: 'table', posture: 'seated', h: 0, d: 0, size: 1, inXR: false };

    // 光
    this.hemi = new THREE.HemisphereLight(0xdff4ff, 0x4a6a3a, 1.1);
    this.sun = new THREE.DirectionalLight(0xfff2d6, 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.scene.fog = new THREE.Fog(0xcfe9f5, 20, 70);

    // 庭の地面・枠・台
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(24, 18).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 }));
    this.ground.receiveShadow = true;
    this.frame = M.makeFrame();
    this.table = M.makeTable();
    this.garden.add(this.ground, this.frame, this.table);
    this.sceneries = {};
    this.scenery = null;

    // 動くもの
    this.layer = new THREE.Group(); this.garden.add(this.layer);
    this.red = M.makeRed(); this.blue = M.makeBlue();
    this.layer.add(this.red, this.blue);
    this.auras = [0xffd36b, 0xffd36b].map(() => { const m = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 8, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.8, toneMapped: false })); m.visible = false; this.layer.add(m); return m; });
    this.pegs = []; this.mush = []; this.enemies = []; this.plants = []; this.gems = {}; this.chest = null;

    // ライン（円柱と関節の球をインスタンス描画）
    // 光を受ける材質にして丸みの陰影を出す（色はインスタンスごと）。少し自己発光させて暗い面でも色が沈まないように
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.05, emissive: 0x3a3a3a, emissiveIntensity: 1 });
    this.ropeSeg = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.048, 0.048, 1, 12, 1, true), ropeMat, MAX_SEG); // 細めの芯（近くで見ても板に見えない太さ）
    this.ropeJoint = new THREE.InstancedMesh(new THREE.SphereGeometry(0.048, 12, 8), ropeMat, MAX_SEG + 2);
    this.ropeSeg.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.ropeJoint.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.ropeSeg.frustumCulled = false; this.ropeJoint.frustumCulled = false;
    this.ropeSeg.setColorAt(0, new THREE.Color()); this.ropeJoint.setColorAt(0, new THREE.Color());
    this.ropeGlow = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.11, 1, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff4ff, transparent: true, opacity: 0.18, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }), MAX_SEG); // 外側の淡い光（加算で芯が光って見える）
    this.ropeGlow.frustumCulled = false;
    this.garden.add(this.ropeSeg, this.ropeJoint, this.ropeGlow);

    // テーマの小物（3D にも 2D と同じものを置く。オリジナル）: 夕暮れの睡蓮と蓮、月夜の蛍
    this.props = new THREE.Group(); this.garden.add(this.props);
    // 蛍: 点（Points）は卓上の縮尺で小さな点にしかならなかったので、発光する小さな球＋加算の光の玉にした
    this.fireflies = new THREE.Group(); this.fireflies.visible = false; this.garden.add(this.fireflies);
    this.ffCore = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: 0xf4ffb0, toneMapped: false }), 14);
    this.ffGlow = new THREE.InstancedMesh(new THREE.SphereGeometry(0.36, 14, 10), new THREE.MeshBasicMaterial({ color: 0xc8ff60, transparent: true, opacity: 0.26, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), 14);
    for (const m of [this.ffCore, this.ffGlow]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; this.fireflies.add(m); }
    this.ffM = new THREE.Matrix4(); this.ffV = new THREE.Vector3(); this.ffS = new THREE.Vector3(); this.ffQ = new THREE.Quaternion();
    this.pillars = [];
    // 閉じそうな形の予告（2D と同じ計算）: 薄い面と、触れる場所の広がる輪
    this.previewMat = new THREE.MeshBasicMaterial({ color: 0xfff6c8, transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    this.previewMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.previewMat); this.previewMesh.position.y = 0.06; this.previewMesh.visible = false; this.garden.add(this.previewMesh);
    this.previewRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 8, 40).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffec78, transparent: true, toneMapped: false }));
    this.previewRing.visible = false; this.garden.add(this.previewRing); this.previewKey = '';
    // 今閉じたら捕まるものの金色の輪（最大 40）と「×N」の札
    this.catchRings = new THREE.InstancedMesh(new THREE.TorusGeometry(0.5, 0.05, 6, 28).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd65a, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), 40);
    this.catchRings.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.catchRings.frustumCulled = false; this.catchRings.count = 0; this.garden.add(this.catchRings);
    this.catchBadge = makeTextSprite(); this.catchBadge.visible = false; this.garden.add(this.catchBadge); this.catchN = 0;
    // 演出
    this.fx = [];
    this.parts = { n: 700, i: 0, pos: new Float32Array(700 * 3), col: new Float32Array(700 * 3), vel: new Float32Array(700 * 3), life: new Float32Array(700), max: new Float32Array(700) };
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(this.parts.pos, 3).setUsage(THREE.DynamicDrawUsage));
    pg.setAttribute('color', new THREE.BufferAttribute(this.parts.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.12, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, map: dotTexture() }));
    this.points.frustumCulled = false;
    this.garden.add(this.points);
    this.popPool = Array.from({ length: 10 }, () => makeTextSprite());
    for (const p of this.popPool) { p.visible = false; this.garden.add(p); }
    this.memoryMark = M.makeChest(); this.memoryMark.visible = false; this.garden.add(this.memoryMark);
    this.precision = M.makePlant(); this.precision.visible = false; this.garden.add(this.precision);
    this.precisionRing = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, toneMapped: false }));
    this.precisionRing.visible = false; this.garden.add(this.precisionRing);

    this.tmp = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3(), p: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), d: new THREE.Vector3(), c: new THREE.Color(), cr: new THREE.Color(0xff5a62), cw: new THREE.Color(0xf6eaff), cb: new THREE.Color(0x58b0ff) };
    this.game = null; this.stageKey = '';
    this.happy = 0; // 捕獲の直後に笑顔になる残り時間（秒）
    this.puzzle = 0; // からまりの案内で首をかしげる残り時間（秒）
    this.phew = 0; // ほどいた直後の「ふう」の残り時間（秒）
    this.setTheme('meadow');
    this.place();
  }

  // ───────── 配置 ─────────
  setMode(m) { Object.assign(this.mode, m); this.place(); }
  get s() { return this.mode.scale === 'immersive' && this.mode.inXR ? 0.2 * this.mode.size : 0.04 * this.mode.size; }
  place() {
    const s = this.s, m = this.mode;
    const g = this.garden;
    g.scale.setScalar(s);
    if (m.scale === 'immersive' && m.inXR) {
      g.position.set(0, 0.03 + m.h, -(0.6 + 9 * s + m.d)); // 床の芝と同じ高さにしない（ちらつき防止）
      this.table.visible = false;
    } else {
      // VR 中は実際の目の高さから決める（座っても立っても、庭を少し見下ろす高さ）。測れないときは姿勢の設定
      const baseH = m.inXR && m.eye ? Math.min(1.35, Math.max(0.45, m.eye - 0.58)) : m.posture === 'standing' ? 0.95 : 0.72;
      g.position.set(0, baseH + m.h, -(0.4 + 9 * s + m.d));
      this.table.visible = true;
    }
    // 影のカメラを庭に合わせる
    const c = g.position, sh = this.sun.shadow.camera, R = 15 * s;
    this.sun.position.set(c.x - 8 * s, c.y + 22 * s, c.z + 10 * s);
    this.sun.target.position.copy(c);
    sh.left = -R; sh.right = R; sh.top = R; sh.bottom = -R; sh.near = 0.1 * s; sh.far = 60 * s; sh.updateProjectionMatrix();
    this.points.material.size = 0.14 * s;
    // VR では庭の上に浮かぶ文字（ポップ）を、補足の字（46px）が目から POP_MIN_DEG 度以上に見える大きさにする（tools/vr-text-audit.mjs）。
    // 卓上の庭は 1 単位 4cm なので、そのままでは補足が 0.5〜0.7 度で読めなかった。画面の 3D（VR の外）は今までどおり
    const E = m.eye || (m.posture === 'standing' ? 1.6 : 1.15), dPop = Math.hypot(c.x, c.y + 1.2 * s - E, c.z);
    this.popK = m.inXR ? Math.max(1, (POP_MIN_DEG * Math.PI / 180) * dPop / ((46 / 256) * 1.6 * s)) : 1;
    this.popY0 = 0.4 + 0.8 * this.popK; // 大きくした分だけ持ち上げて、文字の下が地面に沈まないように
    if (this.scenery) this.scenery.position.y = 0;
  }

  /** 通常の 3D 画面のカメラ（盤面全体が収まる位置。前上方から見下ろす） */
  fitCamera(aspect) {
    const cam = this.camera, s = this.s, c = this.garden.position;
    cam.aspect = aspect; cam.fov = 38; cam.updateProjectionMatrix();
    // 見下ろす角度（rad）。縦長の画面では盤が横幅で決まり上下が空くので、真上寄りにして盤を縦に大きく見せる
    const el = CAM_EL.base + (CAM_EL.portrait - CAM_EL.base) * Math.min(1, Math.max(0, (CAM_EL.from - aspect) / (CAM_EL.from - CAM_EL.to)));
    const corners = [[-12.8, -9.8], [12.8, -9.8], [-12.8, 9.8], [12.8, 9.8]].map(([x, z]) => new THREE.Vector3(c.x + x * s, c.y, c.z + z * s));
    const v = new THREE.Vector3();
    const fits = (d) => {
      cam.position.set(c.x, c.y + Math.sin(el) * d, c.z + Math.cos(el) * d);
      cam.lookAt(c.x, c.y, c.z);
      cam.updateMatrixWorld(true);
      let minY = 1, maxY = -1;
      for (const p of corners) { v.copy(p).project(cam); if (Math.abs(v.x) > 0.97) return false; minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); }
      return minY > -0.97 && maxY < 0.97;
    };
    // 二分探索で、盤の四隅が画面に収まる最短の距離
    let lo = 5 * s, hi = 200 * s;
    for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    fits(hi);
    // 上下の余りを均等に（盤の中心を画面の中心へ）
    let minY = 1, maxY = -1;
    for (const p of corners) { v.copy(p).project(cam); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); }
    const off = (minY + maxY) / 2;
    cam.lookAt(c.x, c.y, c.z - off * 9 * s * 0.9);
    cam.updateProjectionMatrix();
  }

  setTheme(theme) {
    if (this.theme === theme) return;
    this.theme = theme;
    const th = M.THEME3[theme];
    M.MAT.capRim.color.setHex(theme === 'moon' ? 0x8ea4c6 : 0x3a2414); // 月夜は地面が暗いので、かさの縁を月明かりの明るい色に
    this.ground.material.map = M.grassTexture(theme, this.maxAniso, this.quality === 'low' ? 1024 : 2048);
    this.ground.material.needsUpdate = true;
    this.frame.material.color.set(th.frame);
    this.hemi.color.set(th.hemi[0]); this.hemi.groundColor.set(th.hemi[1]); this.hemi.intensity = th.hemi[2];
    this.sun.color.set(th.sun); this.sun.intensity = th.sunI;
    this.scene.fog.color.set(th.fog);
    if (this.scenery) this.scene.remove(this.scenery);
    if (!this.sceneries[theme]) this.sceneries[theme] = M.makeScenery(theme);
    this.scenery = this.sceneries[theme];
    this.scene.add(this.scenery);
    this.scene.background = new THREE.Color(th.fog);
  }

  setShadowSize(n) { if (this.sun.shadow.mapSize.x !== n) { this.sun.shadow.mapSize.set(n, n); if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; } } }

  // ───────── ゲームとの対応 ─────────
  setGame(g) {
    this.game = g; this.stageKey = '';
    for (const f of this.fx) this.garden.remove(f.obj);
    this.fx.length = 0;
    this.parts.life.fill(0); this.parts.max.fill(0);
    if (!g) this.syncStage(null);
  }

  syncStage(g) {
    const key = g ? `${g.kind}:${g.def.number}:${g.mode}:${g.bonus ? g.bonus.type : ''}` : 'none';
    if (key === this.stageKey) return;
    this.backoff = null; // 後ずさりの状態は面ごと（syncStage は毎フレーム呼ばれるので、面が変わったときだけ）
    this.stageKey = key;
    this.leaving = new Map();
    if (g) this.setTheme(g.def.theme);
    // テーマの小物を置き直す
    for (const c of [...this.props.children]) { this.props.remove(c); c.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    const theme = g ? g.def.theme : 'meadow';
    this.fireflies.visible = theme === 'moon';
    if (theme === 'dusk') {
      const pad = new THREE.MeshStandardMaterial({ color: 0x4f9a52, roughness: 0.7, side: THREE.DoubleSide });
      const petal = new THREE.MeshStandardMaterial({ color: 0xffbfd7, roughness: 0.5, emissive: 0x402030 });
      for (const [x, y, r, a] of [[2.2, 15.2, 0.42, 0.5], [3.8, 16.1, 0.32, 2.1], [3.4, 14.7, 0.26, 4], [20.8, 2.0, 0.38, 1.2], [22.2, 2.6, 0.28, 3.4]]) {
        const m = new THREE.Mesh(new THREE.CircleGeometry(r, 24, a, Math.PI * 2 - 0.5).rotateX(-Math.PI / 2), pad); m.position.set(x - 12, 0.035, y - 9); this.props.add(m);
      }
      for (const [x, y] of [[2.3, 15.1], [20.9, 1.9]]) {
        const f = new THREE.Group(); f.position.set(x - 12, 0.08, y - 9);
        for (let k = 0; k < 6; k++) { const pm = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 6).scale(1, 0.4, 0.5), petal); const a = (k / 6) * Math.PI * 2; pm.position.set(Math.cos(a) * 0.09, 0.03, Math.sin(a) * 0.09); pm.rotation.set(0, -a, 0.5); f.add(pm); }
        this.props.add(f);
      }
    }
    // 面ごとの背景の目印（2D と同じ種類・同じ場所。練習とボーナスには置かない）
    if (g && g.kind !== 'bonus' && !g.def.lesson) { const { spots, rng } = motifSpots(g.def); for (const sp of spots) { const o = M.makeMotif(sp.kind, rng); o.position.set(sp.x - 12, 0, sp.y - 9); this.props.add(o); } }
    const pegs = g ? g.pegs : [{ x: 12, y: 9 }];
    while (this.pegs.length < pegs.length) { const p = M.makePeg(); this.pegs.push(p); this.layer.add(p); }
    this.pegs.forEach((p, i) => { p.visible = i < pegs.length; if (p.visible) p.position.set(pegs[i].x - 12, 0, pegs[i].y - 9); });
    const nm = g ? g.mush.length : 0;
    while (this.mush.length < nm) { const m = M.makeMush(this.mush.length); this.mush.push(m); this.layer.add(m); }
    const ne = g ? g.enemies : [];
    for (const e of this.enemies) { this.layer.remove(e); M.disposeUnique(e); } // 面ごとに作り直すので、使い捨ての部品は解放する
    this.enemies = ne.map((e) => { const o = e.kind === 'patrol' ? M.makeBeetle() : M.makeBurr(); const f = M.makeFrost(); o.add(f); o.userData.frost = f; this.layer.add(o); return o; });
    for (const w of this.streams || []) { this.layer.remove(w); M.disposeUnique(w); }
    // 流れ: 半透明の水面に、流れる向きへ動く矢印の模様（テクスチャのずらし）
    this.streams = (g ? g.streams : []).map((st) => {
      const tex = streamTexture().clone(); tex.needsUpdate = true;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      const along = st.dx !== 0; tex.repeat.set(along ? st.w / 1.2 : st.h / 1.2, along ? st.h : st.w);
      tex.rotation = st.dx > 0 ? 0 : st.dx < 0 ? Math.PI : st.dy > 0 ? -Math.PI / 2 : Math.PI / 2; tex.center.set(0.5, 0.5);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(st.w, st.h).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, color: 0x9fd0ff, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }));
      m.position.set(st.x + st.w / 2 - 12, 0.03, st.y + st.h / 2 - 9); m.userData.tex = tex; m.userData.st = st;
      this.layer.add(m); return m;
    });
    for (const b of this.blooms || []) { this.layer.remove(b); M.disposeUnique(b); }
    for (const s of this.springs || []) { this.layer.remove(s); M.disposeUnique(s); }
    this.springs = (g ? g.springs || [] : []).map((s) => { const o = M.makeSpring(); o.position.set(s.x - 12, 0, s.y - 9); this.layer.add(o); return o; });
    this.blooms = (g ? g.blooms : []).map((b) => { const o = M.makeBloom(); o.position.set(b.x - 12, 0, b.y - 9); this.layer.add(o); return o; });
    const np = g ? g.plants.length : 0;
    while (this.plants.length < np) { const p = M.makePlant(); this.plants.push(p); this.layer.add(p); }
    this.plants.forEach((p, i) => { p.visible = i < np; if (p.visible) p.position.set(g.plants[i].x - 12, 0, g.plants[i].y - 9); });
    if (this.chest) { this.layer.remove(this.chest); M.disposeUnique(this.chest); this.chest = null; }
    for (const k of Object.keys(this.gems)) { this.layer.remove(this.gems[k]); M.disposeUnique(this.gems[k]); delete this.gems[k]; }
  }

  onEvents(ev, g) {
    for (const e of ev) {
      if (e.type === 'capture') {
        if (e.items.length) { this.joy = joyLevel(e.items.length, g.chain) /* れんさで段々大きく */; this.happy = this.joy.happy; if (this.joy.big) for (const p of [g.red, g.blue]) this.burst(p.x, p.y, 0xfff2a0, 24); } // 1 匹は少し、8 匹以上は大喜び（きらめき）
        this.fillFx(e.poly, e.items.length ? 0xfff2b0 : 0xffffff, e.items.length ? 0.6 : 0.3, 0.8);
        for (const it of e.items) {
          // 捕まえたもののお別れ（2D の drawGhost と同じ動き）: 消さずに LEAVE_SEC 秒だけ動かす
          if (it.kind === 'mush' || it.kind === 'patrol' || it.kind === 'chaser') (this.leaving || (this.leaving = new Map())).set((it.kind === 'mush' ? 'm' : 'e') + it.id, { t: 0, x: it.x, y: it.y });
          const col = it.kind === 'mush' ? 0xffcf6b : it.kind === 'plant' ? 0x9cff8a : it.kind === 'gem' ? new THREE.Color(MARKS[it.mark].color).getHex() : it.kind === 'chest' ? 0xffe28a : 0xff8a8a;
          this.burst(it.x, it.y, col, it.kind === 'chest' ? 50 : 18);
        }
        if (e.points > 0) { const c = centroid(e.poly); this.pop(c.x, c.y, `+${e.points}`, e.mult > 1 ? `×${e.mult.toFixed(2)}` : ''); }
      } else if (e.type === 'chest') {
        // 宝箱を見つけたら光の柱
        const mat = new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide });
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 7, 20, 1, true).translate(0, 3.5, 0), mat); m.position.set(e.x - 12, 0, e.y - 9);
        this.garden.add(m); this.pillars.push({ m, mat, t: 0, life: 1.8 });
      } else if (e.type === 'hint') this.fillFx(e.poly, e.tooBig ? 0xffaa5a : 0x5adcff, 0.45, 1.4, true);
      else if (e.type === 'miss') { const p = e.who === 'blue' ? g.blue : g.red; this.burst(p.x, p.y, 0xff5050, 50); for (let k = 0; k < 2; k++) this.ringFx(p.x, p.y, 0xff5a5a, k * 0.15); this.knockDir = knockDirs(g, e); } // 画面全体の光は VR で強すぎるので、自機のまわりに赤い輪を 2 重に
      else if (e.type === 'plant') { const p = g.plants[e.id]; this.pop(p.x, p.y, `+${e.heal}`, 'エネルギー', '#aaffaa'); }
      else if (e.type === 'gemsOut' && g.chest) this.burst(g.chest.x, g.chest.y, 0xfff6b0, 60);
      else if (e.type === 'freeze') { const b = g.blooms[e.id]; if (b) this.pop(b.x, b.y - 0.6, 'ストップ！', `${C.freezeSec}びょう`, '#bfe3ff'); } // 2D と同じ文字（3D にはなかった）
      else if (e.type === 'spring') { const s = g.springs && g.springs[e.id]; if (s) this.pop(s.x, s.y - 0.6, 'ぴょん！', '', '#d9ff9a'); }
      else if (e.type === 'bloom') { const b = g.blooms[e.id]; if (b) this.pop(b.x, b.y - 0.6, 'さいた！', '', '#cfe8ff'); }
      else if (e.type === 'powerEnd') this.pop((g.red.x + g.blue.x) / 2, (g.red.y + g.blue.y) / 2 - 0.8, 'むてき おわり', '', '#ffe9b0');
      else if (e.type === 'hurry') this.pop(12, 8, `あと ${C.hurrySec}びょう！`, '', '#ff9a7a');
      else if (e.type === 'tangleHint') { this.puzzle = 2.4; this.pop(Math.min(21, Math.max(3, e.x)), Math.max(1.6, e.y - 1.2), 'からまった？', 'あかとあおを くっつけると ほどける', '#ffe9a8', 3.4); } // 2 人は首をかしげる。長く掛けたまま囲めないときの案内
      else if (e.type === 'unfreeze') { this.unfreezeEl = 0; for (const en of g.enemies) if (en.alive) this.burst(en.x, en.y, 0xbfe3ff, 14); } // 止まっていた敵が動き出す（脚をばたつかせ、イガ火は体を振る）
      else if (e.type === 'untangle') { this.phew = 1.0; this.pop(Math.min(22, Math.max(2, e.x)), Math.max(1.4, e.y - 1), 'ほどけた', e.n === 1 ? 'くい1ぽんでは かこめない' : '', '#d8f0ff'); } // からまったラインをほどいた（2 人は「ふう」とほっとした顔）
      else if (e.type === 'huddle') this.pop(Math.min(21.4, Math.max(2.6, e.x)), Math.min(16.4, Math.max(1.6, e.y - 1)), 'あつまれ〜', 'のこり ' + e.n, '#ffd27a'); // なかまよび
      else if (e.type === 'corner') this.pop(Math.min(21.6, Math.max(2.4, e.x)), Math.min(16.4, Math.max(1.6, e.y)), 'かど！', '', '#9fe8ff'); // 角で閉じた
      else if (e.type === 'chain') this.pop(e.x, e.y - 1.8, `${e.n}れんさ！`, `+${e.extra}`, ['#ffffff', '#ffe38a', '#ffb86b', '#ff8ad0', '#9fe8ff'][e.n - 1]);
      else if (e.type === 'power') { for (const p of [g.red, g.blue]) for (let k = 0; k < 2; k++) this.ringFx(p.x, p.y, 0xffd36b, k * 0.18); this.pop((g.red.x + g.blue.x) / 2, (g.red.y + g.blue.y) / 2, 'むてき！', '', '#ffe38a'); }
      else if (e.type === 'clear') this.clearBloom();
      else if (e.type === 'bonusEnd' && e.great) this.fireworks();
      else if (e.type === 'bonusHit') { this.burst(e.x, e.y, 0xfff6b0, 50); this.pop(e.x, e.y, `+${e.points}`, ''); }
    }
  }

  fillFx(poly, color, op, life, pulse = false) {
    const shape = new THREE.Shape(poly.map((p) => new THREE.Vector2(p.x - 12, -(p.y - 9))));
    const geo = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
    const mesh = new THREE.Mesh(geo, mat); mesh.position.y = 0.05; mesh.renderOrder = 2;
    const edgePts = poly.map((p) => new THREE.Vector3(p.x - 12, 0.08, p.y - 9)); edgePts.push(edgePts[0].clone());
    const edge = new THREE.Line(new THREE.BufferGeometry().setFromPoints(edgePts), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, toneMapped: false }));
    const obj = new THREE.Group(); obj.add(mesh, edge);
    this.garden.add(obj);
    this.fx.push({ obj, mat, emat: edge.material, op, life, t: 0, pulse });
  }

  burst(x, y, color, n, dust = false) {
    const P = this.parts, c = this.tmp.c.set(color);
    for (let k = 0; k < n; k++) {
      const i = P.i; P.i = (P.i + 1) % P.n;
      // dust: 土ぼこりの輪（着地・壁）。地面すれすれを輪に広がり、すぐ消える
      const a = dust ? (k / n) * TAU + Math.random() * 0.3 : Math.random() * TAU, sp = dust ? 1 + Math.random() * 0.8 : 1.5 + Math.random() * 4, up = dust ? 0.6 + Math.random() * 0.6 : 2 + Math.random() * 4;
      P.pos[i * 3] = x - 12 + (dust ? Math.cos(a) * 0.3 : 0); P.pos[i * 3 + 1] = dust ? 0.06 : 0.4; P.pos[i * 3 + 2] = y - 9 + (dust ? Math.sin(a) * 0.3 : 0);
      P.vel[i * 3] = Math.cos(a) * sp; P.vel[i * 3 + 1] = up; P.vel[i * 3 + 2] = Math.sin(a) * sp;
      P.col[i * 3] = c.r; P.col[i * 3 + 1] = c.g; P.col[i * 3 + 2] = c.b;
      P.life[i] = 0; P.max[i] = dust ? 0.35 + Math.random() * 0.15 : 0.6 + Math.random() * 0.6;
    }
  }

  pop(x, y, text, sub, color, life = 1.3) {
    const sp = this.popPool.find((p) => !p.visible) || this.popPool[0];
    drawTextSprite(sp, text, sub, color);
    const k = this.popK || 1; sp.scale.set(3.2 * k, 1.6 * k, 1);
    sp.visible = true; sp.userData.t = 0; sp.userData.life = life; sp.userData.x = x - 12; sp.userData.z = y - 9;
  }

  // ───────── 描画 ─────────
  /** 捕まえたもののお別れ: キノコの子は笑って 2 回跳ね、後半にくるりと回って小さくなる。敵はぐるぐる回って縮む（見た目だけ） */
  leaveAnim(o, key, dt, isMush) {
    const L = this.leaving && this.leaving.get(key);
    if (!L || L.t >= LEAVE_SEC) return;
    L.t += dt;
    const u = Math.min(1, L.t / LEAVE_SEC), shrink = u < 0.6 ? 1 : Math.max(0.001, 1 - (u - 0.6) / 0.4);
    o.visible = true;
    o.position.set(L.x - 12, 0, L.y - 9);
    o.scale.setScalar(shrink);
    const ud = o.userData;
    if (isMush) {
      ud.body.position.set(0, Math.abs(Math.sin(u * Math.PI * 2)) * 0.9 * (1 - u * 0.5) + u * 0.5, 0);
      ud.body.scale.set(1, 1, 1);
      o.rotation.y = u > 0.5 ? (u - 0.5) * 2 * Math.PI * 2 : 0;
      // うれしい顔: 目を丸く開き、大きなにっこり口（細めた目と「お」の口は眠そう／ぼんやりに見えた）
      for (const e of ud.eyes) e.scale.set(0.5, 0.55, 0.45);
      ud.smile.visible = true; ud.smile.scale.setScalar(0.6); ud.oh.visible = false;
    } else {
      o.rotation.y += dt * 18;
      ud.body.position.set(0, u * 0.4, 0);
      if (ud.frost) ud.frost.visible = false;
    }
  }

  render(g, alpha, dt, camera) {
    this.t += dt;
    const t = this.t;
    this.syncStage(g);
    const ip = (o, out) => { out.x = lerp(o.px, o.x, alpha); out.y = lerp(o.py, o.y, alpha); return out; };
    const a = { x: 0, y: 0 }, b = { x: 0, y: 0 };
    if (!g) {
      a.x = 12 + Math.cos(t * 0.6) * 5; a.y = 9 + Math.sin(t * 0.6) * 3.5; b.x = 24 - a.x; b.y = 18 - a.y;
      this.placeActor(this.red, a, a, t, false); this.placeActor(this.blue, b, b, t + 1, false);
      for (const m of this.mush) m.visible = false;
      this.updateRope([a, b], t);
    } else {
      ip(g.red, a); ip(g.blue, b);
      const show = g.phase !== 'miss' || Math.floor(t * 8) % 2 === 1;
      const blink = g.invulnT > 0 && Math.floor(t * 12) % 2 === 0;
      this.red.visible = show && !blink; this.blue.visible = show && !blink;
      const bj = bestJoy(g, this.seenBest); // 自己ベスト更新で 2 人が大喜び（きらめきつき）
      if (bj) { this.seenBest = g.newBest; this.joy = bj; this.happy = bj.happy; for (const p of [g.red, g.blue]) this.burst(p.x, p.y, 0xfff2a0, 24); }
      this.lastDt = dt; if (this.unfreezeEl != null) this.unfreezeEl += dt; this.happy = Math.max(0, this.happy - dt); this.phew = Math.max(0, this.phew - dt); this.puzzle = Math.max(0, this.puzzle - dt);
      this.hurtP = hurtPose(g.phase === 'miss' ? (g.phaseLen - g.phaseT) / 60 : 99, C.missSec); // ミスのつぶれ・はね上がり・減速する回転
      const mood = g.phase === 'miss' || g.phase === 'gameover' ? 'hurt' : this.happy > 0 || g.powerT > 0 || g.phase === 'clear' || g.phase === 'complete' ? 'happy' : this.phew > 0 ? 'phew' : this.puzzle > 0 ? 'puzzled' : 'normal';
      // 待ちぼうけ（2D と同じ）: 2 人とも 4 秒動かないと相手のほうを向き、7 秒を過ぎると交互にあくび
      const still = (o) => Math.hypot(o.x - o.px, o.y - o.py) < 1e-4;
      this.idleT = (g.phase === 'play' || g.phase === 'bonus') && still(g.red) && still(g.blue) ? (this.idleT || 0) + dt : 0;
      const idle = (k) => { if (mood !== 'normal' || this.idleT < 4) return null; return yawnK(this.idleT, k ? 29 : 11) > 0.02 ? 'yawn' : 'look'; }; // あくびは種つきの乱数の予定（2 人別々）
      // こわがり（2D と同じ）: 動いている敵が 2.4 単位以内なら、その自機だけ目を見開き「お」の口で震え、止まっていれば敵のほうへ向く
      const threat = (o) => { if (mood !== 'normal' || g.invulnT > 0 || g.freezeT > 0 || !(g.phase === 'play' || g.phase === 'bonus')) return null; let best = null; for (const e of g.enemies || []) { if (!e.alive) continue; const d = Math.hypot(e.x - o.x, e.y - o.y); if (d < 2.4 && (!best || d < best.d)) best = { d, x: e.x, y: e.y }; } return best; };
      const tr = threat(g.red), tb = threat(g.blue);
      const fearMood = (o, th) => { const vx = o.x - o.px, vy = o.y - o.py; return Math.hypot(vx, vy) > 1e-4 && vx * (th.x - o.x) + vy * (th.y - o.y) < 0 ? 'grumpy' : 'scared'; }; // 敵から離れる向きに動いているときは「むっ」とした顔（2D と同じ）
      this.placeActor(this.red, a, { x: g.red.x - g.red.px, y: g.red.y - g.red.py }, t, true, tr ? fearMood(g.red, tr) : mood, tr ? 'face' : idle(0), tr || b);
      this.placeActor(this.blue, b, { x: g.blue.x - g.blue.px, y: g.blue.y - g.blue.py }, t + 1.3, true, tb ? fearMood(g.blue, tb) : mood, tb ? 'face' : idle(1), tb || a);
      const pw = g.powerT > 0;
      this.auras[0].visible = this.auras[1].visible = pw;
      if (pw) { this.auras[0].position.set(a.x - 12, 0.3, a.y - 9); this.auras[1].position.set(b.x - 12, 0.3, b.y - 9); const s = 1 + 0.1 * Math.sin(t * 12); this.auras[0].scale.setScalar(s); this.auras[1].scale.setScalar(s); }
      // 杭（掛かっている杭は光る）
      const on = new Set(g.rope.anchors.map((x) => x.peg));
      if (this.pegSt && this.pegSt.g !== g.def) this.pegSt = null;
      this.pegSt = this.pegSt || Object.assign(makePegs(), { g: g.def }); const pel = stepPegs(this.pegSt, on, this.lastDt || 1 / 60); // ラインが掛かった杭はぷるんとふくらむ
      this.pegs.forEach((p, i) => { p.userData.glow.material.opacity = on.has(i) ? 0.5 + 0.3 * Math.sin(t * 8) : 0; p.userData.glow.visible = on.has(i); /* 不透明度 0 でも描画の呼び出しは数えられるので隠す */ const r = ringOut(pel.get(i), PEG_POP); p.scale.set(1 + r, 1 - r * 0.4, 1 + r); p.rotation.z = ringOut(this.pegSt.off.get(i), PEG_TWANG); /* 外れた杭ははじかれて根もとを軸に揺れる */ });
      // 回収対象
      const tmp = { x: 0, y: 0 };
      this.fright = this.fright || makeFright(); // 驚きは近い子から 0.15 秒遅れて仲間へ伝わる
      const fr = stepFright(this.fright, g.mush, (m) => !(g.huddleRole && g.huddleRole(m)) && Math.min(Math.hypot(a.x - m.x, a.y - m.y), Math.hypot(b.x - m.x, b.y - m.y)) < 2.6, dt);
      const hopeIds = (g.phase === 'play' || g.phase === 'bonus') ? previewHopeIds(g) : new Set(); // 予告の形に入った子は「つかまえて〜」と期待する（2D と同じ）
      this.mush.forEach((o, i) => {
        const m = g.mush[i];
        o.visible = !!m && m.alive;
        if (!o.visible) { o.userData.notes.forEach((n) => { n.visible = false; }); o.userData.sparks.forEach((n) => { n.visible = false; }); if (m) this.leaveAnim(o, 'm' + i, dt, true); return; }
        o.scale.setScalar(1);
        ip(m, tmp);
        o.position.set(tmp.x - 12, 0, tmp.y - 9);
        const fv = 0.82 + 0.36 * ((i * 0.618) % 1), av = 0.8 + 0.4 * ((i * 0.377 + 0.5) % 1); // 1 匹ずつ跳ねの速さ・高さを変える
        const hop = Math.abs(Math.sin(t * 3.2 * fv + i * 1.7));
        o.userData.body.position.y = hop * 0.12 * av;
        o.userData.body.scale.set(1 + (0.12 - hop * 0.12), 1 - (0.12 - hop * 0.12), 1 + (0.12 - hop * 0.12));
        // 近い自機のほうを向き、近づくと目を見開いて「お」の口で震える（2D と同じ驚き）。ふだんはときどきまばたき
        const da = Math.hypot(a.x - tmp.x, a.y - tmp.y), db = Math.hypot(b.x - tmp.x, b.y - tmp.y);
        const role = g.huddleRole ? g.huddleRole(m) : null; // なかまよび: 呼ぶ子は大きな笑顔で高く跳ね、寄る子は集まる先を向いて速く跳ねる
        const hope = !role && hopeIds.has(m.id);
        const near = da < db ? a : b, dn = Math.min(da, db), scared = !role && !hope && (dn < 2.6 || fr.relayed.has(m.id));
        const face = role === 'walk' ? Math.atan2(g.huddleAt.x - tmp.x, g.huddleAt.y - tmp.y) : Math.atan2(near.x - tmp.x, near.y - tmp.y);
        // 向きの目標は経過時間でなめらかに追う（相手への角度の半分を向くので、相手が真後ろを横切ると目標が 1 フレームで 180° 変わり、向きが飛んでいた）
        const tgt = scared || hope || role === 'walk' ? face : face * 0.5;
        o.userData.faceY = turnToward(o.userData.faceY ?? tgt, tgt, dt, scared ? 14 : 8);
        o.rotation.y = o.userData.faceY + (scared ? Math.sin(t * 40 + i) * 0.08 : role === 'walk' ? 0 : Math.sin(t * 0.7 + i) * 0.4);
        if (role) { const h2 = Math.abs(Math.sin(t * (role === 'walk' ? 7 : 5) + i * 1.7)); o.userData.body.position.y = h2 * (role === 'call' ? 0.2 : 0.14); }
        if (hope) { const h2 = Math.abs(Math.sin(t * 6 + i * 1.7)); o.userData.body.position.y = h2 * 0.16; } // 予告の形の中: 自機を見て小刻みに跳ねる
        const blink = !scared && !role && !hope && ((t + i * 0.83) % 3.4) < 0.12;
        for (const e of o.userData.eyes) e.scale.set(0.45 * (scared || hope ? 1.25 : 1), 0.45 * (scared ? 1.35 : hope ? 1.25 : blink ? 0.12 : 1), 0.45);
        o.userData.smile.visible = !scared && role !== 'call'; o.userData.smile.scale.setScalar(hope ? 0.6 : 0.32); o.userData.oh.visible = scared || role === 'call'; /* 呼ぶ子は「あつまれ〜」の 4 音節で丸い口を開け閉め */ if (role === 'call') o.userData.oh.scale.set(0.5, 0.75 * chantOpen(t, i * 0.37), 0.4); else o.userData.oh.scale.set(0.4, 0.5, 0.4);
        o.userData.notes.forEach((s, k) => { // ♪ は上がりながら小さくなる（2D と同じ）
          s.visible = role === 'call' || (role === 'walk' && k === 0);
          if (!s.visible) return;
          const u = (t * 0.9 + k * 0.5 + i * 0.13) % 1;
          s.position.set(role === 'call' ? (k ? -0.26 : 0.26) : 0, 0.6 + u * 0.5, role === 'call' ? 0 : -0.3);
          s.scale.setScalar(0.34 * (1 - u * 0.6));
        });
        o.userData.sparks.forEach((s, k) => { // 予告の形の中: 頭の上で交互に光るきらめき（見下ろしの卓上では顔がほとんど写らないため）
          s.visible = hope; if (!hope) return;
          const a2 = 0.5 + 0.5 * Math.sin(t * 9 + k * Math.PI + i);
          s.position.set(k ? 0.3 : -0.3, 0.8 + 0.06 * k, 0); s.scale.setScalar(0.3 + 0.24 * a2);
        });
        if (scared) { o.userData.body.position.y = 0.02; o.userData.body.scale.set(1, 1, 1); }
        { const ga = -gustAt(t, this.theme, tmp.x), yw = o.rotation.y; o.userData.body.rotation.x = -ga * Math.sin(yw); o.userData.body.rotation.z = ga * Math.cos(yw); } // 庭を渡る風: 世界の z 軸まわりの傾きを、向き yw の体の軸に直す
        this.backoff = this.backoff || makeBackoff(); const bo = stepBackoff(this.backoff, i, scared, tmp.x - near.x, tmp.y - near.y, dt); o.position.x += bo.x; o.position.z += bo.y; /* 驚いた子は自機と反対へ少し後ずさる（見た目だけ） */
      });
      // 敵
      this.enemies.forEach((o, i) => {
        const e = g.enemies[i];
        o.visible = e.alive;
        if (!e.alive) { this.leaveAnim(o, 'e' + i, dt, false); return; }
        o.scale.setScalar(1);
        ip(e, tmp);
        o.position.set(tmp.x - 12, 0, tmp.y - 9);
        o.rotation.y = -e.h + Math.PI / 2;
        o.userData.frost.visible = g.freezeT > 0;
        if (g.freezeT > 0) return; // 止まっている間は動かない
        if (e.kind === 'patrol') {
          // 三脚歩行（2D と同じ shared/anim/gait.js）: 進んだ距離で脚を運び、体は 1 歩ごとに小さく上下する
          const gs = (o.userData.gait = o.userData.gait || makeGait()), ph = advanceGait(gs, tmp.x, tmp.y);
          const sg = struggle(this.unfreezeEl ?? 9); o.rotation.y += sg.body; /* 凍りが解けた直後は脚をばたつかせ体を振る */
          for (const l of o.userData.legs || []) { const lg = tripodLeg(ph + sg.leg, l.userData.i, l.userData.sd, undefined, strobeFade(gs.dph)); l.position.z = l.userData.z + lg.pos; l.position.y = 0.08 + lg.lift * 0.07; l.rotation.z = l.userData.sd * (1.1 - lg.lift * 0.35); }
          o.userData.body.position.y = Math.abs(Math.sin(ph * Math.PI * 2)) * 0.02;
        }
        else {
          const rl = (o.userData.roll = o.userData.roll || makeRoll()); o.userData.spikes.rotation.set(advanceRoll(rl, tmp.x, tmp.y), 0, 0); /* 進む向き（ローカル +z）へ、進んだ距離 ÷ 半径だけ転がる */
          const sg = struggle(this.unfreezeEl ?? 9); o.rotation.y += sg.body * 2; o.userData.body.position.y = burrBob(t + i, rl.a, 0.05); /* 上下の揺らぎは転がった角度でも進む（速いほど速い）。前はこの行がコメントの中に入っていて上下していなかった */
          // 表情: 自機が 3 単位以内だと眉がつり上がり目を細めて震える（怒り顔）。ふだんはときどきまばたき
          const dn = Math.min(Math.hypot(a.x - tmp.x, a.y - tmp.y), Math.hypot(b.x - tmp.x, b.y - tmp.y)), mad = dn < 3;
          const blink = !mad && ((t + i * 1.3) % 2.9) < 0.12;
          for (const br of o.userData.brows || []) { br.rotation.z = br.userData.sd * (mad ? 0.75 : 0.3); br.position.y = mad ? 0.575 : 0.6; }
          for (const ey of o.userData.eyes || []) ey.scale.y = mad ? 0.6 : blink ? 0.12 : 1;
          if (o.userData.frown) o.userData.frown.scale.set(mad ? 1.05 : 0.8, mad ? 1.05 : 0.8, 1);
          if (mad) o.userData.body.position.x = Math.sin(t * 50 + i) * 0.02; else o.userData.body.position.x = 0;
        }
      });
      for (const w of this.streams || []) w.userData.tex.offset.x = -(t * 1.6 / 1.2) % 1; // 流れる向きへ動かす
      // ばね草: 踏まれた直後は縮み、休みの間に揺れながら伸びる
      (this.springs || []).forEach((o, i) => { const s = g.springs[i]; if (!s) return; const u = s.cool > 0 ? s.cool / Math.round(C.springCoolSec * 60) : 0; o.userData.coil.scale.y = u > 0 ? 1 - ringOut((1 - u) * C.springCoolSec, SPRING_BOING) : 1 + Math.sin(t * 2.4 + i) * 0.04; }); // 乗ると縮んでから伸びて、ぼよんと戻る
      // ばね草で跳ねている自機は弧の形に持ち上げる（見た目だけ）
      // ため → 伸びて飛ぶ → 着地でつぶれる（shared/anim/hop.js）。縦横の倍率は placeActor の体のつぶれに掛ける
      this.hopClk = this.hopClk || [makeHopClock(), makeHopClock()];
      [this.red, this.blue].forEach((o, k) => { const hn = Math.round(C.springSec * 60), was = this.hopClk[k].el, ps = advanceHop(this.hopClk[k], g.hops && g.hops[k], hn, this.lastDt || 1 / 60), now = this.hopClk[k].el; if (was != null && was < hn / 60 && now != null && now >= hn / 60) { const p = k ? g.blue : g.red; this.burst(p.x, p.y, 0xe8dcb4, 12, true); o.userData.landKick = 1; } const pz = ps.y === 0 && ps.sx === 1 && ps.sy === 1 && this.happy > 0 && this.joy ? hopPose(this.joy.happy - this.happy, this.joy.sec, this.joy.cheer) : ps; o.position.y = pz.y; o.userData.hopPose = pz; groundShadow(o); }); // 捕まえた瞬間は小さく跳ねる（決めのポーズ）
      // 盤の端にぶつかると縦につぶれて横に広がり、壁と反対へ少し跳ね返る（見た目だけ）
      // ミスでは、ぶつかった敵と反対へ飛ばされ、終わりに元の位置へ戻る（見た目だけ）
      if (g.phase === 'miss' && this.hurtP && this.knockDir) [this.red, this.blue].forEach((o, k) => { const kd = this.knockDir[k]; if (!kd) return; o.position.x += kd.x * HURT.knock * this.hurtP.kb; o.position.z += kd.y * HURT.knock * this.hurtP.kb; });
      this.bumpSt = this.bumpSt || [makeBump(), makeBump()];
      // 流れに入った瞬間: しぶきと、縦につぶれてぷるんと戻る（2D と同じ SPLASH）
      this.splSt = this.splSt || [{}, {}];
      [this.red, this.blue].forEach((o, k) => { const p = k ? g.blue : g.red; if (stepSplash(this.splSt[k], g.phase === 'play' || g.phase === 'bonus' ? inStream(g.streams, p) : null, this.lastDt || 1 / 60)) this.burst(p.x, p.y, 0xa8dcff, 14); const r = ringOut(this.splSt[k].el, SPLASH); if (r) o.userData.body.scale.set(o.userData.body.scale.x * (1 + 0.6 * r), o.userData.body.scale.y * (1 - r), o.userData.body.scale.z * (1 + 0.6 * r)); });
      [this.red, this.blue].forEach((o, k) => { const bp = stepBump(this.bumpSt[k], k ? g.blue : g.red, C.playerRadius, 24, 18, this.lastDt || 1 / 60); if (this.bumpSt[k].el === 0) { const p = k ? g.blue : g.red; this.burst(p.x, p.y, 0xe8dcb4, 6, true); } if (!(bp.k > 0)) return; o.position.x += bp.nx * bp.off; o.position.z += bp.ny * bp.off; const b = o.userData.body; b.scale.y *= 1 - BUMP.squash * 0.8 * bp.k; b.scale.x *= 1 + BUMP.squash * 0.5 * bp.k; b.scale.z *= 1 + BUMP.squash * 0.5 * bp.k; });
      // 月光花
      (this.blooms || []).forEach((o, i) => { const b = g.blooms[i]; if (!b) return; o.userData.sprout.visible = b.alive; o.userData.halo.visible = b.alive; o.userData.halo.material.opacity = 0.18 + 0.08 * Math.sin(t * 3); if (b.alive) o.userData.flower.rotation.y = t * 0.4; });
      // 植物
      this.plants.forEach((o, i) => {
        const p = g.plants[i]; if (!p) return;
        const u = o.userData;
        u.seed.visible = p.grow === 0; u.sprout.visible = p.grow > 0;
        u.sprout.scale.setScalar(p.grow === 1 ? 0.6 : 1);
        u.flower.visible = p.grow === 2; u.bud.visible = p.grow === 1;
        u.sprout.rotation.z = -gustAt(t, this.theme, p.x); // 庭を渡る風（キノコの子と同じ向き）。three は z 軸の正の回転で上が −x へ倒れるので符号を反転
        if (p.grow === 2) u.flower.rotation.y = t * 0.3;
      });
      // 宝箱・宝
      if (g.chest && !this.chest) { this.chest = M.makeChest(); this.chest.position.set(g.chest.x - 12, 0, g.chest.y - 9); this.layer.add(this.chest); }
      if (this.chest && g.chest) {
        const open = Math.min(1, g.chest.t / 48);
        this.chest.userData.hinge.rotation.x = -open * 1.9;
        this.chest.userData.light.intensity = open * 3;
      }
      for (const gm of g.gems) {
        if (!this.gems[gm.id]) { this.gems[gm.id] = M.makeGem(gm.mark); this.layer.add(this.gems[gm.id]); }
        const o = this.gems[gm.id];
        o.visible = gm.alive;
        if (!gm.alive) continue;
        ip(gm, tmp);
        o.position.set(tmp.x - 12, 0, tmp.y - 9);
        o.userData.mesh.rotation.y = t * 2 + gm.id;
        o.userData.mesh.position.y = 0.45 + Math.sin(t * 4 + gm.id) * 0.06;
      }
      // ボーナスの目印
      const bn = g.kind === 'bonus' ? g.bonus : null;
      this.memoryMark.visible = !!(bn && bn.type === 'memory' && bn.showT > 0);
      if (this.memoryMark.visible) { this.memoryMark.position.set(bn.spot.x - 12, 0, bn.spot.y - 9); this.memoryMark.userData.light.intensity = 2; }
      const pr = bn && bn.type === 'precision' && bn.k < bn.def.targets.length;
      this.precision.visible = this.precisionRing.visible = !!pr;
      if (pr) {
        const tg = bn.def.targets[bn.k], rr = Math.sqrt(bn.def.maxArea / Math.PI);
        this.precision.position.set(tg.x - 12, 0, tg.y - 9);
        Object.assign(this.precision.userData, {}); this.precision.userData.seed.visible = false; this.precision.userData.bud.visible = false;
        this.precisionRing.position.set(tg.x - 12, 0.04, tg.y - 9); this.precisionRing.scale.setScalar(rr);
      }
      this.updateRope([a, ...g.rope.anchors.map((x) => g.pegs[x.peg]), b], t);
      // 閉じそうな形の予告
      const pv = (g.phase === 'play' || g.phase === 'bonus') ? closePreview([a, ...g.rope.anchors.map((x) => g.pegs[x.peg]), b], C.minLoopArea) : null;
      this.previewMesh.visible = this.previewRing.visible = !!pv;
      if (pv) {
        const key = pv.poly.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(';');
        if (key !== this.previewKey) { this.previewKey = key; this.previewMesh.geometry.dispose(); this.previewMesh.geometry = new THREE.ShapeGeometry(new THREE.Shape(pv.poly.map((p) => new THREE.Vector2(p.x - 12, -(p.y - 9))))).rotateX(-Math.PI / 2); }
        this.previewMat.opacity = 0.26 + 0.26 * (1 - pv.d / 1.6) * (0.75 + 0.25 * Math.sin(t * 8));
        const u = (t * 1.6) % 1; this.previewRing.position.set(pv.c.x - 12, 0.12, pv.c.y - 9); this.previewRing.scale.setScalar(0.3 + u * 0.45); this.previewRing.material.opacity = 1 - u;
      }
      const got = pv ? previewCatch(g, pv.poly) : [];
      const nr = Math.min(40, got.length), k = 1 + 0.12 * Math.sin(t * 8);
      for (let i = 0; i < nr; i++) { this.ffM.makeScale(k, 1, k).setPosition(got[i].x - 12, 0.1, got[i].y - 9); this.catchRings.setMatrixAt(i, this.ffM); }
      this.catchRings.count = nr; this.catchRings.instanceMatrix.needsUpdate = true;
      this.catchBadge.visible = got.length > 0;
      if (got.length) {
        if (got.length !== this.catchN) { this.catchN = got.length; drawTextSprite(this.catchBadge, `×${got.length}`, '', '#ffd65a'); }
        const kb = this.popK || 1; this.catchBadge.scale.set(3.2 * kb, 1.6 * kb, 1); // ポップと同じ大きさ（VR では見える角度に合わせて大きく）
        this.catchBadge.position.set(pv.c.x - 12, 1.4 + 0.8 * kb + 0.08 * Math.sin(t * 5), pv.c.y - 9);
      }
    }
    // 練習 1 の盤上の案内（2D と同じ: 杭がまだなら杭を指す矢印、掛けたら横切る説明。ひらがなのみ）
    this.updateLessonGuide(g, t);
    // 蛍・光の柱
    if (this.fireflies.visible) {
      for (let i = 0; i < 14; i++) {
        this.ffV.set(((i * 7.3 + Math.sin(t * 0.3 + i) * 1.5 + 24) % 24) - 12, 0.7 + Math.sin(t * 1.1 + i * 2.3) * 0.35, ((i * 4.1 + Math.cos(t * 0.37 + i * 1.7) * 1.2 + 18) % 18) - 9);
        const blink = Math.max(0.15, Math.sin(t * 2.1 + i * 1.9)) ; // ゆっくり明滅（消えきらない）
        this.ffS.setScalar(blink); this.ffM.compose(this.ffV, this.ffQ, this.ffS);
        this.ffCore.setMatrixAt(i, this.ffM); this.ffGlow.setMatrixAt(i, this.ffM);
      }
      this.ffCore.instanceMatrix.needsUpdate = true; this.ffGlow.instanceMatrix.needsUpdate = true;
    }
    // 金色の輪（強化の始まり）: 地面すれすれに広がって消える
    for (let i = (this.rings || []).length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.t += dt; const u = (r.t - r.delay) / 0.8;
      r.m.visible = u > 0; if (u <= 0) continue;
      r.m.scale.setScalar(0.4 + u * 3.2); r.mat.opacity = 0.9 * (1 - u);
      if (u >= 1) { this.garden.remove(r.m); r.mat.dispose(); this.rings.splice(i, 1); }
    }
    if (this.fw) this.updateFireworks(dt);
    // 面クリアの花（盤いっぱいに少しずつ遅れて咲き、ふわっと消える）
    for (let i = (this.blossoms || []).length - 1; i >= 0; i--) {
      const b = this.blossoms[i]; b.t += dt; const u = (b.t - b.delay) / 1.8;
      b.m.visible = u > 0; if (u <= 0) continue;
      const sc = Math.min(1, u / 0.2) * (u > 0.8 ? 1 - (u - 0.8) / 0.2 : 1);
      b.m.scale.setScalar(Math.max(0.001, sc)); b.m.rotation.y = b.t * 0.9;
      if (u >= 1) { this.garden.remove(b.m); this.blossoms.splice(i, 1); }
    }
    for (let i = this.pillars.length - 1; i >= 0; i--) {
      const p = this.pillars[i]; p.t += dt; const u = p.t / p.life;
      p.mat.opacity = 0.5 * (u < 0.15 ? u / 0.15 : 1 - (u - 0.15) / 0.85);
      if (u >= 1) { this.garden.remove(p.m); p.m.geometry.dispose(); p.mat.dispose(); this.pillars.splice(i, 1); }
    }
    // 演出
    for (const f of this.fx) {
      f.t += dt;
      const u = f.t / f.life;
      f.mat.opacity = f.op * (1 - u) * (f.pulse ? 0.6 + 0.4 * Math.sin(f.t * 18) : 1);
      f.emat.opacity = 1 - u;
      f.obj.position.y = u * 0.3;
    }
    for (let i = this.fx.length - 1; i >= 0; i--) if (this.fx[i].t >= this.fx[i].life) { const f = this.fx[i]; this.garden.remove(f.obj); f.obj.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); this.fx.splice(i, 1); }
    const P = this.parts;
    for (let i = 0; i < P.n; i++) {
      if (P.life[i] >= P.max[i]) { P.pos[i * 3 + 1] = -100; continue; }
      P.life[i] += dt;
      P.vel[i * 3 + 1] -= 9 * dt;
      P.pos[i * 3] += P.vel[i * 3] * dt; P.pos[i * 3 + 1] = Math.max(0.05, P.pos[i * 3 + 1] + P.vel[i * 3 + 1] * dt); P.pos[i * 3 + 2] += P.vel[i * 3 + 2] * dt;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
    for (const sp of this.popPool) {
      if (!sp.visible) continue;
      sp.userData.t += dt;
      const u = sp.userData.t / (sp.userData.life || 1.3);
      sp.position.set(sp.userData.x, (this.popY0 || 1.2) + Math.min(1, sp.userData.t / 1.3) * 1.2, sp.userData.z); // 上がる速さはいつも同じ、長い案内はそこで止まって読める
      sp.material.opacity = u < 0.75 ? 1 : 1 - (u - 0.75) / 0.25;
      if (u >= 1) sp.visible = false;
    }
    this.updateBlobs();
    this.r.render(this.scene, camera || this.camera);
  }

  /** 自機以外の丸い影（models.js の blob の目印）を、濃さごとの InstancedMesh 1 つずつにまとめる */
  updateBlobs() {
    const B = (this.blobBatches = this.blobBatches || new Map()), cnt = new Map(), MAX = 256;
    this.scene.updateMatrixWorld();
    this.garden.traverseVisible((o) => {
      const op = o.userData.blobOp; if (op === undefined) return;
      let im = B.get(op); if (!im) { im = M.makeBlobBatch(op, MAX); this.scene.add(im); B.set(op, im); }
      const n = cnt.get(op) || 0; if (n >= MAX) return;
      im.setMatrixAt(n, o.matrixWorld); cnt.set(op, n + 1);
    });
    for (const [op, im] of B) { im.count = cnt.get(op) || 0; im.instanceMatrix.needsUpdate = true; }
  }

  updateLessonGuide(g, t) {
    const on = !!(g && g.def && g.def.lesson && g.def.index === 0 && g.phase === 'play');
    if (!this.guide) {
      if (!on) return;
      const grp = new THREE.Group(); this.garden.add(grp);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffe9a8, toneMapped: false });
      const arrows = g.pegs.map(() => { const a = new THREE.Group(); const cone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.8, 16), mat); cone.rotation.x = Math.PI; a.add(cone); const st = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.7, 10), mat); st.position.y = 0.7; a.add(st); grp.add(a); return a; });
      const c = document.createElement('canvas'); c.width = 1024; c.height = 160;
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false })); label.scale.set(9, 1.4, 1); label.renderOrder = 11; grp.add(label);
      this.guide = { grp, arrows, label, c, tex, text: '' };
    }
    const G = this.guide; G.grp.visible = on; if (!on) return;
    const bob = Math.sin(t * 4) * 0.15, first = g.rope.anchors.length === 0;
    G.arrows.forEach((a, i) => { const p = g.pegs[i]; a.visible = first && !!p; if (p) a.position.set(p.x - 12, 1.25 + bob, p.y - 9); });
    const text = first ? 'ラインを くいに かけよう' : 'じぶんの ラインを よこぎると かこめる';
    if (text !== G.text) {
      const x = G.c.getContext('2d'); x.clearRect(0, 0, 1024, 160);
      x.textAlign = 'center'; x.textBaseline = 'middle';
      let fs = 72; do { x.font = `800 ${fs}px system-ui, sans-serif`; fs -= 4; } while (x.measureText(text).width > 920 && fs > 30); // 長い文は縮めて収める
      const w = Math.min(1000, x.measureText(text).width + 70);
      x.fillStyle = 'rgba(10,20,14,0.8)'; x.beginPath(); x.roundRect(512 - w / 2, 20, w, 120, 60); x.fill();
      x.fillStyle = '#ffe9a8'; x.fillText(text, 512, 84); G.tex.needsUpdate = true; G.text = text;
    }
    // VR の小さな庭（60%）では長い文（縮めて約 51px）が 0.82 度だった（tools/vr-text-audit.mjs）。案内の字はポップの補足（46px／256px・1.6 単位）より
    // 約 1.55 倍大きいので、popK ÷ 1.55 の倍率（1 未満にはしない）で同じ角度にそろえる
    const k = Math.max(1, (this.popK || 1) / 1.55); G.label.scale.set(9 * k, 1.4 * k, 1);
    if (first) { const ps = g.pegs; const cx = ps.reduce((s, p) => s + p.x, 0) / ps.length; const my = Math.max(...ps.map((p) => p.y)); G.label.position.set(cx - 12, 1.6 + 0.7 * (k - 1), my - 9 + 2.2); }
    else G.label.position.set((g.red.x + g.blue.x) / 2 - 12, 2.2 + 0.7 * (k - 1) + bob, Math.min(g.red.y, g.blue.y) - 9 - 1.2);
  }
  ringFx(x, y, color, delay = 0) {
    if (!this.ringGeo) this.ringGeo = new THREE.TorusGeometry(0.5, 0.05, 8, 40).rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const m = new THREE.Mesh(this.ringGeo, mat); m.position.set(x - 12, 0.12, y - 9); m.visible = false; this.garden.add(m);
    (this.rings = this.rings || []).push({ m, mat, t: 0, delay });
  }
  // すごい！の花火（オリジナル）: 6 発。玉が 0.6 秒で上がり、48 の火花が球状に開いて 1.3 秒で消える。
  // 火花は 1 つの InstancedMesh（加算の光の玉）にまとめ、使い回す
  fireworks() {
    const N = 6, S = 48;
    if (!this.fw) {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
      const m = new THREE.InstancedMesh(new THREE.SphereGeometry(0.14, 8, 6), mat, N * (S + 1));
      m.frustumCulled = false; this.garden.add(m);
      this.fw = { m, N, S, shells: [], dummy: new THREE.Object3D(), col: new THREE.Color() };
    }
    let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const cols = [0xff8fc8, 0xffe27a, 0x9ae8ff, 0xc8f57a, 0xffb3a0, 0xffffff];
    this.fw.shells = [];
    for (let i = 0; i < N; i++) {
      const dirs = [];
      for (let k = 0; k < S; k++) { const z = 1 - (2 * (k + 0.5)) / S, r = Math.sqrt(1 - z * z), a = k * 2.39996; dirs.push(new THREE.Vector3(Math.cos(a) * r, z, Math.sin(a) * r)); }
      this.fw.shells.push({ x: -9 + (i / (N - 1)) * 18 + (rnd() - 0.5) * 2, z: -6 + rnd() * 8, h: 3.2 + rnd() * 1.6, t: -i * 0.22, col: cols[i], dirs });
    }
    this.fw.m.visible = true;
  }
  updateFireworks(dt) {
    const F = this.fw, D = F.dummy; let alive = false, n = 0;
    for (const sh of F.shells) {
      sh.t += dt;
      const rise = 0.6, life = 1.3, u = sh.t / rise, v = (sh.t - rise) / life;
      // 上がる玉
      if (u > 0 && u < 1) { D.position.set(sh.x, sh.h * (1 - (1 - u) * (1 - u)), sh.z); D.scale.setScalar(0.9); } else D.scale.setScalar(0);
      D.updateMatrix(); F.m.setMatrixAt(n, D.matrix); F.m.setColorAt(n, F.col.set(0xfff2c0)); n++;
      for (const d of sh.dirs) {
        if (v > 0 && v < 1) {
          const r = 2.2 * (1 - (1 - v) * (1 - v));
          D.position.set(sh.x + d.x * r, sh.h + d.y * r - 1.2 * v * v, sh.z + d.z * r); D.scale.setScalar(1 - v * 0.8);
          F.col.set(sh.col).multiplyScalar(1 - v * 0.7);
        } else { D.scale.setScalar(0); F.col.set(0); }
        D.updateMatrix(); F.m.setMatrixAt(n, D.matrix); F.m.setColorAt(n, F.col); n++;
      }
      if (v < 1) alive = true;
    }
    F.m.instanceMatrix.needsUpdate = true; if (F.m.instanceColor) F.m.instanceColor.needsUpdate = true;
    F.m.visible = alive;
    if (!alive) F.shells = [];
  }
  clearBloom() {
    if (!this.blossomParts) {
      const petal = new THREE.SphereGeometry(0.16, 10, 6).scale(1, 0.25, 0.55);
      this.blossomParts = { petal, core: new THREE.SphereGeometry(0.09, 10, 8), cols: [0xff8fc8, 0xffe27a, 0xffffff, 0xbfe3ff, 0xffb3a0].map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.35, roughness: 0.5 })), coreMat: new THREE.MeshStandardMaterial({ color: 0xffd34d, emissive: 0x806000, roughness: 0.4 }) };
    }
    const P = this.blossomParts; let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 40; i++) {
      const m = new THREE.Group(), mat = P.cols[i % 5];
      for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU, pe = new THREE.Mesh(P.petal, mat); pe.position.set(Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15); pe.rotation.y = -a; m.add(pe); }
      m.add(new THREE.Mesh(P.core, P.coreMat));
      m.position.set(-11 + rnd() * 22, 0.15 + rnd() * 0.25, -8 + rnd() * 16); m.visible = false; this.garden.add(m);
      (this.blossoms = this.blossoms || []).push({ m, t: 0, delay: rnd() * 0.6 });
    }
  }
  placeActor(o, p, v, t, live, mood = 'normal', idle = null, mate = null) {
    o.position.set(p.x - 12, 0, p.y - 9);
    const moving = Math.hypot(v.x, v.y) > 1e-4;
    const ry0 = o.rotation.y;
    const tdt = this.lastDt || 1 / 60; // 向きの補間は経過時間で（毎フレームの割合だと fps で速さが変わる。90° に約 0.3 秒）
    const wantY = moving ? Math.atan2(v.x, v.y) : idle && mate ? Math.atan2(mate.x - p.x, mate.y - p.y) * (idle === 'face' ? 0.8 : 0.6) : null;
    if (moving) o.rotation.y = turnToward(o.rotation.y, wantY, tdt, TURN_STYLE[o === this.red ? 'round' : 'square']); // 振り向きの性格: アカネは速く（k 12）、ソラはゆっくり（k 6.5）
    else if (idle && mate) o.rotation.y = turnToward(o.rotation.y, wantY, tdt, idle === 'face' ? 13 : 3.6); // 相手（こわがりは敵）のほうへ半分ほど向く（正面の顔は見えたまま）
    else if (!live) o.rotation.y = 0;
    const body = o.userData.body, u0 = o.userData;
    // 歩き方（shared/anim/persona.js）: アカネは距離 0.55 で 1 跳ね（高さ 0.12・着地でつぶれる）、ソラは 1.3 で 1 周すべって左右に傾く。止まっているときは前の上下
    const kind = o === this.red ? 'round' : 'square', pph = advanceGait((o.userData.persSt = o.userData.persSt || makeGait()), p.x, p.y, PERSONA[kind]);
    const pp = moving && live ? personaPose(kind, pph, 0.12, strobeFade(o.userData.persSt.dph)) : null; // 遅い fps では跳ね・傾きを平均の形へ寄せる
    const so = live && mood !== 'hurt' ? stepStop((o.userData.stopSt = o.userData.stopSt || makeStop()), kind, v.x, v.y, tdt) : { y: 0, ox: 0, oy: 0 }; /* 止まり方の性格（2D と同じ）: アカネはもう 1 回小さく跳ね、ソラはすっとすべり出して戻る */
    o.position.x += so.ox; o.position.z += so.oy;
    const bob = so.y + (pp ? pp.y : (1 + Math.sin(t * 4)) * 0.0125); // 0 より下に沈まない（前は −0.02 まで地面にめり込んだ）
    body.position.y = bob;
    const sq = (u0.sq = (u0.sq || 0) + ((moving ? 0.05 : 0) - (u0.sq || 0)) * (1 - Math.exp(-tdt * 14))); // 動き出し・止まり際は指数でつなぐ
    const hp = o.userData.hopPose; // 跳ねのため・着地のつぶれ（無ければ 1）
    const kr = live ? stepReverse((u0.revSt = u0.revSt || makeReverse()), v.x, v.y, tdt) : 0, rx = 1 + REVERSE.squash * 0.7 * kr, ry = 1 - REVERSE.squash * kr; // 急な切り返しで一瞬つぶれる
    const ks = live ? stepStart((u0.startSt = u0.startSt || makeStart()), v.x, v.y, tdt) : 0; // 走り出しのため（縦に縮む）
    const psx = pp ? pp.sx : 1, psy = pp ? pp.sy : 1; // 歩き方のつぶれ（アカネの着地）
    body.scale.set((1 + sq) * (hp ? hp.sx : 1) * rx * (1 + START.squash * 0.6 * ks) * psx, (1 - sq) * (hp ? hp.sy : 1) * ry * (1 - START.squash * ks) * psy, (1 + sq) * (hp ? hp.sx : 1) * rx * (1 + START.squash * 0.6 * ks) * psx);
    // 表情: まばたき（2〜6 秒）・笑顔（目を細め、口を大きく開ける）・ミス（目を閉じて口をへの字）
    const u = o.userData;
    if (u.eyes) {
      const wink = stepBlink((u.blinkSt = u.blinkSt || makeBlink(o === this.red ? 11 : 29)), t); // 2〜6 秒でばらつき、ときどき 2 回続く
      const yawn = idle === 'yawn' ? yawnK(this.idleT, o === this.red ? 11 : 29) : 0;
      const scared = mood === 'scared';
      const phew = mood === 'phew';
      const grumpy = mood === 'grumpy'; /* むっとした顔: 目を細め、への字の口、ほっぺをふくらませる */
      const ey = mood === 'hurt' ? 0.15 : scared ? 1.35 : grumpy ? 0.5 : idle === 'yawn' || phew ? 0.12 : wink ? 0.12 : 1;
      const gz = stepGaze((u.gazeSt = u.gazeSt || makeGaze()), live && wantY != null ? gazeLead(o.rotation.y, wantY) : 0, 0, tdt); /* 黒目が体より先に見たい向きへ（体が追いつくと真ん中へ戻る）。rotation.y が増える＝ローカル +x 側 */
      for (const e of u.eyes) { const pu = e.children[1], hl = e.children[2]; if (pu) pu.position.x = gz.x * GAZE.max; if (hl) hl.position.x = -0.015 + gz.x * GAZE.max; }
      for (const e of u.eyes) { e.scale.y = e.scale.x * ey; e.visible = mood !== 'happy' && !phew; e.userData.arc.visible = mood === 'happy' || phew; e.userData.arc.rotation.z = phew ? Math.PI : 0; } // 笑顔は ∩ の目、ほっとした顔は ‿ の閉じた目（細めた目はにらんで見えた）
      u.face.open.visible = mood === 'happy' || scared || phew || yawn > 0.05;
      u.face.open.scale.set(scared || phew ? 0.45 : yawn ? 0.7 : 1, scared ? 0.9 : phew ? exhaleOpen(1 - this.phew) : yawn ? 0.6 + 1.1 * yawn : mood === 'happy' && this.joy && this.happy > 0 ? talkOpen(this.joy.happy - this.happy) : 1, 1); /* 捕まえた瞬間は「やった！」の 3 音節、ほどけた直後は「ふっ、ふっ、ふう」で口を開け閉め */ // あくびは口を縦に、こわがりは小さく丸く開ける
      u.face.smile.visible = mood !== 'happy' && !scared && !phew && !(yawn > 0.05);
      u.face.smile.rotation.z = mood === 'hurt' || grumpy ? 0 : Math.PI; // ミス・むっとした顔はへの字
      for (const c of u.face.cheeks) { c.visible = mood !== 'hurt'; c.scale.setScalar(grumpy ? 1.4 : 1); }
      if (mood === 'happy') body.position.y += Math.abs(Math.sin(t * 12)) * 0.08; // うれしくて跳ねる
      const dance = this.joy && this.joy.big && this.happy > 0 && live && mate ? joyDance(this.joy, this.joy.happy - this.happy, Math.atan2(mate.y - p.y, mate.x - p.x), o === this.red ? 1 : -1) : null; /* 大捕獲: 2 人で向かい合って鏡のように輪を描く（2D と同じ） */
      if (dance) { o.position.x += dance.x; o.position.z += dance.y; }
      body.rotation.y = mood === 'hurt' && this.hurtP ? this.hurtP.ang : dance ? Math.atan2(Math.sin(Math.atan2(mate.x - p.x, mate.y - p.y) - o.rotation.y), Math.cos(Math.atan2(mate.x - p.x, mate.y - p.y) - o.rotation.y)) * Math.min(1, (this.joy.happy - this.happy) / 0.12, this.happy / 0.2) : this.joy && this.happy > 0 && live ? (joySpin(this.joy, this.joy.happy - this.happy) * (o === this.red ? -1 : 1)) % (2 * Math.PI) : 0; // 捕獲の決めのくるり（2 人で反対回り） // ミスでくるくる回る（ぶつかってつぶれてから回り、減速して正面で止まる）
      { const bm = body.children[0] && body.children[0].material, fl = mood === 'hurt' && this.hurtP ? this.hurtP.flash || 0 : 0; if (bm && bm.emissive) bm.emissive.setScalar(fl * 0.9); } // ぶつかった瞬間は白く光って止まる（ヒットストップ）
      if (mood === 'hurt' && this.hurtP) { body.position.y += this.hurtP.y; body.scale.x *= this.hurtP.sx; body.scale.y *= this.hurtP.sy; body.scale.z *= this.hurtP.sx; }
      body.rotation.x = -0.18 * yawn + (scared ? -0.12 : 0) + (phew ? -0.1 * Math.sin(Math.min(1, this.phew) * Math.PI) : 0); // ほっとして少し胸をそらす // あくび・こわがりで少しのけぞる
      body.position.x = scared ? Math.sin(t * 38) * 0.018 : 0; // こわがりは小刻みに震える
      // 頭の飾り（葉っぱ・アンテナ）のばねの揺れ: 進むと後ろへなびき（x 軸）、曲がると外へ振られ（z 軸）、止まると揺り戻して静まる
      const pv = u.bob, dtw = this.lastDt || 0.016;
      if (pv && live) {
        u.wobX = u.wobX || makeWobble(); u.wobZ = u.wobZ || makeWobble();
        let dr = o.rotation.y - ry0; dr = Math.atan2(Math.sin(dr), Math.cos(dr));
        const sp = Math.hypot(v.x, v.y) * 60, hop = o.position.y > 0.01 ? 0.3 : 0;
        if (u.landKick) { u.wobX.w -= LAND_KICK; u.landKick = 0; } // 着地で飾りが前へお辞儀して揺り戻す
        const wph = o === this.red ? 0 : 2.1;
        pv.rotation.x = stepWobble(u.wobX, -sp * 0.09 - hop + windAt(t, this.theme, wph) * 0.6, dtw);
        pv.rotation.z = stepWobble(u.wobZ, (dr / Math.max(dtw, 1e-3)) * 0.05 + windAt(t * 0.9, this.theme, wph + 1), dtw); // 風でかすかにそよぐ
      }
      // 首かしげ（からまりの案内の間）: 2 人で反対へ傾け、頭の上に「?」。口は小さな「お」
      const pz = mood === 'puzzled', side = o === this.red ? 1 : -1, pk = pz ? Math.min(1, (2.4 - this.puzzle) * 5, this.puzzle * 4) : 0;
      body.rotation.z = -side * 0.3 * pk;
      // 体の前傾と曲がるときの内側への傾き（ばねで追うので、止まると少し後ろへ揺り戻して起きる。見た目だけ）
      if (live && mood !== 'hurt') {
        u.leanX = u.leanX || makeWobble(); u.leanZ = u.leanZ || makeWobble();
        let dr2 = o.rotation.y - ry0; dr2 = Math.atan2(Math.sin(dr2), Math.cos(dr2));
        const sp2 = Math.hypot(v.x, v.y) * 60;
        u.leanX.w += -(sp2 - (u.prevSp ?? sp2)) * INERTIA_KICK; u.prevSp = sp2; // 走り出しは後ろに残り、止まるとつんのめる
        u.lean = { x: stepWobble(u.leanX, Math.min(0.2, sp2 * 0.035), dtw, LEAN), z: stepWobble(u.leanZ, Math.max(-0.22, Math.min(0.22, -(dr2 / Math.max(dtw, 1e-3)) * 0.035)), dtw, LEAN) };
        body.rotation.x += u.lean.x; body.rotation.z += u.lean.z;
        // 待機の重心移動: 止まって 1.2 秒たつと左右へ体重をかけ、1.4〜3.6 秒（乱数）ためて反対へ移す
        const iv = stepIdle((u.idleSt = u.idleSt || makeIdle(o === this.red ? 11 : 29)), sp2 > 1e-3 || pz || scared || grumpy, dtw);
        body.position.x += iv * IDLE.shift * 1.2; body.rotation.z += -iv * IDLE.tilt + (pp ? pp.roll : 0); // ソラはすべりながら左右に傾く
      }
      if (pz) { for (const e of u.eyes) e.scale.y = e.scale.x * 1.1; u.face.smile.visible = false; u.face.open.visible = true; u.face.open.scale.set(0.35, 0.4, 1); }
      if (u.ask) { u.ask.visible = pz; if (pz) { u.ask.position.set(side * 0.32, 1.32 + Math.sin(t * 5) * 0.04, 0); u.ask.scale.setScalar(0.42 * Math.min(1, (2.4 - this.puzzle) * 4)); } }
      // むっとした顔はこめかみに怒りの印が脈打ち、ミスは頭の上を星 3 つが回る（2D と同じ。表情だけだと見下ろす卓上では顔が小さく、ふだんの顔と見分けにくかった: face-audit-3d）
      if (u.anger) { u.anger.visible = grumpy; if (grumpy) { const pu = 1 + 0.12 * Math.sin(t * 9); u.anger.position.set(-side * 0.42, 1.28, 0.35); u.anger.scale.setScalar(0.62 * pu); } }
      if (u.stars) u.stars.forEach((s, i) => { s.visible = mood === 'hurt'; if (s.visible) { const a = t * 5 + (i / 3) * Math.PI * 2; s.position.set(Math.cos(a) * 0.42, 1.3 + Math.sin(a) * 0.06, Math.sin(a) * 0.3); } });
      // 表情のつなぎ（約 0.15 秒）: 出る部品は縦に開き、消える部品は縦に閉じる。目の開き具合も時間でつなぐ（前は 1 フレームで入れ替わっていた）
      const fk = 1 - Math.exp(-dtw / FACE_TAU), ek = 1 - Math.exp(-dtw / (FACE_TAU * 0.6));
      const fade = (q) => { const want = q.visible ? 1 : 0, a = (q.userData.fa = (q.userData.fa ?? want) + (want - (q.userData.fa ?? want)) * fk); q.visible = a > 0.02; return a; };
      const base = (q) => (q.userData.bsy = q.userData.bsy ?? q.scale.y);
      for (const e of u.eyes) { const sy = (e.userData.sy = (e.userData.sy ?? e.scale.y) + (e.scale.y - (e.userData.sy ?? e.scale.y)) * ek); e.scale.y = sy * fade(e); const ar = e.userData.arc; ar.scale.y = base(ar) * fade(ar); }
      u.face.open.scale.y *= fade(u.face.open);
      u.face.smile.scale.y = base(u.face.smile) * fade(u.face.smile);
    }
  }

  updateRope(pts, t) {
    const T = this.tmp;
    let total = 0;
    for (let i = 0; i + 1 < pts.length; i++) total += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    const colAt = (u) => (u < 0.5 ? T.c.copy(T.cr).lerp(T.cw, u * 2) : T.c.copy(T.cw).lerp(T.cb, (u - 0.5) * 2));
    // 線分を長さ 0.6 単位以下の小片に分け、赤→白→青のグラデーションにする
    let k = 0, acc = 0, j = 0;
    for (let i = 0; i + 1 < pts.length && k < MAX_SEG; i++) {
      const p0 = pts[i], p1 = pts[i + 1];
      const dx = p1.x - p0.x, dz = p1.y - p0.y, len = Math.hypot(dx, dz);
      if (len < 1e-5) continue;
      const n = Math.max(1, Math.ceil(len / 0.6));
      T.d.set(dx / len, 0, dz / len); T.q.setFromUnitVectors(T.up, T.d);
      for (let m = 0; m < n && k < MAX_SEG; m++) {
        const u0 = m / n, u1 = (m + 1) / n;
        T.p.set(p0.x + dx * (u0 + u1) / 2 - 12, ROPE_Y, p0.y + dz * (u0 + u1) / 2 - 9);
        T.s.set(1, len / n + 0.002, 1);
        T.m.compose(T.p, T.q, T.s);
        this.ropeSeg.setMatrixAt(k, T.m); this.ropeGlow.setMatrixAt(k, T.m);
        this.ropeSeg.setColorAt(k, colAt(total > 0 ? (acc + len * (u0 + u1) / 2) / total : 0.5));
        k++;
      }
      acc += len;
    }
    acc = 0;
    for (let i = 0; i < pts.length && j < MAX_SEG + 2; i++) {
      T.p.set(pts[i].x - 12, ROPE_Y, pts[i].y - 9); T.q.identity(); T.s.setScalar(1);
      T.m.compose(T.p, T.q, T.s); this.ropeJoint.setMatrixAt(j, T.m);
      this.ropeJoint.setColorAt(j, colAt(total > 0 ? acc / total : 0)); j++;
      if (i + 1 < pts.length) acc += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    }
    this.ropeSeg.count = k; this.ropeGlow.count = k; this.ropeJoint.count = j;
    this.ropeSeg.instanceMatrix.needsUpdate = true; this.ropeJoint.instanceMatrix.needsUpdate = true; this.ropeGlow.instanceMatrix.needsUpdate = true;
    if (this.ropeSeg.instanceColor) this.ropeSeg.instanceColor.needsUpdate = true;
    if (this.ropeJoint.instanceColor) this.ropeJoint.instanceColor.needsUpdate = true;
    this.ropeGlow.material.opacity = 0.14 + 0.06 * Math.sin(t * 5);
  }
}

let streamTex = null;
function streamTexture() {
  if (streamTex) return streamTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(60,130,200,0.55)'; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = 'rgba(235,248,255,0.9)'; g.lineWidth = 5; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(22, 16); g.lineTo(38, 32); g.lineTo(22, 48); g.stroke();
  streamTex = new THREE.CanvasTexture(c); streamTex.colorSpace = THREE.SRGBColorSpace;
  return streamTex;
}

function centroid(poly) { let x = 0, y = 0; for (const p of poly) { x += p.x; y += p.y; } return { x: x / poly.length, y: y / poly.length }; }

let dotTex = null;
function dotTexture() {
  if (dotTex) return dotTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  dotTex = new THREE.CanvasTexture(c); return dotTex;
}

/** VR の庭の上の文字（ポップ）の補足の字の、目から見た最小の角度（度） */
export const POP_MIN_DEG = 1.05;

function makeTextSprite() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false }));
  sp.scale.set(3.2, 1.6, 1); sp.renderOrder = 10;
  sp.userData = { c, tex, t: 0 };
  return sp;
}
/** 2 行に分ける。長いほうの行の幅（measure）がいちばん短くなる空白で（空白が無ければ字数の半分で） */
export function splitSub(sub, measure = (t) => t.length) {
  let best = null, bw = Infinity;
  for (let i = 0; i < sub.length; i++) if (sub[i] === ' ') { const w = Math.max(measure(sub.slice(0, i)), measure(sub.slice(i + 1))); if (w < bw) { bw = w; best = i; } }
  if (best === null) { const k = Math.ceil(sub.length / 2); return [sub.slice(0, k), sub.slice(k)]; }
  return [sub.slice(0, best), sub.slice(best + 1)];
}

function drawTextSprite(sp, text, sub, color = '#ffe27a') {
  const { c, tex } = sp.userData, g = c.getContext('2d');
  g.clearRect(0, 0, 512, 256);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const W = 488; // 長い文はキャンバス（512px）の幅に縮めて収める（「くい1ぽんでは かこめない」などが両端で切れていた）
  // 補足の文が 1 行で幅を超えるときは空白で 2 行に分ける（488px に押し縮めると字が細くつぶれて読めなかった）
  let lines = sub ? [sub] : [];
  g.font = '800 56px system-ui, sans-serif';
  if (sub && g.measureText(sub).width > W) { g.font = '800 46px system-ui, sans-serif'; lines = splitSub(sub, (t) => g.measureText(t).width); }
  const two = lines.length > 1, ty = two ? 74 : 100;
  g.font = `900 ${two ? 104 : 120}px system-ui, sans-serif`; g.lineWidth = 16; g.strokeStyle = 'rgba(20,10,0,0.8)'; g.strokeText(text, 256, ty, W); g.fillStyle = color; g.fillText(text, 256, ty, W);
  g.font = `800 ${two ? 46 : 56}px system-ui, sans-serif`; g.lineWidth = 10;
  lines.forEach((ln, i) => { const y = two ? 166 + i * 56 : 200; g.strokeText(ln, 256, y, W); g.fillStyle = '#fff'; g.fillText(ln, 256, y, W); });
  tex.needsUpdate = true;
}
