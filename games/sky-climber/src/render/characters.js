// Sky Climber VR — キャラクター（第 3 版・写実寄り）: 人体の比率と顔の造作を持つ骨格入りモデル（tools/build-characters.mjs で生成）、
// 手続きの材質（しわ・縫い目・毛の流れ・毛穴・焼き込みの陰）、眼球と表情の変形、ばねでつないだ動き。改善項目の一覧は docs/CHARACTER.md。
import * as THREE from 'three';
import { makeFabricNormal } from './textures.js';
import { makeRigged, aimBone, setWorldQuat, worldPos, Spring3, Spring1, loadModels, getModel } from './rig.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
export const MODEL_NAMES = ['climber', 'gloveL', 'gloveR', 'resident-oyaji', 'resident-obachan', 'bird'];
export const loadCharacterModels = () => loadCharacterModelsAndDetail();

function ellipsoid(rx, ry, rz, ws = 24, hs = 16) { const g = new THREE.SphereGeometry(1, ws, hs); g.scale(rx, ry, rz); return g; }
function lathe(len, r0, r1, seg = 20) {
  const out = []; for (let k = 0; k <= 4; k++) { const a = (k / 4) * Math.PI / 2; out.push(new THREE.Vector2(Math.sin(a) * r0, -Math.cos(a) * r0 * 0.6)); }
  for (let i = 1; i < 10; i++) { const t = i / 10; out.push(new THREE.Vector2((r0 + (r1 - r0) * t) * (1 + 0.05 * Math.sin(t * Math.PI)), t * len)); }
  for (let k = 4; k >= 0; k--) { const a = (k / 4) * Math.PI / 2; out.push(new THREE.Vector2(Math.sin(a) * r1, len + Math.cos(a) * r1 * 0.6)); }
  return new THREE.LatheGeometry(out, seg);
}
// 2 ボーン IK。中間関節（肘・膝）の位置を返す
export function solveTwoBone(a, b, root, target, pole) {
  const d = target.clone().sub(root); const len = d.length();
  const L = Math.min(a + b - 1e-3, Math.max(Math.abs(a - b) + 1e-3, len));
  const dir = len > 1e-6 ? d.multiplyScalar(1 / len) : V(0, -1, 0);
  const cosA = (a * a + L * L - b * b) / (2 * a * L), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const pv = pole.clone().sub(root); pv.sub(dir.clone().multiplyScalar(pv.dot(dir))); if (pv.lengthSq() < 1e-8) pv.set(0, 0, 1); pv.normalize();
  return { mid: root.clone().add(dir.clone().multiplyScalar(a * cosA)).add(pv.clone().multiplyScalar(a * sinA)), end: root.clone().add(dir.multiplyScalar(L)), bend: pv };
}

