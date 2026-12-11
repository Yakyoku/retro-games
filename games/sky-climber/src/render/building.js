// Sky Climber VR — 建物の 3D（正面の外壁・窓・配管・看板・安全区画・屋上）。
// 外壁は区画ごとに窓の穴を開けた面を 1 つのジオメトリにまとめ、窓まわりの部品は InstancedMesh（描画回数を少なく）。
// 窓の開閉は「上から下りるガラス戸」。閉まりきると窓の縁（保持点）がガラスの裏になる＝つかめない、が見て分かる。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FLOOR_H, COL_W, WIN, colX, edgeX } from '../core/stages.js';
import { makeWallTextures, makeTextTexture } from './textures.js';
import { makeInteriorMaterial } from './interior.js';
import { getGlowTexture } from './city.js';

const WIN_H = WIN.y1 - WIN.y0;
const REVEAL = 0.11; // 窓の奥行き（外壁の面から窓ガラスの面まで）

const THEME = {
  practice: { frame: 0xc9ccd0, sill: 0xd8d2c6, pipe: 0x6e7a82, trim: 0xe6e0d2 },
  day:      { frame: 0xdfe3e6, sill: 0xe8e1d2, pipe: 0x7c8a6e, trim: 0xf1eadb },
  dusk:     { frame: 0x2e2c2e, sill: 0xd9dade, pipe: 0x4a4a50, trim: 0xd3d5da },   // 228 回目: 窓台・帯を青みの白い石に（橙の光の下でも明るさでレンガと分かれる）
  night:    { frame: 0x2f3338, sill: 0x9aa0a6, pipe: 0x404850, trim: 0x7d848c },
  tower:    { frame: 0x3a424b, sill: 0xc9d1d8, pipe: 0x8f9aa5, trim: 0xb9c2cb, metalTrim: true },   // 227 回目: カーテンウォール（濃い窓枠・銀の方立てと帯）
};

function roundedRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
}
// 面取りした箱（窓台・庇・エアコンなど）
/* seg・curve は面取りと角の分割数。手のひらより小さい金具は 1・1 で十分（三角形 188 → 60） */
export function bevelBox(w, h, d, r = 0.01, seg = 2, curve = 3) {
  const g = new THREE.ExtrudeGeometry(roundedRect(w - 2 * r, h - 2 * r, Math.min(w, h) * 0.08), { depth: d - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: seg, curveSegments: curve });
  g.translate(0, 0, -(d - 2 * r) / 2); return g;
}
function place(g, x, y, z, rx = 0, ry = 0, rz = 0) { const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)); return g.clone().applyMatrix4(m); }
function setUVWorld(g, sx, sy) { const p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / sx; uv[i * 2 + 1] = p.getY(i) / sy; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; }

// 窓枠（外枠＋奥への見込み＋金具）のジオメトリ
function makeFrameGeo() {
  const ow = WIN.w + 0.16, oh = WIN_H + 0.16;
  const s = roundedRect(ow, oh, 0.035); s.holes.push(roundedRect(WIN.w, WIN_H, 0.02));
  const ring = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1, curveSegments: 2 });
  const parts = [ring];
  // 見込み（窓の内側の 4 面）
  const t = 0.02;
  parts.push(place(new THREE.BoxGeometry(WIN.w, t, REVEAL), 0, -WIN_H / 2 + t / 2, -REVEAL / 2));
  parts.push(place(new THREE.BoxGeometry(WIN.w, t, REVEAL), 0, WIN_H / 2 - t / 2, -REVEAL / 2));
  parts.push(place(new THREE.BoxGeometry(t, WIN_H, REVEAL), -WIN.w / 2 + t / 2, 0, -REVEAL / 2));
  parts.push(place(new THREE.BoxGeometry(t, WIN_H, REVEAL), WIN.w / 2 - t / 2, 0, -REVEAL / 2));
  // ガラス戸のレール（上下）と、固定金具（ねじ頭）
  parts.push(place(new THREE.BoxGeometry(WIN.w, 0.018, 0.025), 0, WIN_H / 2 - 0.03, -0.015));
  for (const [x, y] of [[-ow / 2 + 0.035, oh / 2 - 0.035], [ow / 2 - 0.035, oh / 2 - 0.035], [-ow / 2 + 0.035, -oh / 2 + 0.035], [ow / 2 - 0.035, -oh / 2 + 0.035]])
    parts.push(place(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 6), x, y, 0.047, Math.PI / 2));
  return mergeGeometries(parts.map((g) => g.toNonIndexed ? (g.index ? g.toNonIndexed() : g) : g).map((g) => { g.deleteAttribute('uv'); return g; }));
}
function makeSillGeo() {
  const parts = [bevelBox(WIN.w + 0.30, 0.065, 0.17, 0.012)];
  // 水切りの溝と下の持ち送り（金具）
  parts.push(place(new THREE.BoxGeometry(WIN.w + 0.26, 0.012, 0.02), 0, -0.037, 0.06));
  for (const x of [-WIN.w / 2, WIN.w / 2]) parts.push(place(bevelBox(0.05, 0.09, 0.12, 0.006, 1, 1), x, -0.07, -0.01));
  return mergeGeometries(parts.map((g) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n; }));
}
function makeHeadGeo() {
  const parts = [bevelBox(WIN.w + 0.26, 0.075, 0.13, 0.01)];
  parts.push(place(new THREE.BoxGeometry(WIN.w + 0.22, 0.01, 0.015), 0, -0.04, 0.05));
  return mergeGeometries(parts.map((g) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n; }));
}
// 上から下りるガラス戸（枠付き）
function makeSashGeo() {
  const parts = [];
  const t = 0.035;
  parts.push(place(new THREE.BoxGeometry(WIN.w - 0.02, t, 0.03), 0, -WIN_H / 2 + t / 2, 0));
  parts.push(place(new THREE.BoxGeometry(WIN.w - 0.02, t, 0.03), 0, WIN_H / 2 - t / 2, 0));
  parts.push(place(new THREE.BoxGeometry(t, WIN_H, 0.03), -WIN.w / 2 + t / 2 + 0.01, 0, 0));
  parts.push(place(new THREE.BoxGeometry(t, WIN_H, 0.03), WIN.w / 2 - t / 2 - 0.01, 0, 0));
  parts.push(place(new THREE.BoxGeometry(0.12, 0.025, 0.03), 0, -WIN_H / 2 + 0.06, 0.02)); // 取っ手
  return mergeGeometries(parts.map((g) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n; }));
}

