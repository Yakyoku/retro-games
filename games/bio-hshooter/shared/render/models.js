// VOIDBLOOM — 機体・敵・ボスの 3D モデル（すべてプリミティブから計算で組み立てる。外部モデルなし）
// build(type, e) → { obj, anim(e, t, a, dt, ctx) }。obj の原点は当たり判定の中心、+x が前（自機）、敵は -x を向く。
//   t: 経過秒、a: 補間（0〜1。前 tick と今 tick の間）、dt: 前フレームからの実時間、ctx: { vx, vy（描画上の速度 u/s）, hit（被弾の光 0〜1） }
// 動きはすべて「実時間の指数減衰／ばね」で書き、72・90・120・144Hz のどれでも同じ速さ・同じ滑らかさになるようにする。
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { materials, colorOf, U } from './materials.js';
import { heartbeat } from './atmosphere.js';

const G = {}; // ジオメトリのキャッシュ
const geo = (key, fn) => G[key] || (G[key] = fn());
const mesh = (g, m) => new THREE.Mesh(g, m);

// ---- 動きの道具 ----
export const damp = (cur, target, k, dt) => target + (cur - target) * Math.exp(-k * dt);
// つぶれと伸び（動き 28 番、自走 162）: 体積を保つ。縦を y 倍にしたら、横 x と奥 z の積が 1/y になるよう配る（ax: 横に配る割合）
export function squashY(y, ax = 0.5) { const inv = 1 / Math.max(0.05, y); return [Math.pow(inv, ax), y, Math.pow(inv, 1 - ax)]; }
// 被弾のつぶれ（横に広がり縦につぶれ、奥は体積が保たれる分だけ）と柔らかい体の揺れ。どちらも x·y·z = 1
export function hitSquash(k, sq) { const x = 1 + k * sq, y = 1 - k * 0.6 * sq; return [x, y, 1 / (x * y)]; }
export function jiggle(j) { const x = 1 + j * 0.13, y = 1 - j * 0.11; return [x, y, 1 / (x * y)]; }
// サーボ（動き 31 番、自走 163）: 角速度と角加速度に上限のある機械の回転。止まる距離から逆算して減速し、行き過ぎない（台形の速度）。
// 1/240 秒の刻みで回すので描画の速さによらない。st = { a, w }。止まった瞬間に st.stopT = 0（ガタつきの演出に使う）
export function servoAngle(st, target, wMax, aMax, dt) {
  if (st.a == null) { st.a = target; st.w = 0; st.stopT = 9; return st.a; }
  const h = 1 / 240; st.acc = Math.min(0.25, (st.acc || 0) + dt);
  while (st.acc >= h) { st.acc -= h;
    const d = Math.atan2(Math.sin(target - st.a), Math.cos(target - st.a));
    const wDes = Math.sign(d) * Math.min(wMax, Math.max(0, Math.sqrt(2 * aMax * Math.abs(d)) - aMax * h)); // 1 刻み先を見て減速（遅れると止まる直前に 1 rad/s 残って急停止した）
    st.peak = Math.max(st.peak || 0, Math.abs(st.w)); st.w += Math.max(-aMax * h, Math.min(aMax * h, wDes - st.w));
    const step = st.w * h;
    if ((d > 0 && step >= d) || (d < 0 && step <= d) || (Math.abs(d) < 0.002 && Math.abs(st.w) < aMax * h * 2)) { st.a += d; if (st.peak > 1.5) st.stopT = 0; /* 自走 190: 届く刻みでは減速して遅いので、動いた間の最高の速さ（1.5 rad/s 超＝約 3° 以上の旋回）で判定（以前は止まった合図が一度も出ず、ガタつきも出ていなかった） */ st.peak = 0; st.w = 0; } // 届いたら止める（行き過ぎない）
    else st.a += step;
  }
  st.stopT = (st.stopT ?? 9) + dt;
  // 刻みの余り（st.acc）だけ先へ進めた位置を返す（144Hz などで 1 コマの刻み数が 1 と 2 に揺れて、動きが段になるのを防ぐ）
  const d2 = Math.atan2(Math.sin(target - st.a), Math.cos(target - st.a)), ex = st.w * st.acc;
  return st.a + (Math.abs(ex) > Math.abs(d2) && Math.sign(ex) === Math.sign(d2) ? d2 : ex);
}
export function dampAngle(cur, target, k, dt) { const d = Math.atan2(Math.sin(target - cur), Math.cos(target - cur)); return cur + d * (1 - Math.exp(-k * dt)); }
// ばね（少しだけ行き過ぎて戻る。ζ=0.75）
export function spring(st, target, w, dt, zeta = 0.75) {
  const steps = Math.max(1, Math.ceil(dt / (1 / 240))), h = dt / steps;
  for (let i = 0; i < steps; i++) { const acc = w * w * (target - st.x) - 2 * zeta * w * st.v; st.v += acc * h; st.x += st.v * h; }
  return st.x;
}
// 部位の補間（ボスや蟲の節は tick ごとにしか動かないので、前 tick の位置 pox/poy と補間する）
const lx = (p, a) => (p.pox == null ? p.ox : p.pox + (p.ox - p.pox) * a);
const ly = (p, a) => (p.poy == null ? p.oy : p.poy + (p.oy - p.poy) * a);
const lang = (e, a) => { if (e.pang == null) return e.ang; const d = Math.atan2(Math.sin(e.ang - e.pang), Math.cos(e.ang - e.pang)); return e.pang + d * a; };

// 不規則な呼吸（周期の違う正弦の和。一定の拍子にならない）-1〜1
export const breath = (t, seed = 0) => 0.6 * Math.sin(t * 1.9 + seed) + 0.3 * Math.sin(t * 3.1 + seed * 1.7) + 0.1 * Math.sin(t * 7.3 + seed * 2.9);
// まばたき: 1.5〜5 秒おきに 0.16 秒で閉じて開く。alert（撃つ前・撃った直後）は瞳が開く（大きく）
function makeBlink(seed = 0) {
  let t = 0, next = 0.5 + (Math.abs(Math.sin(seed * 12.9898)) * 3), ph = -1;
  return (dt, alert = 0) => {
    t += dt;
    if (ph < 0 && t > next) ph = 0;
    let lid = 1;
    if (ph >= 0) { ph += dt; lid = Math.min(1, Math.abs(ph - 0.08) / 0.08); if (ph > 0.16) { ph = -1; t = 0; next = 1.5 + Math.random() * 3.5; } }
    return { lid: Math.max(0.06, lid), pupil: 1 + 0.35 * alert };
  };
}
function blinkEye(eye, b, base = 1) { eye.scale.set(base * b.pupil, base * b.pupil * b.lid, base * b.pupil); }
// 動き 20 番（自走 183）: 敵の表情の幅。撃たれた瞬間は痛みで目をぎゅっと細め（横に少し広がる）、体力が減ったあとは半目のまま（疲れ・弱り）。
// まばたき・予告のふくらみの後に掛ける。体力 1 の敵（一撃で倒れる）は弱りの段がない
export function hurtEye(eye, e, ctx) {
  const k = Math.min(1, (ctx.hit || 0) * 1.25), low = e.maxHp > 1 && e.hp < e.maxHp ? 0.18 + 0.17 * (1 - e.hp / e.maxHp) : 0;
  eye.scale.y *= Math.max(0.1, 1 - 0.8 * k - low); eye.scale.x *= 1 + 0.18 * k; eye.scale.z *= 1 + 0.18 * k;
}
// 2 点をつなぐ膜（円柱を伸ばして向ける）
const LINK_G = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
function linkMesh(mat) { const m = new THREE.Mesh(LINK_G, mat); return m; }
function setLink(m, ax, ay, az, bx, by, bz, r) { const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz) || 1e-4; m.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); m.scale.set(r, len, r); m.quaternion.setFromUnitVectors(Y_AXIS, new THREE.Vector3(dx / len, dy / len, dz / len)); }
const Y_AXIS = new THREE.Vector3(0, 1, 0);
// 目が自機を見る: 元の位置から look 方向へ最大 r だけずらす（減衰で追う）
export function lookAt(eye, base, ctx, r, flip = false, dt = 1 / 60) {
  // 動き 14 番（自走 179）: 天井の敵は体を 180° 回している（rotation.z = π）ので、左右も上下も反転して体の中の向きにする。以前は上下だけ反転し、天井の敵は自機と反対側（130〜140° ずれ）を見ていた
  const sg = flip ? -1 : 1, lx2 = (ctx.lookX ?? -1) * sg, ly2 = (ctx.lookY ?? 0) * sg, d = Math.hypot(lx2, ly2) || 1;
  // 動き 21 番（自走 184）: 視線は跳んで止まる（サッカード）。見たい向きが今の注視点から 10° 以上ずれたら、または 0.7〜1.9 秒たったら注視点を移し（小さなゆらぎを足す）、
  // 速く（減衰 30）そこへ跳ぶ。以前は減衰 10 でぬるぬる追い続け、目が止まる瞬間がなかった
  const S = eye.userData.sac || (eye.userData.sac = { a: Math.atan2(ly2, lx2), hold: 0, next: 0.7 + Math.random() * 1.2 });
  const want = Math.atan2(ly2, lx2), diff = Math.abs(Math.atan2(Math.sin(want - S.a), Math.cos(want - S.a)));
  S.hold += dt;
  if (diff > 0.175 || S.hold > S.next) { S.a = want + (diff > 0.175 ? 0 : (Math.random() - 0.5) * 0.12); S.hold = 0; S.next = 0.7 + Math.random() * 1.2; }
  eye.position.x = damp(eye.position.x, base.x + Math.cos(S.a) * r, 30, dt);
  eye.position.y = damp(eye.position.y, base.y + Math.sin(S.a) * r, 30, dt);
}
// 節の位置を通るなめらかな 1 本の胴（Catmull-Rom 曲線に沿って輪を並べ、毎フレーム頂点だけ書き換える）
class SplineBody {
  constructor(rings, radial, mat, off = 0, rs = 1) {
    this.R = rings; this.N = radial; this.off = off; this.rs = rs;
    const pos = new Float32Array(rings * (radial + 1) * 3), idx = [];
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < radial; j++) { const a = i * (radial + 1) + j, b = a + radial + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); } // 表を外向きに（法線が外を向く巻き方）
    this.geo = new THREE.BufferGeometry(); this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.frustumCulled = false;
    this.v = new THREE.Vector3(); this.tg = new THREE.Vector3();
  }
  update(pts) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, p.y, p.z || 0)), false, 'centripetal');
    const pos = this.geo.attributes.position.array, R = this.R, N = this.N;
    for (let i = 0; i < R; i++) {
      const t = i / (R - 1), c = curve.getPointAt(t, this.v), tg = curve.getTangentAt(t, this.tg);
      const fi = t * (pts.length - 1), i0 = Math.floor(fi), i1 = Math.min(pts.length - 1, i0 + 1), r0 = pts[i0].r + (pts[i1].r - pts[i0].r) * (fi - i0), r = r0 * this.rs * (this.off ? Math.pow(Math.sin(Math.PI * t), 0.4) : 1), cz = c.z + r0 * this.off;
      const nx = -tg.y, ny = tg.x, nl = Math.hypot(nx, ny) || 1;
      for (let j = 0; j <= N; j++) { const a = (j / N) * Math.PI * 2, ca = Math.cos(a) * r, sa = Math.sin(a) * r, k = (i * (N + 1) + j) * 3; pos[k] = c.x + nx / nl * ca; pos[k + 1] = c.y + ny / nl * ca; pos[k + 2] = cz + sa; }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.computeVertexNormals();
  }
}
// 有機的な塊: 二十面体をゆがめる
function blob(r, detail, amp, seed, sx = 1, sy = 1, sz = 1) {
  // 二十面体は面ごとに頂点が分かれていて角ばって見える → 頂点を共有させ（mergeVertices）、一段細かくして、なめらかな曲面にする
  let g = new THREE.IcosahedronGeometry(r, Math.min(5, detail + 1));
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + amp * (Math.sin(x * 3.1 + seed) * Math.sin(y * 2.7 + seed * 1.3) + 0.5 * Math.sin(z * 4.3 + seed * 2.1));
    p.setXYZ(i, x * k * sx, y * k * sy, z * k * sz);
  }
  g.computeVertexNormals();
  return g;
}
// なめらかな輪郭: 点を通る曲線（Catmull-Rom）で回転体の断面を作る
function spline2(pts, n = 40) { const c = new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))); return c.getPoints(n).map((v) => [v.x, Math.max(0, v.y)]); }
// 先細りの管（曲線に沿って、太さを taper(t) で変える）
function taperTube(curve, segs, radial, r, taper) {
  const g = new THREE.TubeGeometry(curve, segs, r, radial, false), pos = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { const t = Math.floor(i / (radial + 1)) / segs; const c = curve.getPointAt(Math.min(1, t)); v.fromBufferAttribute(pos, i).sub(c).multiplyScalar(Math.max(0.02, taper(t))).add(c); pos.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}
// 曲がった角（円錐の代わり。+y 向き・中心が原点・少し反る）
function hornGeo(len, w, bend = 0.28) {
  const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -len / 2, 0), new THREE.Vector3(len * bend * 0.2, 0, 0), new THREE.Vector3(len * bend, len / 2, 0));
  return taperTube(c, 12, 6, w, (t) => 1 - t * 0.94);
}
// 葉の形の刃（花弁・結晶）: 長さ L（+y）、幅 W、厚み D、ふちに丸み
function bladeGeo(L, W, D) {
  const s = new THREE.Shape(); s.moveTo(0, -L / 2);
  s.bezierCurveTo(W * 0.62, -L * 0.3, W * 0.5, L * 0.2, 0, L / 2);
  s.bezierCurveTo(-W * 0.5, L * 0.2, -W * 0.62, -L * 0.3, 0, -L / 2);
  const g = new THREE.ExtrudeGeometry(s, { depth: D, bevelEnabled: true, bevelSize: D * 0.45, bevelThickness: D * 0.45, bevelSegments: 3, curveSegments: 24 });
  g.translate(0, 0, -D / 2); g.computeVertexNormals(); return g;
}
// x 軸まわりの回転体（profile: [[x, 半径], ...]）
function latheX(profile, seg = 16) {
  const g = new THREE.LatheGeometry(profile.map(([x, r]) => new THREE.Vector2(r, x)), seg);
  g.rotateZ(-Math.PI / 2);
  return g;
}
// 同じ材質の動かない部品を 1 つの形にまとめる（描画の回数を減らす。Quest は両目で 2 倍になるので効く）
function mergeGeos(parts) {
  const flips = parts.map(([, mtx]) => mtx.determinant() < 0); // userData は clone で共有されるので別の配列に持つ
  let gs = parts.map(([g0, mtx]) => g0.clone().applyMatrix4(mtx));
  // 自走 78: 添字のある形とない形（押し出し）が混ざるときは添字をほどく。鏡に映した部品（行列式が負）は三角形の巻き方を逆に（そのままだと裏面として消える）
  if (!gs.every((g) => g.index) || flips.some(Boolean)) gs = gs.map((g, gi) => { const f = flips[gi], n = g.index ? g.toNonIndexed() : g; if (f) for (const a of Object.values(n.attributes)) for (let i = 0; i + 2 < a.count; i += 3) for (let c = 0; c < a.itemSize; c++) { const t = a.getComponent(i + 1, c); a.setComponent(i + 1, c, a.getComponent(i + 2, c)); a.setComponent(i + 2, c, t); } return n; });
  const indexed = gs.every((g) => g.index), names = Object.keys(gs[0].attributes).filter((n) => gs.every((g) => g.attributes[n]));
  const out = new THREE.BufferGeometry(); let vOff = 0; const idx = [];
  for (const n of names) { const size = gs[0].attributes[n].itemSize, arr = new Float32Array(gs.reduce((s, g) => s + g.attributes[n].count * size, 0)); let o = 0; for (const g of gs) { const a = g.attributes[n]; for (let i = 0; i < a.count; i++) for (let c = 0; c < size; c++) arr[o++] = a.getComponent(i, c); } out.setAttribute(n, new THREE.BufferAttribute(arr, size)); }
  if (indexed) { for (const g of gs) { for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + vOff); vOff += g.attributes.position.count; } out.setIndex(idx); }
  out.computeBoundingSphere(); return out;
}
// 自走 78: group の直下で、動かさない（skip に無い・子を持たない）同じ材質の部品を 1 つの形にまとめる（作ったあと・輪郭線を付ける前に呼ぶ）
function mergeStatic(group, skip = []) {
  const by = new Map(), sk = new Set(skip);
  for (const o of group.children) { if (!o.isMesh || sk.has(o) || o.children.length || o.isInstancedMesh) continue; o.updateMatrix(); const k = o.material.uuid + '|' + (o.userData.noOutline ? 1 : 0) + '|' + o.renderOrder + '|' + o.visible; if (!by.has(k)) by.set(k, []); by.get(k).push(o); }
  for (const list of by.values()) {
    if (list.length < 2) continue;
    const m = mesh(mergeGeos(list.map((o) => [o.geometry, o.matrix])), list[0].material); m.userData.noOutline = list[0].userData.noOutline; m.renderOrder = list[0].renderOrder;
    for (const o of list) group.remove(o); group.add(m);
  }
  return group;
}
function spikeRing(n, r, len, w, mat, axis = 'z') {
  const grp = new THREE.Group();
  const cg = geo('horn' + len + w, () => hornGeo(len, w)); // まっすぐな円錐をやめ、反った角に
  const rg = geo(`ring${n}_${r}_${len}_${w}_${axis}`, () => mergeGeos(Array.from({ length: n }, (_, k) => {
    const a = (k / n) * Math.PI * 2, o = new THREE.Object3D();
    if (axis === 'z') { o.position.set(Math.cos(a) * r, Math.sin(a) * r, 0); o.rotation.z = a - Math.PI / 2; }
    else { o.position.set(0, Math.cos(a) * r, Math.sin(a) * r); o.rotation.x = a; }
    o.updateMatrix(); return [cg, o.matrix];
  })));
  grp.add(mesh(rg, mat)); // n 本の角を 1 回の描画に
  return grp;
}
// 被弾の光（白い殻）。不透明度で 0〜1 を表す（以前は出る／出ないの 2 値だった）
function flashShell(r) {
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { uO: { value: 0 }, uD: { value: 0 } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'uniform float uO; uniform float uD; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.2); float a = (f * 1.6 + 0.2) * uO; vec3 c = mix(vec3(1.0, 0.97, 0.92), vec3(1.0, 0.42, 0.18), uD); gl_FragColor = vec4(c * a, a); }' });
  // 手触り: 光を強め（ふち 1.3→1.6・面 0.12→0.2）、体力が減るほど白→橙赤に（uD = 減った割合）
  const m = mesh(geo('flash', () => new THREE.SphereGeometry(1, 24, 16)), mat);
  m.scale.setScalar(r); m.visible = false;
  m.userData.set = (h, d = 0) => { m.visible = h > 0.02; mat.uniforms.uO.value = h; mat.uniforms.uD.value = d; };
  return m;
}
// ---- 線と光の道具 ----
// 輪郭線: 裏返しにして法線方向へ少し太らせた同じ形を、暗い色で後ろに描く（シルエットに細い線が入る）
let OUTLINE_LEVEL = 2; // 2 = すべて、1 = 自機・SEED・ボス・大きめの敵だけ（VR・スマホ）
export function setOutlineLevel(n) { OUTLINE_LEVEL = n; }
const OL = {};
function outlineMat(w, c) {
  const k = w + '_' + c; if (OL[k]) return OL[k];
  return (OL[k] = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { uW: { value: w }, uC: { value: new THREE.Color(c) } },
    vertexShader: 'uniform float uW; void main(){ vec3 p = position + normal * uW;\n#ifdef USE_INSTANCING\n p = (instanceMatrix * vec4(p, 1.0)).xyz;\n#endif\n gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
    fragmentShader: 'uniform vec3 uC; void main(){ gl_FragColor = vec4(uC, 1.0); }' }));
}
export function addOutline(root, w, level = 2, color = 0x010407) {
  if (level > OUTLINE_LEVEL) return root;
  const list = []; root.traverse((o) => { if (o.isMesh && !o.userData.noOutline && o.material && (o.material.isMeshStandardMaterial) && !o.material.transparent) list.push(o); });
  for (const o of list) { const ol = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, outlineMat(w, color), o.count) : new THREE.Mesh(o.geometry, outlineMat(w, color)); if (o.isInstancedMesh) { ol.instanceMatrix = o.instanceMatrix; ol.frustumCulled = false; } ol.userData.noOutline = true; ol.renderOrder = -1; o.add(ol); }
  return root;
}
// 発光の線の材質（色ごとに 1 つ）
const GL = {};
function glowMat(hex, k = 2) { const key = hex + '_' + k; return GL[key] || (GL[key] = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), toneMapped: false })); }
// 流れる光の線: 管の長さ方向（uv.x）に沿って光の粒が流れる
function flowMat(hex, speed = 0.7) {
  return new THREE.ShaderMaterial({ toneMapped: false, uniforms: { uTime: U.time, uC: { value: new THREE.Color(hex) }, uS: { value: speed } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform float uTime, uS; uniform vec3 uC; varying vec2 vU; void main(){ float p = exp(-pow((fract(vU.x - uTime * uS) - 0.5) * 7.0, 2.0)); gl_FragColor = vec4(uC * (0.9 + p * 2.2), 1.0); }' });
}
// 曲線に沿った細い光の線（両端を細く）
function glowLine(curve, r, mat, segs = 48) { const m = mesh(taperTube(curve, segs, 5, r, (t) => Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), 0.35)), mat); m.userData.noOutline = true; return m; }
const V3 = (x, y, z = 0) => new THREE.Vector3(x, y, z);
// 押し出しの板（x-y の形を厚み d で）
function plateGeo(pts, d, bevel = 0.015) {
  const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) s.lineTo(p[0], p[1]); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 });
  g.translate(0, 0, -d / 2); return g;
}
// 2 点を結ぶ細い棒（光の縁取りに使う）
function strut(a, b, w, mat) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const m = mesh(geo('strut', () => new THREE.BoxGeometry(1, 1, 1)), mat);
  m.scale.set(len, w, w); m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize());
  return m;
}