// ---- 材質（第 3 版・写実寄り） ----
// 細部の色と凹凸（しわ・縫い目・毛の流れ・毛穴）は、結合姿勢の座標（vBind）からシェーダーで作る。境目は fwidth で 1 画素ぶんぼかす。
// 陰（AO）はモデル生成時に距離場から焼き込んだ値（aAO）。肌は視線のふちに赤みの回り込み（皮下散乱の近似）を足す。
const lin = (h) => { const c = new THREE.Color(h).convertSRGBToLinear(); return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`; };
const GLSL_LIB = `
float edge(float d){ float w = fwidth(d) * 1.2 + 1e-5; return 1.0 - smoothstep(-w, w, d); }
float h13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm3(vec3 p){ return vn(p) * 0.5 + vn(p * 2.03) * 0.25 + vn(p * 4.01) * 0.125; }
vec3 bumpN(vec3 n, vec3 vp, float h){ vec3 dpx = dFdx(vp), dpy = dFdy(vp); float hx = dFdx(h), hy = dFdy(h); vec3 r1 = cross(dpy, n), r2 = cross(n, dpx); float det = dot(dpx, r1); vec3 g = sign(det) * (hx * r1 + hy * r2); return normalize(abs(det) * n - g); }
`;
// opts: { color: 色のコード, bump: 高さ bumpH(m) を決めるコード, rim: ふちの光 [色, 強さ, 鋭さ], uniforms, ao: AO の効き }
function withDetail(mat, key, opts = {}) {
  const uniforms = opts.uniforms || {};
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    const decl = 'varying vec3 vBind; varying float vAO;\n' + Object.entries(uniforms).map(([k, u]) => `uniform ${u.value.isVector3 ? 'vec3' : 'float'} ${k};`).join('\n');
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAO; varying vec3 vBind; varying float vAO;' ).replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position; vAO = aAO;' );
    let f = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + decl + GLSL_LIB)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (opts.color || '') + `\n diffuseColor.rgb *= mix(1.0, vAO, ${(opts.ao ?? 0.8).toFixed(2)});`);
    if (opts.bump) f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ float bumpH = 0.0; ' + opts.bump + ' normal = bumpN(normal, -vViewPosition, bumpH); }');
    if (opts.rim) f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n{ float rimV = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), ${opts.rim[2].toFixed(1)}); totalEmissiveRadiance += diffuseColor.rgb * ${opts.rim[0]} * rimV * ${opts.rim[1].toFixed(3)} * vAO; }`);
    sh.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => 'detail3-' + key;
  return mat;
}
let detailData = null;
const v3 = (a) => ({ value: new THREE.Vector3(...a) });
// 頭の基準座標 h（顔が -z、首の上端が原点）を作るコード
const HEADC = 'vec3 h = vBind - uHead; h.z *= -uFront;';
function skinMaterial(key, headPos, front, o = {}) {
  const LIP = lin(o.lip ?? 0xb36a5c), IN = lin(0x3a1512), RED = lin(0xd9705c), SH = lin(o.shadow ?? 0x7d6a66), SOCK = lin(0x8a4f44);
  return withDetail(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.52, sheen: 0.18, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffb199), specularIntensity: 0.6 }), 'skin-' + key, {
    uniforms: { uHead: v3(headPos), uFront: { value: front } }, ao: 0.9,
    rim: ['vec3(1.0, 0.28, 0.18)', 0.28, 2.6],
    color: `{ ${HEADC}
      float tone = fbm3(vBind * 60.0); diffuseColor.rgb *= 0.94 + 0.12 * tone;                                   // 肌のむら
      float inHead = step(length(h - vec3(0.0, 0.08, 0.0)), 0.16); float face = step(h.z, -0.02) * inHead;
      float lips = (1.0 - smoothstep(0.75, 1.0, length(vec2(h.x / 0.0235, (h.y - 0.0378) / 0.0115)))) * step(h.z, -0.078) * face;
      diffuseColor.rgb = mix(diffuseColor.rgb, ${LIP}, lips * 0.62);
      // 口の中: 焼き込みの陰（くぼみほど暗い）でなめらかに暗くする。座標のしきい値で塗るとギザギザになるため
      float inside = smoothstep(0.3, 0.7, 1.0 - vAO) * (1.0 - smoothstep(0.022, 0.03, abs(h.x))) * (1.0 - smoothstep(0.012, 0.02, abs(h.y - 0.0378))) * step(h.z, -0.05) * step(-0.1, h.z) * inHead;
      diffuseColor.rgb = mix(diffuseColor.rgb, ${IN}, inside);
      float red = 0.0; red += 0.5 * exp(-dot(h - vec3(0.0, 0.068, -0.108), h - vec3(0.0, 0.068, -0.108)) / 0.00035);  // 鼻先
      red += 0.42 * exp(-pow(length(vec3(abs(h.x) - 0.046, h.y - 0.074, h.z + 0.068)), 2.0) / 0.0007);               // ほお
      red += 0.45 * exp(-pow(length(vec3(abs(h.x) - 0.079, h.y - 0.085, h.z - 0.012)), 2.0) / 0.0006);               // 耳
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ${RED} * 1.9, clamp(red, 0.0, 1.0) * inHead * ${(o.blush ?? 0.32).toFixed(2)});
      float sock = (1.0 - smoothstep(0.6, 1.05, length(vec2((abs(h.x) - 0.0318) / 0.0175, (h.y - 0.103) / 0.0095)))) * step(-0.1, h.z) * step(h.z, -0.06) * (1.0 - vAO * vAO) * inHead;
      diffuseColor.rgb = mix(diffuseColor.rgb, ${SOCK}, clamp(sock * 1.4, 0.0, 0.8));                               // まぶたの裏・目頭
      float beard = smoothstep(0.075, 0.05, h.y) * smoothstep(-0.03, -0.06, h.z) * smoothstep(-0.04, -0.01, h.y) * (1.0 - lips) * face;
      beard = max(beard, (1.0 - smoothstep(0.6, 1.0, length(vec2(h.x / 0.03, (h.y - 0.054) / 0.011)))) * step(h.z, -0.08) * inHead);
      diffuseColor.rgb = mix(diffuseColor.rgb, ${SH}, beard * ${(o.beard ?? 0.16).toFixed(2)} * (0.6 + 0.8 * vn(vBind * 900.0)));  // ひげの剃りあと
    }`,
    bump: `{ ${HEADC} bumpH += (vn(vBind * 1400.0) - 0.5) * 0.00012;                                                // 毛穴
      bumpH -= step(length(h - vec3(0.0, 0.08, 0.0)), 0.16) * ${(o.age ?? 0).toFixed(2)} * 0.0009 * (smoothstep(0.35, 0.0, abs(fract(h.y * 95.0 + vn(vBind * 40.0) * 1.5) - 0.5)) * step(0.13, h.y) * step(h.z, -0.06)    // 額のしわ
        + smoothstep(0.004, 0.0, abs(length(vec2(abs(h.x) - 0.018, h.y - 0.05)) - 0.022)) * step(h.z, -0.07) * step(h.y, 0.066));                                          // ほうれい線
    }`,
  });
}
export function makeMaterials() {
  const weave = makeFabricNormal(256, 'weave'), knit = makeFabricNormal(256, 'knit');
  weave.repeat.set(6, 6); knit.repeat.set(9, 9);
  const P = (o) => new THREE.MeshPhysicalMaterial({ vertexColors: true, ...o });
  const d = detailData || { armL: [[-0.186, 1.425, 0], [-0.5, 0.99, 0]], armR: [[0.186, 1.425, 0], [0.5, 0.99, 0]], head: [0, 1.535, 0], kneeL: [-0.098, 0.508, -0.012], kneeR: [0.098, 0.508, -0.012], elbowL: [-0.35, 1.19, 0], elbowR: [0.35, 1.19, 0] };
  const W = lin(0xf2f0ea), CH = lin(0x2d3138), CH2 = lin(0x1f2227), YE = lin(0xf2b61c), OR = lin(0xe8622a), MET = lin(0xaab0b6), BK = lin(0x16171a), RD = lin(0xc8281f), GRY = lin(0x8c96a2), DG = lin(0x3a3d42), PINK = lin(0xf4c4d6);
  const ARM = `float armT = -1.0, armC = 0.0, armL = 1.0;
        for (int i = 0; i < 2; i++) { vec3 a = i == 0 ? uArmL0 : uArmR0, b = i == 0 ? uArmL1 : uArmR1; float sg = i == 0 ? -1.0 : 1.0; vec3 ax = normalize(b - a); float t = dot(vBind - a, ax), L = length(b - a);
          vec3 rdv = vBind - a - ax * t; if (t > 0.03 && t < L + 0.03 && length(rdv) < 0.085 && abs(vBind.x) > 0.17) { armT = t; armL = L; armC = dot(normalize(rdv), normalize(vec3(sg * cos(0.62), sin(0.62), 0.0))); } }`;
  const armU = { uArmL0: v3(d.armL[0]), uArmL1: v3(d.armL[1]), uArmR0: v3(d.armR[0]), uArmR1: v3(d.armR[1]) };
  return {
    skin: skinMaterial('climber', d.head, -1, { beard: 0.14 }),
    skinOyaji: skinMaterial('oyaji', [0, 0.5, 0], 1, { beard: 0.42, age: 1, blush: 0.85, lip: 0x9c5a4e }),
    skinObachan: skinMaterial('obachan', [0, 0.5, 0], 1, { beard: 0.0, age: 0.6, blush: 0.6, lip: 0xc2485a }),
    hair: withDetail(P({ roughness: 0.42, sheen: 0.5, sheenRoughness: 0.35, sheenColor: new THREE.Color(0x8a6a55), clearcoat: 0.15, clearcoatRoughness: 0.5 }), 'hair', { ao: 0.75,
      color: `{ float st = vn(vec3(vBind.x * 420.0, vBind.y * 60.0 - vBind.z * 30.0, vBind.z * 60.0)); diffuseColor.rgb *= 0.75 + 0.6 * st; }`,
      bump: `bumpH += vn(vec3(vBind.x * 520.0, vBind.y * 70.0 - vBind.z * 35.0, vBind.z * 70.0)) * 0.0011 + vn(vBind * 90.0) * 0.0012;` }),
    band: withDetail(P({ roughness: 0.75, normalMap: knit, normalScale: new THREE.Vector2(0.5, 0.5), sheen: 0.3, sheenColor: new THREE.Color(0xffffff) }), 'band', { ao: 0.6 }),
    jacket: withDetail(P({ roughness: 0.62, normalMap: weave, normalScale: new THREE.Vector2(0.35, 0.35), sheen: 0.25, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffd9d0), clearcoat: 0.08, clearcoatRoughness: 0.6 }), 'jacket', { uniforms: armU, rim: ['vec3(1.0,0.9,0.85)', 0.06, 3.0],
      color: `{ ${ARM}
        float torso = step(armT, -0.5);
        float yoke = torso * edge(1.432 - abs(vBind.x) * 0.06 - vBind.y);                                   // 肩のヨーク（紺）
        /* 324 回目: 白いヨークが夕日・ネオンで肌色に染まり、袖なしで肩が出ているように見えた（rv7: 上半身が裸に見える）→ ヨークを紺に、切替の線を白に（首の白い襟はそのまま） */
        diffuseColor.rgb = mix(diffuseColor.rgb, ${lin(0x26344d)}, yoke);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${W}, torso * edge(abs(1.428 - abs(vBind.x) * 0.06 - vBind.y) - 0.0035));   // ヨークの切替の線（白）
        float side = torso * edge(0.118 - abs(vBind.x)) * edge(vBind.y - 1.33) * edge(1.02 - vBind.y);     // 脇のパネル
        diffuseColor.rgb = mix(diffuseColor.rgb, ${CH}, side);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${CH}, edge(vBind.y - 1.022) * torso);                     // 裾
        if (vBind.y > 1.445 && abs(vBind.x) < 0.09) diffuseColor.rgb = mix(diffuseColor.rgb, ${CH}, edge(1.475 - vBind.y) * 0.0 + edge(abs(vBind.y - 1.5) - 0.006) * 0.0);
        if (armT > 0.0) {
          diffuseColor.rgb = mix(diffuseColor.rgb, ${W}, edge(0.955 - armC) * edge(armT - armL * 0.86));       // 袖の白い線
          diffuseColor.rgb = mix(diffuseColor.rgb, ${CH}, edge(armL * 0.86 - armT));                           // 袖口
          diffuseColor.rgb = mix(diffuseColor.rgb, ${YE}, edge(abs(armT - armL * 0.845) - 0.006));            // 反射テープ
          diffuseColor.rgb = mix(diffuseColor.rgb, ${CH}, edge(armC + 0.6) * edge(armT - armL * 0.86));     // 腕の内側
        }
        if (vBind.z < -0.04 && vBind.y > 1.022 && vBind.y < 1.5) {                                           // ファスナー
          diffuseColor.rgb = mix(diffuseColor.rgb, ${CH2}, edge(abs(vBind.x) - 0.008));
          diffuseColor.rgb = mix(diffuseColor.rgb, ${MET}, edge(abs(vBind.x) - 0.0026) * step(0.45, fract(vBind.y * 260.0)));
        }
        float logo = length(vec2(vBind.x - 0.078, vBind.y - 1.335)); if (vBind.z < -0.03) diffuseColor.rgb = mix(diffuseColor.rgb, ${YE}, edge(abs(logo - 0.016) - 0.0035) + edge(logo - 0.006)); // 胸のマーク
      }`,
      bump: `{ ${ARM}
        float n1 = fbm3(vBind * 28.0);
        bumpH += (fbm3(vBind * 55.0) - 0.5) * 0.0022;                                                         // 布のたるみ
        bumpH += sin(vBind.y * 150.0 + n1 * 9.0) * 0.0014 * smoothstep(1.2, 1.08, vBind.y) * step(armT, -0.5); // 腰まわりの横じわ
        if (armT > 0.0) { float el = armT - armL * 0.53; bumpH += sin(armT * 260.0 + n1 * 7.0 + armC * 2.0) * 0.0016 * exp(-el * el / 0.004);   // 肘のしわ
          bumpH += sin(armT * 180.0 + n1 * 6.0) * 0.001 * smoothstep(0.1, 0.0, armT); }                         // 脇・肩のしわ
        bumpH -= 0.0012 * edge(abs(abs(vBind.x) - 0.008) - 0.0012) * step(vBind.z, -0.04);                      // ファスナーの溝
      }` }),
    pants: withDetail(P({ roughness: 0.82, normalMap: weave, normalScale: new THREE.Vector2(0.5, 0.5), sheen: 0.15, sheenColor: new THREE.Color(0xa0a8b8) }), 'pants', { uniforms: { uKneeL: v3(d.kneeL), uKneeR: v3(d.kneeR) },
      color: `{ float kd = min(length((vBind - uKneeL) * vec3(1.0, 0.75, 1.0)), length((vBind - uKneeR) * vec3(1.0, 0.75, 1.0)));
        diffuseColor.rgb = mix(diffuseColor.rgb, ${CH2}, edge(kd - 0.075) * step(vBind.z, 0.012));               // 膝の補強
        diffuseColor.rgb = mix(diffuseColor.rgb, ${CH2}, edge(abs(length(vec2(abs(vBind.x) - 0.155, vBind.y - 0.985)) - 0.075) - 0.0018) * step(vBind.z, -0.02) * step(vBind.y, 0.96)); // ポケット口
        diffuseColor.rgb = mix(diffuseColor.rgb, ${RD}, edge(abs(abs(vBind.x) - 0.168 + (0.9 - vBind.y) * 0.075) - 0.0022) * step(abs(vBind.z), 0.03) * step(0.2, vBind.y) * step(vBind.y, 0.9) * 0.9); // 脇の細い線
        diffuseColor.rgb *= 0.9 + 0.2 * fbm3(vBind * 40.0); }`,
      bump: `{ float n1 = fbm3(vBind * 24.0); bumpH += (fbm3(vBind * 48.0) - 0.5) * 0.0024;
        float kd = min(abs(vBind.y - uKneeL.y), 9.0); bumpH += sin(vBind.y * 210.0 + n1 * 8.0) * 0.0016 * exp(-kd * kd / 0.006) * step(0.0, vBind.z + 0.02);     // 膝裏のしわ
        bumpH += sin(vBind.y * 240.0 + n1 * 9.0) * 0.0016 * smoothstep(0.22, 0.13, vBind.y);                       // 裾のたまり
        bumpH += sin((vBind.y + abs(vBind.x) * 0.5) * 170.0 + n1 * 7.0) * 0.0013 * smoothstep(0.8, 0.9, vBind.y) * step(vBind.z, 0.0); }` }),
    harness: withDetail(P({ roughness: 0.7, normalMap: knit, normalScale: new THREE.Vector2(0.8, 0.8) }), 'harness', {
      color: `{ float buckle = edge(abs(vBind.x) - 0.022) * edge(abs(vBind.y - 1.025) - 0.02) * step(vBind.z, -0.09);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${MET}, buckle);
        float st = edge(abs(abs(vBind.y - 1.025) - 0.019) - 0.0022) * step(buckle, 0.5) * step(0.5, fract(atan(vBind.z, vBind.x) * 38.0)); diffuseColor.rgb = mix(diffuseColor.rgb, ${YE}, st * step(dot(diffuseColor.rgb, vec3(1.0)), 0.3)); }` }),
    bag: withDetail(P({ roughness: 0.85, normalMap: weave, normalScale: new THREE.Vector2(0.6, 0.6), sheen: 0.3, sheenColor: new THREE.Color(0xffffff) }), 'bag', { bump: 'bumpH += (fbm3(vBind * 70.0) - 0.5) * 0.002;',
      /* 289 回目: 黄色の袋は背中の真ん中で目立ち、初見 2 人が「黄色いチョークバッグに目が行く」と指摘 → 袋は濃い紺にし、口の下に細い黄色の帯だけ残す */
      color: `{ float yl = step(0.25, diffuseColor.r - diffuseColor.b); vec3 nv = vec3(0.075, 0.1, 0.16) * (0.85 + 0.3 * fbm3(vBind * 60.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(nv, diffuseColor.rgb * 0.85, edge(abs(vBind.y - 0.958) - 0.006)), yl); }` }),
    shoe: withDetail(P({ roughness: 0.6, clearcoat: 0.15, clearcoatRoughness: 0.5 }), 'shoe', {
      color: `{ float fx = abs(vBind.x) - 0.102;
        vec3 c = ${OR};
        c = mix(c, ${CH2}, edge(vBind.z + 0.118) * edge(vBind.y - 0.07));                                       // つま先のラバー
        c = mix(c, ${CH2}, edge(0.03 - vBind.z) * edge(vBind.y - 0.085));                                       // かかと
        c = mix(c, ${CH}, edge(abs(fx) - 0.017) * edge(0.052 - vBind.y) * step(-0.1, vBind.z) * step(vBind.z, -0.01));   // ベロ
        c = mix(c, ${W}, edge(abs(fx) - 0.02) * edge(0.056 - vBind.y) * step(-0.095, vBind.z) * step(vBind.z, -0.012) * step(0.55, fract(vBind.z * 62.0))); // 靴ひも
        c = mix(c, ${CH}, edge(0.1 - vBind.y));                                                                   // 履き口
        c = mix(c, ${W}, edge(vBind.y - 0.034));                                                                  // ミッドソール
        c = mix(c, ${BK}, edge(vBind.y - 0.019));                                                                 // アウトソール
        c = mix(c, ${YE}, edge(abs(vBind.y - 0.0265) - 0.0022) * step(0.0, vBind.z + 0.02));
        diffuseColor.rgb = c; }`,
      bump: `bumpH += (fbm3(vBind * 160.0) - 0.5) * 0.0006; bumpH -= 0.0012 * step(vBind.y, 0.019) * step(0.5, fract(vBind.z * 55.0 + abs(vBind.x) * 30.0));` }),
    glove: withDetail(P({ roughness: 0.6, sheen: 0.2, sheenColor: new THREE.Color(0xffffff) }), 'glove', {
      color: `{ vec3 c = diffuseColor.rgb;
        float back = edge(-vBind.z + 0.003);                                                                      // 甲の側
        c = mix(${DG}, c, back);                                                                                  // 掌側は濃い合皮
        c = mix(c, ${YE}, back * edge(abs(vBind.x) - 0.03) * edge(0.022 - vBind.y) * edge(vBind.y - 0.082));     // 甲のパネル
        c = mix(c, ${BK}, back * edge(abs(vBind.y - 0.1) - 0.011) * edge(abs(vBind.x) - 0.041));                 // ナックルガード
        c = mix(c, ${BK}, edge(abs(abs(vBind.x) - 0.031) - 0.0012) * back * edge(0.022 - vBind.y) * edge(vBind.y - 0.082));
        c = mix(c, ${OR}, (1.0 - back) * edge(0.16 - vBind.y) * 0.0);
        diffuseColor.rgb = c; }`,
      bump: `bumpH += (vn(vBind * 700.0) - 0.5) * 0.00035 + (fbm3(vBind * 120.0) - 0.5) * 0.0008;
        bumpH += 0.0012 * edge(abs(vBind.y - 0.1) - 0.011) * step(0.003, vBind.z);
        bumpH -= 0.0006 * smoothstep(0.35, 0.5, abs(fract(vBind.y * 80.0) - 0.5)) * step(0.125, vBind.y) * step(vBind.z, -0.002);` }),
    strap: withDetail(P({ roughness: 0.8, normalMap: knit, normalScale: new THREE.Vector2(0.7, 0.7) }), 'strap', { color: `diffuseColor.rgb = mix(diffuseColor.rgb, ${YE}, edge(abs(vBind.x) - 0.012) * edge(abs(vBind.y + 0.012) - 0.007) * step(0.0, vBind.z));` }),
    clothTank: withDetail(P({ roughness: 0.85, sheen: 0.2, sheenColor: new THREE.Color(0xffffff) }), 'tank', { bump: 'bumpH += sin(vBind.x * 520.0) * 0.0004 + (fbm3(vBind * 30.0) - 0.5) * 0.004;', color: 'diffuseColor.rgb *= 0.92 + 0.1 * fbm3(vBind * 25.0);' }),
    clothBlouse: withDetail(P({ roughness: 0.8, sheen: 0.3, sheenColor: new THREE.Color(0xffffff) }), 'blouse', { bump: 'bumpH += (fbm3(vBind * 30.0) - 0.5) * 0.004;',
      color: `{ vec3 q = vBind * 22.0; vec3 cell = fract(q) - 0.5; float dot1 = edge(length(cell) - 0.2); diffuseColor.rgb = mix(diffuseColor.rgb, ${PINK}, dot1 * 0.8); }` }),
    apron: withDetail(P({ roughness: 0.85, normalMap: weave, normalScale: new THREE.Vector2(0.6, 0.6) }), 'apron', { bump: 'bumpH += (fbm3(vBind * 26.0) - 0.5) * 0.004 + sin(vBind.x * 90.0) * 0.0012 * smoothstep(0.1, 0.0, vBind.y);' }),
    body: withDetail(P({ roughness: 0.72, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffffff) }), 'bird', { ao: 0.7,
      color: `{ float wing = step(0.085, abs(vBind.x));
        float top = wing * smoothstep(0.03, 0.045, vBind.y) + (1.0 - wing) * smoothstep(0.04, 0.075, vBind.y) * step(vBind.z, 0.12);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${GRY}, clamp(top, 0.0, 1.0) * 0.9);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${BK}, edge(0.6 - abs(vBind.x)) * wing);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${W}, edge(abs(abs(vBind.x) - 0.7) - 0.012) * step(vBind.z, -0.06));
        diffuseColor.rgb *= 0.86 + 0.2 * vn(vec3(vBind.x * 60.0, vBind.y * 20.0, vBind.z * 400.0)); }`,
      bump: 'bumpH += vn(vec3(vBind.x * 70.0, 0.0, vBind.z * 500.0)) * 0.0009 * step(0.085, abs(vBind.x)) + (vn(vBind * 300.0) - 0.5) * 0.0005;' }),
    beak: withDetail(P({ roughness: 0.35, clearcoat: 0.5 }), 'beak', { color: `diffuseColor.rgb = mix(diffuseColor.rgb, ${RD}, edge(0.305 - vBind.z) * edge(vBind.y - 0.074) * step(0.2, vBind.z));` }),
    teeth: new THREE.MeshPhysicalMaterial({ color: 0xf1ece2, roughness: 0.25, clearcoat: 0.6 }),
    tongue: new THREE.MeshStandardMaterial({ color: 0xb4514d, roughness: 0.45 }),
    bandTail: new THREE.MeshStandardMaterial({ color: 0xf2b61c, roughness: 0.75, side: THREE.DoubleSide }),
    sleeve: (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#c8281f'; x.fillRect(0, 0, 64, 256); x.fillStyle = '#f2f0ea'; x.fillRect(2, 0, 7, 256); x.fillStyle = '#2d3138'; x.fillRect(28, 0, 12, 256); x.fillStyle = '#2d3138'; x.fillRect(0, 228, 64, 28); x.fillStyle = '#f2b61c'; x.fillRect(0, 222, 64, 6);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.62, normalMap: weave, normalScale: new THREE.Vector2(0.35, 0.35), sheen: 0.25, sheenColor: new THREE.Color(0xffd9d0) }); })(),
    metal: new THREE.MeshStandardMaterial({ color: 0xc9ced3, metalness: 0.95, roughness: 0.22 }),
    mouth: new THREE.MeshStandardMaterial({ color: 0x5a1a1a, roughness: 0.6 }),
    eyeTex: makeEyeTexture(0x4a3120), eyeTexGrey: makeEyeTexture(0x4d5a63), eyeTexRes: makeEyeTexture(0x3a2416, false, 0.74, 0.36),   /* 住人: 黒目がちの、つぶらな目 */ eyeTexBird: makeEyeTexture(0x2a1c0c, false, 0.34, 0.24),   /* カモメ: 白目の中に大きな黒目（遠くからでも目つきが分かる） */
  };
}
// 眼球のテクスチャ（極が瞳。白目・虹彩の放射状の筋・ふちの濃い輪・瞳孔）
function makeEyeTexture(irisHex, bird = false, irisR = 0, pupR = 0) {
  const W = 256, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), img = x.createImageData(W, H), d = img.data;
  const ic = new THREE.Color(irisHex), irisA = irisR || (bird ? 0.95 : 0.5), pupA = pupR || (bird ? 0.5 : 0.2);
  let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const fib = Array.from({ length: W }, () => rnd());
  for (let y = 0; y < H; y++) { const th = (y / (H - 1)) * Math.PI; // 0 = 瞳の中心
    for (let u = 0; u < W; u++) { let r, g, b;
      if (th < pupA) { r = g = b = 0.02; }
      else if (th < irisA) { const t = (th - pupA) / (irisA - pupA); const f = 0.65 + 0.5 * (fib[u] * 0.6 + fib[(u * 3) % W] * 0.4); const ring = t > 0.86 ? 0.35 : 1; const inner = 1.15 - t * 0.35;
        r = ic.r * f * ring * inner + (1 - t) * 0.08; g = ic.g * f * ring * inner + (1 - t) * 0.05; b = ic.b * f * ring * inner; }
      else { const t = Math.min(1, (th - irisA) / 1.2); r = 0.95 - t * 0.12; g = 0.93 - t * 0.3; b = 0.9 - t * 0.3; if (fib[u] > 0.93 && th > irisA + 0.25) { r *= 1.0; g *= 0.72; b *= 0.72; } }
      const i = (y * W + u) * 4; d[i] = Math.pow(r, 1 / 2.2) * 255; d[i + 1] = Math.pow(g, 1 / 2.2) * 255; d[i + 2] = Math.pow(b, 1 / 2.2) * 255; d[i + 3] = 255; } }
  x.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}
// モデルの読み込み後に、細部の位置（腕の軸・頭・膝）をモデルの値に合わせる
export async function loadCharacterModelsAndDetail() { await loadModels(MODEL_NAMES); detailData = getModel('climber').json.detail; }

