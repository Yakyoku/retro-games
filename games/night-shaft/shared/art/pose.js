// 人物の姿勢（2D 版と VR 版で共通）。右向き（+x）の横から見た平面での関節位置を返す。原点は足元の中心、単位 m、y は上向き。
// 改善（v2）: 脚の比率を見直して立ち姿で膝が伸びる／歩き↔走りの連続ブレンド／接地・沈み込み・通過・伸び上がり／
// かかと接地とつま先の蹴り出し／走りの滞空と後ろ脚の蹴り上げ／肩と腰の逆ひねり／腕振りの遅れ／ローレディ／両手の構え（腕の IK）／
// 反動／片膝立ちの射撃（銃の高さ＝当たり判定の高さ）／構えを上げていく予兆／ジャンプの上昇・頂点・下降／溜めてから伸ばす飛び蹴り／
// 着地の沈み込み／のけぞり／膝が崩れて倒れ、床に横たわる死亡／呼吸と重心移動／まばたき／ドアの取っ手・エスカレーターの段。
import { FLOOR_H, ESC_STEPS, CAR_W, W, level } from '../core/const.js';

// エスカレーターの段の上面の高さ（u: 下の乗り口 0 → 上 1、ph: 段の位置）。斜面の線からの高さ。乗り口の前後 0.6m は段が平らになる
export function escTread(e, u) {
  const len = Math.hypot(e.xTop - e.xBot, FLOOR_H), N = ESC_STEPS, ph = e.ph || 0;
  const nose = (Math.ceil(u * N - ph - 1e-9) + ph) / N;
  const flat = clamp(Math.min(u, 1 - u) * len / 0.6, 0, 1);
  return flat * FLOOR_H * (nose - u);
}
// 主人公が出入りする扉の開き具合（t: 扉の状態の残り時間 1.1→0）と取っ手の位置（扉の中心から。扉は左へ引き戸で開く）
// 入る（1.1→0.55）: 取っ手をつかむ（〜0.98）→ 引き戸を開ける（〜0.80）→ 奥へ入る（〜0.62）→ 閉まる。出る（0.55→0）: 開く → 出てくる → 閉まる
export function doorOpenAmount(tt) { const o = tt > 0.98 ? 0 : tt > 0.8 ? ease((0.98 - tt) / 0.18) : tt > 0.62 ? 1 : tt > 0.55 ? (tt - 0.55) / 0.07 : tt > 0.3 ? Math.min(1, (0.55 - tt) / 0.12) : Math.min(1, tt / 0.12); return o * 0.92; }
// 奥へ入る深さ（0..1、2D では足元を中心に縮めて消す）
export function doorDepth(tt) { return tt > 0.98 ? 0 : tt > 0.62 ? (0.98 - tt) / 0.36 : tt > 0.3 ? 1 : tt / 0.3; }
// かごが止まった瞬間に小さく沈んで戻る（絵だけ。2cm・0.4 秒で減衰）。乗っている人も同じだけ動かす
export function carDip(c) { if (!c || !c.dip || c.state !== 'stopped') return 0; const t = c.stillT || 0; return t > 0.6 ? 0 : -0.02 * c.dip * Math.sin(t * 25) * Math.exp(-t * 9); }
export function riderDip(o) { return o && o.grounded && o.support && o.support.kind === 'car' ? carDip(o.support.car) : 0; }
export const DOOR_KNOB = { x: 0.38, y: 1.075, slide: 1.1 };
// かごの操作盤（左右の壁。かごの中心から ±0.53m、▲ 1.405m・▼ 1.245m）と、指さしの手首から指先まで
export const CAR_PANEL = { x: 0.53, up: 1.405, down: 1.245 }; export const PRESS_FINGER = 0.075;
export const SKEL = { hip: 0.975, thigh: 0.46, shin: 0.45, ankleH: 0.075, toe: 0.17, heel: 0.06, torso: 0.5, neck: 0.09, headR: 0.12, upper: 0.3, fore: 0.28 };
export const STEP_WALK = 0.72, STEP_RUN = 1.05; // 1 歩の長さ（m）。位相 π で 1 歩
// 型ごとの歩き方: stride 歩幅の倍率、bob 上下動の倍率、lean 前傾の加算、swing 腕振りの倍率、lift 足の上がり方の倍率
// 隊員＝標準、班長＝大股で胸を張り腕を大きく振る、重装＝小股でどすどすと沈み、足を低く運ぶ、隊長＝大股でゆったり
export const GAIT = {
  0: { stride: 1, bob: 1, lean: 0, swing: 1, lift: 1 },
  1: { stride: 1.1, bob: 0.5, lean: -0.04, swing: 1.25, lift: 1.1 },
  2: { stride: 0.8, bob: 3, lean: 0.02, swing: 0.6, lift: 0.7, heel: 0.02 }, // heel: かかとが着く瞬間に沈む深さ（m）
  boss: { stride: 1.06, bob: 0.4, lean: -0.05, swing: 0.8, lift: 1 },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => k * k * (3 - 2 * k);
const add = (p, q) => [p[0] + q[0], p[1] + q[1]];
const lp = (p, q, k) => [lerp(p[0], q[0], k), lerp(p[1], q[1], k)];

// 2 関節 IK。bend = +1 で関節が前（膝）、-1 で下側（肘）
function ik2(a, t, L1, L2, bend) {
  let dx = t[0] - a[0], dy = t[1] - a[1];
  let d = Math.hypot(dx, dy) || 1e-4;
  const maxD = L1 + L2 - 1e-4, minD = Math.abs(L1 - L2) + 1e-3;
  const dd = clamp(d, minD, maxD);
  dx *= dd / d; dy *= dd / d;
  const ang = Math.atan2(dy, dx);
  const b = Math.acos(clamp((L1 * L1 + dd * dd - L2 * L2) / (2 * L1 * dd), -1, 1));
  const ja = ang + bend * b;
  return { joint: [a[0] + Math.cos(ja) * L1, a[1] + Math.sin(ja) * L1], end: [a[0] + dx, a[1] + dy], clamped: d > maxD };
}

// 足: 足裏の原点 x0、角度 a（+ でつま先が上）、支点（heel / toe / none）、持ち上げ量
function foot(x0, a, pivot = 'none', lift = 0) {
  const c = Math.cos(a), s = Math.sin(a);
  const R = (lx, ly) => [lx * c - ly * s, lx * s + ly * c];
  const plx = pivot === 'heel' ? -SKEL.heel : pivot === 'toe' ? SKEL.toe : 0;
  const r = R(plx, 0);
  const O = [x0 + plx - r[0], lift - r[1]];
  return { ankle: add(O, R(0, SKEL.ankleH)), toe: add(O, R(SKEL.toe, 0)), heel: add(O, R(-SKEL.heel, 0)), footA: a };
}
function leg(hip, f, explicitKnee) {
  if (explicitKnee) return { hip, knee: explicitKnee, ankle: f.ankle, toe: f.toe, heel: f.heel, footA: f.footA };
  const r = ik2(hip, f.ankle, SKEL.thigh, SKEL.shin, 1);
  const dx = r.end[0] - f.ankle[0], dy = r.end[1] - f.ankle[1]; // 届かない時は足ごと寄せる
  return { hip, knee: r.joint, ankle: r.end, toe: [f.toe[0] + dx, f.toe[1] + dy], heel: [f.heel[0] + dx, f.heel[1] + dy], footA: f.footA };
}
// 腕（FK）: 肩からの角度 a（0 = 真下、+ = 前）と肘の曲げ e
function armFK(sh, a, e) {
  const el = [sh[0] + Math.sin(a) * SKEL.upper, sh[1] - Math.cos(a) * SKEL.upper];
  const fa = a + e;
  return { shoulder: sh, elbow: el, hand: [el[0] + Math.sin(fa) * SKEL.fore, el[1] - Math.cos(fa) * SKEL.fore], gunA: fa - Math.PI / 2 };
}
function armIK(sh, target, gunA) {
  const r = ik2(sh, target, SKEL.upper, SKEL.fore, -1);
  return { shoulder: sh, elbow: r.joint, hand: r.end, gunA };
}

// 歩き・走りの 1 本の脚（u = 0..1 の周期の位置。0 で前に接地）
function gaitFoot(u, run, k = 1, lf = 1) {
  const stance = lerp(0.6, 0.38, run);
  const C = 2 * lerp(STEP_WALK, STEP_RUN, run) * k;
  const P = stance * C; // 体の真下を中心に、前後へ（見た目の歩幅は IK で届く範囲に収める）
  if (u < stance) {
    const s = u / stance;
    const x = P / 2 - P * s;
    if (s < 0.14) return foot(x, lerp(0.28, 0, ease(s / 0.14)) * (1 - run * 0.6), 'heel'); // かかとから接地
    if (s > 0.68) return foot(x, -lerp(0, 0.75, ease((s - 0.68) / 0.32)), 'toe');          // つま先で蹴り出す
    return foot(x, 0, 'none');
  }
  const s = (u - stance) / (1 - stance);
  const x = -P / 2 + P * ease(s);
  const lift = (Math.sin(Math.PI * s) * lerp(0.11, 0.2, run) + run * 0.22 * Math.sin(Math.PI * clamp(s * 1.7, 0, 1)) * (1 - s)) * lf;
  // 振り出しの最初はつま先、終わりはかかとを支点に回す（支えの足の支点と続けて、離れる瞬間・着く瞬間に足が跳ばない）
  const a = lerp(-0.75, 0.22, ease(s)), w = ease(s);
  const mix = (l) => { const fT = foot(x, a, 'toe', l), fH = foot(x, a, 'heel', l); return { ankle: lerpPose(fT.ankle, fH.ankle, w), toe: lerpPose(fT.toe, fH.toe, w), heel: lerpPose(fT.heel, fH.heel, w), footA: a }; };
  const f = mix(lift);
  const clear = 0.02 * clamp(s / 0.05, 0, 1) * clamp((1 - s) / 0.03, 0, 1); // 離れた足は床から少し浮かせる（引きずらない）
  const under = Math.min(f.toe[1], f.heel[1]) - clear;
  return under < 0 ? mix(lift - under) : f;
}

// o: { phase, run, t, aimK, gunY, shootT, hitT, airT, vy, kickT, deadT, landT, landImpact, leanAcc, breath, escDir, carry }
// 跳んだ直後に体を下げて描く量（m）は Animator が決め（浮いた最初のフレームは全量、0.08 秒で 0 へ）、補間のあとで全体を下げる。computePose は足をその分だけ上に置く
export function computePose(kind, o = {}) {
  let jumpLag = 0;
  const S = SKEL;
  const t = o.t || 0;
  let hip = [0, S.hip], lean = 0.04, headTilt = 0, twist = 0;
  let feet = [foot(0.11, 0), foot(-0.1, 0)];
  let knees = [null, null];
  let armMode = 'ready'; // ready（ローレディ）| aim（両手で構え）| swing | custom
  let armDefs = null;
  let aimK = clamp(o.aimK || 0, 0, 1);
  let gunY = o.gunY ?? 1.3;
  const breath = Math.sin(t * 2.1);
  const run = clamp(o.run || 0, 0, 1);
  let swing = 0, elbowBend = 0.35;

  if (kind === 'move') {
    const ph = o.phase || 0;
    const u0 = ((ph / (2 * Math.PI)) % 1 + 1) % 1, u1 = (u0 + 0.5) % 1;
    const G = o.gait || GAIT[0];
    feet = [gaitFoot(u0, run, G.stride, G.lift), gaitFoot(u1, run, G.stride, G.lift)];
    const stance = lerp(0.6, 0.38, run);
    const lowAt = lerp(0.08, stance / 2, run);
    const amp = lerp(0.045, 0.13, run) * G.bob; // 上下動: 歩き 4cm 前後・走り 6〜7cm（走りは滞空の中ほどが最高点。歩きは両足が着く瞬間に沈む）
    const bob = (u) => Math.cos(2 * Math.PI * (u - lowAt));
    hip = [0, S.hip - lerp(0.06, 0.065, run) - amp * 0.5 * Math.max(bob(u0), bob(u1)) - amp * 0.25]; // 1 歩ごとに沈む（左右の足の低い瞬間）
    // 支えの足に脚が届かないときは腰を下げる（足を引きずらない＝足すべりなし）。両足で支える瞬間に自然に沈む
    const reach = (S.thigh + S.shin) * 0.997;
    for (const f of feet) { const dx = Math.abs(f.ankle[0]) + 0.025 + 0.03; if (dx < reach) hip[1] = Math.min(hip[1], f.ankle[1] + Math.sqrt(reach * reach - dx * dx)); }
    // 重い足取り: かかとが着く瞬間に 0.025 秒で沈み、0.1 秒で戻る
    if (G.heel && o.heelT != null) hip = [hip[0], hip[1] - G.heel * heelSink(o.heelT)];
    lean = lerp(0.07, 0.2, run) + G.lean;
    twist = -Math.cos(2 * Math.PI * u0) * lerp(0.03, 0.05, run); // 手前の脚が前のとき手前の腰も前、肩は逆へ
    swing = Math.cos(2 * Math.PI * (u0 - 0.06)) * lerp(0.42, 0.75, run) * G.swing; // 奥の腕は手前の脚と一緒に前へ（左右の手足が逆に振れる）
    elbowBend = lerp(0.3, 1.45, run);
    armMode = aimK > 0.5 ? 'aim' : 'swing';
    if (o.brace && aimK <= 0.5) { // 重装の前進: 腰を落として前かがみ、銃を胸の前に高く抱えて盾のように進む
      hip = [hip[0], hip[1] - 0.06]; lean += 0.14; headTilt -= 0.1;
      armMode = 'custom'; armDefs = [{ a: 0.95, e: 1.75 }, { a: 0.85, e: 1.85 }];
    }
  } else if (kind === 'crouch' || kind === 'aimLow' || kind === 'defeat') {
    // 片膝立ち（手前の脚を立て、奥の膝を床につく）
    hip = [-0.03, 0.5];
    feet[0] = foot(0.27, 0);
    const kd = [-0.1, -1]; const kl = Math.hypot(kd[0], kd[1]);
    knees[1] = [hip[0] + kd[0] / kl * S.thigh, hip[1] + kd[1] / kl * S.thigh];
    feet[1] = { ankle: [-0.47, 0.167], toe: [-0.47 + Math.cos(-1.35) * S.toe, 0.167 + Math.sin(-1.35) * S.toe], heel: [-0.5, 0.207], footA: -1.35 }; // つま先がちょうど床（0.1cm 上）
    lean = 0.16 + breath * 0.008;
    armMode = kind === 'aimLow' || aimK > 0.5 ? 'aim' : 'ready';
    if (kind === 'defeat') { // 敗北: 片膝をついてうなだれる。銃は下げた手にぶら下がり、奥の手は膝に
      lean = 0.58 + breath * 0.02; headTilt = 0.85 + Math.sin(t * 0.8) * 0.03; hip = [hip[0] - 0.02, hip[1] - 0.04];
      armMode = 'custom'; armDefs = [{ a: -0.1, e: 0.1 }, { a: 0.3, e: 1.05 }];
    }
  } else if (kind === 'jump') {
    const k = clamp((o.vy || 0) / 5.4, -1, 1);
    const up = clamp(k, 0, 1), down = clamp(-k, 0, 1), apex = 1 - Math.abs(k);
    feet = [
      foot(lerp(0.14, 0.16, apex) - down * 0.02, lerp(0.3, 0.1, down) * (1 - up) + up * 0.15, 'none', lerp(lerp(0.3, 0.4, apex), 0.08, down) + up * 0.12),
      foot(lerp(-0.26, -0.1, apex) + down * 0.02, -0.5 * up, 'none', lerp(lerp(0.12, 0.34, apex), 0.04, down)),
    ];
    hip = [0, S.hip + 0.02 + up * 0.03];
    lean = 0.12 - down * 0.05;
    // 頂点の間: 上昇の速さが 0.8m/s を切ってから下降が 0.8m/s になるまで（約 0.1 秒、強いところは 0.05 秒）膝を胸へ引き寄せ、背を丸めてあごを引く
    const tuck = Math.pow(clamp(1 - Math.abs(o.vy || 0) / 0.8, 0, 1), 1.5);
    if (tuck > 0 && (o.jumpH || 0) > 0.3) {
      const mv = (f, dx, dy) => ({ ...f, ankle: [f.ankle[0] + dx, f.ankle[1] + dy], toe: [f.toe[0] + dx, f.toe[1] + dy], heel: [f.heel[0] + dx, f.heel[1] + dy] });
      feet = [mv(feet[0], 0.03 * tuck, 0.1 * tuck), mv(feet[1], 0.07 * tuck, 0.11 * tuck)];
      hip = [hip[0], hip[1] + 0.02 * tuck]; lean += 0.12 * tuck; headTilt += 0.12 * tuck;
    }
    // 踏み切り（跳んだ直後 0.12 秒）: 脚を伸ばし切り、つま先で床を最後まで蹴ってから引き上げる。反応は遅らせず、絵だけで蹴りを見せる
    const push = (o.vy || 0) > 2 ? 1 - ease(clamp((o.airT ?? 1) / 0.12, 0, 1)) : 0; // 縁から落ちたときは蹴らない
    // 絵だけ 0.03 秒遅らせる: 跳んだ直後の 2 フレームほどは体全体を下げて描き、つま先が床を蹴る瞬間を見せる（当たり判定は動かさない）
    jumpLag = o.jumpLag || 0;
    if (push > 0) {
      const h = -(o.jumpH || 0) + jumpLag;
      feet = lerpPose(feet, [foot(0.06, -1.05, 'toe', h), foot(-0.14, -0.95, 'toe', h)], push);
      hip = [0, lerp(hip[1], S.hip + 0.05, push)];
      lean = lerp(lean, 0.2, push);
    }
    // 着地の手前（踏み切りと同じ高さまで 0.35m を切ったら）: 脚を下へ伸ばして床を迎えにいき、つま先から着く
    // （着いた瞬間につま先がちょうど床の高さ、かかとはまだ上。かかとは着地の後で下りる）
    const jh = o.jumpH || 0;
    if ((o.vy || 0) < 0 && jh > -0.02 && jh < 0.35) {
      const r = ease(clamp((0.35 - jh) / 0.23, 0, 1)); // 床から 0.12m（落ちる速さで 1 コマぶん）で伸ばし切る
      feet = lerpPose(feet, [foot(0.12, -0.55, 'toe', -Math.max(0, jh)), foot(-0.1, -0.45, 'toe', -Math.max(0, jh))], r);
      hip = [hip[0], hip[1] - 0.09 * r]; // 脚だけでは届かないぶん、腰も少し下げて床を迎える
    }
    armDefs = [null, { a: lerp(1.4, 2.2, up) - down * 0.6, e: 0.5 }];
    armMode = aimK > 0.5 ? 'aim' : 'readyAir';
  } else if (kind === 'kick') {
    const kt = o.kickT ?? 0.2;
    const ext = ease(clamp((kt - 0.05) / 0.08, 0, 1));
    feet = [foot(lerp(0.22, 0.72, ext), lerp(0.6, 1.1, ext), 'none', lerp(0.5, 0.66, ext)), foot(-0.1, -0.4, 'none', 0.34)];
    hip = [-0.04, S.hip + 0.06];
    lean = lerp(-0.05, -0.42, ext);
    armMode = 'custom';
    armDefs = [{ a: -0.9 * ext - 0.2, e: 0.4 }, { a: 1.55, e: 1.3 }];
    headTilt = 0.25 * ext;
  } else if (kind === 'door') {
    lean = 0.02; feet = [foot(0.06, 0), foot(-0.06, 0)];
    armMode = 'door';
    if (o.doorOut) { // 出てくる: 一歩踏み出し、奥の手で扉を後ろ手に閉める
      feet = [foot(0.2, 0), foot(-0.16, 0, 'none', 0.04)]; lean = 0.08; headTilt = 0.05;
      if (o.knob) armMode = 'door'; // 取っ手を後ろ手につかんで引き戸を閉める（つかむ・離すは knobW で混ぜる）
      else { armMode = 'custom'; armDefs = [{ a: 0.22, e: 0.72 }, { a: -0.75, e: 0.25 }]; }
    } else { lean = 0.02 + 0.12 * (o.doorIn || 0); feet = [foot(0.06 + 0.12 * (o.doorIn || 0), 0), foot(-0.06, 0)]; } // 入る: ノブを押して前へ
  } else if (kind === 'ride') {
    const up = (o.escDir || 0) > 0;
    // 足は 1 段ずつ別の段に置く（段の上面の高さ＝斜面の高さ＋段の出っ張り）
    const h = o.escH || ((f) => ({ f, h: (up ? 1 : -1) * f * 0.55 }));
    const st = [0.17, -0.17].map((f) => h(f)), fx = st.map((q) => q.f), fh = st.map((q) => q.h);
    feet = [foot(fx[0], 0, 'none', fh[0]), foot(fx[1], 0, 'none', fh[1])];
    hip = [0, Math.min(fh[0], fh[1]) + S.hip - 0.005];
    const reach = (S.thigh + S.shin) * 0.995;
    for (const f of feet) { const dx = Math.abs(f.ankle[0]) + 0.025; if (dx < reach) hip[1] = Math.min(hip[1], f.ankle[1] + Math.sqrt(reach * reach - dx * dx)); }
    lean = up ? 0.1 : -0.02;
  } else if (kind === 'aim') {
    // 立ち止まった足の位置（stance）があればそのまま構える（待機⇄構えで足をすべらせない）
    const st = o.stance || [0.2, -0.25];
    feet = [foot(st[0], 0), foot(st[1], 0)];
    hip = [((st[0] + st[1]) / 2 + 0.025) * 0.8, S.hip - 0.035 + breath * 0.004];
    { const reach = (S.thigh + S.shin) * 0.995; for (const f of feet) { const dx = Math.abs(f.ankle[0] - hip[0]) + 0.025; if (dx < reach) hip[1] = Math.min(hip[1], f.ankle[1] + Math.sqrt(reach * reach - dx * dx)); } }
    lean = 0.05;
    armMode = 'aim';
  } else if (kind === 'victory') { // 勝利: 書類を高く掲げ、銃は上へ。小さく弾む
    const hop = Math.max(0, Math.sin(t * 3.2)) * 0.03;
    hip = [0, S.hip - 0.02 + hop];
    feet = [foot(0.17, 0), foot(-0.15, 0)];
    lean = -0.05 + breath * 0.01;
    headTilt = -0.2;
    armMode = 'custom';
    const wave = Math.sin(t * 3.2) * 0.12;
    armDefs = [{ a: 2.35 + wave * 0.3, e: 0.4 }, { a: -2.4 - wave, e: -0.4 }];
  } else { // idle / spawn
    const sway = Math.sin(t * 0.9) * 0.018;
    // 止まったときの足の位置（stance）があればそこに立ち、腰は両足の真ん中の上へ寄せる。足は床から動かさない
    const st = o.stance || [0.12, -0.11], mid = (st[0] + st[1]) / 2 - 0.005;
    const wk = ease(clamp(o.wallK || 0, 0, 1)); // 壁を押している: 体を壁へ預ける
    hip = [sway + mid * 0.8 - 0.03 * wk, S.hip - 0.01 + breath * 0.006 - 0.015 * wk];
    feet = [foot(st[0], 0), foot(st[1], 0)];
    { const reach = (S.thigh + S.shin) * 0.995; for (const f of feet) { const dx = Math.abs(f.ankle[0] - hip[0]) + 0.025; if (dx < reach) hip[1] = Math.min(hip[1], f.ankle[1] + Math.sqrt(reach * reach - dx * dx)); } } // 足を広げて止まったら腰を少し下げる
    lean = 0.04 + breath * 0.012 + 0.12 * wk;
    headTilt = Math.sin(t * 0.37 + (o.seed || 0)) * 0.06 * (1 - wk) - 0.08 * wk;
    // 待機の変化（しばらく立ち止まると、銃の点検・あたりを見回す・肩を回す、を順に）
    if (o.fidget) {
      const { type, u } = o.fidget; // u: 0..1（入り・保ち・戻り）
      const k = ease(clamp(u / 0.2, 0, 1)) * ease(clamp((1 - u) / 0.2, 0, 1));
      if (type === 'check') { // 銃を胸の前に上げ、目を落として点検（途中で一度傾けて確かめる）
        armMode = 'custom';
        const tilt = Math.sin(clamp((u - 0.3) / 0.4, 0, 1) * Math.PI) * 0.25;
        armDefs = [{ a: lerp(0.22, 0.62 + tilt * 0.3, k), e: lerp(0.72, 1.5 - tilt, k) }, { a: lerp(0.06, 0.55, k), e: lerp(0.28, 1.5, k) }];
        headTilt += 0.38 * k; lean += 0.03 * k;
      } else if (type === 'look') { // 上の階・後ろ・前と見回す（首を上げ下げし、体を少しひねる）
        const sweep = Math.sin(u * Math.PI * 2);
        headTilt += k * (-0.55 * Math.max(0, sweep) + 0.25 * Math.max(0, -sweep));
        twist += k * 0.1 * sweep; lean -= 0.07 * k * Math.max(0, sweep);
        hip = [hip[0] - 0.04 * k * sweep, hip[1]];
      } else if (type === 'radio') { // 肩の無線に顔を寄せて話す（奥の手で無線を押さえ、うなずく）
        armMode = 'custom';
        const nod = Math.sin(u * Math.PI * 6) * 0.06 * k;
        armDefs = [{ a: 0.22, e: 0.72 }, { a: lerp(0.06, 0.95, k), e: lerp(0.28, 2.55, k) }];
        headTilt += k * 0.28 + nod; twist -= 0.05 * k;
      } else if (type === 'yawn') { // 大きくあくび（奥の腕を上へ伸ばし、頭を反らしてから戻す）
        const up = Math.min(1, Math.sin(clamp(u / 0.8, 0, 1) * Math.PI) * 1.5);
        armMode = 'custom';
        armDefs = [{ a: 0.22 + 0.35 * up * k, e: 0.72 + 0.4 * up * k }, { a: lerp(0.06, 3.0, up * k), e: lerp(0.28, 0.25, up * k) }];
        headTilt -= 0.55 * up * k; lean -= 0.14 * up * k; hip = [hip[0], hip[1] + 0.015 * up * k];
      } else if (type === 'shrug') { // 肩を回してひと息（重心を後ろ足へ移して戻す）
        const roll = Math.sin(u * Math.PI * 2);
        hip = [hip[0] - 0.06 * k, hip[1] - 0.025 * k];
        lean += k * (0.1 * roll - 0.04);
        headTilt += k * (-0.3 * Math.max(0, roll) + 0.15 * Math.max(0, -roll));
        armMode = 'custom'; armDefs = [{ a: 0.22 + 0.25 * k * Math.max(0, roll), e: 0.72 }, { a: 0.06 - 0.3 * k * Math.max(0, roll), e: 0.28 + 0.3 * k }];
      }
    }
  }

  // 着地の沈み込み・のけぞり・加減速の傾き
  if (o.landT != null && o.landT < 0.22 && kind !== 'jump' && kind !== 'kick' && kind !== 'dead') {
    const k = 1 - o.landT / 0.22; const kk = Math.sin(Math.PI * Math.min(1, k * 1.2)) * (o.landImpact ?? 1);
    hip = [hip[0], hip[1] - 0.2 * kk]; lean += 0.18 * kk;
  }
  if (o.hitT != null && o.hitT < 0.25 && kind !== 'dead') { const k = 1 - o.hitT / 0.25; lean -= 0.35 * k * k; headTilt -= 0.3 * k; }
  lean += clamp(o.leanAcc || 0, -0.3, 0.3);
  // 撃った反動が体へ伝わる: 銃（0 フレーム目）→ 肩が後ろへ（0.04 秒で最大）→ 0.2 秒で戻る。弾は押した瞬間に出す（溜めで入力を遅らせない）
  const absorb = recoilAbsorb(o.shootT);
  if (absorb > 0 && kind !== 'dead') { lean -= 0.07 * absorb; hip = [hip[0] - 0.012 * absorb, hip[1] - 0.008 * absorb]; headTilt -= 0.04 * absorb; }
  // 押されて踏みとどまる（隊長が撃たれて耐えたとき 0.25m 押し戻される）: 床に着いた足は体が動いた分だけ前へずらして床に留め、
  // 後ろの足を 0.02〜0.135 秒で後ろへ 1 歩引いて受け止め、着いてから 0.145〜0.3 秒で前の足を引き寄せる
  if (o.pushT != null && o.pushT < 0.6 && kind !== 'dead' && kind !== 'move') {
    // 押された瞬間の足の位置（o.pushFeet）から始め、踏み直した先は今の姿勢の立ち位置
    const t = o.pushT, d = (o.pushD || 0) - (o.pushD0 || 0), ri = feet[0].ankle[0] < feet[1].ankle[0] ? 0 : 1;
    const st = o.pushFeet || feet.map((f) => f.ankle[0]);
    const rem = Math.max(0, 0.25 - (o.pushD || 0)); // まだ押される残り。踏み直した足は「押し終わったときに立ち位置」になる所へ置く
    const stepX = (x0, xs, t0, t1) => { const u = clamp((t - t0) / (t1 - t0), 0, 1); return { x: lerp(xs + d, x0 - rem, ease(u)), lift: u > 0 && u < 1 ? 0.055 * Math.sin(Math.PI * u) : 0 }; };
    const sri = st[0] < st[1] ? 0 : 1; // 押された瞬間に後ろだった足から引く
    const R = stepX(feet[ri].ankle[0], st[sri], 0.02, 0.135), F = stepX(feet[1 - ri].ankle[0], st[1 - sri], 0.145, 0.3);
    feet = feet.map((f0, i) => { const q = i === ri ? R : F; return foot(q.x, 0, 'none', q.lift); });
    const k = Math.sin(Math.PI * clamp(t / 0.4, 0, 1)); const uf = clamp((t - 0.12) / 0.2, 0, 1); // 前の足を運ぶ間は、引いた後ろの足の上に腰を乗せる
    hip = [hip[0] + d * (1 - ease(clamp((t - 0.07) / 0.07, 0, 1))) - 0.12 * Math.sin(Math.PI * uf), hip[1] - 0.05 * k]; // 腰は前の足の上に少し残り（上体が先にのけぞる）、引いた足に乗り移る
  }
  // 操作盤が遠いとき: 前の足を半歩踏み出し、腰を寄せて上体を傾け、手が届くようにする（押し終わると戻る）
  if (o.press != null && o.pressBtn && (kind === 'idle' || kind === 'aim')) {
    const u = clamp(o.press, 0, 1), k = Math.sin(Math.min(1, u / 0.85) * Math.PI), far = clamp(o.pressBtn[0] - 0.5, 0, 0.6);
    if (far > 0.01) {
      const fi = feet[0].ankle[0] >= feet[1].ankle[0] ? 0 : 1, x0 = feet[fi].ankle[0];
      const lift = u < 0.35 ? 0.06 * Math.sin(Math.PI * u / 0.35) : 0;
      feet = feet.map((f, i) => (i === fi ? foot(x0 + far * 0.85 * k, 0, 'none', lift) : f));
      hip = [hip[0] + far * 0.62 * k, hip[1] - 0.02 * k]; lean += 0.22 * k * Math.min(1, far / 0.25);
    }
    // 近すぎるとき: 後ろの足を半歩引き、腰を下げて間合いを取る（肘を曲げて指先を壁へ向けられるように）
    const near = clamp(0.24 - o.pressBtn[0], 0, 0.3);
    if (near > 0.01) {
      const bi = feet[0].ankle[0] < feet[1].ankle[0] ? 0 : 1, x0 = feet[bi].ankle[0];
      const lift = u < 0.35 ? 0.05 * Math.sin(Math.PI * u / 0.35) : 0;
      feet = feet.map((f, i) => (i === bi ? foot(x0 - near * 0.9 * k, 0, 'none', lift) : f));
      hip = [hip[0] - near * 0.75 * k, hip[1] - 0.015 * k]; lean -= 0.12 * k * Math.min(1, near / 0.2);
    }
  }

  // 胴・頭
  const dir = [Math.sin(lean), Math.cos(lean)];
  const sh = [hip[0] + dir[0] * S.torso, hip[1] + dir[1] * S.torso];
  const chest = [hip[0] + dir[0] * S.torso * 0.62, hip[1] + dir[1] * S.torso * 0.62];
  if (kind !== 'dead') headTilt += clamp(o.lookTilt || 0, -0.4, 0.35); // 注目先へ頭を傾ける（+ で下を見る）
  if ((o.bumpK || 0) > 0 && kind !== 'dead') { lean -= 0.16 * o.bumpK; headTilt -= 0.12 * o.bumpK; hip = [hip[0] - 0.035 * o.bumpK, hip[1]]; } // 壁にぶつかった瞬間: 上体と頭が小さく跳ね返る
  const hd = lean + headTilt;
  const neck = [sh[0] + Math.sin(hd) * S.neck, sh[1] + Math.cos(hd) * S.neck];
  const head = [neck[0] + Math.sin(hd) * S.headR * 0.95, neck[1] + Math.cos(hd) * S.headR * 0.95];

  const hips = [[hip[0] - twist * 0.6 + 0.025, hip[1]], [hip[0] + twist * 0.6 - 0.025, hip[1]]];
  const legs = feet.map((f, i) => leg(hips[i], f, knees[i]));
  const shs = [[sh[0] + twist + 0.02, sh[1] - 0.05], [sh[0] - twist - 0.03, sh[1] - 0.05]];

  // 腕
  let arms;
  const recoil = o.shootT != null && o.shootT < 0.11 ? 1 - o.shootT / 0.11 : 0;
  const lowered = armMode === 'swing' || armMode === 'ready' || armMode === 'readyAir';
  let aimArms = null;
  if (armMode === 'aim' || (lowered && aimK > 0.02)) {
    // 両手で構える。aimK が 0→1 で、下げた銃を水平まで上げる（予兆）
    const k = ease(armMode === 'aim' ? clamp(o.aimK ?? 1, 0, 1) : aimK);
    const reach = 0.5 - recoil * 0.06;
    const aimT = [shs[0][0] + reach * lerp(0.62, 1, k), lerp(shs[0][1] - 0.42, gunY - 0.035, k)];
    const gA = lerp(-0.9, 0, k) + recoil * 0.28;
    const a0 = armIK(shs[0], aimT, gA);
    const sup = [a0.hand[0] - 0.05, a0.hand[1] - 0.045];
    aimArms = [a0, armIK(shs[1], sup, gA)];
    headTilt += -0.05 * recoil;
  }
  if (armMode === 'aim') {
    arms = aimArms;
  } else if (armMode === 'swing') {
    // ローレディで走る（手前の手は銃を前下へ向けて保持、奥の腕を振る）
    const carry = armFK(shs[0], 0.4 + swing * 0.12, lerp(0.75, 1.25, run));
    arms = [carry, armFK(shs[1], swing, elbowBend + Math.max(0, swing) * 0.4)];
  } else if (armMode === 'door') {
    // 奥の手で取っ手をつかみ、引き戸が開くあいだ取っ手について行く。届かなくなったら離す（手前の手は銃を下げたまま）
    const kn = o.knob || [0.38, 1.075];
    const relax = armFK(shs[1], 0.05, 0.25).hand;
    const w = o.knobW ?? 1;
    const tgt = [lerp(relax[0], kn[0], w), lerp(relax[1], kn[1], w)];
    arms = [armFK(shs[0], 0.22 + breath * 0.02, 0.72), armIK(shs[1], tgt, -0.4)];
  } else if (armMode === 'custom' || armMode === 'readyAir') {
    const d = armDefs || [];
    arms = [d[0] ? armFK(shs[0], d[0].a, d[0].e) : armFK(shs[0], 0.7, 1.0), d[1] ? armFK(shs[1], d[1].a, d[1].e) : armFK(shs[1], 0.1, 0.3)];
  } else {
    arms = [armFK(shs[0], 0.22 + breath * 0.02, 0.72), armFK(shs[1], 0.06 + breath * 0.015, 0.28)]; // ローレディ（銃口は前下）
  }

  // 下げた腕（走り・ローレディ）と構えの腕を、構えの度合いで連続に混ぜる（切り替えで手が跳ばない）
  if (aimArms && armMode !== 'aim') arms = lerpPose(arms, aimArms, ease(aimK));
  // 班長の合図: 見つけた相手を奥の腕でまっすぐ指し、二度振って仲間に知らせる（銃の腕はそのまま）
  if (o.point != null && (kind === 'idle' || kind === 'move')) {
    const u = clamp(o.point, 0, 1), k = ease(clamp(u / 0.18, 0, 1)) * ease(clamp((1 - u) / 0.2, 0, 1));
    const jab = Math.max(0, Math.sin(clamp((u - 0.2) / 0.6, 0, 1) * Math.PI * 2)) * 0.18;
    arms = [arms[0], armFK(shs[1], lerp(0.06, 1.62 - jab * 0.5, k), lerp(0.3, 0.06 + jab, k))];
  }
  // 班長の歩き出し: 奥の手を上げて前へ 2 度振り「進め」と合図する（0.6 秒）
  if (o.wave != null && o.point == null && kind === 'move' && aimK <= 0.5) {
    const u = clamp(o.wave / WAVE_LEN, 0, 1), k = ease(clamp(u / 0.2, 0, 1)) * ease(clamp((1 - u) / 0.25, 0, 1));
    const sw = Math.sin(clamp((u - 0.15) / 0.7, 0, 1) * Math.PI * 2);
    arms = [arms[0], lerpPose(arms[1], armFK(shs[1], 1.75 - 0.4 * Math.max(0, sw), 0.9 - 0.6 * Math.max(0, sw)), k)];
  }
  // かごの操作盤を押す: 奥の手を肩の高さの前へ素早く伸ばし、指先で突いて戻す（銃の腕はそのまま）
  if (o.press != null && (kind === 'idle' || kind === 'aim')) {
    const u = clamp(o.press, 0, 1), k = Math.sin(Math.min(1, u / 0.85) * Math.PI);
    const tap = u > 0.3 && u < 0.5 ? 0.12 : 0;
    let pk = armFK(shs[1], lerp(0.06, 1.38 + tap, k), lerp(0.3, 0.12 - tap * 0.5, k));
    // 押すボタン（かごの左右の壁の操作盤の ▲／▼）に手が届くなら、指先をボタンへ持っていく（届かなければ前へ突く形のまま）
    const b = o.pressBtn;
    if (b) { const sh1 = pk.shoulder, dx = b[0] - sh1[0], dy = b[1] - sh1[1], dd = Math.hypot(dx, dy), ux = dx / (dd || 1), uy = dy / (dd || 1);
      const reach = SKEL.upper + SKEL.fore + PRESS_FINGER;
      if (b[0] > -0.02 && dd < reach * 0.97) { const push = u > 0.3 && u < 0.5 ? 0.012 : 0; // 押し込む 1.2cm
        // 指は前腕の向きに伸びるので、いったん解いた前腕の向きから手首の位置を決め直す（2 回）
        let tg = [b[0] - ux * (PRESS_FINGER - push), b[1] - uy * (PRESS_FINGER - push)], ik = armIK(shs[1], tg, -0.3);
        for (let it = 0; it < 3; it++) { const fx = ik.hand[0] - ik.elbow[0], fy = ik.hand[1] - ik.elbow[1], fl = Math.hypot(fx, fy) || 1; tg = [b[0] - fx / fl * (PRESS_FINGER - push), b[1] - fy / fl * (PRESS_FINGER - push)]; ik = armIK(shs[1], tg, -0.3); }
        pk = lerpPose(armFK(shs[1], 0.06, 0.3), ik, k); } }
    arms = [arms[0], pk];
  }
  // 壁に手をつく: 奥の手のひらを肩の少し下の高さで壁に当てる（壁は体の前 0.3m）
  if (kind === 'idle' && (o.wallK || 0) > 0) {
    const wk = ease(clamp(o.wallK, 0, 1)), rel = arms[1].hand, tg = [(o.wallX ?? 0.3) - 0.035, sh[1] - 0.12];
    // 手前の手は銃口を上へ向けて胸の前に引く（壁に銃が刺さらない）
    const gunUp = armFK(shs[0], 0.3, 2.3);
    arms = [lerpPose(arms[0], gunUp, wk), armIK(shs[1], [lerp(rel[0], tg[0], wk), lerp(rel[1], tg[1], wk)], -0.2)];
  }
  // 奥の手の形（描画用）: 合図で指さす・操作盤を押す・構えで添える・扉を押す・ふだんは軽く握る
  const pointing = o.point != null && (kind === 'idle' || kind === 'move') && clamp(o.point, 0, 1) > 0.08 && clamp(o.point, 0, 1) < 0.92;
  const pressing = o.press != null && (kind === 'idle' || kind === 'aim') && o.press > 0.1 && o.press < 0.8;
  arms = [arms[0], { ...arms[1], hand_: pointing || pressing ? 'point' : kind === 'idle' && (o.wallK || 0) > 0.5 ? 'open' : (armMode === 'aim' || aimK > 0.5) ? 'support' : 'relax' }];
  let P = { hip, chest, shoulder: sh, neck, head, lean, headTilt: hd - lean, legs, arms, kind, twist };
  if (kind === 'dead') P = o.deadHow === 'light' || o.deadHow === 'car' || o.deadHow === 'crush' ? deadPoseDrop(o.deadT ?? 0, P, o.deadHow) : o.fallFwd ? deadPoseFwd(o.deadT ?? 0, P) : deadPose(o.deadT ?? 0, P);
  return P;
}

// 死亡: のけぞり（0〜0.12s）→ 膝が崩れて後ろへ倒れる（〜0.55s）→ 床に横たわり小さく弾む
const LYING = (() => {
  const y = 0.12;
  return { hip: [-0.55, y], chest: [-0.86, y + 0.01], shoulder: [-1.05, y + 0.02], neck: [-1.14, y + 0.02], head: [-1.27, 0.13], lean: -Math.PI / 2, headTilt: 0,
    legs: [{ hip: [-0.53, y], knee: [-0.12, 0.17], ankle: [0.3, 0.075], toe: [0.32, 0.25], heel: [0.26, 0.02], footA: 1.5 },
      { hip: [-0.57, y], knee: [-0.15, 0.1], ankle: [0.27, 0.07], toe: [0.4, 0.2], heel: [0.22, 0.03], footA: 1.0 }],
    arms: [{ shoulder: [-1.03, 0.1], elbow: [-0.8, 0.06], hand: [-0.53, 0.06], gunA: 0.3 }, { shoulder: [-1.07, 0.1], elbow: [-1.32, 0.09], hand: [-1.58, 0.07], gunA: Math.PI }] };
})();
const DEAD_HIT = 0.24, DEAD_FALL = 0.5;
function deadPose(t, standing) {
  const TH = DEAD_HIT; // のけぞりの長さ（手が 1 コマに 15cm より速く飛ばないように）
  if (t < TH) { // のけぞり（腕が上がる）
    const k = ease(t / TH);
    const P = { ...standing, lean: standing.lean - 0.35 * k };
    return rebuildUpper(P, -0.35 * k, k);
  }
  const e = Math.min(1, ((t - TH) / DEAD_FALL) ** 1.6); // 倒れるほど速く（2 乗だと床に着く直前の手が速すぎる）
  const from = rebuildUpper({ ...standing, lean: standing.lean - 0.35 }, -0.35, 1);
  const P = lerpPose(from, LYING, e);
  // 倒れる途中は膝が前へ崩れる
  const buckle = Math.sin(Math.PI * e) * 0.18;
  P.legs = P.legs.map((L) => ({ ...L, knee: [L.knee[0] + buckle, L.knee[1] + buckle * 0.4] }));
  if (t > TH + DEAD_FALL) { const t0 = TH + DEAD_FALL; const b = Math.exp(-(t - t0) * 10) * Math.abs(Math.sin((t - t0) * 22)) * 0.05; for (const k of ['hip', 'chest', 'shoulder', 'neck', 'head']) P[k] = [P[k][0], P[k][1] + b]; }
  return P;
}
// 後ろから撃たれたとき: 前へつんのめって（腕は後ろへ跳ねる）、うつ伏せに倒れる
const LYING_FWD = (() => {
  const m = (p) => [-p[0], p[1]];
  const L = LYING;
  return { hip: m(L.hip), chest: m(L.chest), shoulder: m(L.shoulder), neck: m(L.neck), head: m(L.head), lean: Math.PI / 2, headTilt: 0,
    legs: L.legs.map((g) => ({ hip: m(g.hip), knee: m(g.knee), ankle: m(g.ankle), toe: m(g.toe), heel: m(g.heel), footA: -g.footA })),
    arms: L.arms.map((a) => ({ shoulder: m(a.shoulder), elbow: m(a.elbow), hand: m(a.hand), gunA: Math.PI - a.gunA })) };
})();
function deadPoseFwd(t, standing) {
  const TH = DEAD_HIT * 0.75; // つんのめりは、のけぞりより少し短い
  if (t < TH) { const k = ease(t / TH); return rebuildUpper({ ...standing, lean: standing.lean + 0.4 * k }, 0.4 * k, -0.6 * k); }
  const e = Math.min(1, ((t - TH) / DEAD_FALL) ** 1.6);
  const from = rebuildUpper({ ...standing, lean: standing.lean + 0.4 }, 0.4, -0.6);
  const P = lerpPose(from, LYING_FWD, e);
  const buckle = Math.sin(Math.PI * e) * 0.16;
  P.legs = P.legs.map((L) => ({ ...L, knee: [L.knee[0] + buckle, L.knee[1] + buckle * 0.3] }));
  if (t > TH + DEAD_FALL) { const t0 = TH + DEAD_FALL; const b = Math.exp(-(t - t0) * 10) * Math.abs(Math.sin((t - t0) * 22)) * 0.04; for (const k of ['hip', 'chest', 'shoulder', 'neck', 'head']) P[k] = [P[k][0], P[k][1] + b]; }
  return P;
}
// 上から当たったとき（照明・かごの屋根）: その場で真下へ崩れる。
// 照明: 頭が下へはじかれ、膝から落ちて（〜0.35 秒）前へうつ伏せに倒れる（〜0.75 秒）
// かご: 両腕で頭をかばいながら（〜0.16 秒）膝をつき（〜0.32 秒）、あお向けに倒れる（〜0.85 秒）
function deadPoseDrop(t, standing, how) {
  const car = how !== 'light';
  const kneel = computePose('crouch', { t: 0 });
  const tHit = car ? 0.22 : 0.08, tKneel = car ? 0.38 : 0.35, tLie = car ? 0.88 : 0.75;
  const hit = rebuildUpper({ ...standing, lean: standing.lean + 0.25 }, 0.25, car ? 1 : -0.4);
  hit.headTilt = (standing.headTilt || 0) + 0.6; // 頭が下へ
  const knelt = rebuildUpper({ ...kneel, lean: 0.5 }, 0.5, car ? 1 : -0.3); knelt.headTilt = 0.5;
  let P;
  if (t < tHit) P = lerpPose(standing, hit, ease(t / tHit));
  else if (t < tKneel) P = lerpPose(hit, knelt, ease((t - tHit) / (tKneel - tHit)));
  else {
    P = lerpPose(knelt, car ? LYING : LYING_FWD, ease(Math.min(1, (t - tKneel) / (tLie - tKneel))));
    if (t > tLie) { const b = Math.exp(-(t - tLie) * 10) * Math.abs(Math.sin((t - tLie) * 22)) * 0.03; for (const k of ['hip', 'chest', 'shoulder', 'neck', 'head']) P[k] = [P[k][0], P[k][1] + b]; }
  }
  // 床にめり込まないよう、いちばん低い関節が床の上に来るまで全体を持ち上げる
  const low = Math.min(...P.legs.flatMap((L) => [L.knee[1], L.toe[1], L.heel[1], L.ankle[1] - SKEL.ankleH]), ...P.arms.map((a) => a.hand[1]), P.head[1] - SKEL.headR * 0.5);
  if (low < 0) P = liftPose(P, -low);
  return P;
}
function liftPose(P, dy) {
  const up = (v) => [v[0], v[1] + dy];
  return { ...P, hip: up(P.hip), chest: up(P.chest), shoulder: up(P.shoulder), neck: up(P.neck), head: up(P.head),
    legs: P.legs.map((L) => ({ ...L, hip: up(L.hip), knee: up(L.knee), ankle: up(L.ankle), toe: up(L.toe), heel: up(L.heel) })),
    arms: P.arms.map((a) => ({ ...a, shoulder: up(a.shoulder), elbow: up(a.elbow), hand: up(a.hand) })) };
}
function rebuildUpper(P, dl, armUp) {
  const lean = P.lean;
  const dir = [Math.sin(lean), Math.cos(lean)];
  const sh = [P.hip[0] + dir[0] * SKEL.torso, P.hip[1] + dir[1] * SKEL.torso];
  const neck = [sh[0] + dir[0] * SKEL.neck, sh[1] + dir[1] * SKEL.neck];
  const head = [neck[0] + Math.sin(lean - 0.3 * armUp) * SKEL.headR, neck[1] + Math.cos(lean - 0.3 * armUp) * SKEL.headR];
  const arms = [armFK([sh[0] + 0.02, sh[1] - 0.05], 0.5 + 1.8 * armUp, 0.3), armFK([sh[0] - 0.03, sh[1] - 0.05], 0.2 + 2.3 * armUp, 0.4)];
  return { ...P, shoulder: sh, chest: [P.hip[0] + dir[0] * 0.31, P.hip[1] + dir[1] * 0.31], neck, head, arms };
}

// 姿勢どうしの補間（状態の切り替えを 0.12 秒でなめらかにつなぐ）
export function lerpPose(a, b, k) {
  if (typeof a === 'number' && typeof b === 'number') return lerp(a, b, k);
  if (Array.isArray(a) && Array.isArray(b)) return a.map((v, i) => lerpPose(v, b[i], k));
  if (a && b && typeof a === 'object') { const o = {}; for (const key of Object.keys(b)) o[key] = key in a ? lerpPose(a[key], b[key], k) : b[key]; return o; }
  return k < 0.5 ? a : b;
}

export const GLANCE = { in: 0.08, hold: 0.2, out: 0.08 };
export const HEAD_LAG = 0.05; // 目が動いてから頭が動き出すまで
const smooth01 = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
const FIDGETS = ['check', 'look', 'shrug'];
const FIDGETS_BY_TYPE = { 1: ['radio', 'look', 'radio', 'check'], 2: ['yawn', 'check', 'shrug'] }; // 班長は無線で連絡、重装はあくび
const PRESS_LEN = 0.55; // かごの操作盤のボタンを押す動き（秒）
export function recoilAbsorb(t) { return t == null || t < 0 || t >= 0.2 ? 0 : t < 0.04 ? Math.sin(t / 0.04 * Math.PI / 2) : 1 - ease((t - 0.04) / 0.16); }
export const WAVE_LEN = 0.6; // 班長の歩き出しの手振り（秒）
export function heelSink(t) { return t < 0 ? 0 : t < 0.025 ? t / 0.025 : t < 0.1 ? 1 - ease((t - 0.025) / 0.075) : 0; }
const POINT_LEN = 1.1; // 班長の合図の長さ（秒）
const FIDGET_LEN = 1.8;
const TURN_LEN = 0.3; // 振り向きの長さ（秒）
const STOP_A = 0.15, STOP_B = 0.25; // 止まり際の 1 歩目・2 歩目（秒）
const BOARD_A = 0.2, BOARD_B = 0.2; // エスカレーターに乗るときの 1 歩目・2 歩目（秒）

// ---- 動きの状態（1 人に 1 つ）: 位相・歩き↔走り・振り向き・ブレンド・着地・加減速の傾き・コートの揺れ・まばたき ----
export class Animator {
  constructor(seed = 0) {
    this.seed = seed; this.phase = 0; this.speed = 0; this.faceV = null; this.lastX = null; this.lastKind = null;
    this.prev = null; this.blend = 1; this.landT = 9; this.landImpact = 1; this.wasAir = false; this.leanAcc = 0; this.hem = 0; this.hemV = 0;
    this.idleT = 0; this.fidgetN = seed % 3;
    this.blinkT = 2 + (seed % 7) * 0.4; this.blink = 0; this.aimK = 0; this.lastPose = null; this.vyMin = 0;
  }
  // s: { x, y, face, kind, air, vy, aimTarget(0..1), gunY, shootT, hitT, airT, kickT, deadT, escDir, t }
  update(dt, s) {
    dt = Math.min(dt, 0.1);
    const kindBefore = this.lastKind; // このフレームの前の状態（途中で lastKind が更新される）
    if (s.kind === 'jump' && (s.vy || 0) > 2 && (s.jumpH || 0) > 0) { if (this.air0 == null) this.air0 = s.airT ?? 0; this.jumpLag = s.jumpH * (1 - ease(clamp(((s.airT ?? 0) - this.air0) / 0.08, 0, 1))); }
    else { this.jumpLag = 0; if (!s.air) this.air0 = null; }
    if (this.lastX == null) this.lastX = s.x;
    const dx = s.x - this.lastX; this.lastX = s.x;
    const v = dt > 0 ? Math.abs(dx) / dt : 0;
    const prevSpeed = this.speed;
    this.speed += (Math.min(v, 6) - this.speed) * Math.min(1, dt * 12);
    const run = clamp((this.speed - 1.5) / 1.4, 0, 1);
    this.run = run;
    this.runPeak = s.kind === 'move' ? Math.max(run, (this.runPeak || 0) - dt * 2) : Math.max(0, (this.runPeak || 0) - dt * 2); // 止まった瞬間にも「走っていたか」が分かるように
    if (s.kind === 'move' || s.kind === 'ride') this.phase += Math.abs(dx) * Math.PI / (lerp(STEP_WALK, STEP_RUN, run) * (s.kind === 'move' && s.gait ? s.gait.stride : 1));
    // 足が着いた瞬間（位相 π ごと）＝足音
    const si = Math.floor(this.phase / Math.PI); this.step = s.kind === 'move' && si !== this.lastStep; this.lastStep = si;
    this.heelT = this.step ? 0 : (this.heelT ?? 9) + dt;
    // 歩き出し（止まっていて歩き始めた瞬間）。班長だけ合図の手振りに使う
    if (s.kind === 'move' && this.prevKind !== 'move' && s.etype === 1) this.waveT = 0; else if (this.waveT != null) { this.waveT += dt; if (this.waveT > WAVE_LEN || s.kind !== 'move') this.waveT = null; }
    this.prevKind = s.kind;
    // 加減速で前後に傾く（ばね）
    const acc = dt > 0 ? (this.speed - prevSpeed) / dt : 0;
    this.leanAcc += (clamp(acc * 0.025, -0.22, 0.22) - this.leanAcc) * Math.min(1, dt * 8);
    // 振り向き
    // 振り向き: 0.3 秒かけて回り、その間に 1 歩踏み替える（本物の振り向き 0.3〜0.5 秒）
    if (this.faceV == null) this.faceV = s.face;
    const turnGap = Math.abs(s.face - this.faceV);
    if (turnGap > 1e-3 && !this.turning) { this.turning = true; this.turnBase = Math.round(this.phase / Math.PI) * Math.PI; }
    const tl = s.kind === 'door' ? 0.1 : TURN_LEN; // 扉の前では取っ手の方へすばやく向く
    this.faceV += clamp(s.face - this.faceV, -dt * 2 / tl, dt * 2 / tl);
    const turnU = this.turning ? clamp(1 - Math.abs(s.face - this.faceV) / 2, 0, 1) : 1;
    if (this.turning && turnU >= 1) this.turning = false;
    if (this.turning && (s.kind === 'move' || s.kind === 'idle')) this.phase = Math.max(this.phase, this.turnBase + Math.PI * turnU);
    // 着地
    if (this.wasAir && !s.air) { this.landT = 0; this.landImpact = clamp(-this.vyMin / 7, 0.35, 1); }
    if (s.air) this.vyMin = Math.min(this.vyMin, s.vy || 0); else this.vyMin = 0;
    this.wasAir = !!s.air; this.landT += dt;
    // 視線: 注目先（体から見た前後 dx・上下 dy）へ 0.15 秒で目と頭を向ける。注目先がなければ正面
    { const L = this.look || (this.look = { x: 1, y: 0 }); const tg = s.look ? { x: Math.sign(s.look.dx) || 1, y: clamp(s.look.dy / Math.max(1, Math.hypot(s.look.dx, s.look.dy)) * 1.6, -1, 1) } : { x: 1, y: 0 };
      const k = Math.min(1, dt / 0.15); L.x += (tg.x - L.x) * k; L.y += (tg.y - L.y) * k;
      // 頭は前にある相手の高さへだけ傾ける（後ろの相手は目だけで追う）
      const tilt = s.look && s.look.dx > 0 ? -Math.atan2(s.look.dy, Math.max(0.6, s.look.dx)) * 0.7 : 0;
      // 目が先、頭は 0.05 秒遅れて付いて行く（頭が向かう先は 0.05 秒前の注目先）
      if (dt > 0) { const H = this.tiltHist || (this.tiltHist = []); this.lookClock = (this.lookClock || 0) + dt; H.push([this.lookClock, tilt]);
        while (H.length > 1 && H[1][0] <= this.lookClock - HEAD_LAG + 1e-6) H.shift();
        const tLag = H[0][0] <= this.lookClock - HEAD_LAG + 1e-6 ? H[0][1] : (this.lookTilt || 0);
        this.lookTilt = (this.lookTilt || 0) + (tLag - (this.lookTilt || 0)) * k; }
      // 後ろに新しい相手が現れたら、0.2 秒だけ肩越しに振り返る（頭だけ後ろへ。入り 0.08 秒・とどまり 0.2 秒・戻り 0.08 秒）
      const id = s.look ? s.look.id : null;
      if (id != null && id !== this.lookId && s.look.dx < 0 && !s.look.door && s.kind !== 'dead') this.glanceT = -HEAD_LAG; // 目が先に後ろへ、頭は 0.05 秒後
      this.lookId = id;
      if (this.glanceT != null) { this.glanceT += dt; if (this.glanceT > GLANCE.in + GLANCE.hold + GLANCE.out) this.glanceT = null; }
      const gt = this.glanceT; this.glance = gt == null || gt < 0 ? 0 : gt < GLANCE.in ? smooth01(gt / GLANCE.in) : gt < GLANCE.in + GLANCE.hold ? 1 : smooth01(1 - (gt - GLANCE.in - GLANCE.hold) / GLANCE.out); }
    // 壁を押す姿勢へ 0.15 秒でうつる
    // 歩き・走りのまま壁に当たったら、速さに応じて 0.18 秒だけ跳ね返る（当たり判定は動かさない）
    if (s.wall && !this.wasWall && this.speed > 1) this.bump = { t: 0, k: clamp(this.speed / 3.2, 0, 1) };
    this.wasWall = !!s.wall;
    let bumpK = 0; if (this.bump) { this.bump.t += dt; const u = this.bump.t / 0.18; if (u >= 1) this.bump = null; else bumpK = this.bump.k * Math.sin(Math.PI * Math.min(1, u * 1.6)) * (1 - u); }
    this.wallK = clamp((this.wallK || 0) + clamp((s.wall ? 1 : 0) - (this.wallK || 0), -dt / 0.15, dt / 0.15), 0, 1);
    // 構えの上げ下げ
    this.aimK += clamp((s.aimTarget ?? 0) - this.aimK, -dt / 0.18, dt / 0.12);
    if (s.aimForce != null) this.aimK = s.aimForce;
    // コートの裾（速度と縦の動きで揺れる）
    const target = clamp(-this.speed * 0.09 - (s.vy || 0) * 0.04, -0.45, 0.35);
    this.hemV += ((target - this.hem) * 60 - this.hemV * 9) * dt; this.hem += this.hemV * dt;
    // まばたき
    this.blinkT -= dt; if (this.blinkT < 0) { this.blink = 0.13; this.blinkT = 2.4 + ((this.seed * 9301 + Math.floor(s.t * 3)) % 23) * 0.15; }
    this.blink = Math.max(0, this.blink - dt);
    // 待機の変化: 落ち着いて立っている時間が長くなったら、1.8 秒の動きを 1 つ。次は 4〜6 秒後
    let fidget = null;
    if (s.kind === 'idle' && s.calm && this.aimK < 0.05) {
      this.idleT += dt;
      const start = this.fidgetAt ?? (this.fidgetAt = 2.2 + (this.seed % 5) * 0.35);
      if (this.idleT > start) {
        const u = (this.idleT - start) / FIDGET_LEN;
        if (u >= 1) { this.fidgetAt = this.idleT + 4 + ((this.seed * 7 + this.fidgetN * 3) % 5) * 0.5; this.fidgetN++; }
        else { const L = FIDGETS_BY_TYPE[s.etype] || FIDGETS; fidget = { type: L[this.fidgetN % L.length], u }; }
      }
    } else { this.idleT = 0; this.fidgetAt = null; }
    this.fidget = fidget;
    this.deadT = s.kind === 'dead' ? (this.deadT || 0) + dt : 0;
    // 止まり際: 床に着いている足はその場に残し、もう片方を 0.25 秒で 1 歩寄せてそろえる
    const standKinds = s.kind === 'idle' || s.kind === 'aim'; // 立ったまま構えるときも同じ（歩きから構えて止まる）
    if (standKinds && (this.lastKind === 'move' || this.lastKind === 'ride') && this.lastPose) { // エスカレーターを降りて立ち止まるときも同じ 2 歩
      const fr = this.lastPose.legs.map((L) => ({ x: L.ankle[0], y: Math.min(L.heel[1], L.toe[1]), a: L.footA || 0, toe: L.toe[1] < L.heel[1], cx: L.toe[1] < L.heel[1] ? L.toe[0] : L.heel[0] }));
      const pl = fr[0].y <= fr[1].y ? 0 : 1, o2 = 1 - pl;
      // 着いている足は、床に触れている点（かかとかつま先）を動かさずに平らに戻す
      const px = fr[pl].toe ? fr[pl].cx - SKEL.toe : fr[pl].cx + SKEL.heel;
      const gap = Math.abs(fr[o2].x - px);
      // 1 歩目: 浮いている足を、いま向かっている方向へそのまま下ろす（0.15 秒）
      // 2 歩目: 足が開きすぎていたら、残っていた足を前へ寄せてそろえる（0.25 秒）
      // 走りから止まるときは勢いで 1 歩前へ踏み出し、残った足を寄せる（必ず 2 歩。本物は 2〜3 歩）
      const fromRun = (this.runPeak || 0) > 0.5;
      const side = fromRun ? 1 : Math.sign(fr[o2].x - px) || (o2 === 0 ? 1 : -1);
      // 両足とも床に着いていて開きすぎていなければ、もう片方も床に触れている点（かかとかつま先）を軸に平らに戻すだけ（keep）
      const flat = fr[o2].toe ? fr[o2].cx - SKEL.toe : fr[o2].cx + SKEL.heel;
      let land = fromRun ? clamp(Math.max(0.22, px + 0.1, fr[o2].x), 0.22, 0.32) : fr[o2].y < 0.02 && gap < 0.32 ? flat : px + side * clamp(gap, 0.18, 0.6);
      // 運ばない足（床に着いたまま）は、触れている点を軸に平らに戻す（つま先立ちのまま回すと床に沈む）
      const keep = fr[o2].y < 0.02 && (land === flat || Math.abs(land - fr[o2].x) <= 0.02); if (keep) land = flat;
      const wide = fromRun || Math.abs(land - px) > 0.34;
      const to = []; to[o2] = land; to[pl] = wide ? land - side * 0.26 : px;
      this.stance = to; this.stop = { t: 0, A: fromRun ? 0.2 : STOP_A, from: fr, pl, px, land, wide, moved: !keep, keep };
    } else if (!standKinds) { this.stance = null; this.stop = null; }
    if (standKinds && !this.stance) this.stance = s.kind === 'aim' ? [0.2, -0.25] : [0.12, -0.11]; // 立ったまま待機⇄構えを行き来しても足は同じ位置
    let stanceNow = this.stance;
    if (this.stop) { // 腰はいまの両足の真ん中の上に置く（1 歩目のあいだは開いた足のあいだ）
      const st = this.stop; st.t += dt; const o2 = 1 - st.pl;
      const u = ease(clamp(st.t / st.A, 0, 1)), v = st.wide ? ease(clamp((st.t - st.A) / STOP_B, 0, 1)) : 1;
      stanceNow = []; stanceNow[o2] = lerp(st.from[o2].x, st.land, u); stanceNow[st.pl] = lerp(st.px, this.stance[st.pl], v);
    }
    // 姿勢（状態が変わったら 0.12 秒で補間）
    // 押された瞬間の足の位置を覚える（体が押されている間、床に着いた足をそこに留める）
    if (s.pushT != null) { if (!this.pushRef || s.pushT < this.pushRef.t) this.pushRef = { x: this.lastPose ? this.lastPose.legs.map((L) => L.ankle[0]) : null, d0: 0, t: s.pushT }; this.pushRef.t = s.pushT; } else this.pushRef = null;
    if (s.kind !== this.lastKind) { this.prev = this.lastPose; this.blend = 0; this.lastKind = s.kind; } // やられも直前の姿勢から 0.12 秒でつなぐ
    // 着地した瞬間は体の基準が床まで下がるので、直前の空中の姿勢をその分だけ持ち上げてからつなぐ（足が床にめり込まない）
    if (this.airPrev && !s.air && this.prev) { const jh = this.lastJH ?? 0; const drop = jh > -0.02 ? Math.max(0, jh) : Math.max(0, -(this.lastVy || 0) * dt); this.prev = liftPose(this.prev, Math.min(0.3, drop)); }
    this.airPrev = !!s.air; this.lastJH = s.jumpH; this.lastVy = s.vy;
    this.blend = Math.min(1, this.blend + dt / 0.12);
    const P = computePose(s.kind, { phase: this.phase, run, t: s.t, aimK: this.aimK, gunY: s.gunY, shootT: s.shootT, hitT: s.hitT, airT: s.airT, vy: s.vy,
      kickT: s.kickT, deadT: s.deadT ?? this.deadT, landT: this.landT, landImpact: this.landImpact, leanAcc: s.kind === 'move' ? this.leanAcc : this.leanAcc * 0.5, escDir: s.escDir, escH: s.escH, jumpH: s.jumpH, jumpLag: this.jumpLag, knob: s.knob, knobW: s.knobW, stance: stanceNow, lookTilt: this.lookTilt, wallK: this.wallK, bumpK, wallX: s.wallX, seed: this.seed, fidget, fallFwd: s.fallFwd, deadHow: s.deadHow, gait: s.gait, point: s.point, brace: s.brace, press: s.press, pressBtn: s.pressBtn, pushT: s.pushT, pushD: s.pushD, pushD0: this.pushRef && this.pushRef.d0, pushFeet: this.pushRef && this.pushRef.x, heelT: this.heelT, wave: this.waveT, doorOut: s.doorOut, doorIn: s.doorIn });
    let out = this.prev && this.blend < 1 ? lerpPose(this.prev, P, ease(this.blend)) : P;
    // 押されて踏みとどまる間は、足を床に留める計算（computePose）をそのまま使う（姿勢のつなぎで足が体と一緒に流れないように）
    if (s.pushT != null && out !== P) out = { ...out, legs: P.legs.map((L, i) => leg(out.legs[i].hip, { ankle: L.ankle, heel: L.heel, toe: L.toe, footA: L.footA })) };
    // その場で振り向くときは、歩きの 1 歩を重ねて足を踏み替える
    if (this.turning && (s.kind === 'idle' || s.kind === 'aim')) {
      const W = computePose('move', { phase: this.phase, run: 0, t: s.t, aimK: this.aimK, gunY: s.gunY, landT: 9, landImpact: 0, leanAcc: 0, seed: this.seed });
      const w = Math.sin(Math.PI * turnU);
      const B = lerpPose(out, W, w);
      // 構えたまま振り向くときは脚だけ踏み替える（腕と銃は構えたまま）
      out = s.kind === 'aim' ? { ...out, legs: B.legs.map((L, i) => leg(out.legs[i].hip, { ankle: L.ankle, heel: L.heel, toe: L.toe, footA: L.footA })) } : { ...B, kind: out.kind };
    }
    // 足の固定: 歩き・走りで床に着いている足は、歩幅が変わっても（加減速・歩き↔走り）床の上で動かさない。浮いた足は 0.07 秒でもとの軌道に戻す
    // 振り向きの途中も続ける（2D の描画と同じ横の倍率 f で床の上の位置を求める）
    if (s.kind === 'move') {
      const f = Math.sign(this.faceV || 1) * Math.max(0.22, Math.abs(this.faceV || 1));
      if (!this.lock) { // 歩き出し: 直前のフレームの足の位置（床の上）から固定を始める
        // 振り向きの直後は、前のフレームが横に縮めて描かれている（2D の描画と同じ倍率 max(0.22, |faceV|)）ので、その見えている位置から固定する
        const LP = this.lastPose, x0 = s.x - dx, fp = this.lastFaceScale ?? f;
        this.lock = [0, 1].map((i) => ({ c: 0, prev: LP && LP.legs ? { hx: x0 + fp * LP.legs[i].heel[0], hy: LP.legs[i].heel[1], tx: x0 + fp * LP.legs[i].toe[0], ty: LP.legs[i].toe[1] } : null }));
      }
      const lock = this.lock;
      out = { ...out, legs: out.legs.map((L, i) => {
        const lk = lock[i];
        const mk = (c) => leg(L.hip, { ankle: [L.ankle[0] + c, L.ankle[1]], heel: [L.heel[0] + c, L.heel[1]], toe: [L.toe[0] + c, L.toe[1]], footA: L.footA });
        let c = lk.c;
        const W = (Q) => ({ hx: s.x + f * Q.heel[0], hy: Q.heel[1], tx: s.x + f * Q.toe[0], ty: Q.toe[1] });
        let w = W(mk(c)); const pv = lk.prev, G = 0.012;
        if (pv && pv.hy < G && w.hy < G) c -= (w.hx - pv.hx) / f;
        else if (pv && pv.ty < G && w.ty < G) c -= (w.tx - pv.tx) / f;
        else c *= Math.exp(-dt / 0.07);
        const cm = Math.min(1, 0.3 / Math.abs(f)); if (Math.abs(c) > cm) { if (!(lk.step > 0)) lk.step = 0.14; c = clamp(c, -cm, cm); } // 床の上で 0.3m まで（振り向きの途中は横の倍率で割る）。超えたらすべらせずに踏み直す
        // 脚が届く範囲まで（届かないと脚の計算が足を持ち上げてしまい、足が床に着いたり離れたりする）
        const reach = (SKEL.thigh + SKEL.shin) * 0.995, dy = L.ankle[1] - L.hip[1];
        if (Math.abs(dy) < reach) { const mx = Math.sqrt(reach * reach - dy * dy), ax = L.ankle[0] - L.hip[0], c2 = clamp(c, -mx - ax, mx - ax); if (Math.abs(c2 - c) > 0.002 && !(lk.step > 0)) lk.step = 0.14; c = c2; }
        // 届かなくなった足は、すべらせずに小さく 1 歩踏み直す（持ち上げて、ずれを 0.14 秒で戻す）
        let lift = 0;
        if (lk.step > 0) { lk.step -= dt; const u = 1 - Math.max(0, lk.step) / 0.14; lift = 0.05 * Math.sin(Math.PI * u); c *= Math.exp(-dt / 0.04); }
        lk.c = c;
        let R = mk(c); if (lift > 0) R = leg(L.hip, { ankle: [R.ankle[0], R.ankle[1] + lift], heel: [R.heel[0], R.heel[1] + lift], toe: [R.toe[0], R.toe[1] + lift], footA: R.footA });
        lk.prev = W(R); return R;
      }) };
    } else if (this.lock) { this.lock = null; }
    // エスカレーターに乗る: 直前の足の位置から 1 歩ずつ段へ移す（先に遠い方の足、次に残りの足。床をこすらない）
    // 降りて歩き出す: 後ろの足を持ち上げてから歩きの位置へ運ぶ（1 歩。もう片方は歩きの足の固定に任せる）
    const boardOn = s.kind === 'ride' && kindBefore !== 'ride', boardOff = s.kind === 'move' && kindBefore === 'ride';
    if ((boardOn || boardOff) && this.lastPose) {
      // 直前の足の形をそのまま引き継ぐ（足首の位置と角度から、foot() の基準点 x・高さ lift を逆算）
      this.board = { t: 0, mode: boardOn ? 'on' : 'off', sgn: Math.sign(this.faceV || 1), from: this.lastPose.legs.map((L) => { const a = L.footA || 0; return { x: L.ankle[0] + Math.sin(a) * SKEL.ankleH, a, lift: L.ankle[1] - Math.cos(a) * SKEL.ankleH }; }) };
      const tg = out.legs.map((L) => L.ankle[0]);
      this.board.first = Math.abs(tg[0] - this.board.from[0].x) >= Math.abs(tg[1] - this.board.from[1].x) ? 0 : 1;
    } else if (!this.board || (this.board.mode === 'on' ? s.kind !== 'ride' : s.kind !== 'move')) this.board = null;
    if (this.board && this.board.t < BOARD_A + (this.board.mode === 'on' ? BOARD_B : 0)) {
      const bd = this.board; bd.t += dt;
      const hAt = (x) => (s.escH ? s.escH(x) : { f: x, h: 0 });
      const legs = out.legs.map((L, i) => {
        if (bd.mode === 'off' && i !== bd.first) return L;
        const tgt = L.ankle[0], fr0 = bd.from[i], fr = Math.sign(this.faceV || 1) === bd.sgn ? fr0 : { ...fr0, x: -fr0.x }; // 乗るときに振り向いたら左右を入れ替える
        const t0 = i === bd.first ? 0 : BOARD_A, len = i === bd.first ? BOARD_A : BOARD_B;
        const ul = clamp((bd.t - t0) / len, 0, 1);
        if (ul >= 1) return L;
        const uh = ease(clamp((ul - 0.15) / 0.7, 0, 1)), k = ease(ul);
        const q = hAt(lerp(fr.x, tgt, uh));
        const moved = Math.abs(tgt - fr.x) > 0.02 || Math.abs(fr.lift) > 0.02 || Math.abs(fr.a) > 0.05;
        let F = foot(q.f, fr.a * (1 - k), 'none', q.h + Math.max(0, fr.lift) * (1 - k) + (moved ? 0.07 * Math.sin(Math.PI * ul) : 0));
        const lo = Math.min(F.toe[1], F.heel[1]) - q.h; if (lo < 0) F = foot(q.f, fr.a * (1 - k), 'none', q.h + Math.max(0, fr.lift) * (1 - k) + (moved ? 0.07 * Math.sin(Math.PI * ul) : 0) - lo); // つま先・かかとは段にめり込ませない
        return leg(L.hip, F);
      });
      out = { ...out, legs };
    }
    // 止まり際の 1 歩（補間で足をすべらせず、着いている足は動かさない）
    const st = this.stop;
    if (st && st.t < st.A + (st.wide ? STOP_B : 0) && (s.kind === 'idle' || s.kind === 'aim')) {
      const { from, pl } = st, o2 = 1 - pl, F = from[pl];
      const u = ease(clamp(st.t / st.A, 0, 1)), k = ease(clamp(st.t / 0.1, 0, 1));
      const legs = [];
      // 床に着いていた足は、まず持ち上げてから前へ運ぶ（前後の動きは浮いている間だけ。床をこすらない）
      const ul = clamp(st.t / st.A, 0, 1), low0 = from[o2].y < 0.04, uh = low0 ? ease(clamp((ul - 0.15) / 0.7, 0, 1)) : u;
      const lift0 = Math.max(0, from[o2].y) * (1 - u), arc = st.moved ? (low0 ? 0.06 * Math.sin(Math.PI * ul) : 0.04 * Math.sin(Math.PI * u)) : 0;
      let F2 = foot(lerp(from[o2].x, st.land, uh), from[o2].a * (1 - u), 'none', low0 ? Math.max(lift0, arc) : lift0 + arc);
      // 前へ運んでいる間はつま先・かかとが床から 3cm 以上（床をこすらない）
      const need = 0.03 * Math.sin(Math.PI * ul), lo = Math.min(F2.toe[1], F2.heel[1]);
      if (st.moved && lo < need) F2 = foot(lerp(from[o2].x, st.land, uh), from[o2].a * (1 - u), 'none', (low0 ? Math.max(lift0, arc) : lift0 + arc) + need - lo);
      if (st.keep) F2 = foot(st.land, from[o2].a * (1 - k), from[o2].toe ? 'toe' : 'heel', Math.max(0, from[o2].y));
      legs[o2] = leg(out.legs[o2].hip, F2);
      if (st.wide && st.t > st.A) { const vl = clamp((st.t - st.A) / STOP_B, 0, 1), v = ease(clamp((vl - 0.15) / 0.7, 0, 1)); legs[pl] = leg(out.legs[pl].hip, foot(lerp(st.px, this.stance[pl], v), 0, 'none', 0.06 * Math.sin(Math.PI * vl))); }
      else legs[pl] = leg(out.legs[pl].hip, foot(F.toe ? F.cx - SKEL.toe : F.cx + SKEL.heel, F.a * (1 - k), F.toe ? 'toe' : 'heel', Math.max(0, F.y)));
      // 2 歩目の前は、腰を 1 歩目の両足の真ん中に置く
      out = { ...out, legs };
    }
    // しゃがむ⇄立つ・歩きからしゃがむ: 足の置き場所が大きく変わるので、つなぎの 0.12 秒は小さく跳んで（3.5cm）足を床から離して置き直す（床をすべらせない）
    const lowK = (k) => k === 'crouch' || k === 'aimLow', standK = (k) => k === 'move' || k === 'idle' || k === 'aim' || k === 'ride';
    if (this.prev && this.blend < 1 && ((lowK(s.kind) && standK(this.prev.kind)) || (standK(s.kind) && lowK(this.prev.kind)))) out = { ...liftPose(out, 0.035 * Math.sin(Math.PI * this.blend)), kind: out.kind };
    if (this.jumpLag > 0) out = { ...liftPose(out, -this.jumpLag), kind: out.kind };
    out.kind = s.kind;
    this.lastFaceScale = Math.sign(this.faceV || 1) * Math.max(0.22, Math.abs(this.faceV || 1));
    this.lastPose = out;
    return { pose: out, faceV: this.faceV, hem: this.hem, blink: this.blink > 0, pupil: { x: this.look.x, y: this.look.y }, glance: this.glance || 0, run, speed: this.speed, step: this.step };
  }
}

// ゲームの状態 → 動きの入力
// 注目先: 主人公は同じ階あたりの構えた敵・気づいた敵（近い順）、敵は気づいていれば主人公
function playerLook(p, game) {
  if (!game || p.state !== 'play') return null;
  let best = null, bs = 1e9;
  for (const e of game.enemies) {
    if (!e.alive || Math.abs(e.y - p.y) > 3.5 || Math.abs(e.x - p.x) > 9) continue;
    const pri = e.state === 'windup' ? 0 : e.state === 'alert' || e.state === 'cool' ? 3 : 6;
    const sc = pri + Math.abs(e.x - p.x) * 0.5; if (sc < bs && (pri < 6 || Math.abs(e.x - p.x) < 4)) { bs = sc; best = e; }
  }
  if (best) return { id: best.id, dx: (best.x - p.x) * (p.face || 1), dy: (best.y + (best.stance === 'crouch' ? 1.0 : 1.55)) - (p.y + (p.crouch ? 1.0 : 1.6)) };
  // 敵がいなければ、前 1.6m 以内のまだ取っていない書類の扉の小窓（床から 2.0m）を見上げる
  const f = p.face || 1; let door = null, dd = 1e9;
  for (const d of game.doors || []) {
    if (d.kind !== 'doc' || d.collected || Math.abs(level(d.floor) - p.y) > 0.5) continue;
    const ax = (d.x - p.x) * f; if (ax > 0.2 && ax < 1.6 && ax < dd) { dd = ax; door = d; }
  }
  return door ? { id: 'door' + door.id, door: true, dx: dd, dy: 2.0 - (p.crouch ? 1.0 : 1.6) } : null;
}
// 押す操作盤のボタン（体から見た前後 x・高さ y）。向いている側の壁の操作盤の ▲（上へ）か ▼（下へ）
function pressButton(p, face) {
  const c = p.support && p.support.kind === 'car' ? p.support.car : null; if (!c || p.pressT == null) return null;
  const up = c.target >= c.y, f = face || 1;
  return [(c.x + f * CAR_PANEL.x - p.x) * f, up ? CAR_PANEL.up : CAR_PANEL.down];
}
export function playerAnimState(p, t, game) {
  const air = !p.grounded && p.state === 'play';
  let kind = 'idle', aimTarget = 0, gunY = 1.3;
  const shooting = p.shootT != null && p.shootT < 0.45;
  if (p.state === 'dead') kind = 'dead';
  else if (p.state === 'door') kind = 'door';
  else if (p.state === 'esc') kind = 'ride';
  else if (air) kind = p.kicked && p.kickT != null ? 'kick' : 'jump';
  else if (p.crouch) { kind = shooting ? 'aimLow' : 'crouch'; gunY = 0.72; }
  else if (Math.abs(p.vx || 0) > 0.1 || (p.walkSpeed || 0) > 0.3) kind = 'move';
  else kind = shooting ? 'aim' : 'idle';
  if (shooting) aimTarget = 1;
  // エスカレーター: 体の前後 f（m）の位置にある段の上面の高さ（立っている点からの差）
  let escH = null;
  if (p.state === 'esc' && p.esc) { const e = p.esc, dxU = e.xTop - e.xBot, u0 = p.escU ?? 0; const N = ESC_STEPS, ph = e.ph || 0;
    const fOf = (u) => (u - u0) * dxU / p.face;
    const hAt = (f) => { const u = clamp(u0 + p.face * f / dxU, 0, 1); return FLOOR_H * (u - u0) + escTread(e, u); };
    // 足の裏（かかと 0.06m・つま先 0.17m）が 1 段の上面に収まるように前後をずらす
    escH = (f) => { const u = u0 + p.face * f / dxU; const hi = (Math.ceil(u * N - ph - 1e-9) + ph) / N, lo = hi - 1 / N;
      const a = Math.min(fOf(lo), fOf(hi)), b = Math.max(fOf(lo), fOf(hi)); f = clamp(f, a + SKEL.heel + 0.02, b - SKEL.toe - 0.02);
      return { f, h: Math.max(hAt(f - SKEL.heel), hAt(f), hAt(f + SKEL.toe)) }; }; }
  // 扉に入るとき: 取っ手（扉の右側）の方を向き、取っ手の位置を体の座標で渡す
  // 引き戸が半分ほど開いたところ（t=0.92）で手を離し、0.1 秒かけて下ろす
  let face = p.face, knob = null, knobW = 1;
  if (p.state === 'door' && p.door && p.t >= 0.55) { face = 1; const tk = Math.max(p.t, 0.92); knob = [p.door.x + DOOR_KNOB.x - doorOpenAmount(tk) * DOOR_KNOB.slide - p.x, DOOR_KNOB.y]; knobW = 1 - ease(clamp((0.92 - p.t) / 0.1, 0, 1)); }
  // 出てくるとき: 後ろ手を取っ手へ伸ばし（t 0.22→0.12）、引き戸が閉まるあいだ取っ手について行き、閉まり切ったら離す
  else if (p.state === 'door' && p.door && p.t < 0.3) { const f = p.face || 1, dp = doorDepth(p.t), k = 1 - 0.16 * dp; // 2D は奥ほど足元を中心に縮めて描くので、その分を戻した位置を手の目標にする
    knob = [(p.door.x + DOOR_KNOB.x - doorOpenAmount(p.t) * DOOR_KNOB.slide - p.x) * f / k, (DOOR_KNOB.y - 0.12 * dp) / k]; knobW = ease(clamp((0.22 - p.t) / 0.1, 0, 1)); } // 0.1 秒かけて手を伸ばし、閉まり始めにつかむ。離すのは扉から出た後の姿勢のつなぎ（0.12 秒）に任せる
  const look = playerLook(p, game);
  return { x: p.x, face, knob, knobW, look, deadHow: p.state === 'dead' ? p.deadCause : null, wall: p.state === 'play' && p.grounded && !p.crouch && p.pushWall === p.face, wallX: wallDist(p), kind, air, vy: p.vy, aimTarget, gunY, shootT: p.shootT, hitT: p.hitT, airT: p.airT, kickT: p.kickT, deadT: p.t, escDir: p.escDir, escH, jumpH: air ? p.y - (p.fallFrom ?? p.y) : 0, t, doorOut: p.state === 'door' && p.t < 0.55, doorIn: p.state === 'door' && p.t >= 0.55 ? clamp((1.1 - p.t) / 0.3, 0, 1) : 0, press: p.pressT != null && p.pressT < PRESS_LEN && p.state === 'play' ? p.pressT / PRESS_LEN : null, pressBtn: pressButton(p, face), calm: p.state === 'play' && p.grounded && !p.crouch };
}
// 押している壁の面までの距離（m）。建物の外壁は x=0・W、動いているかごの中は扉の内側の面（扉の厚み 0.1m の半分だけ内側）
function wallDist(p) {
  const c = p.support && p.support.kind === 'car' ? p.support.car : null;
  if (c && c.state === 'moving') return Math.max(0.15, (c.x + p.face * (CAR_W / 2 - 0.05) - p.x) * p.face);
  return Math.max(0.15, p.face > 0 ? W - p.x : p.x);
}
export function enemyAnimState(e, game, t) {
  let kind = 'idle', aimTarget = 0, gunY = 1.35, aimForce;
  if (!e.alive) kind = 'dead';
  else if (e.state === 'spawn') kind = 'move';
  else if (e.stance === 'crouch') {
    const low = e.lowShot && (e.state === 'windup' || e.state === 'cool');
    kind = low || e.state === 'windup' ? 'aimLow' : 'crouch';
    gunY = low ? 0.42 : 0.72;
    aimTarget = kind === 'aimLow' ? 1 : 0;
    if (e.state === 'windup') aimForce = clamp(1 - Math.max(0, e.t) / game.D.windup, 0, 1);
  } else if (e.moving) { kind = 'move'; aimTarget = e.state === 'alert' ? 0.0 : 0; }
  else if (e.state === 'windup') { kind = 'aim'; aimForce = clamp(1 - Math.max(0, e.t) / game.D.windup, 0, 1); }
  else if (e.state === 'cool') { kind = 'aim'; aimTarget = 1; }
  else if (e.state === 'alert') { kind = 'idle'; aimTarget = 0; }
  return { x: e.x, face: e.dir, kind, air: !e.grounded, vy: e.vy, aimTarget, aimForce, gunY, shootT: e.shootT, hitT: e.hitT, deadT: e.deadT, fallFwd: !e.alive && !!e.hitDir && e.hitDir === e.dir, slide: !e.alive && e.hitDir ? e.hitDir * 0.55 * (1 - Math.exp(-(e.deadT || 0) * 7)) : 0, t: t + e.id * 1.7, calm: e.alive && e.state === 'patrol' && !e.moving,
    etype: e.type, deadHow: !e.alive ? e.how : null, gait: e.boss ? GAIT.boss : GAIT[e.type] || GAIT[0],
    look: e.alive && (e.state === 'alert' || e.state === 'windup' || e.state === 'cool') && game.player && game.player.state === 'play' ? { dx: (game.player.x - e.x) * e.dir, dy: (game.player.y + (game.player.crouch ? 1.0 : 1.6)) - (e.y + (e.stance === 'crouch' ? 1.0 : 1.55)) } : null,
    point: e.alive && e.type === 1 && e.spotAt != null && game.time - e.spotAt < POINT_LEN && e.state !== 'windup' && e.stance !== 'crouch' ? (game.time - e.spotAt) / POINT_LEN : null,
    brace: e.alive && e.type === 2 && e.state !== 'patrol',
    pushT: e.alive && e.boss && e.hitT != null && e.hitT < 0.6 ? e.hitT : null, pushD: 0.25 - Math.abs(e.pushX || 0) };
}
