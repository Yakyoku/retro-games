// VOIDBLOOM — 背景の空気（毒々しい暗黒）。world.setStage で build、world.sync で update。
// 奥から: 星雲（焼き込み）→ 蝕の死んだ惑星 → 巨大な花の影（目が光る）→ 毒の霧の層 → 胞子 → 地形 → 灰（手前）
// 画面の中: 天井からの毒の滴、床からの泡、床を這う霞、時々の毒の稲妻、第 4 面は全体が心臓のように脈打つ
import * as THREE from 'three';
import { FIELD_W, FIELD_H, ceilAt, floorAt, lineAt } from '../game-core.js';
import { U } from './materials.js';

const rnd = (a, b) => a + Math.random() * (b - a);
// 継ぎ目のない 256×256 のノイズ（霧の模様）。一度だけ作る
let NOISE = null;
function noiseTexture() {
  if (NOISE) return NOISE;
  const S = 256, data = new Uint8Array(S * S * 4);
  const grid = (n) => { const g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = Math.random(); return g; };
  const octs = [[8, 0.5], [16, 0.25], [32, 0.15], [64, 0.1]].map(([n, w]) => ({ n, w, g: grid(n) }));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let v = 0;
    for (const o of octs) {
      const fx = x / S * o.n, fy = y / S * o.n, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), g = o.g, n = o.n;
      const a = g[(iy % n) * n + ix % n], b = g[(iy % n) * n + (ix + 1) % n], c = g[((iy + 1) % n) * n + ix % n], d = g[((iy + 1) % n) * n + (ix + 1) % n];
      v += o.w * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
    }
    const k = (y * S + x) * 4; data[k] = data[k + 1] = data[k + 2] = Math.round(Math.min(1, v) * 255); data[k + 3] = 255;
  }
  NOISE = new THREE.DataTexture(data, S, S); NOISE.wrapS = NOISE.wrapT = THREE.RepeatWrapping; NOISE.magFilter = THREE.LinearFilter; NOISE.minFilter = THREE.LinearMipmapLinearFilter; NOISE.generateMipmaps = true; NOISE.needsUpdate = true;
  return NOISE;
}
// 心臓の拍（どくん・どくん）0〜1
export function heartbeat(t, bpm = 58) { const p = (t * bpm / 60) % 1; return Math.exp(-Math.pow((p - 0.05) / 0.035, 2)) + 0.65 * Math.exp(-Math.pow((p - 0.2) / 0.04, 2)); }

export class Atmosphere {
  constructor(world) {
    this.w = world; this.lite = world.lite; this.vr = world.vr; this.q = world.q; this.objs = [];
    this.flash = 0; this.nextBolt = rnd(5, 10); this.dark = 0; this.mistT = 0; this.wispT = 2;
  }
  add(o, parent) { parent.add(o); this.objs.push(o); return o; }
  clear() { for (const o of this.objs) { o.parent && o.parent.remove(o); o.traverse((x) => { if (x.geometry) x.geometry.dispose(); }); } this.objs = []; }