// ---- 手袋（指 3 節 × 5 本の骨）。全身と一人称（VR）で同じものを使う。指ごとに少しずつ違う速さ・深さで握る ----
export function makeGlove(side, M, scale = 1) {
  const r = makeRigged('glove' + side, { glove: M.glove, strap: M.strap });
  const g = new THREE.Group(); g.add(r.mesh); g.scale.setScalar(scale);
  const s = side === 'L' ? -1 : 1, B = r.bones;
  const fingers = ['index', 'middle', 'ring', 'pinky'].map((n, i) => ({ b: [B[n + '1'], B[n + '2'], B[n + '3']], sp: new Spring1(0.2), k: [0.92, 1.0, 1.04, 1.1][i], f: [7.5, 7, 6.5, 6][i] }));
  const thumb = [B.thumb1, B.thumb2, B.thumb3], tsp = new Spring1(0.2), spread = new Spring1(0);
  const api = {
    group: g, mesh: r.mesh, bones: B, target: 0.2, spreadTarget: 0, point: 0, kf: [1, 1, 1, 1],   /* kf: 指ごとの曲げの倍率（つかんだ面で指先が止まるように world.js が合わせる） */
    update(dt) {
      const sp = spread.step(this.spreadTarget, dt, 5, 0.8);
      fingers.forEach((f, i) => { const tgt = this.target * f.k * this.kf[i] * (i === 0 ? 1 - this.point * 0.6 : 1); const c = f.sp.step(tgt, dt, f.f, 0.55); this.pose(i, c, sp); });
      const c = tsp.step(this.target, dt, 8, 0.6);
      thumb[0].rotation.set(-0.1 - c * 0.5, c * 0.25 * s, -c * 0.55 * s + 0.15 * s); thumb[1].rotation.set(-c * 0.5, 0, -c * 0.25 * s); thumb[2].rotation.set(-c * 0.55, 0, 0);
    },
    set(c, sp = 0, point = 0) { this.target = c; this.spreadTarget = sp; this.point = point; },
    /** 指 i を曲げ c の形にする（握りの合わせ込みで、曲げを変えたときの指先の位置を調べるのにも使う） */
    pose(i, c, sp = 0) { const f = fingers[i], fan = (i - 1.5) * (0.06 + sp * 0.13) * (1 - Math.min(1, c));
      f.b[0].rotation.set(-c * 1.15 - 0.1, 0, -fan * s); f.b[1].rotation.set(-c * 1.45 - 0.12, 0, 0); f.b[2].rotation.set(-c * 0.9 - 0.08, 0, 0); },
    fingerK: fingers.map((f) => f.k),
  };
  api.update(1);
  return api;
}

// ---- 顔の付属: 眼球（虹彩のテクスチャ・角膜のつや・視線で回る）と、口の中（歯・舌） ----
function makeFace(M, headBone, face, opts = {}) {
  const fz = face.front ?? -1, R = (face.eyeRadius || 0.0128), eyes = [];
  for (const [k, s] of [['eyeL', -1], ['eyeR', 1]]) {
    const p = face[k]; const piv = new THREE.Group(); piv.position.set(p[0], p[1], p[2]); headBone.add(piv);
    const geo = new THREE.SphereGeometry(R, 32, 24); geo.rotateX(fz < 0 ? -Math.PI / 2 : Math.PI / 2); // 極（瞳）を顔の前へ
    const ball = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ map: opts.tex || M.eyeTex, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6 }));
    piv.add(ball); eyes.push({ piv, ball, s, yaw: new Spring1(0), pitch: new Spring1(0) });
  }
  let teethU = null, teethL = null;
  if (face.mouthIn && !opts.noTeeth) {
    const m = face.mouthIn; const mk = (yOff, mat, h) => { const g = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, h, 20, 1, true, fz < 0 ? Math.PI * 0.62 : -Math.PI * 0.38, Math.PI * 0.76), mat); g.position.set(m[0], m[1] + yOff, m[2] - fz * 0.012); g.material.side = THREE.DoubleSide; headBone.add(g); return g; };
    teethU = mk(0.0045, M.teeth, 0.0085); teethL = mk(-0.0045, M.teeth, 0.0075);
    teethU.material = teethL.material = new THREE.MeshBasicMaterial({ visible: false }); // 歯の板は唇の縁と交わってギザギザに見えるため出さない（口の中は暗い色だけ）
    const tongue = new THREE.Mesh(ellipsoid(0.013, 0.005, 0.014), M.tongue); tongue.position.set(0, -0.004, -fz * 0.004); teethL.add(tongue);
  }
  // 口の中（暗い面）: 口を開けたときだけ、唇のすぐ奥に出す。閉じた口の内側の面の重なり（ギザギザ）を隠す
  let cavity = null;
  if (face.mouth) { cavity = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: 0x2a0d0c })); cavity.position.set(face.mouth[0], face.mouth[1], face.mouth[2] - fz * 0.0115); cavity.visible = false; headBone.add(cavity); }
  return { eyes, teethU, teethL, fz, cavity,
    // 視線: 頭の座標での向き（dirLocal）へ、眼球を上下左右の限度つきで回す
    look(dirLocal, dt) { const yaw = Math.max(-0.6, Math.min(0.6, Math.atan2(dirLocal.x, fz * dirLocal.z) * (fz < 0 ? -1 : 1))), pitch = Math.max(-0.45, Math.min(0.45, Math.asin(Math.max(-1, Math.min(1, dirLocal.y)))));
      for (const e of eyes) { e.piv.rotation.set(-e.pitch.step(pitch, dt, 9, 0.9) * (fz < 0 ? -1 : 1) * -1, e.yaw.step(yaw, dt, 9, 0.9), 0, 'YXZ'); } },
    jaw(v, pk = 0) { if (cavity) { cavity.visible = v > 0.06; cavity.scale.set(0.0185 * (1 - 0.38 * Math.min(1, pk)), 0.0012 + v * 0.0125, 0.0105); cavity.position.y = face.mouth[1] - v * 0.0065; } if (teethL) { teethL.position.y = face.mouthIn[1] - 0.0045 - v * 0.013; teethL.position.z = face.mouthIn[2] - fz * 0.012 + fz * v * 0.003; } } };
}
// 表情（変形ターゲットの重みをばねで動かす）
class Expression {
  constructor(rig) { this.rig = rig; this.sp = {}; for (const n of ['blinkL', 'blinkR', 'jaw', 'smile', 'browUp', 'browDown', 'pucker']) this.sp[n] = new Spring1(0); this.blinkT = 1 + Math.random() * 2; this.talk = 0; this.t = 0; }
  say(dur, env = null, rate = 1, vow = null) { this.talk = Math.max(this.talk, env ? env.length / 60 / rate : dur); if (env) { this.env = env; this.envT = 0; this.envRate = rate; this.vow = vow; } }
  update(dt, target, face) {
    this.t += dt; this.blinkT -= dt; const closing = this.blinkT < 0.11; if (this.blinkT < 0) this.blinkT = 1.8 + Math.random() * 3.5;
    let jaw = target.jaw || 0, talking = false, vs = null;
    /* 掛け声: 実際に鳴らす声の音量の包絡に合わせて口を開く（大きい所で大きく開き、子音や息つぎで閉じる）。包絡がない声だけ従来の開閉 */
    if (this.env) { const i = Math.floor(this.envT * 60 * this.envRate); this.envT += dt; if (i < this.env.length) { vs = VIS[this.vow?.[i]] || null; jaw = Math.max(jaw, (vs ? 0.03 : 0.08) + 0.85 * this.env[i] * (vs ? vs.j : 1)); talking = true; } else { this.env = null; this.talk = 0; } }
    else if (this.talk > 0) { this.talk -= dt; talking = true; jaw = Math.max(jaw, 0.25 + 0.55 * Math.abs(Math.sin(this.t * 17))); }
    const set = (n, v, f, z) => this.rig.setMorph(n, Math.max(-0.2, this.sp[n].step(v, dt, f, z)));
    const bl = Math.max(closing ? 1 : 0, target.blink || 0);
    set('blinkL', bl, closing ? 16 : 8, 1); set('blinkR', bl, closing ? 16 : 8, 1);
    set('jaw', jaw, talking ? 22 : 9, talking ? 0.8 : 0.6); set('smile', (target.smile || 0) * (vs ? 0.5 : 1) + (vs ? vs.s : 0), vs ? 14 : 5, 0.7); set('pucker', vs ? vs.p : 0, vs ? 18 : 8, 0.8); set('browUp', target.browUp || 0, 6, 0.55); set('browDown', target.browDown || 0, 6, 0.6);
    face.jaw(Math.max(0, this.sp.jaw.x), Math.max(0, this.sp.pucker.x));
  }
}
/* 口の形（母音ごと）: j＝あごの開きの倍率・s＝口角を横へ引く（笑顔の変形を流用）・p＝すぼめる。
   あ＝大きく縦に・い＝横に引いて小さく・う＝すぼめて小さく・え＝中くらいで横へ・お＝縦に丸く・m＝くちびるを閉じる（218 回目） */
const VIS = { a: { j: 1, s: 0, p: 0 }, i: { j: 0.4, s: 0.55, p: 0 }, u: { j: 0.32, s: -0.15, p: 1 }, e: { j: 0.68, s: 0.32, p: 0 }, o: { j: 0.72, s: -0.05, p: 0.6 }, m: { j: 0, s: 0, p: 0.2 } };
const EXPR = {
  calm: { smile: 0.6, blink: 0.12 }, strain: { browDown: 1, jaw: 0.14, blink: 0.25 }, reach: { browDown: 0.45, jaw: 0.2, blink: 0.15 }, surprise: { browUp: 1, jaw: 0.55 }, fall: { browUp: 1, jaw: 1 }, joy: { smile: 1.25, jaw: 0.42, browUp: 0.6, blink: 0.45 }, glad: { smile: 1.0, jaw: 0.04, browUp: 0.3, blink: 0.3 },   /* 喜びの強さ: 大喜び（口を開けて笑う）・少し嬉しい（口を閉じたほほえみ） */
  angry: { browDown: 0.7, jaw: 0.35, smile: 0.15 }, shout: { browDown: 0.35, jaw: 0.7, smile: 0.5 }, idle: { smile: 0.9, browUp: 0.3, blink: 0.2 },
  mischief: { browDown: 0.3, smile: 1.0, jaw: 0.22, blink: 0.1 }, huff: { browDown: 0.6, browUp: 0.15, jaw: 0.12, smile: 0.2 },   /* 住人: いたずら顔・ぷんぷん顔（怖くしない） */
};