// ---------------------------------------------------------------- 自機 SABLE WREN
// 設計: 細い黒鉄の胴（矢じり形の断面）・前翼（カナード）・奥行きへ後退した主翼・二基の推進器。
// 発光は「翼の前縁の細い線」と「推進器の輪」だけに絞り、輪郭の美しさを光が邪魔しないようにした。
export function buildPlayer() {
  const M = materials(), g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  // 胴: 点を通る曲線で断面を作った回転体（機首へ細く長く絞る）
  const fus = mesh(geo('pl-fus2', () => { const x = latheX(spline2([[-0.95, 0], [-0.88, 0.1], [-0.55, 0.2], [-0.05, 0.245], [0.45, 0.17], [0.88, 0.06], [1.12, 0.004]], 48), 36); x.scale(1, 0.6, 1); return x; }), M.steel);
  body.add(fus);
  const belly = mesh(geo('pl-belly2', () => { const x = latheX(spline2([[-0.75, 0.02], [-0.3, 0.19], [0.3, 0.15], [0.75, 0.02]], 30), 24); x.scale(1, 0.42, 0.9); return x; }), M.gunmetal); belly.position.y = -0.07; body.add(belly);
  // 風防: 涙のしずく形
  const can = mesh(geo('pl-can2', () => { const x = latheX(spline2([[-0.22, 0], [-0.05, 0.11], [0.25, 0.09], [0.5, 0]], 24), 24); x.scale(1, 0.85, 1.05); return x; }), M.canopy); can.position.set(0.12, 0.1, 0); body.add(can);
  // 主翼: ベジェ曲線の後退翼（前縁は弧を描き、翼端は丸い）
  const wingShape = new THREE.Shape(); wingShape.moveTo(0.42, 0);
  wingShape.bezierCurveTo(0.12, 0.32, -0.3, 0.78, -0.6, 1.0); wingShape.quadraticCurveTo(-0.71, 1.04, -0.74, 0.93);
  wingShape.bezierCurveTo(-0.66, 0.55, -0.6, 0.22, -0.78, 0); wingShape.closePath();
  const wingG = geo('pl-wing2', () => { const e = new THREE.ExtrudeGeometry(wingShape, { depth: 0.035, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.018, bevelSegments: 2, curveSegments: 32 }); e.translate(0, 0, -0.0175); e.rotateX(Math.PI / 2); return e; });
  const w1 = mesh(wingG, M.plWing), w2 = mesh(wingG, M.plWing); w2.scale.z = -1; w1.position.y = w2.position.y = -0.03; body.add(w1, w2);
  // 前縁の光も同じ曲線に沿わせる
  const edgeG = geo('pl-edge2', () => { const c = new THREE.CubicBezierCurve3(new THREE.Vector3(0.4, 0, 0.02), new THREE.Vector3(0.12, 0, 0.32), new THREE.Vector3(-0.3, 0, 0.78), new THREE.Vector3(-0.6, 0, 0.99)); return taperTube(c, 32, 5, 0.014, (t) => 1 - t * 0.5); });
  const flowC = flowMat(0x4fe3ff, 0.6);
  for (const zs of [1, -1]) { const e2 = mesh(edgeG, flowC); e2.userData.noOutline = true; e2.scale.z = zs; e2.position.y = -0.012; body.add(e2); }
  // 後縁の細い光（主翼の後ろの曲線に沿う）と、胴の背骨の光の線（機首へ流れる）
  const trailG = geo('pl-trail', () => taperTube(new THREE.CubicBezierCurve3(V3(-0.74, 0, 0.92), V3(-0.66, 0, 0.55), V3(-0.6, 0, 0.22), V3(-0.78, 0, 0.02)), 32, 5, 0.008, (t) => Math.pow(Math.sin(Math.PI * t), 0.3)));
  for (const zs of [1, -1]) { const tl = mesh(trailG, glowMat(0x7a6bff, 1.6)); tl.userData.noOutline = true; tl.scale.z = zs; tl.position.y = -0.012; body.add(tl); }
  body.add(glowLine(new THREE.CatmullRomCurve3([V3(-0.82, 0.075), V3(-0.5, 0.128), V3(0.0, 0.152), V3(0.45, 0.108), V3(0.92, 0.035)]), 0.009, flowMat(0x9ff6ff, 0.9), 64));
  // 前翼（曲線）と、外へ開く二枚の曲線の背びれ
  const canS = new THREE.Shape(); canS.moveTo(0.2, 0); canS.quadraticCurveTo(0.02, 0.18, -0.14, 0.34); canS.quadraticCurveTo(-0.2, 0.3, -0.12, 0); canS.closePath();
  const canG = geo('pl-canard2', () => { const e = new THREE.ExtrudeGeometry(canS, { depth: 0.02, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1, curveSegments: 16 }); e.rotateX(Math.PI / 2); return e; });
  const c1 = mesh(canG, M.plWing), c2 = mesh(canG, M.plWing); c2.scale.z = -1; c1.position.set(0.52, 0, 0); c2.position.set(0.52, 0, 0); body.add(c1, c2);
  const finS = new THREE.Shape(); finS.moveTo(-0.15, 0); finS.bezierCurveTo(-0.32, 0.12, -0.55, 0.36, -0.8, 0.42); finS.quadraticCurveTo(-0.72, 0.2, -0.7, 0); finS.closePath();
  const finG = geo('pl-fin2', () => { const e = new THREE.ExtrudeGeometry(finS, { depth: 0.022, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1, curveSegments: 20 }); e.translate(0, 0, -0.011); return e; });
  for (const zs of [1, -1]) { const f = mesh(finG, M.gunmetal); f.position.set(0, 0.08, 0.12 * zs); f.rotation.x = -0.32 * zs; body.add(f); }
  // 推進器: 曲線の断面のナセル＋光の輪
  const engG = geo('pl-eng2', () => latheX(spline2([[-0.44, 0.1], [-0.36, 0.135], [0.0, 0.125], [0.3, 0.05], [0.4, 0.0]], 24), 20));
  const ringG = geo('pl-ring', () => new THREE.TorusGeometry(0.105, 0.022, 8, 28));
  const flameG = geo('pl-flame', () => { const c = new THREE.ConeGeometry(0.085, 0.8, 12, 1, true); c.rotateZ(Math.PI / 2); c.translate(-0.4, 0, 0); return c; });
  const flameM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x6fe8ff).multiplyScalar(2), transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const ringM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x6fe8ff).multiplyScalar(2.2), toneMapped: false });
  const flames = [];
  for (const z of [0.29, -0.29]) {
    const e = mesh(engG, M.gunmetal); e.position.set(-0.52, -0.04, z); body.add(e);
    const r = mesh(ringG, ringM); r.rotation.y = Math.PI / 2; r.position.set(-0.96, -0.04, z); body.add(r);
    const f = mesh(flameG, flameM); f.position.set(-0.96, -0.04, z); body.add(f); flames.push(f);
  }
  const chargeOrb = mesh(geo('pl-charge', () => new THREE.SphereGeometry(1, 20, 14)), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { opacity: { value: 0.7 } },
    // 溜めの光: 中心ほど明るく、ふちは消える柔らかい光の球（平たい円盤に見えない。ギャラリーで灰色の円に見えていた）
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'uniform float opacity; varying vec3 vN; varying vec3 vV; void main(){ float c = abs(dot(vN, vV)); float a = pow(c, 2.6) * opacity; float hot = pow(c, 9.0); gl_FragColor = vec4(mix(vec3(0.35, 0.95, 1.25), vec3(1.5, 1.6, 1.6), hot) * a, a); }' }));
  chargeOrb.position.set(1.15, 0, 0); chargeOrb.visible = false; g.add(chargeOrb);
  mergeStatic(body, flames); // 自走 78: 胴・翼・ナセル・光の線など動かない部品を材質ごとに 1 回の描画に（炎だけは毎フレーム伸び縮みするので残す）
  addOutline(body, 0.02, 1, 0x0f4a66); // 黒い背景でも形が読めるよう、自機だけ輪郭線を暗い水色に
  // ばね: 上下の速度で機体を傾け（ロール）、機首を少し上げ下げ（ピッチ）、前後の速度で炎の長さ
  const roll = { x: 0, v: 0 }, pitch = { x: 0, v: 0 }, thrust = { x: 0.5, v: 0 };
  let chargeVis = 0, scare = 0, accX = 0, lastVx = 0, idle = 0, glow = 0;
  const kick = { x: 0, v: 0 }; // 動き 25 番（自走 189）: 溜め撃ちを放った瞬間の反動（機体が後ろへ押され機首が上がり、ばねで戻る。強い段ほど大きい）
  const gulp = { x: 0, v: 0 }; // 動き 23 番（自走 186）: アイテムを飲み込んだ瞬間に機体がひと呼吸ふくらむ（体積を保つばね）
  return {
    obj: g, body, // body は測定用（tools/motion.mjs: 傾きの記録）
    kick(lv = 1) { kick.v -= 2.4 + 1.1 * lv; }, // burst の効果音のイベントで world.js が呼ぶ（lv 1〜5）
    gulp(k = 1) { gulp.v += 5.5 * k; glow = Math.max(glow, k); }, // 取ったアイテムが機体に届いたコマに world.js が呼ぶ
    anim(p, t, a = 1, dt = 1 / 60, ctx = {}) {
      const vx = ctx.vx || 0, vy = ctx.vy || 0, M = materials();
      // 動き 7 番（自走 151）: 止まっていると、0.3 秒ほどで機体がゆっくり浮き沈みし（周期の違う正弦 2 つ）、わずかに揺れる＝生きて浮かんでいる待機。動き出すとすぐ消える（当たり判定は動かさない、最大 0.05u）
      idle = damp(idle, Math.hypot(vx, vy) < 0.3 ? 1 : 0, Math.hypot(vx, vy) < 0.3 ? 3 : 18, dt);
      const bob = ctx.bob || { amp: 1, freq: 1 }; /* 動き 32 番（自走 195）: 浮き沈みを面の媒質で（体液は大きくゆっくり、真空はほとんど揺れない） */ body.position.y = idle * bob.amp * (0.035 * Math.sin(t * 2.1 * bob.freq) + 0.012 * Math.sin(t * 3.7 * bob.freq + 1.3));
      body.rotation.x = spring(roll, 0.32 + 0.8 * Math.tanh(-vy * 0.075 / 0.8) /* 動き 11 番（自走 153）: 頭打ちをやめ tanh でなめらかに。速さの段階 3・4 の傾きが同じ 0.8 に張り付いていた */ + idle * 0.05 * Math.min(1.4, bob.amp) * Math.sin(t * 1.3 * bob.freq + 0.4), 16, dt); /* 自走 119: 常に 0.32rad 背を手前へ傾ける。真横からだと後退翼が縁しか見えず、盤面の中央の高さで自機が細く暗く沈んでいた */
      // 動き（2026-12-09）: 前後の加速で機首が上下に沈む（前へ加速すると機首が少し上がり、ブレーキで下がる。ばねで余韻）
      accX = damp(accX, (vx - lastVx) / Math.max(1e-4, dt), 14, dt); lastVx = vx;
      body.rotation.z = spring(pitch, 0.16 * Math.tanh(vy * 0.014 / 0.16) + Math.max(-0.1, Math.min(0.1, accX * 0.003)), 12, dt);
      const th = spring(thrust, 0.55 + (vx > 0 ? 0.6 * Math.tanh(vx * 0.05 / 0.6) : 0.35 * Math.tanh(vx * 0.05 / 0.35)), 18, dt, 0.9);
      for (let k = 0; k < 2; k++) { const f = flames[k]; f.scale.set(Math.max(0.15, th) * (0.92 + 0.08 * Math.sin(t * 70 + k * 2.1)), 1, 1); f.material.opacity = 0.45 + 0.35 * th; }
      chargeVis = damp(chargeVis, p.charge, 20, dt);
      // 操縦席の表情: 溜めるほど風防が明るく、敵弾がかすめると一瞬ちらつく（危険 ctx.danger 0〜1）
      scare = Math.max(scare * Math.exp(-5 * dt), ctx.danger || 0);
      M.canopy.emissiveIntensity = 1 + chargeVis * 1.6 + scare * (0.8 + 0.8 * Math.sin(t * 55));
      chargeOrb.visible = chargeVis > 0.04;
      if (chargeOrb.visible) { const k = 0.12 + chargeVis * 0.42 + Math.sin(t * 40) * 0.025 * chargeVis; chargeOrb.scale.setScalar(k); chargeOrb.material.uniforms.opacity.value = 0.3 + chargeVis * 0.6; }
      { const kx = spring(kick, 0, 30, dt, 0.5); body.position.x = kx; body.rotation.z += -kx * 1.1; }
      { const gy = spring(gulp, 0, 26, dt, 0.42); body.scale.set(...squashY(1 + Math.max(-0.12, Math.min(0.16, gy)), 0.5)); glow *= Math.exp(-9 * dt); M.canopy.emissiveIntensity += glow * 1.4; }
      g.visible = p.alive && !(p.inv > 0 && Math.floor(t * 20) % 2 === 0);
    },
  };
}

