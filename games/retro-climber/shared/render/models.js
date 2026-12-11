// 鉄骨レスキュー — キャラクターと小道具の 3D モデル（すべて自作。プリミティブと回転体から組み立てる）。
// 造形の方針: 小さく映っても役割が分かる太い輪郭、少ない主役色、はっきりした明暗。写実やホラーにしない。
//   主人公「テツ」: 黄色い安全帽と作業灯、濃紺の作業着に橙の反射ベスト、口ひげ、厚手の手袋、茶色の安全靴
//   巨大な敵「ゴンザ」: 紫がかった灰色の毛の大きな類人猿。小さすぎる割れた橙の安全帽、太い眉、大きな前腕と拳
//   救出対象「ミナ」: 青緑のつなぎ、白い安全帽に緑の帯、赤茶のポニーテール、黄色のスカーフ
// モデルの正面は +z。描画側で向きを回す。足元が y=0。
import * as THREE from 'three';
import { getTextures } from './textures.js';
import { TEMPO, MOVE, gaitStep, STEP_PH0 } from '../config.js';

const mats = {};
function M(key, opts) {
  if (mats[key]) return mats[key];
  const T = getTextures();
  const o = { ...opts };
  if (o.cloth) { o.normalMap = T.clothN; o.normalScale = new THREE.Vector2(0.35, 0.35); delete o.cloth; }
  if (o.fur) { o.normalMap = T.furN; o.normalScale = new THREE.Vector2(0.8, 0.8); delete o.fur; }
  return (mats[key] = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, ...o }));
}
export function sharedMaterial(key) { return mats[key]; }

const geo = {};
function G(key, make) { return geo[key] || (geo[key] = make()); }
const sph = (r, ws = 24, hs = 18) => G(`s${r}_${ws}`, () => new THREE.SphereGeometry(r, ws, hs));
const cap = (r, l) => G(`c${r}_${l}`, () => new THREE.CapsuleGeometry(r, l, 6, 14));
const cyl = (r0, r1, h, s = 20, open = false) => G(`y${r0}_${r1}_${h}_${s}_${open}`, () => new THREE.CylinderGeometry(r0, r1, h, s, 1, open));
const box = (w, h, d) => G(`b${w}_${h}_${d}`, () => new THREE.BoxGeometry(w, h, d));
const tor = (r, t, s = 24) => G(`t${r}_${t}`, () => new THREE.TorusGeometry(r, t, 10, s));
const hemi = (r) => G(`h${r}`, () => new THREE.SphereGeometry(r, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2));

function mesh(g, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; o.receiveShadow = true; return o;
}
function joint(parent, x, y, z) { const j = new THREE.Group(); j.position.set(x, y, z); parent.add(j); return j; }
// 関節から下へ伸びる手足（capsule の中心を下にずらす）
function limb(parent, x, y, z, r, len, m) {
  const j = joint(parent, x, y, z);
  const s = mesh(cap(r, len), m, 0, -len / 2 - r * 0.4, 0); j.add(s);
  return j;
}
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
// ばねで追いかける（臨界減衰の 2 次。角度だけでなく速さも続くので、状態が切り替わった 1 フレームで手足が飛ばない）。
// k は 1 次の damp と同じくらいの速さになるよう ω = 1.6k。刻みは 1/240 秒以下に分けて安定させる
// maxA: 加速度の上限（関節は rad/s²）。硬いばねは目標が大きく変わった最初のフレームで急に速さが付き、手足が「飛んで」見えるため
const JOINT_MAX_ACC = 450;
const NO_ARMJ = new Set();
const ARM_MAX_ACC = 120;   // 腕（肩・ひじ）は低め（地上を移動中は腕振りを脚に合わせるため外す。220→120 で状態の切り替えの手先の跳び 20→15 回）: 肩とひじの加速度が手先で足し合わされ、手が 1 フレームで 4cm 超ずれていた（motion-check の transitions）   // 関節の角加速度の上限（rad/s²）。手先 0.35m で 1 フレームの速さの変化が約 4cm/フレームに収まる
function spring(o, key, target, k, dt, maxA = Infinity) {
  const vk = '_v' + key, w = 1.6 * k; let x = o[key], v = o[vk] || 0;
  const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
  for (let i = 0; i < n; i++) { const acc = Math.max(-maxA, Math.min(maxA, w * w * (target - x) - 2 * w * v)); v += acc * h; x += v * h; }
  o[key] = x; o[vk] = v;
}

// ================================================================ 主人公 テツ
export function makeHero() {
  const skin = M('skin', { color: 0xf3b98d, roughness: 0.55 });
  const jacket = M('jacket', { color: 0x1f3a6b, roughness: 0.82, cloth: true });
  const vest = M('vest', { color: 0xff7a1a, roughness: 0.7, cloth: true });
  const stripe = M('stripe', { color: 0xe8edf2, roughness: 0.25, metalness: 0.2, emissive: 0x2a2a2a });
  const pants = M('pants', { color: 0x2b3442, roughness: 0.85, cloth: true });
  const boot = M('boot', { color: 0x6b3f22, roughness: 0.6 });
  const sole = M('sole', { color: 0x1c1c1c, roughness: 0.9 });
  const glove = M('glove', { color: 0xead9b5, roughness: 0.8, cloth: true });
  const hat = M('hat', { color: 0xffc51a, roughness: 0.32, metalness: 0.0 });
  const hair = M('hair', { color: 0x3a2416, roughness: 0.75 });
  const white = M('eyeW', { color: 0xffffff, roughness: 0.3 });
  const black = M('eyeB', { color: 0x111111, roughness: 0.2 });
  const belt = M('belt', { color: 0x4a2c17, roughness: 0.7 });
  const metal = M('buckle', { color: 0xc9c9c9, roughness: 0.3, metalness: 0.9 });
  const lamp = M('lamp', { color: 0xfff6cf, emissive: 0xffe9a0, emissiveIntensity: 2.2 });

  const root = new THREE.Group(); root.name = 'hero';
  const body = joint(root, 0, 0, 0);           // 全体の上下（しゃがみ・伸び）
  const hips = joint(body, 0, 0.42, 0);
  const torso = joint(hips, 0, 0, 0);
  torso.add(mesh(sph(0.2), jacket, 0, 0.18, 0, 1.0, 1.12, 0.86));
  torso.add(mesh(cyl(0.207, 0.218, 0.22, 24, true), vest, 0, 0.19, 0, 1, 1, 0.89));
  torso.add(mesh(cyl(0.212, 0.22, 0.022, 24, true), stripe, 0, 0.13, 0, 1, 1, 0.9));
  torso.add(mesh(cyl(0.21, 0.214, 0.022, 24, true), stripe, 0, 0.22, 0, 1, 1, 0.9));
  torso.add(mesh(cyl(0.192, 0.195, 0.05, 24), belt, 0, 0.04, 0, 1, 1, 0.9));
  torso.add(mesh(box(0.06, 0.045, 0.02), metal, 0, 0.04, 0.17));
  torso.add(mesh(box(0.08, 0.09, 0.06), belt, 0.15, 0.02, 0.07)); // 工具袋
  // 腰の後ろに挟んだ手ぬぐい（揺れ物）。走るとなびき、止まると振り子のように揺れて戻る（poseHero の towel）
  const towelM = M('towel', { color: 0xf2efe6, roughness: 0.85, side: THREE.DoubleSide });
  const towel = joint(torso, -0.06, 0.05, -0.175);
  towel.add(mesh(box(0.085, 0.17, 0.012), towelM, 0, -0.085, 0)); towel.add(mesh(box(0.087, 0.012, 0.014), stripe, 0, -0.15, 0));
  // 頭
  const neck = joint(torso, 0, 0.36, 0.01);
  const head = joint(neck, 0, 0, 0);
  head.add(mesh(sph(0.17), skin, 0, 0, 0, 1, 0.98, 0.96));
  head.add(mesh(sph(0.058), skin, 0, -0.045, 0.162, 1, 0.92, 1));         // 鼻
  const mous = M('moustache', { color: 0x3a2416, roughness: 0.85 });
  const mus = [];   // 口ひげは鼻の下の付け根を軸に上下に揺れる（揺れ物。poseHero の mus）
  for (const s of [-1, 1]) {
    const mj = joint(head, s * 0.012, -0.092, 0.145); mus.push({ j: mj, s });
    const m = mesh(sph(0.058), mous, s * 0.046, -0.006, -0.007, 1.6, 0.72, 0.75); m.rotation.z = s * -0.38; mj.add(m);   // 太い口ひげ（小さく映っても読める）
    head.add(mesh(sph(0.026), skin, s * 0.168, 0, 0, 0.6, 1, 1));          // 耳
  }
  // 口（口ひげの下）: ふだんは閉じて隠れ、表情で形を変える。丸く開く（おびえ・ミス・あくび）・笑う（勝利の弧）・食いしばる（力みの歯）
  const hm = M('heroMouth', { color: 0x4a1410, roughness: 0.6 }), teethM = M('heroTeeth', { color: 0xf4efe6, roughness: 0.4 });
  const mo = { o: mesh(sph(0.03, 12, 10), hm, 0, -0.146, 0.152, 1, 0.9, 0.4), grin: mesh(G('heroGrin', () => new THREE.TorusGeometry(0.036, 0.011, 6, 16, Math.PI)), hm, 0, -0.13, 0.156), teeth: mesh(box(0.064, 0.018, 0.012), teethM, 0, -0.145, 0.153) };
  mo.grin.rotation.z = Math.PI; mo.grin.rotation.x = -0.5;
  head.add(mesh(sph(0.05), skin, 0, -0.142, 0.112, 1.35, 0.62, 0.85));   // あご（口ひげの下。口の土台）
  for (const k in mo) { const m = mo[k]; m.castShadow = false; m.userData.base = m.scale.clone(); m.userData.w = 0; m.visible = false; head.add(m); }
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = joint(head, s * 0.062, -0.004, 0.142);   // 目は安全帽のつばより下
    e.add(mesh(sph(0.046, 16, 12), white, 0, 0, 0, 0.85, 1.18, 0.5));                 // 大きな白目
    const pupil = mesh(sph(0.026, 12, 10), black, 0, -0.002, 0.016, 1, 1.25, 0.6); e.add(pupil);
    const hl = mesh(sph(0.008, 8, 6), white, s * -0.006 + 0.004, 0.014, 0.014); pupil.add(hl);   // 瞳の光（生き生きして見える）。黒目と一緒に動く
    const brow = mesh(box(0.07, 0.02, 0.02), hair, 0, 0.05, 0.012); brow.rotation.z = s * 0.12; e.add(brow);
    eyes.push({ e, pupil, brow, s });
  }
  head.add(mesh(sph(0.15), hair, 0, 0.0, -0.05, 1.08, 0.75, 0.9));          // 後ろ髪
  // 安全帽
  const helm = joint(head, 0, 0.05, -0.012);   // 少し上げて、つばで目が隠れないように
  helm.add(mesh(hemi(0.188), hat, 0, 0, 0, 1, 0.9, 1.02));
  helm.add(mesh(cyl(0.212, 0.212, 0.022, 32), hat, 0, 0.003, 0.012, 1, 1, 1.04));
  helm.add(mesh(box(0.035, 0.03, 0.3), hat, 0, 0.165, 0, 1, 1, 1));
  const lampM = mesh(cyl(0.03, 0.034, 0.04, 16), lamp, 0, 0.085, 0.178); lampM.rotation.x = Math.PI / 2; helm.add(lampM);
  helm.add(mesh(cyl(0.04, 0.04, 0.02, 16), metal, 0, 0.085, 0.16, 1, 1, 1).rotateX(Math.PI / 2));
  // 腕
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = limb(torso, s * 0.215, 0.29, 0, 0.056, 0.12, jacket);
    sh.rotation.z = s * 0.12;
    const el = limb(sh, 0, -0.17, 0, 0.05, 0.1, jacket);
    const hand = joint(el, 0, -0.15, 0);
    hand.add(mesh(sph(0.062, 16, 12), glove, 0, -0.02, 0.005, 1, 0.95, 0.85));   // 手のひら
    hand.add(mesh(cyl(0.058, 0.06, 0.04, 14), glove, 0, 0.02, 0));
    // ミトンの 4 本指（ひとまとまり）と親指は関節。握る・こぶし・自然・開くを状態で変える（poseHero の手）
    // 人さし指だけは別の関節（指さし・つまむ）。残りの 3 本はひとまとまり
    const fg = joint(hand, s * 0.012, -0.045, 0.004); fg.add(mesh(cap(0.05, 0.03), glove, 0, -0.035, 0, 0.72, 1, 0.72));
    const ix = joint(hand, s * -0.03, -0.045, 0.006); ix.add(mesh(cap(0.019, 0.04), glove, 0, -0.035, 0));
    const thj = joint(hand, s * -0.035, -0.01, 0.03); const th = mesh(cap(0.024, 0.04), glove, 0, -0.03, 0); thj.add(th); thj.rotation.z = s * 0.7;
    arms.push({ sh, el, hand, fg, ix, thj, s });
  }
  // 脚
  const legs = [];
  for (const s of [-1, 1]) {
    const hp = limb(hips, s * 0.095, 0.01, 0, 0.072, 0.1, pants);
    const kn = limb(hp, 0, -0.18, 0, 0.066, 0.08, pants);
    const ft = joint(kn, 0, -0.16, 0);
    ft.add(mesh(sph(0.075, 16, 12), boot, 0, -0.035, 0.035, 1.0, 0.72, 1.55));
    ft.add(mesh(box(0.13, 0.025, 0.22), sole, 0, -0.078, 0.035));
    legs.push({ hp, kn, ft, s });
  }
  // 手に持つハンマー
  const hammer = makeHammer(); hammer.visible = false; arms[1].hand.add(hammer); hammer.position.set(0, -0.02, 0.03);
  hammer.rotation.set(-0.25, 0, 0);   // 腕の延長方向（手の -y）へ伸ばす。腕を上げると頭の上に構える形になる

  helm.traverse((o) => { if (o.isMesh) o.castShadow = false; });   // つばの影で顔が暗くならないように
  head.rotation.order = 'YXZ';   // 首は「左右に向けてから、その向きで上下にうなずく」（視線を危険へ向けたとき、上下が横倒しにならない）
  head.scale.setScalar(1.3);   // 頭を大きく（顔で役割が伝わる比率へ。1.15 ではゴンザの顔に負けたので 1.3）
  root.userData = { body, hips, torso, neck, head, helm, eyes, mo, arms, legs, hammer, towel, tw: { a: 0, v: 0, z: 0, zv: 0, spd: 0 }, mus, mw: { a: 0, v: 0, pv: 0 }, t: 0, squash: 0, lean: 0, blink: 0 };
  return root;
}