// ---- 主人公「ソラ」 ----
export class ClimberModel {
  constructor(M) {
    this.M = M;
    const r = this.r = makeRigged('climber', { skin: M.skin, hair: M.hair, band: M.band, jacket: M.jacket, harness: M.harness, pants: M.pants, shoe: M.shoe, bag: M.bag });
    this.group = new THREE.Group(); this.group.name = 'climber'; this.group.add(r.mesh);
    const B = this.B = r.bones, P = r.bindPos, face = r.json.face;
    this.bind = {};
    for (const S of ['L', 'R']) {
      this.bind['upper' + S] = P['fore' + S].clone().sub(P['upper' + S]); this.bind['fore' + S] = P['hand' + S].clone().sub(P['fore' + S]);
      this.bind['thigh' + S] = P['shin' + S].clone().sub(P['thigh' + S]); this.bind['shin' + S] = P['foot' + S].clone().sub(P['shin' + S]);
    }
    this.lenArm = [P.foreL.distanceTo(P.upperL), P.handL.distanceTo(P.foreL)];
    this.lenLeg = [P.shinL.distanceTo(P.thighL), P.footL.distanceTo(P.shinL)];
    this.shoulderOff = P.upperR.y - P.hips.y;
    this.gloves = {};
    for (const S of ['L', 'R']) { const gl = makeGlove(S, M, 1.06); B['hand' + S].add(gl.group); this.gloves[S] = gl; }
    this.face = makeFace(M, B.head, face);
    this.expr = new Expression(r);
    // はちまきの端（2 節の布）
    this.tails = [];
    for (const s of [-1, 1]) {
      const t = new THREE.Group(); const p = face.bandTail; t.position.set(p[0] + s * 0.008, p[1], p[2]);
      const seg1 = new THREE.Mesh(new THREE.PlaneGeometry(0.024, 0.075, 1, 4), M.bandTail); seg1.position.y = -0.0375; t.add(seg1);
      const j = new THREE.Group(); j.position.y = -0.075; t.add(j);
      const seg2 = new THREE.Mesh(new THREE.PlaneGeometry(0.022, 0.075, 1, 4), M.bandTail); seg2.position.y = -0.0375; j.add(seg2);
      B.head.add(t); this.tails.push({ t, j, s, a: new Spring1(0.5), b: new Spring1(0.3) });
    }
    // カラビナ（ギアループに下がって揺れる）
    this.biners = [];
    for (const s of [-1, 1]) { const piv = new THREE.Group(); piv.position.set(s * 0.137, 0.01, 0.03); const m = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0035, 8, 20), M.metal); m.scale.set(0.62, 1, 1); m.position.y = -0.03; m.castShadow = true; piv.add(m); B.hips.add(piv); this.biners.push({ piv, s, a: new Spring1(0), b: new Spring1(0) }); }
    /* クイックドロー（217 回目）: ハーネスの左右の後ろ寄りに 1 本ずつ。上のカラビナ → スリング 11cm → 下のカラビナの 2 節で、下の節は上の節より遅れて振れる */
    this.qd = []; { const sling = new THREE.MeshStandardMaterial({ color: 0x1fa58f, roughness: 0.7 });
      for (const s of [-1, 1]) { const p1 = new THREE.Group(); p1.position.set(s * 0.112, 0.0, 0.055); const b1 = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.0032, 8, 18), M.metal); b1.scale.set(0.6, 1, 1); b1.position.y = -0.022; p1.add(b1);
        const sl = new THREE.Mesh(new THREE.BoxGeometry(0.017, 0.11, 0.005), sling); sl.position.y = -0.095; p1.add(sl);
        const p2 = new THREE.Group(); p2.position.y = -0.15; p1.add(p2); const b2 = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0034, 8, 18), M.metal); b2.scale.set(0.6, 1, 1); b2.position.y = -0.022; b2.rotation.y = 0.4; p2.add(b2);
        B.hips.add(p1);   /* 小さいので影は落とさない（描画の回数を増やさない） */ this.qd.push({ p1, p2, s, a: new Spring1(0), b: new Spring1(0), a2: new Spring1(0), b2: new Spring1(0) }); } }
    this.sp = {
      hips: new Spring3(P.hips), look: new Spring3(V(0, 1.6, -1)), roll: new Spring1(0), twist: new Spring1(0), lean: new Spring1(0.2),
      wrist: { L: new Spring3(P.handL), R: new Spring3(P.handR) }, dip: new Spring1(0), flinch: new Spring3(V()), headTilt: new Spring1(0), bag: new Spring3(V()), shrug: new Spring1(0),
    };
    this.feet = { L: { pos: null, from: null, target: null, t: 1 }, R: { pos: null, from: null, target: null, t: 1 } };
    this.t = 0; this.saccade = V(); this.saccT = 1; this.first = true; this.oneHandT = 0; this.prevHip = P.hips.clone(); this.idleT = 0; this.idleLook = null;
  }
  impulse(kind, side, info = null) {
    const sg = side === 'L' ? -1 : 1;
    if (kind === 'reach') { this.sp.dip.v -= 0.9; (this.reachFrom ||= {})[side] = worldPos(this.B['hand' + side]); }
    /* 受け止めの強さを伸ばした距離で変える（209 回目）: 長く伸ばして飛びつくほど深く沈む（ふつうの 0.6m でもとと同じ 1 倍、0.35m 以下で 0.6 倍・0.91m 以上で 1.5 倍） */
    if (kind === 'grab') { const fr = this.reachFrom && this.reachFrom[side], dist = fr ? fr.distanceTo(worldPos(this.B['hand' + side])) : 0.45, kc = Math.max(0.6, Math.min(1.5, 0.6 + (dist - 0.35) * 1.6)); this.lastCatch = { dist, k: kc }; if (this.reachFrom) this.reachFrom[side] = null;
      if (!this.sp.catch) this.sp.catch = new Spring1(0); this.sp.catch.v -= 0.24 * kc;   /* 体重が手に乗る: 体が 1.3cm ほど沈んで 1 回弾んで戻る */ this.sp.dip.v += 0.6 * kc; this.sp.roll.v += sg * 0.8; if (this.gloves[side]) this.gloves[side].target = 1.2; }
    if (kind === 'hit') { const sp = this.sp, k = (info && info.kind) || 'drop', from = info && info.from;   /* from: 'left'|'right'|'up'（押される向きは from の反対） */
      const px = from === 'left' ? 1 : from === 'right' ? -1 : sg;
      /* 当たった物で反応を変える: 落下物＝首をすくめて沈む、カモメ＝横へ押され顔をそむける、ゴンドラ・鉄骨＝重く大きく押される、ネオン＝感電でしびれる */
      /* 落下物は重さで強さを変える（植木鉢 1・バケツ 0.8・瓶 0.6・空き缶 0.45） */
      const w = k === 'drop' ? ({ pot: 1, bucket: 0.8, bottle: 0.6, can: 0.45 }[info && info.item] ?? 1) : 1; this.lastHitW = w;
      if (k === 'drop') { sp.dip.v -= 2.4 * w; sp.shrug.v += 4 * w; sp.flinch.v.add(V(px * 0.2, -1.4, 0.9).multiplyScalar(w)); sp.headTilt.v += px * 1.5 * w; }
      else if (k === 'bird') { sp.flinch.v.add(V(px * 1.1, 0.2, -0.5)); sp.headTilt.v -= px * 6; }
      else if (k === 'gondola' || k === 'crane') { sp.flinch.v.add(V(px * 3.2, 0.5, -0.9)); sp.headTilt.v += px * 10; sp.dip.v -= 0.8; }
      else if (k === 'neon') { this.zapT = 0.7; sp.shrug.v += 2.5; sp.flinch.v.add(V(0, 0.3, -0.6)); }
      else { sp.flinch.v.add(V(sg * 0.6, 0.4, 1.2)); sp.headTilt.v += sg * 4; }
      /* 手に当たったら、その手を当たった物の重さと向きではじく（210 回目）: 落下物は下と手前へ（重さの倍率つき）、カモメは横へ軽く、ゴンドラ・鉄骨は横へ大きく、ネオンはしびれて手前へ引く。
         遊びでは手が保持点から離れるだけで、見た目の手は離れた位置へまっすぐ戻っていた（重さで差がなかった） */
      if (info && (info.target === 'L' || info.target === 'R')) { const S = info.target; this.kick ||= { L: new Spring3(V()), R: new Spring3(V()) };
        const kv = k === 'drop' ? V(px * 1.0, -2.2, 1.6).multiplyScalar(w) : k === 'bird' ? V(px * 1.4, 0.3, 0.5) : (k === 'gondola' || k === 'crane') ? V(px * 2.8, 0.4, 0.7) : k === 'neon' ? V(0, 0.4, 1.2) : V(px * 0.8, 0.3, 0.6);
        this.kick[S].v.add(kv); this.lastKick = { side: S, kind: k, w, v: kv.length() }; }
      this.expr.say(0.3); }
  }
  say(dur = 0.5, env = null, rate = 1, vow = null) { this.expr.say(dur, env, rate, vow); } // 掛け声に合わせて口を動かす（218 回目: 以前は包絡を渡しておらず、遊びの中では従来の開閉のままだった）
  update(dt, st) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    /* 腕を振ってほぐす（202 回目）: 両手でつかんで 12 秒以上止まっていると、10〜16 秒おきに片手（左右交互）を保持点から離して腰の横へ下ろし、2.3 秒ぷらぷら振ってから戻す（下ろす 0.5 秒・戻す 0.65 秒）。
       登る人が待つ間にいちばんよくするしぐさ（前腕の張りをほぐす）。遊びの上では両手ともつかんだまま（見た目だけ）。あくびとは重ねない。動き出したらすぐ戻す */
    { const real = st.hands, can = (st.mode || 'climb') === 'climb' && real.L.held && real.R.held && !real.L.reach && !real.R.reach && (st.idle || 0) > 12;
      if (this.yawnP != null) { /* あくびの間は待つ（間隔は数えない） */ } else if (!can) { this.shakeNext = null; if (this.shakeP != null && this.shakeP < 2.8) this.shakeP = 2.8; } else if (this.shakeNext == null) this.shakeNext = 1 + Math.random() * 2;
      if (can && this.shakeP == null && this.yawnP == null && (this.shakeNext -= dt) <= 0) { this.shakeP = 0; this.shakeS = this.shakeS === 'L' ? 'R' : 'L'; this.shakeNext = 10 + Math.random() * 6; }
      this.shakeK = 0;
      if (this.shakeP != null) { const t = this.shakeP, sm = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }, k = t < 0.5 ? sm(t / 0.5) : t < 2.8 ? 1 : sm((3.45 - t) / 0.65); this.shakeK = k;
        const S = this.shakeS, sg = S === 'L' ? -1 : 1, h = real[S], w = Math.max(0, Math.min(1, (t - 0.4) / 0.3)) * Math.max(0, Math.min(1, (2.8 - t) / 0.3)), osc = Math.sin(t * 2 * Math.PI * 4.2) * w;
        const down = { x: st.body.x + sg * 0.3 + osc * 0.035, y: st.body.y - 0.62 + Math.abs(osc) * 0.05, z: 0.36 };
        const hk = { ...h, x: h.x + (down.x - h.x) * k, y: h.y + (down.y - h.y) * k, z: (h.z ?? 0.08) + (down.z - (h.z ?? 0.08)) * k, held: k < 0.02, reach: false, curl: 0.95 - 0.75 * k, shake: true };
        st = { ...st, hands: { ...real, [S]: hk } };
        this.shakeP += dt; if (this.shakeP >= 3.45) this.shakeP = null; } }
    /* 手すりを越える（224 回目）: 肩が手すりの面（壁から 0.86m）を外から内へ通る間は、胸が手すりの上に出るまで見た目の体を持ち上げる（手すりを押して体を上げる動き）。
       片手で手すり・もう片手を上の窓枠へ伸ばすと、肩が壁の手に届く所まで寄り、胸が手すりの高さのまま手すりを通り抜けていた（計測 18 tick） */
    { let up = 0; const zh = this.zh ?? 0.34, w = Math.max(0, 1 - Math.abs(zh + 0.26 - 0.86) / 0.3); /* 胸は肩より約 0.26m 外にある（計測） */
      if (w > 0 && (st.mode || 'climb') === 'climb') for (const l of st.ledges || []) if (Math.abs(st.body.x - l.x) < 0.95 && st.body.y > l.y + 0.2 && st.body.y < l.y + 1.3) up = Math.max(up, w * Math.max(0, l.y + 1.22 - st.body.y));
      this.railUp = (this.railUp || 0) + (up - (this.railUp || 0)) * (1 - Math.exp(-dt * 14)); }
    const B = this.B, sp = this.sp, by = st.body.y + this.railUp, z0 = (() => { let zt = 0, n = 0, cap = 9; for (const S of ['L', 'R']) { const h = st.hands[S]; if (h.held || h.reach) { zt += h.z ?? 0.08; n++; } if (h.held || h.reach) cap = Math.min(cap, (h.reach ? h.tz ?? h.z ?? 0.08 : h.z ?? 0.08) + 0.43); } zt = Math.max(0.34, Math.min(0.26 + (n ? zt / n : 0.08), cap)); this.zh = this.zh == null ? zt : this.zh + (zt - this.zh) * (1 - Math.exp(-dt * 10)); return this.zh; })();   /* 肩と壁の距離: 手の奥行きに合わせる（壁の保持点なら 0.34m、ひとやすみの床板の縁や手すりを持つ間は外を回る。ただし壁の保持点をつかんでいる手があれば、その手（伸ばしている手も）に腕が届く所まで（手の奥行き +0.43m）にとどめる。221 回目） */
    /* 重心を支えの上に残す（199 回目）: 片手でつかんでもう片手を伸ばしている間、遊びの体は伸ばす先へ寄るが（片手のとき 35%）、見た目の体はつかんだ手の側に残す。
       重心が支えの外へ出ていた場面の中央で、遊びの体は支えの端から 0.34m 伸ばす側にあった（計測）。伸ばす腕が届かなくなる分は、下の届かない分の寄せが戻す */
    { const Lh = st.hands.L, Rh = st.hands.R, one = (st.mode || 'climb') === 'climb' && ((Lh.held && Rh.reach) || (Rh.held && Lh.reach)); let want = 0;
      if (one) { const H = Lh.held ? Lh : Rh, rs = Rh.reach ? 1 : -1, over = (st.body.x - H.x) * rs; want = -rs * Math.min(0.3, Math.max(0, over - 0.05) * 0.8); }
      if (!this.comSp) this.comSp = new Spring1(0); this.comT = (this.comT ?? 0) + (want - (this.comT ?? 0)) * (1 - Math.exp(-dt * 6)); this.comX = this.comSp.step(this.comT, dt, 2.2, 1); }
    /* ひとやすみの床板の端（222 回目）: 片手が床板の縁・手すり、もう片手が床板の横の壁の保持点のとき、体は外へ回りきれず（壁の手に腕が届く所まで）、
       胴が床板の端に入っていた。胴が床板の高さを通る間は、体を壁の手の側へ床板の外（端 +0.22m）までずらす */
    { let tx = 0; if ((st.mode || 'climb') === 'climb' && this.zh < 0.95) for (const l of st.ledges || []) { const dx = st.body.x + this.comX - l.x; if (Math.abs(dx) < 1.17 && by - 0.7 < l.y + 0.05 && by + 0.5 > l.y - 0.2) {
        let side = Math.sign(dx) || 1; for (const S of ['L', 'R']) { const h = st.hands[S]; if ((h.held || h.reach) && (h.z ?? 0.08) < 0.3 && Math.abs(h.x - l.x) > 0.9) side = Math.sign(h.x - l.x); }
        tx = l.x + side * 1.17 - (st.body.x + this.comX); if (Math.abs(tx) > 0.6) tx = 0; } }
      this.slabX = (this.slabX || 0) + (tx - (this.slabX || 0)) * (1 - Math.exp(-dt * 10)); }
    const bx = st.body.x + this.comX + this.slabX;
    /* 遊びの上では肩から 0.92m 先の保持点もつかめるが、モデルの腕（肩〜手首 約 0.53m）では届かず、つかんだ手が保持点から最大 0.6m 離れていた（計測）。
       届かない分だけ見た目の体を手の方へ寄せる（肩をすくめて体を引き上げた姿勢。カメラ・当たり判定は遊びの体のまま） */
    const armMax = this.lenArm[0] + this.lenArm[1] - 0.01, lift = V();
    if ((st.mode || 'climb') === 'climb') for (let it = 0; it < 2; it++) for (const S of ['L', 'R']) { const h = st.hands[S]; if (!h.held && !h.reach) continue; /* 伸ばしている途中の手も追う（つかんだ瞬間に寄せが 0→0.57m と跳ぶのを防ぐ） */
      const sx = bx + lift.x + (S === 'L' ? -1 : 1) * 0.21, sy = by + lift.y + 0.05, dx = h.x - sx, dy = h.y - (h.held ? 0.092 : 0.04) - sy, dz = (h.z ?? 0.08) + 0.045 - (z0 + 0.03), d = Math.hypot(dx, dy, dz);
      if (d > armMax) { const pl = Math.hypot(dx, dy), need = pl - Math.sqrt(Math.max(0, armMax * armMax - dz * dz)); if (need > 0 && pl > 1e-6) { lift.x += dx / pl * need; lift.y += dy / pl * need; } } } /* 肩は壁から約 0.37m 手前にあるので、奥行きも含めて届くかを見る */
    lift.clampLength(0, 0.6); this.lift = this.lift || V(); this.lift.lerp(lift, 1 - Math.exp(-dt * 14));
    const shoulderC = V(bx + this.lift.x, by + this.lift.y, z0);
    const mode = st.mode || 'climb';
    const L = st.hands.L, R = st.hands.R;
    const held = (L.held ? 1 : 0) + (R.held ? 1 : 0);
    // 片手が続くと疲れて震える・肩がすくむ
    this.oneHandT = held === 1 && mode === 'climb' && !this.shakeK ? this.oneHandT + dt : Math.max(0, this.oneHandT - dt * 3);
    this.zapT = Math.max(0, (this.zapT || 0) - dt); const zap = Math.min(1, this.zapT / 0.3);   /* 感電: 0.7 秒しびれて小刻みにふるえる */
    const tremor = Math.min(1, this.oneHandT / 2.5), shake = Math.sin(this.t * 41) * 0.004 * tremor ; this.zapJ = Math.sin(this.t * 70) * zap;   /* しびれのふるえはばねを通すと消えるので、骨へ直接足す */
    const rollT = Math.max(-0.38, Math.min(0.38, -(R.y - L.y) * 0.4)) + (mode === 'fall' ? Math.sin(this.t * 9) * 0.3 : 0);
    const twistT = Math.max(-0.35, Math.min(0.35, (R.reach ? 0.24 : 0) - (L.reach ? 0.24 : 0)));
    const roll = sp.roll.step(rollT, dt, 2.2, 0.55), twist = sp.twist.step(twistT, dt, 2.5, 0.7);
    const lean = sp.lean.step(mode === 'fall' ? -0.5 : mode === 'joy' ? -0.05 : 0.16, dt, 2, 0.8);
    const dip = sp.dip.step(0, dt, 3.5, 0.45);
    const breath = Math.sin(this.t * 2 * Math.PI * (0.27 + tremor * 0.25));
    const fl = sp.flinch.step(V(), dt, 3, 0.5);
    const ctch = this.sp.catch ? this.sp.catch.step(0, dt, 2.6, 0.32) : 0; this.catchY = ctch;
    shoulderC.add(V(fl.x * 0.9, fl.y * 0.9 + dip * 0.05 + ctch, fl.z * 0.4));   /* 当たったら上体ごと押される・すくむ（手は保持点に残り、腕が届かない分は後の補正で寄せる） */
    /* 長い待機のあくび（201 回目）: 両手でつかんで 20 秒以上止まっていると、2.6 秒のあくび（終わってから 15〜25 秒おき）（口を大きく開け、目を細め、頭を少し後ろへ倒し、肩を上げる）。
       見回し（3 秒〜）・休む足（5 秒〜）より間隔の長い大きなしぐさ。動き出したらすぐやめる（0.25 秒で戻す） */
    { const can = mode === 'climb' && (held === 2 || this.shakeP != null) && (st.idle || 0) > 20 && !this.zapT;
      if (this.shakeP != null) { /* 腕をほぐしている間は待つ */ } else if (!can) { this.yawnNext = null; if (this.yawnP != null) this.yawnP = Math.max(this.yawnP, 2.35); } else if (this.yawnNext == null) this.yawnNext = Math.random() * 3;
      if (can && this.yawnP == null && this.shakeP == null && (this.yawnNext -= dt) <= 0) { this.yawnP = 0; this.yawnNext = 15 + Math.random() * 10; }
      let e = 0; if (this.yawnP != null) { const t = this.yawnP, sm = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }; e = t < 0.6 ? sm(t / 0.6) : t < 1.8 ? 1 : sm((2.6 - t) / 0.8); this.yawnP += dt; if (this.yawnP >= 2.6) this.yawnP = null; }
      this.yawnE = e; }
    const shrug = sp.shrug.step(tremor * 0.6 + (mode === 'fall' ? 1 : 0) + this.yawnE * 0.5, dt, 3, 0.7);
    // 腰: 肩の下にぶら下がる振り子
    /* 対角の連動: 右手を伸ばす間は腰を左足の上へ寄せて左脚で押し、右ひざは外へ開く（左手なら逆）。足は足場に残したまま。
       腰のばね（片手のとき 1.4Hz）を通すと伸ばし終わるまでに間に合わなかった（142 回目の計測）ので、ばねの後に足す */
    this.diag = (this.diag || 0) + (((R.reach && mode === 'climb') ? 1 : 0) - ((L.reach && mode === 'climb') ? 1 : 0) - (this.diag || 0)) * (1 - Math.exp(-dt * 7));
    /* 腰の対角の寄せ: 持っている腕にゆとりがあるときは 17cm、伸びきりに近い（腕の長さの 87〜92%）ほど 12cm へ戻し、腕の長さを超える（保持点が遠すぎる）ときは寄せない（94% からは手が届ききらない＝やわらかい IK）。
       一律 17cm では反対側の割合 62→81%・77→89% になるが、肩が保持点から離れて手のずれの最大が 2.7→4.4cm に悪化した（155・191 回目） */
    { let e = 0, eTo = 0; const aL = this.lenArm[0] + this.lenArm[1]; for (const S of ['L', 'R']) { const h = st.hands[S], shp = this.shPrev && this.shPrev[S]; if (!shp) continue; if (h.held) e = Math.max(e, Math.hypot(h.x - shp.x, h.y - 0.092 - shp.y, (h.z ?? 0.08) + 0.045 - shp.z) / aL); if (h.reach && h.to) eTo = Math.max(eTo, Math.hypot(h.to.x - shp.x, h.to.y - 0.092 - shp.y, (h.z ?? 0.08) + 0.045 - shp.z) / aL); }   /* 伸ばしている手の行き先も見る（つかむ瞬間に寄せを急に戻さなくてよいように、伸ばす間に前もって減らす。192 回目） */   /* この tick の手の目標と前の tick の肩（つかんだ瞬間の 1 tick も拾う） */
      this.armE = e; const wantG = (0.12 + 0.05 * Math.max(0, Math.min(1, (1.1 - e) / 0.05))) * Math.max(0, Math.min(1, (1.2 - e) / 0.08)) * Math.max(0.35, Math.min(1, (1.45 - eTo) / 0.3)); this.diagGain = (this.diagGain ?? 0.12) + (wantG - (this.diagGain ?? 0.12)) * (1 - Math.exp(-dt * (wantG < (this.diagGain ?? 0.12) ? 14 : 8))); }
    { const raw = ((R.reach && mode === 'climb') ? 1 : 0) - ((L.reach && mode === 'climb') ? 1 : 0); if (!this.diagSp) this.diagSp = new Spring1(0);
      this.diagT = (this.diagT ?? 0) + (-raw * this.diagGain - (this.diagT ?? 0)) * (1 - Math.exp(-dt * 30)); this.diagX = this.diagSp.step(this.diagT, dt, 4.5, 1);   /* 198 回目: ばねの目標を一段ならしてから渡す（目標が ±1 で段になると、ばねの加速度が段になり腰の速さの変わり目が 1 棟目 426 回出ていた → 256 回。もっとならすと寄せが遅れて反対側の割合が下がる） */ if (Math.abs(this.diagX) > this.diagGain) { this.diagX = Math.sign(this.diagX) * this.diagGain; this.diagSp.x = this.diagX; this.diagSp.v *= 0.5; } }   /* 腕が伸びきって寄せの上限が下がったら、ばねを待たずに上限で止める（待つと手のずれが 5.4cm に） */   /* 腰の対角の寄せは臨界減衰のばねで（速さが連続）。一次の追従では伸ばし始めの瞬間に速さが跳び、寄せを大きくした 191 回目に胸の加速度の跳ねが 34→209 回に増えた（192 回目） */
    const hipT = shoulderC.clone().sub(this.lift).sub(V(this.comX, 0, 0)).add(V(shake, -this.shoulderOff + dip * 0.04, 0.05)).add(fl.clone().multiplyScalar(0.8));   /* ひるみ: 腰が押される（もとの 0.08 倍では 0.5cm しか動かず見えなかった＝計測） */
    /* 休む足: 両手でつかんで 5 秒以上止まっていると、4〜6 秒ごとに片足を足場から外して軽く浮かせ（体重を反対の足へ）、腰をそちらへ 4cm 寄せる。左右を入れかえて繰り返す */
    { const rest = mode === 'climb' && held === 2 && (st.idle || 0) > 5; this.restT = (this.restT ?? 0) - dt;
      if (!rest) this.restS = null; else if (this.restT <= 0) { this.restS = this.restS ? null : (this.restLast === 'L' ? 'R' : 'L'); if (this.restS) this.restLast = this.restS; this.restT = this.restS ? 2.2 + Math.random() * 1.2 : 1.6 + Math.random() * 1.6; }
      const want = this.restS ? (this.restS === 'L' ? 0.04 : -0.04) : 0; this.restX = (this.restX || 0) + (want - (this.restX || 0)) * (1 - Math.exp(-dt * 3)); hipT.x += this.restX; }
    if (mode === 'joy') hipT.y = Math.max(hipT.y, (st.floorY ?? -99) + 0.95 + Math.abs(Math.sin(this.t * 6)) * 0.1);
    if (this.first) { sp.hips.snap(hipT); this.prevHip.copy(hipT); this.first = false; }
    /* 高い足場に置いた足は腰を壁から押し出す（179 回目: 脚をたたみきれず、足が足場の 4〜5cm 下・奥に残っていた＝4 棟目で 2cm 超え 37 回・最大 6.6cm）。
       前の tick の股関節と足場の距離が脚のたたみの下限（脚の長さの 0.66 倍）より短ければ、その差だけ腰を前（+z）へ出す。腰のばねを通さず 0.05 秒で追う */
    { let need = 0, allow = 0.12; const minD = (this.lenLeg[0] + this.lenLeg[1]) * 0.66 + 0.005, maxD = (this.lenLeg[0] + this.lenLeg[1]) * 0.98;
      for (const S of ['L', 'R']) { const f = this.feet && this.feet[S], th = this.thighPrev && this.thighPrev[S]; if (!f || !th || !f.target || f.dangle || mode !== 'climb') continue;
        const dx = th.x - f.target.x, dy = th.y - f.target.y, dz = th.z - f.target.z, r2 = minD * minD - dx * dx - dy * dy, q2 = maxD * maxD - dx * dx - dy * dy; if (r2 > 0) need = Math.max(need, Math.sqrt(r2) - dz);
        allow = Math.min(allow, q2 > 0 ? Math.sqrt(q2) - dz : 0); }   /* もう片方の足場から脚が届かなくなるほどは出さない（出しすぎると反対の足がぶら下がり、足場にいる足の時間が半分になった） */
      need = need > 0.012 ? Math.min(need, Math.max(0, allow)) : 0;   /* いつもの姿勢でも下限のすぐ内側にいることが多く、わずかな押し出しが常にかかって反対の足がぶら下がった（押し出し 93% の時間）ので、1.2cm を超えて足りないときだけ */
      this.kneeZ = (this.kneeZ || 0) + ((need > 0 ? Math.min(0.12, need + (this.kneeZ || 0)) : 0) - (this.kneeZ || 0)) * (1 - Math.exp(-dt * 20)); }
    const hipSp = sp.hips.step(hipT, dt, held === 1 ? 1.4 : 2.6, held === 1 ? 0.35 : 0.7).clone(); const hip = hipSp.clone().add(this.lift).add(V(this.comX, 0, this.kneeZ)).add(V(this.diagX, 0, 0)); /* 手が届かない分の寄せはばねを通さずに足す（ばねを通すと遅れて、つかんだ直後に手が浮いた） */
    if (!this.scSp || this.first2) { this.scSp = new Spring3(shoulderC); this.first2 = false; } const scS = this.scSp.step(shoulderC, dt, 9, 1);   /* 胴の向きに使う肩の中心は速いばね（9Hz）を通す: ゲームの体は速さの上限で動き出し・止まりが一瞬なので、そのままでは胴の向きの変わり目が頭まで跳ねていた（194 回目） */
    const up = scS.clone().sub(hip).normalize();
    const torsoQ = new THREE.Quaternion().setFromUnitVectors(UP, up).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(lean + breath * 0.012 + fl.z * 2.5, twist + fl.x * 1.5, roll * 0.5, 'YXZ')));
    B.hips.position.copy(hip);
    const pelvisQ = new THREE.Quaternion().setFromUnitVectors(UP, up).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(lean * 0.4, -twist * 0.5, -roll * 0.2, 'YXZ')));
    setWorldQuat(B.hips, pelvisQ); setWorldQuat(B.spine, pelvisQ.clone().slerp(torsoQ, 0.5)); setWorldQuat(B.chest, torsoQ);
    B.chest.scale.set(1 + breath * 0.012, 1, 1 + breath * 0.02);                                         // 呼吸で胸がふくらむ
    for (const S of ['L', 'R']) { const h = st.hands[S], lift = Math.max(0, Math.min(1, (h.y - by + 0.1) / 0.6)); setWorldQuat(B['clav' + S], torsoQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, (S === 'L' ? -1 : 1) * (lift * 0.3 + shrug * 0.18))))); }
    // チョークバッグとカラビナ（腰の加速度で揺れる）
    const hv = hip.clone().sub(this.prevHip).multiplyScalar(1 / Math.max(dt, 1e-3)); this.prevHip.copy(hip);
    const bg = sp.bag.step(V(-hv.y * 0.12, 0, hv.x * 0.25), dt, 2.2, 0.25); B.bag.rotation.set(Math.max(-0.6, Math.min(0.6, bg.x)), 0, Math.max(-0.6, Math.min(0.6, bg.z)));
    for (const bn of this.biners) bn.piv.rotation.set(bn.a.step(-hv.y * 0.2, dt, 2.6, 0.15), 0, bn.b.step(hv.x * 0.4 + bn.s * 0.15, dt, 2.9, 0.15));
    for (const q of this.qd) { const ax = q.a.step(-hv.y * 0.22 - hv.z * 0.3, dt, 2.2, 0.2), az = q.b.step(hv.x * 0.45 + q.s * 0.08, dt, 2.3, 0.2);   /* 上の節: 長さ 0.17m の振り子（1.2Hz）より少し硬く */
      q.p1.rotation.set(ax, 0, az); q.p2.rotation.set(q.a2.step(-ax * 0.55 + q.a.v * -0.04, dt, 3.1, 0.2), 0, q.b2.step(-az * 0.55 + q.b.v * -0.04, dt, 3.1, 0.2)); }   /* 下の節: 上の節の振れを打ち消す向きに遅れて振れる（むちのしなり） */
    // 首と頭・視線（止まっているときは時々あたりを見回す／下を見る）
    this.saccT -= dt; if (this.saccT < 0) { this.saccT = 0.4 + Math.random() * 1.2; this.saccade.set((Math.random() - 0.5) * 0.14, (Math.random() - 0.5) * 0.09, 0); }
    let lookT = st.look || V(bx, by + 1, -0.6);
    if ((st.idle || 0) > 3 && mode === 'climb') { this.idleT -= dt; if (this.idleT < 0) { this.idleT = 1.5 + Math.random() * 2; const k = Math.random(); this.idleLook = k < 0.35 ? V(bx + 0.5, by - 6, 2) : k < 0.6 ? V(bx - 3, by + 0.5, 1.5) : k < 0.8 ? V(bx + 3, by + 1, 1.5) : null; } if (this.idleLook) lookT = this.idleLook; }
    const look = sp.look.step(lookT.clone().add(this.saccade), dt, 3.2, 0.85);
    const headP = worldPos(B.head);
    /* 視線の目標が頭の近くを横切ると（壁の保持点 → 手前のカメラ）向きが 1 tick で反転していた（計測で最大 7,700°/秒）。
       向きは目標の方向へ角速度の上限つきで回す（人の頭の速い振り向きは 1 秒に 300〜400° ほど） */
    const toLook = look.clone().sub(headP); const want = toLook.length() > 0.2 ? toLook.normalize() : (this.headFwd || V(0, 0, -1)).clone();
    if (!this.headFwd) this.headFwd = want.clone();
    { const a = this.headFwd.angleTo(want), mx = 6.5 * dt; if (a > 1e-4) { const ax = new THREE.Vector3().crossVectors(this.headFwd, want); if (ax.lengthSq() < 1e-8) ax.copy(up); this.headFwd.applyAxisAngle(ax.normalize(), Math.min(a, mx)).normalize(); } }
    const fwd = this.headFwd.clone();
    /* 真上の保持点を見ると視線と体の上向きがほぼ平行になり、lookAt の向きが定まらず頭が反転していた。体の正面（-z）から視線への回転として作る */
    const fwdLocal = fwd.clone().applyQuaternion(torsoQ.clone().invert()); if (fwdLocal.z > -0.25) { fwdLocal.z = -0.25; fwdLocal.normalize(); } /* 真後ろ（カメラ）を見るときも首が回る範囲（正面から約 105°）で止める。超えると向きが反転した */
    let headQ = torsoQ.clone().multiply(new THREE.Quaternion().setFromUnitVectors(V(0, 0, -1), fwdLocal));
    const tilt = sp.headTilt.step(0, dt, 3, 0.5);
    if (this.yawnE > 0) headQ.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.32 * this.yawnE, 0, 0)));   /* あくび: 頭を少し後ろへ（上を向く） */
    headQ.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, tilt * 0.9)));
    /* 頭の向き（世界での回転）を 1 秒 420° までに抑える。胴の揺れと視線の回転が重なると 99% 値で 835°/秒あり、人の振り向きより速かった。震え・しびれは抑えたあとに足す */
    if (this.headQPrev && dt > 0) { const a = this.headQPrev.angleTo(headQ), mx = 7.3 * dt; if (a > mx) headQ = this.headQPrev.clone().slerp(headQ, mx / a); }
    this.headQPrev = headQ.clone();
    if (shake || this.zapJ) headQ.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, shake * 2 + this.zapJ * 0.12)));
    const ang = torsoQ.angleTo(headQ); if (ang > 1.15) headQ = torsoQ.clone().slerp(headQ, 1.15 / ang);
    setWorldQuat(B.neck, torsoQ.clone().slerp(headQ, 0.4)); setWorldQuat(B.head, headQ);
    // 眼球は頭より先に、目標（視線の跳びを含む）へ向く
    const eyeDir = lookT.clone().add(this.saccade).sub(headP).normalize().applyQuaternion(headQ.clone().invert());
    this.face.look(eyeDir, dt);
    /* 仕上げ: 実際の肩の位置から、まだ届かない分だけ骨格ごと寄せる（胴の傾きで肩の位置がずれる分を消す） */
    { const add = V(); if (mode === 'climb') for (const S of ['L', 'R']) { const h = st.hands[S]; if (!h.held) continue;
        const sh = worldPos(B['upper' + S]), dv = V(h.x, h.y - 0.092, (h.z ?? 0.08) + 0.045).sub(sh), d = dv.length(), aT = (this.lenArm[0] + this.lenArm[1]) * 0.95; /* やわらかい IK が頭打ちにし始める長さまで寄せる（伸びきりの長さまでだと、つかんだ手が保持点の 3〜8cm 下に残った＝151 回目） */ if (d > aT) add.add(dv.multiplyScalar((d - aT) / d)); }
      add.z = 0; add.clampLength(0, 0.3); this.fixS = this.fixS || V(); this.fixS.lerp(add, 1 - Math.exp(-dt * 40)); B.hips.position.add(this.fixS); B.hips.position.x += this.zapJ * 0.015; } /* 両手の不足を同時に足し、時間で寄せる（1 手ずつ順に寄せると毎 tick 左右に振れた） */
    // 腕
    for (const S of ['L', 'R']) {
      const sg = S === 'L' ? -1 : 1, h = st.hands[S];
      const sh = worldPos(B['upper' + S]);
      /* 伸ばしている間は保持点の 4cm 下、つかんだら 9.2cm 下。切り替えの瞬間に目標が 5.2cm 跳び、つかんだ手が 2〜3cm 浮いた（154 回目）ので、伸ばしの終わり 40% で寄せておく */
      const rk = h.reach && h.rt != null ? Math.min(1, Math.max(0, (h.rt - 0.6) / 0.4)) : 0;
      let target = V(h.x, h.y - (h.held ? 0.092 : 0.04 + 0.052 * rk * rk), (h.z ?? 0.08) + 0.045);
      if (h.held && held === 1) target.x += shake * 1.5;
      if (this.kick) { const kx = this.kick[S].step(V(), dt, 2.2, 0.55); if (!h.held) target.add(kx); }   /* 当たってはじかれた手（つかみ直すまで足す） */
      if (mode === 'fall') target = sh.clone().add(V(sg * 0.35, 0.3 + Math.sin(this.t * 13 + sg) * 0.15, 0.25));
      if (mode === 'joy') target = sh.clone().add(V(sg * (0.18 + (S === 'R' ? 0.06 : 0)), S === 'R' ? 0.52 + Math.sin(this.t * 9) * 0.05 : 0.3, 0.05));
      const w = sp.wrist[S].step(target, dt, h.held ? 14 : 7, h.held ? 0.9 : 0.75);
      const pole = sh.clone().add(V(sg * 0.5, -0.6, 0.45));
      /* やわらかい IK（脚と同じ）: 腕の長さの 94% からは届く距離をなだらかに頭打ちにし、足りない分は手首の付け根を前腕の向きに伸ばして埋める。
         伸びきり寸前はひじが手のわずかな動きで大きく振れ、前腕の跳びの 5〜6 割がそこで起きていた（147 回目の計測） */
      const armL = this.lenArm[0] + this.lenArm[1], dvA = w.clone().sub(sh), dA = dvA.length(), ka0 = 0.94 * armL, softA = 0.05 * armL;
      const wS = dA > ka0 ? sh.clone().addScaledVector(dvA, (ka0 + softA * (1 - Math.exp(-(dA - ka0) / softA))) / dA) : w;
      const ik = solveTwoBone(this.lenArm[0], this.lenArm[1], sh, wS, pole);
      (this.shPrev = this.shPrev || {})[S] = sh.clone();   /* 191 回目: 肩の位置（次の tick の腰の対角の寄せの量に使う） */
      const ref0 = V(0, 0, 1);
      aimBone(B['upper' + S], this.bind['upper' + S], ref0, ik.mid.clone().sub(sh), ik.bend);
      aimBone(B['fore' + S], this.bind['fore' + S], ref0, ik.end.clone().sub(ik.mid), ik.bend);
      this.handBind = this.handBind || {}; if (!this.handBind[S]) this.handBind[S] = B['hand' + S].position.clone();
      B['hand' + S].position.copy(this.handBind[S]);
      /* つかんでいる手は 8cm まで（つかんだ瞬間の 1 tick に体の持ち上げが遅れても手を保持点に残す＝153 回目、最大 5.7 → 3.0cm・跳びは増えず） */
      if (wS !== w) { B['fore' + S].updateMatrixWorld(true); const fo = B['fore' + S], a0 = fo.localToWorld(this.handBind[S].clone()); B['hand' + S].position.copy(fo.worldToLocal(a0.add(w.clone().sub(wS).clampLength(0, h.held ? 0.08 : 0.05)))); }
      const fdir = ik.end.clone().sub(ik.mid).normalize();
      const fingersUp = h.held ? V(sg * 0.1, 1, -0.18).normalize() : fdir.clone().add(V(0, 0.2, -0.3)).normalize();
      const x = new THREE.Vector3().crossVectors(fingersUp, V(0, 0, 1)).normalize(), z = new THREE.Vector3().crossVectors(x, fingersUp).normalize();
      setWorldQuat(B['hand' + S], new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, fingersUp, z)));
      const gl = this.gloves[S];
      if (gl.target > 1) gl.target = Math.max(h.curl ?? 0.9, gl.target - dt * 2);
      else gl.set(mode === 'fall' ? 0.1 + Math.abs(Math.sin(this.t * 12 + sg)) * 0.3 : mode === 'joy' ? (S === 'R' ? 1 : 0.4) : h.curl ?? (h.held ? 0.95 : 0.2), h.held ? 0 : 0.6, h.reach ? 0.4 : 0);
      gl.update(dt);
    }
    // 脚
    for (const S of ['L', 'R']) {
      const sg = S === 'L' ? -1 : 1, f = this.feet[S];
      const thigh = worldPos(B['thigh' + S]); (this.thighPrev ||= {})[S] = thigh.clone().setZ(thigh.z - (this.kneeZ || 0));   /* 押し出す前の股関節（次の tick の押し出し量の計算用） */
      let dangle = !(st.feet && st.feet[S]);
      let tgt = st.feet && st.feet[S] ? (st.feet[S].smear ? V(st.feet[S].x, st.feet[S].y, st.feet[S].z + 0.1) : V(st.feet[S].x, st.feet[S].y + 0.088, st.feet[S].z != null ? st.feet[S].z + 0.05 : 0.13)) :   /* smear: 壁に足の裏を押しつける（足首は壁から 0.1m） */ V(thigh.x + sg * 0.1, thigh.y - 0.76, Math.max(0.2, thigh.z - 0.17) + Math.sin(this.t * 2 + sg) * 0.03);   /* ぶら下がる足の奥行きは腰に合わせる（222 回目: 壁から 0.2m 固定だったので、ひとやすみの床板の外を回る間、すねが壁の方へ戻って床板に入っていた） */
      { const a = st.feet && st.feet[S] && st.feet[S].alt; if (a && tgt.distanceTo(thigh) > (this.lenLeg[0] + this.lenLeg[1]) * 1.02) tgt = V(a.x, a.y, a.z + 0.1); }   /* 足場に届かなければ壁に押しつける（180 回目） */
      if (st.feet && st.feet[S] && tgt.distanceTo(thigh) > (this.lenLeg[0] + this.lenLeg[1]) * 1.02) dangle = true, tgt = V(thigh.x + sg * 0.1, thigh.y - 0.78, Math.max(0.22, thigh.z - 0.15) + Math.sin(this.t * 2 + sg) * 0.03); /* 体を引き上げて足場に届かない足はぶら下げる（伸びきった脚で足場に張りつかない） */
      if (this.restS === S && !dangle) tgt.add(V(sg * 0.03, 0.09, 0.07));   /* 休む足は足場から浮かせる */
      if (mode === 'fall') tgt = thigh.clone().add(V(sg * 0.25, -0.55 + Math.sin(this.t * 14 + sg * 2) * 0.15, 0.4));
      if (mode === 'joy') tgt = V(thigh.x + sg * 0.11, Math.max(thigh.y - 0.84, (st.floorY ?? -9) + 0.088), 0.2);
      if (!f.pos) { f.pos = tgt.clone(); f.from = tgt.clone(); f.target = tgt.clone(); }
      if (dangle && f.dangle && f.t >= 1) f.target.lerp(tgt, 1 - Math.exp(-dt * 8)); /* ぶら下がった足は体について行くだけ（小さなずれのたびに一歩を踏み直さない） */
      else if (f.target.distanceTo(tgt) > 0.06) { f.from = f.pos.clone(); f.target = tgt.clone(); f.t = 0; f.snd = false; f.rate = 4.5 * Math.max(0.75, Math.min(1, 0.22 / Math.max(0.01, f.from.distanceTo(tgt)))); }   /* 遠い一歩はゆっくり（181 回目: 壁に足を押しつけるようになって踏みかえが増え、1 tick に 5cm を超えて動く骨が 7% 増えた） */ else f.target.lerp(tgt, 1 - Math.exp(-dt * 13.4));  /* 60fps で 0.2 と同じ。120Hz の画面でも足の追い方が変わらないように時間で決める */
      f.dangle = dangle; f.t = Math.min(1, f.t + dt * (f.rate || 4.5));
      const e = f.t * f.t * (3 - 2 * f.t);
      f.pos.lerpVectors(f.from, f.target, e); f.pos.z += Math.sin(e * Math.PI) * 0.12; f.pos.y += Math.sin(e * Math.PI) * 0.05;
      /* 足が足場に着いた tick を音のために記録する: 踏みかえの終わり（f.t＝1）では、なめらかな減速のため足は 1〜2 tick 前に着いて見えていた（219 回目の計測）。
         描画の足が目標から 1.2cm 以内に入った最初の tick にする（一歩につき 1 回） */
      if (!f.snd && f.t > 0.3 && !dangle && mode === 'climb' && st.feet && st.feet[S] && !st.feet[S].ground && f.pos.distanceTo(f.target) < 0.012) { f.snd = true; const d = f.from.distanceTo(f.target); if (d > 0.05) (this.footEv ||= []).push({ side: S, x: f.target.x, y: f.target.y - 0.088, z: f.target.z, d }); }
      { const minD = (this.lenLeg[0] + this.lenLeg[1]) * 0.66, dv = f.pos.clone().sub(thigh), dl = dv.length(); if (dl < minD && dl > 1e-4) f.pos.copy(thigh).addScaledVector(dv, minD / dl); } /* 脚をたたみ過ぎるとひざの向きが反転する（1 tick ですねが 28〜35cm 跳んだ）。壁の前でひざが曲がる限度で止める */
      const pole = thigh.clone().add(V(sg * (0.6 + 0.5 * Math.max(0, this.diag * sg)), 0, -0.25));   /* 伸ばす手の側のひざを外へ開く。ひざは壁へ向けず外へ開く（220 回目: 以前はひざの骨が壁から最短 1.5cm で、ひざが壁にめり込んでいた → 13〜15cm） */
      /* やわらかい IK: 脚が伸びきる手前（長さの 94% から）は届く距離をなだらかに頭打ちにする。伸びきり寸前はひざの位置が足先のわずかな動きで
         大きく振れ、すねが 1 tick で跳んでいた（145 回目の計測: すねの跳びの 64〜73% が伸び 97% 以上で起きていた） */
      const legL = this.lenLeg[0] + this.lenLeg[1], dvL = f.pos.clone().sub(thigh), dL = dvL.length(), k0 = 0.94 * legL, soft = 0.05 * legL;
      const fpos = dL > k0 ? thigh.clone().addScaledVector(dvL, (k0 + soft * (1 - Math.exp(-(dL - k0) / soft))) / dL) : f.pos;
      const ik = solveTwoBone(this.lenLeg[0], this.lenLeg[1], thigh, fpos, pole);
      const ref0 = V(0, 0, -1);
      aimBone(B['thigh' + S], this.bind['thigh' + S], ref0, ik.mid.clone().sub(thigh), ik.bend);
      aimBone(B['shin' + S], this.bind['shin' + S], ref0, ik.end.clone().sub(ik.mid), ik.bend);
      /* やわらかい IK で届かなかった分（最大 3cm ほど）は、足首の付け根をすねの向きに少し伸ばして埋める（足は足場に着いたまま。すねが 4% 伸びる程度で目には見えない） */
      this.footBind = this.footBind || {}; if (!this.footBind[S]) this.footBind[S] = B['foot' + S].position.clone();
      B['foot' + S].position.copy(this.footBind[S]);
      f.st = (f.st ?? 0) + ((mode === 'climb' && !dangle ? 1 : 0) - (f.st ?? 0)) * (1 - Math.exp(-dt * 8));   /* 伸ばす量は切り替えずなめらかに（入り切りで足先が跳んだ） */
      if (fpos !== f.pos && f.st > 0.01) { B['shin' + S].updateMatrixWorld(true); const sh = B['shin' + S], a0 = sh.localToWorld(this.footBind[S].clone()), gap = f.pos.clone().sub(fpos).clampLength(0, 0.05).multiplyScalar(f.st);
        B['foot' + S].position.copy(sh.worldToLocal(a0.add(gap))); }
      const onWall = !!(st.feet && st.feet[S] && !st.feet[S].ground);
      /* 足を運ぶ間はかかとを上げ（前半）、壁の足場に置く直前につま先をさらに下げてつま先から当てる（後半、角度は負＝つま先が下）。置いたら壁に立つ角度へ */
      const ss = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
      const toeTilt = mode === 'fall' ? 0.6 : (f.t < 1 ? -0.5 * Math.sin(Math.PI * Math.min(1, e / 0.7)) + (onWall ? -0.6 * ss(0.55, 0.92, e) : 0) : onWall ? 0.25 : -0.02);
      /* 足首とつま先の角度は 1 tick で切り替えず時間で寄せる（つま先が 0.45rad 跳ぶのを計測で確認したため） */
      const ka = 1 - Math.exp(-dt * 24);   /* かかとを下ろす速さ: 置いてから 0.1 秒（6 tick）で下りきる（18 では 0.13 秒） */ f.tilt = f.tilt == null ? toeTilt : f.tilt + (toeTilt - f.tilt) * ka; f.toe = (f.toe ?? 0) + ((onWall && f.t >= 1 ? -0.45 : 0) - (f.toe ?? 0)) * ka;
      setWorldQuat(B['foot' + S], new THREE.Quaternion().setFromEuler(new THREE.Euler(f.tilt, -twist * 0.3 - sg * 0.12, 0)));
      B['toe' + S].rotation.set(f.toe, 0, 0);                                    // つま先で立つと指の付け根が曲がる
    }
    // 表情
    const ex = { ...(EXPR[st.expr] || EXPR.calm) }; if (tremor > 0.5 && st.expr === 'strain') ex.jaw = 0.22; { const k = st.expr === 'reach' || st.expr === 'calm' || st.expr === 'glad' ? Math.max(0, Math.min(1, ((this.armE || 0) - 1.0) / 0.05)) : 0; this.strainK = (this.strainK || 0) + (k - (this.strainK || 0)) * (1 - Math.exp(-dt * 6));
      if (this.strainK > 0.01) { const S2 = EXPR.strain, q = this.strainK; for (const n of ['smile', 'jaw', 'browUp', 'browDown', 'blink']) ex[n] = (ex[n] || 0) * (1 - q) + (S2[n] || 0) * q; } }   /* こらえる顔を混ぜる（204 回目）: つかんでいる腕が伸びきって保持点に届ききらない（腕の長さの 100% を超える）ほど、歯を食いしばり眉を寄せる。片手の時間が伸ばしの 0.2 秒ほどしかなく、こらえる顔がほとんど出なかった */
    if (st.cheer > 0) { const c = st.cheer; ex.smile = Math.max(ex.smile || 0, 0.95 * c); ex.browDown = (ex.browDown || 0) * (1 - 0.6 * c); ex.browUp = Math.max(ex.browUp || 0, 0.3 * c); }   /* 少し嬉しい（10m ごと）は、いまの表情（伸ばしの集中など）の上にほほえみを重ねる */ if (this.yawnE > 0) { const e = this.yawnE; ex.jaw = Math.max(ex.jaw || 0, 0.95 * e); ex.blink = Math.max(ex.blink || 0, 0.8 * e); ex.browUp = Math.max(ex.browUp || 0, 0.45 * e); ex.smile = (ex.smile || 0) * (1 - e); ex.browDown = (ex.browDown || 0) * (1 - e); }
    this.expr.update(dt, ex, this.face);
    for (const tl of this.tails) {
      /* はちまきの端も体の動きで遅れて揺れる（上へ動くと端が下がり、横へ動くと反対へなびく）。止まると 0.3〜0.5 秒で収まる */
      const iy = Math.max(-0.5, Math.min(0.5, hv.y * 0.35)), ix = Math.max(-0.4, Math.min(0.4, -hv.x * 0.3));
      const wk = Math.max(0, Math.min(1.5, (st.wind || 1) - 1));   /* 風の強さで布の張りと減衰を変える（216 回目）: 強い風では張って速く（周波数 ×1.3）、減衰は小さく（0.4 → 0.3）はためく */
      const a = tl.a.step(0.7 + Math.sin(this.t * 6.5 * (1 + 0.2 * wk) + tl.s) * 0.22 * (st.wind || 1) + (mode === 'fall' ? -1.6 : 0) + iy, dt, 3 * (1 + 0.2 * wk), 0.4 / (1 + 0.22 * wk));
      const b2 = tl.b.step(0.35 + Math.sin(this.t * 7.3 * (1 + 0.2 * wk) + tl.s * 2) * 0.3 * (st.wind || 1) + iy * 0.6, dt, 4 * (1 + 0.2 * wk), 0.4 / (1 + 0.22 * wk));
      if (!tl.z) tl.z = new Spring1(0); const z = tl.z.step(ix, dt, 2.5, 0.35);
      tl.t.rotation.set(a, 0, tl.s * 0.3 + z); tl.j.rotation.x = b2 + Math.sin(this.t * 23 + tl.s * 1.7) * 0.14 * wk;   /* 強い風では端の節が細かく（1 秒に 3.7 回）ばたつく */
    }
  }
}