  build(st, pal) {
    this.clear(); this.st = st; this.pal = pal;
    const W = this.w, x0 = -160, x1 = (st.bossStop || 300) + 240;
    const fogC = new THREE.Color(pal.fog), tox = new THREE.Color(pal.toxic ?? pal.accent), glow = new THREE.Color(pal.glow);
    this.toxC = tox; this.fogC = fogC;
    // --- 毒の霧の層（ノイズを 2 回ずらして重ね、ふちだけ毒の色に光らせる。普通の合成なので奥の星を隠して暗くする）
    // 画面いっぱいの半透明の板は重いので、大画面 2 層、スマホと VR は 1 層
    const layers = this.q.fogLayers < 2 ? [[-60, 0.62]] : [[-34, 0.42], [-100, 0.6]];
    this.fogMats = [];
    for (const [z, dens] of layers) {
      const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog: false, toneMapped: false,
        uniforms: { tN: { value: noiseTexture() }, uTime: U.time, uCol: { value: fogC.clone().multiplyScalar(0.9) }, uTox: { value: tox.clone() }, uD: { value: dens }, uZ: { value: z }, uFlash: { value: 0 }, uBeat: { value: 0 } },
        vertexShader: 'varying vec2 vW; void main(){ vec4 wp = modelMatrix*vec4(position,1.); vW = position.xy; gl_Position = projectionMatrix*viewMatrix*wp; }',
        fragmentShader: `uniform sampler2D tN; uniform float uTime, uD, uZ, uFlash, uBeat; uniform vec3 uCol, uTox; varying vec2 vW;
          void main(){ vec2 p = vW * 0.0045; p += 0.035 * vec2(sin(p.y * 9.0 + uTime * 0.05), cos(p.x * 7.0 - uTime * 0.04));
            float n = texture2D(tN, p + vec2(uTime * 0.003, uZ * 0.013), 2.0).r, m = texture2D(tN, p * 1.9 - vec2(uTime * 0.005, uTime * 0.002), 1.5).r;
            float v = n * 0.65 + m * 0.35;
            float f = smoothstep(0.38, 0.8, v);                       // 霧の濃さ（なめらかに）
            float rim = exp(-pow((v - 0.6) / 0.025, 2.0));            // 雲のふちの細い毒の光
            vec3 c = uCol * (0.5 + 0.5 * f) + uTox * (rim * 0.05 + uFlash * 0.18 * f + uBeat * 0.04 * f);
            gl_FragColor = vec4(c, f * uD); }`,
      });
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 + 400, 260), m);
      pl.position.set((x0 + x1) / 2, FIELD_H / 2, z); pl.renderOrder = -4; pl.frustumCulled = false;
      this.add(pl, W.scroll); this.fogMats.push(m);
    }
    // --- 流れる光の筋（ゆるい曲線の細い帯。帯に沿って光が流れる）
    {
      const nF = this.q.fogFaces, pos = [], uvs = [], idx = []; let v = 0;
      for (let f = 0; f < nF; f++) {
        const z = rnd(-22, -70), y0 = rnd(-6, FIELD_H + 6), amp = rnd(2, 7), wl = rnd(30, 70), ph = rnd(0, 6.28), w = rnd(0.06, 0.16), seg = 260;
        for (let i = 0; i <= seg; i++) {
          const x = x0 + (x1 - x0) * i / seg, y = y0 + Math.sin(x / wl + ph) * amp + Math.sin(x / (wl * 0.37) + ph * 2) * amp * 0.25;
          const dy = Math.cos(x / wl + ph) * amp / wl, nl = Math.hypot(1, dy);
          pos.push(x + dy / nl * w, y - 1 / nl * w, z, x - dy / nl * w, y + 1 / nl * w, z); uvs.push(i / seg * 40 + f * 3.1, -1, i / seg * 40 + f * 3.1, 1);
          if (i < seg) { idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); } v += 2;
        }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx);
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, side: THREE.DoubleSide,
        uniforms: { uTime: U.time, uCol: { value: tox.clone().lerp(glow, 0.4) } },
        vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'uniform float uTime; uniform vec3 uCol; varying vec2 vU; void main(){ float e = 1.0 - abs(vU.y); float flow = pow(0.5 + 0.5 * sin(vU.x * 1.3 - uTime * 0.9), 6.0); float a = e * e * (0.06 + 0.32 * flow); gl_FragColor = vec4(uCol * a, a); }' });
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = -3; this.add(mesh, W.scroll);
    }
    // --- 巨大な花の影（はるか奥に立つ茎と触手。霧に溶けて黒い影になる）
    const silMat = new THREE.MeshBasicMaterial({ color: fogC.clone().multiplyScalar(0.35) }); // 光を受けない黒い影（霧で奥ほど霧の色に溶ける）
    const eyesPos = [], eyesPh = [];
    for (let x = x0 + 40; x < x1; x += rnd(45, 75)) {
      const z = rnd(-75, -115), h = rnd(25, 55), top = Math.random() < 0.5;
      const pts = []; const sway = rnd(-12, 12), base = top ? FIELD_H + 40 : -40;
      const s2 = rnd(4, 9) * (Math.random() < 0.5 ? -1 : 1);
      for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push(new THREE.Vector3(x + sway * Math.sin(t * 2.2) + s2 * Math.sin(t * Math.PI * 2), base + (top ? -1 : 1) * h * t, z + Math.sin(t * 3) * 6)); }
      const curve = new THREE.CatmullRomCurve3(pts);
      const R = rnd(3, 6.5), tub = 80, rad = 14, g = new THREE.TubeGeometry(curve, tub, R, rad, false);
      // 先へ行くほど細く（茎・触手らしく）
      const pos = g.attributes.position, tmp = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) { const t = Math.floor(i / (rad + 1)) / tub; const c = curve.getPointAt(Math.min(1, t)); tmp.fromBufferAttribute(pos, i).sub(c).multiplyScalar(Math.max(0.08, 1 - t * 0.92)).add(c); pos.setXYZ(i, tmp.x, tmp.y, tmp.z); }
      g.computeVertexNormals();
      this.add(new THREE.Mesh(g, silMat), W.scroll);
      // 影に光る目（二つ一組）
      if (Math.random() < 0.7) { const c = curve.getPointAt(rnd(0.35, 0.7)); for (const dx of [-0.9, 0.9]) { eyesPos.push(c.x + dx, c.y, c.z + R * 0.8); eyesPh.push(x * 0.37); } }
    }
    if (eyesPos.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(eyesPos, 3)); g.setAttribute('aPh', new THREE.Float32BufferAttribute(eyesPh, 1));
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
        uniforms: { uTime: U.time, uCol: { value: tox.clone().lerp(new THREE.Color(0xffffff), 0.2) }, uVH: W.uVHu },
        vertexShader: 'attribute float aPh; uniform float uTime, uVH; varying float vA; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv; float cyc = mod(uTime*0.13 + aPh, 1.0); float open = smoothstep(0.0,0.04,cyc)*(1.0-smoothstep(0.5,0.53,cyc)); float blink = step(0.02, abs(fract(uTime*0.4+aPh*3.1)-0.5)); vA = open*blink; gl_PointSize = max(2.0, 1.1 * projectionMatrix[1][1] * uVH * 0.5 / -mv.z); }',
        fragmentShader: 'uniform vec3 uCol; varying float vA; void main(){ vec2 d = gl_PointCoord*2.-1.; float a = smoothstep(1.,0.,length(d*vec2(1.,2.2))); gl_FragColor = vec4(uCol*a*vA*1.8, a*vA); }' });
      const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = -3; this.add(p, W.scroll);
    }
    // --- 第 1 面「硝子の礁」だけ: 地形の奥に立ち並ぶ硝子の結晶の礁と、はるか奥を漂う砕けた月の残骸
    if (st.id === 1) this.buildReef(x0, x1, tox);
    // --- 第 2 面「脈の聖堂」だけ: 奥に立ち並ぶ肉の柱と、柱どうしを結ぶ肋のアーチ（聖堂の身廊）。血管が拍に合わせて光る
    if (st.id === 2) this.buildCathedral(x0, x1, tox);
    // --- 第 3 面「墓標の方舟」だけ: はるか奥に傾いて沈む僚艦の残骸（墓標のように並ぶ船体。窓の灯りはほとんど死に、甲板の塔に赤い標識灯が明滅）
    if (st.id === 3) { this.buildArk(x0, x1, tox); this.buildDebris(x0, x1, tox); }
    // --- 第 4 面「花芯」だけ: はるか奥で、心拍に合わせてゆっくり開いては閉じる巨大な花の影（自走 60）
    if (st.id === 4) this.buildBloom(x0, x1, tox);
    // --- 蝕の死んだ惑星（黒い本体のふちだけ毒の光）
    {
      const Rp = this.vr ? 40 : 60, d = this.vr ? 650 : 1100;
      const m = new THREE.ShaderMaterial({ fog: false, toneMapped: false, depthWrite: false, uniforms: { uTox: { value: tox.clone() }, uTime: U.time },
        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
        fragmentShader: 'uniform vec3 uTox; uniform float uTime; varying vec3 vN; varying vec3 vV; void main(){ float r = 1.0 - max(dot(vN, vV), 0.0); float rim = pow(r, 5.0) * (0.75 + 0.25*sin(uTime*0.3)); float side = smoothstep(-0.2, 0.8, vN.x*0.7 + vN.y*0.7); vec3 c = uTox * rim * (0.3 + 1.8*side) + vec3(0.004); gl_FragColor = vec4(c, 1.0); }' });
      const pl = new THREE.Mesh(new THREE.SphereGeometry(Rp, 48, 32), m);
      pl.position.set(FIELD_W / 2 + d * 0.36, FIELD_H / 2 + d * 0.2, -d); pl.renderOrder = -9;
      this.add(pl, W.skyG);
      const halo = new THREE.Mesh(new THREE.RingGeometry(Rp * 1.0, Rp * 1.6, 64), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, uniforms: { uTox: { value: tox.clone() }, uR: { value: Rp } },
        vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'uniform vec3 uTox; uniform float uR; varying vec2 vP; void main(){ float d = (length(vP) - uR) / (uR*0.6); float a = exp(-d*5.0) * (0.6 + 0.4*smoothstep(-0.5, 0.8, normalize(vP).x*0.7+normalize(vP).y*0.7)); gl_FragColor = vec4(uTox*a*0.35, a*0.35); }' }));
      halo.position.copy(pl.position); halo.renderOrder = -9; halo.lookAt(FIELD_W / 2, FIELD_H / 2, 40); this.add(halo, W.skyG);
    }
    // --- 胞子（中くらいの奥行きを漂う毒の光の粒）と灰（手前を落ちる黒い薄片）
    const mkPts = (n, zr, color, add, size, fall) => {
      const pos = new Float32Array(n * 3), ph = new Float32Array(n);
      for (let i = 0; i < n; i++) { pos[i * 3] = rnd(x0, x1); pos[i * 3 + 1] = rnd(-12, FIELD_H + 12); pos[i * 3 + 2] = rnd(zr[0], zr[1]); ph[i] = Math.random() * 100; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
        uniforms: { uTime: U.time, uCol: { value: color }, uVH: W.uVHu, uSize: { value: size }, uFall: { value: fall } },
        vertexShader: `attribute float aPh; uniform float uTime, uVH, uSize, uFall; varying float vA;
          void main(){ vec3 p = position; p.x += sin(uTime*0.23 + aPh)*0.9; p.y += sin(uTime*0.17 + aPh*1.7)*1.1;
            p.y = mod(p.y - uTime*uFall + 12.0, ${(FIELD_H + 24).toFixed(1)}) - 12.0;
            vec4 mv = modelViewMatrix*vec4(p,1.); gl_Position = projectionMatrix*mv;
            gl_PointSize = max(1.5, uSize * projectionMatrix[1][1] * uVH * 0.5 / -mv.z); vA = 0.55 + 0.45*sin(uTime*1.3 + aPh*5.0); }`,
        fragmentShader: add ? 'uniform vec3 uCol; varying float vA; void main(){ vec2 d = gl_PointCoord*2.-1.; float a = smoothstep(1.,0.,length(d)); a*=a; gl_FragColor = vec4(uCol*a*vA, a*vA); }'
          : 'uniform vec3 uCol; varying float vA; void main(){ vec2 d = gl_PointCoord*2.-1.; float a = smoothstep(1.,0.4,length(d*vec2(1.,1.8))) * 0.75; gl_FragColor = vec4(uCol, a); }' });
      const p = new THREE.Points(g, m); p.frustumCulled = false; return p;
    };
    const nS = this.q.spores, nA = this.q.ash;
    const spores = mkPts(nS, [-38, -2], tox.clone().multiplyScalar(1.2), true, 0.16, 0.05); spores.renderOrder = -2; this.add(spores, W.scroll);
    const ash = mkPts(nA, this.vr ? [-1, 1.2] : [-1, 5], new THREE.Color(0x0c0d0e), false, 0.09, 0.35); ash.renderOrder = 12; this.add(ash, W.scroll);
    // --- 床の割れ目から滲む毒の光（地形に沿って並べる）
    if (st.bottom.length) {
      const g = new THREE.PlaneGeometry(1, 1), n = 90;
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, uniforms: { uTime: U.time, uTox: { value: tox.clone() } },
        vertexShader: 'varying vec2 vU; varying float vPh; void main(){ vU = uv*2.-1.; vPh = instanceMatrix[3].x; gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
        fragmentShader: 'uniform float uTime; uniform vec3 uTox; varying vec2 vU; varying float vPh; void main(){ float a = exp(-dot(vU*vec2(1.,2.6), vU*vec2(1.,2.6))*2.2) * (0.55 + 0.45*sin(uTime*1.7 + vPh*0.9)); gl_FragColor = vec4(uTox*a*0.55, a*0.55); }' });
      const im = new THREE.InstancedMesh(g, m, n); const mm = new THREE.Matrix4(); let k = 0;
      for (let x = 6; x < (st.bossStop || 300) + 40 && k < n; x += rnd(3.5, 7)) { const y = lineAt(st.bottom, x); if (y < -1 || y > FIELD_H) continue; mm.makeScale(rnd(2.5, 5), rnd(0.8, 1.6), 1).setPosition(x, y + 0.15, rnd(0.6, 2.0)); im.setMatrixAt(k++, mm); }
      im.count = k; im.frustumCulled = false; im.renderOrder = 8; this.add(im, W.scroll);
    }
    this.sky = W.skyG.children.find((o) => o.material && o.material.map);
  }

  // 硝子の結晶の礁（六角柱の先が尖った結晶の群れ。ふちだけ青く光る半透明の硝子、奥ほど闇に沈む）と月の残骸（黒い岩、ふちだけ毒の光）
  buildReef(x0, x1, tox) {
    const W = this.w, glass = new THREE.Color(0x58c8ff);
    const lathe = new THREE.LatheGeometry([new THREE.Vector2(0, -1), new THREE.Vector2(0.34, -0.78), new THREE.Vector2(0.36, 0.55), new THREE.Vector2(0.22, 0.82), new THREE.Vector2(0, 1)], 6); const lathe1 = lathe.index ? lathe.toNonIndexed() : lathe;
    lathe1.computeVertexNormals(); // 面ごとの法線（結晶の切り子面）
    const nMax = this.q.reef, im = new THREE.InstancedMesh(lathe1, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide,
      uniforms: { uUnit: W.uUnit, uTime: U.time, uGlass: { value: glass }, uTox: { value: tox.clone() } },
      vertexShader: `uniform float uUnit; varying vec3 vN; varying vec3 vV; varying float vY, vD, vPh;
        void main(){ mat4 mvI = modelViewMatrix * instanceMatrix; vec4 mv = mvI * vec4(position, 1.); vN = normalize(mat3(mvI) * normal); vV = normalize(-mv.xyz);
          vY = position.y; vD = -mv.z / uUnit; vPh = instanceMatrix[3].x * 0.37; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uTime; uniform vec3 uGlass, uTox; varying vec3 vN; varying vec3 vV; varying float vY, vD, vPh;
        void main(){ float f = pow(1.0 - abs(dot(normalize(vN), vV)), 2.2);
          float band = pow(0.5 + 0.5 * sin(vY * 9.0 - uTime * 0.7 + vPh), 8.0);          // 中を上へ流れる光の層（屈折のゆらぎ）
          float tip = smoothstep(0.55, 1.0, abs(vY));                                       // 先端ほど光る
          float depth = clamp(exp(-(vD - 40.0) / 45.0), 0.18, 1.0);                         // 奥ほど闇に沈む（3 層の明るさの差）
          vec3 c = uGlass * (0.02 + f * 0.42 + band * 0.05 + tip * 0.14) + uTox * pow(f, 5.0) * 0.22; // 見やすさを優先して控えめ（弾・敵より目立たない）
          gl_FragColor = vec4(c * depth, (0.42 + f * 0.3) * (0.55 + 0.45 * depth)); }`,
    }), nMax);
    const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
    let k = 0;
    for (let x = x0 + 20; x < x1 && k < nMax - 8; x += rnd(5, 12)) {
      const top = Math.random() < 0.35, z = Math.random() < 0.5 ? rnd(-14, -26) : rnd(-30, -58), n = 3 + Math.floor(Math.random() * 5);
      const by = top ? FIELD_H + rnd(2, 6) : rnd(-6, -1);
      for (let i = 0; i < n; i++) {
        const h = rnd(2.5, 9) * (i === 0 ? 1.4 : 1), wd = rnd(0.7, 1.6) * h * 0.22;
        e.set(rnd(-0.3, 0.3), rnd(0, 6.28), (top ? Math.PI : 0) + rnd(-0.6, 0.6)); q.setFromEuler(e);
        ps.set(x + rnd(-2.5, 2.5), by + (top ? -1 : 1) * h * 0.55, z + rnd(-3, 3)); sc.set(wd, h, wd);
        mm.compose(ps, q, sc); im.setMatrixAt(k++, mm);
      }
    }
    im.count = k; im.frustumCulled = false; im.renderOrder = -2.5; this.add(im, W.scroll);
    // 月の残骸（ゆがめた二十面体の岩。黒い本体のふちだけ毒の光、はるか奥でゆっくり回る）
    const rock = new THREE.IcosahedronGeometry(1, 1), rp = rock.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < rp.count; i++) { v.fromBufferAttribute(rp, i); const n = 0.75 + 0.35 * Math.sin(v.x * 3.1 + v.y * 2.3) * Math.cos(v.z * 2.7); v.multiplyScalar(n); rp.setXYZ(i, v.x, v.y * 0.8, v.z); }
    const rk = rock.index ? rock.toNonIndexed() : rock; rk.computeVertexNormals();
    const nR = this.q.rocks, rm = new THREE.InstancedMesh(rk, new THREE.ShaderMaterial({ fog: false, toneMapped: false, uniforms: { uTox: { value: tox.clone().lerp(glass, 0.5) } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ mat4 mvI = modelViewMatrix*instanceMatrix; vec4 mv = mvI*vec4(position,1.); vN = normalize(mat3(mvI)*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'uniform vec3 uTox; varying vec3 vN; varying vec3 vV; void main(){ vec3 n = normalize(vN); float r = pow(1.0 - max(dot(n, vV), 0.0), 3.0); float side = smoothstep(-0.3, 0.9, n.x*0.6 + n.y*0.8); gl_FragColor = vec4(uTox * r * (0.15 + 0.9*side) * 0.6 + vec3(0.006, 0.008, 0.01), 1.0); }' }), nR);
    let j = 0;
    for (let i = 0; i < nR; i++) {
      const z = rnd(-140, -240), sz = rnd(2.5, 9);
      e.set(rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28)); q.setFromEuler(e);
      ps.set(rnd(x0, x1), rnd(-20, FIELD_H + 30), z); sc.set(sz, sz * rnd(0.6, 1), sz);
      mm.compose(ps, q, sc); rm.setMatrixAt(j++, mm);
    }
    rm.count = j; rm.frustumCulled = false; rm.renderOrder = -6; this.add(rm, W.scroll);
  }

  // 脈の聖堂: 肉の柱（ふくらみのある回転体）と、2 本の柱を結ぶ半円のアーチ。暗い肉の地に血管の光が下から上へ脈打って流れる、奥ほど闇に沈む
  buildCathedral(x0, x1, tox) {
    const W = this.w, flesh = new THREE.Color(0x3a0c12), vein = tox.clone().lerp(new THREE.Color(0xff3050), 0.45);
    const mat = new THREE.ShaderMaterial({ fog: false, toneMapped: false, transparent: true, depthWrite: false,
      uniforms: { uUnit: W.uUnit, uTime: U.time, uFlesh: { value: flesh }, uVein: { value: vein } },
      vertexShader: `uniform float uUnit; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vD, vPh;
        void main(){ mat4 mvI = modelViewMatrix * instanceMatrix; vec4 mv = mvI * vec4(position, 1.); vN = normalize(mat3(mvI) * normal); vV = normalize(-mv.xyz);
          vP = (instanceMatrix * vec4(position, 1.)).xyz; vD = -mv.z / uUnit; vPh = instanceMatrix[3].x * 0.21; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uTime; uniform vec3 uFlesh, uVein; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vD, vPh;
        void main(){ vec3 n = normalize(vN); float f = pow(1.0 - abs(dot(n, vV)), 2.5);
          float ph = fract(uTime * 0.9 + vPh); float beat = exp(-pow(ph - 0.05, 2.0) / 0.002) + 0.6 * exp(-pow(ph - 0.2, 2.0) / 0.002); // どくん・どくん
          float v1 = pow(0.5 + 0.5 * sin(vP.x * 2.3 + sin(vP.y * 1.7) * 2.0), 18.0);              // 縦に走る血管
          float v2 = pow(0.5 + 0.5 * sin(vP.y * 3.1 - uTime * 2.2 + vPh * 4.0), 10.0) * 0.5;        // 上へ流れる脈
          float lit = smoothstep(-0.4, 0.9, n.y * 0.6 + n.x * 0.3);
          float depth = clamp(exp(-(vD - 45.0) / 40.0), 0.15, 1.0);
          vec3 c = uFlesh * (0.4 + 0.8 * lit) + uVein * (v1 * (0.24 + 0.5 * beat) + v2 * v1 * 0.6 + f * (0.08 + 0.12 * beat));
          gl_FragColor = vec4(c * depth, 0.55 + 0.4 * depth); }`,
    });
    // 柱: 根元と頭が太い回転体（節のふくらみ 2 つ）
    const prof = []; for (let i = 0; i <= 14; i++) { const y = -1 + i / 7; const r = 0.42 + 0.22 * Math.exp(-((y + 0.95) ** 2) * 12) + 0.18 * Math.exp(-((y - 0.95) ** 2) * 12) + 0.06 * Math.sin(y * 9); prof.push(new THREE.Vector2(r, y)); }
    const pillarG = new THREE.LatheGeometry(prof, 10);
    // アーチ: 半円の管（太さは頂上で細く）
    const archG = new THREE.TorusGeometry(1, 0.11, 8, 28, Math.PI);
    const nP = this.q.pillars, pim = new THREE.InstancedMesh(pillarG, mat, nP), aim = new THREE.InstancedMesh(archG, mat, nP / 2);
    const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
    let k = 0, j = 0;
    for (let x = x0 + 16; x < x1 && k < nP - 1; x += rnd(9, 15)) {
      const z = Math.random() < 0.55 ? rnd(-22, -32) : rnd(-40, -60), span = rnd(5, 9), h = rnd(10, 16), base = rnd(-8, -3), lean = rnd(-0.08, 0.08);
      for (const dx of [-span / 2, span / 2]) {
        e.set(0, rnd(0, 6.28), lean); q.setFromEuler(e); ps.set(x + dx, base + h / 2, z); sc.set(rnd(0.9, 1.3), h / 2, rnd(0.9, 1.3));
        mm.compose(ps, q, sc); pim.setMatrixAt(k++, mm);
      }
      e.set(0, 0, lean); q.setFromEuler(e); ps.set(x, base + h - 0.4, z); sc.set(span / 2, span / 2 * rnd(0.8, 1.2), span / 2 * 0.9 + 0.6);
      mm.compose(ps, q, sc); aim.setMatrixAt(j++, mm);
    }
    pim.count = k; aim.count = j;
    for (const m of [pim, aim]) { m.frustumCulled = false; m.renderOrder = -2.5; this.add(m, W.scroll); }
  }

  buildBloom(x0, x1, tox) {
    const W = this.w;
    // 花弁 1 枚: 根元 (0,0) から +y へ長さ 1。幅 0.34·sin(πy)^0.75。格子で作り、横の位置 aX（−1〜1）と縦 aY を持たせる
    const NY = 22, NX = 4, pos = [], ax = [], ay = [], idx = [];
    for (let j = 0; j <= NY; j++) { const y = j / NY, w = 0.34 * Math.pow(Math.sin(Math.PI * Math.min(y, 0.999) ), 0.75) + 0.02 * (1 - y);
      for (let i = 0; i <= NX; i++) { const u = i / NX * 2 - 1; pos.push(u * w, y, -0.12 * u * u * Math.sin(Math.PI * y)); ax.push(u); ay.push(y); } }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.InstancedBufferGeometry(); g.setIndex(idx);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aX', new THREE.Float32BufferAttribute(ax, 1)); g.setAttribute('aY', new THREE.Float32BufferAttribute(ay, 1));
    this.bloomBeat = { value: 0 };
    const mat = new THREE.ShaderMaterial({ fog: false, toneMapped: false, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uUnit: W.uUnit, uTime: U.time, uTox: { value: tox.clone() }, uBeat: this.bloomBeat },
      vertexShader: `uniform float uUnit; attribute float aX, aY; attribute vec4 aFl; attribute vec2 aPe; uniform float uTime, uBeat; varying float vX, vY, vD, vOpen;
        // aFl = 花の中心 xyz・大きさ、aPe = 花弁の向き（角度）・花の位相
        void main(){
          float open = 0.5 + 0.5 * sin(uTime * 0.21 + aPe.y);                  // 約 30 秒で開いて閉じる
          open = clamp(open + uBeat * 0.05, 0.0, 1.0);
          float fold = mix(1.25, 0.12, open) + 0.25 * aY * aY * (1.0 - open);   // 閉じると手前へ巻き込む（先ほど強く）
          vec3 p = position; p.y *= mix(0.9, 1.05, open);
          float sway = 0.04 * sin(uTime * 0.7 + aPe.x * 3.0 + aY * 2.0);
          vec3 q = vec3(p.x, p.y * cos(fold), p.y * sin(fold) + p.z);           // 根元を軸に手前へ倒す
          float a = aPe.x + sway; vec3 r = vec3(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a), q.z);
          vec4 mv = modelViewMatrix * vec4(aFl.xyz + r * aFl.w, 1.0);
          vX = aX; vY = aY; vD = -mv.z / uUnit; vOpen = open; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uTox; uniform float uBeat; varying float vX, vY, vD, vOpen;
        void main(){
          float ax = abs(vX);
          float edge = smoothstep(0.72, 1.0, ax) * smoothstep(1.0, 0.05, vY);   // ふちに毒の光（先端で消える）
          float vein = exp(-vX * vX * 60.0) * (1.0 - vY) ;                     // 中央の筋
          float side = pow(0.5 + 0.5 * sin(vX * 9.0 + vY * 14.0), 12.0) * 0.4;   // 細い葉脈
          float depth = clamp(exp(-(vD - 90.0) / 70.0), 0.25, 1.0);
          vec3 c = vec3(0.012, 0.004, 0.016) + uTox * (edge * 0.42 + (vein + side * vein) * (0.18 + 0.4 * uBeat) * (0.4 + 0.6 * vOpen));
          float al = (0.82 - 0.25 * vY) * smoothstep(1.0, 0.9, ax);
          gl_FragColor = vec4(c * depth, al); }`,
    });
    const nMax = this.q.petals, fl = [], pe = [];
    let n = 0;
    for (let x = x0 + 30; x < x1 && n + 9 <= nMax; x += rnd(38, 60)) {
      const np = 7 + (Math.random() < 0.4 ? 2 : 0), R = rnd(20, 32), cy = FIELD_H / 2 + rnd(-8, 12), cz = rnd(-80, -125), ph = rnd(0, 6.28), rot = rnd(0, 6.28);
      for (let k = 0; k < np; k++) { fl.push(x, cy, cz, R * rnd(0.85, 1.1)); pe.push(rot + k / np * Math.PI * 2 + rnd(-0.08, 0.08), ph + k * 0.05); n++; }
    }
    g.setAttribute('aFl', new THREE.InstancedBufferAttribute(new Float32Array(fl), 4)); g.setAttribute('aPe', new THREE.InstancedBufferAttribute(new Float32Array(pe), 2));
    g.instanceCount = n;
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = -2.6; this.add(mesh, W.scroll);
  }

  buildArk(x0, x1, tox) {
    const W = this.w, hull = new THREE.Color(0x2c2620), lamp = new THREE.Color(0xffa850), rust = tox.clone().lerp(new THREE.Color(0xff6a20), 0.5);
    const mat = new THREE.ShaderMaterial({ fog: false, toneMapped: false,
      uniforms: { uUnit: W.uUnit, uTime: U.time, uHull: { value: hull }, uLamp: { value: lamp }, uRust: { value: rust } },
      vertexShader: `uniform float uUnit; varying vec3 vN; varying vec3 vL; varying float vD, vId, vWy; varying vec3 vS;
        void main(){ vWy = (modelMatrix * instanceMatrix * vec4(position, 1.)).y; mat4 mvI = modelViewMatrix * instanceMatrix; vec4 mv = mvI * vec4(position, 1.); vN = normalize(mat3(mvI) * normal);
          vS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vL = position * vS; // 船体の中の位置（u）
          vD = -mv.z / uUnit; vId = instanceMatrix[3].x * 0.37 + instanceMatrix[3].y; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uTime; uniform vec3 uHull, uLamp, uRust; varying vec3 vN; varying vec3 vL; varying float vD, vId, vWy; varying vec3 vS;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main(){ vec3 n = normalize(vN); float lit = 0.35 + 0.65 * smoothstep(-0.5, 1.0, n.y * 0.7 + n.z * 0.4);
          vec3 c = uHull * lit;
          // 下から照り返す毒の光（船体の下半分をうっすら浮かせる）と、外板の継ぎ目
          c += uRust * 0.06 * smoothstep(vS.y * 0.5, -vS.y * 0.5, vL.y);
          c *= 0.82 + 0.18 * step(0.06, fract(vL.x / 3.6)) * step(0.06, fract(vL.y / 2.2 + 0.5));
          // 窓: 手前の面にだけ 1.8u × 1.1u の格子。生きている窓は 3 割弱、ときどきちらつく
          if (n.z > 0.5) { vec2 g = vec2(vL.x / 1.8, vL.y / 1.1); vec2 id = floor(g); vec2 f = fract(g);
            float win = step(0.25, f.x) * step(f.x, 0.75) * step(0.3, f.y) * step(f.y, 0.7) * step(abs(vL.y), vS.y * 0.5 - 0.6);
            float on = step(0.72, h(id + vId)); float fl = 0.75 + 0.25 * sin(uTime * (3.0 + 9.0 * h(id * 1.7)) + h(id) * 6.0); fl *= step(0.08, fract(uTime * 0.13 + h(id * 3.1)));
            c += uLamp * win * on * fl * 1.3;
            // 錆の筋（上から垂れる）
            c += uRust * 0.05 * pow(0.5 + 0.5 * sin(vL.x * 3.7 + h(vec2(floor(vL.x * 1.2), vId)) * 6.0), 30.0) * smoothstep(-vS.y * 0.5, vS.y * 0.5, vL.y); }
          // 上辺の縁だけ毒の光（黒い空に船体の輪郭を浮かせる）
          // 自走 74: 甲板の面全体が光って平らな黄色の板に見えたので、光るのは「手前の面の上の帯」と「甲板の手前のふち」だけ。甲板そのものは暗い鉄に
          float rim = step(0.5, n.z) * smoothstep(vS.y * 0.5 - 0.5, vS.y * 0.5, vL.y) + step(0.5, n.y) * smoothstep(vS.z * 0.5 - 0.45, vS.z * 0.5, vL.z);
          if (n.y > 0.5) c *= 0.55;
          c += uRust * 0.34 * min(rim, 1.0);
          // 甲板の作業灯（上の面に点々と並ぶ白い灯）
          if (n.y > 0.5) { float lx = fract(vL.x / 2.4); c += vec3(1.0, 0.85, 0.6) * 1.6 * smoothstep(0.08, 0.0, abs(lx - 0.5) * 2.4) * smoothstep(0.35, 0.0, abs(vL.z)) * step(0.5, h(vec2(floor(vL.x / 2.4), vId))); }
          float depth = clamp(exp(-(vD - 55.0) / 55.0), 0.3, 1.0);
          // 自走 74: 沈んだ部分は下の濁り（毒の泥）に溶ける。盤面の下端（y≈0）より下ほど暗く、窓の灯も沈む
          float silt = smoothstep(-9.0, 1.5, vWy);
          gl_FragColor = vec4(c * depth * 0.62 * (0.12 + 0.88 * silt) + uRust * (0.012 + 0.02 * (1.0 - silt)), 1.0); }`, /* 自走 63: 遠くの霞（毒の色の薄い膜）をかけて奥にあると読ませる */
    });
    const box = new THREE.BoxGeometry(1, 1, 1), N = this.q.arkParts, im = new THREE.InstancedMesh(box, mat, N);
    const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), v = new THREE.Vector3();
    const beacons = [], bph = []; let k = 0;
    for (let x = x0 + 20; x < x1 && k < N - 6; x += rnd(30, 48)) {
      // 1 隻: 傾いて半分沈んだ長い船体＋甲板の塔 2〜4 本
      const z = rnd(-34, -55), L = rnd(26, 40), H = rnd(5, 8), tilt = rnd(-0.32, 0.32), sink = rnd(-11, -6), cx = x, cy = sink + H * 0.5;
      const qq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rnd(-0.15, 0.15), tilt));
      const put = (lx, ly, sx, sy, sz) => { if (k >= N) return null; v.set(lx, ly, 0).applyQuaternion(qq); ps.set(cx + v.x, cy + v.y, z); sc.set(sx, sy, sz); mm.compose(ps, qq, sc); im.setMatrixAt(k++, mm); return ps.clone(); };
      put(0, 0, L, H, 6); put(L * 0.5 + 2, -H * 0.15, 4, H * 0.7, 5); // 船体と細くなる艦首
      const nT = 2 + Math.floor(Math.random() * 3);
      for (let t = 0; t < nT; t++) {
        const tx = rnd(-L * 0.4, L * 0.3), th = rnd(3, 7), tw = rnd(1.5, 3.2);
        put(tx, H / 2 + th / 2, tw, th, rnd(1.5, 3));
        const top = put(tx + rnd(-0.3, 0.3), H / 2 + th + 1.5, 0.15, 3, 0.15); // アンテナ
        if (top) { v.set(0, 1.5, 0).applyQuaternion(qq); beacons.push(top.x + v.x, top.y + v.y, z + 0.2); bph.push(Math.random()); }
      }
    }
    im.count = k; im.frustumCulled = false; im.renderOrder = -2.5; this.add(im, W.scroll);
    // 標識灯: 赤くゆっくり明滅（1.6〜2.6 秒周期、灯るのは周期の 15%）
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(beacons, 3)); g.setAttribute('aPh', new THREE.Float32BufferAttribute(bph, 1));
    const pm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
      uniforms: { uTime: U.time, uVH: W.uVHu },
      vertexShader: 'attribute float aPh; uniform float uTime, uVH; varying float vA; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv; float p = fract(uTime / (1.6 + aPh) + aPh); vA = exp(-pow((p - 0.07) / 0.05, 2.0)); gl_PointSize = uVH * 0.9 / -mv.z; }',
      fragmentShader: 'varying float vA; void main(){ vec2 d = gl_PointCoord*2.-1.; float a = exp(-dot(d,d)*4.0); gl_FragColor = vec4(vec3(1.6,0.18,0.12)*a*vA, a*vA); }' });
    const pts = new THREE.Points(g, pm); pts.frustumCulled = false; pts.renderOrder = -2; this.add(pts, W.scroll);
  }

  // 自走 128: 第 3 面の中景（盤面から 9〜26u 奥）。tools/layers.mjs で描く深さごとに測ると、第 3 面だけ中の層が空（大画面 平均 1.5・上位 5% 0、VR 0.7/0）で、
  // 明るさが 奥 > 中 < 手前 と途切れていた。沈んだ艦から剥がれて漂う鉄骨（トラスの梁。長い軸のまわりにゆっくり回る）と外板の破片を置き、奥の艦と手前の地形のあいだを埋める
  buildDebris(x0, x1, tox) {
    const W = this.w, N = this.q.arkDebris || 0; if (!N) return;
    const geo = new THREE.InstancedBufferGeometry().copy(new THREE.BoxGeometry(1, 1, 1));
    const spin = new Float32Array(N * 3); const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), ps = new THREE.Vector3(), sc = new THREE.Vector3();
    const mat = new THREE.ShaderMaterial({ fog: false, toneMapped: false, side: THREE.DoubleSide,
      uniforms: { uUnit: W.uUnit, uTime: U.time, uHull: { value: new THREE.Color(0x5e4e40) }, uRust: { value: tox.clone().lerp(new THREE.Color(0xff6a20), 0.55) } },
      vertexShader: `attribute vec3 aSpin; uniform float uUnit, uTime; varying vec3 vN, vL; varying float vD, vK; varying vec3 vS;
        void main(){ float a = aSpin.z > 0.5 ? 0.0 : uTime * aSpin.x + aSpin.y; float c = cos(a), s = sin(a);
          vec3 p = vec3(position.x, c * position.y - s * position.z, s * position.y + c * position.z); vec3 nn = vec3(normal.x, c * normal.y - s * normal.z, s * normal.y + c * normal.z);
          mat4 mvI = modelViewMatrix * instanceMatrix; vec4 mv = mvI * vec4(p, 1.); vN = normalize(mat3(mvI) * nn);
          vS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vL = position * vS; vK = aSpin.z;
          vD = -mv.z / uUnit; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uHull, uRust; varying vec3 vN, vL; varying float vD, vK; varying vec3 vS;
        void main(){ vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
          // 梁（vK=0）は側面をトラスの格子に抜く（縁の枠＋斜めの筋）。外板（vK=1）は抜かずに継ぎ目だけ
          if (vK < 0.5 && abs(vL.x) < vS.x * 0.5 - 0.05) { float u = fract(vL.x / 1.3); float w = abs(vL.y) > abs(vL.z) ? vL.y / vS.y : vL.z / vS.z; float v = w + 0.5;
            if (abs(vL.y) < vS.y * 0.5 - 0.01 || abs(vL.z) < vS.z * 0.5 - 0.01) { float tv = abs(vL.y) < vS.y * 0.5 - 0.01 ? vL.y / vS.y + 0.5 : vL.z / vS.z + 0.5;
              if (tv > 0.17 && tv < 0.83 && u > 0.08 && abs(u - tv) > 0.08) discard; } }
          float lit = 0.3 + 0.7 * smoothstep(-0.6, 1.0, n.y * 0.75 + n.z * 0.35);
          vec3 c = uHull * lit;
          if (vK > 0.5) c *= 0.85 + 0.15 * step(0.05, fract(vL.x / 2.0)) * step(0.05, fract(vL.y / 1.4));
          // 外板の破片には艦の窓が残る（2 割弱がまだ琥珀に灯る。奥の艦と同じ灯の色で「剥がれた船体」と読ませる）
          if (vK > 0.5 && abs(n.z) > 0.5) { vec2 g = vec2(vL.x / 1.1, vL.y / 0.8); vec2 id = floor(g), f = fract(g);
            float win = step(0.28, f.x) * step(f.x, 0.72) * step(0.3, f.y) * step(f.y, 0.7) * step(abs(vL.x), vS.x * 0.5 - 0.3) * step(abs(vL.y), vS.y * 0.5 - 0.3);
            c += vec3(1.0, 0.62, 0.28) * win * step(0.82, fract(sin(dot(id + vec2(vS.x * 7.3, vS.y * 3.1), vec2(127.1, 311.7))) * 43758.5453)) * 0.9; }
          c += uRust * 0.05 * smoothstep(0.2, -0.9, n.y);                     // 下から照り返す毒の光
          c += uRust * 0.42 * pow(max(n.y, 0.0), 3.0);                                // 上を向いた面に錆の照り
          c += uRust * 0.28 * pow(1.0 - abs(n.z), 4.0) * step(0.0, n.y);          // 輪郭の上側に細い毒の光（黒い空から形を浮かせる）
          float depth = clamp(exp(-(vD - 42.0) / 40.0), 0.45, 1.0);
          gl_FragColor = vec4(c * depth + uRust * 0.008, 1.0); }`,
    });
    const im = new THREE.InstancedMesh(geo, mat, N); let k = 0;
    for (let x = x0 + 10; x < x1 && k < N; x += rnd(4, 9)) {
      const beam = Math.random() < 0.62, z = rnd(-26, -9), y = rnd(-3, FIELD_H + 3);
      if (beam) { const L = rnd(5, 13), t = rnd(0.6, 1.0); sc.set(L, t, t); e.set(0, rnd(-0.5, 0.5), rnd(-1.2, 1.2)); }
      else { sc.set(rnd(2.5, 5.5), rnd(1.8, 3.8), 0.18); e.set(rnd(-0.8, 0.8), rnd(-0.9, 0.9), rnd(-3.1, 3.1)); }
      q.setFromEuler(e); ps.set(x, y, z); mm.compose(ps, q, sc); im.setMatrixAt(k, mm);
      spin[k * 3] = rnd(0.04, 0.16) * (Math.random() < 0.5 ? -1 : 1); spin[k * 3 + 1] = rnd(0, 6.28); spin[k * 3 + 2] = beam ? 0 : 1; k++;
    }
    geo.setAttribute('aSpin', new THREE.InstancedBufferAttribute(spin, 3));
    im.count = k; im.frustumCulled = false; im.renderOrder = -2.4; this.add(im, W.scroll);
  }

  // 毎フレーム。s: ゲーム状態、scroll: 補間したスクロール量
  update(dt, s, scroll) {
    const W = this.w, t = W.t, st = this.st; if (!st) return;
    // 毒の稲妻（星雲の奥で光り、霧と照明が一瞬明るむ）
    this.nextBolt -= dt;
    if (this.nextBolt <= 0) { this.flash = 1; this.flashT = 0; this.nextBolt = rnd(6, 14); }
    if (this.flash > 0) { this.flashT += dt; this.flash = Math.max(0, Math.exp(-this.flashT * 7) * (0.7 + 0.3 * Math.sin(this.flashT * 90))); }
    const beat = st.palette.quake ? heartbeat(t) : 0;
    if (this.bloomBeat) this.bloomBeat.value = beat;
    // ボス戦は暗く沈み、赤黒く脈打つ
    this.dark += ((s.boss && !s.boss.dying ? 1 : 0) - this.dark) * (1 - Math.exp(-1.5 * dt));
    // 登場の見せ場: WARNING の間（ボスの無敵が解けるまで）は画面がさらに深く沈み、ボスは影の中から現れる
    this.intro = (this.intro || 0) + (((s.boss && !s.boss.roared && !s.boss.dying) ? 1 : 0) - (this.intro || 0)) * (1 - Math.exp(-(s.boss && !s.boss.roared ? 2.5 : 6) * dt));
    // 第 2 形態: 赤い脈が速く強く（自走 46）
    this.rage = (this.rage || 0) + (((s.boss && s.boss.phase2 && !s.boss.dying) ? 1 : 0) - (this.rage || 0)) * (1 - Math.exp(-2 * dt));
    const pulse = this.dark * (0.5 + 0.5 * Math.sin(t * (2.4 + 3.2 * this.rage))) * (1 + this.rage);
    for (const m of this.fogMats) { m.uniforms.uFlash.value = this.flash; m.uniforms.uBeat.value = beat; }
    const sink = 1 - 0.6 * this.intro; // 登場中は世界が沈む（ボスは影の中）
    if (this.sky) this.sky.material.color.setScalar((1 + this.flash * 1.8 + beat * 0.25) * (1 - this.dark * 0.35) * sink);
    // 照明: 薄暗いゆらぎ＋稲妻＋心拍＋ボスの赤
    const flick = 0.92 + 0.05 * Math.sin(t * 1.3) + 0.03 * Math.sin(t * 5.1 + 1.7);
    W.hemi.intensity = W.baseHemi * flick * (1 - this.dark * 0.35) * sink + this.flash * 0.6 + beat * 0.25;
    W.under.intensity = (1.2 + beat * 0.8 + pulse * 0.6) * sink + this.flash * 1.2;
    W.key.intensity = 1.7 * (1 - 0.75 * this.intro) + this.flash * 0.8;
    W.under.color.copy(this.toxC).lerp(new THREE.Color(0xff1030), Math.min(1, this.dark * 0.6 + this.rage * 0.35));
    if (W.darkSB) { // 煙の下側の照り返し（自走 65）。自走 77: 紫・赤は同じ強さでも緑の 1/3 ほどにしか見えないので、色の明るさ（輝度）で揃える（最大 2 倍）
      const c = W.under.color, lc = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, k = Math.min(2, Math.max(1, 0.7 / Math.max(lc, 1e-3)));
      W.darkSB.mat.uniforms.uUnder.value.copy(c).multiplyScalar(0.22 * W.under.intensity * k); }
    W.rim.intensity = 1.0 * sink + this.flash * 1.5;
    if (W.fog) W.fog.color.copy(this.fogC).lerp(new THREE.Color(0x120004), this.dark * 0.7).multiplyScalar(1 + beat * 0.6 + this.flash * 2);
    if (W.veinMul) W.veinMul.value = 1 + beat * 1.6 + this.flash * 0.8;
    // 画面の中の現象（盤面座標の粒子。スクロールと一緒に流れる）
    const P = W.parts, sp = s.scrollSpeed || 0, tox = [this.toxC.r * 1.6, this.toxC.g * 1.6, this.toxC.b * 1.6];
    // 天井からの毒の滴
    if (st.top.length && Math.random() < dt * this.q.dripRate) {
      const x = rnd(1, FIELD_W - 1), c = ceilAt(st, x + scroll);
      if (c < FIELD_H + 0.3 && c > 2) P.spawn({ x, y: c - 0.15, z: rnd(-0.5, 1), vx: -sp, vy: -0.2, vz: 0, grav: -9, life: 1.4, t: 0, w: 0.12, h: 0, r: tox[0], g: tox[1], b: tox[2], sh: 0, drag: 1 });
    }
    // 床からの泡（肉の面と花芯）
    if ((st.id === 2 || st.id === 4) && st.bottom.length && Math.random() < dt * this.q.bubbleRate) {
      const x = rnd(1, FIELD_W - 1), f = floorAt(st, x + scroll);
      if (f > -0.3 && f < FIELD_H - 2) P.spawn({ x, y: f + 0.1, z: rnd(-0.5, 1.2), vx: -sp + rnd(-0.2, 0.2), vy: rnd(0.6, 1.4), vz: 0, life: rnd(1.2, 2.2), t: 0, w: rnd(0.15, 0.32), h: 0, r: tox[0] * 0.6, g: tox[1] * 0.6, b: tox[2] * 0.6, sh: 2, drag: 0.99 });
    }
    // 床を這う毒の霞
    this.mistT -= dt;
    if (st.bottom.length && this.mistT <= 0) {
      this.mistT = this.q.mistGap;
      const x = rnd(0, FIELD_W + 4), f = floorAt(st, x + scroll);
      if (f > -1.5 && f < FIELD_H - 2) P.spawn({ x, y: f + rnd(0.2, 0.9), z: rnd(0.3, 1.5), vx: -sp * 0.95 + rnd(-0.3, 0.1), vy: rnd(0, 0.15), vz: 0, life: rnd(2.5, 4), t: 0, w: rnd(2.5, 4.5), h: 0, r: tox[0] * 0.12, g: tox[1] * 0.12, b: tox[2] * 0.12, sh: 3, drag: 1, grow: 0.6, fade: true });
    }
    // 手前を横切る黒い靄（大画面のみ。暗さと奥行きを強める）
    if (this.q.wisps) {
      this.wispT -= dt;
      if (this.wispT <= 0) { this.wispT = rnd(1.5, 4); W.smoke.spawn({ x: FIELD_W + 6, y: rnd(-2, FIELD_H + 2), z: 3.2, vx: -rnd(2.5, 4.5), vy: rnd(-0.2, 0.2), vz: 0, life: 14, t: 0, w: rnd(7, 13), h: 0, r: 0.0, g: 0.0, b: 0.0, a: 0.45, sh: 3, drag: 1, fade: true }); }
    }
  }
}