// 主人公の姿勢（状態ごとに手続きで動かす。予備動作と誇張を入れる）
// 走りの脚（接地中は足を床の 1 点に止める 2 関節 IK）。walkPhase は進んだ距離 × 5.4（core.js）なので、接地からの距離 = 位相の差 ÷ 5.4。
// 片脚の 1 周期 2π のうち、接地は F×π（速いほど短い。最高速 F=0.7 で両足が同時に 1cm 以上浮くのは 24%・本物の全力走は 3〜4 割）。接地中: かかとで着き（つま先上げ）→ 足裏全体 → つま先を支点に蹴る。
// 体の高さは接地している脚が床へ届く高さ（ひざは接地の真ん中で曲がって沈む）、両足が浮いている間は少し上がる。振り出しの足先は 3 次の曲線（着く直前に後ろへ引き戻す）
const RUN_K = 1000, RUN_SAG = 0.3, RUN_SQ = 0.6, RUN_Q1 = 0.45, RUN_BUMP = 0.012, RUN_RAMP = 0.35, RUN_A = 0.18, RUN_B = 0.16, RUN_SOLE = 0.09, RUN_HEEL = -0.075, RUN_TOE = 0.145, RUN_HIP = 0.4305, RUN_PER_M = 5.4;
export function runLegs(L, ph, F, perM, SD, fold = 1.7) {
  const D = Math.PI / perM, TW = Math.PI * 2;
  const corner = (c, z) => [z * Math.cos(c) - RUN_SOLE * Math.sin(c), -RUN_SOLE * Math.cos(c) - z * Math.sin(c)];   // 足首から見た足裏の点（前, 上）。c は足裏の傾き（+ でかかとが上がる）
  const heelAt = (uu) => D * F / 2 - D * uu + RUN_HEEL;   // 接地中、床に止まっているかかとの前後の位置（股の真下が 0）。進んだ分だけ後ろへ
  const C0 = -0.3, C1 = 0.35, stC = (q) => q < 0.18 ? C0 * (1 - q / 0.18) ** 2 : q > RUN_Q1 ? C1 * ((q - RUN_Q1) / (1 - RUN_Q1)) ** 2 : 0;
  const reachH = (ax, cu, kn) => { const d = Math.sqrt(RUN_A * RUN_A + RUN_B * RUN_B + 2 * RUN_A * RUN_B * Math.cos(kn)); return Math.sqrt(Math.max(0, d * d - ax * ax)) - cu; };
  const legs = L.map((l) => ({ l, uu: ((((ph + (l.s > 0 ? Math.PI : 0) + STEP_PH0) % TW) + TW) % TW) / Math.PI }));
  const toeEndX = heelAt(F) + RUN_TOE - RUN_HEEL, heelEndX = toeEndX - (corner(C1, RUN_TOE)[0] - corner(C1, RUN_HEEL)[0]);   // 蹴り終わり（つま先支点）のかかとの位置
  for (const g of legs) { g.st = g.uu < F;
    if (g.st) { const q = g.uu / F; g.c = stC(q); const z = g.c > 0 ? RUN_TOE : RUN_HEEL, [cf, cu] = corner(g.c, z);
      g.ax = heelAt(g.uu) + (z - RUN_HEEL) - cf; g.cu = cu; g.kt = 0.12 + RUN_SAG * Math.sin(Math.PI * q * (1 + RUN_SQ - RUN_SQ * q)); }
    else { const sw = (g.uu - F) / (2 - F), e = sw * sw * (3 - 2 * sw); g.c = C1 + (C0 - C1) * e + 0.25 * Math.sin(Math.PI * sw); g.sw = sw;
      const x0 = heelEndX, x1 = heelAt(0), m = -D * (2 - F), s2 = sw * sw, s3 = s2 * sw;
      const fx = (2 * s3 - 3 * s2 + 1) * x0 + (s3 - 2 * s2 + sw) * m + (-2 * s3 + 3 * s2) * x1 + (s3 - s2) * m;   // かかとの前後。両端の速さは接地中と同じ（床に対して止まって着き、止まって離れる）
      const ch = corner(g.c, RUN_HEEL), ct = corner(g.c, RUN_TOE); g.ax = fx - ch[0]; g.cu = Math.min(ch[1], ct[1]); g.lift = 0.14 * Math.sin(Math.PI * sw) ** 0.8; } }
  // 体の高さ: 接地している脚がひざを kt だけ曲げて床に届く高さ（両脚なら低い方）。両足が浮いているときは、着地の高さから少し上がる
  // 両脚が着いている間（遅い歩き）は、着いたばかり・離れる直前の脚の重みを小さくした平均（低い方を取ると、着いた瞬間に体が 6cm 落ちて
  // 反対の足が床にめり込んでいた。walk-check の 0.6m/秒）
  let H = 9, sw = 0, sh = 0; for (const g of legs) if (g.st) { const q = g.uu / F, w = Math.max(1e-3, Math.min(1, Math.min(q, 1 - q) / 0.15)), e = w * w * (3 - 2 * w); sw += e; sh += e * reachH(g.ax, g.cu, g.kt); }
  if (sw > 0) H = sh / sw;
  // どの脚も伸ばせば床に届く高さまで（届かない脚は浮き、着地の瞬間に股の角度が飛んだ）。振り出し中の脚は着く直前・離れた直後ほど強く効かせ、上限を段なくつなぐ
  if (sw > 0 && F > 1) for (const g of legs) { let cap;
    if (g.st) cap = reachH(g.ax, g.cu, 0.03);
    else { const cl = corner(C0, RUN_HEEL), ce = corner(C1, RUN_TOE); cap = Math.min(reachH(heelAt(0) - cl[0], cl[1], 0.03) + 0.6 * (1 - g.sw) ** 2, reachH(toeEndX - ce[0], ce[1], 0.03) + 0.6 * g.sw ** 2); }
    H = Math.min(H, cap); }
  if (H > 8) { const cl = corner(C0, RUN_HEEL), h0 = reachH(heelAt(0) - cl[0], cl[1], 0.12), nx = Math.min(...legs.map((g) => 2 - g.uu)), fl = 1 - nx / Math.max(1e-6, 1 - F);
    const ce = corner(C1, RUN_TOE), he = reachH(toeEndX - ce[0], ce[1], 0.12), f = Math.max(0, Math.min(1, fl));   // 蹴り終わりの高さ → 着地の高さ へつなぐ
    H = he + (h0 - he) * f + RUN_BUMP * Math.sin(Math.PI * f); }
  // 2 関節 IK: 足首を（前 ax, 股から下へ h）に置く股とひざの角度（ひざは前へ曲がる）。接地中に使う
  const ik = (ax, h) => { const d = Math.min(Math.hypot(ax, h), RUN_A + RUN_B - 1e-4), kn = Math.acos(Math.max(-1, Math.min(1, (d * d - RUN_A * RUN_A - RUN_B * RUN_B) / (2 * RUN_A * RUN_B))));
    return [Math.atan2(ax, h) + Math.asin(Math.min(1, RUN_B * Math.sin(kn) / d)), kn]; };
  // 振り出し中: ひざは滑らかな曲線で直接決め（接地の終わり → 最大 1.7 rad たたむ → 着地の角度）、足首の前後の位置が合うように股の角度だけを解く
  // （ひざまで IK で解くと、脚が伸びきる近くでひざの角度が急に変わり、関節の加速度の上限に引っかかって遅れた）
  const cE = corner(C1, RUN_TOE), kE = ik(toeEndX - cE[0], H + cE[1])[1], cL = corner(C0, RUN_HEEL), kL = ik(heelAt(0) - cL[0], H + cL[1])[1];
  for (const g of legs) { let al, kn;
    if (g.st) [al, kn] = ik(g.ax, H + g.cu);
    else { const sw = g.sw, e = sw * sw * (3 - 2 * sw); kn = kE + (kL - kE) * e + fold * Math.sin(Math.PI * sw) ** 2;
      const R = Math.sqrt((RUN_A + RUN_B * Math.cos(kn)) ** 2 + (RUN_B * Math.sin(kn)) ** 2), phi = Math.atan2(RUN_B * Math.sin(kn), RUN_A + RUN_B * Math.cos(kn));
      al = phi + Math.asin(Math.max(-1, Math.min(1, g.ax / R))); }
    SD(g.l.hp, -al, 0, 0, RUN_K); SD(g.l.kn, kn, 0, 0, RUN_K); SD(g.l.ft, g.c + al - kn, 0, 0, RUN_K); }
  return H - RUN_HIP;
}
export function poseHero(h, s, dt) {
  const u = h.userData; u.t += dt;
  const t = u.t, A = u.arms, L = u.legs; u.gaze = null; u.fidget = null;
  if (u.whiffT > 0) u.whiffT = Math.max(0, u.whiffT - dt);
  if ((u.prevSwing || 0) > 0 && !(s.swingT > 0)) u.recoil = 0.22; u.prevSwing = s.swingT || 0; if (u.recoil > 0) u.recoil = Math.max(0, u.recoil - dt);
  // 関節の目標は最後に書いたものだけを、フレームの終わりに 1 回だけ追いかける（同じ関節を 2 回追うと速さが倍になって飛んでいた）
  const tgt = new Map();
  const set = (j, x, y, z, k = 18) => tgt.set(j, [x, y, z, k, false]);
  // 歩きの周期の動きは 1 次の減衰のまま（足滑りが最小になるよう walk-check で合わせた遅れ）。速さは記録して、次の動きのばねへ引き継ぐ
  const RUN_IK = true;
  const setD = (j, x, y, z, k = 18) => tgt.set(j, [x, y, z, k, true]);
  const setR = (j, x, y, z, k) => { const e = Math.min(1, (u.runT || 0) / RUN_RAMP); tgt.set(j, [x, y, z, 12 + (k - 12) * e ** 3, 450 + 2050 * e]); };   // 走り出しは追従を弱く始めて強める（止まった姿勢から軌道へ飛ばない）   // 走りの脚: 加速度の上限を緩めて軌道どおりに
  let bodyY = 0, squashT = 1, leanT = 0;
  u.hammer.visible = s.hammer > 0;
  const hammerFlash = s.hammer > 0 && s.hammer < 2 ? (Math.sin(t * 30) > 0) : true;
  u.hammer.visible = s.hammer > 0 && hammerFlash;
  // ハンマーは手前側の手に持つ（右向きのときは体の -x 側の腕が手前になる）
  const near = (s.facing || 1) > 0 ? A[0] : A[1];
  const hy = s.front ? 0 : -(s.facing || 1) * 0.35;   // 待機中の首の向き。体が正面を向く紹介・エンディングでは首をまっすぐ（顔がこちらを向く）
  if (u.hammer.parent !== near.hand) near.hand.add(u.hammer);
  if (s.state === 'climb') {
    const c = s.climbPhase;
    if (s.rungBase != null && s.heroY != null) {
      // 手は横木をつかむ: 左手は偶数番・右手は奇数番の横木（0.3m 間隔）のうち、肩の 0.2m 下より上でいちばん低いものを握り、
      // 体が上がる間はその横木に留まり、届かなくなったら 2 段上へ持ち替える。腕の角度は 2 本の骨の逆運動学（上腕 0.17・前腕＋手 0.18）
      // （前は腕を 1.4m 周期で振るだけで、手が横木と合っていなかった）
      const Ysh = s.heroY + 0.71, L1 = 0.17, L2 = 0.18, Z = 0.2;
      for (const a of A) {
        const base = s.rungBase + (a.s > 0 ? 0 : 0.3), n = Math.ceil((Ysh - 0.2 - base) / 0.6);
        // 上端の近く: その横木がない（横木は上の床の 0.25m 上まで）ときは、床の 0.57m 上まで伸びた支柱の先を握る（前は空中の横木をつかんでいた）
        let Yr = base + n * 0.6; if (s.ladderTop != null && Yr > s.ladderTop + 0.26) Yr = s.ladderTop + 0.57;
        const Y = Yr - Ysh;
        const d = Math.min(L1 + L2 - 0.002, Math.hypot(Y, Z)), phi = Math.atan2(-Z, -Y);
        const al = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
        const be = Math.PI - Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2))));
        set(a.sh, phi + al, 0, a.s * 0.08, 28); set(a.el, -be, 0, 0, 28);
      }
    } else for (const a of A) { const ph = c + (a.s > 0 ? 0 : Math.PI); set(a.sh, -2.6 + Math.sin(ph) * 0.35, 0, a.s * 0.2); set(a.el, -0.5 - Math.cos(ph) * 0.3, 0, 0); }
    if (s.rungBase != null && s.heroY != null) {
      // 足も横木に乗せる（手と対角: 左足は奇数番・右足は偶数番の横木）。足首を横木の 7cm 上・体の前 0.19m に置き、
      // 届く範囲（股から下へ 0.28m〜股の高さ）にある間はその横木に留まり、外れたら 2 段上へ足を上げる（その間は横木から少し離して振り上げる）。
      // 脚の角度は 2 本の骨の逆運動学（もも 0.18・すね 0.16）、足の裏は床と平行（前は脚を周期で曲げ伸ばすだけで、足が横木に乗っていなかった）
      const Yhp = s.heroY + 0.43, L1 = 0.18, L2 = 0.16, LO = -0.28, HI = 0.02; u.feetOn = 0;
      for (const l of L) {
        const base = s.rungBase + (l.s > 0 ? 0.3 : 0) + 0.07, n = Math.floor((Yhp - base) / 0.6);   // n 番: 股より下でいちばん高い同じ組の横木
        const yLo = base + n * 0.6 - Yhp; let Y, Z = 0.19;
        if (yLo >= LO) { Y = yLo; u.feetOn++; }
        else { const q = Math.min(1, (LO - yLo) / (0.6 - (HI - LO))); const e = q * q * (3 - 2 * q); Y = yLo + 0.6 * e; Z = 0.19 - 0.08 * Math.sin(Math.PI * e); }   // 振り上げ: 次の横木まで
        const d = Math.min(L1 + L2 - 0.002, Math.hypot(Y, Z)), phi = Math.atan2(-Z, -Y);
        const al = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
        const be = Math.PI - Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2))));
        set(l.hp, phi - al, 0, l.s * 0.06, 28); set(l.kn, be, 0, 0, 28); set(l.ft, -(phi - al + be), 0, 0, 28);
      }
    } else for (const l of L) { const ph = c + (l.s > 0 ? Math.PI : 0); set(l.hp, -0.6 - Math.sin(ph) * 0.45, 0, 0); set(l.kn, 1.0 + Math.sin(ph) * 0.4, 0, 0); }
    set(u.torso, 0.05, 0, 0); set(u.head, -0.15, 0, 0);
  } else if (s.state === 'dead') {
    // やられは原因で変える。ぶつかった物があれば、その反対へひるんで飛ばされ、そちらへ倒れる（hitDir: +1 = 右へ）
    const T = s.deadT, k = Math.min(1, T / 0.5), c = s.deathCause, hd = s.hitDir || -(s.facing || 1);
    const impact = c === 'barrel' || c === 'crate' || c === 'bolt' || c === 'bot';
    let fallZ = 0, fallAt = 0.7;
    if (impact) {
      // 0〜0.15 秒: 当たった側から体が折れてひるむ（頭が遅れて振られる）→ 飛ばされて目を回しながら倒れる
      const fl = Math.min(1, T / 0.08) * Math.max(0, 1 - Math.max(0, T - 0.15) / 0.3);
      set(u.torso, 0.35 * fl, 0, hd * -0.5 * fl, 30); set(u.head, 0.3 - 0.4 * fl, Math.sin(t * 14) * 0.5 * (1 - fl), hd * -0.4 * fl, 18);
      for (const a of A) { set(a.sh, -1.6 * k - 0.6 * fl, 0, a.s * (1.2 + Math.sin(t * 20) * 0.2) + hd * 0.6 * fl, 26); set(a.el, -0.4 - 0.8 * fl, 0, 0, 26); }
      for (const l of L) { set(l.hp, -0.3 * k, 0, l.s * 0.35, 20); set(l.kn, 0.5, 0, 0, 20); }
      bodyY = Math.max(0, Math.sin(Math.min(1, T * 1.6) * Math.PI) * 0.35);
      h.position.x += hd * 0.4 * (1 - (1 - Math.min(1, T / 0.6)) ** 2);   // 飛ばされる（描画だけ。論理の位置は動かない）
      fallZ = -hd;
    } else if (c === 'steam') {
      // 蒸気: 跳び上がって両手でお尻を押さえ、足をばたつかせてから、しりもち
      set(u.torso, -0.25, 0, 0, 20); set(u.head, -0.3, 0, 0, 16);
      for (const a of A) { set(a.sh, 0.7, 0, a.s * 0.5, 24); set(a.el, -1.4, 0, 0, 24); }
      for (const l of L) { set(l.hp, -0.6 + Math.sin(t * 30 + l.s) * 0.5, 0, l.s * 0.2, 30); set(l.kn, 1.0 + Math.sin(t * 30 + l.s) * 0.4, 0, 0, 30); }
      bodyY = T < 0.9 ? Math.sin(Math.min(1, T / 0.9) * Math.PI) * 0.45 : 0;
      fallZ = 0; if (T > 0.9) { for (const l of L) { set(l.hp, -1.4, 0, l.s * 0.3, 14); set(l.kn, 0.3, 0, 0, 14); } bodyY = -0.2; }
    } else if (c === 'fall') {
      // 落下: 両腕を上へばたつかせ、脚をかく（回らない）
      set(u.torso, -0.1, 0, 0); set(u.head, -0.35, 0, 0);
      for (const a of A) { set(a.sh, -2.7 + Math.sin(t * 18 + a.s) * 0.45, 0, a.s * (0.6 + Math.sin(t * 18) * 0.3), 30); set(a.el, -0.3, 0, 0, 30); }
      for (const l of L) { set(l.hp, -0.5 + Math.sin(t * 14 + l.s * 1.5) * 0.5, 0, l.s * 0.2, 26); set(l.kn, 0.8, 0, 0, 26); }
      bodyY = 0;
    } else if (c === 'crush') {
      // 昇降機に挟まれる: 上からつぶれて平たくなり、腕が横へ広がる
      set(u.torso, 0.2, 0, 0, 30); set(u.head, 0.4, 0, 0, 30);
      for (const a of A) { set(a.sh, -0.3, 0, a.s * 1.4, 30); set(a.el, -0.2, 0, 0, 30); }
      for (const l of L) { set(l.hp, -0.8, 0, l.s * 0.5, 30); set(l.kn, 1.4, 0, 0, 30); }
      squashT = T < 0.12 ? 1 : 0.4; bodyY = 0;
    } else {
      // 時間切れ: がっくりとひざをつき、肩を落として頭を垂れ、ゆっくり前へ倒れる
      const kk = Math.min(1, T / 0.8);
      set(u.torso, 0.5 * kk, 0, 0, 8); set(u.head, 0.6 * kk, 0, 0, 8);
      for (const a of A) { set(a.sh, 0.15, 0, a.s * 0.05, 8); set(a.el, -0.1, 0, 0, 8); }
      for (const l of L) { set(l.hp, -1.3 * kk, 0, 0, 8); set(l.kn, 1.9 * kk, 0, 0, 8); }
      bodyY = -0.28 * kk; fallZ = s.facing > 0 ? -1 : 1; fallAt = 1.3;
    }
    // 横に倒れたら手足を体に沿わせる（横に広げたままだと、倒れた向きで床の下へ突き出す）
    if (fallZ && T > fallAt) { for (const a of A) { set(a.sh, -2.9, 0, a.s * 0.15, 8); set(a.el, -0.2, 0, 0, 8); } for (const l of L) { set(l.hp, -0.15, 0, 0, 8); set(l.kn, 0.25, 0, 0, 8); } set(u.torso, 0, 0, 0, 8); set(u.head, 0.2, Math.sin(t * 14) * 0.4, 0, 8); bodyY = 0; }
    h.rotation.z = damp(h.rotation.z, fallZ && T > fallAt ? Math.PI / 2 * fallZ : 0, c === 'time' ? 3 : 8, dt);
    h.position.y += 0.15 * Math.min(1, Math.abs(h.rotation.z) / (Math.PI / 2));   // 横に倒れたら体の厚みの半分だけ上げる（床にめり込まない）
  } else if (s.state === 'air') {
    const up = s.vy > 0;
    for (const a of A) { set(a.sh, up ? -2.4 : -1.4, 0, a.s * (up ? 0.25 : 0.7)); set(a.el, -0.3, 0, 0); }
    set(L[0].hp, -0.9, 0, 0, 16); set(L[0].kn, 1.2, 0, 0, 16);
    set(L[1].hp, 0.25, 0, 0, 16); set(L[1].kn, 0.5, 0, 0, 16);
    set(u.torso, up ? -0.08 : 0.1, 0, 0); set(u.head, up ? -0.15 : 0.05, 0, 0);
    squashT = up ? 1.08 : 1.0;
    // 着地の構え: 落ちていて足場まで 0.45m を切ったら、脚を伸ばして床を迎えにいき（ひざは少しだけ曲げて衝撃に備える）、腕を横へ開いて釣り合いを取る
    if (!up && s.groundH != null && s.groundH < 0.45) { const q = 1 - Math.max(0, s.groundH) / 0.45, e = q * q * (3 - 2 * q); u.reachE = e;
      for (const l of L) { set(l.hp, (l === L[0] ? -0.9 : 0.25) * (1 - e) + (l === L[0] ? -0.28 : 0.08) * e, 0, l.s * 0.06 * e, 34); set(l.kn, (l === L[0] ? 1.2 : 0.5) * (1 - e) + 0.8 * e, 0, 0, 34); set(l.ft, 0.1 * e, 0, 0, 30); }
      for (const a of A) { set(a.sh, -1.4 * (1 - e) - 0.6 * e, 0, a.s * (0.7 + 0.35 * e), 24); set(a.el, -0.3, 0, 0, 24); } }
    else u.reachE = 0;
  } else {
    // 歩きの振りの大きさは速さに合わせる（走り出し・止まり際は小さく）。speedK がなければ従来どおり 1
    const run = s.moving ? (s.speedK == null ? 1 : 0.35 + 0.65 * s.speedK) : 0;
    const ph = s.walkPhase;
    const SD = s.moving && !(s.pullT > 0) ? setD : set;   // 止まっているときはばね（前の動きから飛ばない）
    for (const a of A) {
      const sw = Math.sin(ph + (a.s > 0 ? 0 : Math.PI)) * 0.9 * run;
      SD(a.sh, sw, 0, a.s * 0.12); SD(a.el, -0.35 - Math.abs(sw) * 0.4 * run, 0, 0);
    }
    if (run && RUN_IK) { u.runT = (u.runT || 0) + dt; const rb = Math.min(1, u.runT / 0.25), sk = s.speedK == null ? 1 : s.speedK;
      // 歩幅は速さから config の gaitStep で決める（論理の歩く位相 π＝1 歩と同じなので、足音は見た目の 1 歩ごと）。前は遅いとき論理の 1 歩（0.58m）に
      // 2 歩の小さな歩きを重ねていて、足音が 2 歩に 1 回だった。遅いとき（速さ 0.35〜0.6）は両足が同時に着く歩きの形を混ぜる
      const wW = Math.max(0, Math.min(1, (0.6 - sk) / 0.25)), wk = wW * wW * (3 - 2 * wW), A1 = new Map(), A2 = new Map();
      const P = s.speedK == null ? RUN_PER_M : Math.PI / gaitStep(3 * sk);   // 1m 進むあいだの位相（π＝1 歩）
      let Hr = wk < 1 ? runLegs(L, ph, 0.7 + 0.15 * (1 - sk), P, (j, x) => A1.set(j, x)) : 0;
      if (wk > 0) Hr = Hr * (1 - wk) + wk * runLegs(L, ph, 1.15, P, (j, x) => A2.set(j, x), 1.4);
      for (const j of (wk < 1 ? A1 : A2).keys()) { const v = wk <= 0 ? A1.get(j) : wk >= 1 ? A2.get(j) : A1.get(j) * (1 - wk) + A2.get(j) * wk; (s.pullT > 0 ? SD : setR)(j, v, 0, 0, RUN_K); }
      for (const l of L) l._hp = wk <= 0 ? A1.get(l.hp) : wk >= 1 ? A2.get(l.hp) : A1.get(l.hp) * (1 - wk) + A2.get(l.hp) * wk;
      bodyY = Hr * rb * rb * (3 - 2 * rb);   // 走り出しの 0.25 秒で体の高さをつなぐ（1 フレームで沈まない）
      // 腕は同じ側の脚の股と逆へ振る（脚の振りが正弦でなくなったので、位相ではなく脚の実際の角度から決める）。平均の角度 -0.32 を中心に
      for (const a of A) { const l = L[0].s === a.s ? L[0] : L[1], sw = Math.max(-0.95, Math.min(0.95, -(l._hp + 0.32) * 1.15 * run)); SD(a.sh, sw, 0, a.s * 0.12); SD(a.el, -0.35 - Math.abs(sw) * 0.4 * run, 0, 0); } }
    else {
      u.runT = 0;
      for (const l of L) {
        const sw = Math.sin(ph + (l.s > 0 ? Math.PI : 0)) * 0.75 * run;
        SD(l.hp, sw, 0, 0); SD(l.kn, run ? Math.max(0, -Math.cos(ph + (l.s > 0 ? Math.PI : 0))) * 1.1 * run : 0.05, 0, 0);
        // 足首: かかと着地（つま先を上げて着く）→ 足裏全体 → つま先で蹴る（かかとが上がる）→ 振り出し。足裏の世界の傾き S を位相で決め、股・ひざの分を引く
        // （前は振りの 0.3 倍だけで足裏が傾いたまま着き、地面に触れている点（つま先）が接地中に約 38cm 滑っていた。tools/walk-check.mjs）
        const phi = ph + (l.s > 0 ? Math.PI : 0), TW = Math.PI * 2;
        const u = (((phi + STEP_PH0) % TW) + TW) % TW / Math.PI;   // 0〜1: 接地（前で着く→後ろで離れる）、1〜2: 振り出し
        const S = u < 1 ? (u < 0.15 ? -0.45 * (1 - u / 0.15) : u < 0.6 ? 0 : 0.6 * ((u - 0.6) / 0.4) ** 2) : 0.6 + (-0.45 - 0.6) * (u - 1);
        const kn = run ? Math.max(0, -Math.cos(phi)) * 1.1 * run : 0.05;
        SD(l.ft, run ? (S - sw - kn) * Math.min(1, run * 1.2) : 0, 0, 0);
      }
      bodyY = run ? Math.abs(Math.sin(ph)) * 0.035 : Math.sin(t * 2.2) * 0.006;
    }
    // 前傾は速さに比例（最高速で約 8°）。止まり際・切り返しは体を後ろへ反らして踏ん張る
    leanT = s.braking ? -0.2 : run ? 0.14 * (s.speedK == null ? 1 : s.speedK) : 0;
    // 加速の大きさで前へ倒れ込む（押した瞬間に体が行き先へ傾く。最高速に乗ると起きる）。速さの変化から求め、0.05 秒でならす
    { const sk = s.speedK == null ? (s.moving ? 1 : 0) : s.speedK, ac = dt > 0 && u.prevSk != null ? Math.max(0, Math.min(1, (sk - u.prevSk) / dt / 7.7)) : 0; u.prevSk = sk;
      u.accK = (u.accK || 0) + (ac - (u.accK || 0)) * Math.min(1, dt / 0.05); if (run && !s.braking) leanT += 0.2 * u.accK; }
    // 肩と腰の逆ひねり: 腰（脚の付け根）は進む向きのまま、肩を前に出た脚と逆へひねる（腕の振りと同じ向き）。頭は正面を保つ
    // （腰もひねると足の滑りが 0.2〜0.3cm 増えたので、腰は回さない）
    const tw = run ? (run && RUN_IK && L[0]._hp != null ? Math.max(-1, Math.min(1, ((L[0].s < 0 ? L[0] : L[1])._hp - (L[0].s < 0 ? L[1] : L[0])._hp) / 1.3)) : Math.sin(ph)) * run : 0;   // 走りの脚（runLegs）では脚の実際の角度から
    set(u.torso, leanT, 0.2 * tw, 0, run ? 26 : 18); set(u.head, run ? -0.1 : -0.08 + Math.sin(t * 0.7) * 0.04, run ? -0.15 * tw : hy + Math.sin(t * 0.45) * 0.1, 0);   // 待機中は顔をこちらへ向け、少し見上げる
    // 待機の重心移動: 数秒ごとに片脚へ体重を移し（もう片方のひざを緩めてかかとを少し上げる）、胴を逆へ少し傾ける。
    // 周期は 2 つの正弦を重ねて毎回少しずつ変え、同じ動きの繰り返しに見せない（約 5〜9 秒で左右を行き来し、端で止まる）
    if (!run && !(s.hammer > 0) && !(s.swingT > 0) && !(s.pullT > 0) && !s.victory) {
      const sh = Math.tanh(Math.sin(t * 0.5 + Math.sin(t * 0.13) * 1.2) * 2.5), a = Math.abs(sh);
      set(u.torso, leanT, 0, -sh * 0.05, 6);
      for (const l of L) { const free = l.s * sh < 0 ? a : 0; set(l.hp, -0.08 * free, 0, l.s * 0.03 * sh, 6); set(l.kn, 0.05 + 0.24 * free, 0, 0, 6); set(l.ft, -0.1 * free, 0, 0, 6); }
      bodyY -= 0.008 * a;
      // 長い放置の仕草: 6 秒たったら 10 秒ごとに 1 つ（伸び → 安全帽を直す → 手をかざして上を見る → あくび → 上を指さす の順）、1.8 秒かけて入って戻る
      u.idleT = (u.idleT || 0) + dt; const gt = u.idleT - 6, lc = gt % 10; u.fidget = null;
      if (gt > 0 && lc < 1.8 && !(s.fear > 0.05) && !s.teeter) {
        const kind = ['stretch', 'helmet', 'shade', 'yawn', 'point'][Math.floor(gt / 10) % 5], sm = (x) => x * x * (3 - 2 * x), e = sm(Math.max(0, Math.min(1, lc / 0.45, (1.8 - lc) / 0.45))); u.fidget = kind;
        if (kind === 'stretch') {   // 両腕を頭の上へ伸ばし、上体を反らしてつま先立ち
          for (const ar of A) { set(ar.sh, -2.9 * e, 0, ar.s * (0.12 + 0.25 * e), 10); set(ar.el, -0.1 * e - 0.35 * (1 - e), 0, 0, 10); }
          set(u.torso, leanT - 0.22 * e, 0, 0, 10); set(u.head, -0.08 - 0.35 * e, 0, 0, 10); for (const l of L) { set(l.hp, 0, 0, 0, 10); set(l.kn, 0.05, 0, 0, 10); set(l.ft, 0.35 * e, 0, 0, 10); } bodyY += 0.03 * e;
        } else if (kind === 'helmet') {   // 手前の手で安全帽のつばをつまんで直す（少し左右に動かす）
          const R = near; set(R.sh, -2.5 * e, 0, R.s * (0.25 + 0.15 * e), 12); set(R.el, -1.7 * e - 0.35 * (1 - e), Math.sin(lc * 9) * 0.15 * e, 0, 12); set(u.head, -0.02, hy * (1 - e), Math.sin(lc * 9) * 0.06 * e, 10);
        } else if (kind === 'yawn') {   // あくび: 頭を後ろへ倒して肩をすくめ、手前の手の甲で口（口ひげ）を隠し、目をぎゅっとつぶる。奥の腕は少し横へ開く
          const R = near, O = R === A[0] ? A[1] : A[0];
          set(R.sh, -1.5 * e, 0, R.s * (0.12 - 0.12 * e), 12); set(R.el, -2.05 * e - 0.35 * (1 - e), 0, 0, 12);
          set(O.sh, -0.25 * e, 0, O.s * (0.12 + 0.35 * e), 10); set(O.el, -0.5 * e - 0.35 * (1 - e), 0, 0, 10);
          set(u.torso, leanT - 0.1 * e, 0, 0, 10); set(u.head, -0.08 - 0.4 * e, hy * (1 - e), 0, 10); bodyY += 0.012 * e;
        } else if (kind === 'point') {   // 奥の手の人さし指で上（ゴンザのいる最上階）を指さし、そちらを見る
          const R = (s.facing || 1) > 0 ? A[1] : A[0]; set(R.sh, -2.6 * e, 0, R.s * (0.15 + 0.25 * e), 12); set(R.el, -0.15 * e - 0.35 * (1 - e), 0, 0, 12); set(u.head, -0.08 - 0.4 * e, hy * (1 - e), 0, 10);
        } else {   // 片手をおでこにかざして、上（ゴンザのいる方）を見上げる
          const R = (s.facing || 1) > 0 ? A[1] : A[0]; set(R.sh, -2.2 * e, 0, R.s * 0.2, 12); set(R.el, -1.9 * e - 0.35 * (1 - e), 0, 0, 12); set(u.head, -0.08 - 0.45 * e, hy * (1 - e), 0, 10);
        }
      }
    } else { u.idleT = 0; u.fidget = null; }
    // その場の向き変え: 体が回る速さ（u.yawV、rad/秒）に合わせて足を踏み替える（左右交互に上げて下ろす。約 60° で 1 歩）
    { const yv = Math.abs(u.yawV || 0); u.turnPh = yv > 1.2 && !run ? (u.turnPh || 0) + yv * dt * 3 : 0;
      if (u.turnPh > 0 && !(s.swingT > 0) && !(s.landT > 0)) { const st = Math.min(1, (yv - 1.2) / 3);
        for (const l of L) { const k = Math.max(0, Math.sin(u.turnPh + (l.s > 0 ? 0 : Math.PI))) * st; set(l.hp, -0.6 * k, 0, l.s * 0.04, 34); set(l.kn, 0.05 + 1.1 * k, 0, 0, 34); set(l.ft, -0.5 * k, 0, 0, 34); /* 足の裏は床と平行のまま上げる（足首 = -(股+ひざ)） */ } } }
    // 止まり際の余韻: 走りの勢いで上体と腕が前へ流れ（0〜0.12 秒）、前の脚で踏ん張って後ろへ揺り戻し（〜0.25 秒）、収まる。速く走っていたほど大きい
    if (!run && s.settle && !(s.swingT > 0)) {
      const k = s.settle.k, q = s.settle.t, f = Math.sin(Math.PI * Math.min(1, q / 0.4)) * (q < 0.4 ? 1 : 0), b = q >= 0.3 ? Math.sin(Math.PI * (q - 0.3) / 0.7) : 0;
      set(u.torso, (0.3 * f - 0.1 * b) * k, 0, 0, 30);
      for (const ar of A) { set(ar.sh, (-0.9 * f + 0.3 * b) * k, 0, ar.s * 0.15, 26); set(ar.el, -0.5 * f * k, 0, 0, 26); }
      set(L[0].hp, -0.45 * f * k, 0, 0, 26); set(L[0].kn, 0.2 * f * k, 0, 0, 26); set(L[0].ft, 0.25 * f * k, 0, 0, 26);   // 片脚を前へ出して突っ張る（かかとで止まる）
      set(L[1].hp, 0.25 * f * k, 0, 0, 26); set(L[1].kn, 0.45 * f * k, 0, 0, 26); set(L[1].ft, -0.2 * f * k, 0, 0, 26);
      bodyY -= 0.04 * f * k;
    }
    // 止まって立つときは足を肩幅に開く（股を外へ 3.4°、足首で戻して足の裏は床と平行。止まり際の揺り戻しの間に開く）
    if (!run && !(u.turnPh > 0)) { const sp = s.settle ? Math.min(1, s.settle.t / 0.6) : 1;
      for (const l of L) { const hx = tgt.get(l.hp) || [l.hp.rotation.x, 0, 0], fx = tgt.get(l.ft) || [l.ft.rotation.x, 0, 0]; set(l.hp, hx[0], hx[1] || 0, (hx[2] || 0) + l.s * 0.06 * sp, hx[3] || 10); set(l.ft, fx[0], fx[1] || 0, (fx[2] || 0) - l.s * 0.06 * sp, fx[3] || 10); } }
    // 端でよろける: つま先の先が空のとき、上体を端と逆へ反らし、両腕を前後に回して釣り合いを取り、端側の足のかかとを浮かせる
    // （腕を回す速さは 2 つの周期を重ねて単調にしない。数秒ごとに一度だけ大きく傾き、すぐ戻る）
    u.teeter = s.teeter && !(s.hammer > 0) && !s.victory ? 1 : 0;
    if (u.teeter) {
      const wob = Math.sin(t * 7.5) * 0.5 + Math.sin(t * 11.3) * 0.25, big = Math.max(0, Math.sin(t * 1.3)) ** 6;
      set(u.torso, -0.22 - 0.12 * big, 0, wob * 0.06, 14);
      for (const ar of A) { set(ar.sh, -1.6 + Math.sin(t * 9 + (ar.s > 0 ? 0 : Math.PI)) * (0.9 + 0.5 * big), 0, ar.s * (0.5 + 0.2 * big), 18); set(ar.el, -0.3, 0, 0, 18); }
      const front = L[0];   // 片脚を少し前へ出してかかとを浮かせる
      for (const l of L) { const f = l === front ? 1 : 0; set(l.hp, -0.1 + 0.35 * f, 0, l.s * 0.05, 12); set(l.kn, 0.12 + 0.25 * f, 0, 0, 12); set(l.ft, -0.25 * f, 0, 0, 12); }
      bodyY -= 0.015;
    }
    // 視線: 近くに危険があれば顔（と目）をそちらへ向ける（左右 ±1.1 rad・上下 ±0.5 rad まで。体の向きは変えない）
    if (s.look && !(s.swingT > 0) && !s.victory) {
      const yw = h.rotation.y, lx = s.look.dx * Math.cos(yw), lz = s.look.dx * Math.sin(yw);
      const raw = Math.atan2(lx, lz), hy = Math.max(-1.1, Math.min(1.1, raw)), hp = Math.max(-0.6, Math.min(0.6, -Math.atan2(s.look.dy, Math.abs(s.look.dx))));
      set(u.head, hp, hy, 0, 16); u.gaze = { yaw: raw, pitch: hp };
      if (Math.abs(raw) > 1.1) set(u.torso, leanT, Math.max(-1.1, Math.min(1.1, raw - hy)), 0, 12);   // 首で届かない分は上体をひねって振り返る（40° までだと真後ろの危険と 22° ずれたので 63° まで）
    }
    // 着地の沈み込みは落ちてきた速さで深さを変える（同じ高さへのジャンプ ≈5.5 m/s を 1 として 0.35〜1.7 倍。高い所から落ちるほど深く、ひざも曲がる）
    if (s.landT > 0) { const kL = Math.max(0.35, Math.min(1.7, (s.landV || 5.5) / 5.5)), el = 0.16 - s.landT, a = kL * (el < 0.04 ? Math.sin(Math.PI / 2 * el / 0.04) : s.landT / 0.12); squashT = 1 - s.landT * 1.1 * kL;   // 沈みは 0.04 秒で深くなってから戻る（1 フレーム目から最深にしない）
      if (!s.moving) { for (const ar of A) set(ar.sh, -0.55 * a, 0, ar.s * (0.12 + 0.45 * a), 30);   // 腕を横へ広げて釣り合いを取り、戻る
        for (const l of L) { set(l.hp, -0.5 * a, 0, l.s * 0.08, 30); set(l.kn, 0.9 * a, 0, 0, 30); set(l.ft, -0.4 * a, 0, 0, 30); }
        bodyY -= 0.18 * (1 - Math.cos(0.5 * a)) + 0.16 * (1 - Math.cos(0.4 * a)) + 0.02 * a;   // ひざを曲げた分だけ腰を下げる（足が床から浮かない）
      } else bodyY -= s.landT * 0.12 * kL; }
    // はしごの上端から体を引き上げる: しゃがんで前かがみ、両手で足場を押す → 伸び上がる
    // （関節は減衰で追いかける。前は角度を直接入れていて、はしごから引き上げに移る 1 フレームで手足が大きく飛んでいた）
    // 引き上げ: しゃがみの深さは 0 から始めて山なりに（前ははしごから移った 1 フレーム目に最深の目標へ飛び、腰が 15cm 跳ねた）
    if (s.pullT > 0) {
      // 引き上げ: 始まった瞬間の関節の角度（はしごで横木を握った姿勢）を覚え、そこから引き上げの姿勢へ前半でなめらかに混ぜる
      // （前ははしごの腕を上げた姿勢から目標が一気に下がり、手先が 1 フレームに 4cm 超跳んでいた。motion-check の transitions）
      const x = 1 - s.pullT / MOVE.pullUp, k = Math.sin(Math.PI * x) ** 2 * 0.95 + 0.05;
      const js = [u.torso, ...A.flatMap((a) => [a.sh, a.el]), ...L.flatMap((l) => [l.hp, l.kn])];
      if (!u.pullFrom || s.pullT > (u.pullPrev ?? 0)) u.pullFrom = new Map(js.map((j) => [j, j.rotation.x]));
      u.pullPrev = s.pullT;
      const q = Math.min(1, x / 0.45), w = q * q * (3 - 2 * q), mix = (j, v) => u.pullFrom.get(j) * (1 - w) + v * w;
      bodyY -= 0.14 * k; set(u.torso, mix(u.torso, 0.55 * k), 0, 0, 24);
      for (const a of A) { set(a.sh, mix(a.sh, -0.9 * k), 0, a.s * 0.12, 20); set(a.el, mix(a.el, -0.2), 0, 0, 20); }
      for (const l of L) { set(l.hp, mix(l.hp, -0.9 * k), 0, 0, 24); set(l.kn, mix(l.kn, 1.3 * k), 0, 0, 24); }
    } else u.pullPrev = 0;
    // ハンマーを振る: 振りかぶり（予備動作）→ 振り下ろし
    if (s.swingT > 0) {
      const k = 1 - s.swingT / 0.22; const R = near;
      // 振りかぶり（頭の後ろまで、体をそらす）→ 振り下ろし（腕は前の斜め下で止め、ハンマーの頭が足元の前を打つ。真下へ垂らさない）
      // 目標の角度は時間のなめらかな曲線にする（前は 25% の所で目標が段になって切り替わり、手が 1 フレームで 16cm 飛んだ）
      const sm = (a) => a * a * (3 - 2 * a), w = Math.min(1, k / 0.25), dn = Math.max(0, Math.min(1, (k - 0.25) / 0.5));
      const x = k < 0.25 ? -2.2 - sm(w) * 1.15 : -3.35 + (dn * dn * (2 - dn)) * 2.25;   // 振りかぶりは構えから、振り下ろしは加速して打ち、打ったあと少し流れて止まる
      set(R.sh, x, 0, R.s * 0.1, 30); set(R.el, -0.6 - 0.3 * sm(w) + 0.65 * sm(dn), 0, 0, 30);
      set(u.torso, -0.2 * sm(w) + 0.55 * sm(dn), 0, 0, 24);
      bodyY -= sm(dn) * 0.06;   // 打つ瞬間に少し沈む
    } else if (s.hammer > 0 && u.recoil > 0) {
      // 余韻: 打ったあと 0.22 秒、ハンマーが反動で跳ね上がって構えを少し通り越し、揺れて収まる。上体も起き上がる
      const k = u.recoil / 0.22, wf = u.whiffT > 0 ? 1 : 0, buzz = 0;   // 空振り（床を打った）は跳ね返りが大きく、手がしびれて震える
      set(near.sh, -2.2 + 1.15 * k * k - Math.sin((1 - k) * Math.PI) * (0.35 + 0.3 * wf) + buzz, 0, near.s * 0.1, 34); set(near.el, -0.25 - 0.35 * (1 - k) + buzz, 0, 0, 34);
      set(u.torso, 0.35 * k * k - 0.12 * wf * Math.sin((1 - k) * Math.PI), 0, 0, 24); bodyY -= 0.06 * k * k;
      if (wf) set(u.head, 0.12 * k, (tgt.get(u.head) || [0, 0])[1], Math.sin(t * 50) * 0.05 * k, 30);
    } else if (s.hammer > 0) { set(near.sh, -2.2 + Math.sin(t * 9) * 0.25, 0, near.s * 0.1); set(near.el, -0.6, 0, 0); }
    if (s.victory) {
      for (const a of A) { set(a.sh, -2.85, 0, a.s * (0.95 + Math.sin(t * 8) * 0.06)); set(a.el, -0.1, 0, 0); }   // 両腕を V の字に大きく開く（顔を隠さない・手が安全帽に入らない）
      bodyY = Math.abs(Math.sin(t * 6)) * 0.12;
    }
  }
  // ハンマーをつかむ: 手前の手を宙のハンマーへ伸ばしてつかみ（前半）、頭の上へ掲げて見上げる（後半）。そのあと構えに戻る
  if (s.grabT > 0 && s.state !== 'dead' && !(s.swingT > 0)) { const k = 1 - s.grabT / 0.35, e = Math.sin(Math.PI * Math.min(1, k * 1.15));
    set(near.sh, -1.6 - 1.25 * e, 0, near.s * (0.15 + 0.2 * e), 30); set(near.el, -0.6 * (1 - e) - 0.1, 0, 0, 30);
    set(u.head, -0.35 * e, tgt.get(u.head)?.[1] ?? 0, 0, 24); }
  // ベルトに運ばれて立っているとき: 運ばれる向きと逆へ上体を傾けて踏ん張る（腕を横へ広げ、脚を開いてひざを曲げ、小さく揺れる）
  u.beltK = damp(u.beltK ?? 0, s.beltV && s.state === 'ground' && !s.moving && !(s.swingT > 0) && !(s.hammer > 0) ? 1 : 0, 6, dt);
  if (u.beltK > 0.02) { const k = u.beltK, sg = Math.sign(s.beltV || u.beltSg || 1), ry = h.rotation.y, w = Math.sin(t * 5.3) * 0.035 + Math.sin(t * 8.1) * 0.015; u.beltSg = sg;
    const tx = tgt.get(u.torso) || [0, 0, 0], L2 = 0.17 * k;
    set(u.torso, tx[0] * (1 - k) - sg * Math.sin(ry) * L2 + w * k, (tx[1] || 0) * (1 - k), sg * Math.cos(ry) * L2 + w * 0.6 * k, 10);
    for (const a of A) { const sx = tgt.get(a.sh) || [0, 0, 0]; set(a.sh, sx[0] * (1 - k) - 0.35 * k, 0, (sx[2] || 0) * (1 - k) + a.s * 0.6 * k, 12); set(a.el, -0.45 * k, 0, 0, 12); }
    for (const l of L) { set(l.hp, -0.1 * k, 0, l.s * 0.09 * k, 12); set(l.kn, 0.22 * k, 0, 0, 12); set(l.ft, -0.08 * k, 0, 0, 12); }
    bodyY -= 0.02 * k; }
  // はしごの上端から下りる: 引き上げの逆。しゃがんで前かがみになり両手で足場の縁をつかむ → 脚を横木へ下ろして登る姿勢へ（0.3 秒）
  if (s.mountT > 0 && s.state === 'climb') { const q = s.mountT / 0.3, e = q * q * (3 - 2 * q);
    bodyY -= 0.14 * e; set(u.torso, 0.55 * e, 0, 0, 26); set(u.head, -0.2 * e, 0, 0, 24);
    for (const a of A) { set(a.sh, (tgt.get(a.sh)?.[0] ?? a.sh.rotation.x) * (1 - e) - 0.9 * e, 0, a.s * 0.12, 26); set(a.el, (tgt.get(a.el)?.[0] ?? 0) * (1 - e) - 0.2 * e, 0, 0, 26); }
    for (const l of L) { set(l.hp, (tgt.get(l.hp)?.[0] ?? 0) * (1 - e) - 0.9 * e, 0, 0, 26); set(l.kn, (tgt.get(l.kn)?.[0] ?? 0) * (1 - e) + 1.3 * e, 0, 0, 26); } }
  // 傾いた足場に立つ: 足の裏を面に合わせ（足首の前後・左右の傾き）、低い側の足が届くだけ腰を下げ、高い側はひざを曲げて脚を縮める（2 本の骨の逆運動学）
  if (s.slope && s.state === 'ground' && !s.moving && !(s.landT > 0) && !u.fidget && !u.teeter && !(s.hammer > 0)) {
    const sl = s.slope, ry = h.rotation.y, a1 = 0.18, b1 = 0.16, dh = L.map((l) => sl * l.s * 0.095 * Math.cos(ry)), dmin = Math.min(...dh);
    bodyY += dmin; u.slopeFix = { dh, pitch: Math.atan(sl * Math.sin(ry)), roll: Math.atan(sl * Math.cos(ry)) };
    L.forEach((l, i) => { const hx = tgt.get(l.hp) || [0, 0, 0], kx = tgt.get(l.kn) || [0, 0, 0], k0 = Math.max(0, kx[0]);
      const len0 = Math.sqrt(a1 * a1 + b1 * b1 + 2 * a1 * b1 * Math.cos(k0)), len = len0 - (dh[i] - dmin);
      const k = Math.acos(Math.max(-1, Math.min(1, (len * len - a1 * a1 - b1 * b1) / (2 * a1 * b1)))), be = Math.atan2(b1 * Math.sin(k), a1 + b1 * Math.cos(k)) - Math.atan2(b1 * Math.sin(k0), a1 + b1 * Math.cos(k0));
      set(l.hp, hx[0] - be, hx[1] || 0, hx[2] || 0, 14); set(l.kn, k, 0, 0, 14);
      set(l.ft, -(hx[0] - be) - k + u.slopeFix.pitch, 0, ((tgt.get(l.ft) || [])[2] || 0) - u.slopeFix.roll, 14); });
  } else u.slopeFix = null;
  // 親指を立てる（装置を正しく入れた直後 0.9 秒）: 手前の腕を胸の前へ上げてこぶしを作り、親指だけを上へ立てる。顔はこちらへ向けて小さくうなずく
  if (u.thumbT > 0) u.thumbT = Math.max(0, u.thumbT - dt);
  u.thumbE = u.thumbT > 0 && s.state === 'ground' && !(s.swingT > 0) && !s.moving ? Math.min(1, (0.9 - u.thumbT) / 0.15, u.thumbT / 0.2) : 0;
  if (u.thumbE > 0) { const e = u.thumbE, R = (s.facing || 1) > 0 ? A[1] : A[0];
    set(R.sh, -1.25 * e, 0, R.s * (0.1 + 0.25 * e), 20); set(R.el, -1.45 * e, 0, 0, 20); set(u.head, -0.05 + 0.08 * Math.sin(t * 12) * e, 0, 0, 16); }
  // ぎりぎりの跳び越し（closeCall）: 空中で両ひざを胸へ抱え込み、足の下の障害物を見下ろして、腕を横へ広げて釣り合いを取る（おびえ顔）。
  // 着地して足が止まったら「ほっ」と息をつく: 肩を落として上体を前へ垂らし、頭を下げてから戻す（0.7 秒）
  if (u.closeT > 0) u.closeT = Math.max(0, u.closeT - dt);
  if (u.closeT > 0 && s.state === 'air') { u.closeAir = Math.min(1, (u.closeAir || 0) + dt / 0.06); const e = u.closeAir;
    for (const l of L) { set(l.hp, -1.35 * e, 0, l.s * 0.12 * e, 34); set(l.kn, 2.0 * e, 0, 0, 34); set(l.ft, 0.3 * e, 0, 0, 30); }
    for (const ar of A) { set(ar.sh, -1.1 * e, 0, ar.s * (0.2 + 1.0 * e), 26); set(ar.el, -0.6 * e, 0, 0, 26); }
    set(u.head, 0.5 * e, 0, 0, 26); set(u.torso, 0.15 * e, 0, 0, 24); }
  else if (u.closeAir > 0 && s.state !== 'air') { u.closeAir = 0; u.phewT = s.state === 'ground' ? 0.7 : 0; }
  else if (s.state === 'air' && !(u.closeT > 0)) u.closeAir = 0;
  if (u.phewT > 0 && !(s.landT > 0)) { u.phewT = Math.max(0, u.phewT - dt); }
  u.phewE = u.phewT > 0 && s.state === 'ground' && !s.moving && !(s.swingT > 0) && !(s.landT > 0) ? Math.sin(Math.PI * (1 - u.phewT / 0.7)) : 0;
  if (u.phewE > 0) { const e = u.phewE;
    set(u.torso, 0.28 * e, 0, 0, 18); set(u.head, 0.3 * e, 0, 0, 16); bodyY -= 0.025 * e;
    for (const ar of A) { set(ar.sh, 0.12 * e, 0, ar.s * (0.12 - 0.06 * e), 16); set(ar.el, -0.15 * e - 0.35 * (1 - e), 0, 0, 16); } }
  // 頭を梁にぶつけた: 首をすくめて頭が下へはじかれ、肩が上がり、安全帽がぐらつく（0.3 秒）。目はぎゅっとつぶる
  const bonk = s.bonkT > 0 && s.state !== 'dead' ? Math.sin(Math.PI * Math.min(1, (0.3 - s.bonkT) / 0.3 * 1.3 + 0.08)) : 0;
  if (bonk > 0) { set(u.head, 0.5 * bonk, 0, Math.sin(t * 37) * 0.12 * bonk, 34); set(u.torso, 0.22 * bonk, 0, 0, 30);
    for (const ar of A) { set(ar.sh, (tgt.get(ar.sh)?.[0] ?? ar.sh.rotation.x) - 0.5 * bonk, 0, ar.s * (0.15 + 0.5 * bonk), 30); set(ar.el, -1.2 * bonk, 0, 0, 30); }   // 肩をすくめ、両ひじを曲げて頭をかばう
  }
  u.climbT = s.state === 'climb' ? (u.climbT || 0) + dt : 0;
  const armJ = (s.state === 'climb' && u.climbT > 0.25) || (s.state === 'ground' && s.moving) || s.hammer > 0 || s.swingT > 0 || u.whiffT > 0 ? NO_ARMJ : u._armJ || (u._armJ = new Set(A.flatMap((a) => [a.sh, a.el])));   // はしご（つかんで 0.25 秒後から横木を握って留まる）・ハンマーは元の上限
  for (const [j, [x, y, z, k, d]] of tgt) for (const [a, v] of [['x', x], ['y', y], ['z', z]]) {
    if (d) { const o = j.rotation[a], pv = j.rotation['_v' + a] || 0; let nv = dt > 0 ? (damp(o, v, k, dt) - o) / dt : 0; const am = d > 2 ? d : armJ.has(j) ? ARM_MAX_ACC : JOINT_MAX_ACC; nv = Math.max(pv - am * dt, Math.min(pv + am * dt, nv)); j.rotation[a] = o + nv * dt; j.rotation['_v' + a] = nv; }   // 1 次の追従でも加速度の上限を守る（歩き出しの 1 フレーム目に脚が飛ばない）
    else spring(j.rotation, a, v, k, dt, armJ.has(j) ? ARM_MAX_ACC : JOINT_MAX_ACC);
  }
  // 空振りで床を打った手のしびれ: 手首を細かく震わせる（関節のばねを通すと震えがならされて消えるので、手に直接入れる）
  { const nh = near; const wk = u.whiffT > 0 ? Math.min(1, u.whiffT / 0.2) : 0; for (const a of A) a.hand.rotation.x = a === nh ? Math.sin(t * 75) * 0.22 * wk : 0; }
  if (s.state !== 'dead') h.rotation.z = damp(h.rotation.z, 0, 10, dt);
  if (u.squash == null || u.squash === 0) u.squash = 1; spring(u, 'squash', squashT, 22, dt);   // つぶれもばねで（1 次の減衰だと、着地の 1 フレーム目に速さが不連続になって頭が飛んだ）
  if (u.bodyYs == null) u.bodyYs = bodyY;
  // 歩きの上下（周期の動き）はそのまま。速さは記録してばねへ引き継ぐ
  if (s.state === 'ground' && s.moving && !(s.landT > 0) && !(s.pullT > 0)) { u._vbodyYs = dt > 0 ? (bodyY - u.bodyYs) / dt : 0; u.bodyYs = bodyY; } else spring(u, 'bodyYs', bodyY, 26, dt);
  u.body.position.y = u.bodyYs;   // 体の上下もばねで（引き上げ・着地の始まりで体が飛ばない）
  u.body.scale.set(1 / Math.sqrt(u.squash), u.squash, 1 / Math.sqrt(u.squash));
  // 手と指: 握る（はしご・ハンマーの柄）1.5、こぶし（走る）1.0、自然（立つ）0.35、開く（おびえ・落下・勝利）-0.25 と親指を外へ広げる。0.1 秒ほどで変わる
  { const fearN = s.state === 'dead' ? 0 : Math.max(0, Math.min(1, s.fear ?? (s.scared ? 1 : 0)));
    for (const a of A) { if (!a.fg) continue;
      const holding = s.state === 'climb' || (s.hammer > 0 && a === near) || s.pullT > 0;
      const open = s.victory || s.state === 'dead' || fearN > 0.5 || (s.state === 'air' && s.vy < -1);
      const c = holding ? 1.5 : open ? -0.25 : s.moving && s.state === 'ground' ? 1.0 : 0.35;
      const tz = holding ? 1.0 : open ? -0.35 : 0.6;   // 親指: 大きいほど手のひら側へ巻く。開くときは外へ広げる
      // 人さし指: ふだんは 3 本と同じ形を少し遅れて追う（指ごとに速さが違う）。指さしでは伸ばし、安全帽をつまむときは親指と合わせて曲げる
      const point = u.fidget === 'point' && a === ((s.facing || 1) > 0 ? A[1] : A[0]), pinch = u.fidget === 'helmet' && a === near, thumb = u.thumbE > 0.3 && a === ((s.facing || 1) > 0 ? A[1] : A[0]);
      const ci = point ? -0.1 : pinch || thumb ? (thumb ? 1.55 : 1.1) : c, c3 = point || thumb ? (thumb ? 1.55 : 1.5) : pinch ? 0.5 : c, tz2 = thumb ? 0.05 : point ? 1.0 : pinch ? 0.9 : tz;   // 親指を立てる: 4 本は握り、親指は外へ伸ばす
      a.curl = damp(a.curl ?? c3, c3, 22, dt); a.thz = damp(a.thz ?? tz2, tz2, 22, dt); a.icurl = damp(a.icurl ?? ci, ci, 15, dt);
      a.fg.rotation.z = -a.s * a.curl; a.ix.rotation.z = -a.s * a.icurl; a.thj.rotation.z = a.s * a.thz; } }
  // 手ぬぐいの振り子: 速さに比例して後ろへなびき（空気の抵抗）、加速・減速の慣性で振れ、ばね（ω=9・減衰比 0.25）で戻る。跳ぶと上下の動きでも跳ねる
  if (u.towel && dt > 0) {
    const tw = u.tw, spd = s.state === 'dead' ? 0 : s.state === 'air' ? 2.2 : s.moving ? 3 * (s.speedK ?? 1) : 0;
    const acc = (spd - tw.spd) / dt; tw.spd = spd;
    const eq = Math.min(1.1, spd * 0.28) + (s.state === 'air' ? (s.vy > 0 ? 0.35 : -0.25) : 0), w = 9, z = 0.3, n = Math.max(1, Math.ceil(dt * 240)), hh = dt / n;
    tw.v += Math.max(-40, Math.min(40, acc * 0.1));   // 加速の衝撃（速度に直接）
    for (let i = 0; i < n; i++) { tw.v += (w * w * (eq - tw.a) - 2 * z * w * tw.v) * hh; tw.a += tw.v * hh; }
    tw.a = Math.max(-0.6, Math.min(1.4, tw.a));
    tw.zv += (w * w * (Math.sin(t * 1.7) * 0.04 - tw.z) - 2 * z * w * tw.zv) * dt; tw.z += tw.zv * dt;
    u.towel.rotation.set(tw.a, 0, tw.z);
  }
  // 口ひげの揺れ: 頭の上下の加速度で、先が慣性で遅れて上下にしなり、ばね（ω=16・減衰比 0.18）で戻る。着地・跳び上がり・走りの上下で揺れる
  if (u.mus && dt > 0) {
    const mw = u.mw, v = (s.state === 'air' ? s.vy : 0) + (u._vbodyYs || 0), dv = Math.max(-8, Math.min(8, v - mw.pv)); mw.pv = v;
    mw.v -= dv * 0.7;   // 速さの変化を衝撃として（上へ速くなると先は下へ遅れる）
    const w = 16, z = 0.18, n = Math.max(1, Math.ceil(dt * 240)), hh = dt / n;
    for (let i = 0; i < n; i++) { mw.v += (-w * w * mw.a - 2 * z * w * mw.v) * hh; mw.a += mw.v * hh; }
    mw.a = Math.max(-0.5, Math.min(0.5, mw.a));
    for (const m of u.mus) m.j.rotation.z = m.s * mw.a;   // + で先が上がる
  }
  u.helm.rotation.z = Math.sin(t * 31) * 0.18 * bonk; u.helm.rotation.x = -0.12 * bonk;
  // まばたき・目の向き
  u.blink -= dt; const closed = u.blink < 0.1 && u.blink > 0;
  if (u.blink < 0) u.blink = 2.5 + Math.random() * 2.5;
  // 表情は約 0.2 秒で混ぜる（前は 0 秒で切り替わった）。おびえの強さ fear（0〜1）で目の見開きと眉の上がり方が段階的に変わる。まばたきだけは一瞬
  const fear = s.state === 'dead' ? 0 : Math.max(u.closeAir || 0, Math.min(1, Math.max(0, s.fear ?? (s.scared ? 1 : 0))));   // ぎりぎりの跳び越しの空中はおびえ顔
  // 力み（はしごを登る・引き上げ・ハンマーを振る）は目を細めて眉を寄せて下げる。おびえの眉は内側を上げる（眉ごと上げると安全帽のつばを突き抜けるので、位置は 8mm 下げて傾きで見せる）。ハンマーを持っている間は「やる気」で眉だけ寄せる
  const effort = s.state === 'dead' || s.victory ? 0 : s.swingT > 0 || s.pullT > 0 ? 1 : s.state === 'climb' ? 0.7 : 0, resolve = s.hammer > 0 && !effort ? 1 : 0;
  u.effort = damp(u.effort ?? 0, Math.max(0, effort - fear), 15, dt); u.resolve = damp(u.resolve ?? 0, Math.max(0, resolve - fear), 15, dt);
  u.eyeOpen = damp(u.eyeOpen ?? 1, s.state === 'dead' ? 0.25 : Math.max(0.12, 1 + 0.35 * fear - 0.4 * effort - 0.9 * bonk - (u.fidget === 'yawn' ? 0.9 : 0)), bonk > 0 ? 40 : 15, dt);
  u.browY = damp(u.browY ?? 0.055, s.state === 'dead' ? 0.062 : 0.055 - 0.008 * fear - 0.012 * Math.max(effort, resolve), 15, dt);
  const knit = Math.max(u.effort, u.resolve * 0.8);   // 眉の内側を下げる（寄せる）
  for (const e of u.eyes) { e.e.scale.y = closed ? 0.12 : u.eyeOpen; e.brow.position.y = u.browY; e.brow.rotation.z = e.s * (0.12 + 0.5 * knit - 0.45 * fear); }   // + で眉の内側が下がる（寄せる）、- で内側が上がる（困り・おびえ）
  u.face = s.state === 'dead' ? 'miss' : s.victory ? 'victory' : fear > 0.5 ? 'fear' : u.effort > 0.5 ? 'effort' : u.resolve > 0.5 ? 'resolve' : 'normal';
  // 口の形（約 0.1 秒で入れ替え）: おびえ・ミス・あくびは丸く開ける（ミス・あくびは大きく）、勝利は笑った弧、力みは歯を食いしばる。ふつうは口ひげの下に隠れる
  if (u.mo) { const W = { o: u.face === 'miss' || u.fidget === 'yawn' ? 1.25 : u.face === 'fear' ? 0.8 : 0, grin: u.face === 'victory' ? 1 : 0, teeth: u.face === 'effort' ? 1 : 0 };
    for (const k in u.mo) { const m = u.mo[k]; m.userData.w = damp(m.userData.w, W[k], 22, dt); m.visible = m.userData.w > 0.04; m.scale.copy(m.userData.base).multiplyScalar(m.userData.w); }
    const lift = Math.min(1, Math.max(u.mo.o.userData.w, u.mo.grin.userData.w, u.mo.teeth.userData.w));   // 口を開けると口ひげが持ち上がる（口が見える）
    for (const m of u.mus) m.j.position.y = -0.092 + 0.016 * lift; }
  // 黒目: 見たい向きがあれば、首より先に目が向く（首が追いつくまでの差の分だけ黒目を寄せる）。
  // ないときは 0.8〜2.5 秒ごとに小さく視線を跳ばす（サッカード。目はなめらかに動かず一瞬で跳ぶ）
  { let px, py;
    if (u.gaze && s.state !== 'dead') {
      const dy = u.gaze.yaw - u.head.rotation.y - u.torso.rotation.y, dp = u.gaze.pitch - u.head.rotation.x;
      px = Math.max(-0.015, Math.min(0.015, dy * 0.035)); py = Math.max(-0.012, Math.min(0.012, -dp * 0.035));
    } else {
      u.sacT = (u.sacT ?? 1) - dt;
      if (u.sacT <= 0) { const r1 = Math.sin(t * 12.9898 + 78.233) * 43758.5453, r2 = Math.sin(t * 39.3468 + 11.135) * 24634.6345; const f1 = r1 - Math.floor(r1), f2 = r2 - Math.floor(r2);
        u.sacT = 0.8 + f1 * 1.7; u.sac = [(f2 - 0.5) * 0.014, (f1 - 0.5) * 0.008]; }
      [px, py] = s.state === 'dead' ? [0, 0] : u.sac || [0, 0];
    }
    for (const e of u.eyes) e.pupil.position.set(px, -0.002 + py, 0.016);
    u.pupilX = px;
  }
}