// ---- 一人称の手（VR）: 主人公と同じ手袋（骨入り）と、同じ赤い袖 ----
export class FirstPersonHands {
  constructor(M) {
    this.group = new THREE.Group(); this.hands = {};
    for (const s of ['L', 'R']) {
      const g = new THREE.Group();
      const glove = makeGlove(s, M, 1.0);
      const fore = new THREE.Mesh(lathe(0.24, 0.043, 0.034, 28), M.sleeve); fore.castShadow = true;
      g.add(glove.group, fore); this.group.add(g);
      this.hands[s] = { g, glove, hand: { group: glove.group }, fore, pos: new Spring3(), q: new THREE.Quaternion(), first: true };
    }
  }
  set(s, pos, quat, curl, heldAt, dt = 1 / 72, toward = null) {
    const h = this.hands[s], gg = h.glove.group;
    const p = heldAt || pos;
    if (h.first || !heldAt) { h.pos.snap(p); h.first = false; } else h.pos.step(p, dt, 22, 0.9);
    gg.position.copy(h.pos.x);
    let q;
    if (heldAt) { const sg = s === 'L' ? -1 : 1; q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(1, 0, 0), V(sg * 0.1, 1, 0).normalize(), V(0, 0, 1))); }
    else q = quat.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + 0.25, 0, 0)));
    h.q.slerp(q, heldAt ? 0.35 : 1); gg.quaternion.copy(h.q);
    h.glove.set(curl, curl < 0.3 ? 0.4 : 0); h.glove.update(dt);
    const back = V(0, -1, 0).applyQuaternion(gg.quaternion);
    let elbow = gg.position.clone().add(back.clone().multiplyScalar(0.262));
    if (toward) { const d = toward.clone().sub(gg.position); d.y -= 0.12; if (d.lengthSq() > 1e-4) elbow = gg.position.clone().add(d.normalize().multiplyScalar(0.262)); } // 肩の方向（肘は少し下がる）
    const wristIn = gg.position.clone().add(V(0, -0.022, 0).applyQuaternion(gg.quaternion));
    h.fore.position.copy(elbow); h.fore.quaternion.setFromUnitVectors(UP, wristIn.clone().sub(elbow).normalize());
  }
}

