// 歩く敵（ウォーカー）の脚の動き。2D の描画（2d/sprites2d.js）・3D の描画（3d/chars3d.js）・計測（tests/motion.mjs）が同じ式を使う。
// 座標: 体の中心からの相対位置。f は進む向きを正とした前後、y は上を正（天井を歩く時は描画側で反転）。
// 2026-12-09 作り直し: 接地中の足は地面に固定（体に対して進む速さと同じ速さで後ろへ）、足ごとに真下の地面の高さへ置く、
// 空中の姿勢とは地面からの高さで混ぜる、向きの反転は 0.35 秒かけて振り向く。
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => t * t * (3 - 2 * t);

export const WALKER_GAIT = {
  A: 0.4,                 // 歩幅の半分（足が腰の前後に出る量）
  SLOPE_UP: 0.35, SLOPE_DOWN: 0.1,   // 坂での歩幅の増減（上りの傾き 1 で 35% 狭く、下りで 10% 広く）
  DUTY: 0.42,               // 1 周期のうち接地している割合。0.42 は両足が浮く瞬間のある小走り（2026-12-09: 速さ 3.2・脚 0.86 はフルード数 1.2 で、
                           // 歩き〈0.5 未満〉ではなく走りの速さ。前の 0.55〈歩き〉は 1 秒 4.4 歩のせかせかした足運びだった）
  BOB: 0.025,              // 走りの上下動の半分（接地の真ん中で 0.05 沈み、両足が浮く時に元の高さ。上へは上げない＝足が届かなくならない）
  H: 0.16,                 // 足を上げる高さ
  HIP: 0.8,                // 体の中心から地面までの高さ（ルールの e.y = 地面 + 0.8）
  REACH: 0.86,             // 腰から足までの最大の長さ
  TURN: 0.35,              // 振り向きにかける秒数
  TAKEOFF_HOLD: 2,         // 跳ぶ瞬間に足を地面に残す tick 数（体だけが先に上がる）
  TAKEOFF_MAX: 0.17,       // 跳ぶ・着地のつなぎの間の、体に対する足の動きの上限（単位/tick）
  STEP: 0.18,              // 振り向きの踏み替え 1 歩の秒数（ふつうの振り出し約 0.2 秒に近く）
  REACH_TURN: 0.55,        // 振り向きの間、地面に残した足が腰からこれ以上離れたら踏み出す
  legs: [[0, 0.16], [0.5, -0.14]],      // [位相のずれ（周期の割合）, 腰の横位置（絵の座標）]
  // ルールの e.walk は「進んだ距離 × 3」。描画は補間した位置 x に合わせて距離を戻す（tick の途中でも足が滑らない）
  dist(e, x) { return (e.walk || 0) / 3 - Math.abs(e.x - x); },
  ground(e, g, wx) { return e.anchor === 'c' ? g.ceilAt(wx) : g.floorAt(wx); },
  // 向き: 進む向きへ TURN 秒かけて体を回す（角度 0＝左向き、π＝右向き。真横から見た幅は cos で細くなる＝振り向き）。st は敵ごとの描画の状態
  facing(e, st, dt) {
    const want = e.vx < 0 ? 0 : e.vx > 0 ? Math.PI : (st.ang ?? 0);
    if (st.ang === undefined) st.ang = want;
    const step = (Math.PI / this.TURN) * dt;
    st.ang = clamp(st.ang + clamp(want - st.ang, -step, step), 0, Math.PI);
    return Math.cos(st.ang);
  },
  // flat=true は 2D（2 本の脚が絵の上で左右にずれて並ぶので、足元の地面も腰の横位置 hx の分ずらして取る）
  pose(e, g, x, y, st, dt, flat = false) {
    const dir = e.anchor === 'c' ? -1 : 1, fc = this.facing(e, st, dt);
    const sgn = fc >= 0 ? 1 : -1;
    // 坂で歩幅を変える（12/10、見た目だけ。ルールの速さは一定）: 上り坂は歩幅を最大 35% 狭めて歩数を増やし、下り坂は最大 10% 広げる。
    // 歩幅は 1 秒 2（割合）までの速さで寄せ、周期の位相は自分で積む（歩幅が変わっても位相が跳ばない）。接地中の足の滑りは tests/motion.mjs の slopeStride で計る
    const d = this.dist(e, x), sv = e.vx > 0 ? 1 : e.vx < 0 ? -1 : 0;
    const slope = sv ? dir * (this.ground(e, g, x + sv * 0.6) - this.ground(e, g, x - sv * 0.6)) / 1.2 : 0;   // 進む向きの上りが正
    const asT = 1 - this.SLOPE_UP * clamp(slope, 0, 1) + this.SLOPE_DOWN * clamp(-slope, 0, 1);
    if (st.as === undefined) st.as = asT; st.as += clamp(asT - st.as, -2 * Math.min(dt, 0.1), 2 * Math.min(dt, 0.1));
    const A = this.A * st.as, K = this.DUTY / (2 * A);
    if (st.ph === undefined || st.pd === undefined || Math.abs(d - st.pd) > 2) st.ph = d * K; else st.ph += (d - st.pd) * K;
    st.pd = d; st.slope = slope;
    const lift = this.H * clamp(Math.abs(e.vx) * 40, 0, 1);
    const cr = (e.crouch > 0 ? 0.22 * Math.min(1, (13 - e.crouch) / 5) : 0) + ((e.land || 0) / 12) * 0.16;
    // 地面からの高さ（跳んでいる時だけ正）→ 空中の姿勢の混ぜ具合
    const gb = this.ground(e, g, x), above = Math.max(0, dir * (y - gb) - this.HIP);
    // 空中の姿勢へは 0.14 秒（9 フレーム）より速く変えない。着地の前は地面に近づくにつれて脚を伸ばし始める
    const airWant = clamp(above / 0.9, 0, 1);
    if (st.air === undefined) st.air = airWant;
    const am = 7 * Math.min(dt, 0.1); st.air += clamp(airWant - st.air, -am, am);
    const air = st.air;
    const legs = this.legs.map(([off, hx]) => {
      const u = (((st.ph + off) % 1) + 1) % 1;
      let f, up = 0, stance = u < this.DUTY;
      if (stance) f = A - 2 * A * (u / this.DUTY);
      let gy;
      if (!stance) {
        const s = (u - this.DUTY) / (1 - this.DUTY); f = -A + 2 * A * smooth(s);
        // 振り出しは着く場所の地面の高さを先に見る（2026-12-09）: 蹴り出した所と着く所の地面の高さを結び、
        // 途中の地面（段差）を越えるだけ足を高く上げる。足の下の地面を毎フレーム追わないので、段差の上で足が飛ばない
        const hxw = flat ? fc * hx : 0, x0 = x + fc * (u - this.DUTY) / K, x1 = x - fc * (1 - u) / K;
        const w0 = x0 + fc * A + hxw, w1 = x1 - fc * A + hxw, G0 = this.ground(e, g, w0), G1 = this.ground(e, g, w1);
        let clear = 0; for (let k = 1; k < 5; k++) { const q = k / 5; clear = Math.max(clear, dir * (this.ground(e, g, w0 + (w1 - w0) * q) - (G0 + (G1 - G0) * smooth(q))) + 0.08); }
        gy = G0 + (G1 - G0) * smooth(s);
        up = Math.max(lift, clear * clamp(Math.abs(e.vx) * 40, 0, 1)) * Math.sin(Math.PI * s);
      }
      const wx = x - fc * f + (flat ? fc * hx : 0);      // 足の真下（世界の x）
      return { f, hx, u, stance, up, wx, gy, ts: -1 };
    });
    // 振り向きの踏み替え: 振り向く間は足を地面に残したまま体だけを回し、1 本ずつ（STEP 秒で）振り向いた後の位置へ踏み替える。
    // 1 本目は振り向き始めに、2 本目は振り向きの半分か、足が腰から離れすぎた時（REACH_TURN）に踏み出す。踏み替えた足は振り向いた後の向きで歩く。
    // 振り向きが終わっても踏み替えの途中の足は最後まで踏む（位置が飛ばない）。空中・跳ぶ時は従来どおり
    const turning = Math.abs(fc) < 0.999 && st.air < 0.01 && !(e.jump > 0);
    if (turning && !st.tw) st.tw = { s0: st.lastSgn ?? sgn, w: legs.map((l, i) => (st.lastW ? st.lastW[i] : l.wx)), s: [-1, -1] };
    if (st.tw) {
      const T = st.tw, p = clamp((1 - fc * T.s0) / 2, 0, 1), hipX = (i) => x + (flat ? fc * legs[i].hx : 0);
      const fcF = Math.abs(fc) < 0.999 ? (e.vx < 0 ? 1 : e.vx > 0 ? -1 : -T.s0) : fc;
      legs.forEach((l, i) => {
        const tgt = x - fcF * l.f + (flat ? fcF * l.hx : 0);   // 向き終わる向き（途中で引き返した時は元の向き）での足の位置
        const other = T.s[1 - i];
        if (T.s[i] < 0 && (other < 0 || other >= 1) && (i === 0 ? true : p >= 0.5 || Math.abs(T.w[i] - hipX(i)) > this.REACH_TURN || !turning)) T.s[i] = 0;
        if (T.s[i] >= 0 && T.s[i] < 1.5) T.s[i] = Math.min(1.5, T.s[i] + Math.min(dt, 0.1) / this.STEP);
        const s = T.s[i]; l.ts = Math.min(1, Math.max(0, s));
        if (s >= 1) {   // 踏み替えた後は歩きの周期へ戻す。戻る最初の 0.09 秒は高さ（振り出しの持ち上げ）を混ぜて足が飛ばないように
          const b = smooth(Math.min(1, (s - 1) / 0.5)), gyW = l.gy !== undefined ? l.gy : this.ground(e, g, tgt);
          l.wx = tgt; l.gy = this.ground(e, g, tgt) + (gyW - this.ground(e, g, tgt)) * b; l.up *= b; if (b < 1) l.stance = l.stance && b >= 1;
          return;
        }
        l.stance = s < 0; l.gy = undefined;
        l.wx = s < 0 ? T.w[i] : T.w[i] + (tgt - T.w[i]) * smooth(s);
        l.up = s > 0 ? Math.max(this.H * 0.9 * Math.sin(Math.PI * s), l.up * smooth(s)) : 0;
      });
      if (!turning && T.s[0] >= 1.5 && T.s[1] >= 1.5) st.tw = null;
    }
    st.lastW = legs.map((l) => l.wx); st.lastSgn = sgn;
    // 体の高さ: 2 本の足の地面の平均が体の真下より低ければ、半分だけ体を下げる（下り坂・段差）
    const gs = legs.map((l) => dir * ((l.gy !== undefined ? l.gy : this.ground(e, g, l.wx)) - y));
    const mean = (gs[0] + gs[1]) / 2;
    // さらに低い方の足が届かない時は、届くところまで体を下げる（最大 0.4）
    const reachDy = Math.min(gs[0], gs[1]) + 0.1 + this.REACH - (0.02 - cr);
    const want = clamp(Math.min((mean + this.HIP) * 0.5, reachDy), -0.4, 0.08) * (1 - air);
    // 段差で目標が急に変わっても体が 1 フレームで飛ばないよう、1 秒 3 単位までの速さで寄せる
    if (st.bdy === undefined) st.bdy = want;
    const mv = 3 * Math.min(dt, 0.1); st.bdy += clamp(want - st.bdy, -mv, mv);
    const bodyDy = st.bdy;
    // 走りの上下動: 1 周期に 2 回（足ごと）。接地の真ん中で低く、両足が浮く時に高い。止まる・空中では消す
    const u0 = (((st.ph) % 1) + 1) % 1, run = clamp(Math.abs(e.vx) * 30, 0, 1) * (1 - air);
    const bob = -this.BOB * (1 + Math.cos(2 * Math.PI * 2 * (u0 - this.DUTY / 2))) * run;
    const by = 0.02 - cr + bodyDy + bob;
    const hipY = by - 0.1;
    const out = legs.map((l, i) => {
        let fy = gs[i] + l.up;
        fy = Math.max(fy, hipY - this.REACH);                         // 届かない時は脚を伸ばしきる
        const ay = by - 0.6 + Math.min(0.2, (e.jump || 0) * 0.01);   // 空中: 足をたたむ（少し前へ）
        const f = l.f + (0.1 - l.f) * air, yy = fy + (ay - fy) * air;
        const stance = l.stance && air === 0 && l.up === 0;
        // ox: 足の世界の x（体の中心から）。振り向きの間は踏み替えで決めた位置、ふだんは fc * (hx - f)（2D）
        const ox = (l.wx - x) * (1 - air) + (flat ? fc * (l.hx - f) : -fc * f) * air;
        return { f, hx: l.hx, y: yy, stance, ground: stance && fy === gs[i], ox, ts: l.ts };   // ground=false で stance=true は「地面に届かず浮いている」
      });
    // 跳ぶ瞬間の足（2026-12-10）: 蹴り出しの最初の TAKEOFF_HOLD tick は接地していた足を世界の位置に残し（体だけが先に上がる）、
    // 跳ぶ・着地のつなぎの間は、体に対する足の動きを 1 tick あたり TAKEOFF_MAX 単位までにして、残した足を追いつかせる
    const jt = e.jump || 0, held = [false, false], tr = (jt > 0 && jt <= 12) || (e.land || 0) > 0, P = st.fp;
    if (P && tr && dt > 0) {
      const k = Math.min(dt, 0.1) * 60, hold = jt > 0 && jt <= this.TAKEOFF_HOLD;
      out.forEach((l, i) => { const q = P.l[i]; if (!q) return;
        if (hold && q.ground) { l.ox = q.ox - (x - P.x); l.y = q.y - dir * (y - P.y); l.stance = false; l.ground = false; held[i] = true; return; }
        const dx = l.ox - q.ox, dy = l.y - q.y, d = Math.hypot(dx, dy), m = this.TAKEOFF_MAX * k;
        if (d > m) { l.ox = q.ox + dx * m / d; l.y = q.y + dy * m / d; l.ground = false; l.stance = false; } });
    }
    if (dt > 0) st.fp = { x, y, l: out.map((l, i) => ({ ox: l.ox, y: l.y, ground: (l.ground && jt === 0) || held[i] })) };
    return { fc, sgn, by, air, legs: out };
  },
  // 世界座標の足（計測用）。st は敵ごとの状態（Map などで持つ）、a は補間の割合
  feet(e, g, st, a = 1, dt = 1 / 60) {
    const x = e.px + (e.x - e.px) * a, y = e.py + (e.y - e.py) * a;
    const dir = e.anchor === 'c' ? -1 : 1, p = this.pose(e, g, x, y, st, dt, true);
    const r = p.legs.map((l) => ({ x: x + l.ox, y: y + dir * l.y, ground: l.ground, stance: l.stance }));
    r.fc = p.fc; r.sgn = p.sgn; return r;
  },
  // 一定の速さで平らな地面を歩いた時、接地中に足が体に対して後ろへ動く量 ÷ 体が進む量（1 で足すべりなし。負は足が前へ滑る）
  strideRatio(v = 3.2 / 60) {
    const g = { floorAt: () => 0, ceilAt: () => 18 };
    const e = { vx: -v, walk: 0, jump: 0, x: 0, px: 0, y: this.HIP, py: this.HIP, anchor: 'f' }, st = {};
    let rel = 0, body = 0, prev = null;
    for (let i = 0; i < 2000; i++) {
      const p = this.pose(e, g, e.x, e.y, st, 1 / 60, true), l = p.legs[0];
      if (prev && prev.ground && l.ground) { rel += prev.f - l.f; body += v; }
      prev = l; e.px = e.x; e.x -= v; e.walk += v * 3;
    }
    return rel / body;
  },
};

// 小型機の描画の向き: 速度の向き（ルールの e.ang）へ、1 秒 1440 度（60fps で 1 フレーム 24 度）までの速さで寄せる。
// ルールの向き・当たり判定は変えない（見た目だけ）。st は敵ごとの描画の状態
export const TURN_RATE = (24 * Math.PI / 180) * 60;
export function drawAngle(e, st, dt) {
  const want = e.ang || 0;
  if (st.da === undefined) st.da = want;
  let d = want - st.da; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
  const m = TURN_RATE * Math.min(dt, 0.1);
  st.da += d > m ? m : d < -m ? -m : d;
  return st.da;
}