// ================================================================ ハンマー
export function makeHammer() {
  const wood = M('handle', { color: 0xc58a4a, roughness: 0.6 });
  const steel = M('steel', { color: 0x9aa3ad, roughness: 0.28, metalness: 0.95 });
  const band = M('band', { color: 0xd8262f, roughness: 0.5 });
  const g = new THREE.Group();
  const handle = mesh(cyl(0.022, 0.026, 0.42, 12), wood, 0, -0.2, 0); g.add(handle);
  g.add(mesh(cyl(0.03, 0.03, 0.06, 12), band, 0, -0.06, 0));
  const hd = mesh(box(0.11, 0.11, 0.24), steel, 0, -0.43, 0); g.add(hd);
  for (const z of [-0.125, 0.125]) g.add(mesh(cyl(0.064, 0.064, 0.02, 16).clone().rotateX(Math.PI / 2), steel, 0, -0.43, z));
  g.rotation.x = Math.PI;
  return g;
}

// ================================================================ 巨大な敵 ゴンザ
export function makeGiant() {
  const fur = M('fur', { color: 0x4d3f5c, roughness: 0.9, fur: true });
  const furD = M('furD', { color: 0x372c43, roughness: 0.9, fur: true });
  const face = M('gface', { color: 0xe7b088, roughness: 0.6 });
  const hand = M('ghand', { color: 0xd49c74, roughness: 0.65 });
  const hat = M('ghat', { color: 0xff7a1a, roughness: 0.35 });
  const dark = M('gmouth', { color: 0x4a1418, roughness: 0.6 });
  const tooth = M('tooth', { color: 0xfffbea, roughness: 0.3 });
  const white = M('eyeW', { color: 0xffffff, roughness: 0.3 });
  const black = M('eyeB', { color: 0x111111, roughness: 0.2 });
  const belt = M('belt', { color: 0x4a2c17, roughness: 0.7 });
  const metal = M('buckle', { color: 0xc9c9c9, roughness: 0.3, metalness: 0.9 });

  const root = new THREE.Group(); root.name = 'giant';
  const body = joint(root, 0, 0, 0);
  const hips = joint(body, 0, 0.82, 0);
  const torso = joint(hips, 0, 0, 0);
  torso.add(mesh(sph(0.86, 32, 24), fur, 0, 0.64, 0, 1.16, 1.0, 0.86));
  torso.add(mesh(sph(0.6, 28, 20), face, 0, 0.56, 0.42, 1.02, 0.95, 0.48));       // 胸
  torso.add(mesh(tor(0.78, 0.07, 32), belt, 0, 0.1, 0, 1, 1, 0.78).rotateX(Math.PI / 2));
  torso.add(mesh(box(0.18, 0.14, 0.06), metal, 0, 0.1, 0.62));
  torso.add(mesh(box(0.24, 0.26, 0.16), belt, -0.55, 0.0, 0.4));                    // ちぎれた工具袋
  // 頭
  const neck = joint(torso, 0, 1.3, 0.22);
  const head = joint(neck, 0, 0.1, 0);
  head.add(mesh(sph(0.5, 32, 24), fur, 0, 0.05, -0.02, 1.12, 0.95, 0.95));
  head.add(mesh(sph(0.38, 28, 20), face, 0, -0.12, 0.3, 1.28, 0.82, 0.76));         // 口もと
  head.add(mesh(sph(0.3, 24, 18), face, 0, 0.12, 0.25, 1.15, 0.72, 0.7));           // 目のまわり
  const brows = [];
  for (const s of [-1, 1]) {
    const b = joint(head, s * 0.17, 0.27, 0.43);
    const m = mesh(cap(0.075, 0.18), furD, 0, 0, 0); m.rotation.z = Math.PI / 2; b.add(m);
    brows.push({ b, s });
    head.add(mesh(sph(0.11, 16, 12), face, s * 0.53, 0.05, 0, 0.55, 1, 0.9));       // 耳
    head.add(mesh(sph(0.03, 10, 8), dark, s * 0.07, 0.03, 0.62));                    // 鼻の穴
  }
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = joint(head, s * 0.16, 0.15, 0.46);
    e.add(mesh(sph(0.085, 18, 14), white, 0, 0, 0, 0.9, 1.1, 0.6));
    const p = mesh(sph(0.042, 14, 10), black, 0, 0, 0.035, 1, 1.15, 0.6); e.add(p);
    eyes.push({ e, p, s });
  }
  const jaw = joint(head, 0, -0.18, 0.35);
  jaw.add(mesh(sph(0.24, 24, 16), dark, 0, -0.04, 0.2, 1.25, 0.48, 0.5));
  jaw.add(mesh(box(0.42, 0.06, 0.06), tooth, 0, 0.02, 0.34));
  jaw.add(mesh(box(0.34, 0.05, 0.06), tooth, 0, -0.12, 0.31));
  jaw.add(mesh(sph(0.3, 24, 16), face, 0, -0.16, 0.18, 1.2, 0.45, 0.7));
  // 小さすぎる安全帽（割れている）
  const helm = joint(head, 0.06, 0.46, 0.02); helm.rotation.z = -0.22;
  helm.add(mesh(hemi(0.3), hat, 0, 0, 0, 1, 0.8, 1.05));
  helm.add(mesh(cyl(0.34, 0.34, 0.03, 28), hat, 0, 0.0, 0.03));
  helm.add(mesh(box(0.025, 0.2, 0.02), dark, 0.08, 0.12, 0.28).rotateZ(0.5));
  // 腕（大きな前腕と拳）
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = limb(torso, s * 0.95, 1.12, 0.05, 0.24, 0.42, fur);
    const el = limb(sh, 0, -0.62, 0, 0.3, 0.42, fur);
    const fist = joint(el, 0, -0.68, 0);
    fist.add(mesh(sph(0.31, 22, 16), hand, 0, -0.06, 0.02, 1.05, 0.95, 1.1));
    for (let k = 0; k < 4; k++) fist.add(mesh(sph(0.075, 12, 10), hand, (k - 1.5) * 0.12, -0.25, 0.2));
    arms.push({ sh, el, fist, s });
  }
  // 脚（短い）
  const legs = [];
  for (const s of [-1, 1]) {
    const hp = limb(hips, s * 0.42, 0.05, 0, 0.27, 0.25, fur);
    const ft = joint(hp, 0, -0.66, 0.05);
    ft.add(mesh(sph(0.26, 20, 14), hand, 0, 0.04, 0.12, 1.15, 0.55, 1.5));
    legs.push({ hp, ft, s });
  }
  // 持ち上げる樽／ボルト
  const held = makeBarrel(); held.visible = false; root.add(held);
  const heldBolt = makeBolt(); heldBolt.visible = false; heldBolt.scale.setScalar(1.4); root.add(heldBolt);
  root.userData = { body, hips, torso, head, neck, jaw, brows, eyes, arms, legs, held, heldBolt, t: 0 };
  return root;
}

