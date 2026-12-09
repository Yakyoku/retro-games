// 2D 版の人物描画（v2）。座標は y 上向きのワールド座標（m）。
// 改善: 暗所でも読める輪郭線（2 パス描画）／2 段のトゥーン陰影とリムライト／太さの変わる手足／肩と胸の形のある胴／
// かかと・靴底のある靴／親指つきの手袋／スライド・用心金のある拳銃／正しい向きのヘルメット（つば・耳当て・回り込むバイザー・あご紐）／
// 主人公の襟・ラペル・ボタン・二股の裾・髪のハイライト・目と口・まばたき／敵 3 型の体格・肩章・腕章・防弾ベスト・ポーチ・無線機。
import { SKEL } from '../../shared/art/pose.js';

const OUT = '#07090f';
const OW = 0.036; // 輪郭線の太さ（m）

function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const f = (v) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

export function drawPerson(c, x, y, faceV, A, look, o = {}) {
  const P = A.pose;
  const kx = Math.max(0.22, Math.abs(faceV)), sx = Math.sign(faceV || 1) * kx;
  c.save();
  c.translate(x, y);
  c.scale(sx * (o.scale || 1), o.scale || 1);
  const guard = look.kind === 'guard';
  const bulk = look.vest ? 1.2 : look.captain ? 1.14 : guard ? 1.05 : 1; // 体格
  // 振り向きの途中（kx < 1）は斜め向き: 手足の太さは画面上で変えず、胴は正面の幅へ広げ、手前と奥の手足を左右へ離す
  const Pd = kx < 0.999 ? spreadPose(P, 0.09 * (1 - kx) / kx) : P;
  const oo = kx < 0.999 ? { ...o, kx } : o;
  for (const pass of ['out', 'base']) figure(c, Pd, A, look, pass, bulk, guard, oo);
  c.restore();
}

// 手前（0）の手足を前へ d、奥（1）を後ろへ d ずらす（体の座標。斜め向きのとき左右に離れて見える）
function spreadPose(P, d) {
  const mv = (q, k) => [q[0] + k, q[1]];
  return { ...P, legs: P.legs.map((L, i) => { const k = i ? -d : d; return { ...L, hip: mv(L.hip, k), knee: mv(L.knee, k), ankle: mv(L.ankle, k), toe: mv(L.toe, k), heel: mv(L.heel, k) }; }),
    arms: P.arms.map((a, i) => { const k = i ? -d : d; return { ...a, shoulder: mv(a.shoulder, k), elbow: mv(a.elbow, k), hand: mv(a.hand, k) }; }) };
}