// ---------------------------------------------------------------- SEED（着脱ユニット）
export function buildPod() {
  const M = materials(), g = new THREE.Group(), sway = new THREE.Group(); g.add(sway);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const core = mesh(geo('pod-core', () => new THREE.IcosahedronGeometry(0.3, 2)), coreMat); sway.add(core);
  const inner = mesh(geo('pod-inner', () => blob(0.42, 2, 0.12, 2.3)), M.fleshViolet); sway.add(inner);
  const cage = new THREE.Group(); sway.add(cage);
  const petalG = geo('pod-petal', () => { const s = new THREE.SphereGeometry(0.72, 12, 12, 0, Math.PI / 3 * 0.72, Math.PI * 0.12, Math.PI * 0.76); s.rotateZ(Math.PI / 2); return s; });
  const petalMat = M.steel.clone(); petalMat.side = THREE.DoubleSide; petalMat.onBeforeCompile = M.steel.onBeforeCompile; petalMat.customProgramCacheKey = M.steel.customProgramCacheKey;
  for (let k = 0; k < 6; k++) { const p = mesh(petalG, petalMat); p.rotation.x = (k / 6) * Math.PI * 2; cage.add(p); }
  const spikes = spikeRing(6, 0.7, 0.26, 0.06, M.darkSteel, 'x'); spikes.rotation.z = -Math.PI / 2; cage.add(spikes);
  const edgeM = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  for (let k = 0; k < 6; k++) for (const ph of [0, Math.PI / 3 * 0.72]) {
    const phi = (k / 6) * Math.PI * 2 + ph, pts = [];
    for (let i = 0; i <= 16; i++) { const th = Math.PI * (0.12 + 0.76 * i / 16); pts.push(V3(-Math.cos(th) * 0.735, Math.sin(th) * 0.735 * Math.cos(phi), Math.sin(th) * 0.735 * Math.sin(phi))); }
    cage.add(glowLine(new THREE.CatmullRomCurve3(pts), 0.012, edgeM, 24));
  }
  addOutline(cage, 0.018, 1);
  const ringM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const ring = mesh(geo('pod-ring', () => new THREE.TorusGeometry(0.86, 0.025, 6, 48)), ringM); ring.rotation.y = Math.PI / 2; sway.add(ring);
  // 相棒の「目」: 芯の手前に光の虹彩と黒い瞳。いつもカメラの方を向き、動く向きを見て、ときどきまばたき（殻のすき間から覗く）
  const eyeG = new THREE.Group(); g.add(eyeG);
  const eye = new THREE.Group(); eye.position.z = 0.78; eyeG.add(eye); // 殻の手前に浮かぶ（殻の内側だと花弁に隠れる）
  // 動き 20 番（自走 155）: まぶたの形で表情を作る。虹彩・瞳・光の点を同じ「まぶたの線」で切り抜く（目の中の座標で）
  //   上まぶた y > uTop + uV·|x|/0.15（uV>0 は真ん中が下がる V＝怒り、uV<0 は外が下がる＝哀しみ）
  //   下まぶた y < uBot + uArc·(1−(x/0.15)²)（真ん中が持ち上がる弧＝笑った ^ の目）
  const lidU = { uTop: { value: 1 }, uV: { value: 0 }, uBot: { value: -1 }, uArc: { value: 0 } };
  const lidMat = (color) => new THREE.ShaderMaterial({ toneMapped: false, uniforms: { ...lidU, uColor: { value: color }, uOff: { value: new THREE.Vector2() } },
    vertexShader: 'varying vec2 vP; uniform vec2 uOff; void main(){ vP = position.xy + uOff; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vP; uniform vec3 uColor; uniform float uTop, uV, uBot, uArc; void main(){ float ax = abs(vP.x) / 0.15; if (vP.y > uTop + uV * ax) discard; if (vP.y < uBot + uArc * (1.0 - min(1.0, ax * ax))) discard; gl_FragColor = vec4(uColor, 1.0); }' });
  const irisM = lidMat(new THREE.Color(1, 1, 1)), pupilM = lidMat(new THREE.Color(0x020306)), glintM = lidMat(new THREE.Color(2, 2, 2));
  irisM.color = irisM.uniforms.uColor.value; // 既存の irisM.color.copy(...) をそのまま使う
  const iris = mesh(geo('pod-iris', () => new THREE.CircleGeometry(0.15, 28)), irisM); eye.add(iris);
  const pupil = mesh(geo('pod-pupil', () => new THREE.CircleGeometry(0.075, 20)), pupilM); pupil.position.z = 0.004; eye.add(pupil);
  const glint = mesh(geo('pod-glint', () => new THREE.CircleGeometry(0.022, 10)), glintM); glint.position.set(0.035, 0.04, 0.008); eye.add(glint);
  let angry = 0, sad = 0, freeT = 0; // 表情の強さ（0〜1）
  let blinkT = 2 + Math.random() * 2, blink = 0, lookX = 0, lookY = 0, squint = 0;
  const col = new THREE.Color(), tcol = new THREE.Color();
  let yaw = 0, spin = 2.2, cageA = 0, prevState = null, punch = 0, punchT = 1;
  let nodT = 9, wideT = 9; // 装着で「うなずく」・切り離しで「目を見開く」（経過秒）
  return {
    obj: g,
    eye, // 測定用（tools/motion.mjs: まばたきの間隔）
    anim(pod, t, a = 1, dt = 1 / 60, ctx = {}) {
      // 色はなめらかに移る（結晶の色が変わった瞬間に飛ばない）
      tcol.set(colorOf[pod.level > 0 ? pod.color : 'P']); col.lerp(tcol, 1 - Math.exp(-10 * dt));
      coreMat.color.copy(col).multiplyScalar(2.2 + Math.sin(t * 9) * 0.5);
      ringM.color.copy(col).multiplyScalar(1.5); edgeM.color.copy(col).multiplyScalar(1.3 + 0.4 * Math.sin(t * 4));
      // 殻の回転速度も減衰で追う（切り離した瞬間に急に回り出さない）
      const fast = pod.state === 'launch' || pod.state === 'return' || pod.state === 'enter';
      spin = damp(spin, fast ? 16 : 2.2, 6, dt); cageA += spin * dt; cage.rotation.x = cageA;
      // 前⇔後ろの付け替えは弧を描いて振り向く
      const facing = pod.state === 'back' ? Math.PI : 0;
      yaw = dampAngle(yaw, facing, 9, dt); g.rotation.y = yaw;
      // 装着した瞬間に「カチッ」と弾む
      if ((pod.state === 'front' || pod.state === 'back') && prevState && prevState !== 'front' && prevState !== 'back') { punch = 1; punchT = 0; nodT = 0; }
      if (pod.state === 'launch' && prevState && prevState !== 'launch') wideT = 0;
      prevState = pod.state;
      punchT += dt; punch = Math.exp(-7 * punchT);
      const sq = 1 + 0.2 * punch * Math.cos(punchT * 28);
      sway.scale.set(sq, 1 / Math.sqrt(sq), 1 / Math.sqrt(sq)); // 自走 162: 体積を保つ（以前は (2−sq)² で 1.2 倍のとき体積 0.77）
      // 移動方向へわずかに傾く
      sway.rotation.z = damp(sway.rotation.z, Math.max(-0.4, Math.min(0.4, (ctx.vy || 0) * 0.03)), 10, dt);
      ring.scale.setScalar(1 + 0.08 * Math.sin(t * 5) + pod.level * 0.06);
      inner.rotation.y = t * 0.7;
      // 鼓動: 「どくん・どくん」の二拍（1.1 秒周期）で芯と目が少しふくらむ
      const ph = (t % 1.1) / 1.1, beat = Math.exp(-((ph - 0.05) ** 2) / 0.0012) + 0.6 * Math.exp(-((ph - 0.22) ** 2) / 0.0012);
      core.scale.setScalar(1 + 0.18 * beat);
      eyeG.rotation.y = -yaw; eye.scale.setScalar(1 + 0.08 * beat + 0.15 * punch);
      irisM.color.copy(col).multiplyScalar(1.6 + 0.6 * beat);
      // まばたき（2〜5 秒おき、0.14 秒）
      blinkT -= dt; if (blinkT <= 0) { blink = 0.14; blinkT = 2 + Math.random() * 3; }
      if (blink > 0) blink -= dt;
      const lid = blink > 0 ? Math.max(0.08, Math.abs(blink / 0.07 - 1)) : 1;
      // 敵弾が近いと目をぎゅっとつむる（すぐ閉じて、ゆっくり開く）
      const dn = ctx.danger || 0; squint = dn > squint ? damp(squint, dn, 30, dt) : damp(squint, dn, 5, dt);
      eye.scale.y *= Math.min(lid, 1 - 0.85 * squint);
      // うなずき: 目が下へ 2 回こくこく沈み、うれしそうに細める（0.6 秒）
      nodT += dt; wideT += dt;
      const nod = nodT < 0.6 ? Math.sin(nodT / 0.6 * Math.PI * 2) ** 2 * (1 - nodT / 0.6) : 0;
      eye.position.y = -0.09 * nod; if (nod > 0) eye.scale.y *= 1 - 0.2 * nod; /* 自走 155: 細めるのは控えめにして、笑いは下まぶたの弧で */
      // 見開き: 切り離した瞬間に目が 1.4 倍に開き、瞳が小さく縮む（0.5 秒で戻る）
      const wide = wideT < 0.5 ? Math.exp(-wideT * 6) : 0;
      if (wide > 0) { eye.scale.multiplyScalar(1 + 0.4 * wide); eye.scale.y = Math.max(eye.scale.y, 1 + 0.3 * wide); }
      pupil.scale.setScalar(1 - 0.45 * wide);
      // 瞳は動く向きを見る（速く飛ぶときは前をにらむ）
      const fwd = pod.state === 'back' ? -1 : 1;
      lookX = damp(lookX, fast ? 0.06 * fwd : Math.max(-0.05, Math.min(0.05, (ctx.vx || 0) * 0.006 + 0.02 * fwd)), 8, dt);
      lookY = damp(lookY, Math.max(-0.05, Math.min(0.05, (ctx.vy || 0) * 0.006)), 8, dt);
      pupil.position.x = lookX; pupil.position.y = lookY; glint.position.x = 0.035 + lookX * 0.5; glint.position.y = 0.04 + lookY * 0.5;
      pupilM.uniforms.uOff.value.set(pupil.position.x, pupil.position.y); glintM.uniforms.uOff.value.set(glint.position.x, glint.position.y);
      // 表情（自走 155）: 喜＝装着のうなずき（下まぶたの弧）／怒＝切り離して独りで戦う間（V の上まぶたでにらむ）／
      // 哀＝独りで 3 秒を過ぎると外側が垂れて寂しげに（呼び戻されると消える）／驚＝切り離しの瞬間の見開き／怖＝敵弾が近いとつむる
      freeT = pod.state === 'free' ? freeT + dt : 0;
      const alone = pod.state === 'launch' || pod.state === 'free';
      angry = damp(angry, alone && freeT < 3 && wide < 0.3 ? 1 : 0, 6, dt);
      sad = damp(sad, freeT >= 3 ? Math.min(1, (freeT - 3) / 1.5) : 0, 4, dt);
      const joy = Math.max(nod > 0 ? Math.min(1, nod * 3) : 0, 0);
      lidU.uTop.value = 0.2 - (0.19 * angry + 0.12 * sad) * (1 - squint);
      lidU.uV.value = 0.11 * angry - 0.13 * sad;
      lidU.uBot.value = -0.16 - 0.04 * (1 - joy); lidU.uArc.value = 0.17 * joy;
      this.mood = { joy, angry, sad, wide, fear: squint }; // 測定用（tools/faces.mjs）
    },
  };
}

export function buildBit() {
  const M = materials(), g = new THREE.Group();
  g.add(mesh(geo('bit-b', () => blob(0.26, 2, 0.1, 5.1)), M.chitin));
  const r = mesh(geo('bit-r', () => new THREE.TorusGeometry(0.4, 0.028, 6, 32)), M.gBio); g.add(r);
  const r2 = mesh(geo('bit-r2', () => new THREE.TorusGeometry(0.32, 0.018, 6, 28)), M.steel); g.add(r2);
  const r3 = mesh(geo('bit-r3', () => new THREE.TorusGeometry(0.47, 0.012, 6, 40)), glowMat(0xb6ffd8, 1.4)); g.add(r3);
  // 僚機の小さな目: 手前を向く若葉色の虹彩と黒い瞳。自機と同じ向きを見て、2 機が少しずれてまばたきする
  const eye = new THREE.Group(); eye.position.set(0.05, 0, 0.34); g.add(eye);
  const irisM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.15, 0.6), toneMapped: false });
  eye.add(mesh(geo('bit-iris', () => new THREE.CircleGeometry(0.115, 22)), irisM));
  const pupil = mesh(geo('bit-pupil', () => new THREE.CircleGeometry(0.058, 16)), new THREE.MeshBasicMaterial({ color: 0x020306 })); pupil.position.z = 0.004; eye.add(pupil);
  const glint = mesh(geo('bit-glint', () => new THREE.CircleGeometry(0.018, 8)), new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 2, 2), toneMapped: false })); glint.position.set(0.03, 0.035, 0.008); eye.add(glint);
  const tilt = { x: 0, v: 0 };
  let blinkT = 1.5 + Math.random() * 3, blink = 0, lx = 0, ly = 0, squint = 0;
  return { obj: g, anim(b, t, a = 1, dt = 1 / 60, ctx = {}) {
    r.rotation.x = t * 3; r.rotation.y = t * 2; r2.rotation.y = -t * 2.6; r2.rotation.x = 0.6; r3.rotation.x = -t * 2.2; r3.rotation.z = t * 1.4;
    g.rotation.z = spring(tilt, Math.max(-0.6, Math.min(0.6, (ctx.vy || 0) * 0.05)), 10, dt) + Math.sin(t * 2 + b.side) * 0.12;
    blinkT -= dt; if (blinkT <= 0) { blink = 0.13; blinkT = 2.5 + Math.random() * 3; }
    if (blink > 0) blink -= dt;
    const lid = blink > 0 ? Math.max(0.1, Math.abs(blink / 0.065 - 1)) : 1;
    eye.rotation.z = -g.rotation.z; // 体が傾いても目は水平
    const dn = ctx.danger || 0; squint = dn > squint ? damp(squint, dn, 30, dt) : damp(squint, dn, 5, dt);
    eye.scale.set(1, Math.min(lid, 1 - 0.85 * squint), 1); // 敵弾が近いと目をつむる
    lx = damp(lx, Math.max(-0.04, Math.min(0.04, 0.025 + (ctx.vx || 0) * 0.005)), 8, dt);
    ly = damp(ly, Math.max(-0.04, Math.min(0.04, (ctx.vy || 0) * 0.005)), 8, dt);
    pupil.position.x = lx; pupil.position.y = ly; glint.position.x = 0.03 + lx * 0.5; glint.position.y = 0.035 + ly * 0.5;
  } };
}