export function poseGiant(m, s, dt) {
  // 周期の動きは体の大きさに合わせて遅く（TEMPO.giant ≈ 0.61。前は主人公と同じ速さで揺れ、軽く見えた）
  const u = m.userData; u.t += dt; const t = u.t * TEMPO.giant, A = u.arms;
  const set = (j, x, y, z, k = 10) => { j.rotation.x = damp(j.rotation.x, x, k, dt); j.rotation.y = damp(j.rotation.y, y, k, dt); j.rotation.z = damp(j.rotation.z, z, k, dt); };
  let bodyY = 0, crouch = 0, jaw = 0.05, brow = 0;
  u.held.visible = false; u.heldBolt.visible = false;
  u.body.position.z += (0 - u.body.position.z) * (1 - Math.exp(-8 * dt));   // 投げの反動から戻る
  const holdItem = s.kind === 'bolt' ? u.heldBolt : u.held;
  if (s.state === 'lift') {
    // 予備動作（0.7 秒・ゲームの時間は変えない）を 3 拍に分ける:
    // ① しゃがんで低い位置でつかむ → ② 頭上へ持ち上げる → ③ 体を後ろへ反らせて溜める（つま先立ち・腕は頭の後ろ・力んで小刻みに震える）
    const k = Math.min(1, s.t / 0.7), ease = (x) => x * x * (3 - 2 * x);
    const up = ease(Math.min(1, Math.max(0, (k - 0.28) / 0.3))), wind = ease(Math.min(1, Math.max(0, (k - 0.58) / 0.42)));
    const shake = wind * Math.sin(u.t * 48) * 0.025;
    crouch = k < 0.28 ? ease(k / 0.28) * 0.22 : 0.22 * (1 - up);
    bodyY = wind * 0.06;
    // 溜めは画面の横方向に見えるよう、投げる向き（+x）と反対へ上体を傾け、樽を肩の後ろへ引く（奥行き方向の反りは正面からは読めなかった）
    for (const a of A) { const far = a.s > 0; set(a.sh, -0.7 - up * 2.1 - wind * (far ? 0.25 : 0.05), 0, a.s * (0.3 - up * 0.14) + wind * (far ? -0.5 : 0.22), 18); set(a.el, -0.7 + up * 0.25 - wind * (far ? 0.4 : 0.75), 0, 0, 18); }   // 両手で樽を支える（樽側の腕は肘を曲げて添える）
    set(u.torso, 0.3 * (1 - up) - wind * 0.15, 0, wind * 0.32 + shake, 18);   // つかむ時は前かがみ、溜めでは投げる向きと反対へ傾く
    set(u.head, 0.15 * (1 - up), 0, -wind * 0.2, 14);
    holdItem.visible = true;
    holdItem.position.set(-wind * 0.8 + shake * 4, 1.15 + up * 2.15 - wind * 0.1, 1.0 - up * 0.45 - wind * 0.2);
    jaw = k < 0.58 ? 0.25 : 0.02; brow = 1;   // 溜めでは歯を食いしばる
  } else if (s.state === 'throw') {
    const k = Math.min(1, s.t / 0.45);
    for (const a of A) { set(a.sh, -2.8 + k * 2.4, 0, a.s * 0.35, 20); set(a.el, -0.2, 0, 0, 20); }
    set(u.torso, 0.35 * Math.sin(k * Math.PI), 0, 0, 20);
    // 投げた反動: 体が後ろへのけぞり、小さく跳ねて着地（地響き）
    u.body.position.z = -0.25 * Math.sin(Math.min(1, k * 1.4) * Math.PI);
    bodyY = Math.max(0, Math.sin(k * Math.PI)) * 0.12;
    jaw = 0.45 * (1 - k); brow = 1;
  } else if (s.state === 'defeat') {
    // 目を回し、足場ごと落ちていく
    for (const a of A) { set(a.sh, -2.6, 0, a.s * (1.0 + Math.sin(t * 9 + a.s) * 0.4), 8); set(a.el, -0.3, 0, 0); }
    set(u.head, 0, Math.sin(t * 7) * 0.4, Math.sin(t * 5) * 0.2);
    jaw = 0.5; brow = -1;
  } else if (s.state === 'dizzy') {
    // エンディング: 砂山に落ちて目を回している。尻もちをついて脚を投げ出し、腕はだらり、頭はぐるぐる、頭の上を星が回る
    crouch = 0.55;
    for (const l of u.legs) { set(l.hp, -1.35, 0, l.s * 0.35, 8); }
    for (const a of A) { set(a.sh, 0.25 + Math.sin(t * 3 + a.s) * 0.08, 0, a.s * 0.75, 8); set(a.el, -0.35, 0, 0); }
    set(u.torso, -0.18, 0, Math.sin(t * 2.2) * 0.1, 8);
    set(u.head, Math.cos(t * 4) * 0.12, Math.sin(t * 4) * 0.25, Math.sin(t * 4) * 0.15, 8);
    jaw = 0.3; brow = -1;
    if (!u.stars) {
      u.stars = new THREE.Group();
      const shape = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.045 : 0.11, a = i / 10 * Math.PI * 2 + Math.PI / 2; i ? shape.lineTo(Math.cos(a) * r, Math.sin(a) * r) : shape.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false }), mat = new THREE.MeshBasicMaterial({ color: 0xffd34d, toneMapped: false });
      for (let i = 0; i < 3; i++) u.stars.add(new THREE.Mesh(geo, mat));
      u.head.add(u.stars); u.stars.position.set(0, 0.62, 0.05);
    }
  } else if (s.state === 'flee') {
    for (const a of A) { set(a.sh, -2.9, 0, a.s * 0.2, 8); set(a.el, -0.4, 0, 0); }
    bodyY = Math.abs(Math.sin(t * 6)) * 0.15; jaw = 0.3; brow = 1;
  } else {
    // 待機: 体をゆすり、片足で床を踏み鳴らす。主人公が近づくと怒って腕を振り上げる
    const angry = s.mood > 0.5;
    const stomp = Math.max(0, Math.sin(t * (angry ? 5 : 2.2)));   // 待機の足踏みは主人公の呼吸（2.2 rad/秒）と同じ基準に TEMPO を掛ける
    set(u.legs[0].hp, -stomp * 0.35, 0, 0); set(u.legs[1].hp, 0, 0, 0);
    for (const a of A) {
      if (angry) { set(a.sh, -2.2 + Math.sin(t * 10 + a.s) * 0.4, 0, a.s * 0.5); set(a.el, -1.0, 0, 0); }
      else { set(a.sh, 0.15 + Math.sin(t * 2.2 + a.s) * 0.12, 0, a.s * 0.28); set(a.el, -0.5, 0, 0); }
    }
    set(u.torso, Math.sin(t * 2.2) * 0.05, Math.sin(t * 1.1) * 0.12, 0);
    set(u.head, angry ? -0.1 : 0, Math.sin(t * 0.9) * 0.3, 0);
    bodyY = stomp * 0.05; jaw = angry ? 0.25 + Math.sin(t * 12) * 0.1 : 0.05; brow = angry ? 1 : 0;
  }
  u.body.position.y = bodyY - crouch;
  u.jaw.rotation.x = damp(u.jaw.rotation.x, jaw, 14, dt);
  for (const b of u.brows) { b.b.rotation.z = damp(b.b.rotation.z, b.s * -0.35 * brow, 10, dt); b.b.position.y = damp(b.b.position.y, 0.27 - brow * 0.03, 10, dt); }
  u.blink = (u.blink ?? 2) - dt; if (u.blink < 0) u.blink = 2.2 + (Math.sin(t * 5.1) * 0.5 + 0.5) * 3;
  for (const e of u.eyes) e.e.scale.y = s.state === 'defeat' ? 0.35 + Math.abs(Math.sin(t * 8)) * 0.6 : u.blink < 0.12 && s.state !== 'dizzy' ? 0.1 : 1;
  // 目を回す: 黒目が白目の中をぐるぐる回る（左右で逆回り）
  for (const e of u.eyes) { if (s.state === 'dizzy') e.p.position.set(Math.cos(t * 9 * e.s) * 0.03, Math.sin(t * 9 * e.s) * 0.035, 0.035); else e.p.position.set(0, 0, 0.035); }
  if (u.stars) { u.stars.visible = s.state === 'dizzy'; u.stars.children.forEach((st, i) => { const a = t * 2.6 + i * Math.PI * 2 / 3; st.position.set(Math.cos(a) * 0.42, Math.sin(a * 2) * 0.04, Math.sin(a) * 0.3); st.rotation.z = t * 4; }); }
  // 怒ると鼻息で胸と肩がふくらむ
  const huff = s.mood > 0.5 && s.state === 'idle' ? Math.max(0, Math.sin(t * 6)) * 0.04 : 0;
  u.torso.scale.set(1 + huff, 1 + huff * 0.6, 1 + huff);
}