export class BuildingView {
  constructor(b, { theme, quality, envMap }) {
    this.b = b; this.theme = theme; this.group = new THREE.Group(); this.group.name = 'building';
    const st = b.def, th = THEME[theme] || THEME.day, W = b.cols * COL_W, top = b.top;
    const texSize = quality.wallTex;
    const wt = makeWallTextures(theme, { size: texSize, colW: COL_W, floorH: FLOOR_H, win: WIN, seed: st.seed });
    for (const t of [wt.map, wt.normalMap, wt.roughnessMap]) t.anisotropy = quality.aniso;
    this.wallMat = new THREE.MeshStandardMaterial({ map: wt.map, normalMap: wt.normalMap, roughnessMap: wt.roughnessMap, roughness: 1, metalness: theme === 'tower' ? 0.5 : 0, normalScale: new THREE.Vector2(1.2, 1.2), envMap, envMapIntensity: theme === 'night' ? 0.9 : theme === 'tower' ? 1.3 : 0.5 });
    // 側面と背面: 同じ素材を建物の大きさに合わせてくり返す（引きのばさない）
    const sideMat = this.wallMat.clone(); sideMat.color = new THREE.Color(0.8, 0.8, 0.82);
    for (const k of ['map', 'normalMap', 'roughnessMap']) { const t = wt[k].clone(); t.needsUpdate = true; t.repeat.set(Math.max(1, Math.round(W / wt.repeatW)), top / wt.repeatH); sideMat[k] = t; }
    // 1. 正面の外壁: 区画（窓 1 列 × 1 階）ごとの面。窓のある区画は穴あき
    const blockAt = (c, f) => st.blocks.find((k) => c >= k.c0 && c <= k.c1 && f >= k.f0 && f <= k.f1);
    const faces = [];
    const bayPlain = new THREE.ShapeGeometry((() => { const s = new THREE.Shape(); s.moveTo(-COL_W / 2, 0); s.lineTo(COL_W / 2, 0); s.lineTo(COL_W / 2, FLOOR_H); s.lineTo(-COL_W / 2, FLOOR_H); return s; })());
    const bayHole = new THREE.ShapeGeometry((() => { const s = new THREE.Shape(); s.moveTo(-COL_W / 2, 0); s.lineTo(COL_W / 2, 0); s.lineTo(COL_W / 2, FLOOR_H); s.lineTo(-COL_W / 2, FLOOR_H);
      const h = new THREE.Path(); h.moveTo(-WIN.w / 2, WIN.y0); h.lineTo(-WIN.w / 2, WIN.y1); h.lineTo(WIN.w / 2, WIN.y1); h.lineTo(WIN.w / 2, WIN.y0); s.holes.push(h); return s; })());
    for (let f = 0; f < b.floors; f++) for (let c = 0; c < b.cols; c++) {
      const g = (blockAt(c, f) ? bayPlain : bayHole).clone(); g.translate(colX(st, c), f * FLOOR_H, 0); faces.push(g);
    }
    // 左右の端の柱（少し厚い）
    const front = setUVWorld(mergeGeometries(faces), wt.repeatW, wt.repeatH);
    front.translate(0, 0, 0); front.computeVertexNormals();
    const wall = new THREE.Mesh(front, this.wallMat); wall.receiveShadow = true; wall.name = 'facade'; this.group.add(wall);
    // 奥の箱（窓の奥を塞ぐ・側面と屋上の床）
    const core = new THREE.Mesh(new THREE.BoxGeometry(W, top, 12), [sideMat, sideMat, sideMat, sideMat, new THREE.MeshBasicMaterial({ visible: false }), sideMat]);   /* 前の面（z −0.13）は外壁に隠れて窓からしか見えず、窓の中に立つ住人（z −0.16〜−0.2）の首や肩を隠していたので描かない（189 回目） */ core.position.set(0, top / 2, -6 - REVEAL - 0.02); core.receiveShadow = true; this.group.add(core);
    // 2. 蛇腹（階ごとの帯）と、列の境目の付け柱
    const bands = [], pil = [];
    const bandProfile = new THREE.Shape(); bandProfile.moveTo(0, 0); bandProfile.lineTo(0.09, 0); bandProfile.lineTo(0.11, 0.03); bandProfile.lineTo(0.11, 0.09); bandProfile.lineTo(0.07, 0.13); bandProfile.lineTo(0, 0.13);
    const bandGeo = new THREE.ExtrudeGeometry(bandProfile, { depth: W + 0.2, bevelEnabled: false, steps: 1 });
    bandGeo.rotateY(-Math.PI / 2); bandGeo.translate((W + 0.2) / 2, 0, 0);   /* 帯は壁から前へ 0.11m 出す（以前は +90° 回していて帯が壁の中へ伸び、外からは壁と同じ面の色の帯にしか見えず、階の帯の保持点に指をかける縁がなかった＝176 回目の光線の計測） */ bandGeo.deleteAttribute('uv');
    for (let f = 1; f < b.floors; f++) bands.push(place(bandGeo, 0, f * FLOOR_H - 0.08, 0, 0, 0, 0));
    for (let bi = 0; bi <= b.cols; bi++) pil.push(place(bevelBox(0.16, top, 0.05, 0.01), edgeX(st, bi), top / 2, 0.025));
    const trimMat = new THREE.MeshStandardMaterial({ color: th.trim, roughness: th.metalTrim ? 0.62 : 0.75, metalness: th.metalTrim ? 0.4 : 0, /* 288 回目: 粗さ 0.4 では太陽の映り込みで帯の端が白く光る線になり、ビルの外へはみ出して見えた（初見 2 人） */ envMap, envMapIntensity: th.metalTrim ? 0.7 : 0.4 });
    const bandMesh = new THREE.Mesh(mergeGeometries([...bands, ...pil.map((g) => { g.deleteAttribute('uv'); return g; })]), trimMat); bandMesh.castShadow = true; bandMesh.receiveShadow = true; this.group.add(bandMesh);
    // 3. 窓（InstancedMesh）
    const wins = b.windows, n = wins.length;
    const frameMat = new THREE.MeshStandardMaterial({ color: th.frame, metalness: 0.15, roughness: 0.45, envMap, envMapIntensity: 0.5 });   /* 226 回目: 塗装した窓枠（もとは金属 0.75・roughness 0.32・映り込み 1.0 で、窓の内側の見込みの面が横の明るい空を映し、にじみで白い管のように光っていた） */
    const sillMat = new THREE.MeshStandardMaterial({ color: th.sill, metalness: 0.05, roughness: 0.6, envMap, envMapIntensity: 0.4 });
    const mk = (geo, mat, shadow) => { const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = shadow; m.receiveShadow = true; this.group.add(m); return m; };
    this.frames = mk(makeFrameGeo(), frameMat, true);
    this.sills = mk(makeSillGeo(), sillMat, true);
    this.heads = mk(makeHeadGeo(), sillMat, true);
    this.interiorMat = makeInteriorMaterial({ winW: WIN.w, winH: WIN_H, sillH: WIN.y0, theme });
    const quad = new THREE.PlaneGeometry(WIN.w, WIN_H);
    const room = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const w = wins[i]; room.set([Math.round(w.room * 1023) / 1023, theme === 'night' ? (w.lit ? 1 : 0) : theme === 'dusk' ? (w.lit && w.room > 0.4 ? 1 : 0) : (w.lit && w.room > 0.8 ? 1 : 0), w.curtain / 3, w.style / 5], i * 4); }
    quad.setAttribute('aRoom', new THREE.InstancedBufferAttribute(room, 4));
    this.rooms = new THREE.InstancedMesh(quad, this.interiorMat, n); this.group.add(this.rooms);
    // 固定のガラス（開いている窓は上半分に引き上げた戸が重なる）と、動くガラス戸
    // ガラス戸: 空を強く映し、雨だれ・ほこりの筋がうっすら付く（項目 10）
    const dirt = makeTextTexture((ctx, cw, ch) => { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cw, ch); for (let i = 0; i < 70; i++) { const x = Math.random() * cw, l = ch * (0.2 + Math.random() * 0.8); const g = ctx.createLinearGradient(0, 0, 0, l); g.addColorStop(0, 'rgba(120,130,140,0)'); g.addColorStop(1, `rgba(120,130,140,${0.05 + Math.random() * 0.12})`); ctx.fillStyle = g; ctx.fillRect(x, 0, 1 + Math.random() * 3, l); }
      for (let i = 0; i < (theme === 'night' ? 160 : 0); i++) { ctx.fillStyle = 'rgba(200,220,255,0.35)'; ctx.beginPath(); ctx.ellipse(Math.random() * cw, Math.random() * ch, 1.5, 2.5 + Math.random() * 3, 0, 0, 7); ctx.fill(); } }, 256, 256).tex;
    this.glassMat = new THREE.MeshPhysicalMaterial({ color: 0xb4cfe2, map: dirt, metalness: 0.45, roughness: 0.03, transparent: true, opacity: theme === 'night' ? 0.3 : 0.4, envMap, envMapIntensity: 2.2, clearcoat: 1, depthWrite: false });
    this.sashGlass = new THREE.InstancedMesh(new THREE.PlaneGeometry(WIN.w - 0.06, WIN_H - 0.06), this.glassMat, n); this.sashGlass.renderOrder = 2; this.group.add(this.sashGlass);
    this.sashes = mk(makeSashGeo(), frameMat, false);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < n; i++) {
      const w = wins[i], cy = w.y + WIN.y0 + WIN_H / 2;
      this.frames.setMatrixAt(i, m4.compose(new THREE.Vector3(w.x, cy, 0), q, one));
      this.sills.setMatrixAt(i, m4.compose(new THREE.Vector3(w.x, w.y + WIN.y0 - 0.03, 0.06), q, one));
      this.heads.setMatrixAt(i, m4.compose(new THREE.Vector3(w.x, w.y + WIN.y1 + 0.1, 0.045), q, one));
      this.rooms.setMatrixAt(i, m4.compose(new THREE.Vector3(w.x, cy, -REVEAL), q, one));
    }
    /* 298 回目: 光が均一で、窓台・庇の下の陰が弱くモデルが浮いて見えた（初見 2 人の共通の中）→ 窓台のすぐ下の壁に、上が濃く下へ消える柔らかい陰の帯を置く
       （影の地図の解像度では出ない数 cm〜20cm の接地の陰。1 回の描画で全部の窓に出す） */
    { const ao = makeTextTexture((ctx, cw, ch) => { const g = ctx.createLinearGradient(0, 0, 0, ch); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.35, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
        ctx.globalCompositeOperation = 'destination-in'; const h = ctx.createLinearGradient(0, 0, cw, 0); h.addColorStop(0, 'rgba(0,0,0,0)'); h.addColorStop(0.08, 'rgba(0,0,0,1)'); h.addColorStop(0.92, 'rgba(0,0,0,1)'); h.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = h; ctx.fillRect(0, 0, cw, ch); }, 64, 64).tex;
      const am = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: ao, transparent: true, opacity: theme === 'night' ? 0.3 : 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      const aoI = new THREE.InstancedMesh(new THREE.PlaneGeometry(WIN.w + 0.34, 0.22), am, n); aoI.renderOrder = 1;
      for (let i = 0; i < n; i++) { const w = wins[i]; aoI.setMatrixAt(i, m4.compose(new THREE.Vector3(w.x, w.y + WIN.y0 - 0.07 - 0.11, 0.004), q, one)); }
      this.group.add(aoI); }
    this.sashState = new Float32Array(n).fill(-1);
    this.updateSashes(() => 0, true);
    // 4. 配管（雨どい）と留め金
    const pipes = [], clamps = [];
    for (const pb of st.pipes) {
      const x = edgeX(st, pb) + (pb === 0 ? 0.32 : pb === b.cols ? -0.32 : 0);
      const g = new THREE.CylinderGeometry(0.045, 0.045, top - 0.4, 12, 1); g.translate(x, (top - 0.4) / 2 + 0.2, 0.12); pipes.push(g);
      for (let y = 0.95; y < top - 0.2; y += 0.62) { clamps.push(place(new THREE.TorusGeometry(0.052, 0.012, 5, 10), x, y, 0.12, Math.PI / 2)); clamps.push(place(new THREE.BoxGeometry(0.03, 0.03, 0.12), x, y, 0.06)); }
      for (let y = FLOOR_H; y < top; y += FLOOR_H * 2) pipes.push(place(new THREE.CylinderGeometry(0.052, 0.052, 0.06, 12), x, y, 0.12)); // 継手
    }
    if (pipes.length) {
      const pipeMat = new THREE.MeshStandardMaterial({ color: th.pipe, metalness: 0.45, roughness: 0.62,  /* 271 回目: 太陽の映り込みが細い管で強い点になり、にじみで白い輪が出ていた → 少し粗く */ envMap, envMapIntensity: 0.8 });
      const pm = new THREE.Mesh(mergeGeometries([...pipes, ...clamps].map((g) => { const k = g.index ? g.toNonIndexed() : g; k.deleteAttribute('uv'); return k; })), pipeMat);
      pm.castShadow = true; pm.receiveShadow = true; this.group.add(pm);
    }
    // 5. エアコンの室外機・植木（窓台の上）
    const acs = [], plants = [];
    for (const w of wins) {
      if (w.ac && theme !== 'tower') { acs.push(place(bevelBox(0.62, 0.42, 0.26, 0.02), w.x + 0.55, w.y + 0.3, 0.16));
        /* 334 回目: 室外機が「ただの箱」に見えた（rv8 の 2 人の低）→ 下の L 字の金具 2 本・天板のふち・壁へ入る配管を足す（同じ材質に結合） */
        for (const sx of [-0.22, 0.22]) acs.push(place(new THREE.BoxGeometry(0.035, 0.03, 0.3), w.x + 0.55 + sx, w.y + 0.075, 0.15), place(new THREE.BoxGeometry(0.035, 0.18, 0.03), w.x + 0.55 + sx, w.y + 0.0, 0.02));
        acs.push(place(new THREE.BoxGeometry(0.66, 0.025, 0.29), w.x + 0.55, w.y + 0.52, 0.16), place(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 8), w.x + 0.88, w.y + 0.36, 0.06)); }
      if (w.plant && theme !== 'tower') plants.push(w);   /* 229 回目: 超高層ビル（事務所）には室外機・植木鉢を置かない（4 棟で同じ並びに見えていた） */
    }
    if (acs.length) {
      const acTex = makeTextTexture((ctx, cw, ch) => { ctx.fillStyle = '#d9d9d4'; ctx.fillRect(0, 0, cw, ch); ctx.fillStyle = '#9a9c98'; for (let i = 0; i < 18; i++) ctx.fillRect(cw * 0.08, ch * (0.1 + i * 0.045), cw * 0.55, ch * 0.02);
        ctx.strokeStyle = '#7a7c78'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(cw * 0.36, ch * 0.5, ch * 0.33, 0, 6.3); ctx.stroke(); }, 256, 256).tex;
      const acGeo = mergeGeometries(acs.map((g) => { const k = g.index ? g.toNonIndexed() : g; return k; }));
      setUVWorld(acGeo, 0.62, 0.42);
      const acm = new THREE.Mesh(acGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, map: acTex, roughness: 0.6, metalness: 0.2, envMap, envMapIntensity: 0.5 }));
      acm.castShadow = true; acm.receiveShadow = true; this.group.add(acm);
    }
    if (plants.length) {
      const potG = mergeGeometries([new THREE.CylinderGeometry(0.09, 0.07, 0.15, 14), new THREE.CylinderGeometry(0.1, 0.1, 0.025, 14).translate(0, 0.075, 0)]);
      /* 334 回目: 植木が「緑の多面体 1 個」に見えた（rv8 の 2 人の低）→ 大小 7 つの葉のかたまりを重ね、明るさの違う緑を頂点色で塗る（描画回数は同じ） */
      const leafG = (() => { const parts = []; const rnd = (k) => { const x = Math.sin(k * 91.7) * 43758.5; return x - Math.floor(x); };
        for (let k = 0; k < 7; k++) { const r = 0.055 + rnd(k) * 0.04, a = k * 2.4, d = k ? 0.06 + rnd(k + 9) * 0.03 : 0; const g = new THREE.IcosahedronGeometry(r, 1).toNonIndexed();
          g.translate(Math.cos(a) * d, (k ? -0.02 + rnd(k + 3) * 0.08 : 0.05), Math.sin(a) * d * 0.7); const c = new THREE.Color().setHSL(0.27 + rnd(k + 5) * 0.06, 0.45, 0.24 + rnd(k + 7) * 0.12);
          const col = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < col.length; i += 3) { col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.deleteAttribute('uv'); parts.push(g); }
        return mergeGeometries(parts); })();
      const pots = new THREE.InstancedMesh(potG, new THREE.MeshStandardMaterial({ color: 0xb5562e, roughness: 0.8 }), plants.length);
      const leaves = new THREE.InstancedMesh(leafG, new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.85 }), plants.length);
      plants.forEach((w, i) => { pots.setMatrixAt(i, m4.compose(new THREE.Vector3(w.x - 0.32, w.y + WIN.y0 + 0.08, 0.1), q, one)); leaves.setMatrixAt(i, m4.compose(new THREE.Vector3(w.x - 0.32, w.y + WIN.y0 + 0.21, 0.1), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 1.7), new THREE.Vector3(1, 1.15, 1))); });
      pots.castShadow = leaves.castShadow = true; this.group.add(pots, leaves);
    }
    // 6. 看板・ネオン・ガラスの壁
    for (const blk of st.blocks) this.group.add(this.makeBlock(blk, st, envMap, theme));
    // 7. 安全区画（バルコニー）
    for (const l of b.ledges) this.group.add(this.makeLedge(l, envMap, th));
    // 8. 屋上
    this.group.add(this.makeRoof(b, envMap, th));
    // 9. 地上の入口
    this.group.add(this.makeLobby(b, envMap));
    // 10. 装飾（非常階段・袖看板・軒飾り・屋上の柵と看板・ヘリポート灯・窓あかりの照り返し）
    this.addDecor(b, th, envMap, theme);
  }
  // 窓の開閉（0=開・1=閉）。変化した窓だけ行列を書き換える
  updateSashes(closeOf, force = false) {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    let dirty = false;
    for (let i = 0; i < this.b.windows.length; i++) {
      const c = closeOf(i); if (!force && Math.abs(c - this.sashState[i]) < 1e-3) continue;
      this.sashState[i] = c; dirty = true;
      const w = this.b.windows[i], cy = w.y + WIN.y0 + WIN_H / 2;
      // 開いているときは上の戸袋へ引き上げ（窓の上端の内側に隠れる）、閉じると下りてくる
      const y = cy + (1 - c) * (WIN_H - 0.08);
      const z = 0.045; // 窓枠の前面（保持点をふさぐ）
      const s = new THREE.Vector3(1, 1, 1);
      if (c < 0.02) { s.set(0.0001, 0.0001, 0.0001); }
      this.sashes.setMatrixAt(i, m4.compose(new THREE.Vector3(w.x, y, z), q, s));
      this.sashGlass.setMatrixAt(i, m4.compose(new THREE.Vector3(w.x, y, z), q, s));
    }
    if (dirty) { this.sashes.instanceMatrix.needsUpdate = true; this.sashGlass.instanceMatrix.needsUpdate = true; }
  }
  makeBlock(blk, st, envMap, theme) {
    const g = new THREE.Group();
    const x0 = colX(st, blk.c0) - COL_W / 2, x1 = colX(st, blk.c1) + COL_W / 2, y0 = blk.f0 * FLOOR_H, y1 = (blk.f1 + 1) * FLOOR_H;
    const w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    /* 341 回目: 3 階分の大看板（幅 5m・高さ 7.8m）は、登っている最中のカメラには一部しか入らず、「高い所へ…」「SKY CLIMBER C…」と文字が切れたまま画面の半分をふさいだ（rv9 の 2 人の中）→
       見た目だけ、下の 1 階分の横長の看板と、上の 2 階分の看板に分ける（それぞれが一度に画面へ収まる大きさ。保持点になる縁の位置は遊びの側で決まっていて変わらない） */
    if (blk.kind === 'billboard' && blk.f1 - blk.f0 >= 2) { g.add(this.makeBlock({ ...blk, f1: blk.f0 }, st, envMap, theme), this.makeBlock({ ...blk, f0: blk.f0 + 1 }, st, envMap, theme)); return g; }
    if (blk.kind === 'billboard') {
      // 架空の広告（実在の会社・商品は使わない）
      const ads = [['ソラミルク', 'まいにち、空まで元気。', '#e8f4ff', '#1d5fa8'], ['スカイ堂のどら焼き', 'ふんわり三代目', '#fff1d6', '#a8461d'], ['NICONICO TAXI', '高い所へもすぐ参上', '#ffe36b', '#222']];
      const ad = ads[(blk.c0 + blk.f0) % ads.length];
      const tex = makeTextTexture((ctx, cw, ch) => {
        const grd = ctx.createLinearGradient(0, 0, 0, ch); grd.addColorStop(0, ad[2]); grd.addColorStop(1, '#f1ece2'); ctx.fillStyle = grd; ctx.fillRect(0, 0, cw, ch);
        /* 文字は看板の幅に収める（以前は高さだけで大きさを決めていて、縦長の看板では左右が切れていた）。縦長のときは題を 2 行に分け、上に絵柄を入れる */
        const rr = (x, y, w2, h2, r2) => { if (ctx.roundRect) ctx.roundRect(x, y, w2, h2, r2); else ctx.rect(x, y, w2, h2); };   /* 古い Safari には roundRect が無い */
        const FONT = '"Hiragino Sans","Noto Sans JP",sans-serif', tall = cw / ch < 1.15; ctx.textAlign = 'center'; ctx.fillStyle = ad[3];
        const fit = (txt, px, wt, y) => { ctx.font = `${wt} ${Math.round(px)}px ${FONT}`; const m = ctx.measureText(txt).width, lim = cw * 0.84; if (m > lim) { px *= lim / m; ctx.font = `${wt} ${Math.round(px)}px ${FONT}`; } ctx.fillText(txt, cw / 2, y); return px; };
        if (tall) {
          const t = ad[0], k = t.indexOf(' ') > 0 ? t.indexOf(' ') : t.indexOf('の') > 0 ? t.indexOf('の') + 1 : t.length > 5 ? Math.ceil(t.length / 2) : 0;
          const lines = k ? [t.slice(0, k).trim(), t.slice(k).trim()] : [t]; let y = ch * (k ? 0.43 : 0.5);
          for (const ln of lines) { const px = fit(ln, ch * 0.13, 900, y); y += px * 1.18; }
          fit(ad[1], ch * 0.06, 700, ch * 0.72);
          /* 絵柄: 牛乳びん／どら焼き／タクシー（図形だけで描く） */
          const ix = cw / 2, iy = ch * 0.2, u = Math.min(cw * 0.2, ch * 0.09), kind = ads.indexOf(ad); ctx.save(); ctx.translate(ix, iy); ctx.lineJoin = 'round';
          ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.arc(0, 0, u * 1.45, 0, Math.PI * 2); ctx.fill();
          if (kind === 0) { ctx.fillStyle = '#fff'; ctx.strokeStyle = ad[3]; ctx.lineWidth = u * 0.1; ctx.beginPath(); ctx.moveTo(-u * 0.22, -u * 0.95); ctx.lineTo(u * 0.22, -u * 0.95); ctx.lineTo(u * 0.22, -u * 0.55); ctx.lineTo(u * 0.5, -u * 0.15); ctx.lineTo(u * 0.5, u * 0.95); ctx.lineTo(-u * 0.5, u * 0.95); ctx.lineTo(-u * 0.5, -u * 0.15); ctx.lineTo(-u * 0.22, -u * 0.55); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = ad[3]; ctx.fillRect(-u * 0.27, -u * 1.08, u * 0.54, u * 0.18); ctx.fillStyle = '#7fc4ff'; ctx.fillRect(-u * 0.45, u * 0.1, u * 0.9, u * 0.45); }
          else if (kind === 1) { for (const [dy, c] of [[u * 0.2, '#8a4a1c'], [-u * 0.12, '#b8692a']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(0, dy, u * 1.0, u * 0.42, 0, 0, Math.PI * 2); ctx.fill(); } ctx.fillStyle = '#4a2410'; ctx.fillRect(-u * 0.9, u * 0.0, u * 1.8, u * 0.14); ctx.fillStyle = 'rgba(255,230,180,0.5)'; ctx.beginPath(); ctx.ellipse(-u * 0.25, -u * 0.22, u * 0.45, u * 0.12, -0.15, 0, Math.PI * 2); ctx.fill(); }
          else { ctx.fillStyle = '#222'; ctx.beginPath(); rr(-u * 1.05, -u * 0.1, u * 2.1, u * 0.6, u * 0.15); ctx.fill(); ctx.beginPath(); rr(-u * 0.6, -u * 0.55, u * 1.2, u * 0.55, u * 0.15); ctx.fill(); ctx.fillStyle = '#bfe6ff'; ctx.fillRect(-u * 0.48, -u * 0.44, u * 0.42, u * 0.3); ctx.fillRect(u * 0.06, -u * 0.44, u * 0.42, u * 0.3); ctx.fillStyle = '#ffe36b'; ctx.fillRect(-u * 0.18, -u * 0.74, u * 0.36, u * 0.18); ctx.fillStyle = '#444'; for (const wx of [-u * 0.6, u * 0.6]) { ctx.beginPath(); ctx.arc(wx, u * 0.52, u * 0.24, 0, Math.PI * 2); ctx.fill(); } }
          ctx.restore(); ctx.fillStyle = ad[3];
        } else { fit(ad[0], ch * 0.2, 900, ch * 0.45); fit(ad[1], ch * 0.1, 700, ch * 0.68); }
        ctx.strokeStyle = ad[3]; ctx.lineWidth = ch * 0.02; ctx.strokeRect(ch * 0.04, ch * 0.04, cw - ch * 0.08, ch - ch * 0.08);
        /* 貼り合わせた板の継ぎ目・下の帯・雨だれ（のっぺりした一枚板に見えないように） */
        ctx.fillStyle = ad[3]; ctx.globalAlpha = 0.9; ctx.fillRect(ch * 0.04, ch * 0.8, cw - ch * 0.08, ch * 0.1); ctx.globalAlpha = 1;
        ctx.fillStyle = ad[2]; fit('★ SKY CLIMBER CITY ★', ch * 0.06, 700, ch * 0.872);
        const np = Math.max(2, Math.round(cw / ch * 2.5)); ctx.strokeStyle = 'rgba(40,40,50,0.22)'; ctx.lineWidth = Math.max(1, ch * 0.004);
        for (let i = 1; i < np; i++) { const x = cw * i / np; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, ch); ctx.stroke(); }
        ctx.beginPath(); ctx.moveTo(0, ch * 0.5); ctx.lineTo(cw, ch * 0.5); ctx.stroke();
        for (let i = 0; i < 26; i++) { const x = (i * 0.618034 % 1) * cw, l = ch * (0.08 + (i * 0.37 % 1) * 0.3), gr = ctx.createLinearGradient(0, 0, 0, l); gr.addColorStop(0, 'rgba(60,50,40,0.16)'); gr.addColorStop(1, 'rgba(60,50,40,0)'); ctx.fillStyle = gr; ctx.fillRect(x, 0, ch * 0.012, l); }
      }, 1024, Math.round(1024 * h / w)).tex;
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, h - 0.3), new THREE.MeshStandardMaterial({ map: tex, color: 0xcfcfcf, roughness: 0.62, metalness: 0, envMap, envMapIntensity: 0.3 }));
      panel.position.set(cx, cy, 0.10); panel.receiveShadow = true; g.add(panel);
      // 鉄の枠（縁は中継の保持点）
      const fm = new THREE.MeshStandardMaterial({ color: 0x5a6068, metalness: 0.8, roughness: 0.4, envMap });
      for (const [px, py, pw, ph] of [[cx, y0 + 0.08, w, 0.12], [cx, y1 - 0.08, w, 0.12], [x0 + 0.08, cy, 0.12, h], [x1 - 0.08, cy, 0.12, h]]) { const m = new THREE.Mesh(bevelBox(pw, ph, 0.12, 0.01), fm); m.position.set(px, py, 0.1); m.castShadow = true; g.add(m); }
      for (let y = y0 + 0.4; y < y1; y += 0.62) for (const px of [x0 + 0.12, x1 - 0.12]) { const m = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.012, 6, 12), fm); m.position.set(px, y, 0.18); g.add(m); }
      /* 300 回目: 大看板が「ただの平面の板」に見えた（初見）→ 下の縁から前へ張り出す投光器（腕と灯具。下から近づくときに見える）を並べ、夕方・夜は看板を照らされた明るさにする */
      { const nl = Math.max(2, Math.round(w / 2.4)), dark = theme === 'night' || theme === 'dusk', parts = [];
        for (let i = 0; i < nl; i++) { const lx = x0 + w * (i + 0.5) / nl;
          parts.push(place(new THREE.BoxGeometry(0.05, 0.05, 0.6), lx, y0 - 0.02, 0.42)); parts.push(place(new THREE.BoxGeometry(0.05, 0.22, 0.05), lx, y0 + 0.08, 0.14));
          parts.push(place(new THREE.BoxGeometry(0.34, 0.12, 0.2), lx, y0 - 0.06, 0.74, -0.6)); }   /* 灯具は看板の方（上・奥）へ向ける */
        const lm = new THREE.Mesh(mergeGeometries(parts.map((q) => { const k = q.index ? q.toNonIndexed() : q; k.deleteAttribute("uv"); return k; })), fm); g.add(lm);
        /* 足し算の光の板では黒い文字まで灰色に浮き、看板が白っぽく濁った → 看板の絵そのものを自分で少し光らせる（明暗の差を保つ） */
        if (dark) { panel.material.emissive.set(0xffffff); panel.material.emissiveMap = tex; panel.material.emissiveIntensity = theme === 'night' ? 0.45 : 0.22; } }
    } else if (blk.kind === 'neon') {
      // 縦長のネオン看板（架空のホテル名）。文字は発光、点滅は描画側で
      const tex = makeTextTexture((ctx, cw, ch) => {
        ctx.fillStyle = '#0a0a12'; ctx.fillRect(0, 0, cw, ch);
        const chars = ['ホ', 'テ', 'ル', '★', '夜', '空'];
        ctx.textAlign = 'center'; ctx.font = `900 ${Math.round(cw * 0.62)}px "Hiragino Sans","Noto Sans JP",sans-serif`;
        chars.forEach((c, i) => { const y = ch * (i + 0.72) / chars.length; ctx.shadowColor = i % 2 ? '#ff3fa4' : '#3fe0ff'; ctx.shadowBlur = cw * 0.12; ctx.fillStyle = i % 2 ? '#ffb3dc' : '#b8f5ff'; ctx.fillText(c, cw / 2, y); });
      }, 256, 256 * 6).tex;
      /* 279 回目: 看板は高さ 約 39m あり、6 文字を全体に伸ばすと 1 文字 6.5m・文字の間が何 m も真っ暗で、近くでは「真っ黒な隙間・のっぺりした板」に見えた → 1 文字 約 1.25m でくり返す */
      tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(1, Math.max(1, Math.round((h - 0.6) / (6 * 1.25))));
      const mat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 2.2, roughness: 0.4 });
      /* 277 回目: 押し出しの面の UV はメートルのままで（中心が 0）、文字の絵は板の右上 1/4 にしか貼られず、残りは黒い端の色が伸びて「模様も光もない大きな板」に見えていた（初見 2 人）→ 板の大きさで 0〜1 に */
      const ng = bevelBox(w - 0.4, h - 0.6, 0.22, 0.03); { const pp = ng.attributes.position, uv = ng.attributes.uv, nw = w - 0.4, nh = h - 0.6; for (let i = 0; i < pp.count; i++) uv.setXY(i, pp.getX(i) / nw + 0.5, pp.getY(i) / nh + 0.5); uv.needsUpdate = true; }
      const p = new THREE.Mesh(ng, mat); p.position.set(cx, cy, 0.14); g.add(p);
      this.neonMat = mat;
    } else if (blk.kind === 'glass') {
      // ガラスのカーテンウォール（保持点なし。縁で回り込む）
      const gm = new THREE.MeshStandardMaterial({ color: 0x5d7f9c, metalness: 0.9, roughness: 0.15, envMap, envMapIntensity: 1.5 });   /* 271 回目: 粗さ 0.06 では太陽が小さく強い点で映り、光のにじみで画面の 1/4 が白く飛んでいた → 0.15 で映り込みを広く弱く */
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), gm); p.position.set(cx, cy, 0.02); g.add(p);
      const mm = new THREE.MeshStandardMaterial({ color: 0x9aa6b2, metalness: 0.85, roughness: 0.3, envMap });
      const bars = [];
      for (let x = x0; x <= x1 + 1e-6; x += COL_W / 2) bars.push(place(new THREE.BoxGeometry(0.05, h, 0.08), x, cy, 0.05));
      for (let y = y0; y <= y1 + 1e-6; y += FLOOR_H / 2) bars.push(place(new THREE.BoxGeometry(w, 0.05, 0.08), cx, y, 0.05));
      for (let y = y0 + 0.4; y < y1; y += 0.62) for (const px of [x0 + 0.12, x1 - 0.12]) bars.push(place(new THREE.BoxGeometry(0.06, 0.06, 0.16), px, y, 0.1));
      const mesh = new THREE.Mesh(mergeGeometries(bars), mm); mesh.castShadow = true; g.add(mesh);
    }
    return g;
  }
  makeLedge(l, envMap, th) {
    const g = new THREE.Group();
    const slab = new THREE.Mesh(bevelBox(1.9, 0.16, 0.9, 0.02), new THREE.MeshStandardMaterial({ color: th.sill, roughness: 0.7, envMap, envMapIntensity: 0.3 }));
    slab.position.set(l.x, l.y - 0.08, 0.45); slab.castShadow = slab.receiveShadow = true; g.add(slab);
    (this.ledgeSlabs ||= []).push({ mesh: slab, l, k: 1 });
    const rm = new THREE.MeshStandardMaterial({ color: 0x6d757d, metalness: 0.8, roughness: 0.35, envMap });
    /* 手すり（221 回目）: 高さ 0.72m の上の棒と両端の柱・横の棒だけにし、前の縦の格子はなくした。主人公は床板の縁 → 手すりの上をつかんで外側から乗り越えるので、
       格子があると脚と体が通り抜けて見える。上の棒は手がかり（壁から 0.85m） */
    const parts = [place(new THREE.CylinderGeometry(0.025, 0.025, 1.9, 10), l.x, l.y + 0.72, 0.86, 0, 0, Math.PI / 2)];
    for (const s of [-1, 1]) { parts.push(place(new THREE.CylinderGeometry(0.02, 0.02, 0.84, 8), l.x + s * 0.93, l.y + 0.72, 0.44, Math.PI / 2)); parts.push(place(new THREE.CylinderGeometry(0.018, 0.018, 0.72, 8), l.x + s * 0.93, l.y + 0.36, 0.86)); }
    const rail = new THREE.Mesh(mergeGeometries(parts), rm); rail.castShadow = true; g.add(rail);
    // 「安全区画」の旗
    const flag = makeTextTexture((ctx, w, h) => { ctx.fillStyle = '#2fbf71'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#fff'; ctx.font = `900 ${h * 0.42}px "Hiragino Sans","Noto Sans JP",sans-serif`; ctx.textAlign = 'center'; ctx.fillText('ひとやすみ', w / 2, h * 0.62); }, 256, 96).tex;
    /* 290 回目: 床の真下の中央 1 枚では、下から近づく主人公の頭がちょうど札に重なって読めなかった（初見 2 人） → 小さめの 2 枚に分けて床板の両端の下へ（頭・胴の幅から外す） */
    const fm = new THREE.MeshStandardMaterial({ map: flag, roughness: 0.8, side: THREE.DoubleSide }), fgeo = new THREE.PlaneGeometry(0.48, 0.18);
    const fps = []; for (const s of [-1, 1]) { const fp = new THREE.Mesh(fgeo, fm); fp.position.set(l.x + s * 0.55, l.y - 0.26, 0.05); g.add(fp); fps.push(fp); } const ls = this.ledgeSlabs[this.ledgeSlabs.length - 1]; if (ls && ls.l === l) ls.flags = fps; /* 旗は床の下の壁に貼る。手すりの高さや床の前に下げると、休んでいる主人公や下から近づく主人公を隠してしまう（壁ぎわなら主人公が必ず手前に来る） */
    return g;
  }
  makeRoof(b, envMap, th) {
    const g = new THREE.Group(), W = b.cols * COL_W, top = b.top;
    const cm = new THREE.MeshStandardMaterial({ color: th.trim, roughness: 0.6, envMap, envMapIntensity: 0.4 });
    const coping = new THREE.Mesh(bevelBox(W + 0.3, 0.14, 0.42, 0.02), cm); coping.position.set(0, top + 0.0, -0.05); coping.castShadow = coping.receiveShadow = true; g.add(coping);
    const par = new THREE.Mesh(new THREE.BoxGeometry(W, 0.9, 0.25), cm); par.position.set(0, top + 0.45, -0.3); g.add(par);
    // 屋上の床・ヘリポート
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, 11.5), new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, top + 0.01, -6.0); floor.receiveShadow = true; g.add(floor);
    const pad = makeTextTexture((ctx, w, h) => { ctx.fillStyle = '#3d4246'; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = '#f3d24a'; ctx.lineWidth = w * 0.03; ctx.beginPath(); ctx.arc(w / 2, h / 2, w * 0.42, 0, 6.3); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = `900 ${w * 0.5}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('H', w / 2, h / 2 + w * 0.02); }, 512, 512).tex;
    const pm = new THREE.Mesh(new THREE.CircleGeometry(2.4, 48), new THREE.MeshStandardMaterial({ map: pad, roughness: 0.8 }));
    pm.rotation.x = -Math.PI / 2; pm.position.set(0, top + 0.02, -5.5); pm.receiveShadow = true; g.add(pm);
    // 給水塔・アンテナ・室外機
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.8, 24), new THREE.MeshStandardMaterial({ color: 0x7b8a96, metalness: 0.6, roughness: 0.4, envMap }));
    tank.position.set(-W / 2 + 1.6, top + 2.4, -8.5); tank.castShadow = true; g.add(tank);
    const legs = []; for (const [x, z] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) legs.push(place(new THREE.BoxGeometry(0.08, 1.5, 0.08), -W / 2 + 1.6 + x, top + 0.75, -8.5 + z));
    g.add(new THREE.Mesh(mergeGeometries(legs), new THREE.MeshStandardMaterial({ color: 0x4a4f55, metalness: 0.7, roughness: 0.5 })));
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 5, 8), new THREE.MeshStandardMaterial({ color: 0xc9ced2, metalness: 0.8, roughness: 0.3 }));
    ant.position.set(W / 2 - 1.2, top + 2.5, -7); g.add(ant);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff2020, emissiveIntensity: 3 }));
    beacon.position.set(W / 2 - 1.2, top + 5.05, -7); g.add(beacon); this.beacon = beacon;
    for (let i = 0; i < 3; i++) { const u = new THREE.Mesh(bevelBox(1.0, 0.8, 0.7, 0.03), new THREE.MeshStandardMaterial({ color: 0xd6d8d4, roughness: 0.6, metalness: 0.2 })); u.position.set(W / 2 - 2 - i * 1.2, top + 0.4, -9.5); u.castShadow = true; g.add(u); }
    return g;
  }
  makeLobby(b, envMap) {
    const g = new THREE.Group();
    const cx = colX(b.def, Math.floor(b.cols / 2));
    // 入口の庇（開始位置の 2 列横。登る視界をふさがない）
    const canopy = new THREE.Mesh(bevelBox(2.6, 0.1, 1.0, 0.02), new THREE.MeshStandardMaterial({ color: 0x2f3a44, metalness: 0.6, roughness: 0.4, envMap }));
    canopy.position.set(cx + 3.4, 2.5, 0.5); canopy.castShadow = true; g.add(canopy);
    /* 314 回目: 前の歩道が模様のない灰色の箱で、見下ろすと「急に安っぽい平面」に見えた（初見 2 人の共通の中）→ 30cm 角の敷石（目地・1 枚ごとの色むら・汚れ）、
       建物の際の黄色い点字ブロックの列、車道側の縁石を入れる。地面に置く板は少し浮かせて重なりのちらつきを避ける */
    const SWW = b.cols * COL_W + 8, pave = makeTextTexture((c, w, h) => { const n = 8, u = w / n; let k = 7;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { k = (k * 16807) % 2147483647; const v = 158 + (k % 28) - 14 + ((i + j) % 2 ? 6 : 0); c.fillStyle = `rgb(${v + 6},${v + 2},${v - 6})`; c.fillRect(i * u, j * u, u, u); }
      c.strokeStyle = 'rgba(70,66,60,0.55)'; c.lineWidth = 3; for (let i = 0; i <= n; i++) { c.beginPath(); c.moveTo(i * u, 0); c.lineTo(i * u, h); c.stroke(); c.beginPath(); c.moveTo(0, i * u); c.lineTo(w, i * u); c.stroke(); }
      for (let m = 0; m < 14; m++) { k = (k * 16807) % 2147483647; const x = k % w; k = (k * 16807) % 2147483647; const y = k % h, r = 6 + (k % 22); const gr = c.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(60,55,50,0.18)'); gr.addColorStop(1, 'rgba(60,55,50,0)'); c.fillStyle = gr; c.fillRect(x - r, y - r, r * 2, r * 2); } }, 256, 256).tex;
    pave.wrapS = pave.wrapT = THREE.RepeatWrapping; pave.repeat.set(SWW / 2.4, 4 / 2.4);
    const sw = new THREE.Mesh(new THREE.BoxGeometry(SWW, 0.15, 4), new THREE.MeshStandardMaterial({ map: pave, roughness: 0.85 }));
    sw.position.set(0, 0.075 - 0.15, 2); sw.receiveShadow = true; g.add(sw);
    const tact = makeTextTexture((c, w, h) => { c.fillStyle = '#e8b81e'; c.fillRect(0, 0, w, h); c.fillStyle = '#c99a0e'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { c.beginPath(); c.arc((i + 0.5) * w / 4, (j + 0.5) * h / 4, w / 16, 0, Math.PI * 2); c.fill(); } c.strokeStyle = 'rgba(90,70,10,0.6)'; c.lineWidth = 2; c.strokeRect(0, 0, w, h); }, 64, 64).tex;
    tact.wrapS = THREE.RepeatWrapping; tact.repeat.set(SWW / 0.3, 1);
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(SWW, 0.3), new THREE.MeshStandardMaterial({ map: tact, roughness: 0.7 })); strip.rotation.x = -Math.PI / 2; strip.position.set(0, 0.004, 0.75); strip.receiveShadow = true; g.add(strip);
    const curb = new THREE.Mesh(new THREE.BoxGeometry(SWW, 0.2, 0.22), new THREE.MeshStandardMaterial({ color: 0xc8c6c0, roughness: 0.8 })); curb.position.set(0, -0.07, 3.92); curb.receiveShadow = true; g.add(curb);
    return g;
  }
  // 装飾（項目 13〜17）。保持点のある面には置かず、建物の外側の端・屋上・帯の上だけに置く
  addDecor(b, th, envMap, theme) {
    const st = b.def, W = b.cols * COL_W, hw = W / 2, top = b.top, dark = theme === 'night' || theme === 'dusk';
    const parts = [], cols = [];
    const add = (g, c) => { const k = g.index ? g.toNonIndexed() : g; k.deleteAttribute('uv'); parts.push(k); cols.push(c); };
    /* 4 棟目（白い超高層・明るい空）では、黒い鉄の非常階段が逆光で真っ黒な影絵になり立体感がなかった（撮影で確認）。この棟だけ明るい灰色の塗装にする */
    const IRON = theme === 'tower' ? 0x7d8a97 : 0x2c3138, RAIL = theme === 'tower' ? 0xaab5c0 : 0x4a525c;
    if (theme !== 'practice') {
      // 非常階段（右端の外側）: 各階の踊り場・手すり・はしご
      const x0 = hw + 0.75;
      /* 287 回目: 非常階段はビルの右端より外の空中にあり、何にも取り付いていなかった（初見 2 人「宙に浮いて見える」）→ 奥にビルとつながる細い階段室の壁を立て、各階の踊り場の下に壁への斜めの腕木を付ける */
      add(place(bevelBox(1.5, top, 0.5, 0.02), hw + 0.75, top / 2, -0.25), theme === 'night' ? 0x76809a : theme === 'dusk' ? 0x7a5a4c : 0x8f969e);
      /* 304 回目: 夜はこの階段室の壁が暗い一枚の柱になり、画面の右が真っ黒に見えた（初見 2 人の高）→ 各階に細長い階段の窓（夜は灯り・昼はガラス）を入れる */
      { const wq = []; for (let f = 0; f < b.floors - 1; f++) wq.push(place(new THREE.PlaneGeometry(0.42, 1.0), hw + 0.75, f * FLOOR_H + 1.45, 0.006));
        const dk = theme === 'night' || theme === 'dusk';
        const wm = new THREE.Mesh(mergeGeometries(wq), dk ? new THREE.MeshBasicMaterial({ color: theme === 'night' ? 0xffd9a0 : 0xffc58a, toneMapped: true }) : new THREE.MeshStandardMaterial({ color: 0x2a3a4c, metalness: 0.6, roughness: 0.15, envMap }));
        this.group.add(wm); }
      for (let f = 1; f < b.floors; f++) for (const bx of [-0.5, 0.5]) add(place(new THREE.BoxGeometry(0.035, 0.95, 0.035), x0 + bx, f * FLOOR_H - 0.05 - 0.325, 0.41, Math.atan2(0.78, 0.55)), IRON);
      for (let f = 1; f <= b.floors; f++) {
        const y = f * FLOOR_H - 0.05;
        if (f < b.floors) { add(place(new THREE.BoxGeometry(1.25, 0.05, 0.85), x0, y, 0.46), IRON);
          for (let k = 0; k < 6; k++) add(place(new THREE.BoxGeometry(0.02, 0.04, 0.85), x0 - 0.55 + k * 0.22, y + 0.03, 0.46), RAIL);          // すのこ
          add(place(new THREE.BoxGeometry(1.25, 0.03, 0.03), x0, y + 1.0, 0.87), RAIL); add(place(new THREE.BoxGeometry(1.25, 0.03, 0.03), x0, y + 0.55, 0.87), RAIL);
          for (const px of [-0.61, 0, 0.61]) add(place(new THREE.BoxGeometry(0.03, 1.0, 0.03), x0 + px, y + 0.5, 0.87), RAIL);
          add(place(new THREE.BoxGeometry(0.03, 0.03, 0.85), x0 + 0.61, y + 1.0, 0.46), RAIL); add(place(new THREE.BoxGeometry(0.03, 1.0, 0.03), x0 + 0.61, y + 0.5, 0.06), RAIL); }
        // はしご（下の階から）
        for (const lx of [-0.42, -0.12]) add(place(new THREE.BoxGeometry(0.03, FLOOR_H, 0.03), x0 + lx, y - FLOOR_H / 2, 0.2), IRON);
        for (let k = 1; k < 8; k++) add(place(new THREE.BoxGeometry(0.3, 0.022, 0.022), x0 - 0.27, y - FLOOR_H + k * 0.32, 0.2), RAIL);
      }
      // 壁の換気口（付け柱のうち、雨どいの無い所の中ほど）
      for (let bi = 1; bi < b.cols; bi++) { if (st.pipes.includes(bi)) continue; for (let f = 2; f < b.floors; f += 3) { add(place(bevelBox(0.14, 0.2, 0.05, 0.008), edgeX(st, bi), f * FLOOR_H + 1.45, 0.07), 0x8a9098); for (let k = 0; k < 4; k++) add(place(new THREE.BoxGeometry(0.11, 0.012, 0.02), edgeX(st, bi), f * FLOOR_H + 1.39 + k * 0.04, 0.1), 0x4a4f55); } }
    }
    /* 268 回目: 1〜3 棟目は窓の並びが同じで、棟の違いが色だけだった → 夕方の商業地区は付け柱にテナントの縦看板（壁に貼った板。手がかりや体を隠さないよう出っ張りは 6cm）、
       夜景は階の帯の下にネオンの線（光る細い帯、3 階ごと）。どちらも保持点には触れない（付け柱の雨どいの列と換気口の階は避ける） */
    if (theme === 'dusk') { const C = [0xc8553d, 0x2f6f73, 0xe0a030, 0x6b4c9a, 0x3d7a4a];
      for (let bi = 1; bi < b.cols; bi++) { if (st.pipes.includes(bi)) continue; for (let f = 1; f < b.floors - 1; f += 2) { if (f % 3 === 2) continue; const c = C[(bi * 3 + f) % C.length], x = edgeX(st, bi), y = f * FLOOR_H + 1.3;
          add(place(bevelBox(0.3, 0.92, 0.05, 0.01), x, y, 0.04), c); for (let k = 0; k < 3; k++) add(place(new THREE.BoxGeometry(0.16, 0.05, 0.02), x, y + 0.26 - k * 0.22, 0.075), 0xf4ead8); } } }
    if (theme === 'night') { const neon = [], ncol = [], N = [0xff4fa0, 0x4fe3ff, 0xb46bff];
      /* 271 回目: 壁の端から端まで 1 本の細い線は「描画の不具合の線」に見えた（初見の指摘）→ 窓の列ごとの小さなネオン看板に: 暗い台の板（1.24×0.26m）の上に、光る管で角の丸い枠を描く。
         列と階でとびとびに置き、色も看板ごとに変える */
      const tube = (w, h, x, y) => { const k0 = place(new THREE.BoxGeometry(w, h, 0.028), x, y, 0.085); const k = k0.index ? k0.toNonIndexed() : k0; k.deleteAttribute('uv'); k.deleteAttribute('normal'); return k; };
      for (let f = 2; f < b.floors; f += 3) for (let c = 0; c < b.cols; c++) { const hsh = (c * 7 + f * 13) % 5; if (hsh === 0 || hsh === 3) continue; const x = (edgeX(st, c) + edgeX(st, c + 1)) / 2, y = f * FLOOR_H - 0.26, col = N[(c + f) % N.length];
        add(place(bevelBox(1.24, 0.26, 0.04, 0.012), x, y, 0.045), 0x16141f);
        for (const g of [tube(1.06, 0.032, x, y + 0.085), tube(1.06, 0.032, x, y - 0.085), tube(0.032, 0.17, x - 0.53, y), tube(0.032, 0.17, x + 0.53, y)]) { neon.push(g); ncol.push(col); }
        if (hsh !== 4) for (let k = 0; k < 3; k++) { neon.push(tube(0.2, 0.026, x - 0.3 + k * 0.3, y)); ncol.push(N[(c + f + 1) % N.length]); } }
      if (neon.length) { const gs = neon.map((g, i) => { const c = new THREE.Color(ncol[i]).convertSRGBToLinear(), n = g.attributes.position.count, a2 = new Float32Array(n * 3); for (let k = 0; k < n; k++) a2.set([c.r * 2.2, c.g * 2.2, c.b * 2.2], k * 3); g.setAttribute('color', new THREE.BufferAttribute(a2, 3)); return g; });
        const nm = new THREE.Mesh(mergeGeometries(gs), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })); this.group.add(nm); } }
    /* 281 回目: 超高層ビルが「昼の市街地を紺に塗っただけ」に見えた（初見 2 人）→ 事務所の高層ビルらしい部材を足す（見た目だけ。保持点は変えない）:
       (1) 窓の列の境目に、壁から 20cm 出る銀色の縦のフィン（雨どいの列は除く） (2) 階と階の間（上の窓の上枠〜下の窓の窓台の下）に、濃い色の反射するガラスの帯（スパンドレル） */
    if (theme === 'tower') {
      for (let bi = 0; bi <= b.cols; bi++) { if (st.pipes.includes(bi)) continue; add(place(new THREE.BoxGeometry(0.05, top - 0.6, 0.2), edgeX(st, bi), (top - 0.6) / 2 + 0.3, 0.1), 0xc8d1db); }
      const sp = [], inBlk = (c, f) => (st.blocks || []).some((k) => k.kind === 'glass' && c >= k.c0 && c <= k.c1 && f >= k.f0 - 1 && f <= k.f1);
      for (let f = 0; f < b.floors - 1; f++) for (let c = 0; c < b.cols; c++) { if (inBlk(c, f)) continue; const x0 = edgeX(st, c) + 0.1, x1 = edgeX(st, c + 1) - 0.1, ya = f * FLOOR_H + WIN.y1 + 0.12, yb = (f + 1) * FLOOR_H + WIN.y0 - 0.14;
        /* 297 回目: 紺の帯が「何も描いていない面」に見えた（初見 2 人の共通の中）→ パネルごとに色味を少し変え（紺・青灰・緑がかった紺）、上ほど空を映して明るいグラデーションに。
           パネルの中央に細い縦の目地（方立て）を入れる */
        const g = place(new THREE.PlaneGeometry(x1 - x0, yb - ya), (x0 + x1) / 2, (ya + yb) / 2, 0.012), hsh = Math.abs(Math.sin(f * 12.9898 + c * 78.233) * 43758.5453) % 1;
        const base = new THREE.Color([0x1c2a3a, 0x22344a, 0x1a2f38, 0x26323f][Math.floor(hsh * 4)]).multiplyScalar(0.9 + 0.25 * ((hsh * 7) % 1)), pa = g.attributes.position, col = new Float32Array(pa.count * 3);
        for (let k = 0; k < pa.count; k++) { const t = (pa.getY(k) - ya) / (yb - ya), m = 0.75 + 0.75 * t; col.set([base.r * m, base.g * m, base.b * m], k * 3); }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3)); sp.push(g);
        add(place(new THREE.BoxGeometry(0.025, yb - ya, 0.025), (x0 + x1) / 2, (ya + yb) / 2, 0.02), 0x7d8a98); }
      if (sp.length) { const m = new THREE.Mesh(mergeGeometries(sp), new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: 0.85, roughness: 0.22, envMap, envMapIntensity: 1.1 })); m.receiveShadow = true; this.group.add(m); } }
    // 最上部の軒飾り（屋上の縁のすぐ下）
    add(place(bevelBox(W + 0.5, 0.2, 0.22, 0.03), 0, top - 0.2, 0.06), th.trim); add(place(bevelBox(W + 0.36, 0.1, 0.14, 0.02), 0, top - 0.36, 0.04), th.trim);
    for (let x = -hw + 0.2; x <= hw - 0.2 + 1e-6; x += 0.425) add(place(new THREE.BoxGeometry(0.1, 0.1, 0.1), x, top - 0.33, 0.13), th.trim);   // 歯飾り
    // 屋上の柵と、看板の骨組み
    for (let x = -hw; x <= hw + 1e-6; x += W / Math.round(W / 1.6)) add(place(new THREE.BoxGeometry(0.05, 1.3, 0.05), x, top + 0.65, -11.4), RAIL);
    for (const y of [0.5, 0.9, 1.3]) add(place(new THREE.BoxGeometry(W, 0.035, 0.035), 0, top + y, -11.4), RAIL);
    for (const sx of [-1, 1]) { for (let z = -11.4; z <= -0.6; z += 1.8) add(place(new THREE.BoxGeometry(0.05, 1.3, 0.05), sx * hw, top + 0.65, z), RAIL); for (const y of [0.9, 1.3]) add(place(new THREE.BoxGeometry(0.035, 0.035, 10.8), sx * hw, top + y, -6), RAIL); }
    const bw = Math.min(W - 1.5, 7.5), bh = 2.0, by = top + 3.4, bz = -1.9;
    for (const sx of [-1, 1]) { add(place(new THREE.BoxGeometry(0.1, by - top + 0.6, 0.1), sx * (bw / 2 - 0.4), (by + top) / 2 - 0.2, bz - 0.15), IRON); add(place(new THREE.BoxGeometry(0.08, 2.6, 0.08), sx * (bw / 2 - 0.4), top + 1.3, bz - 0.9, -0.6), IRON); }
    add(place(new THREE.BoxGeometry(bw + 0.16, bh + 0.16, 0.12), 0, by, bz - 0.07), IRON);
    // 屋上の配管
    for (let i = 0; i < 3; i++) add(place(new THREE.CylinderGeometry(0.06, 0.06, W * 0.6, 8), -W * 0.1, top + 0.12 + i * 0.02, -10.4 + i * 0.25, 0, 0, Math.PI / 2), 0x8f9aa5);
    const geos = parts.map((g, i) => { const c = new THREE.Color(cols[i]).convertSRGBToLinear(), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) a.set([c.r, c.g, c.b], k * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; });
    const decor = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.4, envMap, envMapIntensity: 0.6 }));
    decor.castShadow = true; decor.receiveShadow = true; this.group.add(decor);
    // 屋上の看板（題名。夜は自分で光る）
    const sign = makeTextTexture((ctx, cw, ch) => { const g = ctx.createLinearGradient(0, 0, 0, ch); g.addColorStop(0, '#12254a'); g.addColorStop(1, '#0a1226'); ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
      ctx.textAlign = 'center'; ctx.fillStyle = '#ffd34a'; ctx.font = `900 ${ch * 0.46}px sans-serif`; ctx.fillText('SKY CLIMBER', cw / 2, ch * 0.6); ctx.fillStyle = '#7fd0ff'; ctx.font = `700 ${ch * 0.16}px sans-serif`; ctx.fillText(st.en, cw / 2, ch * 0.86);
      ctx.strokeStyle = '#ffd34a'; ctx.lineWidth = ch * 0.03; ctx.strokeRect(ch * 0.06, ch * 0.06, cw - ch * 0.12, ch - ch * 0.12); }, 1024, Math.round(1024 * bh / bw)).tex;
    this.roofSign = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshStandardMaterial({ map: sign, roughness: 0.5, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: dark ? 1.5 : 0.15 }));
    this.roofSign.position.set(0, by, bz); this.group.add(this.roofSign);
    // 袖看板（左端の外側。英字の架空の店名）
    if (theme !== 'practice') {
      /* 322 回目: どの棟も同じ並び（HOTEL・CAFE・BAR・SPA）で、24m 付近では 3 棟とも同じ「BAR」が同じ位置に出て使い回しが分かった（rv7）→ 棟ごとに店名と作りを変える
         （昼＝明るい板に色文字、超高層＝紺の板に白文字、夕方・夜＝ネオン） */
      const SET = { day: [['BAKERY', 'CAFE', 'BOOKS', 'FLOWER'], ['#c2452d', '#2d6fc2', '#3c8a4a', '#c23d7a']], dusk: [['RAMEN', 'SUSHI', 'PUB', 'DELI'], ['#ff8a3a', '#ffd34a', '#ff5a5a', '#7dffb0']],
        night: [['HOTEL', 'BAR', 'CLUB', 'JAZZ'], ['#ff4fa0', '#ffd34a', '#4fe3ff', '#b07dff']], tower: [['BANK', 'GYM', 'CLINIC', 'SALON'], ['#ffffff', '#ffffff', '#ffffff', '#ffffff']] };
      const [words, hues] = SET[theme] || SET.night, plate = theme === 'day' ? '#f2ede2' : theme === 'tower' ? '#1c2f4a' : '#0c0e16', neon = theme === 'dusk' || theme === 'night';
      this.blades = [];
      for (let i = 0; i < Math.min(4, Math.floor(b.floors / 4)); i++) {
        const tex = makeTextTexture((ctx, cw, ch) => { ctx.fillStyle = plate; ctx.fillRect(0, 0, cw, ch); ctx.fillStyle = hues[i]; ctx.shadowColor = hues[i]; ctx.shadowBlur = neon ? cw * 0.2 : 0; ctx.textAlign = 'center'; ctx.font = `900 ${Math.min(cw * 0.62, ch * 0.78 / (words[i].length + 0.2))}px sans-serif`;
          [...words[i]].forEach((chx, k, arr) => ctx.fillText(chx, cw / 2, ch * (k + 0.8) / (arr.length + 0.2))); ctx.shadowBlur = 0; ctx.strokeStyle = hues[i]; ctx.lineWidth = 6; ctx.strokeRect(6, 6, cw - 12, ch - 12); }, 128, 512).tex;
        const m = new THREE.Mesh(bevelBox(0.14, 2.2, 0.62, 0.02), new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.5 }));
        const y = (2.5 + i * 4) * FLOOR_H; m.position.set(-hw - 0.2, y, 0.45); this.group.add(m);
        for (const sx of [-1, 1]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 2.1), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: dark ? 2.4 : neon ? 0.5 : 0.08, roughness: 0.4 })); f.position.set(-hw - 0.2 + sx * 0.072, y, 0.45); f.rotation.y = sx * Math.PI / 2; this.group.add(f); this.blades.push(f); }
      }
    }
    // ヘリポートの灯（輪になって順に光る）と、夜の窓あかりが壁を照らす照り返し
    const glow = getGlowTexture();
    const N = 16, hp = []; for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2; hp.push(Math.cos(a) * 2.55, top + 0.08, -5.5 + Math.sin(a) * 2.55); }
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3)); hg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(N * 3).fill(1), 3));
    this.heliLights = new THREE.Points(hg, new THREE.PointsMaterial({ size: dark ? 0.9 : 0.45, map: glow, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); this.group.add(this.heliLights);
    if (dark) {
      const lit = b.windows.filter((w) => (theme === 'night' ? w.lit : w.lit && w.room > 0.4));
      const spill = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glow, color: 0xffb060, transparent: true, opacity: theme === 'night' ? 0.2 : 0.12, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), lit.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
      lit.forEach((w, i) => spill.setMatrixAt(i, m4.compose(new THREE.Vector3(w.x, w.y + WIN.y0 + WIN_H / 2, 0.011), q, new THREE.Vector3(2.6, 3.0, 1))));
      spill.renderOrder = 1; this.group.add(spill);
    }
  }
  update(dt, cam) {
    this.t = (this.t || 0) + dt;
    this.interiorMat.uniforms.uTime.value = this.t;
    if (this.heliLights) { const c = this.heliLights.geometry.attributes.color, n = c.count, head = Math.floor(this.t * 8) % n; for (let i = 0; i < n; i++) { const d = (head - i + n) % n, v = d < 4 ? 1 - d / 4 : 0.12; c.setXYZ(i, 0.3 + v, 0.9 * v + 0.1, 0.25 * v + 0.05); } c.needsUpdate = true; }
    if (this.blades) this.blades.forEach((f, i) => { const k = Math.floor(i / 2); const fl = Math.sin(this.t * 3 + k * 2.1) > -0.92 ? 1 : 0.25; f.material.emissiveIntensity = (f.userData.base ??= f.material.emissiveIntensity) * fl; });
  }
  /* 通常画面: 主人公が床の高さを下から越える間だけ「ひとやすみ」の床を半透明にする（床が腰を横切り、上半身だけ床の上・脚が床の下に切れて見えていた） */
  fadeLedges(dt, body, on) {
    for (const s of this.ledgeSlabs || []) { const l = s.l, cross = on && Math.abs(body.x - l.x) < 1.3 && l.y > body.y - 1.25 && l.y < body.y + 0.55;
      s.k += ((cross ? 0.15 : 1) - s.k) * (1 - Math.exp(-dt * 10));   /* 327 回目: .35 では主人公の前に「半透明のガラス板」があるように見え、札も隠れた（rv7）→ .15（ほぼ消える。縁は見える） */ const m = s.mesh.material, tr = s.k < 0.99;
      if (m.transparent !== tr) { m.transparent = tr; m.depthWrite = !tr; m.needsUpdate = true; } m.opacity = tr ? s.k : 1;
      /* 316 回目: 札が 2 枚並ぶと「同じ札が重なっている」ように見えた（初見 2 人の共通）→ 見せるのは主人公から遠い側の 1 枚だけ（体に隠れない側）。VR などで体がないときは左の 1 枚 */
      if (s.flags) { const far = on ? (body.x < l.x ? 1 : 0) : 0; s.flags.forEach((f, i) => { f.visible = i === far; }); } }
  }
  setFog(color, density) { this.interiorMat.uniforms.uFogColor.value.copy(color); this.interiorMat.uniforms.uFogDensity.value = density; }
  dispose() { this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap']) m[k]?.dispose(); m.dispose(); } } }); }
}