// ---------------------------------------------------------------- 雑魚敵
// face: true の敵は、world 側が「描画上の進行方向」へなめらかに向ける（model は -x 向きで作る）
const B = {};
B.drifter = () => {
  const M = materials(), g = new THREE.Group();
  const b = mesh(geo('dr-b2', () => { const x = latheX(spline2([[-0.52, 0], [-0.44, 0.2], [-0.15, 0.33], [0.25, 0.24], [0.6, 0.07], [0.78, 0]], 36), 24); x.scale(1, 0.85, 0.85); return x; }), M.chitinTeal); g.add(b);
  const line = glowLine(new THREE.CatmullRomCurve3([V3(-0.44, 0.175), V3(-0.15, 0.285), V3(0.25, 0.21), V3(0.6, 0.065), V3(0.76, 0.01)]), 0.014, glowMat(0x7dffb0, 1.5), 32); b.add(line); line.material = line.material.clone(); const lineC = line.material.color.clone();
  const collar = mesh(geo('dr-c', () => new THREE.TorusGeometry(0.33, 0.045, 6, 20)), M.bone); collar.rotation.y = Math.PI / 2; collar.position.x = 0.12; g.add(collar);
  const sp = spikeRing(5, 0.3, 0.42, 0.06, M.bone, 'x'); sp.position.x = 0.38; sp.rotation.z = -Math.PI / 2; g.add(sp);
  const eye = mesh(geo('dr-e', () => new THREE.SphereGeometry(0.12, 12, 8)), M.gEye); eye.position.set(-0.36, 0.06, 0.2); g.add(eye); /* 自走 115: (−0.42, 0, 0) は鼻先の中に埋まり、手前から目が見えなかった */
  const blink = makeBlink(Math.random() * 9);
  return { face: true, organic: true, chains: [{ ax: 0.42, ay: 0.12, n: 5, seg: 0.2, r: 0.05, mat: 'teal' }, { ax: 0.42, ay: -0.12, n: 5, seg: 0.2, r: 0.05, mat: 'teal' }],
    obj: g, anim(e, t, a = 1, dt = 1 / 60, ctx = {}) { const v = Math.hypot(ctx.vx || 0, ctx.vy || 0); const tell = e.wind > 0 ? 1 - e.wind / 16 : 0; /* 自走 112: 撃つ前の予告。目がふくらんで震え、体の光の線が明るむ */ blinkEye(eye, blink(dt, Math.max(ctx.recoil || 0, tell)), 1 + tell * 0.7 + Math.sin(t * 45) * 0.1 * tell); line.material.color.copy(lineC).multiplyScalar(1 + tell * 1.6); const br = 1 + breath(t, e.id) * 0.04; b.scale.set(br, 2 - br, br); b.rotation.x = t * 3 + e.i; collar.rotation.x = t * 3 + e.i; sp.rotation.x = Math.sin(t * (5 + v * 0.8) + e.i) * (0.2 + v * 0.03); sp.scale.setScalar(1 - Math.min(0.25, v * 0.02)); } };
};
B.hookjaw = () => {
  const M = materials(), g = new THREE.Group();
  const hook = mesh(geo('hj-h2', () => { const pts = []; for (let k = 0; k <= 16; k++) { const a = k / 16 * Math.PI * 1.3; pts.push(new THREE.Vector3(Math.cos(a) * 0.44, Math.sin(a) * 0.44 * (1 - k / 60), 0)); } return taperTube(new THREE.CatmullRomCurve3(pts), 40, 10, 0.12, (t) => Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.04)), 0.7)); }), M.steel); hook.rotation.z = Math.PI * 0.4; g.add(hook);
  { const pts = []; for (let k = 0; k <= 16; k++) { const a2 = k / 16 * Math.PI * 1.3; pts.push(V3(Math.cos(a2) * 0.335, Math.sin(a2) * 0.335 * (1 - k / 60), 0.03)); } hook.add(glowLine(new THREE.CatmullRomCurve3(pts), 0.012, glowMat(0xff8a2a, 1.7), 40)); }
  const head = mesh(geo('hj-head', () => blob(0.26, 2, 0.12, 3.3)), M.fleshAmber); head.position.x = -0.15; g.add(head);
  const jawG = geo('hj-j', () => { const c = new THREE.ConeGeometry(0.07, 0.42, 6); c.rotateZ(Math.PI / 2); return c; });
  const j1 = mesh(jawG, M.bone), j2 = mesh(jawG, M.bone); j1.position.set(-0.45, 0.1, 0); j2.position.set(-0.45, -0.1, 0); g.add(j1, j2);
  const eye = mesh(geo('hj-e', () => new THREE.SphereGeometry(0.07, 8, 6)), M.gEyeAmber); eye.position.set(-0.3, 0.12, 0.15); g.add(eye);
  const blink = makeBlink(Math.random() * 9); let gape = 0.2;
  return { face: true, organic: true, obj: g, anim(e, t, a = 1, dt = 1 / 60, ctx = {}) { const d = Math.hypot(ctx.lookX ?? 9, ctx.lookY ?? 0); gape = damp(gape, e.turn ? 0.35 + Math.max(0, 1 - d / 7) * 0.6 : 0.2, 8, dt); const bite = gape + Math.sin(t * (e.turn ? 22 : 9)) * (e.turn ? 0.2 : 0.06); j1.rotation.z = bite; j2.rotation.z = -bite; blinkEye(eye, blink(dt, e.turn ? 1 : 0)); hurtEye(eye, e, ctx); } };
};
B.lantern = (e) => {
  const M = materials(), g = new THREE.Group();
  const coreM = new THREE.MeshBasicMaterial({ color: new THREE.Color(colorOf[e.drop] || 0xffffff).multiplyScalar(2.5), toneMapped: false });
  const core = mesh(geo('ln-c', () => new THREE.OctahedronGeometry(0.3, 0)), coreM); g.add(core);
  const ringG = geo('ln-r', () => new THREE.TorusGeometry(0.58, 0.05, 8, 32));
  const rings = [0, 1, 2].map((k) => { const r = mesh(ringG, M.bone); r.rotation.y = k * Math.PI / 3; g.add(r); return r; });
  const cap = mesh(geo('ln-cap', () => new THREE.ConeGeometry(0.3, 0.3, 10)), M.gunmetal); cap.position.y = 0.62; g.add(cap);
  const cap2 = cap.clone(); cap2.rotation.z = Math.PI; cap2.position.y = -0.62; g.add(cap2);
  const c0 = coreM.color.clone();
  return { chains: [-0.25, 0, 0.25].map((ax) => ({ ax, ay: -0.62, n: 6, seg: 0.22, r: 0.045, mat: 'bone', bx: 0, by: -5 })),
    obj: g, anim(e2, t) { core.rotation.y = t * 3; core.rotation.x = t * 2; g.rotation.y = t * 0.8; for (const r of rings) r.rotation.x = Math.sin(t) * 0.2; const fl = 0.85 + 0.15 * Math.sin(t * 9.1) * Math.sin(t * 3.7 + 1); coreM.color.copy(c0).multiplyScalar(fl); } };
};
B.nodule = () => {
  const M = materials(), g = new THREE.Group();
  const dome = mesh(geo('nd-d', () => new THREE.SphereGeometry(0.62, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)), M.chitin); dome.position.y = -0.3; g.add(dome);
  const base = mesh(geo('nd-b', () => blob(0.5, 2, 0.2, 4.4, 1.4, 0.5, 1.3)), M.fleshViolet); base.position.y = -0.45; g.add(base);
  const barrel = new THREE.Group(); barrel.position.y = -0.05; g.add(barrel);
  barrel.add(mesh(geo('nd-bar', () => { const c = new THREE.CylinderGeometry(0.08, 0.11, 0.7, 10); c.rotateZ(Math.PI / 2); c.translate(0.35, 0, 0); return c; }), M.gunmetal));
  const eye = mesh(geo('nd-e', () => new THREE.SphereGeometry(0.13, 12, 8)), M.gEyeViolet); eye.position.set(0, 0.05, 0.58); g.add(eye); /* 自走 114: y 0.12 では殻（半径 0.62・中心 y −0.3）の中に埋まり、撃つ前に目がふくらむ予告が見えなかった */
  let ang = null; const eyeBase = eye.position.clone(); eye.userData.eyeBase = eyeBase; /* 測定用（視線） */ const blink = makeBlink(Math.random() * 9);
  return { chains: [{ ax: -0.3, ay: 0.15, n: 4, seg: 0.2, r: 0.035, mat: 'flesh', bx: 0, by: 3 }, { ax: 0.3, ay: 0.15, n: 4, seg: 0.2, r: 0.035, mat: 'flesh', bx: 0, by: 3 }], obj: g, anim(e, t, a = 1, dt = 1 / 60, ctx = {}) { g.rotation.z = e.flip ? Math.PI : 0; const target = lang(e, a); ang = ang == null ? target : dampAngle(ang, target, 14, dt); barrel.rotation.z = e.flip ? ang + Math.PI : ang;
    const tell = e.cd < 24 ? 1 - e.cd / 24 : 0; blinkEye(eye, blink(dt, tell), 1 + Math.sin(t * 6) * 0.05 + tell * 0.45 + Math.sin(t * 40) * 0.08 * tell); hurtEye(eye, e, ctx); lookAt(eye, eyeBase, ctx, 0.08, e.flip, dt); } };
};
const BAL_K = Number(globalThis.__BAL_K ?? 0.75), BAL_MAX = 0.24, STEP_DEV = Number(globalThis.__STEP_DEV ?? 0.3), GAIT_V = Number(globalThis.__GAIT_V ?? 1.5), PRE_MAX = 0.08; // スティルターの重心の寄せ方（自走 161）
const LEAN_ACC = 0.03, LEAN_SLOPE = 0.12, LEAN_MAX = 0.16; // 自走 191: 加速 1u/s² あたり 0.03rad・坂（高さの差 1u）で 0.12rad・最大 0.16rad（約 9°）
B.stilter = () => {
  const M = materials(), g = new THREE.Group();
  const body = mesh(geo('st-b', () => blob(0.5, 2, 0.1, 6.1, 1.3, 0.7, 0.9)), M.stilterShell); body.position.y = 0.15; g.add(body);
  const eye = mesh(geo('st-e', () => new THREE.SphereGeometry(0.12, 12, 8)), M.gEye); eye.position.set(-0.45, 0.25, 0.3); eye.scale.setScalar(1.25); /* 自走 115: z 0 では胴の中で手前から 2 割しか見えなかった */ g.add(eye);
  // 背の赤い灯 3 つ（鋼の青い映り込みで自機側の水色に見えていた → 赤を主の色に）
  g.add(mesh(geo('st-l3', () => mergeGeos([0, 1, 2].map((k) => [new THREE.SphereGeometry(0.055, 8, 6), new THREE.Matrix4().makeTranslation(-0.1 + k * 0.2, 0.55 - Math.abs(k - 1) * 0.06, 0.12)]))), M.gRed)); // 自走 87: 3 つを 1 回の描画に
  const segG = geo('st-seg', () => { const c = new THREE.CylinderGeometry(1, 0.8, 1, 8); return c; });
  const joints = geo('st-j', () => new THREE.SphereGeometry(0.07, 8, 6));
  const A = 0.5, Bn = 0.55, FLOOR = -0.88;   // 腿・すねの長さ、足の高さ（ローカル）
  // 自走 87: 腿・すね 6 本と膝 3 つを InstancedMesh 2 つに（行列は毎フレーム書き込む）
  const legIM = new THREE.InstancedMesh(segG, M.gunmetal, 6), kneeIM = new THREE.InstancedMesh(joints, M.darkSteel, 3); for (const im of [legIM, kneeIM]) { im.frustumCulled = false; g.add(im); }
  const legs = [-0.38, 0, 0.38].map((hx, k) => {
    const thigh = new THREE.Object3D(), shin = new THREE.Object3D(), knee = new THREE.Object3D();
    const z = k === 1 ? 0.28 : -0.2;
    return { hx, z, thigh, shin, knee, rest: hx * 1.7, fw: null, lift: 0, from: 0, to: 0, t: 1 };
  });
  let sq = { x: 1, v: 0 }; const st = { bx: null, sc: 0, acc: 0 }; const eyeBase = eye.position.clone(); eye.userData.eyeBase = eyeBase; /* 測定用（視線） */ const blink = makeBlink(Math.random() * 9);
  return { obj: g, legs, body, ground: FLOOR, /* 足の裏の高さ（world.js が出現・被弾の大きさの変化をここを支点にする） */ anim(e, t, a = 1, dt = 1 / 60, ctx = {}) {
    g.rotation.z = e.flip ? Math.PI : 0;
    const sgn = e.flip ? -1 : 1, bx = ctx.x ?? 0;
    const crouch = e.crouch > 0 ? 1 - e.crouch / 12 : 0, land = e.land > 0 ? e.land / 12 : 0;
    const impact = Math.max(0.45, Math.min(1.5, (e.landV ?? 9) / 9)); /* 動き 5 番（自走 149）: 着地のつぶれを落ちた速さに比例（高い所から落ちるほど深く。平地の跳躍＝9u/s で従来どおり） */
    const k = spring(sq, 1 - crouch * 0.35 - land * 0.3 * impact + (e.air ? 0.12 : 0), 22, dt, 0.45);
    body.scale.set(...squashY(k, 0.6)); // 自走 162: 体積を保つ（以前は 1+(1−k)·0.5 / 0.3 で、しゃがむと体積が最大 16% 減った）
    const hy = 0.12 - (1 - k) * 0.35;
    body.position.y = hy + 0.05;
    const walkDir = Math.sign(e.wv || 0) * sgn;
    // 動き（2026-12-09）: 足の位置はワールド座標（盤面 x＋scroll）で覚える。以前は盤面座標だったので、立っている足が地面ごとスクロールの速さ（2.2u/s）で滑っていた。
    // 足の高さは足の真下の地形に合わせる（坂・段差で足が浮く・めり込むのを防ぐ）。天井を歩く個体は ceil を使い、体が逆さなので符号を反転
    const sc = ctx.scroll ?? 0, by = ctx.y ?? 0, gnd = (wx) => { const f = e.flip ? ctx.ceil : ctx.floor; if (!f) return FLOOR; const v = (f(wx) - by) * (e.flip ? -1 : 1); return Math.max(FLOOR - 0.45, Math.min(FLOOR + 0.45, v)); };
    const gndRaw = (wx) => { const f = e.flip ? ctx.ceil : ctx.floor; if (!f) return FLOOR; return (f(wx) - by) * (e.flip ? -1 : 1); };
    // 動き 4 番（自走 169）: 踏み出す先の地面が脚の届く高さ（±0.45）の外なら、近くの届く所（前後 0.12u ずつ、±0.36u まで）へずらして置く（以前は足が段差の上で浮いたり埋まったりした）
    const STEP_TRY = [0, -0.12, 0.12, -0.24, 0.24, -0.36, 0.36], reachable = (wx) => Math.abs(gndRaw(wx) - FLOOR) <= 0.45;
    const footTarget = (wx) => { for (const o of STEP_TRY) if (reachable(wx + o)) return wx + o; return wx; };
    // 動き 1 番（自走 150）: 足の運び（踏み出す判定と一歩の進み）は 240Hz の固定刻みで回す。描画のコマごとに判定していたので、
    // 歩数/秒が 30/60/120fps で 8.2/7.5/7.2 とずれていた（踏み出しの判定がコマの境目まで遅れ、一歩の終わりの余りも捨てていた）
    const H = 1 / 240; if (st.bx == null || e.air) { st.bx = bx; st.sc = sc; st.acc = 0; }
    st.acc = Math.min(st.acc + dt, 0.25); const nSub = Math.floor(st.acc / H); st.acc -= nSub * H;
    for (const L of legs) if (L.fwWorld == null) L.fwWorld = bx + sc + L.rest * sgn;
    if (e.air) for (const L of legs) { if (L.rel == null) L.rel = L.fwWorld - (st.wx ?? bx + sc); L.fwWorld = bx + sc + L.rel; L.t = 1; } else for (const L of legs) L.rel = null; // 自走 172: 空中は踏み切ったときの足の位置（体に対する）を保つ。以前は rest×0.6 に置き直し、離陸のコマで足が 0.23u 跳んでいた
    // 動き 1 番（自走 170）: 歩幅と歩調を速さで変える（動物の歩きのように、速いほど歩幅も歩調も √速さ で増える）。以前は踏み出しのしきい値と振り出しの時間（0.13 秒）が一定で、
    // 1.6u/s を超えると歩調が 7.3 歩/秒で頭打ちになり、足が追いつかず重心が支えの外へ出た（2.0u/s で 99 コマ）。gk = √(速さ/GAIT_V)（0.7〜1.45）
    if (dt > 0 && st.wx != null && !e.air) st.v = damp(st.v ?? Math.abs(e.wv || 0), Math.abs(bx + sc - st.wx) / dt, 6, dt);
    // 動き 27 番（自走 191）: 加速・減速と坂で体を傾ける（動き出しは進む向きへ前のめり、止まるときは後ろへ反る。上り坂は前へ、下り坂は後ろへ）。ローカルの x（天井では左右が逆）で計算
    if (dt > 0 && st.wx != null && !e.air) { const vl = (bx + sc - st.wx) / dt * (e.flip ? -1 : 1); st.al = damp(st.al ?? 0, (vl - (st.vl ?? vl)) / dt, 8, dt); st.vl = damp(st.vl ?? vl, vl, 12, dt); }
    { const fw = Math.abs(st.vl ?? 0) > 0.15 ? Math.sign(st.vl) : 0, want = e.air ? 0 : LEAN_MAX * Math.tanh((-(st.al ?? 0) * LEAN_ACC - fw * LEAN_SLOPE * Math.max(-1, Math.min(1, e.slope || 0))) / LEAN_MAX); /* 頭打ちで張り付かないよう tanh */ st.lean = damp(st.lean ?? 0, want, 10, dt); }
    st.wx = bx + sc; const gk = Math.max(0.7, Math.min(1.45, Math.sqrt((st.v ?? 1.5) / GAIT_V)));
    const devT = STEP_DEV * gk, lead = 0.22 * gk, swingT = 0.13 / Math.max(gk, 0.93); /* 遅いときに振り出しを長くすると重心が支えの外へ出る（0.8u/s で 8 コマ）ので上限 0.14 秒 */
    if (e.air) {} else for (let k = 1; k <= nSub; k++) {
      const u0 = k / nSub, bxk = st.bx + (bx - st.bx) * u0, sck = st.sc + (sc - st.sc) * u0;
      // 離れすぎた脚を踏み出す（同時に上げるのは 1 本だけ）。自走 161: 以前は脚の順番どおり（いつも左の脚から）だったので、
      // 歩く向きの前の脚を上げて、残る 2 本が体の後ろに並ぶ（重心が支えの外へ出る）ことが多かった。
      // 候補のうち、残る 2 本が体をはさむもの（はさめなければ体に一番近い支えになるもの）の中で、一番ずれの大きい脚から
      if (!legs.some((o) => o.t < 1)) {
        const fx = legs.map((L) => (L.fwWorld - sck - bxk) * sgn);
        let best = -1, bestS = -Infinity;
        legs.forEach((L, i) => { const dev = Math.abs(fx[i] - L.rest); if (dev <= devT) return;
          const rest = fx.filter((_, j) => j !== i), lo = Math.min(...rest), hi = Math.max(...rest), m = Math.min(-lo, hi); // 残る支えに対する体の中心（0）の余裕
          const sc2 = Math.min(m, 0.15) * 4 + dev; if (sc2 > bestS) { bestS = sc2; best = i; } });
        // 自走 170: 予備の重心移動。上げる脚が決まっても、体の中心（st.com）が残る 2 本の足の間に入っていなければ、先に重心を寄せ（st.pre）、入ってから上げる（最大 PRE_MAX 秒待つ）。
        // 以前は脚を上げた瞬間に支えが変わり、重心が追いつくまでの 1〜2 コマ（144fps）だけ支えの外へ出ていた（最大 0.07u）
        if (best >= 0) { const rest = fx.filter((_, j) => j !== best), lo = Math.min(...rest), hi = Math.max(...rest), c = st.com ?? 0;
          if (lo < hi - 0.04 && (c < lo + 0.015 || c > hi - 0.015) && (st.preT = (st.preT || 0) + H) < PRE_MAX) { st.pre = Math.max(-BAL_MAX, Math.min(BAL_MAX, (lo + hi) / 2)); st.com = damp(c, st.pre, 16, H); best = -1; }
          else { st.pre = null; st.preT = 0; } }
        if (best >= 0) { const L = legs[best]; L.from = L.fwWorld; L.to = footTarget(bxk + sck + (L.rest + walkDir * lead) * sgn); L.fromY = gnd(L.fwWorld); L.t = 0; }
      }
      for (const L of legs) {
        if (L.t < 1) { L.t = Math.min(1, L.t + H / swingT); if (L.t >= 1 && ctx.step) ctx.step(legs.indexOf(L)); /* 足音: 足が地面に着いた刻みで鳴らす（world 側で 60ms に 1 回まで） */ const sm = L.t * L.t * (3 - 2 * L.t); L.fwWorld = L.from + (L.to - L.from) * sm; }
      }
    }
    st.bx = bx; st.sc = sc;
    // 重心の移動（動き 27 番、自走 161）: 脚を上げている間は、地面に着いている足の真ん中の上へ体を寄せる（外側の脚を上げると、体の真下が支えの端になっていた）。
    // 寄せる量は支えの中心 ×BAL_K（最大 ±BAL_MAX）。腰は 7 割ついていき、体は支えの側へ少し傾き、支えが 2 本の間は少し沈む
    { const stance = legs.filter((L) => L.t >= 1 && !e.air).map((L) => (L.fwWorld - sc - bx) * sgn), swing = legs.some((L) => L.t < 1) && !e.air;
      const cx = stance.length ? stance.reduce((a2, b2) => a2 + b2, 0) / stance.length : 0;
      st.com = damp(st.com ?? 0, e.air ? 0 : st.pre != null && !swing ? st.pre : Math.max(-BAL_MAX, Math.min(BAL_MAX, cx * (swing ? BAL_K : 0.5))), 16, dt); if (swing) st.pre = null;
      st.sink = damp(st.sink ?? 0, swing ? 1 : 0, 14, dt);
      body.position.x = st.com; body.rotation.z = -st.com * 0.45 + st.lean; body.userData.lean = st.lean; body.position.y -= 0.03 * st.sink;
      body.userData.bal = stance.length >= 2 ? { com: st.com, lo: Math.min(...stance), hi: Math.max(...stance), swing } : null; }
    const hipY = hy - 0.03 * st.sink;
    st.air = damp(st.air ?? 0, e.air ? 1 : 0, e.air ? 18 : 40, dt); // 空中の脚の形への混ぜ具合（離陸は約 0.15 秒で縮め、着地は約 0.07 秒で地面の形へ）
    legs.forEach((L, i) => {
      let fx = (L.fwWorld - sc - bx) * sgn, fy = gnd(L.fwWorld);
      if (L.t < 1 && !e.air) { const sm = L.t * L.t * (3 - 2 * L.t); fy = (L.fromY ?? fy) + (gnd(L.to) - (L.fromY ?? fy)) * sm + Math.sin(L.t * Math.PI) * 0.22; }
      // 動き 5 番（自走 172）: 空中の脚は「上がる間は縮め、落ちる間は地面へ伸ばす」形へなめらかに移す（st.air で地上の形と混ぜる）。
      // 以前は離陸と着地のコマで足が 0.53u 瞬間移動し、着地の直前も足が地面から 0.56〜0.77u 浮いたままだった
      { const rising = (e.vy || 0) * (e.flip ? -1 : 1) > 0;
        const ax = L.rest * (rising ? 0.6 : 0.75), ay = rising ? FLOOR + 0.35 : Math.max(fy, FLOOR + 0.02);
        if (L.ax == null || st.air < 0.02) { L.ax = fx; L.ay = fy; }
        else if (e.air) { L.ax = damp(L.ax, ax, 16, dt); L.ay = rising ? damp(L.ay, ay, 16, dt) : Math.max(fy, damp(L.ay, ay, 16, dt)); }
        if (st.air > 0.001) { fx += (L.ax - fx) * st.air; fy += (L.ay - fy) * st.air; } }
      L.fw = L.fwWorld - sc;
      // 2 関節の逆運動学（膝は上へ曲がる）
      const hx = L.hx + st.com * 0.7;
      const dx = fx - hx, dy = fy - hipY; let d = Math.hypot(dx, dy); d = Math.min(d, A + Bn - 0.01);
      const th = Math.atan2(dy, dx), cosA = (A * A + d * d - Bn * Bn) / (2 * A * d), phi = Math.acos(Math.max(-1, Math.min(1, cosA)));
      const bend = L.hx < 0 ? -1 : 1, ta = th + phi * bend;   // 膝は上・外側へ
      const kx = hx + Math.cos(ta) * A, ky = hipY + Math.sin(ta) * A;
      setLink(L.thigh, hx, hipY, L.z, kx, ky, L.z, 0.05);
      setLink(L.shin, kx, ky, L.z, fx, fy, L.z, 0.04);
      L.knee.position.set(kx, ky, L.z);
      L.fy = fy; L.fx = fx; L.gy = gnd(L.fwWorld); // 測定用（足の位置と真下の地面）
      for (const [im, o, j] of [[legIM, L.thigh, i * 2], [legIM, L.shin, i * 2 + 1], [kneeIM, L.knee, i]]) { o.updateMatrix(); im.setMatrixAt(j, o.matrix); }
    });
    legIM.instanceMatrix.needsUpdate = true; kneeIM.instanceMatrix.needsUpdate = true;
    blinkEye(eye, blink(dt, crouch)); hurtEye(eye, e, ctx); lookAt(eye, eyeBase, ctx, 0.06, e.flip, dt);
  } };
};
B.puff = () => {
  const M = materials(), g = new THREE.Group();
  const b = mesh(geo('pf-b', () => blob(0.85, 3, 0.14, 8.8)), M.fleshTeal); g.add(b);
  const pores = spikeRing(8, 0.82, 0.18, 0.09, M.gBio); g.add(pores);
  return { organic: true, obj: g, anim(e, t) { const k = 1 + breath(t * 1.6, e.id) * 0.07; b.scale.set(k, 1 / (k * k), k); /* 自走 162: 体積を保つ */ g.rotation.z = t * 0.4; pores.scale.setScalar(1 + breath(t * 2.3, e.id + 3) * 0.12); } };
};
B.spore = () => { const M = materials(), g = new THREE.Group(); const b = mesh(geo('sp-b', () => blob(0.26, 2, 0.2, 2.2, 1.3, 0.85, 0.85)), M.fleshTeal); g.add(b); const c = mesh(geo('sp-c', () => new THREE.SphereGeometry(0.1, 8, 6)), M.gBio); c.position.x = -0.18; g.add(c); return { face: true, organic: true, obj: g, anim(e, t) { const sd = (e.id || 0) * 1.93, k = breath(t * 2.4, sd); /* 動き 7 番（自走 173）: 一定の速さで回るだけだった → 回る速さを揺らし（6±1.6 rad/s 相当）、殻が体積を保ってゆっくり脈打ち、核の灯もふくらむ。個体ごとに位相をずらす */ b.rotation.x = t * 6 + 0.7 * breath(t * 0.9, sd + 4); b.scale.set(...squashY(1 + 0.08 * k, 0.5)); c.scale.setScalar(1 + 0.18 * breath(t * 3.3, sd + 1)); } }; };
B.nit = () => { const M = materials(), g = new THREE.Group(); const b = mesh(geo('nt-b', () => { const x = new THREE.TetrahedronGeometry(0.3, 0); x.scale(1.3, 0.8, 0.8); return x; }), M.chitin); g.add(b); const c = mesh(geo('nt-c', () => new THREE.SphereGeometry(0.09, 8, 6)), M.gEye); c.position.x = -0.22; g.add(c); const wm = new THREE.MeshBasicMaterial({ color: 0x9dffd0, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }); const wingG = geo('nt-w', () => { const x = new THREE.PlaneGeometry(0.42, 0.16); x.translate(0.06, 0, 0.1); x.rotateX(Math.PI / 2); return x; }); const wings = [1, -1].map((sg) => { const w = mesh(wingG, wm); w.scale.z = sg; w.position.y = 0.08; g.add(w); return w; }); return { face: true, organic: true, obj: g, anim(e, t) { const fl = Math.sin(t * 70) * 0.9; wings[0].rotation.x = fl; wings[1].rotation.x = -fl; const w = e.windup || 0; b.rotation.x = t * (8 + w * 30); b.position.y = Math.sin(t * 90) * 0.04 * w; c.scale.setScalar(1 + w * 1.2); } }; };
B.dart = () => { const M = materials(), g = new THREE.Group(); g.add(mesh(geo('dt-b2', () => { const x = latheX(spline2([[-0.4, 0], [-0.25, 0.1], [0.1, 0.15], [0.3, 0.08], [0.36, 0]], 24), 16); return x; }), M.steel)); const stripe = mesh(geo('dt-st', () => { const x = new THREE.TorusGeometry(0.152, 0.012, 6, 28); x.rotateY(Math.PI / 2); return x; }), glowMat(0xffb347, 1.8)); stripe.position.x = 0.02; g.add(stripe); const fins = spikeRing(3, 0.12, 0.25, 0.05, M.darkSteel, 'x'); fins.position.x = 0.25; fins.rotation.z = -Math.PI / 2; g.add(fins); const f = mesh(geo('dt-f', () => new THREE.SphereGeometry(0.1, 8, 6)), M.gAmber); f.position.x = 0.38; g.add(f); return { face: true, obj: g, anim(e, t) { fins.rotation.x = t * 10; const k = Math.min(1, (e.spd || 3) / 10); f.scale.set(1 + k * 2.5, 1 + k * 0.3, 1 + k * 0.3); f.position.x = 0.38 + k * 0.15; } }; };
B.coilworm = (e) => {
  const M = materials(), g = new THREE.Group();
  const head = new THREE.Group(); g.add(head);
  head.add(mesh(geo('cw-h', () => blob(0.7, 3, 0.1, 3.9, 1.3, 0.9, 0.9)), M.flesh));
  const jaw = spikeRing(4, 0.45, 0.5, 0.09, M.bone, 'x'); jaw.position.x = -0.7; jaw.rotation.z = Math.PI / 2; head.add(jaw);
  const eye = mesh(geo('cw-e', () => new THREE.SphereGeometry(0.16, 12, 8)), M.gEye); eye.position.set(-0.55, 0.25, 0.5); head.add(eye); /* 自走 113: z 0.3 では頭の楕円体（0.91×0.63×0.63）の内側に埋まって目がほとんど見えなかった */
  const eye2 = eye.clone(); eye2.position.z = -0.5; head.add(eye2);
  const mouthGlow = mesh(geo('cw-mg', () => new THREE.SphereGeometry(0.2, 12, 8)), M.gRed); mouthGlow.position.x = -0.98; mouthGlow.visible = false; mouthGlow.userData.noOutline = true; head.add(mouthGlow); // 自走 113: 撃つ前に口の奥で溜まる光
  const segG = geo('cw-s', () => blob(0.58, 2, 0.08, 1.1)), bandG = geo('cw-band', () => new THREE.TorusGeometry(0.5, 0.08, 8, 24));
  // 自走 85: 節の帯を InstancedMesh 1 つに。節をつなぐ膜（linkMesh）は 1 本の胴（SplineBody）に置き換わって見えていなかったので外した
  const segs = [], nSeg = e.parts.length - 1, bandIM = new THREE.InstancedMesh(bandG, M.steel, nSeg); bandIM.frustumCulled = false; g.add(bandIM);
  for (let k = 1; k < e.parts.length; k++) { const s = new THREE.Object3D(); s.scale.setScalar(e.parts[k].r / 0.6); segs.push(s); }
  const _rb = new THREE.Matrix4().makeRotationY(Math.PI / 2), _m = new THREE.Matrix4();
  const cwBody = new SplineBody(48, 14, M.fleshTeal); g.add(cwBody.mesh);
  const cwLine = new SplineBody(48, 5, flowMat(0x5cffc8, 0.5), 0.92, 0.07); cwLine.mesh.userData.noOutline = true; g.add(cwLine.mesh);
  return {
    obj: g, anim(e2, t, a = 1) {
      // 節は補間した位置に置き、前の節の方向へ向ける（帯が胴の流れに沿う）
      for (let k = 1; k < e2.parts.length; k++) {
        const p = e2.parts[k], q = e2.parts[k - 1], s = segs[k - 1];
        const x = lx(p, a), y = ly(p, a);
        s.position.set(x, y, 0);
        s.rotation.set(t * 2 + k, 0, Math.atan2(ly(q, a) - y, lx(q, a) - x));
        const pulse = 1 + 0.07 * Math.sin(t * 7 - k * 0.8); s.scale.setScalar((e2.parts[k].r / 0.6) * pulse);
        s.updateMatrix(); bandIM.setMatrixAt(k - 1, _m.multiplyMatrices(s.matrix, _rb));
      }
      bandIM.instanceMatrix.needsUpdate = true;
      { const x1 = lx(e2.parts[1], a), y1 = ly(e2.parts[1], a); if (x1 * x1 + y1 * y1 > 1e-4) head.rotation.z = Math.atan2(-y1, -x1) - Math.PI; }
      // 自走 113: 撃つ前の予告（論理は e.t % 80 === 40 で撃つ。その 16 tick 前から顎が開いて震え、目がふくらむ）
      const ph = (e2.t % 80) - 24, tell = ph >= 0 && ph < 16 ? (ph + 1) / 16 : 0;
      jaw.rotation.x = Math.sin(t * (6 + tell * 30)) * (0.4 + tell * 0.25);
      eye.scale.setScalar(1 + tell * 1.1); eye2.scale.setScalar(1 + tell * 1.1); jaw.scale.setScalar(1 + tell * 0.6);
      mouthGlow.visible = tell > 0; mouthGlow.scale.setScalar(0.3 + tell * 1.2 + Math.sin(t * 50) * 0.12 * tell);
      { const pts = [{ x: -0.2, y: 0, r: 0.5 }, ...segs.map((q, k) => ({ x: q.position.x, y: q.position.y, r: e2.parts[k + 1].r * 0.86 * (1 + 0.06 * Math.sin(t * 7 - k * 0.8)) }))]; cwBody.update(pts); cwLine.update(pts); }
    },
  };
};
B.hatcher = () => {
  const M = materials(), g = new THREE.Group();
  const sac = mesh(geo('ht-s', () => blob(1.05, 3, 0.12, 5.5, 1.2, 0.9, 1)), M.fleshCrimsonBig); sac.position.y = -0.3; g.add(sac);
  const lips = spikeRing(7, 0.4, 0.5, 0.11, M.bone, 'x'); lips.position.y = 0.55; lips.rotation.z = Math.PI / 2; lips.rotation.y = Math.PI / 2; g.add(lips);
  const mouth = mesh(geo('ht-m', () => new THREE.SphereGeometry(0.3, 14, 10)), M.gCrimson); mouth.position.y = 0.5; g.add(mouth);
  let contract = 0, lastCd = 99;
  return { obj: g, body: sac, anim(e, t, a = 1, dt = 1 / 60) {
    g.rotation.z = e.flip ? Math.PI : 0;
    if (e.cd > lastCd) contract = 1; lastCd = e.cd;           // 産んだ瞬間に袋が縮む
    contract = damp(contract, 0, 5, dt);
    const swell = e.cd < 18 ? 1 - e.cd / 18 : 0;              // 産む前に口がふくらむ
    const k = 1 + breath(t * 1.4, 7) * 0.05 + swell * 0.08 - contract * 0.12 + (swell > 0.6 ? Math.sin(t * 47) * 0.025 : 0);
    sac.scale.set(k, 1 / (k * k), k); // 自走 162: 体積を保つ
    mouth.scale.setScalar(0.6 + swell * 0.7 + Math.sin(t * 6) * 0.08);
    lips.scale.setScalar(1 + swell * 0.35);
  } };
};
// バルワーク: 二枚貝の装甲殻。殻に補強の肋、合わせ目に赤い光（開くほど強く）
B.bulwark = () => {
  const M = materials(), g = new THREE.Group();
  const core = mesh(geo('bw-c', () => new THREE.IcosahedronGeometry(0.55, 2)), M.gRed); g.add(core);
  const shellG = geo('bw-s', () => new THREE.SphereGeometry(1.08, 28, 16, 0, Math.PI));
  const shellM = M.gunmetal.clone(); shellM.side = THREE.DoubleSide; shellM.onBeforeCompile = M.gunmetal.onBeforeCompile; shellM.customProgramCacheKey = M.gunmetal.customProgramCacheKey;
  const ribG = geo('bw-rib', () => new THREE.TorusGeometry(1.1, 0.045, 6, 28, Math.PI));
  const halves = [1, -1].map((sg) => {
    const pv = new THREE.Group(), sh = mesh(shellG, shellM); sh.rotation.x = -sg * Math.PI / 2; pv.add(sh);
    pv.add(mesh(geo('bw-rib4' + sg, () => mergeGeos([0.35, 1.05, 1.75, 2.45].map((k) => [ribG, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(sg > 0 ? 0 : Math.PI, k, 0))]))), M.steel)); // 肋 4 本を 1 回の描画に
    g.add(pv); return pv;
  });
  const seamM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3048).multiplyScalar(2.4), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const seam = mesh(geo('bw-seam', () => new THREE.TorusGeometry(1.0, 0.05, 6, 40)), seamM); seam.rotation.x = Math.PI / 2; g.add(seam);
  const spikes = spikeRing(10, 1.08, 0.3, 0.07, M.darkSteel); g.add(spikes);
  let open = 0, wasOpen = 0, lastStep = null;
  return { obj: g, anim(e, t, a = 1, dt = 1 / 60, ctx = {}) { const step = Math.round(e.open * 5) / 5; if (lastStep != null && step !== lastStep && ctx.sfx) ctx.sfx('servoClick', step > lastStep ? Math.round(step * 10) : Math.round(step * 10) - 3); lastStep = step; /* 自走 190: 殻が 1 段動き出すコマに金属のカチッという音（開くほど高く、閉じるときは低め） */ open = damp(open, step, 26, dt); const o = open * 0.85; if (e.open > 0.12 && wasOpen <= 0.12 && ctx.emit) { ctx.emit('steam', -0.9, 0.2); ctx.emit('steam', -0.9, -0.2); } wasOpen = e.open; halves[0].rotation.z = o; halves[1].rotation.z = -o; core.rotation.y = t * 2; core.scale.setScalar(0.8 + open * 0.4); seamM.opacity = Math.min(1, 0.25 + open * 1.5); const c = e.t % 170, tr = c > 96 && c < 112 ? 1 : 0; spikes.rotation.z = t * 0.3 + Math.sin(t * 60) * 0.04 * tr; spikes.scale.setScalar(1 + tr * 0.08); } };
};
// シスル: 金属の芯から針。針の付け根だけが琥珀に光る（以前の黄一色の芯は強すぎた）
B.thistle = () => {
  const M = materials(), g = new THREE.Group();
  g.add(mesh(geo('th-b', () => new THREE.IcosahedronGeometry(0.3, 1)), M.amberShell));
  const glowC = mesh(geo('th-g', () => new THREE.SphereGeometry(0.17, 12, 8)), M.gAmber); g.add(glowC);
  g.add(spikeRing(8, 0.34, 0.5, 0.05, M.steel));
  g.add(spikeRing(8, 0.34, 0.5, 0.05, M.steel, 'x'));
  const tipG = geo('th-t', () => new THREE.SphereGeometry(0.045, 6, 4));
  g.add(mesh(geo('th-t8', () => mergeGeos(Array.from({ length: 8 }, (_, k) => { const a2 = k / 8 * Math.PI * 2; return [tipG, new THREE.Matrix4().makeTranslation(Math.cos(a2) * 0.3, Math.sin(a2) * 0.3, 0)]; }))), M.gAmber)); // 針の付け根の光点 8 個を 1 回の描画に
  const spk = g.children.filter((c) => c.isGroup); return { obj: g, anim(e, t) { const arm = e.arm ? 1 - e.arm / 24 : 0; for (const q of spk) q.scale.setScalar(0.85 + 0.15 * breath(t * 1.3, e.id) + arm * 0.5); g.rotation.z = t * (1.5 + arm * 10); g.rotation.y = t; glowC.scale.setScalar(0.85 + 0.25 * Math.max(0, Math.sin(t * 8)) + arm * (1.2 + Math.sin(t * 50) * 0.4)); g.scale.setScalar(1 + arm * 0.35); } };
};
const SKIM_PITCH = 0.32;
B.skimmer = () => {
  const M = materials(), g = new THREE.Group();
  g.add(mesh(geo('sk-b2', () => { const c = latheX(spline2([[-0.62, 0], [-0.4, 0.1], [0.05, 0.15], [0.42, 0.1], [0.55, 0]], 30), 20); c.scale(1, 0.5, 1); c.rotateY(Math.PI); return c; }), M.steel));
  const w = mesh(geo('sk-w2', () => { const sh = new THREE.Shape(); sh.moveTo(-0.32, 0); sh.bezierCurveTo(-0.1, 0.15, 0.15, 0.45, 0.4, 0.58); sh.quadraticCurveTo(0.42, 0.4, 0.32, 0); sh.closePath(); const e = new THREE.ExtrudeGeometry(sh, { depth: 0.025, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 1, curveSegments: 20 }); e.rotateX(Math.PI / 2); return e; }), M.darkSteel);
  const w2 = mesh(w.geometry, M.darkSteel); w2.scale.z = -1; g.add(w, w2);
  const skE = geo('sk-edge', () => taperTube(new THREE.CubicBezierCurve3(V3(-0.32, 0, 0), V3(-0.1, 0, 0.15), V3(0.15, 0, 0.45), V3(0.4, 0, 0.58)), 24, 5, 0.012, (t) => Math.pow(Math.sin(Math.PI * t), 0.3)));
  const skEM = glowMat(0xff6ac8, 1.6).clone(); // 個体ごとに明るさを揺らすので共有の材質を複製
  const edges = [1, -1].map((zs) => { const e = mesh(skE, skEM); e.userData.noOutline = true; e.scale.z = zs; e.position.y = 0.02; g.add(e); return e; });
  const f = mesh(geo('sk-f', () => new THREE.SphereGeometry(0.1, 8, 6)), M.gMagenta); f.position.x = 0.55; g.add(f);
  // 動き 7 番（自走 173）: 待機の息づかい。以前は anim が空で、止まると完全に静止した。翼は周期の違う正弦の和でゆっくりしなり（左右対称、最大 約 0.1rad）、
  // 鼻先の灯は少しふくらむ。個体ごとに位相をずらす（群れが同じ拍子で動かない）
  const edgeM = edges[0].material, edgeC = edgeM.color.clone();
  // 動き 28 番（自走 192）: 急降下の予備動作と余韻。合図 e.cue（論理が急降下の 3.2u 手前から 0→1）の間、機首を急降下と逆へ持ち上げ（最大 0.32rad）翼を前へ広げ、鼻先の灯がふくらむ。
  // 急降下に入った瞬間に翼を後ろへたたみ（ばねで行き過ぎて戻る）、機首の持ち上げは減衰で抜ける。向きの回転は world.js が holder に掛けるので、ここでは中の体（g）だけを回す
  let pitch = 0, wasDove = false, pc = 0, pl = 0; const tuck = { x: 0, v: 0 };
  return { face: true, obj: g, pose: () => ({ pitch, tuck: tuck.x }), anim(e, t, a = 1, dt = 1 / 60) { const sd = (e.id || 0) * 2.39, k = breath(t * 1.3, sd), fl = 0.07 * k + 0.025 * Math.sin(t * 5.3 + sd);
    const cue = e.dove ? 0 : (e.cue || 0), cs = cue * cue * (3 - 2 * cue), dir = e.cueDir ?? e.dir ?? -1;
    if (e.dove && !wasDove) { tuck.x = 0.28 * pc; tuck.v = -7; pc = 0; } /* 広げた翼の角度からばねで後ろへたたみ、行き過ぎて戻る（つながりは保つ） */ wasDove = !!e.dove;
    pc = e.dove ? 0 : damp(pc, cs, 30, dt); pl = damp(pl, e.dove ? 0 : cs, e.dove ? 12 : 30, dt); /* 翼の反りと灯は急降下に入っても減衰で抜く */ pitch = damp(pitch, SKIM_PITCH * cs * dir, e.dove ? 9 : 22, dt); g.rotation.z = pitch;
    const tk = spring(tuck, 0, 22, dt, 0.45), sweep = e.dove ? tk : 0.28 * pc;
    w.rotation.y = sweep; w2.rotation.y = -sweep; edges[0].rotation.y = sweep; edges[1].rotation.y = -sweep;
    w.rotation.x = -fl - 0.18 * pl; w2.rotation.x = fl + 0.18 * pl; edges[0].rotation.x = -fl - 0.18 * pl; edges[1].rotation.x = fl + 0.18 * pl;
    f.scale.setScalar(1 + 0.12 * breath(t * 2.2, sd + 1) + 0.5 * pl); edgeM.color.copy(edgeC).multiplyScalar(0.85 + 0.15 * breath(t * 1.7, sd + 2)); } };
};
const CANNON_WMAX = 4.5, CANNON_AMAX = 40; // 艦砲の砲塔のサーボ（自走 163）
B.cannon = () => {
  const M = materials(), g = new THREE.Group();
  const base = mesh(geo('cn-b', () => new THREE.CylinderGeometry(0.85, 1.0, 0.4, 16)), M.amberShell); base.position.y = -0.4; /* 自走 111: 船体の材質の台座が闇に沈み、砲が背景との差 ΔE 8〜15 だった */ g.add(base);
  const tur = mesh(geo('cn-t', () => new THREE.SphereGeometry(0.62, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)), M.amberShell); tur.position.y = -0.25; g.add(tur);
  const bar = new THREE.Group(); bar.position.y = 0.05; g.add(bar);
  const bg = geo('cn-bar', () => { const c = new THREE.CylinderGeometry(0.09, 0.12, 1.1, 10); c.rotateZ(Math.PI / 2); c.translate(0.55, 0, 0); return c; });
  const barrels = [0.16, -0.16].map((z) => { const b = mesh(bg, M.steel); b.position.z = z; bar.add(b); return b; });
  const lamp = mesh(geo('cn-l', () => new THREE.SphereGeometry(0.1, 8, 6)), M.gAmber); lamp.position.set(0, 0.25, 0.4); g.add(lamp);
  const heatM = new THREE.MeshBasicMaterial({ color: 0xff6a20, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const heats = barrels.map((b) => { const h = mesh(geo('cn-h', () => new THREE.SphereGeometry(0.13, 10, 8)), heatM); h.position.x = 1.08; b.add(h); return h; });
  const sv = {}; let recoil = 0, recoil2 = 0, delay2 = -1, lastBurst = 0, heat = 0, smokeT = 0;
  return { obj: g, bar, servo: sv, anim(e, t, a = 1, dt = 1 / 60, ctx = {}) {
    g.rotation.z = e.flip ? Math.PI : 0;
    // 自走 163: 砲塔はサーボで回る（角速度 4.5 rad/s・角加速度 40 rad/s² まで）。以前は指数の追従で、狙いが変わった瞬間に最高速で回り出した（機械らしくない）。
    // 止まった瞬間に砲身が小さくガタつく（0.03rad、35Hz、0.15 秒で消える）
    const ang = sv.out = servoAngle(sv, lang(e, a), CANNON_WMAX, CANNON_AMAX, dt);
    if (sv.stopT < (sv.prevStop ?? 9) && ctx.sfx) ctx.sfx('servoStop'); sv.prevStop = sv.stopT; // 自走 190: 砲塔が止まってガタつくコマに重い金属音
    const clunk = sv.stopT < 0.2 ? 0.03 * Math.exp(-sv.stopT * 20) * Math.sin(sv.stopT * 220) : 0;
    bar.rotation.z = (e.flip ? ang + Math.PI : ang) + clunk;
    // 撃つたびに砲身が後ろへ下がって戻る。2 本目は 0.07 秒遅れて下がる（部品ごとの遅れ）
    if (e.burst !== lastBurst && e.burst < lastBurst) { recoil = 1; delay2 = 0.07; heat = Math.min(1.2, heat + 0.45); } lastBurst = e.burst;
    if (delay2 >= 0) { delay2 -= dt; if (delay2 < 0) recoil2 = 1; }
    heat = Math.max(0, heat - dt * 0.6); heatM.opacity = Math.min(1, heat) * (0.7 + 0.3 * Math.sin(t * 30));
    smokeT -= dt; if (heat > 0.25 && smokeT <= 0 && ctx.emit) { smokeT = 0.12; const fx = Math.cos(bar.rotation.z) * 1.1, fy = 0.05 + Math.sin(bar.rotation.z) * 1.1; ctx.emit('smoke', e.flip ? -fx : fx, e.flip ? -fy : fy); }
    recoil = damp(recoil, 0, 9, dt); recoil2 = damp(recoil2, 0, 9, dt); barrels[0].position.x = -0.18 * recoil; barrels[1].position.x = -0.18 * recoil2;
    lamp.visible = e.cd < 30 || Math.floor(t * 3) % 2 === 0; lamp.scale.setScalar(e.cd < 30 ? 1.6 + Math.sin(t * 40) * 0.3 : 1);
  } };
};
B.engine = () => {
  const M = materials(), g = new THREE.Group();
  const nozM = M.amberShell.clone(); nozM.side = THREE.DoubleSide;
  g.add(mesh(geo('en-n', () => latheX([[0.9, 0.7], [0.2, 1.05], [-0.6, 1.25], [-0.9, 1.3]], 24)), nozM));
  const innerM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb347).multiplyScalar(2), toneMapped: false });
  const inner = mesh(geo('en-i', () => { const c = new THREE.CircleGeometry(1.05, 28); c.rotateY(-Math.PI / 2); return c; }), innerM); inner.position.x = -0.2; g.add(inner);
  const ribs = spikeRing(8, 1.25, 0.3, 0.1, M.darkSteel, 'x'); ribs.position.x = 0.4; g.add(ribs);
  let heat = 0;
  return { obj: g, anim(e, t, a = 1, dt = 1 / 60) { heat = damp(heat, e.burning ? 1 : 0, e.burning ? 10 : 3, dt); const k = 0.35 + 0.07 * breath(t * 1.1, (e.id || 0) * 1.7) + heat * (2.0 + Math.sin(t * 50) * 0.5); innerM.color.setRGB(1.0 * k, 0.6 * k, 0.25 * k); ribs.rotation.x = t * 0.25 + 0.15 * breath(t * 0.6, (e.id || 0) + 5); /* 動き 7 番（自走 173）: 燃えていない間も炉の灯がゆっくり不規則にうなり、ひれの輪がゆっくり回る（以前は止まっている間まったく動かなかった） */ } };
};
export const VENT_OPEN = 1.1, VENT_WMAX = 9, VENT_AMAX = 110, VENT_LAG = 0.05, VENT_JOLT = 2.2;
B.vent = () => {
  const M = materials(), g = new THREE.Group();
  const box = mesh(geo('vn-b', () => new THREE.BoxGeometry(1.5, 0.5, 1.4)), M.amberShell); box.position.y = -0.3; /* 自走 110: 船体の材質だと正面が真っ黒（背景との差 ΔE 1）で撃てる的に見えなかった */ g.add(box);
  const hg = geo('vn-h', () => new THREE.BoxGeometry(0.7, 0.08, 1.2));
  const h1 = mesh(hg, M.amberShell), h2 = mesh(hg, M.amberShell); h1.position.set(-0.36, 0, 0); h2.position.set(0.36, 0, 0); g.add(h1, h2);
  const glow = mesh(geo('vn-g', () => new THREE.BoxGeometry(1.1, 0.05, 1.0)), M.gAmber); glow.position.y = -0.05; g.add(glow);
  let lastCd = 99, after = 0, wantT = 9, prevWant = 0;
  const sv = [{}, {}], jolt = [{ x: 0, v: 0 }, { x: 0, v: 0 }], prevStop = [9, 9];
  /* 自走 194（動き 31 番）: 扉を指数の追従（開き始めが最速・閉じ切りがいつまでも続く）からサーボに（VENT_WMAX・VENT_AMAX の台形の速度で行き過ぎない）。
     2 枚目は VENT_LAG 秒遅れて動き、止まった瞬間に掛け金の反動（ばね）で小さく跳ね返り、重い金属音（ctx.sfx の servoStop、開く側は高め） */
  return { obj: g, servo: sv, anim(e, t, a = 1, dt = 1 / 60, ctx = {}) { g.rotation.z = e.flip ? Math.PI : 0; if (e.cd > lastCd) after = 0.35; lastCd = e.cd; after = Math.max(0, after - dt); const want = e.cd < 20 || after > 0 ? 1 : 0;
    if (want !== prevWant) { wantT = 0; prevWant = want; } else wantT += dt;
    let o = 0;
    for (let k = 0; k < 2; k++) { const w = k === 0 || wantT >= VENT_LAG ? want : 1 - want; const ang = servoAngle(sv[k], w * VENT_OPEN, VENT_WMAX, VENT_AMAX, dt);
      if (sv[k].stopT < prevStop[k]) { jolt[k].v = (w ? -1 : 1) * VENT_JOLT; if (k === 0 && ctx.sfx) ctx.sfx('servoStop', w ? 5 : 0); } prevStop[k] = sv[k].stopT;
      const j = spring(jolt[k], 0, 34, dt, 0.35), r = Math.max(0, ang + j); (k ? h2 : h1).rotation.z = (k ? -1 : 1) * r; o += r / VENT_OPEN / 2; }
    glow.scale.set(1, 1 + o * 2, 1); } };
};