// ================================================================ 救出対象 ミナ
export function makeCaptive() {
  const skin = M('skin', { color: 0xf3b98d, roughness: 0.55 });
  const suit = M('suit', { color: 0x1fa6a0, roughness: 0.78, cloth: true });
  const scarf = M('scarf', { color: 0xffd23f, roughness: 0.7, cloth: true });
  const hatW = M('hatW', { color: 0xf4f6f8, roughness: 0.3 });
  const green = M('green', { color: 0x2fae4e, roughness: 0.5 });
  const hair = M('mhair', { color: 0x9a3f1f, roughness: 0.65 });
  const boot = M('mboot', { color: 0x2c2f38, roughness: 0.6 });
  const white = M('eyeW', { color: 0xffffff, roughness: 0.3 });
  const black = M('eyeB', { color: 0x111111, roughness: 0.2 });
  const cheek = M('cheek', { color: 0xff8c8c, roughness: 0.6, transparent: true, opacity: 0.6 });

  const root = new THREE.Group(); root.name = 'captive';
  const body = joint(root, 0, 0, 0);
  const hips = joint(body, 0, 0.42, 0);
  const torso = joint(hips, 0, 0, 0);
  torso.add(mesh(sph(0.17), suit, 0, 0.17, 0, 1, 1.18, 0.82));
  torso.add(mesh(tor(0.1, 0.035, 20), scarf, 0, 0.33, 0.02, 1, 1, 1).rotateX(Math.PI / 2));
  const scarfJ = joint(torso, 0.05, 0.31, 0.1); scarfJ.rotation.z = -0.6;   // マフラーの垂れ（揺れ物）: 結び目を軸に、走ると後ろへなびき、跳ねると上下に揺れて戻る
  const tail = mesh(cap(0.05, 0.08), scarf, 0, -0.05, 0.01); scarfJ.add(tail);
  const head = joint(torso, 0, 0.5, 0.01);
  head.add(mesh(sph(0.16), skin, 0, 0, 0));
  head.add(mesh(sph(0.165), hair, 0, 0.02, -0.03, 1.02, 0.95, 0.95));
  const pony = joint(head, 0, 0.02, -0.15);
  const pm = mesh(cap(0.06, 0.16), hair, 0, -0.1, -0.05); pm.rotation.x = 0.5; pony.add(pm);
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = joint(head, s * 0.06, 0.022, 0.132);
    e.add(mesh(sph(0.046, 16, 12), white, 0, 0, 0, 0.85, 1.25, 0.5));
    e.add(mesh(sph(0.03, 12, 10), M('irisG', { color: 0x2a6b4a, roughness: 0.3 }), 0, -0.004, 0.014, 1, 1.25, 0.6));   // 緑の瞳
    e.add(mesh(sph(0.016, 10, 8), black, 0, -0.004, 0.026, 1, 1.25, 0.5));
    e.add(mesh(sph(0.009, 8, 6), white, 0.008, 0.014, 0.032));
    for (const k of [-1, 0, 1]) { const l = mesh(box(0.012, 0.028, 0.006), black, k * 0.02, 0.058, 0.012); l.rotation.z = k * -0.4; e.add(l); }   // まつげ
    const brow = joint(e, 0, 0.064, 0.012); brow.add(mesh(box(0.058, 0.014, 0.012), hair, 0, 0, 0)); e.userData.brow = brow; e.userData.s = s;   // 眉（表情で傾きと高さが変わる）
    eyes.push(e);
    head.add(mesh(sph(0.03, 12, 10), cheek, s * 0.095, -0.045, 0.12, 1, 0.6, 0.5));
  }
  const mouthM = M('mouthR', { color: 0x8a2030, roughness: 0.5 });
  const mouth = mesh(box(0.05, 0.012, 0.01), mouthM, 0, -0.07, 0.152); head.add(mouth);                     // ふだん: 小さな口
  const smile = mesh(G('smile', () => new THREE.TorusGeometry(0.03, 0.008, 6, 14, Math.PI)), mouthM, 0, -0.06, 0.152); smile.rotation.z = Math.PI; smile.visible = false; head.add(smile);   // 笑顔
  const oh = mesh(sph(0.022, 12, 10), mouthM, 0, -0.075, 0.15, 0.9, 1.25, 0.5); oh.visible = false; head.add(oh);   // 驚き・不安
  const helm = joint(head, 0, 0.04, 0);
  helm.add(mesh(hemi(0.178), hatW, 0, 0, 0, 1, 0.88, 1.02));
  helm.add(mesh(cyl(0.2, 0.2, 0.018, 28), hatW, 0, 0.004, 0.02, 1, 1, 1.1));
  helm.add(mesh(cyl(0.18, 0.18, 0.03, 28, true), green, 0, 0.04, 0, 1, 1, 1.02));
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = limb(torso, s * 0.18, 0.28, 0, 0.045, 0.11, suit);
    const el = limb(sh, 0, -0.15, 0, 0.04, 0.09, suit);
    const hd = joint(el, 0, -0.13, 0); hd.add(mesh(sph(0.045, 14, 10), skin, 0, -0.02, 0));
    arms.push({ sh, el, s });
  }
  const legs = [];
  for (const s of [-1, 1]) {
    const hp = limb(hips, s * 0.08, 0.02, 0, 0.06, 0.12, suit);
    const kn = limb(hp, 0, -0.19, 0, 0.055, 0.08, suit);
    const ft = joint(kn, 0, -0.15, 0); ft.add(mesh(sph(0.06, 14, 10), boot, 0, -0.04, 0.03, 1, 0.75, 1.5));
    legs.push({ hp, kn, s });
  }
  // 「たすけて！」の吹き出し
  const bub = makeSpeech('たすけて！'); bub.position.set(0.72, 1.42, 0.1); bub.scale.setScalar(1.5); bub.visible = false; root.add(bub);   // プレイ画面の等倍でも読める大きさ。振る手に重ならない高さ
  head.scale.setScalar(1.25);   // 顔で表情が伝わるよう大きめに
  // 救出のあとの「ありがとう！」
  const thx = makeSpeech('ありがとう！'); thx.position.set(0.62, 1.05, 0.1); thx.scale.setScalar(1.35); thx.visible = false; root.add(thx);
  root.userData = { body, torso, head, pony, scarfJ, sc: { a: 0, v: 0, py: 0 }, eyes, mouth, smile, oh, arms, legs, bub, thx, t: 0, blink: 1.5 };
  return root;
}