// ---- 窓の住人: 'oyaji'（はげ頭・口ひげ・肌着）/ 'obachan'（パーマ・めがね・割烹着）。前は +z（窓の外） ----
export class ResidentModel {
  constructor(M, kind = 'oyaji') {
    this.kind = kind; const oy = kind === 'oyaji';
    const r = this.r = makeRigged('resident-' + kind, { skin: oy ? M.skinOyaji : M.skinObachan, hair: M.hair, cloth: oy ? M.clothTank : M.clothBlouse, band: M.apron });
    this.group = new THREE.Group(); this.group.name = 'resident'; this.group.add(r.mesh);
    const B = this.B = r.bones;
    this.face = makeFace(M, B.head, r.json.face, { tex: M.eyeTexRes });
    this.expr = new Expression(r);
    if (!oy) { const gm = new THREE.MeshStandardMaterial({ color: 0x7a4a22, metalness: 0.7, roughness: 0.3 }); const f = r.json.face;
      for (const k of ['eyeL', 'eyeR']) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0195, 0.002, 8, 28), gm); ring.position.set(f[k][0], f[k][1], f[k][2] + 0.017); ring.scale.y = 0.82; B.head.add(ring); }
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.02, 6), gm); br.rotation.z = Math.PI / 2; br.position.set(0, f.eyeL[1] + 0.004, f.eyeL[2] + 0.022); B.head.add(br); }
    /* 手の指（213 回目）: 住人の手は指のない形だったので、主人公の手袋と同じ指の骨入りの手を肌の色で付ける（もとの手は手首の骨を縮めて隠す）。
       ふだんは軽く曲げ、桟や窓棒は握り、おやじの腕組みは軽く握る。おばちゃんは手を振るとき指を開き、「あぶないわよ」は人差し指だけ立てる */
    this.hands = {}; { const skinM = new THREE.MeshStandardMaterial({ color: oy ? 0xd9a078 : 0xe9b996, roughness: 0.55 });   /* 体の肌は頂点の色で塗っているので、手は同じ色のふつうの材質（作り元の色 tools/build-characters.mjs と同じ） */
      for (const [S, X, Z] of [['L', V(0, 0, -1), V(-1, 0, 0)], ['R', V(0, 0, 1), V(1, 0, 0)]]) { const gl = makeGlove(S, { glove: skinM, strap: this.noStrap || (this.noStrap = new THREE.MeshBasicMaterial({ visible: false })) }, 1);   /* 手袋のバンドは描かない */ B['hand' + S].scale.setScalar(0.04);
        gl.group.scale.setScalar(0.91 / 0.04); gl.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, V(0, -1, 0), Z)); B['hand' + S].add(gl.group); this.hands[S] = gl; } }
    this.sp = { chest: new Spring1(0), head: new Spring1(0), armL: new Spring3(V(-0.15, 0, 0)), armR: new Spring3(V(-0.15, 0, 0)), elL: new Spring1(-0.2), elR: new Spring1(-0.2) };
    this.t = Math.random() * 10;
    const P = r.bindPos; this.bind = {}; for (const S of ['L', 'R']) { this.bind['upper' + S] = P['fore' + S].clone().sub(P['upper' + S]); this.bind['fore' + S] = P['hand' + S].clone().sub(P['fore' + S]); }
    this.lenArm = [P.foreL.distanceTo(P.upperL), P.handL.distanceTo(P.foreL)]; this.gripSp = { L: null, R: null };
    /* 窓棒（先に鉤のついた木の棒）: 桟が高くて手が届かないあいだ、これで引っかけて下ろす（183 回目） */
    { const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.7 }), metal = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.8, roughness: 0.35 });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 1, 8), wood); shaft.position.y = 0.5;
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.005, 6, 12, Math.PI * 1.3), metal); hook.position.set(0, 1.0, 0.018); hook.rotation.y = Math.PI / 2;
      this.pole = new THREE.Group(); this.poleShaft = shaft; this.poleHook = hook; this.pole.add(shaft, hook); this.pole.visible = false; this.group.add(this.pole); }
  }
  update(dt, mode, k = 0, grip = null) {   /* grip: { L, R } 手で持つ点（ワールド座標）。窓を閉めるときはガラス戸の下の桟をつかんで引き下ろす */
    dt = Math.min(dt, 0.05); this.t += dt;
    /* 住人ごとの癖: おやじは大振りでゆっくり（ばねが遅く振れ幅 1.2 倍）、おばちゃんは小刻みでせかせか（ばねが速く振れ幅 0.8 倍・ゆれも速い）*/
    const P = this.kind === 'oyaji' ? { f: 0.75, a: 1.2, sh: 11, sw: 0.9, say: 1.2 } : { f: 1.45, a: 0.8, sh: 26, sw: 2.3, say: 3.5 };
    const B = this.B, sp = this.sp, shake = Math.sin(this.t * P.sh);
    let chest = 0, head = 0, arm = V(-0.15, 0, 0.1), el = -0.25, ex = EXPR.idle;
    if (mode === 'close') { chest = 0.05; head = 0.15; arm = V(-2.7 + k * 1.3, 0, 0.15); el = -0.5; ex = EXPR.huff; }
    else if (mode === 'lean') { chest = 0.45; head = 0.3 + shake * 0.03; arm = V(-2.5, 0, 0.25); el = -0.7; ex = EXPR.mischief; if (Math.random() < dt * P.say) this.expr.say(0.4); }
    else if (mode === 'throw') { chest = 0.55; head = 0.25; arm = V(-1.0, 0, 0.2); el = -0.1; ex = EXPR.shout; }
    else if (mode === 'angry') { chest = 0.15; head = 0.1; arm = V(-2.4 + shake * 0.2, 0, 0.3); el = -1.3; ex = EXPR.angry; }
    else { head = Math.sin(this.t * 1.3 * P.sw) * 0.12; }
    chest *= P.a; head *= P.a; arm.z *= P.a; el *= P.a;
    const gp = this.group.position, moved = !this.prevPos || this.prevPos.distanceTo(gp) > 0.3; this.prevPos = (this.prevPos || V()).copy(gp);
    if (mode !== this.prevMode || moved) { this.gripSp = {}; this.prevMode = mode; }   /* 役が変わる・別の窓へ移るときは、手で持つ点のばねを新しい点から始める。前の窓の点から手が体の前を横切り、出はじめに窓台の下まで振れていた（186 回目） */
    const c = sp.chest.step(chest, dt, 3 * P.f, 0.6), hd = sp.head.step(head, dt, 4 * P.f, 0.5);
    B.chest.rotation.set(c + Math.sin(this.t * 1.7 * P.sw) * 0.012 * P.a, 0, 0); B.head.rotation.set(hd, Math.sin(this.t * 1.7 * P.sw) * 0.2 * P.a * (mode === 'idle' ? 1 : 0.3), 0);
    /* 住人ごとの決まったしぐさ（短い出番でも見分けがつくように）:
       おやじ = 予告のあいだ腕を組んで見下ろす（ゆっくりうなずく）。おばちゃん = 予告のあいだ右手を顔の横で振る（あらあら）、窓は右手だけで閉めて左手の人差し指を振る（あぶないわよ） */
    const own = { L: null, R: null }, oy = this.kind === 'oyaji';
    if (oy && mode === 'lean') { own.L = own.R = { arm: V(-0.4, 0, -0.4), el: -2.1, tw: 1.6 }; B.head.rotation.x += Math.sin(this.t * 2.2) * 0.08; }
    if (!oy && mode === 'lean') own.R = { arm: V(-2.75, 0, 0.35), el: -1.0 + Math.sin(this.t * 11) * 0.45 };
    if (!oy && mode === 'close') { own.L = { arm: V(-1.55, 0, 0.3), el: -1.65 + Math.sin(this.t * 13) * 0.3 }; if (grip) grip = { R: grip.R }; }
    if (mode === 'lean' && grip) { if (oy) own.L = own.R = null; else { grip = { L: grip.L }; own.L = null; } }   /* 落下物を持つ（185 回目）: おやじは腕組みをやめて両手で、おばちゃんは左手で持って右手は振ったまま */
    this.gesture = { L: !!own.L, R: !!own.R };
    /* 桟が腕の届く距離（腕の長さの 0.97 倍）より 3cm 以上遠いあいだは窓棒を使う（183 回目: 閉め始めは桟まで最大 41cm 届かず、手が宙をつかんでいた。体ごと持ち上げる案は、
       腰から下のない住人の体が窓の中に浮いて見えたのでやめた）。右手は桟の方へ届くだけ伸ばし、棒の鉤を桟にかける。おやじは左手で棒の下を持つ */
    this.poleOn = false; this.poleTip = null;
    if (mode === 'close' && grip && grip.R) { this.group.updateMatrixWorld(true); const sh = worldPos(B.upperR), dv = grip.R.clone().sub(sh), d = dv.length(), reach = (this.lenArm[0] + this.lenArm[1]) * 0.97;
      if (d > reach + 0.03) { const dir = dv.multiplyScalar(1 / d), hR = sh.clone().addScaledVector(dir, reach); this.poleOn = true; this.poleTip = grip.R.clone(); this.poleDir = dir;
        grip = { R: hR }; if (oy) { const hL = hR.clone().addScaledVector(dir, -0.22); hL.x -= 0.05; grip.L = hL; } } }
    this.effGrip = grip;
    for (const [S, sg] of [['L', -1], ['R', 1]]) {
      const ar = own[S] ? own[S].arm : arm, eS = own[S] ? own[S].el : el;
      const a = sp['arm' + S].step(V(ar.x, ar.y, ar.z * -sg), dt, 4 * P.f, 0.55);
      if (!this.twSp) this.twSp = { L: new Spring1(0), R: new Spring1(0) }; const tw = this.twSp[S].step(own[S]?.tw ? own[S].tw * -sg : 0, dt, 4 * P.f, 0.7);   /* 腕組み: 上腕を内側へひねって前腕を胸の前で重ねる */
      B['upper' + S].rotation.set(a.x, tw, a.z); B['fore' + S].rotation.x = sp['el' + S].step(eS, dt, 5 * P.f, 0.6);
      if (grip && grip[S]) { this.group.updateMatrixWorld(true);
        if (!this.gripSp[S]) this.gripSp[S] = new Spring3(grip[S]); const gs = this.gripSp[S]; if (gs.prevT && gs.prevT.distanceTo(grip[S]) > 0.04) gs.locked = false; gs.prevT = (gs.prevT || V()).copy(grip[S]); let tg = gs.step(grip[S], dt, 6 * P.f, 0.9);
        const gd = tg.distanceTo(grip[S]); if (!gs.locked && gd < 0.035) { gs.x.lerp(grip[S], 1 - Math.exp(-dt * 25)); if (gs.x.distanceTo(grip[S]) < 0.003) gs.locked = true; }
        if (gs.locked) { gs.x.copy(grip[S]); gs.v.set(0, 0, 0); } tg = gs.x;   /* 一度つかんだら持つ点にぴったりついて動く（188 回目: 動く桟をばねで追うと 2.5cm 遅れていた）。持つ点が 1 tick で 4cm 以上とんだら（棒→手）またばねで寄せる */
        const sh = worldPos(B['upper' + S]), ik = solveTwoBone(this.lenArm[0], this.lenArm[1], sh, tg, sh.clone().add(V(sg * 0.45, -0.5, -0.25)));
        aimBone(B['upper' + S], this.bind['upper' + S], V(0, 0, 1), ik.mid.clone().sub(sh), ik.bend); aimBone(B['fore' + S], this.bind['fore' + S], V(0, 0, 1), ik.end.clone().sub(ik.mid), ik.bend); }
      else this.gripSp[S] = null;
    }
    /* 窓棒は急に現れず、手の中から桟まで 0.3 秒ほどでのびて鉤をかけ、手で持てる高さになったら手の中へ縮めてしまう（184 回目） */
    if (mode !== 'close') { this.poleK = 0; this.poleLast = null; }   /* 別の窓・別の役で使い回すとき、前の窓の桟へ棒がのびたまま残らないように（186 回目） */
    if (this.poleOn) this.poleLast = this.poleTip.clone(); this.poleK = (this.poleK || 0) + ((this.poleOn ? 1 : 0) - (this.poleK || 0)) * (1 - Math.exp(-dt * (this.poleOn ? 9 : 12)));
    if (this.poleK > 0.02 && this.poleLast) { this.group.updateMatrixWorld(true); const hp = worldPos(B.handR), dir = this.poleLast.clone().sub(hp), full = dir.length(); dir.multiplyScalar(1 / Math.max(1e-4, full));
      const tip = hp.clone().addScaledVector(dir, full * this.poleK), base = hp.clone().addScaledVector(dir, -0.35 * this.poleK), len = Math.max(0.02, base.distanceTo(tip));   /* 棒は手より 35cm 下から桟まで（のびる途中は短い） */
      const lb = this.group.worldToLocal(base.clone()), lt = this.group.worldToLocal(tip.clone()); this.pole.position.copy(lb); this.pole.quaternion.setFromUnitVectors(V(0, 1, 0), lt.clone().sub(lb).normalize()); this.pole.scale.set(1, len, 1); this.poleHook.scale.set(1, 1 / len, 1);
      this.pole.visible = true; this.poleTipNow = tip; } else { this.pole.visible = false; this.poleTipNow = null; }
    for (const S of ['L', 'R']) { const gl = this.hands[S]; if (!gl) continue; let c = 0.35, spd = 0, pt = 0;
      if ((this.effGrip && this.effGrip[S]) || (S === 'R' && this.poleOn)) c = 0.85;
      else if (own[S]) { if (oy) c = 0.55; else if (mode === 'lean' && S === 'R') { c = 0.04; spd = 0.9; } else if (mode === 'close' && S === 'L') { c = 1; pt = 1.5; } }
      gl.set(c, spd, pt); gl.update(dt);
      if (!this.twH) this.twH = { L: new Spring1(0), R: new Spring1(0) }; this.B['hand' + S].rotation.y = this.twH[S].step(spd > 0 ? -Math.PI / 2 : 0, dt, 5, 0.8); }   /* 手を振るときは手首をひねって手のひらを外（窓の外の主人公）へ向ける */
    this.expr.update(dt, ex, this.face);
    this.face.look(V(Math.sin(this.t * 0.9) * 0.15, mode === 'idle' ? 0 : this.poleOn ? 0.35 : -0.28, 1).normalize(), dt); // 下の主人公を見る（窓棒を使う間は桟を見上げる）
  }
}