// ---------------------------------------------------------------- ボス（部位はすべて補間して置く）
B.ossuary = (e) => {
  const M = materials(), g = new THREE.Group();
  const body = mesh(geo('os-body', () => blob(2.3, 4, 0.09, 1.9, 1.05, 1.15, 1.1)), M.fleshBig); g.add(body);
  const lobes = [2, 3].map(() => { const m = mesh(geo('os-lobe', () => blob(1.5, 3, 0.12, 4.2)), M.fleshBig); g.add(m); return m; });
  const ribG = geo('os-rib2', () => { const pts = []; for (let k = 0; k <= 20; k++) { const a = k / 20 * Math.PI * 0.9; pts.push(new THREE.Vector3(Math.cos(a) * 2.4, Math.sin(a) * 2.4, 0)); } return taperTube(new THREE.CatmullRomCurve3(pts), 48, 10, 0.17, (t) => 0.35 + 0.65 * Math.sin(Math.PI * t)); });
  const ribLine = geo('os-ribl', () => { const pts = []; for (let k = 0; k <= 20; k++) { const a2 = k / 20 * Math.PI * 0.9; pts.push(V3(Math.cos(a2) * 2.4, Math.sin(a2) * 2.4, 0.16)); } return taperTube(new THREE.CatmullRomCurve3(pts), 40, 5, 0.03, (t) => Math.pow(Math.sin(Math.PI * t), 0.6)); });
  { // 自走 92: 動かない肋 5 本と光の線 5 本を、それぞれ 1 つの形に（10 回 → 2 回の描画＋輪郭線 5 → 1）
    const mats = [0, 1, 2, 3, 4].map((k) => { const o = new THREE.Object3D(); o.rotation.y = Math.PI / 2; o.rotation.x = -Math.PI * 0.45; o.position.set(1.2 + k * 0.55, 0, 0); o.scale.setScalar(1 - Math.abs(k - 2) * 0.12); o.updateMatrix(); return o.matrix; });
    g.add(mesh(geo('os-rib5', () => mergeGeos(mats.map((m) => [ribG, m]))), M.bone));
    const l = mesh(geo('os-ribl5', () => mergeGeos(mats.map((m) => [ribLine, m]))), glowMat(0x9dff6a, 1.2)); l.userData.noOutline = true; g.add(l);
  }
  const coreM = new THREE.MeshBasicMaterial({ color: 0xff4fb4, toneMapped: false });
  const core = mesh(geo('os-core', () => new THREE.IcosahedronGeometry(0.95, 3)), coreM); g.add(core);
  const petalG = geo('os-petal2', () => bladeGeo(2.5, 1.35, 0.16));
  const midG = geo('os-mid', () => taperTube(new THREE.CatmullRomCurve3([V3(0, -1.15, 0.2), V3(0.04, 0, 0.22), V3(0, 1.18, 0.16)]), 32, 5, 0.035, (t) => Math.pow(Math.sin(Math.PI * t), 0.5)));
  // 自走 167: 花弁 4 枚（＋中央の光の筋）と尾の 10 節を InstancedMesh に（描画 花弁 12→3・尾 20→2、輪郭線を含む）。位置は Object3D の分身に持たせ、毎フレーム行列を写す
  const petalIM = new THREE.InstancedMesh(petalG, M.bone, e.petals.length), midIM = new THREE.InstancedMesh(midG, glowMat(0xff4fb4, 1.5), e.petals.length); midIM.userData.noOutline = true;
  midIM.instanceMatrix = petalIM.instanceMatrix; // 筋は花弁と同じ行列（以前は花弁の子）
  const petals = e.petals.map(() => new THREE.Object3D());
  const tailG = geo('os-tail', () => blob(0.55, 2, 0.15, 6.6));
  const tailIM = new THREE.InstancedMesh(tailG, M.bone, e.tail.length);
  const tail = e.tail.map((p) => { const m = new THREE.Object3D(); m.scale.setScalar(p.r / 0.55); return m; });
  for (const im of [petalIM, midIM, tailIM]) { im.frustumCulled = false; g.add(im); }
  const syncIM = (im, list) => { list.forEach((o, k) => { o.updateMatrix(); im.setMatrixAt(k, o.matrix); }); im.instanceMatrix.needsUpdate = true; };
  syncIM(petalIM, petals); syncIM(tailIM, tail);
  const eyes = [];
  for (let k = 0; k < 6; k++) { const m = mesh(geo('os-eye', () => new THREE.SphereGeometry(0.16, 12, 8)), M.gEye); m.position.set(1.3 + (k % 3) * 0.7, (k < 3 ? 1 : -1) * (1.6 + (k % 3) * 0.2), 1.85); /* 自走 116: z 1.6 では左上の目が花弁の裏に隠れていた */ m.userData.bx = m.position.x; m.userData.by = m.position.y; g.add(m); eyes.push(m); }
  const flash = flashShell(1.1); g.add(flash);
  let glow = 0.9, flinch = 0; const plag = e.petals.map(() => ({ x: 0, v: 0 })); const blinks = eyes.map((m, k) => makeBlink(k * 3.7 + 1));
  return {
    obj: g, anim(b, t, a = 1, dt = 1 / 60, ctx = {}) {
      const br = 1 + 0.025 * Math.sin(t * 1.7), out = 1 + (ctx.dying || 0) * 0.35; // 呼吸と、撃破時に部位が外へずれる
      body.scale.setScalar(br); for (const l of lobes) l.scale.setScalar(2 - br);
      body.position.set(lx(b.parts[1], a) * out, ly(b.parts[1], a) * out, 0);
      lobes[0].position.set(lx(b.parts[2], a), ly(b.parts[2], a), -0.3); lobes[1].position.set(lx(b.parts[3], a), ly(b.parts[3], a), -0.3);
      core.position.set(lx(b.parts[0], a), ly(b.parts[0], a), 0.4);
      glow = damp(glow, b.parts[0].active ? 2.8 + Math.sin(t * 18) * 0.8 : 0.9, 10, dt);
      coreM.color.setRGB(1.0 * glow, 0.31 * glow, 0.7 * glow);
      core.scale.setScalar((0.75 + b.open * 0.35) * (1 + heartbeat(t, 66) * 0.12));
      // 斉射の直前（閉じているときの 46 tick 周期の 8〜20 tick）は花弁が震える
      const c = b.t % 330, cc = c % 46, tell = c < 170 && cc >= 8 && cc < 20 ? 1 : 0;
      b.petals.forEach((p, k) => { const m = petals[k], x = lx(p, a) * out, y = ly(p, a) * out, tr = tell * Math.sin(t * 55 + k) * 0.08; m.position.set(x + tr, y, 0.6);
        const want = Math.atan2(y, x - 0.3) - Math.PI / 2; if (plag[k].init == null) { plag[k].x = want; plag[k].init = 1; } const r2 = spring(plag[k], want, 9, dt, 0.5); m.rotation.z = r2 + tr; m.scale.set(1, 1 + (want - r2) * 0.4, 1); });
      b.tail.forEach((p, k) => { tail[k].position.set(lx(p, a), ly(p, a), 0); tail[k].rotation.z = t + k; });
      syncIM(petalIM, petals); syncIM(tailIM, tail);
      flinch = Math.max(flinch * Math.exp(-4.5 * dt), ctx.hit || 0); // ひるみ: 弱点を撃たれた瞬間に 6 つの目をぎゅっと細め、体がのけぞって（右へ傾いて）ゆっくり戻る
      body.rotation.z = -0.12 * flinch; body.position.x += 0.18 * flinch; core.position.x += 0.25 * flinch;
      eyes.forEach((m, k) => { const bl = blinks[k](dt, tell); const base = 0.8 + 0.3 * Math.sin(t * 4 + m.userData.bx); m.scale.set(base * bl.pupil * (1 + 0.15 * flinch), base * bl.pupil * bl.lid * (1 - 0.82 * flinch), base * bl.pupil); });
      for (const m of eyes) { const lxx = ctx.lookX ?? -1, lyy = ctx.lookY ?? 0, d = Math.hypot(lxx, lyy) || 1; m.position.x = damp(m.position.x, m.userData.bx + lxx / d * 0.08, 8, dt); m.position.y = damp(m.position.y, m.userData.by + lyy / d * 0.08, 8, dt); }
      flash.position.copy(core.position); flash.userData.set(Math.max(ctx.hit || 0, ctx.rage || 0), (ctx.rage || 0) > (ctx.hit || 0) ? 1 : 0);
    },
  };
};
B.vesper = (e) => {
  const M = materials(), g = new THREE.Group();
  const head = new THREE.Group(); g.add(head);
  head.add(mesh(geo('vs-h', () => blob(1.0, 3, 0.08, 2.9, 1.5, 0.85, 0.95)), M.chitin));
  const crest = spikeRing(5, 0.7, 0.9, 0.12, M.bone, 'x'); crest.position.x = 0.7; crest.rotation.z = -Math.PI / 2; head.add(crest);
  const jawG = geo('vs-j', () => { const c = new THREE.ConeGeometry(0.28, 1.4, 8); c.rotateZ(Math.PI / 2); c.translate(-0.7, 0, 0); return c; });
  const jt = mesh(jawG, M.bone), jb = mesh(jawG, M.bone); jt.position.set(-0.6, 0.25, 0); jb.position.set(-0.6, -0.25, 0); head.add(jt, jb);
  const coreM = new THREE.MeshBasicMaterial({ color: 0xff4fb4, toneMapped: false });
  const core = mesh(geo('vs-core', () => new THREE.SphereGeometry(0.55, 20, 14)), coreM); core.position.x = -0.6; head.add(core);
  const vEyes = [0.55, -0.55].map((z) => { const m = mesh(geo('vs-eye', () => new THREE.SphereGeometry(0.15, 10, 8)), M.gEye); m.position.set(-0.3, 0.42, z * 1.6); head.add(m); return m; }); /* 自走 115: z ±0.55 では頭の楕円体（1.5×0.85×0.95）の内側に埋まっていた → ±0.88 */
  const segG = geo('vs-s', () => blob(0.8, 2, 0.07, 3.3)), bandG = geo('vs-b', () => new THREE.TorusGeometry(0.72, 0.12, 8, 28));
  // 自走 84: 18 節の帯と棘を InstancedMesh 2 つに（以前は節ごとに 2 回＋輪郭線 2 回 = 72 回の描画）
  const segs = [], bandIM = new THREE.InstancedMesh(bandG, M.steel, 18), spikeIM = new THREE.InstancedMesh(spikeRing(3, 0.75, 0.4, 0.08, M.bone).children[0].geometry, M.bone, 18);
  for (const im of [bandIM, spikeIM]) { im.frustumCulled = false; g.add(im); }
  for (let k = 0; k < 18; k++) { const s = new THREE.Object3D(), spin = new THREE.Object3D(); s.scale.setScalar(e.parts[k + 2].r / 0.8); segs.push({ s, spin }); }
  const _rb = new THREE.Matrix4().makeRotationY(Math.PI / 2), _m = new THREE.Matrix4(), _r = new THREE.Matrix4();
  const vsBody = new SplineBody(72, 16, M.fleshBig); g.add(vsBody.mesh);
  const vsLine = new SplineBody(72, 5, flowMat(0xff5a8a, 0.4), 0.93, 0.06); vsLine.mesh.userData.noOutline = true; g.add(vsLine.mesh);
  const flash = flashShell(0.9); head.add(flash); flash.position.x = -0.6;
  let dir = Math.PI, mouth = 0, glow = 0.5, flinch = 0, headZ = 0;
  return {
    obj: g, anim(b, t, a = 1, dt = 1 / 60, ctx = {}) {
      dir = dampAngle(dir, b.dir ?? Math.PI, 10, dt);
      const aimA = Math.atan2(ctx.lookY ?? 0, ctx.lookX ?? -1); let hz = dir - Math.PI;
      if (b.mouth > 0.25) hz += Math.atan2(Math.sin(aimA - dir), Math.cos(aimA - dir)) * Math.min(1, (b.mouth - 0.25) * 2) * 0.6;
      flinch = Math.max(flinch * Math.exp(-4.5 * dt), ctx.hit || 0); // ひるみ: 顎の奥の弱点を撃たれると目を細め、頭を振り上げる
      headZ = dampAngle(headZ, hz, 10, dt); head.rotation.z = headZ + 0.22 * flinch;
      for (const m of vEyes) m.scale.set(1 + 0.2 * flinch, 1 - 0.85 * flinch, 1);
      const c = b.t % 240, shiver = c > 132 && c < 150 ? Math.sin(t * 70) * 0.06 : 0;
      mouth = damp(mouth, b.mouth, 14, dt); jt.rotation.z = mouth * 0.5 + shiver; jb.rotation.z = -mouth * 0.5 - shiver;
      head.position.y = Math.sin(t * 2.1) * 0.08;
      glow = damp(glow, b.parts[0].active ? 2.8 + Math.sin(t * 18) * 0.8 : 0.5, 10, dt);
      coreM.color.setRGB(glow, 0.3 * glow, 0.7 * glow);
      // 胴の節: 補間した位置に置き、帯を前の節の方向へ向ける
      for (let k = 0; k < 18; k++) {
        const p = b.parts[k + 2], q = k ? b.parts[k + 1] : { ox: 0, oy: 0 };
        const x = lx(p, a), y = ly(p, a), qx = k ? lx(q, a) : 0, qy = k ? ly(q, a) : 0;
        const ang2 = Math.atan2(qy - y, qx - x), wave = Math.sin(t * 3.2 - k * 0.55) * 0.14 * Math.min(1, k / 3);
        segs[k].s.position.set(x - Math.sin(ang2) * wave, y + Math.cos(ang2) * wave, Math.cos(t * 2.4 - k * 0.5) * 0.25); segs[k].s.rotation.z = ang2;
        segs[k].spin.rotation.x = t * 1.5 + k * 0.4;
        segs[k].s.updateMatrix(); bandIM.setMatrixAt(k, _m.multiplyMatrices(segs[k].s.matrix, _rb)); spikeIM.setMatrixAt(k, _m.multiplyMatrices(segs[k].s.matrix, _r.makeRotationX(segs[k].spin.rotation.x)));
      }
      bandIM.instanceMatrix.needsUpdate = true; spikeIM.instanceMatrix.needsUpdate = true;
      // 頭から尾まで 1 本の流れる胴
      { const pts = [{ x: 0.6, y: head.position.y, z: 0, r: 0.72 }, ...segs.map((q, k) => ({ x: q.s.position.x, y: q.s.position.y, z: q.s.position.z, r: b.parts[k + 2].r * 0.9 }))]; vsBody.update(pts); vsLine.update(pts); }
      flash.userData.set(Math.max(ctx.hit || 0, ctx.rage || 0), (ctx.rage || 0) > (ctx.hit || 0) ? 1 : 0);
    },
  };
};
B.keelheart = (e) => {
  const M = materials(), g = new THREE.Group();
  const coreM = new THREE.MeshBasicMaterial({ color: 0xffb347, toneMapped: false });
  const core = mesh(geo('kh-c', () => new THREE.IcosahedronGeometry(1.2, 4)), coreM); g.add(core);
  const ringG = geo('kh-r', () => new THREE.TorusGeometry(1.6, 0.1, 10, 56));
  const ringEdge = geo('kh-re', () => new THREE.TorusGeometry(1.6, 0.022, 6, 64));
  // 自走 167: 回る輪 3 つと縁の光 3 本を InstancedMesh 2 つに（描画 9→3、輪郭線を含む）。縁の光は輪の行列 × (z 0.04・1.075 倍)
  const ringIM = new THREE.InstancedMesh(ringG, M.steel, 3), edgeIM = new THREE.InstancedMesh(ringEdge, glowMat(0xffb347, 1.5), 3); edgeIM.userData.noOutline = true;
  for (const im of [ringIM, edgeIM]) { im.frustumCulled = false; g.add(im); }
  const rings = [0, 1, 2].map((k) => { const r = new THREE.Object3D(); r.scale.setScalar(1 + k * 0.12); return r; });
  const _edgeL = new THREE.Matrix4().compose(new THREE.Vector3(0, 0, 0.04), new THREE.Quaternion(), new THREE.Vector3(1.075, 1.075, 1.075)), _em = new THREE.Matrix4();
  const syncRings = () => { rings.forEach((r, k) => { r.updateMatrix(); ringIM.setMatrixAt(k, r.matrix); edgeIM.setMatrixAt(k, _em.multiplyMatrices(r.matrix, _edgeL)); }); ringIM.instanceMatrix.needsUpdate = true; edgeIM.instanceMatrix.needsUpdate = true; };
  syncRings();
  const frame = mesh(geo('kh-f', () => new THREE.TorusGeometry(3.6, 0.35, 10, 56)), M.hull); frame.position.z = -1.2; g.add(frame);
  const plateG = geo('kh-p', () => { const x = new THREE.CylinderGeometry(2.25, 2.25, 1.3, 16, 1, true, -0.42, 0.84); x.rotateX(Math.PI / 2); return x; });
  const plate2G = geo('kh-p2', () => new THREE.BoxGeometry(0.45, 1.1, 1.0));
  const plateM = M.hull.clone(); plateM.side = THREE.DoubleSide;
  // 遮蔽板は「円弧の装甲」にした（以前の箱より、回る盾として読みやすい）
  const plates = e.parts.filter((p) => p.plate != null || p.plate2 != null).map((p) => { const m = mesh(p.plate != null ? plateG : plate2G, p.plate != null ? plateM : M.hull); m.userData.arc = p.plate != null; g.add(m); return { m, p }; });
  const flash = flashShell(1.3); g.add(flash);
  const muz = mesh(geo('kh-m', () => new THREE.SphereGeometry(0.5, 16, 12)), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd080).multiplyScalar(3), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  muz.position.set(-1.5, 0, 0.6); g.add(muz);
  let khHit = 0, kFlinch = 0;
  return {
    obj: g, anim(b, t, a = 1, dt = 1 / 60, ctx = {}) {
      const w = b.beamWarn > 0 ? 1 - b.beamWarn / 60 : 0; muz.material.opacity = w > 0 ? 0.4 + w * 0.6 : damp(muz.material.opacity, 0, 6, dt); muz.scale.setScalar(0.3 + w * 1.4 + Math.sin(t * 60) * 0.1 * w);
      muz.position.y = (b.beamY != null && w > 0) ? damp(muz.position.y, b.beamY - b.y, 12, dt) : damp(muz.position.y, 0, 4, dt);
      const pulse = 2.2 + Math.sin(t * 7) * 0.5 + (ctx.hit || 0) * 1.5;
      coreM.color.setRGB(pulse, 0.65 * pulse, 0.25 * pulse);
      const hp = b.hp / b.maxHp, guns = (b.guns || []).filter((q) => !q.dead).length;
      { const h = ctx.hit || 0; if (h > 0.6 && !khHit) { khHit = 1; for (const r of rings) r.userData.w = (r.userData.w || 0) * -0.6 - 1.5; } if (h < 0.3) khHit = 0; kFlinch = Math.max(kFlinch * Math.exp(-5 * dt), h); } // ひるみ: 弱点を撃たれると輪ががくんと逆に振れて止まりかけ、締まってから回り直す
      rings.forEach((r, k) => { const want = (0.6 + k * 0.3) * (1 + (1 - hp) * 1.5) * (guns ? 1.3 : 0.8); r.userData.w = damp(r.userData.w ?? want, want, 0.8, dt); r.rotation.x += r.userData.w * dt; r.rotation.y += r.userData.w * (0.65 - k * 0.4) * dt; r.scale.setScalar((1 + k * 0.12) * (1 - 0.07 * kFlinch)); });
      syncRings();
      if (ctx.emit) { if ((b.t % 180) < 2) { for (const sx of [-2.8, 2.8]) ctx.emit('steam', sx * 0.7, sx); } if (ctx.blocked && Math.random() < 0.6) ctx.emit('spark', -1.6 + Math.random() * 0.4, (Math.random() - 0.5) * 3); }
      for (const { m, p } of plates) {
        const x = lx(p, a), y = ly(p, a), ang = Math.atan2(y, x);
        if (m.userData.arc) { m.position.set(0, 0, 0.2); m.rotation.set(0, 0, ang + Math.PI / 2); }
        else { m.position.set(x, y, 0.2); m.rotation.z = ang; }
      }
      flash.userData.set(Math.max(ctx.hit || 0, ctx.rage || 0), (ctx.rage || 0) > (ctx.hit || 0) ? 1 : 0);
    },
  };
};
B.heart = (e) => {
  const M = materials(), g = new THREE.Group();
  const coreM = new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uOpen: { value: 0 }, uFlash: { value: 0 } }, toneMapped: false,
    vertexShader: 'uniform float uTime; uniform float uOpen; varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(normalMatrix*normal); vP = position; vec3 p = position + normal * (sin(position.y * 5.0 + uTime * 3.1) * sin(position.x * 4.0 - uTime * 2.3) * 0.06 * (0.6 + uOpen)); gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.); }',
    fragmentShader: 'uniform float uTime; uniform float uOpen; uniform float uFlash; varying vec3 vN; varying vec3 vP; void main(){ float f = pow(1.-abs(vN.z), 2.); float b = 0.5+0.5*sin(vP.x*6.+uTime*3.)*sin(vP.y*5.-uTime*2.); vec3 c = mix(vec3(0.5,0.2,1.2), vec3(1.8,0.9,2.4), b) * (0.6+uOpen*1.6) + f*vec3(0.4,1.2,1.0) + uFlash; gl_FragColor = vec4(c,1.); }',
  });
  const core = mesh(geo('hr-c', () => new THREE.IcosahedronGeometry(1.35, 4)), coreM); g.add(core);
  const shellG = geo('hr-s', () => new THREE.SphereGeometry(1.8, 32, 20, 0, Math.PI));
  const shellM = M.chitin.clone(); shellM.side = THREE.DoubleSide; shellM.onBeforeCompile = M.chitin.onBeforeCompile; shellM.customProgramCacheKey = M.chitin.customProgramCacheKey;
  const shell = mesh(shellG, shellM); shell.rotation.y = -Math.PI / 2; g.add(shell);
  const petalG = geo('hr-p2', () => { const b = bladeGeo(2.9, 1.15, 0.18); b.rotateZ(-Math.PI / 2); return b; });
  const hmid = geo('hr-mid', () => taperTube(new THREE.CatmullRomCurve3([V3(-1.35, 0, 0.22), V3(0, 0.05, 0.26), V3(1.4, 0, 0.2)]), 32, 5, 0.03, (t) => Math.pow(Math.sin(Math.PI * t), 0.5)));
  const petals = e.petals.map(() => { const pm = M.crystalIrid.clone(); pm.onBeforeCompile = M.crystalIrid.onBeforeCompile; pm.customProgramCacheKey = M.crystalIrid.customProgramCacheKey; const m = mesh(petalG, pm); const l = mesh(hmid, glowMat(0xe0a8ff, 1.6)); l.userData.noOutline = true; m.add(l); g.add(m); return { m, hit: 0, gone: 0 }; });
  const halo = mesh(geo('hr-h', () => new THREE.TorusGeometry(3.3, 0.04, 6, 96)), M.gViolet); g.add(halo);
  let open = 0, flinch = 0;
  return {
    obj: g, anim(b, t, a = 1, dt = 1 / 60, ctx = {}) {
      open = damp(open, b.open, 12, dt);
      flinch = Math.max(flinch * Math.exp(-4 * dt), ctx.hit || 0); // ひるみ: 芯を撃たれると縮み、花弁が閉じかけてから開き直す
      coreM.uniforms.uOpen.value = open; coreM.uniforms.uFlash.value = Math.max((ctx.hit || 0) * 0.8, (ctx.rage || 0) * 1.4);
      core.rotation.y = t * 0.5; core.rotation.x = t * 0.3;
      const pre = open > 0.6 && (b.t % 40) > 28 ? ((b.t % 40) - 28) / 12 : 0; core.scale.setScalar((1 + pre * 0.18 + Math.sin(t * 3) * 0.02) * (1 - 0.16 * flinch));
      const sp = b.parts[1]; shell.position.set(lx(sp, a) - 1.1, ly(sp, a), 0); shell.rotation.z = open * 1.2; shell.visible = !sp.off || open < 0.95;
      b.petals.forEach((p, k) => {
        const P = petals[k], m = P.m;
        if (p.flash > 0) { P.hit = 1; p.flash--; }
        P.hit = damp(P.hit, 0, 12, dt);
        // 割れた花弁はすぐ消さず、外へ回りながら縮む
        P.gone = p.gone ? Math.min(1, P.gone + dt * 3) : 0;
        m.visible = P.gone < 1;
        const x = lx(p, a), y = ly(p, a), out = (1 + P.gone * 0.8) * (1 + 0.05 * Math.sin(t * 2.2 - k * 0.9)) * (1 + (ctx.dying || 0) * 0.4) * (1 - 0.14 * flinch * (1 - P.gone)); /* ひるみ: 残った花弁が芯をかばうように閉じかける */
        m.position.set(x * out, y * out, 0); m.rotation.z = Math.atan2(y, x) + P.gone * 6 + Math.sin(t * 2.6 + k) * 0.08; const fx = 1 + Math.sin(t * 3.1 - k * 0.7) * 0.07; m.scale.set((1 - P.gone) * fx, (1 - P.gone) / fx, 1 - P.gone);
        m.material.emissive.setRGB(0.14 + P.hit * 0.86, 0.04 + P.hit * 0.96, 0.25 + P.hit * 0.75);
      });
      halo.rotation.z = -t * 0.2; halo.scale.setScalar(1 + Math.sin(t * 2) * 0.03);
    },
  };
};

export const ENEMY_BUILDERS = B;
// 敵を組み立てる。返り値の obj は「外側の入れ物」（位置・向き・被弾の弾み・出現と消滅の拡大縮小は world が入れ物にかける）
export function buildEnemy(e) {
  const f = B[e.type];
  const r = f ? f(e) : { obj: new THREE.Mesh(new THREE.SphereGeometry(e.r), materials().gRed), anim() {} };
  const holder = new THREE.Group(); holder.add(r.obj);
  addOutline(r.obj, e.boss ? 0.045 : Math.max(0.012, e.r * 0.035), e.boss || e.r >= 0.8 ? 1 : 2);
  let flash = null;
  if (!e.boss) { flash = flashShell(e.r * 1.05); holder.add(flash); }
  return { obj: holder, inner: r.obj, anim: r.anim, face: !!r.face, organic: !!r.organic, chains: r.chains || null, flash, boss: !!e.boss, legs: r.legs || null, body: r.body || null, ground: r.ground ?? null, servo: r.servo || null /* 測定用（tools/motion.mjs・tests） */ };
}