export function poseCaptive(m, s, dt) {
  const u = m.userData; u.t += dt; const t = u.t * TEMPO.mina;   // 体の大きさに合わせた速さ（ミナは主人公より少し大きいので少し遅い）
  const set = (j, x, y, z, k = 12) => { j.rotation.x = damp(j.rotation.x, x, k, dt); j.rotation.y = damp(j.rotation.y, y, k, dt); j.rotation.z = damp(j.rotation.z, z, k, dt); };
  let y = 0;
  u.bub.visible = s.state === 'scared' || (s.state === 'idle' && Math.sin(t * 0.8) > 0.6);
  u.thx.visible = !!s.thanks;
  u.bub.rotation.y = u.thx.rotation.y = -(s.yaw || 0);   // 吹き出しは体の向きに関わらず正面へ（体と一緒に回ると斜めになって読めなかった）
  if (s.state !== 'run') { for (const l of u.legs) { set(l.hp, 0, 0, 0); set(l.kn, 0, 0, 0); } if (s.state !== 'worried') set(u.torso, 0, 0, 0); }
  if (s.state === 'run') {
    // 駆け寄る: テツの小刻みな小走りと違い、歩幅の大きいスキップ風（1 歩ごとに跳ねて、頭を左右に傾け、腕を外へ開いて振る）
    const ph = t * 11;
    for (const l of u.legs) { const k = Math.sin(ph + (l.s > 0 ? Math.PI : 0)); set(l.hp, -k * 0.95, 0, 0, 30); set(l.kn, Math.max(0, k) * 1.25 + 0.15, 0, 0, 30); }
    for (const a of u.arms) { const k = Math.sin(ph + (a.s > 0 ? 0 : Math.PI)); set(a.sh, k * 1.0, 0, a.s * (0.35 + 0.15 * Math.max(0, k)), 30); set(a.el, -0.7, 0, 0, 30); }
    set(u.torso, 0.14, 0, Math.sin(ph) * 0.05); set(u.head, -0.1, 0, Math.sin(ph) * 0.14, 20);
    y = Math.pow(Math.abs(Math.sin(ph)), 0.7) * 0.07; u.face = 'smile';
  } else if (s.state === 'scared') {
    for (const a of u.arms) { set(a.sh, -2.7, 0, a.s * (0.5 + Math.sin(t * 22) * 0.15), 20); set(a.el, -0.3, 0, 0); }
    set(u.head, 0, Math.sin(t * 18) * 0.15, 0); y = Math.abs(Math.sin(t * 14)) * 0.02;
    u.face = 'oh';
  } else if (s.state === 'worried') {
    // テツがミスしたとき: 両手をほおの横へ、少し身を乗り出してテツの方を見る（心配の顔）
    for (const a of u.arms) { set(a.sh, -1.0, 0, a.s * 0.15, 14); set(a.el, -2.0, 0, a.s * -0.3, 14); }   // 両手をほおの横へ（顔は隠さない）
    set(u.torso, 0.08, 0, 0); set(u.head, -0.1, -(s.yaw || 0) * 0.4, Math.sin(t * 3) * 0.05); y = -0.02;
    u.face = 'oh';
  } else if (s.state === 'happy') {
    if (s.thanks) {   // テツの前で: 右手を大きく振り、左手は胸の前。小さく跳ねる
      set(u.arms[1].sh, -2.7, 0, 0.35 + Math.sin(t * 13) * 0.45, 20); set(u.arms[1].el, -0.35, 0, 0);
      set(u.arms[0].sh, -0.9, 0, -0.5); set(u.arms[0].el, -1.6, 0, 0);
      y = Math.abs(Math.sin(t * 6)) * 0.07; set(u.head, -0.08, -(s.yaw || 0) * 0.5, Math.sin(t * 6) * 0.12);
    } else {
      for (const a of u.arms) { set(a.sh, -2.8 + Math.sin(t * 10 + a.s) * 0.3, 0, a.s * 0.6); set(a.el, -0.2, 0, 0); }
      y = Math.abs(Math.sin(t * 7)) * 0.16; set(u.head, -0.1, 0, Math.sin(t * 7) * 0.1);
    }
    u.face = 'smile';
  } else {
    // 待機: きょろきょろ、時々手を振る
    const wave = Math.sin(t * 0.8) > 0.6;
    set(u.arms[0].sh, 0.1, 0, -0.15); set(u.arms[0].el, -0.3, 0, 0);
    set(u.arms[1].sh, wave ? -2.6 : 0.1, 0, wave ? 0.4 + Math.sin(t * 12) * 0.4 : 0.15); set(u.arms[1].el, wave ? -0.3 : -0.3, 0, 0);
    set(u.head, -0.06, -(s.yaw || 0) * 0.85 + Math.sin(t * 1.1) * 0.18, 0); u.face = wave ? 'smile' : 'flat';   // 体は主人公の方へ、顔はこちらへ（表情が見える）
    y = Math.sin(t * 2) * 0.006;
  }
  u.pony.rotation.x = damp(u.pony.rotation.x, 0.3 + (s.state === 'run' ? 0.45 : 0) + Math.sin(t * (s.state === 'run' ? 11 : 6)) * 0.15 + y * 2, 8, dt);   // 走ると後ろへなびき、速く揺れる
  u.body.position.y = y;
  // マフラーの垂れ: 振り子（ばね＋減衰）。体の上下の速さで揺すられ、走ると後ろ（+x 回り）へなびく
  { const c = u.sc, vy = dt > 0 ? (y - c.py) / dt : 0; c.py = y; const rest = s.state === 'run' ? 0.7 : 0;
    c.v += (-60 * (c.a - rest) - 5 * c.v - vy * 9) * dt; c.v = Math.max(-20, Math.min(20, c.v)); c.a = Math.max(-0.6, Math.min(1.2, c.a + c.v * dt));
    u.scarfJ.rotation.x = c.a + (s.state === 'run' ? Math.sin(t * 13) * 0.12 : 0); }
  // 口の形は約 0.2 秒で入れ替える（古い口が縮み、新しい口が広がる。前は 0 秒で切り替わった）
  for (const [m, f] of [[u.mouth, 'flat'], [u.smile, 'smile'], [u.oh, 'oh']]) {
    const base = m.userData.base || (m.userData.base = m.scale.clone());
    m.userData.w = damp(m.userData.w ?? (u.face === f ? 1 : 0), u.face === f ? 1 : 0, 15, dt);
    m.visible = m.userData.w > 0.03; m.scale.copy(base).multiplyScalar(m.userData.w);
  }
  // 口ぱく: 吹き出し（たすけて！／ありがとう）が出た瞬間から 5 音ぶん（1 音 0.15 秒）口を開け閉めする。ふだんの口のときは丸い口を重ねて開ける
  { const speak = u.bub.visible || u.thx.visible; if (speak && !u.wasSpeak) u.talk = 0.75; u.wasSpeak = speak;
    u.talkOpen = 0;
    if (u.talk > 0) { u.talk -= dt; const k = (0.75 - Math.max(0, u.talk)) / 0.15; u.talkOpen = Math.abs(Math.sin(k * Math.PI)) * (k % 1 < 0.85 ? 1 : 0.3);
      const m = u.face === 'oh' ? u.oh : u.face === 'smile' ? u.smile : u.mouth; m.scale.y *= 1 + u.talkOpen * 0.7; m.scale.x *= 1 + u.talkOpen * 0.15;
      if (u.face !== 'oh') { const ob = u.oh.userData.base; u.oh.visible = true; u.oh.scale.copy(ob).multiplyScalar(0.25 + 0.6 * u.talkOpen); } } }
  // まばたき（驚いているときは目を見開く。見開きも混ぜる）
  u.blink -= dt; if (u.blink < 0) u.blink = 2 + (Math.sin(t * 7.3) * 0.5 + 0.5) * 2.5;
  u.eyeOpen = damp(u.eyeOpen ?? 1, u.face === 'oh' ? 1.2 : 1, 15, dt);
  for (const e of u.eyes) e.scale.y = u.blink < 0.1 ? 0.12 : u.eyeOpen;
  // 眉: こわい・心配は内側が上がる八の字、笑顔は少し上がった弧、ふだんは水平に近い
  const bw = s.state === 'worried' || s.state === 'scared' ? 1 : u.face === 'smile' ? -0.5 : 0.25;
  for (const e of u.eyes) { const b = e.userData.brow; b.rotation.z = damp(b.rotation.z, e.userData.s * -0.42 * bw, 14, dt); b.position.y = damp(b.position.y, 0.064 + Math.max(0, bw) * 0.006 + (u.face === 'smile' ? 0.006 : 0), 14, dt); }
}

