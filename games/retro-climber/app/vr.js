// 鉄骨レスキュー — 3D VR（WebXR immersive-vr。Meta Quest 3 の Meta Quest Browser 単体で動く）。
// ・左右眼の立体視と頭の追跡は WebXR（three の WebXRManager）が行う。頭の姿勢を通常のカメラ制御で上書きしない
// ・移動用の親リグ（rig）とカメラ（頭）を分ける。リグだけを主人公に合わせて動かす
// ・体験視点（一人称）: 舞台を 1.85 倍（主人公の背丈を大人の背丈に）して足場に立つ
// ・俯瞰視点（模型）: 舞台を 1/13 の立体模型にして目の前の台に置き、模型の中の主人公を操作する
// ・快適性: 高さ補正・リセンター・座位/立位、ジャンプ・昇降中の周辺減光、頭が壁に入ったらフェード、ミス後は短いフェードで復帰
//   ヘッドボブ・カメラロール・自動回転・強制的な押し戻しは使わない。快適性の設定は当たり判定・物理時間を変えない
import * as THREE from 'three';
import { DEPTH } from '../shared/render/world.js';
import { surfaceY } from '../shared/stages.js';
import { makeHammer, makeHero, makeGiant, makeCaptive, poseHero, poseGiant, poseCaptive } from '../shared/render/models.js';

const K_FIRST = 1.85;            // 一人称の縮尺（主人公 0.95m → 約 1.75m）
const K_MODEL = 1 / 13;          // 模型の縮尺（16m → 約 1.23m）
// 縦に長い面（第4面 鉄塔 26m）は、模型の高さが 16m の面と同じ（約 1.23m）になるよう縮める（台の上で見上げすぎない）
const kModel = (st) => K_MODEL * Math.min(1, 16 / Math.max(st.width, st.height));
const HERO_EYE = 0.85;           // 主人公の目の高さ（舞台の m）
const MONO = '"Noto Sans CJK JP","Noto Sans JP","Hiragino Sans","Yu Gothic",system-ui,sans-serif';

class Panel {
  constructor(pw, ph, wMeters) {
    this.c = document.createElement('canvas'); this.c.width = pw; this.c.height = ph; this.g = this.c.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    this.tex.generateMipmaps = true; this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(wMeters, wMeters * ph / pw), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
    this.mesh.renderOrder = 50; this.key = ''; this.w = wMeters; this.h = wMeters * ph / pw;
  }
  draw(key, fn) { if (key === this.key) return; this.key = key; const g = this.g; g.clearRect(0, 0, this.c.width, this.c.height); g.save(); fn(g, this.c.width, this.c.height); g.restore(); this.tex.needsUpdate = true; }
}
function rrect(g, x, y, w, h, r, fill, stroke) { g.beginPath(); g.roundRect(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 4; g.stroke(); } }
function wrap(g, text, maxW) {
  const out = []; let line = '';
  for (const ch of text) { if (g.measureText(line + ch).width > maxW && line) { out.push(line); line = ch; } else line += ch; }
  if (line) out.push(line); return out;
}

function makeGlove(side) {
  const m = new THREE.MeshStandardMaterial({ color: 0xead9b5, roughness: 0.8 });
  const cuff = new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.6 });
  const g = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.045, 18, 14), m); palm.scale.set(1.0, 0.55, 1.25); palm.position.set(0, -0.01, 0.03); g.add(palm);
  for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.04, 4, 8), m); f.rotation.x = Math.PI / 2 - 0.5; f.position.set((i - 1.5) * 0.02, -0.02, -0.03); g.add(f); }
  const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.03, 4, 8), m); th.position.set(side * -0.04, 0, 0.0); th.rotation.z = side * 0.9; g.add(th);
  const c = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.042, 0.04, 16), cuff); c.rotation.x = Math.PI / 2; c.position.z = 0.085; g.add(c);
  g.userData.mat = m;   // はしごをつかめるときに光らせる
  return g;
}