function figure(c, P, A, look, pass, bulk, guard, o) {
  const OL = pass === 'out';
  const kx = o.kx || 1; // 横の縮み（振り向きの途中）。太さ・丸は画面上で同じに保つ
  const fillOf = (col) => (OL ? OUT : col);
  // 太さの変わる部位（端は丸）
  const taper = (a, b, wa, wb, col, hi) => {
    if (OL) { wa += OW; wb += OW; }
    const dx = b[0] - a[0], dy = b[1] - a[1]; const L = Math.hypot(dx * kx, dy) || 1e-4;
    let nx = -dy / L / kx, ny = dx * kx / L; // 画面上で直角・同じ太さになる向き（kx=1 なら従来どおり）
    if (nx < 0) { nx = -nx; ny = -ny; } // n は前（+x）側
    c.fillStyle = fillOf(col);
    c.beginPath();
    c.moveTo(a[0] + nx * wa / 2, a[1] + ny * wa / 2); c.lineTo(b[0] + nx * wb / 2, b[1] + ny * wb / 2);
    c.lineTo(b[0] - nx * wb / 2, b[1] - ny * wb / 2); c.lineTo(a[0] - nx * wa / 2, a[1] - ny * wa / 2); c.closePath(); c.fill();
    c.beginPath(); c.ellipse(a[0], a[1], wa / 2 / kx, wa / 2, 0, 0, 7); c.fill();
    c.beginPath(); c.ellipse(b[0], b[1], wb / 2 / kx, wb / 2, 0, 0, 7); c.fill();
    if (!OL && hi) { // 前側の明るい帯（光は前上から）
      c.fillStyle = hi;
      c.beginPath();
      c.moveTo(a[0] + nx * wa * 0.42, a[1] + ny * wa * 0.42); c.lineTo(b[0] + nx * wb * 0.42, b[1] + ny * wb * 0.42);
      c.lineTo(b[0] + nx * wb * 0.12, b[1] + ny * wb * 0.12); c.lineTo(a[0] + nx * wa * 0.12, a[1] + ny * wa * 0.12); c.closePath(); c.fill();
    }
  };
  const poly = (pts, col) => {
    c.fillStyle = fillOf(col); c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); c.fill();
    if (OL) { c.strokeStyle = OUT; c.lineWidth = OW; c.lineJoin = 'round'; c.stroke(); }
  };
  const circle = (p, r, col) => { const rr = r + (OL ? OW / 2 : 0); c.fillStyle = fillOf(col); c.beginPath(); c.ellipse(p[0], p[1], rr / kx, rr, 0, 0, 7); c.fill(); };

  const legDraw = (L, far) => {
    const col = far ? look.pantsDark : look.pants;
    const hi = far ? null : shade(look.pants, 0.16);
    taper(L.hip, L.knee, 0.175 * bulk, 0.125 * bulk, col, hi);
    taper(L.knee, L.ankle, 0.125 * bulk, 0.09, col, hi);
    if (guard) taper([lerp(L.knee[0], L.ankle[0], 0.55), lerp(L.knee[1], L.ankle[1], 0.55)], L.ankle, 0.11, 0.1, far ? shade(look.shoe, 0.05) : shade(look.shoe, 0.15)); // ブーツ
    shoe(L, far);
  };
  const shoe = (L, far) => {
    const a = L.footA; const ca = Math.cos(a), sa = Math.sin(a);
    const O = [L.ankle[0] + sa * SKEL.ankleH, L.ankle[1] - ca * SKEL.ankleH];
    const T = (lx, ly) => [O[0] + lx * ca - ly * sa, O[1] + lx * sa + ly * ca];
    const pts = [T(-0.075, 0.0), T(-0.08, 0.075), T(-0.02, 0.105), T(0.06, 0.085), T(0.17, 0.05), T(0.205, 0.022), T(0.2, 0.0)];
    poly(pts, far ? shade(look.shoe, -0.1) : look.shoe);
    if (!OL) {
      poly([T(-0.075, 0), T(0.2, 0), T(0.2, 0.018), T(-0.075, 0.018)], '#020203'); // 靴底
      c.fillStyle = 'rgba(255,255,255,0.18)'; c.beginPath(); c.ellipse(...T(0.1, 0.06), 0.035, 0.012, a - 0.4, 0, 7); c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 0.007; for (const lx of [0.02, 0.05, 0.08]) { const p0 = T(lx, 0.075), p1 = T(lx + 0.02, 0.09); c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]); c.stroke(); } // 靴ひも
    }
  };
  const armDraw = (Ar, far, withGun) => {
    const col = far ? look.coatDark : look.coat;
    taper(Ar.shoulder, Ar.elbow, 0.125 * bulk, 0.1, col, far ? null : shade(look.coat, 0.14));
    taper(Ar.elbow, Ar.hand, 0.1, 0.082, col, far ? null : shade(look.coat, 0.12));
    if (withGun) gun(Ar.hand, Ar.gunA);
    hand(Ar, far, withGun ? 'grip' : Ar.hand_ || 'relax');
    if (!far && look.band && !OL) { // 腕章
      const m = [lerp(Ar.shoulder[0], Ar.elbow[0], 0.45), lerp(Ar.shoulder[1], Ar.elbow[1], 0.45)];
      const m2 = [lerp(Ar.shoulder[0], Ar.elbow[0], 0.56), lerp(Ar.shoulder[1], Ar.elbow[1], 0.56)];
      const dx = m2[0] - m[0], dy = m2[1] - m[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L * 0.067, ny = dx / L * 0.067;
      poly([[m[0] + nx, m[1] + ny], [m2[0] + nx, m2[1] + ny], [m2[0] - nx, m2[1] - ny], [m[0] - nx, m[1] - ny]], look.band);
    }
  };
  // 手（手袋）: 銃を握る・構えで添える・指さす・開く・軽く握る
  const hand = (Ar, far, mode) => {
    const g0 = look.glove || look.skin, g = far ? shade(g0, -0.15) : g0, gl = shade(g, -0.28);
    const h = Ar.hand;
    const fa = Math.atan2(h[1] - Ar.elbow[1], h[0] - Ar.elbow[0]); // 前腕の向き
    const at = (ang, d, base = h) => [base[0] + Math.cos(ang) * d, base[1] + Math.sin(ang) * d];
    const seam = (p0, p1) => { if (OL) return; c.strokeStyle = gl; c.lineWidth = 0.008; c.lineCap = 'round'; c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]); c.stroke(); };
    if (mode === 'grip') { // 銃把を 3 本の指で包み、人さし指は引き金の上でまっすぐ（用心金の外）、親指は奥側
      const ga = Ar.gunA, G = (lx, ly) => [h[0] + lx * Math.cos(ga) - ly * Math.sin(ga), h[1] + lx * Math.sin(ga) + ly * Math.cos(ga)];
      taper(G(-0.06, -0.015), G(-0.07, -0.075), 0.085, 0.075, g, null);       // 手の甲（銃把の横）
      for (let i = 0; i < 3; i++) taper(G(-0.045, -0.035 - i * 0.026), G(-0.008 - i * 0.004, -0.04 - i * 0.026), 0.026, 0.022, shade(g, 0.04 * (i % 2)), null); // 中指・薬指・小指
      taper(G(-0.03, -0.002), G(0.07, 0.006), 0.024, 0.019, g, null);         // 人さし指（フレームに沿う）
      seam(G(-0.04, -0.024), G(-0.005, -0.027)); seam(G(-0.04, -0.05), G(-0.008, -0.053));
      return;
    }
    if (mode === 'support') { // 構えた手の下に添えて包む
      circle(h, 0.045, g);
      for (let i = 0; i < 3; i++) taper(at(fa + 0.9, 0.02 + i * 0.012), at(fa + 0.25, 0.06 + i * 0.006), 0.022, 0.018, g, null);
      return;
    }
    if (mode === 'point') { // 人さし指でまっすぐ指す。ほかの指は握る
      circle(h, 0.042, g);
      taper(at(fa, 0.02), at(fa, 0.105), 0.024, 0.017, g, null);
      circle(at(fa + 1.2, 0.035), 0.017, g); // 親指
      seam(at(fa - 1.2, 0.03), at(fa - 0.4, 0.035));
      return;
    }
    if (mode === 'open') { // 手のひらを開いて押す
      taper(at(fa, -0.005), at(fa, 0.04), 0.07, 0.065, g, null);
      for (let i = 0; i < 4; i++) { const off = (i - 1.5) * 0.016; const b = [h[0] - Math.sin(fa) * off, h[1] + Math.cos(fa) * off]; taper(at(fa, 0.05, b), at(fa, 0.095 - Math.abs(i - 1.2) * 0.008, b), 0.017, 0.014, g, null); }
      circle(at(fa + 1.1, 0.04), 0.017, g);
      return;
    }
    // 軽く握った手（指を少し曲げ、親指を添える）
    circle(h, 0.047, g);
    taper(at(fa, 0.02), at(fa + 0.9, 0.06), 0.03, 0.022, g, null);
    circle(at(fa + 1.4, 0.04), 0.02, g);
    seam(at(fa - 0.6, 0.035), at(fa + 0.5, 0.04));
  };
  const gun = (h, ga) => {
    c.save(); c.translate(h[0], h[1]); c.rotate(ga);
    const g = look.gun, gd = look.gunDark;
    poly([[-0.035, -0.01], [0.0, -0.012], [-0.03, -0.12], [-0.075, -0.115]], gd);          // グリップ
    poly([[-0.05, 0.0], [0.19, 0.0], [0.19, 0.03], [-0.05, 0.03]], gd);                       // フレーム
    poly([[-0.06, 0.028], [0.215, 0.028], [0.215, 0.07], [-0.05, 0.072]], g);                 // スライド
    if (!OL) {
      c.fillStyle = shade(g, 0.35); c.fillRect(-0.04, 0.058, 0.24, 0.01);
      c.strokeStyle = gd; c.lineWidth = 0.012; c.beginPath(); c.arc(0.035, -0.005, 0.03, Math.PI, 2 * Math.PI); c.stroke(); // 用心金
      c.fillStyle = '#000'; c.fillRect(0.205, 0.04, 0.012, 0.018);
    }
    c.restore();
  };

  const lean = P.lean;
  const ux = Math.sin(lean), uy = Math.cos(lean); const fx = Math.cos(lean), fy = -Math.sin(lean);
  const H = P.hip;
  const kT = kx < 1 ? (1.26 - 0.26 * kx) / kx : 1; // 胴は正面の幅（横向きの 1.26 倍）へ
  const T = (f, u) => [H[0] + fx * f * bulk * kT + ux * u, H[1] + fy * f * bulk + uy * u];
  const hem = A.hem || 0;

  // 奥の腕・奥の脚・手前の脚
  armDraw(P.arms[1], true, false);
  legDraw(P.legs[1], true);
  legDraw(P.legs[0], false);

  // 胴（上着）。主人公はロングコートで裾が揺れ、二股に割れる
  const longCoat = look.kind === 'agent';
  const hemY = longCoat ? -0.36 : -0.07;
  const body = [T(-0.12, 0.43), T(-0.085, 0.5), T(-0.03, 0.525), T(0.05, 0.515), T(0.13, 0.43), T(0.15, 0.32), T(0.115, 0.15), T(0.125, 0.0),
    T(0.15 + (longCoat ? 0.03 : 0), hemY), T(0.0, hemY - 0.01), T(-0.17 + hem * (longCoat ? 0.6 : 0.1), hemY + (longCoat ? 0.02 : 0)), T(-0.13, 0.0), T(-0.11, 0.18), T(-0.135, 0.34)];
  if (OL) poly(body, OUT);
  else {
    const gr = c.createLinearGradient(T(-0.15, 0.25)[0], T(-0.15, 0.25)[1], T(0.15, 0.25)[0], T(0.15, 0.25)[1]);
    gr.addColorStop(0, look.coatDark); gr.addColorStop(0.42, look.coat); gr.addColorStop(0.82, look.coat); gr.addColorStop(1, look.coatLight);
    c.fillStyle = gr; c.beginPath(); c.moveTo(body[0][0], body[0][1]); for (const q of body) c.lineTo(q[0], q[1]); c.closePath(); c.fill();
    // リムライト（背中側の縁に夜の青い光）
    c.strokeStyle = 'rgba(150,200,255,0.45)'; c.lineWidth = 0.014; c.beginPath();
    for (const [i, q] of [T(-0.085, 0.5), T(-0.12, 0.43), T(-0.135, 0.34), T(-0.11, 0.18)].entries()) i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); c.stroke();
    if (longCoat) {
      // 襟とラペル、ボタン、裾の割れ目
      poly([T(0.0, 0.52), T(0.12, 0.5), T(0.1, 0.32), T(0.03, 0.34)], '#e9edf2');           // ワイシャツ
      poly([T(0.06, 0.5), T(0.085, 0.5), T(0.09, 0.36), T(0.07, 0.33), T(0.055, 0.36)], '#1a2238'); // ネクタイ
      poly([T(0.04, 0.52), T(0.13, 0.42), T(0.11, 0.3), T(0.12, 0.46)], look.coatLight);
      poly([T(-0.05, 0.525), T(0.03, 0.56), T(0.06, 0.515)], look.coatDark);
      c.fillStyle = '#c9b48a'; for (const u of [0.24, 0.12]) { const q = T(0.1, u); c.beginPath(); c.arc(q[0], q[1], 0.013, 0, 7); c.fill(); }
      c.strokeStyle = look.coatDark; c.lineWidth = 0.014; c.beginPath(); const s0 = T(-0.01, -0.05), s1 = T(-0.02 + hem * 0.3, hemY); c.moveTo(s0[0], s0[1]); c.lineTo(s1[0], s1[1]); c.stroke();
    } else {
      // 制服: 胸ポケット・無線機・肩章
      poly([T(0.03, 0.34), T(0.11, 0.34), T(0.11, 0.26), T(0.03, 0.26)], shade(look.coat, -0.12));
      poly([T(-0.02, 0.42), T(0.04, 0.42), T(0.04, 0.32), T(-0.02, 0.32)], '#1b1d22');
      c.fillStyle = '#d9b23a'; const em = T(0.08, 0.4); c.beginPath(); c.moveTo(em[0], em[1] + 0.03); c.lineTo(em[0] + 0.025, em[1]); c.lineTo(em[0], em[1] - 0.03); c.lineTo(em[0] - 0.025, em[1]); c.fill(); // 胸章
      c.fillStyle = '#ff5a3c'; const q = T(0.01, 0.405); c.fillRect(q[0], q[1], 0.012, 0.012);
    }
    if (look.vest) {
      poly([T(-0.12, 0.42), T(0.1, 0.44), T(0.14, 0.3), T(0.12, 0.08), T(-0.12, 0.06)], look.vest);
      poly([T(-0.06, 0.36), T(0.08, 0.37), T(0.09, 0.27), T(-0.06, 0.26)], look.vestDark);
      c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 0.01; c.beginPath(); const a1 = T(-0.1, 0.2), a2 = T(0.12, 0.2); c.moveTo(a1[0], a1[1]); c.lineTo(a2[0], a2[1]); c.stroke();
    }
    // ベルト・バックル・ポーチ
    const b0 = T(-0.13, 0.05), b1 = T(0.13, 0.05);
    c.strokeStyle = '#121318'; c.lineWidth = 0.05; c.beginPath(); c.moveTo(b0[0], b0[1]); c.lineTo(b1[0], b1[1]); c.stroke();
    c.fillStyle = longCoat ? '#c9b48a' : '#8a8f99'; const bk = T(0.1, 0.05); c.fillRect(bk[0] - 0.02, bk[1] - 0.02, 0.04, 0.04);
    if (guard) poly([T(-0.12, 0.08), T(-0.04, 0.08), T(-0.04, -0.03), T(-0.12, -0.03)], '#22252c');
  }
  if (guard && !OL) { // 肩章（手前の肩）
    const s = P.arms[0].shoulder;
    c.fillStyle = look.vest ? look.vestDark : shade(look.coat, -0.25);
    c.beginPath(); c.ellipse(s[0], s[1] + 0.02, 0.09 * bulk, 0.05, -lean, 0, 7); c.fill();
  }

  // 首・頭
  taper(P.shoulder, P.neck, 0.1, 0.09, look.skinDark);
  if (look.scarf && o.scarf && !OL) {
    // マフラー（首元の結び目は胴の上）
    c.fillStyle = look.scarf; c.beginPath(); c.ellipse(P.neck[0] + 0.01, P.neck[1] - 0.03, 0.105, 0.065, -lean, 0, 7); c.fill();
    c.fillStyle = look.scarfDark; c.beginPath(); c.ellipse(P.neck[0] + 0.06, P.neck[1] - 0.06, 0.04, 0.05, -lean, 0, 7); c.fill();
  }
  head(c, P, A, look, OL, poly, circle, guard, o);

  // 手前の腕と銃（いちばん手前）
  armDraw(P.arms[0], false, true);
}