// ---- 鳥（カモメ）: 翼は 3 節＋風切羽。羽ばたきは付け根→先へ位相が遅れ、打ち下ろしは速く・打ち上げは翼を折る ----
export class BirdModel {
  constructor(M) {
    const r = this.r = makeRigged('bird', { body: M.body, beak: M.beak });
    this.group = new THREE.Group(); this.group.name = 'bird'; this.group.add(r.mesh);
    this.B = r.bones;
    this.face = makeFace(M, r.bones.head, { ...r.json.face, eyeRadius: 0.0145, eyeL: [-0.0365, 0.014, 0.031], eyeR: [0.0365, 0.014, 0.031] }, { tex: M.eyeTexBird, noTeeth: true });
    for (const e of this.face.eyes) e.piv.rotation.y = e.s * 1.25;
    /* いじわるそうな太い眉（前下がり）。「じゃましに来る」役だと一目で分かるように */
    { const bm = new THREE.MeshStandardMaterial({ color: 0x20252c, roughness: 0.8 });
      for (const s of [-1, 1]) { const br = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.013, 0.05), bm); br.position.set(s * 0.049, 0.034, 0.034); br.rotation.set(0.55, s * 0.28, s * -0.25); r.bones.head.add(br);
        /* ゲーム中は頭が 12px ほどしかなく、目も細い眉も見えなかった。目のまわりを黒い「くま取り」にして、遠目でも顔つきが分かるようにする */
        const pt = new THREE.Mesh(new THREE.SphereGeometry(0.021, 12, 8), bm); pt.scale.set(0.5, 0.95, 1.45); pt.position.set(s * 0.036, 0.017, 0.03); pt.rotation.x = 0.35; r.bones.head.add(pt); } }
    this.t = Math.random() * 10; this.glide = new Spring1(0);
  }
  update(dt, speed = 1, vy = 0) {
    dt = Math.min(dt, 0.05); this.vyS = (this.vyS ?? 0) + (vy - (this.vyS ?? 0)) * (1 - Math.exp(-dt * 8)); this.t += dt * speed * (1 + Math.max(0, Math.min(0.2, this.vyS * 0.4)));
    /* 上がるときは羽ばたき（少し速く）、下がるときは羽を広げて滑空（207 回目。遠くの群れと同じ決まりを近くのカモメにも）。水平のときはもとの 5 秒ごとの滑空 */
    const glT = this.vyS < -0.15 ? 1 : this.vyS > 0.1 ? 0 : (((this.t % 5) > 3.6) ? 1 : 0);
    const gl = this.glide.step(glT, dt, 2, 1);
    const ph = this.t * 18.2, w = Math.sin(ph), down = Math.cos(ph) < 0 ? 1 : 0;   // 打ち下ろし中か。羽ばたきは毎秒 2.9 回（セグロカモメ類の実測 2.5〜3 回に合わせた。以前は 1.5 回でゆっくりすぎた）
    const a1 = (w * 0.75 + 0.1) * (1 - gl) + gl * 0.1, a2 = (Math.sin(ph - 0.9) * 0.6 - (1 - down) * 0.35) * (1 - gl) - gl * 0.06, a3 = (Math.sin(ph - 1.6) * 0.5 - (1 - down) * 0.3) * (1 - gl) - gl * 0.05;
    for (const [S, s] of [['L', -1], ['R', 1]]) {
      this.B['wing1' + S].rotation.set(0, (1 - down) * 0.15 * s * (1 - gl), s * a1); this.B['wing2' + S].rotation.set(0, (1 - down) * 0.12 * s * (1 - gl), s * a2); this.B['wing3' + S].rotation.set(0, (1 - down) * 0.15 * s * (1 - gl), s * a3);
    }
    this.B.tail.rotation.x = Math.sin(ph + 0.5) * 0.1 + gl * 0.1;
    this.B.neck.rotation.x = -Math.cos(ph) * 0.05 * (1 - gl); this.B.head.rotation.set(Math.sin(this.t * 3) * 0.06 + Math.cos(ph) * 0.05 * (1 - gl), Math.sin(this.t * 1.7) * 0.2, 0);
    this.B.root.position.y = -Math.cos(ph) * 0.035 * (1 - gl);
  }
}

