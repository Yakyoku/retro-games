// Sky Climber VR — 描画の全体（renderer・照明・空・建物・都市・キャラクター・障害・予告・カメラ）。
// 通常 3D と WebXR で同じ World を使う。ロジック（core/）の状態を読み、補間した位置で描く。
import * as THREE from 'three';
const ZERO3 = new THREE.Vector3();
const smooth01 = (u) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
import { BuildingView } from './building.js';
import { City, makeSky, SKY } from './city.js';
import { makeMaterials, ClimberModel, FirstPersonHands, ResidentModel, BirdModel, HelicopterModel, loadCharacterModels } from './characters.js';
export { loadCharacterModels };
import { makeItem, Shards, Warnings, HoldMarkers, makeGondola, makeBeam, Sparks, Puffs, Weather } from './props.js';
import { Post } from './post.js';
import { WIN } from '../core/stages.js';

export const QUALITY = {
  pcHigh:    { id: 'pcHigh',    ja: '通常ブラウザー高画質', maxPR: 2.0,  shadow: 2048, wallTex: 2048, aniso: 16, city: 1.0, xrScale: 1.0, foveation: 0,   shadowEvery: 1, post: true,  skyLite: false },
  questHigh: { id: 'questHigh', ja: 'Quest 高画質',        maxPR: 1.25, shadow: 1024, wallTex: 2048, aniso: 8,  city: 0.6, xrScale: 1.0, foveation: 0.3, shadowEvery: 2, post: true,  skyLite: true },
  standard:  { id: 'standard',  ja: '標準',                maxPR: 1.5,  shadow: 1024, wallTex: 1024, aniso: 8,  city: 0.6, xrScale: 0.9, foveation: 0.5, shadowEvery: 2, post: true,  skyLite: false },
  light:     { id: 'light',     ja: '軽量',                maxPR: 1.0,  shadow: 0,    wallTex: 1024, aniso: 4,  city: 0.3, xrScale: 0.8, foveation: 1.0, shadowEvery: 4, post: false, skyLite: true },
};
export const QUALITY_ORDER = ['pcHigh', 'questHigh', 'standard', 'light'];

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class World {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false;
    r.xr.enabled = true; r.xr.setReferenceSpaceType('local-floor');
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.03, 2000);
    this.rig = new THREE.Group(); this.rig.name = 'rig'; this.rig.add(this.camera); this.scene.add(this.rig);
    this.pmrem = new THREE.PMREMGenerator(r);
    this.M = makeMaterials();
    this.quality = QUALITY.standard;
    this.frame = 0;
    this.camPos = V(0, 2, 4); this.camLook = V(0, 2, 0);
    this.fade = 0; // 0〜1（落下・復帰・壁への接近）
  }
  setQuality(q) {
    this.quality = QUALITY[q] || QUALITY.standard;
    this.resize();
    if (this.sun) { const s = this.quality.shadow; this.sun.castShadow = s > 0; if (s > 0) { this.sun.shadow.mapSize.set(s, s); if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; } } }
    if (this.renderer.xr.isPresenting === false) this.renderer.xr.setFramebufferScaleFactor(this.quality.xrScale);
    /* 窓の住人（1 人 約 4.3 万三角形）の影は、通常ブラウザー高画質だけ。窓の奥にいて影はほとんど見えないのに、影の描画でもう 1 回ぶん描いていた */
    for (const rm of this.residents || []) rm.group.traverse((o) => { if (o.isMesh) o.castShadow = this.quality.id === 'pcHigh'; });
  }
  resize() {
    const r = this.renderer, c = r.domElement;
    const w = c.clientWidth || innerWidth, h = c.clientHeight || innerHeight;
    if (r.xr.isPresenting) return;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.maxPR));
    r.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (this.post) this.post.setSize(w, h, r.getPixelRatio());
  }
  // 実際に描いている解像度（表示解像度と区別して記録するため）
  drawSize() { const v = new THREE.Vector2(); this.renderer.getDrawingBufferSize(v); return { w: v.x, h: v.y, css: { w: this.renderer.domElement.clientWidth, h: this.renderer.domElement.clientHeight }, dpr: window.devicePixelRatio || 1 }; }

  // 棟を読み込む（前の棟は捨てる）
  setStage(game) {
    this.clearStage();
    const theme = game.def.theme, sky = SKY[theme];
    this.theme = theme; this.game = game;
    /* 342 回目: 夜景（青紫の壁）では左手の青い輪が壁の色に沈んだ（rv9 の 1 人の中）→ 夜だけ左手の輪を明るい水色に（右手の橙・意味の色分けはそのまま） */
    const root = this.stageRoot = new THREE.Group(); this.scene.add(root);
    // 空と環境マップ（反射と環境光に使う。項目 1〜4）
    const lite = this.quality.skyLite || this.renderer.xr.isPresenting;
    const skyMesh = makeSky(theme, { lite }); this.skyMesh = skyMesh; root.add(skyMesh);
    const envScene = new THREE.Scene(); const envSky = makeSky(theme, { lite: true }); envScene.add(envSky);
    this.envRT = this.pmrem.fromScene(envScene, 0.02, 1, 2000); this.env = this.envRT.texture;
    envSky.geometry.dispose(); envSky.material.dispose(); /* 環境マップを焼いたら空の複製は不要 */
    this.scene.environment = this.env; this.scene.environmentIntensity = sky.env;   // キャラクターなど envMap を持たない材質にも空の光が回る
    this.scene.fog = new THREE.FogExp2(sky.fog, sky.fogD); this.fogBase = sky.fogD;
    this.renderer.toneMappingExposure = sky.exposure;
    // 照明（項目 30）: 主光（太陽・影あり）＋空と地面の環境光＋輪郭を浮かせる逆光
    this.hemi = new THREE.HemisphereLight(sky.hor, theme === 'night' ? 0x14121c : 0x5a5248, sky.hemi); root.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(sky.sun, sky.sunI);
    this.sunDir = V(...sky.sunDir).normalize();
    sun.shadow.camera.left = -6; sun.shadow.camera.right = 6; sun.shadow.camera.top = 6; sun.shadow.camera.bottom = -6; sun.shadow.camera.near = 1; sun.shadow.camera.far = 45;
    sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.025; sun.shadow.radius = 2.5;
    root.add(sun, sun.target);
    const rim = this.rim = new THREE.DirectionalLight(theme === 'night' ? 0x7f9cff : theme === 'dusk' ? 0xffb080 : 0xcfe4ff, theme === 'night' ? 0.9 : 0.7);
    rim.position.set(-3, 4, 6); root.add(rim, rim.target);
    // 夜・夕方: ネオンと街灯の色の光（手元を照らす）
    this.accents = [];
    if (theme === 'night') { for (const [c, x] of [[0xff3fa4, -2.5], [0x3fe0ff, 2.5]]) { const p = new THREE.PointLight(c, 7, 10, 1.6); p.position.set(x, 2, 2.5); root.add(p); this.accents.push(p); } }
    if (theme === 'dusk') { const p = new THREE.PointLight(0xffa860, 3, 10, 1.5); p.position.set(0, 2, 3); root.add(p); this.accents.push(p); }
    /* 屋上で顔を映すときの補助光（ふだんは 0。最初から置いておき、点けた瞬間に材質を作り直さない） */
    this.faceLight = new THREE.PointLight(0xfff1e0, 0, 7, 1.6); root.add(this.faceLight);
    /* 屋上の紙吹雪（登りきった瞬間から降る。VR でも同じものが見える） */
    { const n = 420, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), pal = [[1, 0.78, 0.1], [1, 0.25, 0.3], [0.15, 0.62, 1], [0.25, 0.85, 0.4], [1, 1, 1], [1, 0.4, 0.75]];
      for (let i = 0; i < n; i++) { const c = pal[i % pal.length]; col.set(c.map((v) => Math.pow(v, 2.2)), i * 3); } /* 色は画面で見える値で書き、計算用の値に直して渡す */
      const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); cg.setAttribute('color', new THREE.BufferAttribute(col, 3));
      this.confetti = new THREE.Points(cg, new THREE.PointsMaterial({ size: 0.11, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, fog: false }));
      /* カメラのすぐ前を通る紙が画面をふさがないよう、1 枚の大きさに上限をつける */
      this.confetti.material.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <fog_vertex>', 'gl_PointSize = min(gl_PointSize, 16.0 * scale / 270.0);\n#include <fog_vertex>'); };
      this.confetti.visible = false; this.confetti.frustumCulled = false; this.confT = -1; root.add(this.confetti); }
    if (this.post) this.post.setTheme(sky.grade);
    // 建物と都市
    this.bv = new BuildingView(game.b, { theme, quality: this.quality, envMap: this.env }); root.add(this.bv.group);
    this.bv.setFog(new THREE.Color(sky.fog), sky.fogD);
    this.city = new City(theme, { density: this.quality.city, heroW: game.b.cols * 1.7, heroTop: game.b.top, envMap: this.env, lite: this.quality.id === 'light' }); root.add(this.city.group);
    /* 276 回目: 夕方の棟が「橙色に塗っただけ」で夕方に見えなかった（初見 2 人）。壁の出っ張りは 5cm で、低い西日でも影がほとんど出ない →
       右手前の見えない隣のビルが落とす大きな影を足す: 壁の下の方は青い日陰、上の方だけ金色の西日（境目は右へゆるく下がる）。登るほど光の中へ出る。
       影を落とすだけの板（色も奥行きも書かない）を、太陽の向きへ 9m 先（カメラより後ろ）に置く。影の無い画質・VR では出ない（今まで通り） */
    if (theme === 'dusk') { const d = V(...sky.sunDir).normalize(), t0 = 9, q = d.clone().multiplyScalar(t0), Y0 = game.b.top * 0.42, k = -0.16, top = (qx) => Y0 + k * (qx - q.x) + q.y;
      const W2 = 70, g = new THREE.BufferGeometry(), x0 = q.x - W2, x1 = q.x + W2;
      g.setAttribute('position', new THREE.Float32BufferAttribute([x0, -60, q.z, x1, -60, q.z, x1, top(x1), q.z, x0, -60, q.z, x1, top(x1), q.z, x0, top(x0), q.z], 3));
      const occ = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })); occ.castShadow = true; occ.frustumCulled = false; root.add(occ); }
    // キャラクター
    this.climber = new ClimberModel(this.M); root.add(this.climber.group); this.setBand(this.bandLv || 0);
    this.fpHands = new FirstPersonHands(this.M); root.add(this.fpHands.group);
    this.residents = [new ResidentModel(this.M, 'oyaji'), new ResidentModel(this.M, 'obachan'), new ResidentModel(this.M, 'oyaji')];
    for (const rm of this.residents) { rm.group.visible = false; rm.group.traverse((o) => { if (o.isMesh) o.castShadow = true; }); root.add(rm.group); }
    this.birds = [0, 1, 2].map(() => { const b = new BirdModel(this.M); b.group.visible = false; root.add(b.group); return b; });
    this.items = new Map(); this.itemPool = { pot: [], can: [], bucket: [], bottle: [] };
    this.shards = new Shards(); root.add(this.shards.mesh);
    this.sparks = new Sparks(); root.add(this.sparks.points);
    this.warn = new Warnings(); root.add(this.warn.group);
    this.markers = new HoldMarkers(); root.add(this.markers.mesh); this.markers.colL = theme === 'night' ? 0x8fe8ff : 0x39a8ff;
    this.zoneViews = new Map();
    for (const z of game.hz.zones) {
      if (z.kind === 'gondola') { const g = makeGondola(this.env); root.add(g); this.zoneViews.set(z.id, g); }
      if (z.kind === 'crane') { const g = makeBeam(this.env); g.scale.x = z.w / 2.8; root.add(g); this.zoneViews.set(z.id, g); }
    }
    this.heli = new HelicopterModel(this.M); this.heli.group.position.set(0, game.b.top + 1.0, -5.5); this.heli.group.rotation.y = 0.4; root.add(this.heli.group);
    this.heliLift = 0;
    // 雨・風の筋・舞う葉や紙（項目 26）、煙と粉じん（項目 28）、接地影（項目 30）
    this.weather = new Weather(theme); root.add(this.weather.group);
    this.puffs = new Puffs(); root.add(this.puffs.group);
    this.contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.puffs.tex, color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false }));
    this.contact.renderOrder = 1; root.add(this.contact);
    this.trails = new Map();
    this.setQuality(this.quality.id);
    this.renderer.shadowMap.needsUpdate = true;
    /* 前の棟だけが使っていた材質・テクスチャを GPU から解放する。新しい棟でも使うもの（主人公・住人など共有のもの）は残す。
       以前はジオメトリしか解放しておらず、棟を出入りするたびにテクスチャが約 30 枚ずつ残っていた（12 回で 41 → 413 枚を計測） */
    if (this.oldRes) { const cur = stageResources(this.scene); for (const t of this.oldRes.tex) if (!cur.tex.has(t)) t.dispose(); for (const m of this.oldRes.mat) if (!cur.mat.has(m)) m.dispose(); this.oldRes = null; }
  }
  clearStage() {
    if (!this.stageRoot) return;
    { const r = stageResources(this.stageRoot); if (this.oldRes) { for (const t of r.tex) this.oldRes.tex.add(t); for (const m of r.mat) this.oldRes.mat.add(m); } else this.oldRes = r; }
    this.scene.remove(this.stageRoot);
    this.bv?.dispose();
    /* 骨のテクスチャ（主人公・住人・カモメを棟ごとに作り直すので 1 棟あたり約 9 枚）と、棟の中の光の影の地図も解放する */
    this.stageRoot.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose(); if (o.isLight && o.shadow && o.shadow.map) { o.shadow.map.dispose(); o.shadow.map = null; } });
    this.envRT?.dispose();
    this.stageRoot = null;
  }
  /** 予告のあいだ落下物を持つ位置（185 回目）: 住人が窓台の先・胸の前に持ち（小さくゆする。186 回目に窓台の上へ下げた）、最後の 0.4 秒で窓の外の落とし始めの位置（ゲームの it.x, it.y, it.z）へ運んで手を離す。
   *  以前は物が窓の中ほどに浮いていて住人の手から 38cm（最大 72cm）離れ、落ちる瞬間に 1 tick で 52cm 跳んでいた */
  /* 住人の声（こらー・ほいっ）: 鳴らした声の包絡と母音を、その窓に出る住人の口へ渡す（次に住人を置くときに位置で照合。218 回目） */
  residentSay(pos, env, rate, vow) { if (env) this.pendSay = { x: pos.x, y: pos.y, env, rate, vow, ttl: 0.3 }; }
  dropHoldPos(it, w) { const hold = V(w.x, w.y + WIN.y0 + 0.1 + Math.sin(performance.now() / 90) * 0.015, 0.2), rel = V(it.x, it.y, it.z);
    return hold.lerp(rel, smooth01(1 - it.t / 0.4)); }
  itemModel(it) {
    let m = this.items.get(it.id);
    if (!m) { m = this.itemPool[it.item].pop() || makeItem(it.item, this.env); this.stageRoot.add(m); this.items.set(it.id, m); m.userData.kind = it.item; }
    m.visible = true; return m;
  }

  // view: { mode:'flat'|'xr', interp: { body, hands }, targets:{L,R}, t, dt, headWorld?, xrHands? }
  update(dt, game, view) {
    this.frame++;
    if (this.bandLv === 2) { const h = (performance.now() / 3500) % 1, b = this.M.band, t = this.M.bandTail; b.emissive.setHSL(h, 1, 0.4); t.emissive.setHSL(h, 1, 0.42); t.color.setHSL(h, 0.9, 0.6); }
    const b = game.b, hz = game.hz, P = view.interp;
    const theme = this.theme;
    this.skyMesh.material.uniforms.uTime.value += dt;
    const camW = this.camera.getWorldPosition(V());
    this.city.update(dt, camW);
    this.bv.update(dt, camW);
    // 高度に応じて霞を少し濃く（地上が遠のいて見える。項目 27）
    this.scene.fog.density = this.fogBase * (1 + Math.min(0.6, Math.max(0, camW.y) / 120));
    // 窓のガラス戸
    this.bv.updateSashes((i) => hz.win[i].active ? hz.win[i].close : 0);
    // 夜のネオンの点滅（帯電の予告で激しく）
    if (this.bv.neonMat) { const zw = hz.zones.find((z) => z.kind === 'neon' && (z.state === 'warn' || z.on)); const fl = zw ? (Math.sin(performance.now() / 30) > 0 ? 1.9 : 0.4) : 1.15 + Math.sin(performance.now() / 700) * 0.12;   /* 285 回目: 2.0 では字が白く飛び、まわりの壁まで白くにじんだ（初見 2 人）→ 色が残る明るさへ */ this.bv.neonMat.emissiveIntensity = fl; }
    if (this.bv.beacon) this.bv.beacon.material.emissiveIntensity = (Math.sin(performance.now() / 300) > 0.6) ? 5 : 0.3;
    // 主人公
    const flat = view.mode === 'flat';
    this.climber.group.visible = flat;
    this.fpHands.group.visible = !flat;
    const st = game.state, since = view.sinceHit ?? 9;
    const hands = {};
    for (const s of ['L', 'R']) {
      const h = game.climber.hands[s], ip = P.hands[s];
      const hzOf = (id) => b.holds[id]?.z ?? 0.08, zm = (this.handZ ||= { L: 0.08, R: 0.08 }); let hz = zm[s];
      if (h.hold != null) hz = zm[s] = hzOf(h.hold); else if (h.reach) hz = zm[s] + (hzOf(h.reach.to) - zm[s]) * Math.min(1, h.reach.t * 1.4); else zm[s] = hz = 0.08;   /* 手の奥行き: 保持点の z（ひとやすみの床板の縁・手すりは壁から 0.85m。221 回目） */
      hands[s] = { x: ip.x, y: ip.y, z: hz, held: h.hold != null, reach: !!h.reach, curl: h.hold != null ? 0.9 : h.reach ? 0.05 : 0.35 }; if (h.reach) { hands[s].rt = h.reach.t; hands[s].tz = hzOf(h.reach.to); const th = b.holds[h.reach.to]; if (th) hands[s].to = { x: th.x, y: th.y }; }   /* 伸ばしの進み具合（つかむ直前に手の高さの目標をつかんだ後の高さへ寄せる） */
      /* 指先を保持点の実際の面に添える（174 回目: 指先と建物の面の距離が中央 6.1cm・最大 13.8cm で、握りこぶしが宙に浮いていた）。
         保持点ごとに一度だけ、標準の握りでの中指の先から 26 方向へ光線を出し、いちばん近い面に指先が触れる分だけ手をずらす（描画だけ。ゲームの保持点は変えない） */
      const want = h.hold != null ? this.gripDelta(h.hold, b.holds[h.hold], s) : h.reach ? this.gripDelta(h.reach.to, b.holds[h.reach.to], s).clone().multiplyScalar(smooth01((h.reach.t - 0.2) / 0.6)) : ZERO3;
      const go = (this.gripOff ||= { L: new THREE.Vector3(), R: new THREE.Vector3() })[s]; if (h.reach || (h.hold != null && go.distanceTo(want) < 0.004)) go.copy(want); else go.lerp(want, 1 - Math.exp(-dt * 12));   /* 2 段目の合わせ込みで寄せる量が変わったときは 0.1 秒ほどでなめらかに寄せる */   /* 伸ばしの進み具合に合わせて移すので、つかんだ瞬間にずれが残らない（遅れて追うと、つかんだ手のずれが最大 4.1cm に増えた） */
      hands[s].x += go.x; hands[s].y += go.y; hands[s].z += go.z;
    }
    let expr = 'calm', look = null, mode = 'climb'; this.gameState = st; this.cheer = Math.max(0, (this.cheer || 0) - dt);
    const anyReach = game.climber.hands.L.reach || game.climber.hands.R.reach;
    if (st === 'fall' || st === 'grace') { expr = 'fall'; mode = st === 'fall' ? 'fall' : 'climb'; look = this.camera.getWorldPosition(V()); }
    else if (since < 0.7) { expr = 'surprise'; look = this.camera.getWorldPosition(V()); }
    else if (st === 'mantle' || st === 'clear') { expr = 'joy'; mode = st === 'clear' ? 'joy' : 'climb'; look = this.camera.getWorldPosition(V()); }
    else if (anyReach) { expr = 'reach'; const r = game.climber.hands.L.reach || game.climber.hands.R.reach; const t = b.holds[r.to]; look = V(t.x, t.y + 0.2, 0); }
    else if (game.climber.heldCount() === 1) expr = 'strain';
    else if ((this.cheer || 0) > 0) expr = 'glad';   /* 表情の強さの段階: 10m ごとの「少し嬉しい」（口を閉じたほほえみ）と、屋上・クリアの「大喜び」（口を開けて笑う）を分ける */
    else if (view.idle > 4) { expr = 'calm'; look = this.camera.getWorldPosition(V()); } // しばらく止まると振り返る
    /* 表情の保持: 強い表情（落下・驚き・喜び）はすぐ出す。弱い側へ戻るのは、いまの表情が 0.45 秒続けて求められなくなってから（伸ばし↔落ち着きのちらつき止め） */
    { const PRI = { fall: 5, surprise: 4, joy: 3, reach: 2, strain: 2, glad: 1, calm: 0 }; const cur = this.exprCur || 'calm';
      if (expr === cur) this.exprMiss = 0; else { this.exprMiss = (this.exprMiss || 0) + dt;
        if (PRI[expr] > PRI[cur] || this.exprMiss >= 0.45) { this.exprCur = expr; this.exprMiss = 0; } else expr = cur; } }
    /* 目が手より先に次の保持点へ（202 回目）: 伸ばしていない間は、次に動かしそうな手（下にある方・空いている方）が真上へ伸ばしたときの行き先を見ておく。
       もとは伸ばし始めてから行き先を見ていたので、伸ばし始めの瞬間の頭の向きは行き先から 29〜34° ずれ、手より 0.07 秒遅れて向いていた（tools/measure/gaze-lead.cjs） */
    if (!look && st === 'play' && !anyReach) { const c = game.climber, L = c.hands.L, R = c.hands.R, s = L.hold == null ? 'L' : R.hold == null ? 'R' : (L.y <= R.y ? 'L' : 'R'); const tg = c.findTarget(s, 0, 1); if (tg) look = V(tg.x, tg.y + 0.2, 0); }
    if (!look) look = V(P.body.x, P.body.y + 1.0, -0.5);
    this.bv.fadeLedges(dt, P.body, flat);
    if (flat) this.climber.update(dt, { body: P.body, ledges: game.b.ledges, hands, expr, look, mode, cheer: (this.cheer || 0) > 0 ? Math.min(1, (1.6 - this.cheer) / 0.25) * Math.min(1, this.cheer / 0.5) : 0, feet: this.footholds(game, this.climber.lift ? { x: P.body.x + this.climber.lift.x + (this.climber.comX || 0), y: P.body.y + this.climber.lift.y } : P.body, P.body), floorY: game.top, wind: theme === 'tower' ? 2 : 1, idle: view.idle || 0 });   /* idle: 止まっている秒数（見回し・重心移動に使う。渡し忘れで待機の見回しが動いていなかった） */
    /* 309 回目: 人物の影を窓の板にも（interior.js の bodyShadow）。骨の位置から胴・脚・腕のカプセル 7 本を渡す。VR では自分の体を描かないので出さない */
    { const um = this.bv.interiorMat && this.bv.interiorMat.uniforms; if (um) { const on = flat && this.climber.group.visible; if (on) { this.climber.group.updateMatrixWorld(true); const B = this.climber.B, w = (n) => B[n].getWorldPosition(V());
      const head = w('head'), chest = w('chest'), hips = w('hips'), segs = [[head.clone().add(V(0, 0.1, 0)), chest, 0.13], [chest, hips, 0.17], [hips, w('footL'), 0.09], [hips, w('footR'), 0.09], [w('upperL'), w('handL'), 0.06], [w('upperR'), w('handR'), 0.06], [w('thighL'), w('thighR'), 0.1]];
      segs.forEach(([a, b2, r], i) => { um.uCA.value[i].copy(a); um.uCB.value[i].copy(b2); um.uCR.value[i] = r; }); um.uSun.value.copy(this.sunDir); } else { for (const v of um.uCA.value) v.set(0, -999, 0); for (const v of um.uCB.value) v.set(0, -999, 0); } } }
    /* 指ごとの曲げを面に合わせる（177 回目: 4 本を同じ割合で曲げると、中指は面に触れても小指 3.5cm・人さし指 1.7cm 浮いていた）。
       つかんで 8 tick たったら保持点ごとに一度だけ、各指の曲げの倍率 0.5〜1.6 で指先と面（最も近い点の接平面）の距離を調べ、0.7cm に最も近いものを使う */
    if (flat) for (const s of ['L', 'R']) { const h = game.climber.hands[s], gl = this.climber.gloves && this.climber.gloves[s]; if (!gl) continue;
      const hs = (this.heldTicks ||= { L: 0, R: 0 }); hs[s] = h.hold != null && !h.reach ? hs[s] + 1 : 0;
      if (hs[s] === 0) { gl.kf = [1, 1, 1, 1]; continue; }
      const key = s + h.hold, fit = (this.fingerFit ||= new Map());
      /* 2 段目の合わせ込み: 握りが落ち着いた 20 tick 目に、実際の中指の先からいちばん近い面までの残りを測り、1.2cm より離れていれば保持点ごとに一度だけ手をその分寄せる
         （1 段目は標準の握りの指先の位置で見積もるので、窓枠の横で 3.1cm 残っていた＝178 回目。手を横に倒して指を枠へ向ける案は、指先が手のひら側へ曲がって 4.0cm に悪化したのでやめた） */
      if (hs[s] === 20 && b.holds[h.hold].kind !== 'roof' && !(this.gripRefined ||= new Set()).has(key) && this.gripCache && this.gripCache.has(key)) {   /* 屋上の縁は中指が別の面を拾って他の指が離れた（1.4→3.5cm）ので除く */ this.gripRefined.add(key);
        this.climber.group.updateMatrixWorld(true); const GB = gl.bones, p2 = GB.middle2.getWorldPosition(V()), p3 = GB.middle3.getWorldPosition(V()), tip = p3.clone().add(p3.clone().sub(p2).multiplyScalar(0.9));
        let best = null, bd = 1; for (const d of this.gripDirs) { this.gripRc.set(tip, d); const hit = this.gripRc.intersectObjects(this.gripSolids.get(this.bv), false)[0]; if (hit && hit.distance < bd) { bd = hit.distance; best = hit.point; } }
        if (best && bd > 0.012) { const out = this.gripCache.get(key).clone().add(best.clone().sub(tip).multiplyScalar((bd - 0.007) / bd)); if (out.y > 0.07) out.y = 0.07; if (out.z < -0.03) out.z = -0.03; out.clampLength(0, 0.18); this.gripCache.set(key, out); this.gripPlane.set(key, { p: best.clone(), n: tip.clone().sub(best).normalize() }); fit.delete(key); } }
      if (fit.has(key)) { gl.kf = fit.get(key); continue; }
      const pl = this.gripPlane && this.gripPlane.get(key); if (!pl) { fit.set(key, [1, 1, 1, 1]); continue; }
      if (hs[s] < 8) continue;
      this.climber.group.updateMatrixWorld(true); const GB = gl.bones, names = ['index', 'middle', 'ring', 'pinky'], base = 0.9, res = [];
      for (let i = 0; i < 4; i++) { let bk = 1, be = 9; const b2 = GB[names[i] + '2'], b3 = GB[names[i] + '3'];
        for (let k = 0.5; k <= 1.601; k += 0.05) { gl.pose(i, base * gl.fingerK[i] * k); b2.parent.updateMatrixWorld(true);
          const p2 = b2.getWorldPosition(V()), p3 = b3.getWorldPosition(V()), tip = p3.clone().add(p3.clone().sub(p2).multiplyScalar(0.9)), d = tip.sub(pl.p).dot(pl.n), e = Math.abs(d - 0.007) + (d < 0 ? 0.02 : 0);
          if (e < be) { be = e; bk = k; } }
        res.push(+bk.toFixed(2)); }
      fit.set(key, res); gl.kf = res; }
    /* つかむ音の先鳴らし: 画面の手が保持点（つかむ位置）から 1cm 以内に入った tick で知らせる。ゲーム側の「つかんだ」は伸ばしの終わり（減速しきった所）なので、
       そのまま鳴らすと手が 1〜4 tick 先に着いて見えた（160 回目の計測）。つかめない保持点（閉まった窓など）では鳴らさない */
    { const fe = this.climber.footEv; if (fe && fe.length) { if (flat && this.onFoot && st === 'play') for (const e of fe) this.onFoot(e, game); fe.length = 0; } }   /* 足が足場に着いた音（219 回目） */
    if (flat && this.onPreGrab && st === 'play') for (const s of ['L', 'R']) { const h = game.climber.hands[s], r = h.reach;
      if (!r || r.t < 0.6 || r.pre === r.to || !game.climber.available(r.to)) continue; const hp = b.holds[r.to], hw = this.climber.B['hand' + s].getWorldPosition(V());
      const gd = this.gripDelta(r.to, hp, s); if (Math.hypot(hw.x - hp.x - gd.x, hw.y - (hp.y + gd.y - 0.092)) < 0.01) { r.pre = r.to; this.onPreGrab(s, r.to, game); } }
    if (this.faceLight) { const on = st === 'clear' && flat; this.faceLight.intensity += ((on ? (theme === 'night' ? 9 : 5) : 0) - this.faceLight.intensity) * Math.min(1, dt * 3); if (on) this.faceLight.position.copy(this.camera.position).add(V(0, 0.3, 0)); }
    if (this.confetti) { const cf = this.confetti, pa = cf.geometry.attributes.position, n = pa.count;
      if (st !== 'clear') { cf.visible = false; this.confT = -1; }
      else { if (this.confT < 0) { this.confT = 0; cf.visible = true; for (let i = 0; i < n; i++) pa.setXYZ(i, P.body.x + (Math.random() - 0.5) * 6, game.top + 1.2 + Math.random() * 6, -3.2 + Math.random() * 3.6); }
        this.confT += dt; const t = this.confT;
        for (let i = 0; i < n; i++) { let y = pa.getY(i) - (0.7 + (i % 7) * 0.09) * dt; if (y < game.top + 0.03) y = game.top + 0.03; pa.setY(i, y); if (y > game.top + 0.05) pa.setX(i, pa.getX(i) + Math.sin(t * 2.6 + i) * 0.5 * dt); }
        pa.needsUpdate = true; } }
    if (st === 'clear') { // 屋上: ヘリへ駆け寄ってつかまり、飛び立つ
      this.heliLift += dt;
      const t = this.heliLift;
      /* 前へ寄る・上がる動きを急に始めて急に止めていた（加速度が一瞬で無限大）→ なめらかに加速・減速する（距離と時刻は以前と同じ） */
      const ss = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * u * (u * (u * 6 - 15) + 10); };   /* 始めと終わりで加速度も 0 */
      const up = t - 1.2, rise = up <= 0 ? 0 : up < 0.6 ? up * up / 1.2 : up - 0.3;   /* 上昇は 0.6 秒かけて毎秒 1.6m まで加速 */
      this.heli.group.position.y = game.top + 1.0 + rise * 1.6;
      this.heli.group.position.z = -5.5 + ss(0, 1.7, t) * 3.84;
    } else this.heliLift = 0;
    this.heli.update(dt, 1);
    // 住人: 窓を閉める人・物を落とす人
    /* どの住人が出るかは窓で決める（偶数の窓＝おやじ、奇数の窓＝おばちゃん）。同じ人が 2 か所に要るときは空いている人が出る */
    let ri = 0, pipNext = null; const used = new Set(); if (this.pendSay && (this.pendSay.ttl -= dt) < 0) this.pendSay = null;
    const useRes = (x, y, z, mode, k, pref = 0, grip = null) => { let idx = pref % 2; if (used.has(idx)) idx = [0, 1, 2].find((i) => !used.has(i)); const rm = this.residents[idx]; if (!rm) return; used.add(idx); ri = used.size; rm.group.visible = true; rm.group.position.set(x, y, z); rm.group.rotation.y = 0; const ps = this.pendSay; if (ps && Math.abs(ps.x - x) < 1.2 && Math.abs(ps.y - y) < 2.5) { rm.expr.say(0.4, ps.env, ps.rate, ps.vow); this.pendSay = null; } rm.update(dt, mode, k, grip); };
    for (const it of hz.items) {
      const w = b.windows[it.win];
      if (it.phase === 'warn') { const p = this.dropHoldPos(it, w); /* 住人は部屋の中（z −0.16）に立って窓台から身を乗り出す（186 回目: 以前は壁の外 z 0.02 に立ち、窓台より下の体が外に見えていた） */ useRes(w.x, w.y + WIN.y0 - 0.1, -0.16, 'lean', 0, it.win, { L: p.clone().add(V(-0.1, -0.02, 0)), R: p.clone().add(V(0.1, -0.02, 0)) }); if (!pipNext) pipNext = { x: w.x, y: w.y + WIN.y0 - 0.25, win: it.win }; }
    }
    const pipOk = flat && !view.noPip;   /* 小窓はプレイ中の通常画面だけ（タイトルの実演や結果画面には出さない） */
    this.pip = pipOk && !(view.sinceHit < 1.8) ? pipNext : null;   /* 当たった直後は「何が・どこに」の文が同じ場所に出るので、小窓は出さない */
    for (let i = 0; i < hz.win.length && ri < this.residents.length; i++) { const w = hz.win[i]; if (w.resident && w.state === 'closing' && Math.abs(b.windows[i].y - P.body.y) < 8 && !(flat && Math.abs(b.windows[i].x - P.body.x) < 0.75 && b.windows[i].y + WIN.y1 > P.body.y - 1.3 && b.windows[i].y + WIN.y0 < P.body.y + 0.5)) {   /* 338 回目: 主人公の体のすぐ後ろの窓で住人が窓を閉めると、体と住人が重なって前後が読めなかった（rv9 の 2 人の高・中）→ 通常画面では、体が重なる窓の住人は出さない（窓が閉まる予告の赤い線とガラス戸の動きはそのまま） */ const wx = b.windows[i].x, bot = b.windows[i].y + WIN.y0 + (1 - w.close) * (WIN.y1 - WIN.y0 - 0.08) + 0.02; /* ガラス戸の下の桟（building.js の updateSashes と同じ式） */ useRes(wx, b.windows[i].y + WIN.y0 - 0.2 + Math.max(0, 0.6 - w.close) * 0.65, -0.2, 'close', w.close, i, { /* 高い位置の桟には背伸びして手を伸ばす */ L: V(wx - 0.28, bot, -0.02), R: V(wx + 0.28, bot, -0.02) }); } }
    for (let i = 0; i < this.residents.length; i++) if (!used.has(i)) this.residents[i].group.visible = false;
    // 落下物
    const live = new Set();
    for (const it of hz.items) {
      live.add(it.id); const m = this.itemModel(it);
      if (it.phase === 'warn') { const w = b.windows[it.win]; m.position.copy(this.dropHoldPos(it, w)); m.rotation.set(0, 0, 0); }
      else { m.position.set(it.x, it.y, it.z); m.rotation.set(it.rot, it.rot * 0.7, 0); }
    }
    for (const [id, m] of this.items) if (!live.has(id)) { m.visible = false; this.itemPool[m.userData.kind].push(m); this.items.delete(id); }
    // 鳥
    this.birds.forEach((bm, i) => {
      const bd = hz.birds[i]; bm.group.visible = !!bd; if (!bd) return;
      /* 見た目だけの弧: 主人公から離れた所では沖を飛び、主人公の手前で壁ぎわへ寄ってまた離れる。進む向きへ機首を向け、
         曲がる内側へ体を傾ける（傾き＝atan(速さ×曲がる速さ／重力)、見やすいよう 1.6 倍・最大 0.75rad） */
      const bx = bd.phase === 'warn' ? -bd.dir * (b.halfW + 2.5) : bd.x, rx = bx - P.body.x, off = Math.max(0, Math.abs(rx) - 0.6), ex = Math.exp(-(off * off) / 2.56);
      const zo = 0.7 * (1 - ex), dzdx = 0.7 * ex * 2 * off / 2.56 * Math.sign(rx);   /* なめらかな弧（傾きが途中で跳ばない）: 主人公の ±0.6m は壁ぎわ、離れると沖 0.7m（2.2m だと通常画面のカメラの横に出て見えなくなった＝撮影で確認） */
      bm.group.position.set(bx, bd.by ?? bd.y, bd.z + 0.25 + zo);
      const yaw = Math.atan2(bd.dir, bd.dir * dzdx); /* 機首（体の +z）を進む向きへ */
      bm.yawRate = dt > 0 && bm.yaw0 != null ? Math.atan2(Math.sin(yaw - bm.yaw0), Math.cos(yaw - bm.yaw0)) / dt : 0; bm.yaw0 = yaw;
      const v = bd.phase === 'warn' ? 0 : 3.2, bank = Math.max(-0.75, Math.min(0.75, -Math.atan(v * bm.yawRate / 9.8) * 1.6));
      bm.bank = (bm.bank ?? 0) + (bank - (bm.bank ?? 0)) * (1 - Math.exp(-dt * 6));
      bm.group.rotation.set(0, yaw, 0); bm.group.rotateZ(bm.bank);
      const yNow = bm.group.position.y; bm.vy = dt > 0 && bm.y0 != null && Math.abs(yNow - bm.y0) < 0.5 ? (yNow - bm.y0) / dt : 0; bm.y0 = yNow;
      bm.update(dt, bd.phase === 'warn' ? 0.6 : 1.0, bd.phase === 'warn' ? 0 : bm.vy); /* 飛んでいる間は毎秒 2.9 回。上下の速さで羽ばたき／滑空を変える */
    });
    /* カモメが来る前の「顔見せ」: ゲーム中のカモメは頭が 12px ほどで顔が読めない（撮影で確認）。予告のあいだだけ、画面の外で待っているカモメの顔を小窓に映す */
    if (pipOk && !this.pip && !(view.sinceHit < 1.8)) { const i = hz.birds.findIndex((x) => x.phase === 'warn'); if (i >= 0 && i < this.birds.length) { const g = this.birds[i].group.position; this.pip = { bird: true, x: g.x, y: g.y, z: g.z, dir: hz.birds[i].dir }; } }
    // 大型障害
    for (const z of hz.zones) {
      const v = this.zoneViews.get(z.id);
      if (v) { v.position.set(z.x, z.kind === 'gondola' ? z.y0 - 0.3 : z.y0 - 0.2, 0); if (z.kind === 'crane') v.rotation.z = Math.sin(hz.t * 2 * Math.PI / z.period + z.phase) * 0.05; }
      /* 269 回目: ゴンドラはカメラと主人公の間（手前 0.45〜0.8m）を通るので、重なる間は半透明にして体と手がかりを隠さない（通常 3D だけ。VR は自分の目で見る位置なので変えない） */
      if (v && z.kind === 'gondola') { const gy = z.y0 - 0.3, over = flat && Math.abs(P.body.x - z.x) < 1.6 && P.body.y > gy - 0.05 && P.body.y < gy + 1.95; /* 前の板（gy+0.35〜1.05）が胴と頭（体の 0.9m 下〜0.4m 上）に重なる間だけ。頭の上・足の下を通るときは障害として濃いまま見せる */ v.userData.fade = Math.max(0, Math.min(1, (v.userData.fade || 0) + (over ? dt / 0.25 : -dt / 0.4)));
        const op = 1 - 0.55 * v.userData.fade; if (!v.userData.mats) { v.userData.mats = []; v.traverse((o) => { if (o.isMesh && !v.userData.mats.includes(o.material)) v.userData.mats.push(o.material); }); }
        for (const m of v.userData.mats) { const t = op < 0.999; if (m.transparent !== t) { m.transparent = t; m.depthWrite = !t; m.needsUpdate = true; } m.opacity = op; } }
      if (v && v.userData.lamp) v.userData.lamp.visible = Math.sin(performance.now() / 160) > 0;
      if (v && v.userData.flags) v.userData.flags.forEach((f, i) => { f.rotation.z = Math.sin(performance.now() / 180 + i) * 0.5; });
      if (z.kind === 'neon' && z.on && Math.random() < 0.6) this.sparks.emit(z.x + (Math.random() - 0.5) * z.w, z.y0 + Math.random() * (z.y1 - z.y0), 0.3, 3, 0.4);
    }
    this.shards.update(dt); this.sparks.update(dt);
    // 予告の帯
    const W = [];
    for (const it of hz.items) { const top = it.phase === 'warn' ? b.windows[it.win].y + WIN.y0 : it.y; W.push({ x: it.x, y0: Math.max(0, Math.min(top - 0.6, P.body.y - 0.2)), y1: Math.min(top, P.body.y + 2.4), w: 0.36, alpha: it.phase === 'warn' ? 0.42 + 0.22 * Math.sin(performance.now() / 80) : 0.6, color: 0xff4a1a, speed: -1.2 }); } // 落下物の通り道: 壁の色に埋もれない濃い赤橙
    /* 329 回目: 落ちてくる途中でも帯が落下物の高さから続き、窓 2〜3 枚分の柱になった（rv8 の 2 人とも高）→ 帯の上の端は主人公の 2.4m 上まで（それより上は「▼ 落ちてくる！」の札と落下物そのもので分かる） */
    /* 320 回目: 帯が主人公の 1.6m 下まで縦いっぱいに続き「警告の柱」に見えた（rv7 の 2 人とも）→ 落下物から主人公の頭の少し下（体の中心 −0.2m）までに縮める。それより下は当たらないので要らない */
    /* 308 回目: 幅 0.5m・濃さ .85 の山形の帯が窓 1 列を真っ赤に塗り、画面でいちばん強い要素になっていた（初見 2 人の共通の中）→ 幅 0.36m・濃さ .6（予告中は .42±.22 で点滅）。上の「上から！」の札と落下物の点滅は変えない */
    // 閉まりかけの窓: 窓いっぱいに赤い警告の帯（閉まるほど濃く、速く点滅）。手をかけている窓がどれか一目で分かる
    for (let i = 0; i < hz.win.length; i++) { const w = hz.win[i]; if (!w.active || w.state !== 'closing') continue; const wd = b.windows[i]; if (Math.abs(wd.y + 1.3 - P.body.y) > 3 || Math.abs(wd.x - P.body.x) > 2.6) continue;   /* 312 回目: 横 5m までだと画面の外の窓の縁だけが右端に切れた赤い帯として出た（初見 2 人の共通の中）→ 手が届く範囲の窓（横 2.6m・縦 3m）だけ */
      /* 279 回目: 窓いっぱいの大きな赤いジグザグが「描画の崩れ」に見えた（初見 2 人）→ 窓の縁を赤く光る枠（4 辺の細い帯）にし、中は小さな山形を薄く並べる */
      { const al = 0.5 + 0.3 * w.close + 0.2 * Math.sin(performance.now() / (120 - 70 * w.close)), ya = wd.y + WIN.y0 - 0.06, yb = wd.y + WIN.y1 + 0.06, ww = WIN.w + 0.2, t = 0.06;
        /* 310 回目: 中の薄い山形も、夜は縁と重なって「窓いっぱいの赤い格子」に見えた（初見 2 人の共通の高: 06 が予告の記号で埋まる）→ 中の山形はやめ、赤く光る縁だけで知らせる */
        if (false) W.push({ x: wd.x, y0: ya, y1: yb, w: ww, alpha: al * 0.18, color: 0xff2a2a, speed: -0.8, z: 0.09, tile: true });   /* 295 回目: 中の山形 .45 では窓が赤いジグザグの板になり、壁より目立った（初見 2 人の共通の中）→ .18 に。閉まる窓は赤い縁で分かる */
        /* 319 回目: 4 辺の縁のうち左右の縦の 2 本が、主人公の両脇の「意味の分からない赤い縦線」に見えた（rv7 の 2 人とも）→ 縦の縁をやめ、上の縁（下りてくるガラス）と、
           手をかける窓台の帯（太さ 0.1m）だけにする。閉まると届かなくなる所＝窓台が赤く光る */
        W.push({ x: wd.x, y0: yb - t, y1: yb, w: ww, alpha: Math.min(1, al * 1.2), color: 0xff3a2a, speed: 0.6, z: 0.095, solid: true }, { x: wd.x, y0: ya - 0.02, y1: ya + 0.08, w: ww, alpha: Math.min(1, al * 1.5), color: 0xff3a2a, speed: -0.6, z: 0.2, solid: true }); } }   /* 336 回目: 窓台に並ぶ小さな赤い山形が細かいノイズに見え、落下物の帯と区別しにくかった（rv9 の 2 人の高・中）→ 閉まる窓の縁は山形のない光る線（点滅は透明度で） */
    /* 294 回目: カモメの横の帯が壁の端から端まで通り、落下物の縦の帯と交差して画面が矢印で埋まった（初見 2 人の共通の高）→ 帯は来る側の端から主人公の 1.2m 先までにし、
       落下物の縦の帯と交わる所（±0.4m）は切って、縦の帯を優先して見せる */
    /* 317 回目: カモメの横の帯（高さ 0.5m）と落下物の縦の帯が同じ太さの山形で、向き以外に見分けがつかなかった（初見の高）→ カモメは高さ 0.22m の細い「進路の線」に（濃さは 1.6 倍）。太い縦の帯＝落ちてくる物、細い横の線＝飛んでくる鳥 */
    for (const bd of hz.birds) if (bd.phase === 'warn') { const E = b.halfW + 1, xa = bd.dir > 0 ? -E : P.body.x - 1.2, xb = bd.dir > 0 ? P.body.x + 1.2 : E, al = 0.3 + 0.2 * Math.sin(performance.now() / 70);
      const cuts = hz.items.map((it) => [it.x - 0.4, it.x + 0.4]).filter(([c0, c1]) => c1 > xa && c0 < xb).sort((p, q) => p[0] - q[0]); let x0 = xa;
      for (const [c0, c1] of [...cuts, [xb, xb]]) { if (c0 - x0 > 0.3) W.push({ x: (x0 + c0) / 2, y0: bd.y - 0.11, y1: bd.y + 0.11, w: c0 - x0, alpha: al * 1.6, color: 0xff7a3a, speed: bd.dir * 1.5, z: 0.5 }); x0 = Math.max(x0, c1); } }
    for (const z of hz.zones) {
      /* 310 回目: ネオンの火花の範囲を水色の山形で一面に敷くと、柱が山形の模様に見えて画面が記号で埋まった（初見 2 人の共通の高）→ 範囲は光る縁（4 辺）で囲み、中の山形は火花が出ている間だけ薄く */
      if (z.kind === 'neon' && (z.state === 'warn' || z.on)) { const t = 0.05, ea = z.on ? 0.9 : 0.45 + 0.25 * Math.sin(performance.now() / 90), cx = z.x, ya = z.y0, yb = z.y1, ww = z.w;
        if (z.on) W.push({ x: cx, y0: ya, y1: yb, w: ww, alpha: 0.22, color: 0x6fe7ff, speed: 2, tile: true });
        W.push({ x: cx, y0: yb - t, y1: yb, w: ww, alpha: ea, color: 0x6fe7ff, speed: 0.6 }, { x: cx, y0: ya, y1: ya + t, w: ww, alpha: ea, color: 0x6fe7ff, speed: -0.6 },
          { x: cx - ww / 2 + t / 2, y0: ya + t, y1: yb - t, w: t, alpha: ea, color: 0x6fe7ff, speed: -0.6 }, { x: cx + ww / 2 - t / 2, y0: ya + t, y1: yb - t, w: t, alpha: ea, color: 0x6fe7ff, speed: -0.6 }); }
      if ((z.kind === 'gondola' || z.kind === 'crane') && Math.abs((z.y0 + z.y1) / 2 - P.body.y) < 5) W.push({ x: 0, y0: z.y1 + 0.02, y1: z.y1 + 0.1, w: b.halfW * 2, alpha: 0.4, color: 0xffc040, speed: 0.4, z: 0.03 });
    }
    this.warn.setHole(P.body.x, P.body.y + 0.15, flat ? 1 : 0); this.warn.set(W);
    // 保持点の目印
    /* 331 回目: 高い所や障害を見せるためにカメラが引くと輪が小さく細くなった → カメラが体から 3.9m より離れたぶん輪を大きく（最大 1.6 倍。VR は実寸のまま） */
    this.markers.set(view.markers || [], flat ? Math.max(1, Math.min(1.6, camW.distanceTo(V(P.body.x, P.body.y + 0.6, 0)) / 3.9)) : 1);
    this.weather.update(dt, camW);
    this.puffs.update(dt);
    // 接地影: 壁に落ちる柔らかい影（通常 3D のみ）
    this.contact.visible = flat; this.contact.position.set(P.body.x + 0.12, P.body.y - 0.55, 0.012); this.contact.scale.set(1.5, 2.4, 1);
    // 落下物の光の尾
    for (const it of hz.items) { if (it.phase !== 'fall') continue; let tr = this.trails.get(it.id); if (!tr) { tr = this.puffs.makeTrail(); this.stageRoot.add(tr); this.trails.set(it.id, tr); }
      const len = Math.min(1.6, 0.25 + it.vy * 0.16); tr.position.set(it.x, it.y + len / 2 + 0.08, it.z - 0.02); tr.scale.set(0.2, len, 1); }
    for (const [id, tr] of this.trails) if (!hz.items.some((it) => it.id === id && it.phase === 'fall')) { this.stageRoot.remove(tr); tr.geometry.dispose(); tr.material.dispose(); this.trails.delete(id); }
    // 影: 太陽の光の範囲を主人公の周りに寄せ、画質設定の間隔で更新
    const focus = V(P.body.x, P.body.y, 0.4);
    this.sun.position.copy(focus).addScaledVector(this.sunDir, 20); this.sun.target.position.copy(focus); this.sun.target.updateMatrixWorld();
    this.rim.position.set(focus.x - 3, focus.y + 3, 6); this.rim.target.position.copy(focus); this.rim.target.updateMatrixWorld();
    for (const a of this.accents) a.position.y = P.body.y + 0.5;
    if (this.quality.shadow > 0 && this.frame % this.quality.shadowEvery === 0) this.renderer.shadowMap.needsUpdate = true;
  }
  // 足を置く場所（身体の下の帯・窓台・配管の留め金）
  footholds(game, body, base = body) { /* body: 見た目の体（手の方へ寄せたぶんを含む）。地面に立つかは遊びの体（base）で決める */
    const out = {};
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? -1 : 1, x = body.x + sg * 0.16, y = body.y - 1.2;
      if (base.y - 1.45 < (game.climber.support()?.y ?? -9) + 0.06) { out[s] = { x: body.x + sg * 0.14, y: (game.climber.support()?.y ?? 0) + 0.03, ground: true }; continue; }
      /* ひとやすみの床板: 腰が床板より上に来たら足は床板の上に置く（床板の下の足場へ脚を伸ばすと床板を通り抜ける。221 回目） */
      { const l = game.b.ledges.find((q) => Math.abs(x - q.x) < 0.9 && body.y - 0.5 > q.y + 0.02 && body.y - 1.45 < q.y + 0.4); if (l) { out[s] = { x: Math.max(l.x - 0.85, Math.min(l.x + 0.85, x)), y: l.y + 0.03, z: 0.4, slab: true }; continue; } }
      /* 腰が床板の高さを通る間（床板の縁から手すりへ移る間）は、足は床板の下の足場に置かず下へぶら下げる（下の足場に置くと、ひざが曲がって床板に入っていた。222 回目） */
      if (game.b.ledges.some((q) => Math.abs(x - q.x) < 1.0 && body.y - 0.5 > q.y - 0.75 && body.y - 0.5 <= q.y + 0.02)) { out[s] = null; continue; }
      let best = null, bd = 0.55;
      for (const h of game.climber.index.near(x, y, 0.55)) { if (h.y > body.y - 1.0) continue; /* 高すぎる足場はひざが折れきって向きが反転するので使わない（計測で 1 tick にすねが 35cm 跳んだ） */ const d = Math.hypot(h.x - x, (h.y - y) * 1.4); if (d < bd) { bd = d; best = h; } }
      /* 足場がない・足場に脚が届かないときは壁に足の裏を押しつける（180 回目: 1 棟目で足の 56% の時間がぶら下がり。その 9 割は「選んだ足場に脚が届かない」で、
         片手のときに支えがなく重心が手の真下から外れていた）。同じ点に 0.22m 離れるまで置いたままにして（足を壁の上で滑らせない）、窓の開口（壁より奥）には置かない */
      const sm = game.climber.heldCount() === 0 ? null : this.smearPoint(s, sg, x, body.y - 1.12);
      out[s] = best ? { x: best.x, y: best.y + 0.03, z: best.z, alt: sm } : sm;
    }
    return out;
  }
  smearPoint(s, sg, x, y) {
    { const want = { x, y }, prev = (this.smear ||= {})[s];
      if (prev && Math.hypot(prev.x - want.x, prev.y - want.y) < 0.22) return prev;
      let sx = want.x, z = null; for (const dx of [0, sg * 0.1, -sg * 0.1, sg * 0.2, -sg * 0.2, sg * 0.3, -sg * 0.3]) { z = this.wallZ(want.x + dx, want.y); if (z != null) { sx = want.x + dx; break; } }   /* 窓の開口なら、横の壁や窓枠まで最大 0.3m ずらす（開口は柱の間の 6 割を占める） */
      return (this.smear[s] = z == null ? null : { x: sx, y: want.y, z, smear: true }); }
  }
  // 通常 3D のカメラ（後方斜め・上の保持点が見える高さ）
  /** 建物の当たり判定に使う面（動くガラス戸・ガラス・室内の板を除く）。棟ごとに一度だけ集める */
  solidList() { if (!this.gripSolids) this.gripSolids = new WeakMap(); let solids = this.gripSolids.get(this.bv);
    if (!solids) { solids = []; const bv = this.bv; this.bv.group.traverse((o) => { if ((o.isMesh) && o !== bv.rooms && o !== bv.sashGlass && o !== bv.sashes && !(o.material && (o.material.transparent || o.material === bv.glassMat))) solids.push(o); }); this.gripSolids.set(this.bv, solids); }
    return solids; }
  /** (x, y) の壁の表面の z。窓の開口など壁より 2cm 以上奥なら null（そこには足を置かない）。5cm 角ごとに覚えておく */
  wallZ(x, y) { const key = Math.round(x * 20) + ',' + Math.round(y * 20), c = (this.wallCache && this.wallCacheB === this.bv) ? this.wallCache : (this.wallCacheB = this.bv, this.wallCache = new Map());
    if (c.has(key)) return c.get(key);
    const rc = this.wallRc || (this.wallRc = new THREE.Raycaster()); rc.far = 1; rc.set(new THREE.Vector3(x, y, 0.6), new THREE.Vector3(0, 0, -1)); this.bv.group.updateMatrixWorld(true);
    const hit = rc.intersectObjects(this.solidList(), false)[0], z = hit && hit.point.z > -0.02 ? hit.point.z : null; c.set(key, z); return z; }
  /** 保持点 id の握りのずらし量（描画用）。標準の握りでの中指の先（保持点から 左右 ∓1.6cm・下 3.1cm・壁から 3.8cm）に最も近い建物の面へ、
   *  指の太さ（芯から 0.7cm）を残して寄せる。動くガラス戸・ガラス・室内の板は除く。12cm より遠い面には寄せない */
  gripDelta(id, hp, s) {
    const key = s + id, c = (this.gripCache && this.gripCacheB === this.bv) ? this.gripCache : (this.gripCacheB = this.bv, this.gripPlane = new Map(), this.fingerFit = new Map(), this.gripRefined = new Set(), this.gripCache = new Map());   /* 棟が替わったら面と指の合わせ込みも作り直す */
    if (c.has(key)) return c.get(key);
    const solids = this.solidList();
    if (!this.gripDirs) { this.gripDirs = []; for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) this.gripDirs.push(new THREE.Vector3(x, y, z).normalize()); this.gripRc = new THREE.Raycaster(); this.gripRc.far = 0.12; }
    const tip = new THREE.Vector3(hp.x + (s === 'L' ? -0.016 : 0.016), hp.y - 0.031, 0.038); let best = null, bd = 1;
    /* 看板の縁（中継）は鉄の枠（z 0.04〜0.16）の前にある輪（z 0.18）をつかむ。標準の位置だと手が枠の中に埋まり、指先が枠の裏に触れているとみなされて寄せていなかった（175 回目） */
    /* 階の帯（cornice）は帯（床 −0.08〜+0.05m・前へ 0.11m）の前の角の斜めの面から探し、指を帯の角にかける（上面まで 8.8cm 上げると体が持ち上がって足場から足が離れ、足のずれ 95% 値が 0.19→1.1cm に増えた＝176 回目） */
    const from = hp.kind === 'relay' ? tip.clone().setZ(0.2) : hp.kind === 'cornice' ? new THREE.Vector3(tip.x, hp.y + 0.05, 0.13) : tip;
    this.bv.group.updateMatrixWorld(true);
    for (const d of this.gripDirs) { this.gripRc.set(from, d); const hit = this.gripRc.intersectObjects(solids, false)[0], w = d.y > 0.1 ? 2.5 : 1; if (hit && hit.distance * w < bd) { bd = hit.distance * w; best = hit.point; } }   /* 上の面へ寄せると腕が伸びて反対の手が届きにくくなる（上へ 4.7cm 寄せた回で反対の手のずれが最大 4.1cm）ので、上向きは 2.5 倍遠いものとして選ぶ */
    if (best) { bd = best.distanceTo(from); (this.gripPlane ||= new Map()).set(key, { p: best.clone(), n: from.clone().sub(best).normalize() }); }   /* 指ごとの曲げの合わせ込みに使う面（最も近い点と、そこから指先の側への向き） */
    const out = new THREE.Vector3(); if (best && bd > 0.007) out.copy(best).sub(from).multiplyScalar((bd - 0.007) / bd); out.add(from).sub(tip);
    const upMax = hp.kind === 'cornice' ? 0.07 : 0.025; if (out.y > upMax) out.y = upMax; if (out.z < -0.03) out.z = -0.03;   /* 上へは 2.5cm・壁の方へは 3cm まで（窓の上枠で上 4.7cm・奥 4.7cm 寄せると腕が伸び、反対の手のずれが最大 4.1cm に増えた） */
    c.set(key, out); return out;
  }
  updateFlatCamera(dt, body, opts = {}) {
    const k = 1 - Math.exp(-dt * 4);
    const off = opts.offset || V(0.95, 0.35, 3.7);
    const lo = opts.lookOffset || V(0, 0.85, 0);
    /* 先読み: 体の進む向き（ならした速さ）のぶんだけカメラと注視点を先へ寄せる。登っている間は上が広く見え、次の保持点と落下物の予告が早く入る */
    if (!this.camBodyP || opts.snap || Math.hypot(body.x - this.camBodyP.x, body.y - this.camBodyP.y) > 2) { this.camBodyP = { x: body.x, y: body.y }; this.camVel = { x: 0, y: 0 }; }
    if (dt > 0) { const kv = 1 - Math.exp(-dt * 1.0); this.camVel.x += ((body.x - this.camBodyP.x) / dt - this.camVel.x) * kv; this.camVel.y += ((body.y - this.camBodyP.y) / dt - this.camVel.y) * kv; this.camBodyP = { x: body.x, y: body.y }; }
    /* 落下中は下へ大きく先読みして落ちる先を見せる（208 回目）: 速さのならし（1 秒）では 0.9 秒の落下に間に合わず、下へは 0.25m までだった。落下の間だけ下へ 0.9m（注視点は 1.17m）へ 0.8 秒の S 字で寄せる（一次の追従では寄せ始めにカメラの加速度が跳ね、最大 7→25m/秒²） */
    this.camFallT = Math.max(0, Math.min(0.8, (this.camFallT || 0) + (this.gameState === 'fall' ? dt : -dt))); if (opts.snap) this.camFallT = 0; { const u = this.camFallT / 0.8; this.camFallK = u * u * (3 - 2 * u); }
    const ly = Math.max(-0.25, Math.min(0.45, this.camVel.y * 0.5)), lead = opts.arc ? { x: 0, y: 0 } : { x: 0, y: ly + (-0.9 - ly) * this.camFallK }; this.camLead = lead;
    const want = V(body.x + off.x + lead.x, body.y + off.y + lead.y, off.z), look = V(body.x + lo.x + lead.x, body.y + lo.y + lead.y * 1.3, lo.z);
    this.camPos.lerp(want, opts.snap ? 1 : k); this.camLook.lerp(look, opts.snap ? 1 : k);
    this.rig.position.set(0, 0, 0); this.rig.quaternion.identity();
    this.camKickY = (this.camKickY || 0) * Math.exp(-dt * 12);   /* つかんだ瞬間の小さな沈み込み（体重が乗った手ごたえ） */
    this.camera.position.copy(this.camPos); this.camera.position.y -= this.camKickY;
    /* 屋上到達で後ろ（壁の手前）から前（屋上側）へ回り込むとき、まっすぐ寄せると体と壁の縁を突き抜ける → 途中ほど高く・横へふくらませて、頭の上を弧を描いて回る */
    if (opts.arc) { const r = Math.min(1, Math.abs(this.camPos.z - want.z) / 5.25), s = Math.sin(Math.PI * r); this.camera.position.y += 1.5 * s; this.camera.position.x += 1.1 * s * Math.sign(off.x || 1); }
    this.camera.lookAt(this.camLook);
  }
  /* ごほうびのハチマキ: 0 = いつもの黄色、1 = 金（つやのある金属）、2 = 虹（色がゆっくり変わって光る）。材質の値を変えるだけなので描画プログラムは増えない */
  setBand(lv) { const b = this.M.band, t = this.M.bandTail; if (!this.bandBase) this.bandBase = { r: b.roughness, m: b.metalness, tc: t.color.clone(), tr: t.roughness, tm: t.metalness };
    const B = this.bandBase; this.bandLv = lv | 0;
    b.roughness = lv ? 0.26 : B.r; b.metalness = lv ? 0.9 : B.m; t.roughness = lv ? 0.3 : B.tr; t.metalness = lv ? 0.85 : B.tm; t.color.copy(lv === 1 ? new THREE.Color(0xffc934) : B.tc);
    b.emissive.setHex(lv === 1 ? 0x7a4c00 : 0); t.emissive.setHex(lv === 1 ? 0x7a4c00 : 0);
    /* 頭の帯だけでは小さくて気づけないので、たなびく尾を長く太くして遠目にも分かるようにする */
    if (this.climber) for (const x of this.climber.tails) x.t.scale.set(lv === 2 ? 3.4 : lv === 1 ? 2.8 : 1, lv === 2 ? 4.4 : lv === 1 ? 3.4 : 1, 1); }
  burst(x, y, kind) { this.shards.burst(x, y, 0.3, kind); this.puffs.burst(x, y, 0.32, kind); }
  /* 事前準備: いま隠れている物（落下物・住人・鳥・予告・破片など）も一度だけ全部描いて、描画プログラムを先に作っておく。
     これをしないと、初めて出る瞬間に作ることになり、画面が引っかかる。「準備中」の表示の裏で呼ぶ */
  pipSetup() { if (this.pipRT) return; this.pipRT = new THREE.WebGLRenderTarget(296, 236, { type: THREE.HalfFloatType, depthBuffer: true });
    this.pipScene = new THREE.Scene(); this.pipQuadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.pipScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: this.pipRT.texture, depthTest: false, depthWrite: false, fog: false }))); }
  prewarm() {
    /* 落下物は出番が来てから作っていたので、その材質の描画プログラムが途中で作られていた。種類ごとに 1 個ずつ先に作って隠しておく */
    for (const k of Object.keys(this.itemPool)) if (!this.itemPool[k].length) { const m = makeItem(k, this.env); m.visible = false; m.userData.kind = k; this.stageRoot.add(m); this.itemPool[k].push(m); }
    if (this.quality.post) { this.pipSetup(); try { this.renderer.compile(this.pipScene, this.pipQuadCam); } catch (e) { /* 先に作れなくても、出番で作られるだけ */ } }
    const hidden = [], culled = [];
    this.scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } if ((o.isMesh || o.isPoints) && o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
    if (this.quality.shadow > 0) this.renderer.shadowMap.needsUpdate = true;   /* 影の描画プログラムも一緒に */
    try { this.render(); } finally { for (const o of hidden) o.visible = false; for (const o of culled) o.frustumCulled = true; }
    return hidden.length;
  }
  /* ワイプ: 物を落とそうとしている住人が画面の上に隠れているとき、その顔を小窓に映す（通常画面のみ）。
     小窓の位置（CSS ピクセル・左上基準）は pipRect に入れ、枠は app 側の DOM が描く */
  renderPip() {
    const p = this.pip, r = this.renderer, c = r.domElement, W = c.clientWidth || innerWidth, H = c.clientHeight || innerHeight; this.pipRect = null; if (!p) return;
    const v = this._pv || (this._pv = new THREE.Vector3()); const small = H < 500; let w = small ? 104 : 148, h = small ? 84 : 118, x, top;
    const cam = this.pipCam || (this.pipCam = new THREE.PerspectiveCamera(31, 1, 0.1, 40));
    if (p.bird) {   /* カモメ: 来る側の端、予告の札のとなりに。高さはカモメが通る高さに合わせる */
      w = small ? 92 : 124; h = small ? 74 : 100; v.set(0, p.y, 0.3).project(this.camera); const sy = (1 - (v.y * 0.5 + 0.5)) * H;
      const off = Math.round(Math.max(small ? 150 : 200, (this.birdLabelW || 0) + 10)); x = p.dir > 0 ? off : W - w - off; top = Math.round(Math.max(small ? 70 : 96, Math.min(H - h - 96, sy - h / 2)));
      cam.position.set(p.x + p.dir * 0.5, p.y + 0.1, p.z + 0.34); cam.lookAt(p.x + p.dir * 0.13, p.y + 0.045, p.z);
    } else {
      v.set(p.x, p.y + 0.3, 0.3).project(this.camera); if (v.y < 0.72 && Math.abs(v.x) < 1) return; /* 住人が画面に見えているなら出さない */
      const cx = Math.max(-0.8, Math.min(0.8, v.x)); x = Math.round(Math.max(8, Math.min(W - w - 8, (cx * 0.5 + 0.5) * W - w / 2))); top = small ? 128 : 132;
      /* 低い画面（スマートフォンの横向き）では、札の真下に置くと主人公の 1 階上の手がかりを隠す → 「▼ 上から！」の札の横（画面の中央寄り）へ、上の方に並べる */
      if (small) { const lx = (cx * 0.5 + 0.5) * W; x = Math.round(Math.max(8, Math.min(W - w - 8, lx < W / 2 ? lx + 78 : lx - 78 - w))); top = 76; }
      cam.position.set(p.x + 0.18, p.y - 0.12, 1.95); cam.lookAt(p.x, p.y + 0.6, 0.2);
    }
    cam.aspect = w / h; cam.updateProjectionMatrix();
    const ac = r.autoClear, viaRT = !!(this.quality.post && this.post);
    /* 画面効果つきの画質では、本編は「いったん別の面に描いてから画面へ出す」。小窓だけ画面へ直接描くと、同じ材質でも別の描画プログラムが要り、
       初めて小窓が出る瞬間に 40 個以上を作り直して止まる（計測で判明）。そこで小窓も同じく別の面に描き、板 1 枚で画面へ貼る */
    if (viaRT) {
      this.pipSetup();
      r.autoClear = true; r.setRenderTarget(this.pipRT); r.render(this.scene, cam); r.setRenderTarget(null);
    }
    r.autoClear = false; r.setViewport(x, H - top - h, w, h); r.setScissor(x, H - top - h, w, h); r.setScissorTest(true); r.clearDepth();
    r.render(viaRT ? this.pipScene : this.scene, viaRT ? this.pipQuadCam : cam); r.setScissorTest(false); r.setViewport(0, 0, W, H); r.autoClear = ac; this.pipRect = { x, y: top, w, h, bird: !!p.bird };
  }
  // 通常 3D は画面効果つき、WebXR と「軽量」は直接描く
  render() {
    const r = this.renderer, now = performance.now(), dt = Math.min(0.1, (now - (this.lastRender || now)) / 1000); this.lastRender = now;
    r.info.autoReset = false; r.info.reset();   // 画面効果の複数パスを合計して数える（debug 表示用）
    if (r.xr.isPresenting || !this.quality.post) { r.render(this.scene, this.camera); if (!r.xr.isPresenting) this.renderPip(); return; }
    if (!this.post) { try { this.post = new Post(r, this.scene, this.camera); this.post.setTheme(SKY[this.theme || 'day'].grade); const c = r.domElement; this.post.setSize(c.clientWidth || innerWidth, c.clientHeight || innerHeight, r.getPixelRatio()); }
      catch (e) { console.warn('画面効果を使えないため直接描画します', e); this.quality = { ...this.quality, post: false }; r.render(this.scene, this.camera); return; } }
    this.post.render(dt); this.renderPip();
  }
}

/* ある枝の下で使われている材質とテクスチャを集める（材質の項目と、シェーダーの uniforms の中） */
function stageResources(root) {
  const tex = new Set(), mat = new Set();
  root.traverse((o) => { if (!o.material) return; for (const m of Array.isArray(o.material) ? o.material : [o.material]) { if (!m) continue; mat.add(m);
    for (const k in m) { const v = m[k]; if (v && v.isTexture) tex.add(v); }
    if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k] && m.uniforms[k].value; if (v && v.isTexture) tex.add(v); } } });
  return { tex, mat };
}