function head(c, P, A, look, OL, poly, circle, guard, o) {
  const r = SKEL.headR;
  c.save();
  c.translate(P.head[0], P.head[1]);
  if (o.kx) c.scale(Math.max(o.kx, 0.7) / o.kx, 1); // 頭は振り向きの途中でも 7 割の幅を保つ
  // 肩越しの振り返り: 頭だけを横に縮めて裏返す（6 割より細くはしない）。裏返っている間は瞳も頭の前へ
  const gl = A.glance || 0;
  if (gl > 0.001) {
    const cs = Math.cos(Math.PI * gl); c.translate(-0.02 * Math.sin(Math.PI * Math.min(1, gl)), 0); c.scale((cs >= 0 ? 1 : -1) * Math.max(0.62, Math.abs(cs)), 1);
    if (cs < 0 && A.pupil) A = { ...A, pupil: { x: Math.abs(A.pupil.x), y: A.pupil.y } };
  }
  c.rotate(-(P.lean + P.headTilt) * 0.55);
  // 頭とあご
  poly([[-0.1, 0.07], [-0.02, 0.125], [0.08, 0.1], [0.12, 0.03], [0.125, -0.03], [0.1, -0.08], [0.05, -0.115], [-0.02, -0.11], [-0.09, -0.06], [-0.115, 0.0]], look.skin);
  if (!OL) {
    c.fillStyle = look.skinDark; c.beginPath(); c.moveTo(-0.115, 0); c.lineTo(-0.09, -0.06); c.lineTo(-0.02, -0.11); c.lineTo(-0.03, -0.02); c.closePath(); c.fill(); // 影
    c.beginPath(); c.ellipse(-0.035, -0.005, 0.022, 0.032, 0, 0, 7); c.fill(); // 耳
  }
  if (look.kind === 'agent') {
    // 横分けの髪（上と後ろ）とハイライト、もみあげ
    poly([[-0.125, -0.02], [-0.12, 0.08], [-0.06, 0.135], [0.03, 0.145], [0.1, 0.115], [0.13, 0.07], [0.09, 0.075], [0.05, 0.095], [-0.01, 0.07], [-0.05, 0.03], [-0.07, -0.04], [-0.1, -0.06]], look.hair);
    if (!OL) {
      c.strokeStyle = 'rgba(160,170,200,0.45)'; c.lineWidth = 0.012; c.beginPath(); c.moveTo(-0.07, 0.12); c.quadraticCurveTo(0.0, 0.14, 0.07, 0.115); c.stroke();
      face(c, A, look, 0.07, o.expr);
    }
  } else if (look.band) {
    // 腕章の班長: ヘルメットではなく制帽（高い天井・前のつば・金の帽章）と、細い色眼鏡。顔が見える＝ほかの隊員と一目で違う
    if (!OL) { c.fillStyle = look.skinDark; c.beginPath(); c.ellipse(-0.035, -0.005, 0.022, 0.032, 0, 0, 7); c.fill(); }
    poly([[-0.135, 0.035], [-0.17, 0.165], [-0.12, 0.2], [0.12, 0.215], [0.165, 0.175], [0.125, 0.04]], shade(look.coat, -0.35)); // 天井
    poly([[-0.13, 0.03], [0.125, 0.04], [0.13, 0.085], [-0.135, 0.075]], '#15161a'); // 鉢巻
    poly([[0.06, 0.045], [0.215, 0.02], [0.205, 0.0], [0.06, 0.02]], '#0e0f12'); // つば
    if (!OL) {
      c.fillStyle = look.band; c.beginPath(); c.moveTo(0.06, 0.16); c.lineTo(0.085, 0.13); c.lineTo(0.06, 0.1); c.lineTo(0.035, 0.13); c.fill(); // 帽章
      c.strokeStyle = look.band; c.lineWidth = 0.01; c.beginPath(); c.moveTo(-0.12, 0.085); c.lineTo(0.12, 0.09); c.stroke();
      const glow = o.windup || 0;
      poly([[0.035, 0.0], [0.13, 0.004], [0.128, -0.025], [0.04, -0.03]], glow ? `rgb(255,${Math.round(200 - glow * 140)},80)` : '#1c2a33'); // 色眼鏡
      c.fillStyle = 'rgba(255,255,255,0.4)'; c.fillRect(0.06, -0.006, 0.04, 0.006);
      c.fillStyle = look.skin; c.beginPath(); c.moveTo(0.118, -0.03); c.lineTo(0.14, -0.05); c.lineTo(0.116, -0.055); c.fill(); // 鼻
      c.strokeStyle = '#3a2a24'; c.lineWidth = 0.012; c.beginPath(); c.moveTo(0.06, -0.075); c.lineTo(0.11, -0.072); c.stroke(); // 口ひげ
    }
  } else if (look.vest) {
    // 重装隊員: 大きく角ばったヘルメットと、あごまで覆う透明な面体。後頭部の首当て
    poly([[-0.17, -0.05], [-0.175, 0.1], [-0.11, 0.195], [0.05, 0.205], [0.15, 0.15], [0.175, 0.06], [0.17, -0.02], [0.08, 0.0], [-0.07, 0.0], [-0.08, -0.06]], look.helmet);
    poly([[-0.19, -0.02], [-0.19, -0.1], [-0.08, -0.1], [-0.08, -0.03]], look.helmetDark); // 首当て
    if (!OL) {
      c.fillStyle = 'rgba(255,255,255,0.22)'; c.beginPath(); c.ellipse(0.0, 0.16, 0.08, 0.022, -0.15, 0, 7); c.fill();
      c.strokeStyle = '#ff9b3a'; c.lineWidth = 0.024; c.beginPath(); c.moveTo(-0.15, 0.1); c.lineTo(0.15, 0.13); c.stroke(); // 型ごとの線
      const glow = o.windup || 0;
      const vcol = glow ? `rgba(255,${Math.round(200 - glow * 140)},90,0.85)` : 'rgba(255,217,160,0.55)';
      poly([[0.03, 0.06], [0.185, 0.05], [0.2, -0.06], [0.16, -0.12], [0.06, -0.12]], vcol); // 面体
      c.strokeStyle = look.helmetDark; c.lineWidth = 0.012; c.beginPath(); c.moveTo(0.03, 0.06); c.lineTo(0.185, 0.05); c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(0.11, 0.02, 0.05, 0.008);
      if (glow) { c.fillStyle = `rgba(255,110,60,${glow * 0.35})`; c.beginPath(); c.arc(0.11, -0.02, 0.18, 0, 7); c.fill(); }
    }
  } else {
    // ヘルメット（頭の上にかぶる）・つば・耳当て・回り込むバイザー・あご紐
    const dome = []; for (let i = 0; i <= 12; i++) { const th = Math.PI * i / 12; dome.push([0.0 + Math.cos(th) * 0.145, 0.03 + Math.sin(th) * 0.13]); }
    dome.push([-0.15, -0.035], [-0.09, -0.04], [-0.07, 0.02]);
    if (!OL) { c.strokeStyle = '#2a2d33'; c.lineWidth = 0.008; c.beginPath(); c.moveTo(-0.04, -0.03); c.lineTo(-0.02, -0.11); c.lineTo(0.06, -0.115); c.stroke(); } // あご紐
    poly(dome, look.helmet);
    poly([[0.1, 0.035], [0.185, 0.015], [0.18, 0.0], [0.1, 0.012]], look.helmetDark); // つば
    if (!OL) {
      c.fillStyle = 'rgba(255,255,255,0.28)'; c.beginPath(); c.ellipse(0.03, 0.12, 0.06, 0.02, -0.25, 0, 7); c.fill();
      c.strokeStyle = look.band || (look.vest ? '#ff9b3a' : '#e8edf2'); c.lineWidth = 0.022; c.beginPath(); c.arc(0, 0.03, 0.128, Math.PI * 0.25, Math.PI * 0.75); c.stroke(); // 型ごとの線
      c.fillStyle = look.helmetDark; c.fillRect(-0.04, 0.03, 0.012, 0.11);
      const glow = o.windup || 0;
      const vcol = glow ? `rgb(255,${Math.round(225 - glow * 165)},${Math.round(160 - glow * 130)})` : look.visor;
      poly([[0.0, 0.01], [0.128, 0.012], [0.124, -0.035], [0.0, -0.03]], vcol);
      c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(0.05, -0.002, 0.06, 0.008);
      if (glow) { c.fillStyle = `rgba(255,110,60,${glow * 0.35})`; c.beginPath(); c.arc(0.09, -0.01, 0.16, 0, 7); c.fill(); }
      c.strokeStyle = look.skinDark; c.lineWidth = 0.008; c.beginPath(); c.moveTo(0.055, -0.08); c.lineTo(0.09, -0.078); c.stroke(); // 口
    }
  }
  c.restore();
}