// ================================================================ 吹き出し（日本語。キャンバスに描いて板に貼る）
export function makeSpeech(text) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 192; const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.strokeStyle = '#1a1a1a'; g.lineWidth = 10;
  g.beginPath(); g.roundRect(10, 10, 492, 130, 40); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(120, 136); g.lineTo(80, 186); g.lineTo(180, 136); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#d8262f'; g.font = 'bold 84px "Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 78);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.28), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  m.renderOrder = 5;
  return m;
}

// ================================================================ 樽（板・鉄の帯・ふた）
export function makeBarrel() {
  const T = getTextures();
  const wood = M('wood', { map: T.wood, normalMap: T.woodN, roughness: 0.62, normalScale: new THREE.Vector2(0.9, 0.9) });
  const iron = M('iron', { color: 0x3b4048, roughness: 0.38, metalness: 0.85 });
  const capM = M('bcap', { map: T.barrelCap, roughness: 0.65 });
  const warn = M('bwarn', { color: 0xff3020, emissive: 0xff2010, emissiveIntensity: 0, transparent: true, opacity: 0, depthWrite: false });
  const g = new THREE.Group(); g.name = 'barrel';
  const spin = new THREE.Group(); g.add(spin);
  const body = G('barrelBody', () => {
    const pts = [];
    for (let i = 0; i <= 16; i++) { const k = i / 16, y = (k - 0.5) * 0.6; pts.push(new THREE.Vector2(0.245 + 0.04 * Math.sin(k * Math.PI), y)); }
    const lg = new THREE.LatheGeometry(pts, 32); lg.rotateX(Math.PI / 2); return lg;
  });
  spin.add(mesh(body, wood));
  for (const z of [-0.22, -0.1, 0.1, 0.22]) spin.add(mesh(G('hoop' + z, () => new THREE.TorusGeometry(0.247 + 0.04 * Math.sin((z / 0.6 + 0.5) * Math.PI) + 0.004, 0.012, 8, 40)), iron, 0, 0, z));
  for (const z of [-0.3, 0.3]) { const c = mesh(G('bcapG', () => new THREE.CircleGeometry(0.246, 32)), capM, 0, 0, z); if (z < 0) c.rotation.y = Math.PI; spin.add(c); }
  const glow = mesh(G('bglow', () => new THREE.SphereGeometry(0.36, 16, 12)), warn); glow.castShadow = false; g.add(glow);
  g.position.y = 0.28;
  const wrap = new THREE.Group(); wrap.add(g);
  wrap.userData = { spin, glow, warn, sq: { a: 0, v: 0 } };
  return wrap;
}
// 樽の着地: 落ちてきた速さ（m/秒）に応じてつぶれる勢いを与える
export function kickBarrel(wrap, v) { wrap.userData.sq.v -= Math.min(4.5, 0.9 + Math.max(0, v) * 0.55); }
// つぶれ→伸び→収まり（ω=26・減衰比 0.28 のばね。縦につぶれると横に太る。床が原点なので床に着いたまま）
export function poseBarrel(wrap, dt) {
  const q = wrap.userData.sq;
  if (q.a === 0 && q.v === 0) return;
  for (let n = Math.min(12, Math.ceil(dt * 240)), h = dt / Math.max(1, n), i = 0; i < n; i++) { q.v += (-676 * q.a - 14.6 * q.v) * h; q.a = Math.max(-0.28, Math.min(0.2, q.a + q.v * h)); }
  if (Math.abs(q.a) < 1e-4 && Math.abs(q.v) < 1e-3) q.a = q.v = 0;
  wrap.scale.set(1 - q.a * 0.6, 1 + q.a, 1 - q.a * 0.6);
}