export class VRMode {
  constructor({ renderer, scene, stageHolder, getWorld, input, audio, save }) {
    Object.assign(this, { renderer, scene, stageHolder, getWorld, input, audio, save });
    this.S = save.settings;
    this.active = false; this.session = null; this.lastError = '';
    this.rig = new THREE.Group(); this.rig.name = 'xr-rig'; scene.add(this.rig);
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.03, 600); this.rig.add(this.camera);
    this.yaw = 0; this.modelYaw = 0; this.offset = new THREE.Vector3(); this.needRecenter = true;
    this.view = this.S.vrView;
    // コントローラー
    this.ctrl = [0, 1].map((i) => {
      const c = renderer.xr.getController(i), grip = renderer.xr.getControllerGrip(i);
      this.rig.add(c, grip);
      const ray = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.9 }));
      ray.scale.z = 3; ray.visible = false; c.add(ray);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe08a, depthTest: false })); dot.renderOrder = 60; dot.visible = false; scene.add(dot);
      const o = { c, grip, ray, dot, hand: null, glove: null, source: null, prevTrig: false, prevA: false };
      c.addEventListener('connected', (e) => { o.source = e.data; o.hand = e.data.handedness; if (!o.glove) { o.glove = makeGlove(o.hand === 'left' ? -1 : 1); grip.add(o.glove); if (o.hand === 'right') { this.hammer = makeHammer(); this.hammer.scale.setScalar(0.9); this.hammer.rotation.set(-Math.PI / 2 - 0.3, 0, 0); this.hammer.position.set(0, 0, -0.02); this.hammer.visible = false; grip.add(this.hammer); } } });
      c.addEventListener('disconnected', () => { o.source = null; if (this.active && this.onPauseRequest) this.onPauseRequest('コントローラーとの接続が切れました。'); });
      return o;
    });
    // 文字の板
    this.menuP = new Panel(1600, 1200, 1.25); this.menuP.mesh.visible = false; scene.add(this.menuP.mesh);
    this.hudP = new Panel(1600, 260, 1.2); scene.add(this.hudP.mesh); this.hudP.mesh.visible = false;
    this.banP = new Panel(1200, 300, 0.8); scene.add(this.banP.mesh); this.banP.mesh.visible = false;
    this.bannerT = 0; this.bannerLines = [];
    // 快適性: 周辺減光とフェード（頭に固定）
    const vc = document.createElement('canvas'); vc.width = vc.height = 256; const vg = vc.getContext('2d');
    const gr = vg.createRadialGradient(128, 128, 40, 128, 128, 128); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.55, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)');
    vg.fillStyle = gr; vg.fillRect(0, 0, 256, 256);
    this.vig = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(vc), transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false }));
    this.vig.position.z = -0.12; this.vig.renderOrder = 90; this.camera.add(this.vig);
    this.fade = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12), new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
    this.fade.renderOrder = 99; this.camera.add(this.fade);
    // 危険の方向表示（一人称）: 視界の外から来る樽・ボルト・木箱・ロボを、視界の端の矢印で知らせる（頭に固定）
    this.warnArrows = [-1, 1].map((side) => {
      const m = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.045, 3), new THREE.MeshBasicMaterial({ color: 0xff5030, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false }));
      m.rotation.z = side > 0 ? -Math.PI / 2 : Math.PI / 2; m.position.set(side * 0.105, -0.02, -0.25); m.renderOrder = 95; m.visible = false; this.camera.add(m);
      return { m, side, k: 0 };
    });
    // 模型の視点: 主人公の足元の光の輪（小さな模型の中でも主人公がすぐ見つかる）
    this.locator = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 32), new THREE.MeshBasicMaterial({ color: 0x7ff3ff, transparent: true, opacity: 0.85, toneMapped: false }));
    this.locator.rotation.x = Math.PI / 2; this.locator.visible = false;
    this.fadeT = 0; this.fadeTarget = 0; this.wallFade = 0;
    this.raycaster = new THREE.Raycaster();
    this.menu = null; this.menuModel = null; this.hoverIdx = -1; this.hoverD = 0;
    this.snapArmed = true; this.lostT = 0; this.stat = { frameRate: 0, fb: 0, eye: '' };
    this.xrState = { x: 0, y: 0 };
    input.xr = { read: () => this.read() };
    this.supported = null;
    this.isSupported();
  }

  supportText() { return this.supported === false ? '（この端末は非対応）' : this.supported ? 'Quest 3 対応' : ''; }
  async isSupported() {
    if (this.supported != null) return this.supported;
    if (!window.isSecureContext) { this.lastError = 'VR は HTTPS のページでだけ使えます。'; return (this.supported = false); }
    if (!navigator.xr) { this.lastError = 'このブラウザーは WebXR に対応していません。'; return (this.supported = false); }
    try { this.supported = await navigator.xr.isSessionSupported('immersive-vr'); } catch { this.supported = false; }
    if (!this.supported) this.lastError = 'この端末では WebXR の immersive-vr を使えません。';
    return this.supported;
  }

  // ユーザーの操作（ボタン）から呼ぶ
  async enter() {
    if (this.active) return true;
    if (!(await this.isSupported())) return false;
    try {
      const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
      this.renderer.xr.setReferenceSpaceType('local-floor');
      const high = this.S.vrQuality === 'high';
      this.renderer.xr.setFramebufferScaleFactor(high ? 1.2 : 1.0);
      await this.renderer.xr.setSession(session);
      this.renderer.xr.setFoveation(high ? 0.5 : 1.0);
      this.session = session; this.active = true; this.needRecenter = true; this.lostT = 0;
      this.input.suppressPads = true; this.input.releaseAll();
      session.addEventListener('end', () => this.onEnd());
      session.addEventListener('visibilitychange', () => { if (session.visibilityState !== 'visible' && this.onPauseRequest) this.onPauseRequest('VR の表示が中断されました（システムメニューなど）。'); this.input.releaseAll(); });
      session.addEventListener('inputsourceschange', (e) => { if (e.removed && e.removed.length && this.onPauseRequest) this.onPauseRequest('コントローラーが外れました。'); });
      await this.applyRefresh();
      this.getWorld().firstPerson = this.view === 'first';
      this.hudP.mesh.visible = true;
      this.place(0);
      return true;
    } catch (e) {
      this.lastError = e && e.name === 'NotAllowedError' ? 'VR の開始が許可されませんでした。もう一度ボタンを押し、許可してください。' : `VR を開始できませんでした（${e && e.message || e}）。`;
      return false;
    }
  }
  async applyRefresh() {
    const s = this.session; if (!s) return;
    const want = this.S.vrRefresh;
    try { if (s.supportedFrameRates && s.updateTargetFrameRate) { const ok = [...s.supportedFrameRates].includes(want) ? want : 72; await s.updateTargetFrameRate(ok); } } catch { /* 非対応 */ }
    this.stat.frameRate = s.frameRate || want;
  }
  exit() { if (this.session) this.session.end().catch(() => {}); }
  onEnd() {
    this.active = false; this.session = null; this.input.suppressPads = false; this.input.releaseAll();
    this.getWorld().firstPerson = false; this.menuP.mesh.visible = false; this.hudP.mesh.visible = false; this.banP.mesh.visible = false;
    for (const o of this.ctrl) { o.ray.visible = false; o.dot.visible = false; }
    this.stageHolder.position.set(0, 0, 0); this.stageHolder.rotation.set(0, 0, 0); this.stageHolder.scale.setScalar(1); this.stageHolder.visible = true;
    if (this.charsG) this.charsG.visible = false;
    const w = this.getWorld(); w.env.position.set(0, 0, 0); w.env.scale.setScalar(1); w.setShadowFrame(1);
    this.onExit && this.onExit();
  }
  applySettings() {
    this.view = this.S.vrView;
    if (this.active) { this.getWorld().firstPerson = this.view === 'first'; this.needRecenter = true; this.applyRefresh(); }
  }
  recenter() { this.needRecenter = true; }
  onStage(g) { this.g = g; this.needRecenter = true; if (this.active) this.flash(0.35); }
  onMiss() { /* ミスの間は暗くしない（何が起きたか見えるように） */ }
  onRespawn() { if (this.active) this.flash(0.4); }
  flash(sec) { this.fadeT = sec; }
  haptic(hand, v, ms) {
    for (const o of this.ctrl) if (o.source && o.source.gamepad && (o.hand === 'right') === (hand === 1)) { const h = o.source.gamepad.hapticActuators; if (h && h[0] && h[0].pulse) h[0].pulse(v, ms).catch(() => {}); }
  }

  // ---------------------------------------------------------------- 入力
  pad(hand) { const o = this.ctrl.find((q) => q.hand === hand); return o && o.source && o.source.gamepad; }
  read() {
    const out = { x: 0, y: 0, any: false };
    if (!this.active) return out;
    const L = this.pad('left'), R = this.pad('right');
    const b = (p, i) => !!(p && p.buttons[i] && p.buttons[i].pressed);
    const ax = (p, i) => (p && p.axes[i]) || 0;
    let lx = ax(L, 2), ly = -ax(L, 3);
    const m = Math.hypot(lx, ly); if (m < 0.2) { lx = 0; ly = 0; }
    out.x = lx; out.y = ly;
    this.xrState = { x: lx, y: ly };
    const menuOpen = !!this.menu;
    out.jump = b(R, 4); out.pause = b(R, 5); out.grab = b(L, 1) || b(R, 1);
    out.act = !menuOpen && b(R, 0);
    out.confirm = menuOpen && b(R, 4);
    out.back = menuOpen && b(R, 5);
    // 右スティックの左右: 30° のスナップ回転（一人称）／模型の向き（俯瞰）。倒すたびに 1 回
    const rx = ax(R, 2);
    if (this.snapArmed && Math.abs(rx) > 0.7) { this.snapArmed = false; if (!menuOpen) this.snap(Math.sign(rx)); }
    if (Math.abs(rx) < 0.3) this.snapArmed = true;
    out.any = !!(lx || ly || out.jump || out.pause || out.grab || out.act);
    return out;
  }
  snap(dir) {
    const a = THREE.MathUtils.degToRad(this.S.vrSnapTurn) * -dir;
    if (this.view === 'model') { this.modelYaw += a; return; }
    // 頭の位置を中心にリグを回す（place() は rig = 目標 + R(yaw)·offset なので、yaw を変えるだけで頭の位置は動かない）
    this.yaw += a;
  }
  // ゲームの論理へ渡す入力（体験視点では、水平化した頭の向きを基準に左スティックを舞台の左右へ写す）
  gameInput(gi, g) {
    if (!this.active) return gi;
    if (this.view === 'first') {
      g.ladderNeedsGrab = true;
      if (this.S.vrMoveBasis === 'head') {
        const { x, y } = this.xrState;
        if (x || y) {
          const q = new THREE.Quaternion(); this.camera.getWorldQuaternion(q);
          const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q); fwd.y = 0; if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1); fwd.normalize();
          const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
          const mv = right.multiplyScalar(x).add(fwd.multiplyScalar(y));
          if (g.player.state !== 'climb') gi = { ...gi, x: Math.abs(mv.x) > 0.25 ? Math.sign(mv.x) * Math.min(1, Math.abs(mv.x) * 1.25) : 0 };
        }
      }
    } else g.ladderNeedsGrab = false;
    return gi;
  }

  // ---------------------------------------------------------------- 配置
  place(dt) {
    const w = this.getWorld(); const g = this.g;
    const st = w.stage; if (!st) return;
    const S = this.S;
    if (this.view === 'first') {
      const K = K_FIRST;
      this.stageHolder.scale.setScalar(K); this.stageHolder.position.set(0, 0, 0); this.stageHolder.rotation.set(0, 0, 0);
      w.env.scale.setScalar(K); w.env.position.set(0, 0, 0);
      w.setShadowFrame(K);
      const hero = w.hero.position;
      const nominal = S.vrStance === 'seated' ? 1.2 : 1.6;
      const target = new THREE.Vector3(hero.x * K, hero.y * K + HERO_EYE * K - nominal + S.vrHeight, 0.15 * K);
      // 面の始めの READY の間だけ、塔の正面の離れた所（面の全体が視界に入る距離）に立たせ、頭上の鉄骨・ゴンザ・ミナを一度見せる。
      // GO で暗転して主人公の位置へ移る（動かす・回すのではなく暗転の瞬間移動なので酔いにくい）。一人称で入場すると正面は開けた床と街だけで、
      // 自分が登る塔が見えなかったため。チュートリアル（READY が短い）・メニュー中はしない
      const ov = !!g && g.phase === 'intro' && !g.stage.tutorial && !this.menu && !this.charsMode;
      if (ov) { const Hv = Math.min(st.height, 16); target.set(st.width / 2 * K, Hv * 0.5 * K - nominal + S.vrHeight, Math.max(st.width, Hv) * K * 0.62); }
      if (this.overview && !ov) this.flash(0.3);
      this.overview = ov;
      if (this.needRecenter) {
        // 今の頭の位置（リグ内）を主人公の真上へ合わせ、舞台の正面（-z）へ向き直す
        const local = this.camera.position.clone(); local.y = 0;
        this.yaw = 0;
        this.offset.copy(local).multiplyScalar(-1);
        this.needRecenter = false;
      }
      this.rig.rotation.set(0, this.yaw, 0);
      const off = this.offset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
      this.rig.position.copy(target).add(off);
    } else {
      const k = kModel(st);
      this.stageHolder.scale.setScalar(k);
      const baseY = (S.vrStance === 'seated' ? 0.62 : 0.86) + S.vrHeight;
      const C = new THREE.Vector3(0, baseY + st.height / 2 * k, -1.05);
      this.stageHolder.rotation.set(0, this.modelYaw, 0);
      const local = new THREE.Vector3(st.width / 2 * k, st.height / 2 * k, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.modelYaw);
      this.stageHolder.position.copy(C).sub(local);
      w.env.scale.setScalar(1); w.env.position.set(-st.width / 2, -1.6, 0);
      w.setShadowFrame(k);
      if (this.needRecenter) { const local2 = this.camera.position.clone(); local2.y = 0; this.offset.copy(local2).multiplyScalar(-1); this.yaw = 0; this.needRecenter = false; }
      this.rig.rotation.set(0, this.yaw, 0);
      this.rig.position.copy(this.offset);
      this.dioramaC = C;
    }
    void g; void dt;
  }
  worldPos(x, y) {
    const v = new THREE.Vector3(x, y, 0); this.stageHolder.updateMatrixWorld(); this.stageHolder.localToWorld(v); return [v.x, v.y, v.z];
  }

  // ---------------------------------------------------------------- メニューと文字
  setMenu(model) {
    this.menuModel = model; this.menu = model ? model.menu : null; this.menuPlaced = false; this.menuP.key = '';
  }
  banner(lines, sec) { this.bannerLines = lines; this.bannerT = sec; this.banP.key = ''; }
  hud(h, rec, run) { this.hudInfo = { h, rec, run }; }
  stats() { const s = this.stat; return `XR ${s.frameRate || '?'}Hz  片眼 ${s.eye}  倍率 ${this.renderer.xr.getFramebuffer ? '' : ''}${this.S.vrQuality === 'high' ? 1.2 : 1.0}  視点 ${this.view}`; }

  drawMenu() {
    const mm = this.menuModel; if (!mm) return;
    const items = mm.menu.items;
    const key = JSON.stringify([mm.title, mm.lines, items.map((it) => [it.label, it.value ? it.value() : '', it.disabled]), mm.menu.sel, this.hoverIdx, mm.note, mm.hint]);
    this.menuP.draw(key, (g, W, H) => {
      rrect(g, 8, 8, W - 16, H - 16, 48, 'rgba(10,16,30,0.92)', 'rgba(255,255,255,0.25)');
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#ffc51a'; g.font = `900 92px ${MONO}`; g.fillText(mm.title, W / 2, 100);
      let y = 170;
      if (mm.sub) { g.fillStyle = '#e9f4ff'; g.font = `800 40px ${MONO}`; g.fillText(mm.sub, W / 2, y); y += 60; }
      g.font = `500 36px ${MONO}`; g.fillStyle = '#f6f1e4';
      const lines = (mm.lines || []).flatMap((l) => wrap(g, l, W - 160)).slice(0, 9);
      for (const l of lines) { g.fillText(l, W / 2, y); y += 46; }
      y += 16;
      const rowH = Math.min(84, (H - y - (mm.note ? 150 : 90)) / Math.max(1, items.length));
      this.rows = [];
      items.forEach((it, i) => {
        const sel = i === mm.menu.sel, x = 160, w = W - 320, top = y + i * rowH;
        rrect(g, x, top + 4, w, rowH - 10, 22, sel ? '#ff9a1a' : 'rgba(20,30,52,0.95)', sel ? '#ffe08a' : 'rgba(255,255,255,0.12)');
        g.fillStyle = sel ? '#1b0e04' : it.disabled ? '#6b7385' : '#f6f1e4';
        g.font = `800 ${Math.round(rowH * 0.46)}px ${MONO}`; g.textAlign = 'left';
        g.fillText(it.label + (it.note ? '　' + it.note : ''), x + 34, top + rowH / 2);
        if (it.value) { g.textAlign = 'right'; g.fillStyle = sel ? '#1b0e04' : '#ffc51a'; g.fillText((it.lr ? '◀ ' : '') + it.value() + (it.lr ? ' ▶' : ''), x + w - 30, top + rowH / 2); }
        this.rows.push({ i, x, y: top, w, h: rowH, lr: !!it.lr });
      });
      g.textAlign = 'center';
      if (mm.hint) { g.fillStyle = '#b9c3d3'; g.font = `500 32px ${MONO}`; g.fillText(mm.hint, W / 2, H - (mm.note ? 120 : 50)); }
      if (mm.note) {
        // 制作の注記（Quest のタイトルでも読める大きさ・明暗差）
        rrect(g, W / 2 - 560, H - 100, 1120, 70, 35, 'rgba(0,0,0,0.6)', 'rgba(255,255,255,0.3)');
        g.fillStyle = '#eef2f7'; g.font = `600 40px ${MONO}`; g.fillText(mm.note, W / 2, H - 65);
      }
      g.fillStyle = '#7d8aa3'; g.font = `500 28px ${MONO}`; g.fillText('右トリガーで決定　右スティックの上下・左スティックで選択　右 B でもどる', W / 2, 30 + 8);
    });
  }

  drawHUD() {
    const hi = this.hudInfo; if (!hi || !hi.run) { this.hudP.mesh.visible = false; return; }
    this.hudP.mesh.visible = true;
    const { h, rec, run } = hi;
    const dev = h.devices.length && !h.stage.tutorial ? h.devices.map((d) => (d.done ? '●' : d.order === h.nextDevice ? '◎' : '○')).join('') : '';
    const key = [h.score, h.lives, h.time, h.stage.id, h.hammer > 0 ? h.hammer.toFixed(1) : 0, dev, h.tutorialIndex, run.practice, rec.hi].join('|');
    this.hudP.draw(key, (g, W, H) => {
      rrect(g, 6, 6, W - 12, H - 12, 40, 'rgba(6,10,20,0.78)', 'rgba(255,255,255,0.2)');
      g.textBaseline = 'middle';
      const cell = (x, label, val, col = '#f6f1e4') => { g.textAlign = 'center'; g.fillStyle = '#b9c3d3'; g.font = `700 30px ${MONO}`; g.fillText(label, x, 58); g.fillStyle = col; g.font = `900 62px ${MONO}`; g.fillText(val, x, 120); };
      cell(190, 'SCORE', h.score.toLocaleString());
      cell(520, '面', h.stage.name.replace(/^第(\d)面 /, '$1 '), '#ffc51a');
      cell(860, 'TIME', h.stage.tutorial ? '—' : String(h.time), h.time <= 30 && !h.stage.tutorial ? '#ff6a5a' : '#f6f1e4');
      cell(1120, '残機', h.stage.tutorial ? '∞' : String(h.lives), '#ffc51a');
      cell(1400, 'HI', Math.max(rec.hi, run.practice ? 0 : h.score).toLocaleString());
      g.textAlign = 'center'; g.font = `800 40px ${MONO}`;
      const tags = [];
      if (h.hammer > 0) tags.push(`ハンマー ${h.hammer.toFixed(1)}秒`);
      if (dev) tags.push(`装置 ${dev}  次は ${'①②③④'[Math.min(4, h.nextDevice) - 1]}`);
      if (run.practice || run.switched) tags.push(run.tutorial ? 'チュートリアル' : '練習');
      g.fillStyle = '#ffe08a'; g.fillText(tags.join('　'), W / 2, 200);
      if (h.tutorialStep) { g.fillStyle = '#7fe6f0'; g.font = `700 34px ${MONO}`; g.fillText(`${h.tutorialIndex + 1}/${h.stage.steps.length} ${vrTutorialText(h.tutorialStep)}`, W / 2, 238); }
    });
  }

  // ---------------------------------------------------------------- 毎フレーム
  frame(dt, t, run, xrFrame, o) {
    if (!this.active) return;
    const w = this.getWorld();
    // 追跡喪失
    const ref = this.renderer.xr.getReferenceSpace();
    const pose = xrFrame && ref ? xrFrame.getViewerPose(ref) : null;
    if (!pose) { this.lostT += dt; if (this.lostT > 0.4 && run && this.onPauseRequest) { this.onPauseRequest('頭の追跡が失われました。周囲を明るくして、再開してください。'); this.lostT = -999; } }
    else { if (this.lostT > 0) this.lostT = 0; if (pose.views && pose.views[0]) { const vp = this.renderer.xr.getBaseLayer && this.renderer.xr.getBaseLayer(); if (vp && vp.getViewport) { const v = vp.getViewport(pose.views[0]); if (v) this.stat.eye = `${v.width}×${v.height}`; } } }
    this.place(dt);
    w.firstPerson = this.view === 'first';
    // 頭の位置と向き
    const head = new THREE.Vector3(), q = new THREE.Quaternion();
    this.camera.getWorldPosition(head); this.camera.getWorldQuaternion(q);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q); fwd.y = 0; fwd.normalize();
    if (this.audio.spatial) { this.camera.updateMatrixWorld(); this.audio.setListener(this.camera.matrixWorld.elements); }
    // 手に持つハンマー
    const p = run && run.g.player;
    if (this.hammer) { this.hammer.visible = !!(p && p.hammerT > 0) && this.view === 'first'; if (p && p.swingT > 0) this.hammer.rotation.x = -Math.PI / 2 - 0.3 + Math.sin((1 - p.swingT / 0.22) * Math.PI) * 1.2; else this.hammer.rotation.x = -Math.PI / 2 - 0.3; }
    // HUD: 一人称は視線の少し下に、頭の向きへゆっくり追従。模型は模型の上
    this.drawHUD();
    if (this.view === 'first') {
      const target = head.clone().add(fwd.clone().multiplyScalar(1.35)); target.y = head.y - 0.42;
      if (!this.hudPos) this.hudPos = target.clone();
      this.hudPos.lerp(target, 1 - Math.exp(-2.5 * dt));
      this.hudP.mesh.position.copy(this.hudPos); this.hudP.mesh.lookAt(head.x, head.y, head.z);
    } else if (this.dioramaC) {
      const st = w.stage;
      this.hudP.mesh.position.set(0, this.dioramaC.y + st.height / 2 * kModel(st) + 0.16, this.dioramaC.z);
      this.hudP.mesh.lookAt(head.x, head.y, head.z);
    }
    // 告知（READY・ミス・クリア）
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      this.banP.mesh.visible = true;
      this.banP.draw(this.bannerLines.join('|'), (g, W, H) => {
        rrect(g, 6, 6, W - 12, H - 12, 40, 'rgba(6,10,20,0.82)', '#ffc51a');
        g.textAlign = 'center'; g.textBaseline = 'middle';
        this.bannerLines.slice(0, 2).forEach((l, i) => { g.fillStyle = i ? '#f6f1e4' : '#ffc51a'; g.font = `900 ${i ? 52 : 96}px ${MONO}`; g.fillText(l, W / 2, i ? 220 : 110); });
      });
      const bp = head.clone().add(fwd.clone().multiplyScalar(1.6)); bp.y = head.y + 0.12;
      this.banP.mesh.position.copy(bp); this.banP.mesh.lookAt(head.x, head.y, head.z);
    } else this.banP.mesh.visible = false;
    // メニュー（開いたときに頭の正面へ置き、その場に固定）
    if (this.menu) {
      if (!this.menuPlaced) {
        // 3 人を見せる画面（エンディング・キャラクター紹介）では、板を小さく低めに置き、その奥の台に 3 人を立たせる
        const chars = !!this.charsMode;
        // 遊びの途中のメニュー（ポーズなど）は 1.05m の近さに置いて大きく見せる（1.45m だと文字が小さく、すぐ前のはしごの柱に挟まれて見えた）
        const mp = head.clone().add(fwd.clone().multiplyScalar(chars ? 1.45 : 1.05)); mp.y = head.y - (chars ? 0.62 : 0.04);
        this.menuP.mesh.position.copy(mp); this.menuP.mesh.lookAt(head.x, head.y - (chars ? 0.3 : 0.05), head.z);
        this.menuP.mesh.scale.setScalar(chars ? 0.78 : 1);
        if (chars) this.placeChars(head, fwd);
        this.menuPlaced = true;
      }
      this.menuP.mesh.visible = true;
      this.drawMenu();
      this.rayMenu();
    } else {
      this.menuP.mesh.visible = false;
      for (const c of this.ctrl) { c.ray.visible = false; c.dot.visible = false; }
    }
    this.poseChars(dt, t);
    this.hazardCues(dt, t, run, w);
    // はしごをつかめる位置なら手袋を水色に光らせる（グリップでつかめる合図）
    let canGrab = false;
    if (p && this.view === 'first' && p.state === 'ground' && run.g.phase === 'play') {
      for (const l of run.g.stage.ladders) if (!l.broken && Math.abs(l.x - p.x) <= 0.32 && (Math.abs(p.y - l.y0) < 0.28 || Math.abs(p.y - l.y1) < 0.28)) { canGrab = true; break; }
    }
    if (p && p.state === 'climb') canGrab = true;
    this.canGrab = canGrab;
    for (const o of this.ctrl) if (o.glove) { const m = o.glove.userData.mat; m.emissive.set(0x3fd8ff); m.emissiveIntensity += ((canGrab ? 0.55 + Math.sin(t * 8) * 0.25 : 0) - m.emissiveIntensity) * (1 - Math.exp(-12 * dt)); }
    // 快適性: ジャンプ・昇降・落下中の周辺減光（設定で無効化できる）
    let vig = 0;
    if (p && this.view === 'first' && this.S.vrVignette) {
      if (p.state === 'air') vig = Math.min(0.85, 0.35 + Math.abs(p.vy) * 0.06);
      else if (p.state === 'climb' && p.climbDir) vig = 0.45;
      else if (p.state === 'ground' && run.g.stage.byId[p.plat] === undefined) vig = 0.3; // 昇降機
    }
    this.vig.material.opacity += (vig - this.vig.material.opacity) * (1 - Math.exp(-10 * dt));
    this.vig.visible = this.vig.material.opacity > 0.01;
    // 頭が足場・梁に入ったら暗くする（押し戻しはしない）
    this.wallFade = this.view === 'first' && run ? this.headInside(head, w) : 0;
    if (this.fadeT > 0) this.fadeT -= dt;
    const fadeTarget = Math.max(this.wallFade ? 0.92 : 0, this.fadeT > 0 ? Math.min(1, this.fadeT / 0.2) : 0, run && run.g.phase === 'dying' && run.g.phaseT > 1.6 ? (run.g.phaseT - 1.6) / 0.4 : 0);
    this.fade.material.opacity += (fadeTarget - this.fade.material.opacity) * (1 - Math.exp(-14 * dt));
    this.fade.visible = this.fade.material.opacity > 0.01;
    void t; void o;
  }

  // ---------------------------------------------------------------- 3 人（エンディング・キャラクター紹介）を立体で
  placeChars(head, fwd) {
    if (!this.charsG) {
      const g = new THREE.Group(); g.name = 'vr-chars';
      const baseM = new THREE.MeshStandardMaterial({ color: 0x2a3550, roughness: 0.5, metalness: 0.4 });
      const ringM = new THREE.MeshBasicMaterial({ color: 0xffc51a, toneMapped: false });
      const mk = (m, x, s) => {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.1, 40), baseM); base.position.set(x, -0.05, 0); g.add(base);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.012, 6, 48), ringM); ring.rotation.x = Math.PI / 2; ring.position.set(x, 0.002, 0); g.add(ring);
        const h = new THREE.Group(); h.position.set(x, 0, 0); h.scale.setScalar(s); h.add(m); g.add(h); return h;
      };
      this.cHero = makeHero(); this.cGiant = makeGiant(); this.cMina = makeCaptive();
      this.cMina.userData.bub.visible = false;
      this.cG = [mk(this.cHero, -0.95, 1.05), mk(this.cGiant, 0, 0.42), mk(this.cMina, 0.95, 1.05)];
      // 床から台までの舞台（面の模型は隠すので、夜景の中に舞台だけが立つ）
      this.cStage = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1, 1.3), new THREE.MeshStandardMaterial({ color: 0x1b2438, roughness: 0.7, metalness: 0.3 }));
      g.add(this.cStage);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(3.12, 0.03, 0.03), ringM); edge.position.set(0, -0.11, 0.66); g.add(edge);
      // 照明（面の模型の照明は模型と一緒に隠れるので、舞台に専用の明かりを置く）と、足元の床
      g.add(new THREE.HemisphereLight(0xdfeeff, 0x3a2a20, 1.5));
      const key = new THREE.DirectionalLight(0xfff2dc, 2.6); key.position.set(1.5, 3, 3); key.target.position.set(0, 0.5, 0); g.add(key, key.target);
      const rim = new THREE.DirectionalLight(0x7fd8ff, 1.2); rim.position.set(-2, 2, -2); g.add(rim);
      this.cFloor = new THREE.Mesh(new THREE.CircleGeometry(7, 48), new THREE.MeshStandardMaterial({ color: 0x232c40, roughness: 0.9 }));
      this.cFloor.rotation.x = -Math.PI / 2; g.add(this.cFloor);
      this.charsG = g; this.scene.add(g); this.charsT = 0;
    }
    // 板の奥（2.6m）・目の高さより少し下の台。板の上に 3 人の全身が見える
    const c = head.clone().add(fwd.clone().multiplyScalar(2.6)); c.y = head.y - 0.42;
    this.charsG.position.copy(c); this.charsG.lookAt(head.x, c.y, head.z);
    const floor = new THREE.Vector3(); this.rig.getWorldPosition(floor);
    const h = Math.max(0.2, c.y - 0.1 - floor.y); this.cStage.scale.y = h; this.cStage.position.set(0, -0.1 - h / 2, 0); this.cFloor.position.set(0, floor.y - c.y + 0.002, 1.6);
  }
  poseChars(dt, t) {
    const on = !!this.charsMode && !!this.menu && this.menuPlaced;
    if (this.charsG) this.charsG.visible = on;
    // 3 人を見せる間は面の模型（足場・装置）と HUD を隠す（一人称だとすぐ横の装置などが 3 人を隠すため）。夜景は残す
    this.stageHolder.visible = !on;
    // メニューを開いている間（ポーズなど）も HUD を隠す（メニューの下端に重なって読みにくかったため）
    if (on || this.menu) this.hudP.mesh.visible = false; else if (this.active) this.hudP.mesh.visible = true;
    if (!on || !this.charsG) return;
    this.charsT += dt; const ct = this.charsT, end = this.charsMode === 'ending';
    this.cG.forEach((h, i) => { h.rotation.y = Math.sin(ct * 0.6 + i * 2) * 0.45; });
    poseHero(this.cHero, { state: 'ground', vy: 0, moving: false, walkPhase: 0, climbPhase: 0, hammer: 0, swingT: 0, landT: 0, facing: 1, front: true, victory: end || Math.sin(ct * 0.5) > 0.6 }, dt);
    poseGiant(this.cGiant, { state: end ? 'dizzy' : 'idle', t: ct, mood: Math.sin(ct * 0.4) > 0.3 ? 1 : 0, kind: 'barrel' }, dt);
    this.cGiant.rotation.z = end ? Math.sin(ct * 1.5) * 0.05 : 0;
    poseCaptive(this.cMina, { state: end || Math.sin(ct * 0.45) > 0.5 ? 'happy' : 'idle', thanks: end, yaw: 0 }, dt);
    this.cMina.userData.bub.visible = false;
    void t;
  }

  hazardCues(dt, t, run, w) {
    this.goalCue(dt, t, run, w);
    // 塔の正面から全体を見せている間（READY）は、塔そのものが見えるので行き先の札と全体図は出さない（面の名前の札と重なったため）
    if (this.overview && this.goalP) { this.goalP.mesh.visible = false; this.mapP.mesh.visible = false; }
    // 模型: 足元の輪
    if (this.locator.parent !== w.root) w.root.add(this.locator);
    const p = run && run.g.player;
    this.locator.visible = !!p && this.view === 'model' && run.g.phase !== 'dying';
    if (this.locator.visible) { this.locator.position.set(w.hero.position.x, w.hero.position.y + 0.03, w.hero.position.z); this.locator.scale.setScalar(1 + Math.sin(t * 5) * 0.08); }
    // 一人称: 同じ高さで近づいてくる危険のうち、視界の外（左右 35° より外）にあるもの
    const want = { '-1': 0, '1': 0 };
    if (p && this.view === 'first' && run.g.phase === 'play') {
      const g = run.g, cam = this.camera; cam.updateMatrixWorld();
      const inv = new THREE.Matrix4().copy(cam.matrixWorld).invert();
      const list = [...g.barrels.map((b) => [b.x, b.y, (b.dir || 0)]), ...g.bolts.map((b) => [b.x, b.y, b.vx > 0 ? 1 : -1]), ...g.crates.filter((c) => !c.still).map((c) => [c.x, c.y, 0]), ...g.bots.filter((b) => b.alive).map((b) => [b.x, b.y, b.dir])];
      for (const [x, y, dir] of list) {
        const dx = x - p.x, dist = Math.abs(dx);
        if (Math.abs(y - p.y) > 0.8 || dist > 7 || (dir && Math.sign(dir) === Math.sign(dx))) continue;   // 離れていく物は知らせない
        const v = new THREE.Vector3(...this.worldPos(x, y + 0.3)).applyMatrix4(inv);
        const ang = Math.atan2(v.x, -v.z);
        if (Math.abs(ang) < 0.61) continue;   // 見えている
        const side = ang > 0 ? 1 : -1;
        want[side] = Math.max(want[side], 1 - dist / 7);
      }
    }
    this.floorCues(dt, t, run, w);
    for (const a of this.warnArrows) {
      a.k += (want[a.side] - a.k) * (1 - Math.exp(-12 * dt));
      a.m.visible = a.k > 0.03;
      a.m.material.opacity = Math.min(1, a.k * 1.6) * (0.6 + 0.4 * Math.sin(t * 14));
      a.m.position.x = a.side * (0.105 - Math.sin(t * 10) * 0.004);
    }
  }
  // 一人称: 同じ足場で自分に向かって転がってくる樽（7m 以内、最大 3 個）の通り道を、床に赤い矢羽根の帯で示す。
  // 矢羽根は樽から自分の方へ流れ、近いほど濃い（視界の端の矢印だけでは、どの高さ・どの道から来るのか分かりにくかったため）
  floorCues(dt, t, run, w) {
    if (!this.floorL) {
      const c = document.createElement('canvas'); c.width = 128; c.height = 32; const x = c.getContext('2d');
      x.fillStyle = 'rgba(255,80,48,0.25)'; x.fillRect(0, 0, 128, 32);
      x.fillStyle = '#ff5030'; for (const o of [8, 72]) { x.beginPath(); x.moveTo(o, 2); x.lineTo(o + 28, 16); x.lineTo(o, 30); x.lineTo(o + 14, 30); x.lineTo(o + 42, 16); x.lineTo(o + 14, 2); x.closePath(); x.fill(); }
      const tex = new THREE.CanvasTexture(c); tex.wrapS = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
      this.floorL = [0, 1, 2].map(() => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.22), new THREE.MeshBasicMaterial({ map: tex.clone(), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
        m.material.map.wrapS = THREE.RepeatWrapping; m.material.map.needsUpdate = true; m.renderOrder = 30; m.visible = false; return m;
      });
    }
    const g = run && run.g, p = g && g.player;
    const on = !!p && this.view === 'first' && !this.menu && g.phase === 'play';
    const list = on ? g.barrels.filter((b) => !b.gone && b.state === 'roll' && b.plat === p.plat && Math.abs(b.x - p.x) < 7 && b.dir && Math.sign(b.dir) !== Math.sign(b.x - p.x)).sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x)).slice(0, 3) : [];
    this.floorShown = list.length;
    this.floorL.forEach((m, i) => {
      if (m.parent !== w.root) w.root.add(m);
      const b = list[i]; m.visible = !!b; if (!b) return;
      const dx = p.x - b.x, dy = p.y - b.y, len = Math.max(0.3, Math.hypot(dx, dy));
      m.scale.set(len, 1, 1);
      m.position.set((b.x + p.x) / 2, (b.y + p.y) / 2 + 0.03, w.hero.position.z);
      m.rotation.set(-Math.PI / 2, 0, 0); m.rotateOnWorldAxis(new THREE.Vector3(0, 0, 1), Math.atan2(dy, dx));
      // 帯の向き: 矢羽根は帯の +x（樽 → 自分）へ流れる
      const tx = m.material.map; tx.repeat.set(len / 0.5, 1); tx.offset.x = -(t * 2.2) % 1;
      m.material.opacity = 0.35 + 0.6 * (1 - Math.abs(dx) / 7);
    });
  }
  // 一人称の行き先の目印: ミナのいる場所に光の柱と「ミナ ↑ 上をめざせ」の札。
  // 面の始め（READY と GO の後 6 秒）ははっきり、そのあとは薄く残す（入場してすぐ、どこへ行けばよいか分からなかったため）
  goalCue(dt, t, run, w) {
    const g = run && run.g, cap = g && g.stage.captive;
    const on = !!cap && this.view === 'first' && !this.charsMode && !this.menu && (g.phase === 'intro' || g.phase === 'play');
    if (!this.goalG) {
      const G = new THREE.Group();
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, blending: THREE.AdditiveBlending }));
      G.add(beam); this.goalBeam = beam;
      this.goalP = new Panel(760, 220, 1.1); this.goalP.mesh.renderOrder = 40; G.add(this.goalP.mesh);
      // 面の全体図（足場・はしご・自分・ゴンザ・ミナ）。一人称だと面の全体が見えないため、面の始めに札の下へ出す
      this.mapP = new Panel(512, 512, 0.85); this.mapP.mesh.renderOrder = 40; G.add(this.mapP.mesh);
      this.goalG = G; this.scene.add(G); this.goalK = 0;
    }
    this.goalG.visible = on;
    if (!on) return;
    const plat = g.stage.byId[cap.plat], y = plat ? surfaceY(plat, cap.x) : g.stage.height;
    const top = new THREE.Vector3(...this.worldPos(cap.x, y)), floor = new THREE.Vector3(); this.rig.getWorldPosition(floor);
    const strong = g.phase === 'intro' || (g.phase === 'play' && g.phaseT < 6);
    this.goalK += ((strong ? 1 : 0.25) - this.goalK) * (1 - Math.exp(-3 * dt));
    const h = Math.max(1, top.y + 8 - floor.y);
    this.goalBeam.scale.set(1, h, 1); this.goalBeam.position.set(top.x, floor.y + h / 2, top.z);
    this.goalBeam.material.opacity = 0.12 + 0.28 * this.goalK * (0.8 + 0.2 * Math.sin(t * 4));
    const head = new THREE.Vector3(); this.camera.getWorldPosition(head); this.camera.updateMatrixWorld();
    // 札は正面 2.4m・目の高さより少し上。柱が視界の外なら、矢印でその向き（← →）を示す
    const v = top.clone().applyMatrix4(new THREE.Matrix4().copy(this.camera.matrixWorld).invert());
    const ang = Math.atan2(v.x, -v.z), arrow = Math.abs(ang) < 0.5 ? '↑' : ang > 0 ? '→' : '←';
    this.goalP.draw('goal' + arrow, (c, W, H) => {
      rrect(c, 6, 6, W - 12, H - 12, 40, 'rgba(6,10,20,0.8)', '#ffd34d');
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = '#ffd34d'; c.font = `900 84px ${MONO}`; c.fillText(arrow === '←' ? '← ミナ' : 'ミナ ' + arrow, W / 2, 82);
      c.fillStyle = '#f6f1e4'; c.font = `700 44px ${MONO}`; c.fillText(arrow === '↑' ? '光の柱のいちばん上をめざせ' : '光の柱の方へ・上をめざせ', W / 2, 160);
    });
    const q = new THREE.Quaternion(); this.camera.getWorldQuaternion(q);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q); fwd.y = 0; fwd.normalize();
    const lp = head.clone().add(fwd.multiplyScalar(2.4)); lp.y = head.y + 0.45;
    this.goalP.mesh.position.copy(lp); this.goalP.mesh.lookAt(head.x, lp.y, head.z);
    this.goalP.mesh.visible = this.goalK > 0.4; this.goalP.mesh.material.opacity = Math.min(1, (this.goalK - 0.4) * 2.5);
    // 全体図: 札の右下に。自分の位置は 0.25m 刻みで描き直す
    const st = g.stage, pl = g.player, b = g.boss;
    const key = ['map', st.id, Math.round(pl.x * 4), Math.round(pl.y * 4), b ? Math.round(b.x) : 0].join('|');
    this.mapP.draw(key, (c, W, H) => {
      rrect(c, 4, 4, W - 8, H - 8, 28, 'rgba(6,10,20,0.82)', 'rgba(255,255,255,0.35)');
      const pad = 34, k = (W - pad * 2) / Math.max(st.width, st.height), X = (x) => pad + x * k, Y = (y) => H - pad - y * k;
      c.lineCap = 'round';
      for (const l of st.ladders) { const lo = st.byId[l.lo], hi = st.byId[l.hi]; c.strokeStyle = l.broken ? 'rgba(120,130,140,0.6)' : '#3fb6c8'; c.lineWidth = 5; c.beginPath(); c.moveTo(X(l.x), Y(surfaceY(lo, l.x))); c.lineTo(X(l.x), Y(surfaceY(hi, l.x))); c.stroke(); }
      for (const q of st.platforms) { c.strokeStyle = q.kind === 'conveyor' ? '#d9a93a' : q.goal || q.id === 'TOP' ? '#ffd34d' : '#d8443a'; c.lineWidth = 9; c.beginPath(); c.moveTo(X(q.x0), Y(q.y0)); c.lineTo(X(q.x1), Y(q.y1)); c.stroke(); }
      for (const lf of st.lifts || []) { c.strokeStyle = 'rgba(120,200,255,0.7)'; c.lineWidth = 3; c.setLineDash([8, 8]); c.beginPath(); c.moveTo(X(lf.x), Y(lf.yMin)); c.lineTo(X(lf.x), Y(lf.yMax)); c.stroke(); c.setLineDash([]); }
      const dot = (x, y, r, fill, label) => { c.fillStyle = fill; c.beginPath(); c.arc(X(x), Y(y) - r, r, 0, Math.PI * 2); c.fill(); if (label) { c.font = `800 34px ${MONO}`; c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText(label, X(x), Y(y) - r * 2 - 8); } };
      if (b) dot(b.x, b.y, 16, '#7a5ca8', 'ゴンザ');
      const cp = st.byId[cap.plat]; dot(cap.x, cp ? surfaceY(cp, cap.x) : st.height, 13, '#3fd0b0', 'ミナ');
      dot(pl.x, pl.y, 13, '#ffc51a', 'あなた');
    });
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q); right.y = 0; right.normalize();
    const mp = head.clone().add(new THREE.Vector3(0, 0, -1).applyQuaternion(q).setY(0).normalize().multiplyScalar(2.2)).add(right.multiplyScalar(0.95)); mp.y = head.y + 0.05;
    this.mapP.mesh.position.copy(mp); this.mapP.mesh.lookAt(head.x, mp.y, head.z);
    this.mapP.mesh.visible = this.goalP.mesh.visible; this.mapP.mesh.material.opacity = this.goalP.mesh.material.opacity;
    this.offscreenMarks(g, head);
  }
  // 遊びの最中、ゴンザ・ミナが視界の外（正面から左右 34°・上下 29° より外）にいるときは、視界の縁に「← ゴンザ」のような小さな札を出す
  // （一人称では鉄骨が横と頭上にあり、ゴンザとミナが見回さないと分からなかったため）。面の始めの大きな札が出ている間は出さない
  offscreenMarks(g, head) {
    if (!this.markP) {
      this.markP = [new Panel(360, 110, 0.4), new Panel(360, 110, 0.4)];
      for (const m of this.markP) { m.mesh.renderOrder = 41; m.mesh.material.depthTest = false; this.goalG.add(m.mesh); }
    }
    const cap = g.stage.captive, cp = g.stage.byId[cap.plat];
    const who = [[g.boss && !g.boss.defeated ? [g.boss.x, g.boss.y + 2.4] : null, 'ゴンザ', '#b48cff'], [[cap.x, (cp ? surfaceY(cp, cap.x) : g.stage.height) + 0.9], 'ミナ', '#3fd0b0']];
    const inv = new THREE.Matrix4().copy(this.camera.matrixWorld).invert();
    this.marksShown = [];
    who.forEach(([pos, name, col], i) => {
      const m = this.markP[i];
      if (!pos || g.phase !== 'play' || this.goalP.mesh.visible) { m.mesh.visible = false; return; }
      const v = new THREE.Vector3(...this.worldPos(pos[0], pos[1])).applyMatrix4(inv);
      const yaw = Math.atan2(v.x, -v.z), pitch = Math.atan2(v.y, Math.hypot(v.x, v.z));
      if (Math.abs(yaw) < 0.6 && Math.abs(pitch) < 0.5) { m.mesh.visible = false; return; }
      const arrow = Math.abs(yaw) >= 0.6 ? (yaw > 0 ? '→' : '←') : (pitch > 0 ? '↑' : '↓');
      m.draw('mark' + name + arrow, (c, W, H) => {
        rrect(c, 4, 4, W - 8, H - 8, 50, 'rgba(6,10,20,0.82)', col);
        c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = col; c.font = `900 60px ${MONO}`;
        c.fillText(arrow === '←' ? '← ' + name : name + ' ' + arrow, W / 2, H / 2 + 2);
      });
      // 視界の縁（左右 0.5rad・上下 0.38rad まで）に寄せて 1.6m 先に置く。2 つ重ならないよう上下にずらす
      const cy = Math.max(-0.38, Math.min(0.38, pitch)) + (i ? -0.12 : 0.12) * (Math.abs(yaw) >= 0.6 ? 1 : 0);
      const cyaw = Math.max(-0.5, Math.min(0.5, yaw)) + (Math.abs(yaw) < 0.6 ? (i ? 0.2 : -0.2) : 0);
      const dir = new THREE.Vector3(Math.sin(cyaw) * Math.cos(cy), Math.sin(cy), -Math.cos(cyaw) * Math.cos(cy)).multiplyScalar(1.6);
      m.mesh.position.copy(dir.applyMatrix4(this.camera.matrixWorld)); m.mesh.lookAt(head);
      m.mesh.visible = true; m.mesh.material.opacity = 1; this.marksShown.push(name + arrow);
    });
  }
  headInside(head, w) {
    const K = K_FIRST, st = w.stage;
    const x = head.x / K, y = head.y / K, z = head.z / K;
    if (Math.abs(z) > DEPTH / 2) return 0;
    for (const p of st.platforms) {
      if (x < p.x0 || x > p.x1) continue;
      const s = surfaceY(p, x);
      if (y < s - 0.02 && y > s - p.thick - 0.05) return 1;
    }
    return 0;
  }

  rayMenu() {
    const mesh = this.menuP.mesh; mesh.updateMatrixWorld();
    let hovered = -1, hoverD = 0;
    for (const o of this.ctrl) {
      if (!o.source || o.hand !== 'right' && this.ctrl.some((q) => q.hand === 'right' && q.source)) { o.ray.visible = false; o.dot.visible = false; continue; }
      o.ray.visible = true;
      const m = o.c.matrixWorld;
      const origin = new THREE.Vector3().setFromMatrixPosition(m);
      const dir = new THREE.Vector3(0, 0, -1).transformDirection(m);
      this.raycaster.set(origin, dir);
      const hit = this.raycaster.intersectObject(mesh, false)[0];
      const gp = o.source.gamepad;
      const trig = !!(gp && gp.buttons[0] && gp.buttons[0].pressed);
      if (hit) {
        o.ray.scale.z = hit.distance; o.dot.visible = true; o.dot.position.copy(hit.point);
        const u = hit.uv; const px = u.x * this.menuP.c.width, py = (1 - u.y) * this.menuP.c.height;
        const row = (this.rows || []).find((r) => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h);
        if (row) {
          hovered = row.i;
          if (row.lr) hoverD = px < row.x + row.w * 0.5 ? -1 : 1;
          if (this.menu.sel !== row.i && !this.menu.items[row.i].disabled) { this.menu.sel = row.i; this.menu.render(); this.audio.play('menuMove'); }
          if (trig && !o.prevTrig) {
            const it = this.menu.items[row.i];
            if (it.lr && !it.act) this.menu.pick(row.i, hoverD);
            else this.menu.pick(row.i, 0);
            this.haptic(1, 0.3, 30);
          }
        }
      } else { o.ray.scale.z = 3; o.dot.visible = false; }
      o.prevTrig = trig;
    }
    this.hoverIdx = hovered; this.hoverD = hoverD;
  }
}

function vrTutorialText(step) {
  const t = { move: '左スティックで歩こう。右の旗まで', jump: '右 A でジャンプ。木箱を跳び越えよう', ladder: '青いはしごの前でグリップ（つかむ）→ 左スティック上で登る。赤い札のはしごは登れない',
    danger: '樽が来る！ 赤く光ったら転がってくる合図。跳び越すと 100 点', hammer: 'ハンマーを取って右トリガーで振ろう（地上だけ・8 秒）', device: '右端の装置の前で右トリガー' };
  return t[step.id] || step.text;
}