// ---- ヘリコプターとパイロット（機体は少し揺れ、パイロットは手を振る） ----
export class HelicopterModel {
  constructor(M) {
    const g = this.group = new THREE.Group(); g.name = 'heli';
    const body = this.body = new THREE.Group(); g.add(body);
    const bodyM = new THREE.MeshPhysicalMaterial({ color: 0xf2c230, metalness: 0.3, roughness: 0.3, clearcoat: 0.8 }), dark = new THREE.MeshStandardMaterial({ color: 0x2a2f36, metalness: 0.6, roughness: 0.4 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x9cc8e6, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.4 });
    const hull = new THREE.Mesh(ellipsoid(0.78, 0.72, 1.25, 40, 28), bodyM); hull.position.z = -0.25; hull.castShadow = true; body.add(hull);
    const bubble = new THREE.Mesh(ellipsoid(0.72, 0.64, 0.78, 32, 20), glass); bubble.position.set(0, 0.1, 0.5); body.add(bubble);
    const boom = new THREE.Mesh(lathe(2.6, 0.22, 0.08, 24), bodyM); boom.rotation.x = -Math.PI / 2; boom.position.set(0, 0.2, -1.0); body.add(boom);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.7, 0.4), bodyM); fin.position.set(0, 0.5, -3.5); body.add(fin);
    this.tailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.9, 0.08), dark); this.tailRotor.position.set(0.1, 0.45, -3.5); body.add(this.tailRotor);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.4, 12), dark); mast.position.set(0, 0.85, 0); body.add(mast);
    this.rotor = new THREE.Group(); this.rotor.position.set(0, 1.05, 0); body.add(this.rotor);
    for (let i = 0; i < 2; i++) { const bl = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.03, 0.22), dark); bl.rotation.y = i * Math.PI / 2; this.rotor.add(bl); }
    for (const s of [-1, 1]) { const sk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 12), dark); sk.rotation.x = Math.PI / 2; sk.position.set(s * 0.7, -0.95, 0); body.add(sk);
      for (const z of [-0.6, 0.6]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.4, 8), dark); st.position.set(s * 0.62, -0.78, z); st.rotation.z = s * 0.4; body.add(st); } }
    { const band = new THREE.Mesh(new THREE.CylinderGeometry(0.735, 0.735, 0.12, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0xc8281f, roughness: 0.4 })); band.rotation.x = Math.PI / 2; band.scale.y = 1; band.position.set(0, 0, -0.5); body.add(band); }
    const pilot = new THREE.Group(); pilot.position.set(0.25, 0.05, 0.75); body.add(pilot);
    pilot.add(new THREE.Mesh(ellipsoid(0.17, 0.2, 0.15), new THREE.MeshStandardMaterial({ color: 0x3d6b45, roughness: 0.8 })));
    const ph = new THREE.Mesh(ellipsoid(0.11, 0.12, 0.11), new THREE.MeshStandardMaterial({ color: 0xf0bd96, roughness: 0.5 })); ph.position.y = 0.3; pilot.add(ph);
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.125, 24, 14, 0, Math.PI * 2, 0, Math.PI / 1.8), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.25, clearcoat: 1 })); helm.position.y = 0.32; pilot.add(helm);
    const gog = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.01, 8, 18), dark); gog.position.set(0, 0.35, 0.1); pilot.add(gog);
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 8, 18, Math.PI), M.mouth); smile.rotation.z = Math.PI; smile.position.set(0, 0.26, 0.105); pilot.add(smile);
    this.wave = new THREE.Group(); this.wave.position.set(0.17, 0.12, 0); pilot.add(this.wave);
    const arm = new THREE.Mesh(lathe(0.3, 0.04, 0.035), new THREE.MeshStandardMaterial({ color: 0x3d6b45, roughness: 0.8 })); this.wave.add(arm);
    const gl = makeGlove('R', M, 0.9); gl.group.position.y = 0.3; gl.set(0.1, 0.8); this.wave.add(gl.group); this.glove = gl;
    // 回転翼のぶれ（半透明の円盤）・航行灯（赤/緑/白の点滅）・着陸灯
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(2.6, 48), new THREE.MeshBasicMaterial({ color: 0x222428, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })); this.disc.rotation.x = -Math.PI / 2; this.disc.position.y = 1.06; body.add(this.disc);
    this.lamps = [[0xff2020, -0.9, 0, 0.2], [0x20ff40, 0.9, 0, 0.2], [0xffffff, 0, 0.75, -3.6]].map(([c, x, y, z]) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshBasicMaterial({ color: c, toneMapped: false })); m.position.set(x, y, z); body.add(m); return m; });
    const land = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10), new THREE.MeshBasicMaterial({ color: 0xfff4d0, toneMapped: false })); land.position.set(0, -0.55, 1.05); body.add(land);
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.118, 20, 12, -0.9, 1.8, 1.05, 0.75), new THREE.MeshPhysicalMaterial({ color: 0x20262e, roughness: 0.05, metalness: 0.6, clearcoat: 1 })); visor.position.set(0, 0.32, 0.012); pilot.add(visor);
    this.t = 0; this.waveSp = new Spring1(0);
  }
  update(dt, spin = 1) {
    this.t += dt; this.rotor.rotation.y += dt * 28 * spin; this.tailRotor.rotation.x += dt * 40 * spin;
    this.wave.rotation.z = this.waveSp.step(-0.6 + Math.sin(this.t * 7) * 0.55, dt, 5, 0.5);
    /* 機体の傾きを動きに合わせる: 前へ加速するときは機首を下げ、減速で上げる（実機は回転面を傾けて進む）。横の加速で横に傾き、上昇の加速で少し沈んでから上がる */
    const gp = this.group.position; if (!this.prevP) { this.prevP = gp.clone(); this.vel = new THREE.Vector3(); this.acc = new THREE.Vector3(); this.pitchSp = new Spring1(0); this.rollSp = new Spring1(0); }
    if (gp.distanceTo(this.prevP) > 1) { this.prevP.copy(gp); this.vel.set(0, 0, 0); this.acc.set(0, 0, 0); }   /* 置き直し（面の読み込み・やり直し）は動きとして数えない */
    if (dt > 0) { const v = gp.clone().sub(this.prevP).divideScalar(dt); this.acc.lerp(v.clone().sub(this.vel).divideScalar(dt), Math.min(1, dt * 12)); this.vel.copy(v); this.prevP.copy(gp); }
    const yaw = this.group.rotation.y, fwdA = this.acc.x * Math.sin(yaw) + this.acc.z * Math.cos(yaw), sideA = this.acc.x * Math.cos(yaw) - this.acc.z * Math.sin(yaw), fwdV = this.vel.x * Math.sin(yaw) + this.vel.z * Math.cos(yaw);
    this.pitch = this.pitchSp.step(Math.max(-0.22, Math.min(0.22, 0.35 * Math.atan(fwdA / 9.8) + fwdV * 0.015)), dt, 1.6, 0.8);
    this.roll = this.rollSp.step(Math.max(-0.22, Math.min(0.22, -0.35 * Math.atan(sideA / 9.8))), dt, 1.6, 0.8);
    this.body.rotation.set(Math.sin(this.t * 1.3) * 0.02 + this.pitch, 0, Math.sin(this.t * 1.7) * 0.025 + this.roll); this.body.position.y = Math.sin(this.t * 2.1) * 0.04 - Math.max(0, this.acc.y) * 0.01;
    this.glove.update(dt);
    const bl = (this.t % 1.2) < 0.12; this.lamps[2].visible = bl; this.lamps[0].material.opacity = 1; this.disc.material.opacity = 0.1 + 0.08 * Math.min(1, spin);
  }
}