// ================================================================ 木箱・ボルト・火花ロボ
export function makeCrate() {
  const T = getTextures();
  const m = M('crate', { map: T.crate, roughness: 0.75 });
  const g = new THREE.Group();
  const b = mesh(box(0.6, 0.5, 0.6), m, 0, 0.25, 0); g.add(b);
  g.userData = { b };
  return g;
}
export function makeBolt() {
  const steel = M('bolt', { color: 0xb8c0c8, roughness: 0.25, metalness: 1 });
  const dark = M('boltD', { color: 0x5a6068, roughness: 0.35, metalness: 0.9 });
  const g = new THREE.Group(); const spin = new THREE.Group(); g.add(spin);
  const hex = mesh(cyl(0.2, 0.2, 0.18, 6), steel, 0, 0, 0); hex.rotation.x = Math.PI / 2; spin.add(hex);
  const shank = mesh(cyl(0.08, 0.08, 0.5, 14), dark, 0, 0, -0.3); shank.rotation.x = Math.PI / 2; spin.add(shank);
  for (let i = 0; i < 6; i++) spin.add(mesh(tor(0.085, 0.012, 14), dark, 0, 0, -0.12 - i * 0.07));
  spin.position.y = 0.22;
  g.userData = { spin };
  return g;
}
export function makeBot() {
  const shell = M('botShell', { color: 0xd94b3a, roughness: 0.35, metalness: 0.3 });
  const dark = M('botDark', { color: 0x2a2d33, roughness: 0.4, metalness: 0.6 });
  const eye = M('botEye', { color: 0xffffff, emissive: 0x7ff3ff, emissiveIntensity: 2 });
  const spark = M('spark', { color: 0xfff1a0, emissive: 0xffd040, emissiveIntensity: 3, transparent: true, opacity: 0.9, depthWrite: false });
  const g = new THREE.Group();
  const body = joint(g, 0, 0, 0);
  body.add(mesh(cyl(0.27, 0.24, 0.1, 24), dark, 0, 0.14, 0));
  // 上の半球（目・アンテナつき）は台の上で左右に回る関節（砲塔）。台は進む向き、半球は見たい向きへ
  const head = joint(body, 0, 0.18, 0);
  head.add(mesh(hemi(0.26), shell, 0, 0, 0, 1, 1.1, 1));
  const e = mesh(sph(0.07, 14, 10), eye, 0, 0.14, 0.2, 1.4, 0.8, 0.6); head.add(e);
  // 車輪（回っているのが見えるよう、明るい色の軸の印をつける）
  const hub = M('botHub', { color: 0xe8e2d0, roughness: 0.5, metalness: 0.2 });
  const wheels = [-1, 1].map((s) => { const w = joint(g, s * 0.2, 0.07, 0); w.add(mesh(cyl(0.07, 0.07, 0.06, 14).clone().rotateZ(Math.PI / 2), dark, 0, 0, 0)); w.add(mesh(box(0.065, 0.02, 0.1), hub, s * 0.005, 0, 0)); return w; });
  const ant = mesh(cyl(0.01, 0.01, 0.16, 6), dark, 0, 0.32, 0); head.add(ant);
  const tip = mesh(sph(0.04, 10, 8), spark, 0, 0.42, 0); tip.castShadow = false; head.add(tip);
  const sparks = [];
  for (let i = 0; i < 4; i++) { const s = mesh(G('sparkG', () => new THREE.OctahedronGeometry(0.035)), spark, 0, 0.6, 0); s.castShadow = false; body.add(s); sparks.push(s); }
  g.userData = { body, head, hy: 0, hyV: 0, e, tip, sparks, ant, wheels, yaw: null, yawV: 0, tilt: 0, tiltV: 0, lastX: null };
  return g;
}

// ロボの動き（描画だけ。論理は core の tickBot）。s = { x, dir, idx（個体の番号）, paused }
// ・向き変え: 端で止まっている間にばねで回り、正面（こちら）を通って向きを変える（前は 1 フレームで反転）
// ・重さ: 走ると前へ傾き、止まると揺り戻して後ろへ少し反る（減衰の弱いばね）
// ・車輪: 進んだ距離 ÷ 半径だけ回す（滑らない）。・個体差: 番号で揺れの速さ・位相・目の動きを変える
// ロボを壊した: 上の半球（目・アンテナ）が打たれた向きへ回りながら飛び、台はつぶれて傾き、火花が散って 0.8 秒で消える
export function breakBot(obj, dir) { const u = obj.userData; const y0 = u.body.position.y + 0.18; u.body.parent.add(u.head); u.head.scale.set(1, 1, 1); if (!u.cap) { u.cap = mesh(G('botCap', () => new THREE.CircleGeometry(0.26, 24).rotateX(Math.PI / 2)), M('botDark'), 0, 0.002, 0); u.head.add(u.cap); }   /* 半球の底のふた（中が空洞に見えないように） */ u.brk = { t: 0, dir: dir || 1, hx: 0, hy: y0, vx: (dir || 1) * 1.0, vy: 2.8, rot: 0 }; }   // 半球は台から外して飛ばす（台のつぶれに引きずられない）
export const BOT_BREAK_S = 0.8;
function poseBotBroken(u, dt) {
  const b = u.brk; b.t += dt;
  const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
  for (let i = 0; i < n; i++) { b.vy -= 14 * h; b.hx += b.vx * h; b.hy += b.vy * h; const low = 0.01 + Math.max(0.26 * Math.abs(Math.sin(b.rot)), -0.286 * Math.cos(b.rot), 0);   /* 回った向きでの半球のいちばん低い点（床にめり込まない） */ if (b.hy < low) { b.hy = low; } if (b.hy <= low && b.vy < 0) { b.vy *= -0.35; b.vx *= 0.5; } if (b.t < 0.45) b.rot += b.dir * 9 * h * Math.min(1, Math.abs(b.vx) + 0.15); else { const goal = Math.round(b.rot / (2 * Math.PI)) * 2 * Math.PI; b.rot += (goal - b.rot) * Math.min(1, 12 * h); } }   // 0.45 秒後は起き上がって伏せた向き（底が下）に落ち着く
  u.head.position.set(b.hx, b.hy, 0); u.head.rotation.set(0, 0, -b.rot);
  const q = Math.min(1, b.t / 0.12);   // 台は 0.12 秒でつぶれて打たれた向きへ傾く
  u.body.scale.set(1 + 0.25 * q, 1 - 0.45 * q, 1 + 0.25 * q); u.body.rotation.z = -b.dir * 0.35 * q;
  u.e.scale.y = 0.8 * Math.max(0.1, 1 - b.t * 3);   // 目の光が消える
  u.sparks.forEach((sp, i) => { const a = i * 1.57 + 0.4; const r = 0.15 + b.t * 1.4; sp.position.set(Math.cos(a) * r, Math.max(0.03, 0.3 + Math.sin(a) * r * 0.6 + 1.2 * b.t - 2.5 * b.t * b.t), 0.1); sp.visible = b.t < 0.5; sp.scale.setScalar(1.4 - b.t * 2); });
  u.wheels.forEach((w, i) => { w.rotation.z = (i ? 1 : -1) * 0.5 * q; });
}
export function poseBot(obj, s, dt, t) {
  const u = obj.userData, R = 0.07, k = s.idx || 0;
  if (u.brk) { poseBotBroken(u, dt); return; }
  const v = u.lastX == null || dt <= 0 ? 0 : (s.x - u.lastX) / dt; u.lastX = s.x;
  const yawT = s.dir > 0 ? 0.9 : -0.9;
  if (u.yaw == null) u.yaw = yawT;
  if (dt > 0) {
    // ばねは 1/240 秒刻みで積分する（重い画面で dt が大きくても暴れない）
    const w = 11 + (k % 3), tT = Math.min(1, Math.abs(v) / 1.1) * 0.16, wt = 11, z = 0.35, n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
    for (let i = 0; i < n; i++) {
      u.yawV += (w * w * (yawT - u.yaw) - 2 * w * u.yawV) * h; u.yaw += Math.max(-0.05, Math.min(0.05, u.yawV * h));
      u.tiltV += (wt * wt * (tT - u.tilt) - 2 * z * wt * u.tiltV) * h; u.tilt += u.tiltV * h;
    }
    for (const wh of u.wheels) wh.rotation.x += v * Math.sin(u.yaw) * dt / R;   // 体の前（+z）方向の速さで転がす
  }
  obj.rotation.y = u.yaw;
  const moving = Math.abs(v) > 0.05, f = 9 * TEMPO.bot * (1 + 0.07 * (k % 3));   // 小さい体ほど揺れが速い（TEMPO）
  u.body.rotation.x = u.tilt;
  u.body.position.y = moving ? Math.abs(Math.sin(t * f + k * 1.3)) * 0.04 : Math.max(0, Math.sin(t * 2.2 * TEMPO.bot + k)) * 0.01;   // 止まっている間の揺れも主人公の呼吸の基準 × TEMPO
  // 止まっている間は目できょろきょろ・アンテナが震える
  // 気づき（s.watch）: 主人公（か近くのロボ）の方へ目を寄せる。主人公に気づいた瞬間は 0.35 秒、小さく跳ねてアンテナがぴんと立つ
  const aware = !!(s.watch && s.watch.hero); if (aware && !u.aware) u.alertT = 0.35; u.aware = aware; u.alertT = Math.max(0, (u.alertT || 0) - dt);
  const al = u.alertT > 0 ? Math.sin(Math.PI * (1 - u.alertT / 0.35)) : 0;
  const ex = s.watch ? Math.max(-0.07, Math.min(0.07, s.watch.dx * Math.cos(u.yaw + (u.hy || 0)) * 0.08)) : moving ? 0 : Math.sin(t * (5 + k) + k) * 0.06;
  u.eX = u.eX == null ? ex : u.eX + (ex - u.eX) * Math.min(1, dt * 14); u.e.position.x = u.eX; u.watchX = s.watch ? s.watch.dx : null;
  u.body.position.y += 0.06 * al;
  u.ant.rotation.z = al > 0 ? Math.sin(t * 40) * 0.03 * (1 - al) : moving ? Math.sin(t * 7 + k) * 0.06 : Math.sin(t * 22 + k) * 0.12;
  u.tip.position.x = -Math.sin(u.ant.rotation.z) * 0.1; u.tip.position.y = 0.42 - (1 - Math.cos(u.ant.rotation.z)) * 0.1;
  // 砲塔（上の半球）: 気づいた相手の方へ回る（台から ±2.4 rad まで。後ろの相手にも振り向く）。止まっている間はゆっくり見回し、走る間は前を向く。ばね ω=10・減衰比 0.7
  if (u.head && dt > 0) {
    let hT = moving ? 0 : Math.sin(t * 0.9 + k) * 0.5;
    if (s.watch) hT = Math.max(-2.4, Math.min(2.4, (s.watch.dx > 0 ? Math.PI / 2 - 0.35 : -(Math.PI / 2 - 0.35)) - u.yaw));
    const w = 10, z = 0.7, n = Math.max(1, Math.ceil(dt * 240)), hh = dt / n;
    for (let i = 0; i < n; i++) { u.hyV += (w * w * (hT - u.hy) - 2 * z * w * u.hyV) * hh; u.hy += u.hyV * hh; }
    u.head.rotation.y = u.hy;
  }
  return { v, yaw: u.yaw, tilt: u.tilt };
}