// 表情の形（数値）。表情は重みで混ぜる（0.2 秒かけて切り替える）
const EXPR = {
  normal:   { eyeO: 1,   eyeW: 0.017, eyeH: 0.012, pupil: 0.0085, browL: 0.04,  browR: 0.045, arch: 0,     mW: 0.03,  mOpen: 0,     mCurve: 0,      mZig: 0 },
  surprise: { eyeO: 1.5, eyeW: 0.021, eyeH: 0.018, pupil: 0.006,  browL: 0.055, browR: 0.06,  arch: 0.012, mW: 0.022, mOpen: 0.028, mCurve: 0,      mZig: 0 },
  hurt:     { eyeO: 0,   eyeW: 0.017, eyeH: 0.012, pupil: 0.0085, browL: 0.03,  browR: 0.048, arch: 0,     mW: 0.032, mOpen: 0,     mCurve: -0.004, mZig: 1 },
  smile:    { eyeO: 0,   eyeW: 0.017, eyeH: 0.012, pupil: 0.0085, browL: 0.045, browR: 0.048, arch: 0,     mW: 0.04,  mOpen: 0,     mCurve: 0.018,  mZig: 0 },
};
function face(c, A, look, ex, expr = 'normal') {
  // 目（まばたき）・眉・鼻・口。表情: surprise（目を見開き眉が上がり口が「o」）・hurt（ぎゅっと閉じた目と下がり眉）・smile（にっこり目と口角）
  // expr: 表情名、重み { normal, surprise, ... }、または { upper: 重み（目・眉）, mouth: 重み（口） }
  const E = typeof expr === 'string' ? { [expr]: 1 } : expr;
  const WU = E.upper || E, WM = E.mouth || E;
  const mix = (W, key) => { let tot = 0, v = 0; for (const k in W) if (EXPR[k]) { tot += W[k]; v += EXPR[k][key] * W[k]; } return v / (tot || 1); };
  const q = {}; for (const key in EXPR.normal) q[key] = mix(key[0] === 'm' ? WM : WU, key);
  const totU = Object.keys(WU).reduce((m, k) => m + (EXPR[k] ? WU[k] : 0), 0) || 1;
  const wHurt = (WU.hurt || 0) / totU, wSmile = (WU.smile || 0) / totU;
  // 目: 開き具合（まばたきで閉じる）。閉じた目は、笑いなら上に弧、痛みなら「く」の字
  const open = A.blink ? 0 : Math.min(1, q.eyeO);
  if (open > 0.05) {
    const h = q.eyeH * open;
    c.fillStyle = '#f6f2ea'; c.beginPath(); c.ellipse(ex + 0.004, 0.012 + (q.eyeH - 0.012) * 0.2, q.eyeW, h, 0, 0, 7); c.fill();
    const pu = A.pupil || { x: 1, y: 0 }; // 瞳は注目先の方へ（前後・上下）
    if (h > 0.005) { c.fillStyle = '#1a1210'; c.beginPath(); c.arc(ex + 0.004 + q.eyeW * 0.42 * clamp(pu.x, -1, 1), 0.011 + h * 0.45 * clamp(pu.y, -1, 1), Math.min(q.pupil, h * 0.9), 0, 7); c.fill(); }
  }
  if (open < 0.95) {
    c.save(); c.globalAlpha *= 1 - open; c.strokeStyle = '#2a1a14'; c.lineWidth = 0.009; c.lineJoin = 'round'; c.beginPath();
    const up = wSmile * 0.018, chev = wHurt;
    c.moveTo(ex - 0.014, 0.012 - up * 0.2 + chev * 0.01); c.quadraticCurveTo(ex + 0.002 + chev * 0.03, 0.012 + up - chev * 0.002, ex + 0.018 - chev * 0.03, 0.012 - up * 0.2 - chev * 0.012);
    c.stroke(); c.restore();
  }
  // 眉
  c.strokeStyle = look.hair; c.lineWidth = 0.011; c.beginPath(); c.moveTo(ex - 0.02, q.browL); c.quadraticCurveTo(ex + 0.002, (q.browL + q.browR) / 2 + q.arch, ex + 0.025, q.browR); c.stroke();
  // 鼻
  c.fillStyle = look.skin; c.beginPath(); c.moveTo(0.118, 0.0); c.lineTo(0.138, -0.03); c.lineTo(0.116, -0.035); c.fill();
  // 口: 開き（驚きの「o」）、口角（笑いで上がる）、痛みでゆがむ
  const my = -0.067, mx = 0.09;
  if (q.mOpen > 0.002) { c.fillStyle = '#3a1a14'; c.beginPath(); c.ellipse(mx + 0.003, my - 0.003, Math.max(0.004, q.mW * 0.5), q.mOpen * 0.5, 0, 0, 7); c.fill(); }
  const lineA = 1 - Math.min(1, q.mOpen / 0.02);
  if (lineA > 0.02) {
    c.save(); c.globalAlpha *= lineA; c.strokeStyle = look.skinDark; c.lineWidth = 0.0075; c.beginPath();
    const x0 = mx - q.mW / 2, x1 = mx + q.mW / 2, z = q.mZig * 0.006;
    c.moveTo(x0, my + q.mCurve * 0.4); c.quadraticCurveTo(mx - q.mW * 0.25, my - q.mCurve * 0.6 + z, mx, my - q.mCurve * 0.6 - z); c.quadraticCurveTo(mx + q.mW * 0.25, my - q.mCurve * 0.6 + z, x1, my + q.mCurve * 0.4);
    c.stroke(); c.restore();
  }
}

function lerp(a, b, k) { return a + (b - a) * k; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
