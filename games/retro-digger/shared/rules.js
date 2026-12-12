// 2D と 3D で共通のルール: 膨張・ポンプ・岩の状態遷移・得点。
// 位置・経路・当たりの形はモードごとに違うので、ここでは「状態と時間」だけを扱う。
// すべてゲーム時間（一時停止中は進まない dt の積算）で動く。描画フレーム数には依存しない。
import { RULES, rockScore } from './config.js';

// ---------- 乱数（決定的。テストと再現のため） ----------
export function makeRng(seed = 12345) {
  let s = seed >>> 0 || 1;
  const next = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  return { next, range: (a, b) => a + (b - a) * next(), int: (n) => Math.floor(next() * n), get seed() { return s; } };
}

// ---------- 膨張（敵 1 体ぶん） ----------
// stage 0 = 通常。1..max-1 = 膨張して足止め中（接触しても安全）。max に達すると破裂。
export function makeInflate() { return { stage: 0, sinceAir: 0, deflAcc: 0, attached: false, popped: false }; }

// 送気 1 回。戻り値 'air' | 'pop'
export function inflateAir(inf, max) {
  if (inf.popped) return 'pop';
  inf.stage = Math.min(max, inf.stage + 1);
  inf.sinceAir = 0; inf.deflAcc = 0;
  if (inf.stage >= max) { inf.popped = true; return 'pop'; }
  return 'air';
}

// 時間経過。接続中は縮まない（送気しなくても、つないでいる間は止まったまま）。
// 戻り値: 'deflate'（1 段階縮んだ）| 'recovered'（0 に戻った）| null
export function inflateUpdate(inf, dt) {
  if (inf.stage <= 0 || inf.popped) return null;
  inf.sinceAir += dt;
  if (inf.attached || inf.sinceAir < RULES.deflateDelay) return null;
  inf.deflAcc += dt;
  if (inf.deflAcc >= RULES.deflateStep) {
    inf.deflAcc -= RULES.deflateStep;
    inf.stage--;
    return inf.stage === 0 ? 'recovered' : 'deflate';
  }
  return null;
}
// 復帰直前（残り 1 段階で、次の収縮が近い）か
export const inflateRecovering = (inf) => inf.stage > 0 && inf.stage <= RULES.recoverWarnStages && !inf.attached && inf.sinceAir >= RULES.deflateDelay;
// 0..1 の膨らみ具合（描画用）。縮む途中もなめらかに
// 空気を 1 回入れた直後の弾み（0.2 秒で 0 → 1 → 0 の膨らみ。段が瞬間的に切り替わるだけで押した手応えが無かった）
export function airPunch(inf) {
  if (!inf || inf.stage <= 0 || !inf.attached || inf.sinceAir >= 0.2) return 0;
  return Math.sin(inf.sinceAir / 0.2 * Math.PI) * 0.09;
}
// まばたき（12/9: 主人公 7.1 秒・敵 2.6 秒ごとの一定の間隔で、一瞬で閉じて開いていた）。
// 3.6 秒ごとの区切りの中で、seed と区切りから決まるばらばらの時刻に 1 回（間隔 0.8〜6.4 秒、平均約 3 秒・人は 1 分に 15〜20 回）、2 割は 2 回続ける。
// 閉じるのに 0.05 秒、閉じたまま 0.03 秒、開くのに 0.08 秒。返り値は目の開き 0（閉）〜1（開）
const BLINK_SLOT = 3.6, B_CLOSE = 0.05, B_HOLD = 0.03, B_OPEN = 0.08;
const hash01 = (a, b) => { let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x27d4eb2f); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
function blinkShape(d) { // d: まばたき開始からの秒
  if (d < 0) return 1; if (d < B_CLOSE) return 1 - d / B_CLOSE; d -= B_CLOSE;
  if (d < B_HOLD) return 0; d -= B_HOLD; if (d < B_OPEN) { const k = d / B_OPEN; return k * k * (3 - 2 * k); } return 1;
}
export const BLINK_LEN = B_CLOSE + B_HOLD + B_OPEN;
export function blinkOpen(t, seed = 0) {
  const sd = Math.floor(seed * 1000);
  let open = 1;
  for (const k of [Math.floor(t / BLINK_SLOT), Math.floor(t / BLINK_SLOT) - 1]) {
    const at = k * BLINK_SLOT + 0.4 + hash01(k, sd) * (BLINK_SLOT - 0.8);
    open = Math.min(open, blinkShape(t - at));
    if (hash01(k, sd + 7) < 0.2) open = Math.min(open, blinkShape(t - at - BLINK_LEN - 0.06)); // 2 回続ける
  }
  return open;
}
// やられの動き（12/9: 主人公は揺れ→一定の速さで縮んで回るだけ、岩では 1 コマでぺしゃんこ、敵も 1 コマで平らになっていた）。
// deathPose(k): 敵・炎にやられた主人公。k は秒。① 衝撃 0〜0.12 秒: 後ろへはじかれ、横に縮み縦に伸びる（ばね）
// ② よろめき 0.12〜0.7 秒: 振れ幅が減っていく揺れ ③ 崩れ 0.7 秒〜: ゆっくり始まって速まる縮みと回転
// やられの顔のつなぎ（自走 145 回目: やられた 1 コマ目で、目が × に・ランプ・つば・手・鼻・頬が一度に変わっていた）。
// k は秒。shock: 見開いた目（0〜0.12 秒は 1、0.22 秒で 0）、cross: × の目（0.1〜0.25 秒で 0 → 1）、
// lamp: ランプの明るさ（0.35 秒まで消えかけて点滅し、その後は消える）、fling: 手が開いて上へ放り出される（0〜0.2 秒）
export function deathFace(k) {
  const c = (x) => Math.min(1, Math.max(0, x)), kk = Math.max(0, k || 0);
  const shock = kk < 0.12 ? 1 : c(1 - (kk - 0.12) / 0.1), cross = c((kk - 0.1) / 0.15);
  const lamp = kk >= 0.35 ? 0 : (1 - kk / 0.35) * (Math.sin(kk * 95) > -0.3 ? 1 : 0.25);
  const fl = c(kk / 0.2); return { shock, cross, lamp, fling: fl * fl * (3 - 2 * fl) };
}
export function deathPose(k) {
  const ss = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  const hit = Math.min(1, k / 0.12), spring = Math.exp(-k * 9) * Math.sin(k * 38); // 衝撃のばね（0 から始まる）
  const dx = -0.14 * Math.sin(hit * Math.PI / 2) * (1 - ss((k - 0.5) / 0.4) * 0.5);
  const sq = 0.16 * spring;
  const sway = k > 0.12 ? Math.sin((k - 0.12) * 20) * 0.28 * Math.exp(-(k - 0.12) * 2.2) : 0;
  const c = ss((k - 0.7) / 0.9);
  return { dx, sx: 1 - sq, sy: 1 + sq, rot: sway + c * 4.2, scale: 1 - c * 0.78 };
}
// crushPose(k): 岩につぶされる（主人公・敵）。0.06 秒で平らへ（行き過ぎて 0.22 まで）→ はね返って揺れながら 0.32 に落ち着く
export function crushPose(k) {
  if (k < 0.06) { const a = k / 0.06; return { sx: 1 + 0.45 * a, sy: 1 - 0.78 * a }; }
  const b = k - 0.06, w = Math.exp(-b * 10) * Math.cos(b * 45);
  return { sx: 1.35 + 0.1 * w, sy: 0.32 - 0.1 * w };
}
// 通り抜けの出入り（12/9: 速さが一定で、土に入る・出る瞬間に加速も減速もなかった）
// ghostEase(t): 通り抜けを始めて t 秒の速さの倍率。GHOST_EASE 秒でなめらかに 0.15 → 1（ゆっくり沈み込んでから進む）
export const GHOST_EASE = 0.35;
export function ghostEase(t) { const x = Math.min(1, Math.max(0, t / GHOST_EASE)); return 0.15 + 0.85 * x * x * (3 - 2 * x); }
// ghostBrake(d, near): 実体に戻れるセルの中心へ近づいているとき、残り d（near で正規化）に応じて減速（最低 0.3）
export function ghostBrake(d, near) { const x = Math.min(1, Math.max(0, d / near)); return 0.3 + 0.7 * x * x * (3 - 2 * x); }
// emergePose(k): 土から出た（land）k 秒後の伸び縮み。出た瞬間は縦に伸び → 0.07 秒でつぶれ → 揺れながら 1 へ
export function emergePose(k) { const w = Math.exp(-k * 9) * Math.cos(k * 24); return { sx: 1 - 0.22 * w, sy: 1 + 0.3 * w }; }
// 操作への反応（12/9: 押して 1 フレームで動き出すが、速さも姿勢も最初から一定で、踏み出しも止まりの勢いもなかった）
// responsePose(go, still): go は動き始めてからの秒、still は止まってからの秒（動いている間は 0）。
// 踏み出し: 押した次のコマから前へ倒れ込み（0.08 秒で最大）、少し沈んで蹴る → 0.3 秒で元へ。
// 止まり: 勢いで前へのめってから、揺り戻して落ち着く（0 から始まる減衰ばね）。反応の速さ（1 フレーム）は変えない
export function responsePose(go, still) {
  const kick = go > 0 ? (1 - Math.exp(-go * 40)) * Math.exp(-go * 9) : 0;
  const halt = still > 0 && still < 0.8 ? Math.sin(still * 24) * Math.exp(-still * 9) : 0;
  return { lean: 0.32 * kick + 0.16 * halt, sy: 1 - 0.1 * kick + 0.03 * halt, kick, halt };
}
// 動き始め・止まりの時間を数える（12/9 自走 133 回目: 敵は動き出しも止まりも 1 コマで、勢いがなかった）。
// s: 状態の入れ物、moving: 今動いているか、t: 秒。返り値 { go, still }（responsePose にそのまま渡す）。間が 0.2 秒以上空いたら数え直す
export function motionTrack(s, moving, t) {
  if (s.t === undefined || t < s.t || t - s.t > 0.2) { s.t = t; s.m = moving; s.since = t - 9; return { go: moving ? 9 : 0, still: moving ? 0 : 9 }; }
  s.t = t; if (moving !== s.m) { s.m = moving; s.since = t; }
  const d = t - s.since; return { go: moving ? Math.max(1e-3, d) : 0, still: moving ? 0 : Math.max(1e-3, d) };
}
// 敵の列（12/9: 敵どうしが重なって描かれていた。2D で 1 フレーム平均 5 組）。
// queueHold: 進む向き (ux, uy) のすぐ前（gap 以内・横 side 以内）に実体の敵がいれば、その tick は進まず足踏みして待つ。
// 向かい合って進む相手とはすれ違う（譲り合いで止まらない）。QUEUE_WAIT 秒待っても空かなければ 0.6 秒だけ重なって追い越す（詰まり防止）
export const QUEUE_WAIT = 0.8;
export function queueHold(e, list, ux, uy, pos, gap, side, dt) {
  if (e.qPass > 0) { e.qPass -= dt; return false; }
  const [x, y] = pos(e);
  for (const o of list) {
    if (o === e || !o.alive || o.state === 'ghost' || o.state === 'ghostWarn' || o.state === 'pop' || o.state === 'crushed') continue;
    const [ox, oy] = pos(o), ax = (ox - x) * ux + (oy - y) * uy, lat = Math.abs((ox - x) * uy - (oy - y) * ux);
    if (ax <= 0.05 * gap || ax >= gap || lat >= side) continue;
    if (o.state === 'walk' && o.mvx !== undefined && o.mvx * ux + o.mvy * uy < -0.5) continue;
    e.qT = (e.qT || 0) + dt;
    if (o.state === 'walk' && (o.cHold || o.qHeld)) { e.qHeld = true; e.qT = 0; return true; }
    e.qHeld = false; /* 自走 138 回目: 主人公の手前で待つ列は追い越さない */
    if (e.qT > QUEUE_WAIT) { e.qT = 0; e.qPass = 0.6; return false; }
    return true;
  }
  e.qT = 0; e.qHeld = false; return false;
}
// crowdHold（12/9 自走 138 回目）: 主人公のすぐそば（near 以内）に、自分より主人公に近い歩く敵が max 体いれば、
// 主人公へ近づく一歩を止めてその手前で足踏みして待つ（主人公の上に何体も重なって描かれていた。2D の重なる組は 1 フレーム 3.6 組）。
// 数えるのは walk の敵だけ（膨らませ中の敵がいても、ほかの敵は近づける＝ポンプ中に横から来る危うさは残す）。遠ざかる一歩は止めない
export function crowdHold(e, list, hx, hy, pos, ux, uy, near, max = 1) {
  e.cHold = false;
  const [x, y] = pos(e), d = Math.hypot(x - hx, y - hy);
  if ((hx - x) * ux + (hy - y) * uy <= 0 || d > near * 1.6) return false;
  let n = 0;
  for (const o of list) {
    if (o === e || !o.alive || o.state !== 'walk') continue;
    const [ox, oy] = pos(o), od = Math.hypot(ox - hx, oy - hy);
    if (od < near && (od < d - 1e-6 || (Math.abs(od - d) <= 1e-6 && o.id < e.id))) n++;
  }
  if (n >= max) return (e.cHold = true);
  /* 手前で待つ敵（別の通路から来たもの）に近づいて重ならない: 0.8·near 以内の待つ敵へ向かう一歩も止める */
  for (const o of list) {
    if (o === e || !o.alive || o.state !== 'walk' || !(o.cHold || o.qHeld)) continue;
    const [ox, oy] = pos(o);
    if (Math.hypot(ox - x, oy - y) < 0.8 * near && (ox - x) * ux + (oy - y) * uy > 0) return (e.cHold = true);
  }
  return false;
}
// spreadOffsets: 重なった敵を見た目だけ押し離す目標のずれ（セル単位）。R より近い相手から (R-d)/R*max ずつ離れる。
// ほぼ同じ位置の 2 体は進む向き（なければ x 軸）に沿って、番号の小さい方を前へ。ずれは max で頭打ち。当たり判定・経路には使わない
// 12/9 自走 135 回目: 3 体以上が集まると頭打ちのせいで並びが詰まり半分重なっていた → 近くの数が多いほど頭打ちを広げる（最大 2.2 倍）。
// open(e) → (dx, dy) => その向きが開いているか、を渡すと、土の壁へはみ出す向きのずれを消し通路の向きへ回す（2D は描画側で通路の辺を見て渡す）
export function spreadOffsets(list, pos, R = 0.75, max = 0.3, open = null) {
  const out = new Map();
  for (const e of list) {
    const [x, y] = pos(e); let ox = 0, oy = 0, near = 0;
    for (const o of list) {
      if (o === e) continue;
      const [qx, qy] = pos(o); let dx = x - qx, dy = y - qy; const d = Math.hypot(dx, dy);
      if (d >= R) continue;
      near++;
      if (d < 0.02) { const ax = e.mvx ?? o.mvx ?? 1, ay = e.mvy ?? o.mvy ?? 0, n = Math.hypot(ax, ay) || 1, sg = (e.id ?? 0) < (o.id ?? 0) ? 1 : -1; dx = ax / n * sg; dy = ay / n * sg; }
      else { dx /= d; dy /= d; }
      const k = (R - d) / R * max; ox += dx * k; oy += dy * k;
    }
    const cap = max * Math.min(2.2, 1 + 0.6 * Math.max(0, near - 1)), L = Math.hypot(ox, oy); if (L > cap) { ox *= cap / L; oy *= cap / L; }
    out.set(e, [ox, oy]);
  }
  // ほぼ同じ所（R の 1/3 以内）に 2 体以上いる塊は、席を等間隔（max の 2 倍）に分ける。席の向きは進む向き（なければ x）。
  // open を渡すと、開いた軸を選び、片側しか開いていなければ（行き止まり）開いた側へ 1 列に並べる
  const done = new Set();
  for (const e of open ? [] : list) { // 2D（通路に沿わせるとき）は席分けしない: 行き止まりで席が重なり、測ると重なりが増えた
    if (done.has(e)) continue;
    const [x, y] = pos(e), grp = list.filter((o) => { const [qx, qy] = pos(o); return Math.hypot(x - qx, y - qy) < R / 3; });
    if (grp.length < 2) continue;
    grp.forEach((o) => done.add(o)); grp.sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
    const ax = grp.reduce((a, o) => a + (o.mvx ?? 0), 0), ay = grp.reduce((a, o) => a + (o.mvy ?? 0), 0), n = Math.hypot(ax, ay);
    let ux = n > 1e-6 ? ax / n : 1, uy = n > 1e-6 ? ay / n : 0, from = -(grp.length - 1) / 2;
    const op = open ? open(e) : null;
    if (op) {
      const hx = [op(1, 0), op(-1, 0)], hy = [op(0, 1), op(0, -1)], useX = (hx[0] || hx[1]) && (Math.abs(ux) >= Math.abs(uy) || !(hy[0] || hy[1]));
      const pair = useX ? hx : hy; ux = useX ? 1 : 0; uy = useX ? 0 : 1;
      if (!pair[0] && !pair[1]) { ux = 0; uy = 0; } else if (!(pair[0] && pair[1])) { from = 0; if (!pair[0]) { ux = -ux; uy = -uy; } }
    }
    const gap = max * 2; // 2 体なら以前と同じ ±max
    grp.forEach((o, i) => { const k = from === 0 ? i * gap : ((grp.length - 1) / 2 - i) * gap; /* 番号の小さい方が前 */ out.set(o, [ux * k, uy * k]); o._slot = true; });
  }
  if (open) for (const e of list) { if (e._slot) { delete e._slot; continue; } const [ox, oy] = out.get(e); out.set(e, tunnelLimit(ox, oy, open(e), (e.id ?? 0) % 2 ? 1 : -1)); }
  else for (const e of list) delete e._slot;
  return out;
}
// 2D の通路に沿わせる（spreadOffsets の limit）: open(dx, dy) がその向きの辺が開いているか。閉じた向きの成分は消し、
// 消えた分の長さを開いた軸へ（元の成分の符号、なければ番号の偶奇で）回す。4 方向とも閉じていればそのまま
export function tunnelLimit(ox, oy, open, sg = 1) {
  const L = Math.hypot(ox, oy); if (L < 1e-9) return [0, 0];
  if (!open(1, 0) && !open(-1, 0) && !open(0, 1) && !open(0, -1)) return [ox, oy]; // 通路の外（土の中に置かれた等）は制限しない
  let nx = (ox > 0 && open(1, 0)) || (ox < 0 && open(-1, 0)) ? ox : 0, ny = (oy > 0 && open(0, 1)) || (oy < 0 && open(0, -1)) ? oy : 0;
  const lost = L - Math.hypot(nx, ny); if (lost < 1e-9) return [nx, ny];
  const hx = open(1, 0) || open(-1, 0), hy = open(0, 1) || open(0, -1);
  if (Math.abs(nx) >= Math.abs(ny) && hx) { const d = Math.sign(nx || ox) || sg; const dd = open(d, 0) ? d : -d; nx += dd * lost; }
  else if (hy) { const d = Math.sign(ny || oy) || sg; const dd = open(0, d) ? d : -d; ny += dd * lost; }
  else if (hx) { const d = Math.sign(ox) || sg; nx += (open(d, 0) ? d : -d) * lost; }
  return [nx, ny];
}
// 一人称の走りの頭の上下（12/9: 3D は 2.6m/秒で進むのに視点が滑るだけで、体の大きさ・速さの手がかりがなかった）。
// 身長 1.67m のジョギング: 1 歩 0.93m（2.8 歩/秒）、頭は 1 歩に 1 回、着地で下がって約 2.4cm 上下、左右は 1 歩おきに 0.8cm。
// dist は進んだ距離（m）、still は止まってからの秒。止まると 0.15 秒でおさまる。戻り値は目の高さからのずれ（m）
export const JOG_STRIDE = 0.93;
export function jogBob(dist, still = 0) {
  const s = Math.min(1, still / 0.15), k = 1 - s * s * (3 - 2 * s), ph = dist / JOG_STRIDE * Math.PI;
  return { y: -0.024 * Math.abs(Math.cos(ph)) * k + 0.012 * k, x: 0.008 * Math.sin(ph) * k, k };
}
// ボイランの重い歩き（12/9: 足は体の下に止まったまま、体を左右に揺らして滑るだけだった）。
// anim*7 rad で 2 歩（1 周 0.9 秒）。片足は周期の FIRE_DUTY（62%）接地し、その間は体の速さ spd（描画単位/秒）でちょうど後ろへ動く（地面に止まる）。
// 接地の始め 12% はどすんと踏みしめて足が平らにつぶれ（sq）、終わり 20% はかかとが上がる（蹴り出し）。振り出しは低く持ち上げ、
// つま先を下げてから上げて着地を準備する。a はつま先が上がる向きを正（rad）。w は歩きの重み（0〜1、状態の切り替えでつなぐ）
export const FIRE_DUTY = 0.62;
// 12/9 自走 136 回目: 縦の通路を上下に進む間（vspd: 描画単位/秒、下が正）は、足を上下に運ぶ「よじ登り」。接地中の足は通路に止まり
// （体が上がれば体に対して下へ）、振り出しで反対側へ戻す（上下の幅は最大 0.12。自走 137 回目: 足りない分は足の周期を速くして、接地中は滑らない）
// rate: anim の進む倍率（縦に進む間は fireClimbRate で速くなる）。接地の幅は速さ÷倍率
export const FIRE_CLIMB_HALF = 0.12;
export function fireClimbRate(vspd) { return Math.max(1, Math.abs(vspd) * FIRE_DUTY * (2 * Math.PI / 7) / 2 / FIRE_CLIMB_HALF); }
export function fireGait(anim, spd, w = 1, vspd = 0, rate = 1) {
  const cyc = (((anim * 7) / (2 * Math.PI)) % 1 + 1) % 1, A = spd * FIRE_DUTY * (2 * Math.PI / 7) / 2 / rate;
  const V = vspd ? Math.min(FIRE_CLIMB_HALF, Math.abs(vspd) * FIRE_DUTY * (2 * Math.PI / 7) / 2 / rate) * (vspd < 0 ? 1 : -1) : 0; // 上へ進むとき +（足が体に対して上から下へ）
  const feet = [0, 0.5].map((off) => {
    const p = (cyc + off) % 1;
    if (p < FIRE_DUTY) {
      const s = p / FIRE_DUTY, heel = s > 0.8 ? (s - 0.8) / 0.2 : 0, stomp = s < 0.12 ? 1 - s / 0.12 : 0;
      return { x: A * (1 - 2 * s) * w, y: V ? V * (1 - 2 * s) * w : 0, a: -0.35 * heel * heel * w, sq: stomp * w, stance: true };
    }
    const q = (p - FIRE_DUTY) / (1 - FIRE_DUTY), e = q * q * (3 - 2 * q);
    return { x: (2 * A * e - A) * w, y: (Math.sin(Math.PI * q) * 0.07 * (1 - Math.min(1, Math.abs(V) / 0.06) * 0.5) + (2 * V * e - V)) * w, a: (q < 0.5 ? -0.35 * (1 - q * 2) : 0.25 * Math.sin((q - 0.5) * 2 * Math.PI)) * w, sq: 0, stance: false };
  });
  return { feet, sink: 0.025 * Math.max(feet[0].sq, feet[1].sq), A };
}
// 煙突とふたの遅れ（自走 144 回目: 踏みしめで釜は沈むが、上の煙突・ふたは釜と一体で動き、重さの伝わりがなかった）。
// 最後に着地した足からの時間 τ（anim の単位）で、ふたは少し遅れて跳ね（減衰）、煙突は着地した足の側へ小さく傾いて揺れ戻る。
// 着地の瞬間は 0 から始まる（1 コマで跳ばない）。返り値 { lift: ふたの浮き（体の単位）, tilt: 煙突の傾き（rad、+ で前）}
export function fireLid(anim, w = 1) {
  if (!(w > 0.01)) return { lift: 0, tilt: 0 };
  const P = 2 * Math.PI / 7, cyc = (((anim || 0) / P) % 1 + 1) % 1;
  const tau0 = cyc * P, tau1 = ((cyc + 0.5) % 1) * P, side = tau0 < tau1 ? 1 : -1, tau = Math.min(tau0, tau1);
  return { lift: 0.045 * w * Math.exp(-tau / 0.09) * Math.sin(2 * Math.PI * tau / 0.18) ** 2, tilt: 0.16 * w * side * Math.exp(-tau / 0.13) * Math.sin(2 * Math.PI * tau / 0.26) };
}
// 煙のたなびき（12/9: ボイランの煙突の煙は進んでも止まっても真上へ同じように昇った）。
// smokeLag: 煙が受ける「風」（体の速さ）を時定数 SMOKE_TAU 秒で追う（止まっても急には真上へ戻らない）。s に v と t を持つ
export const SMOKE_TAU = 0.45;
export function smokeLag(s, v, t) {
  if (s.st === undefined || t < s.st || t - s.st > 0.3) { s.sv = v; s.st = t; return v; }
  s.sv += (v - s.sv) * (1 - Math.exp(-(t - s.st) / SMOKE_TAU)); s.st = t; return s.sv;
}
// smokeOffset(k, v): 昇って k（0〜1）だけ経った煙の、後ろへの流れ（速さ v に比例し、高く昇った煙ほど大きく、少し曲がる）
export function smokeOffset(k, v) { return -v * (0.55 * k + 0.25 * k * k); }
// 上下の移動での煙（自走 147 回目: 2D で上下に進むと煙は真上へ同じように昇り、流されなかった）。
// smokeVert(k, vy, i): vy は画面下向き + の体の速さ。昇る途中の煙を進む向きと逆へ押し戻す（上へ進むと煙は低く寝て、下へ進むと高く伸びる）。
// 押し戻しは昇る高さ 0.35k の 8 割まで（煙突より下へは回り込まない）。押された煙は puff ごとに左右へ少し広がる。返り値 { dy, dx }
export function smokeVert(k, vy, i = 0) {
  const raw = -vy * (0.5 * k + 0.25 * k * k), dy = Math.max(-0.35 * k, Math.min(0.28 * k, raw));
  return { dy, dx: (i % 2 ? 1 : -1) * Math.min(1, Math.abs(vy)) * 0.06 * k };
}
// 主人公の待機（12/9: 立ち止まると呼吸の上下とまばたきだけで、周りを見る・ノズルを持ち直すしぐさがなかった）。
// idle は立ち止まってからの秒。IDLE_START 秒たつと IDLE_SLOT 秒ごとに 1 つ、① 振り返って後ろと上を見回す ② ノズルを下ろして持ち直す、を交互に。
// どれも 0 から始まって 0 に戻る（sin² の山）。動き出せば idle は 0 になり即座に消える（操作の反応は変えない）
export const IDLE_START = 2.0, IDLE_SLOT = 3.2;
// 自走 143 回目: しぐさが 2 種類の繰り返しで、長く立つと単調だった → ③ 前の足でとんとんと 3 回地面をたたく（頭も小さくうなずく）を加え、3 種類を順に。
// threat（0〜1、近くの敵ほど大きい）があると見回し・持ち直しは消え、腰を落としてノズルを構える（brace。立ち止まって 0.25 秒で入る）
export function heroIdle(idle, threat = 0) {
  const z = { lookX: 0, lookY: 0, tilt: 0, grip: 0, dip: 0, tap: 0, brace: 0, kind: 0 };
  const th = Math.max(0, Math.min(1, threat || 0)), brace = th * Math.min(1, Math.max(0, idle || 0) / 0.25);
  const calm = 1 - th, out = (o) => ({ ...o, lookX: o.lookX * calm, lookY: o.lookY * calm, tilt: o.tilt * calm, grip: o.grip * calm, dip: o.dip * calm, tap: o.tap * calm, brace });
  if (!(idle > IDLE_START)) return out(z);
  const u = idle - IDLE_START, n = Math.floor(u / IDLE_SLOT), p = (u - n * IDLE_SLOT) / 1.4; // しぐさは各枠の最初の 1.4 秒
  if (p >= 1) return out(z);
  const env = Math.sin(Math.PI * p) ** 2;
  if (n % 3 === 0) { // 見回す: 後ろ → 上
    const back = Math.sin(Math.PI * Math.min(1, p / 0.6)) ** 2, up = p > 0.4 ? Math.sin(Math.PI * (p - 0.4) / 0.6) ** 2 : 0;
    return out({ ...z, lookX: -back, lookY: -up, tilt: -0.2 * up + 0.06 * back, kind: 1 });
  }
  if (n % 3 === 2) { // 足でとんとん: 3 回たたく（持ち上げは 0 から始まり 0 に戻る）。頭も合わせて小さくうなずく
    const tap = Math.sin(3 * Math.PI * p) ** 2;
    return out({ ...z, tap, tilt: 0.05 * tap, kind: 3 });
  }
  // 持ち直す: ノズルを下げて手をゆるめ（grip < 0）→ ぎゅっと握り直す（grip > 0）
  const g = p < 0.55 ? -Math.sin(Math.PI * p / 0.55) : Math.sin(Math.PI * (p - 0.55) / 0.45) * 0.8;
  return out({ ...z, grip: g, dip: env, kind: 2 });
}
// 敵の破裂の前ぶれ（12/9: 最後のひと押しで敵が 1 コマで消え、破片だけが飛んだ）。
// popPose(t): 破裂してから t 秒。POP_SWELL 秒の間だけ、限界を越えてもうひと回り膨らみ（加速して 1.18 倍）、
// 細かく震え、白く光る → そこで体が消えて破片と光の輪が飛ぶ。当たり・得点の時機は変えない（見た目だけ）
export const POP_SWELL = 0.08;
export function popPose(t) {
  if (!(t < POP_SWELL)) return null;
  const a = Math.max(0, t) / POP_SWELL;
  return { punch: 0.18 * a * a, flash: a, jit: Math.sin(t * 190) * 0.025 * a };
}
// 膨らんだ敵を通路の壁で押さえる（12/9: 2D で膨らんだ敵が土の中まではみ出して描かれた）。
// r は体の半径（セル）。上下（または左右）の両側が土なら、その向きの半径を half（通路の半幅＋縁）までに押さえ、
// つぶれた分だけ反対の向きへ広がる（面積を保つ、1.45 倍まで）。片側だけ土のときは押さえない（体がずれて見えるのを避ける）
export function wallSqueeze(r, upDown, leftRight, half = 0.56) {
  let sy = upDown ? Math.min(1, half / r) : 1, sx = leftRight ? Math.min(1, half / r) : 1;
  if (sy < 1 && sx === 1) sx = Math.min(1.45, 1 / sy);
  else if (sx < 1 && sy === 1) sy = Math.min(1.45, 1 / sx);
  return { sx, sy };
}
// 片側だけ土の壁・曲がり角でも押さえる（自走 155 回目: 両側が土のときだけ押さえ、曲がり角・片側だけ土の場所では膨らんだ体が土にはみ出した）。
// sides: { u, d, l, r } はその向きが土（通れない）か。off: セルの中心からの体のずれ（セル）。
// 両側が土 → これまでどおり両側から押さえる。片側だけ土 → 壁までの余地（half ＋ 壁から離れた分）を越える分だけ、その側をつぶし、
// 体の中心を壁から離れる向きへずらす（反対側の輪郭は動かない＝壁に押し付けられて平たくなる）。押さえない軸は面積を保つ分だけ広がる（1.45 倍まで）。
// 返り値 { sx, sy, dx, dy }（dx, dy はセル）
export function wallSqueezeSides(r, sides, off = { x: 0, y: 0 }, half = 0.56) {
  const axis = (neg, pos, o) => {
    if (neg && pos) return { s: Math.min(1, half / r), d: 0 };
    if (!neg && !pos) return { s: 1, d: 0 };
    const lim = Math.max(0.2, half + (neg ? o : -o)); if (r <= lim) return { s: 1, d: 0 };
    return { s: (lim + r) / (2 * r), d: (neg ? 1 : -1) * (r - lim) / 2 };
  };
  const V = axis(sides.u, sides.d, off.y || 0), H = axis(sides.l, sides.r, off.x || 0);
  let sx = H.s, sy = V.s;
  if (sy < 1 && sx === 1) sx = Math.min(1.45, 1 / sy); else if (sx < 1 && sy === 1) sy = Math.min(1.45, 1 / sx);
  return { sx, sy, dx: H.d, dy: V.d };
}
// ボイランの攻撃の体（自走 157 回目: 溜めは震えるだけ、吐くと口が開くだけで、体に予備動作も反動も無かった）。
// fireAttackPose(state, t, warn): 溜め（charge）の間は足元を支点にゆっくり沈んで横に張り、後ろへ引いて反る（予備動作）。
// 吐く（breath）の瞬間から、沈みが伸びへ跳ね返って揺れ戻り、吹き出しの反動で後ろへ押されて戻る。それ以外は 0。どちらも 1 コマで跳ばない。
// 返り値 { sx, sy, back（後ろへのずれ、体の単位）, lean（+ で前へ傾く rad）}
export function fireAttackPose(state, t, warn = 0.8) {
  if (state === 'charge') { const u = Math.min(1, Math.max(0, t / Math.max(0.1, warn))), e = u * u * (3 - 2 * u), sy = 1 - 0.12 * e;
    return { sx: 1 / Math.sqrt(sy), sy, back: 0.05 * e, lean: -0.12 * e }; }
  if (state === 'breath') { const tt = Math.max(0, t), sy = 1 - 0.12 * Math.exp(-tt / 0.15) * Math.cos(2 * Math.PI * tt / 0.25);
    return { sx: 1 / Math.sqrt(sy), sy, back: 0.05 * Math.exp(-tt / 0.25) + 0.06 * (1 - Math.exp(-tt / 0.04)) * Math.exp(-tt / 0.3), lean: -0.12 * Math.exp(-tt / 0.12) * Math.cos(2 * Math.PI * tt / 0.3) }; }
  return { sx: 1, sy: 1, back: 0, lean: 0 };
}
// 待っている間の敵のしぐさ（自走 159 回目: 2D の待ちは敵が止まって瞬くだけで、プクモとボイランの性格の差が見えなかった）。
// waitIdle(t, off): WAIT_PERIOD 秒ごとに WAIT_DUR 秒のしぐさ（off で敵ごとにずらす）。k は 0 → 1 → 0、u はしぐさの進み 0〜1。
// プクモ（落ち着きがない）: 左 → 右と見回しながら小さく 2 回跳ねる。ボイラン（のんびり）: 伸び上がって大あくび
export const WAIT_PERIOD = 3.4, WAIT_DUR = 1.3;
export function waitIdle(t, off = 0) {
  const ph = (((t + off) % WAIT_PERIOD) + WAIT_PERIOD) % WAIT_PERIOD, u = Math.min(1, ph / WAIT_DUR), k = ph < WAIT_DUR ? Math.sin(Math.PI * u) : 0;
  return { k, u, look: Math.sin(2 * Math.PI * u) * k, hop: Math.abs(Math.sin(2 * Math.PI * u)) * k * 0.07, yawn: k * k };
}
// 土への沈み込み（12/9: 通り抜けの前ぶれ（ghostWarn）は体が点滅するだけで、目だけになる瞬間に体が消えた）。
// sinkPose(k): 前ぶれの進み k（0〜1）。ゆっくり始まって速まる沈み（足元を支点に縦につぶれ、横に広がり、下へずれる）と、
// 砂に取られて小さく震える。k=1 で体は地面の下（目だけが残る通り抜けへそのまま続く）
export function sinkPose(k, t = 0) {
  const a = Math.min(1, Math.max(0, k)), e = a * a;
  return { dy: 0.5 * e, sx: 1 + 0.25 * e, sy: Math.max(0.05, 1 - 0.95 * e), jit: Math.sin(t * 60) * 0.02 * a * (1 - a) * 4, alpha: 1 - 0.6 * e };
}
// 表情のつなぎ（12/9: 膨らみの段階・おびえ・視線で、眉・瞳・「> <」の目・目線が 1 コマで切り替わっていた）。
// smoothRange(a, b, x): x が a→b を通る間に 0→1 へなめらかに。lookEase(s, x, y, t): 目線を時定数 LOOK_TAU 秒で追う
export const LOOK_TAU = 0.06;
export function smoothRange(a, b, x) { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); }
// プクモの口（自走 149 回目: 笑み・おびえの「o」・膨らみの「O」を表情ごとに切り替え、おびえ 0.3 や膨らみの始まりで 1 コマで形が跳んだ）。
// 1 つの形（両端 + 上唇・下唇の 2 本の曲線）の量でつなぐ。amt: 膨らみ 0〜1、fr: おびえ 0〜1、r: 体の半径。
// 返り値 { cx（顔の向き + の側への位置）, cy, hw（半分の幅）, hh（開き）, sag（笑みのたわみ）}
export function chaserMouth(amt, fr, r) {
  const ai = smoothRange(0, 0.12, amt), o = Math.max(smoothRange(0.15, 0.45, fr), ai), L = (a, b, k) => a + (b - a) * k;
  return { cx: L(0.1, r * 0.18, ai), cy: L(L(0.167, 0.16, o), r * 0.42, ai), hw: L(L(0.065, 0.035, o), 0.04 + 0.03 * amt, ai), hh: o * L(0.05, 0.05 + 0.04 * amt, ai), sag: 0.033 * (1 - o) };
}
// ボイランの表情（自走 150 回目: 溜めの始まりでまぶたが 1 コマで上がり、膨らみ 0.5 で瞳が縮み、おびえ・膨らみでまぶたが消えた。怒り眉が無かった）。
// angerEase: 溜め・噴射で 1、それ以外で 0 を時定数 ANGER_TAU 秒で追う（s に ag, at を持つ）。
export const ANGER_TAU = 0.1;
export function angerEase(s, v, t) {
  if (s.at === undefined || t < s.at || t - s.at > 0.3) { s.ag = v; s.at = t; return v; }
  s.ag += (v - s.ag) * (1 - Math.exp(-(t - s.at) / ANGER_TAU)); s.at = t; return s.ag;
}
// fireFace(anger, amt, fr): 怒り 0〜1・膨らみ・おびえから、まぶたの下がり lid と濃さ lidA、瞳の半径 pupil と上下 py、眉 brow（0〜1）、口の開きの足し分 open
export function fireFace(anger, amt, fr) {
  const ai = smoothRange(0, 0.12, amt), fw = smoothRange(0.05, 0.35, fr), a = Math.max(0, Math.min(1, anger));
  return { lid: 0.055 - 0.035 * a, lidA: 1 - Math.max(ai, fw), pupil: 0.04 - 0.015 * Math.max(smoothRange(0.35, 0.65, amt), fw), py: 0.015 - 0.05 * fw, brow: a * (1 - ai), open: 0.045 * ai };
}
export function lookEase(s, x, y, t) {
  if (s.lt === undefined || t < s.lt || t - s.lt > 0.3) { s.lx = x; s.ly = y; s.lt = t; return [x, y]; }
  const k = 1 - Math.exp(-(t - s.lt) / LOOK_TAU); s.lx += (x - s.lx) * k; s.ly += (y - s.ly) * k; s.lt = t; return [s.lx, s.ly];
}
// 状態のつなぎ（12/9: 歩き→膨張・待機などで跳ねや揺れが 1 コマで消え、体と足が跳んでいた）。
// 重み w を目標（0 か 1）へ 1 秒に 1/dur の速さで近づける。s に w と最後の時刻を持つ。間が 0.2 秒以上空いたら目標へ飛ぶ
export const BLEND_DUR = 0.12;
export function blendTo(s, target, t, dur = BLEND_DUR) {
  if (s.bt === undefined || t < s.bt || t - s.bt > 0.2) { s.bw = target; s.bt = t; return target; }
  const step = (t - s.bt) / dur; s.bt = t;
  s.bw = s.bw < target ? Math.min(target, s.bw + step) : Math.max(target, s.bw - step);
  return s.bw;
}
// 跳ねの姿勢に重み w（0〜1）を掛ける（つなぎの途中は小さく）
export function hopScaled(anim, w) {
  const H = hopPose(anim); if (w >= 1) return H;
  const sy = 1 + (H.sy - 1) * w;
  return { ...H, lift: H.lift * w, sy, sx: 1 / Math.sqrt(sy), sink: H.sink * w, slide: H.slide * w, w };
}
// 揺れ物のばね（12/9: 触角は一定の正弦波で揺れるだけで、曲がる・跳ねる・止まるに遅れてついてこなかった）。
// 体の加速と逆向きに先がしなり（慣性）、減衰しながら揺れ戻る。固有振動 3.2Hz・減衰比 0.22。
// s: makeSway() の状態、x: 横（または前）の位置、y: 上向きの高さ、z: もう一方の水平位置（2D は 0）、t: 秒。
// 戻り値の s.a（x 向きのしなり）・s.c（z 向き）・s.b（縦。負で先が垂れる）は rad 相当。間が 0.2 秒以上空いたら静止からやり直す
export const SWAY_HZ = 3.2, SWAY_ZETA = 0.22;
export function makeSway() { return { a: 0, va: 0, b: 0, vb: 0, c: 0, vc: 0, t: null, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0 }; }
export function swayStep(s, x, y, z, t, k = 1) {
  if (s.t === null || t <= s.t || t - s.t > 0.2) { Object.assign(s, makeSway(), { t, px: x, py: y, pz: z }); return s; }
  const dt = t - s.t; s.t = t;
  const vx = (x - s.px) / dt, vy = (y - s.py) / dt, vz = (z - s.pz) / dt;
  const ax = (vx - s.vx) / dt, ay = (vy - s.vy) / dt, az = (vz - s.vz) / dt;
  Object.assign(s, { px: x, py: y, pz: z, vx, vy, vz });
  const W = 2 * Math.PI * SWAY_HZ, n = Math.ceil(dt * 240), h = dt / n, cl = (v) => Math.max(-0.7, Math.min(0.7, v));
  for (let i = 0; i < n; i++) {
    s.va += (-W * W * s.a - 2 * SWAY_ZETA * W * s.va - ax * 2.3 * k * W * W / 400) * h; s.a = cl(s.a + s.va * h);
    s.vb += (-W * W * s.b - 2 * SWAY_ZETA * W * s.vb - ay * 0.6 * k * W * W / 400) * h; s.b = cl(s.b + s.vb * h);
    s.vc += (-W * W * s.c - 2 * SWAY_ZETA * W * s.vc - az * 2.3 * k * W * W / 400) * h; s.c = cl(s.c + s.vc * h);
  }
  return s;
}
// 足音の時機（12/9: 0.32 秒ごとの一定の間隔で鳴らしていて、跳ねの着地 0.39 秒とずれていった）。
// プクモは跳ねの着地（hopPose の周期の頭）、ボイランは左右の揺れで足が床に着く瞬間（sin(anim*7) が 0 をまたぐ）。
// 1 歩目の数を返す。前回の数と違えば、その間に足が床に着いた
export function stepIndex(e) { return Math.floor((e.anim || 0) * (e.type === 'fire' ? 7 : 8) / Math.PI); }
export function stepLanded(e) { // 続けて呼ばれたとき（前回から anim が 0.1 秒以内しか進んでいない）だけ判定。待機明けなど間が空いたら数え直す
  const c = stepIndex(e), a = e.anim || 0, hit = e._stepA !== undefined && a >= e._stepA && a - e._stepA < 0.1 && c !== e._stepC;
  e._stepC = c; e._stepA = a; return hit;
}
// 膨らんだときの手のばたつき（12/9: 膨らむと出る手が止まったままだった）。左右で位相をずらし、膨らむほど大きく重く、
// しぼみ始め（recovering）は速く小刻みに。-1〜1 の振れ（呼ぶ側で大きさを掛ける）
export function flail(t, amt, recovering, side) {
  if (!amt) return 0;
  const f = recovering ? 24 : 13 - amt * 5;
  return Math.sin(t * f + side * 1.9) * (recovering ? 0.6 : 0.5 + 0.5 * amt);
}
// プクモの跳ねの姿勢（12/9: |sin| の一定の上下だけで、しゃがむ予備動作・着地のつぶれが無かった）。
// 周期は以前と同じ π/8 秒（anim*8 で 1 回）。周期の HOP_CONTACT は接地: 着地でつぶれて沈み、しゃがんで（予備動作）跳ぶ。
// 残りは空中: 高さは放物線（重力と同じ一定の加速）、上がり始めと降り際は縦に伸びる。
// 返り値 lift: 0〜1（頂点で 1）、sx/sy: 横・縦の倍率（体積がほぼ一定になるよう sx≈1/√sy）、sink: 接地中の沈み 0〜1
export const HOP_CONTACT = 0.36;
export const HOP_CONTACT_SEC = HOP_CONTACT * Math.PI / 8; // 1 回の接地の秒数（足が地面に止まるには、足の前後の幅＝速さ×この秒数）
// 足の着地のつぶれ（自走 152 回目: プクモの足は跳ねの着地でも形が変わらず、重さが足に伝わらなかった）。
// u: hopPose の u。接地の始め 40% で、足が縦につぶれて横・前後へ広がり、戻る（0〜1、真ん中 20% で最大）
export function hopFootSquash(u) { const c = (u || 0) / HOP_CONTACT; return c >= 0 && c < 0.4 ? Math.sin(Math.PI * c / 0.4) ** 2 : 0; }
export function hopPose(anim) {
  const u = (((anim || 0) * 8 / Math.PI) % 1 + 1) % 1;
  let lift = 0, sy = 1, sink = 0;
  if (u < HOP_CONTACT) { // 着地（降りの伸びが戻る）→つぶれ・しゃがみ→最後の 1/4 で伸び上がる
    const c = u / HOP_CONTACT;
    if (c < 0.75) { sink = Math.sin(c / 0.75 * Math.PI); sy = 1 + 0.05 * Math.max(0, 1 - c / 0.3) - 0.15 * sink; }
    else sy = 1 + 0.1 * (c - 0.75) / 0.25;
  } else { // 上がり始めが最も伸び、頂点で 1、降りながら少し伸びる
    const v = (u - HOP_CONTACT) / (1 - HOP_CONTACT); lift = 4 * v * (1 - v);
    sy = v < 0.5 ? 1 + 0.1 * (1 - 2 * v) : 1 + 0.05 * (2 * v - 1);
  }
  // slide: 両足をそろえた足の前後（-0.5〜0.5）。接地中は一定の速さで後ろへ（×接地中に体が進む距離で地面に止まる）、空中で前へ戻す
  const slide = u < HOP_CONTACT ? 0.5 - u / HOP_CONTACT : -0.5 + (0.5 - 0.5 * Math.cos(Math.PI * (u - HOP_CONTACT) / (1 - HOP_CONTACT)));
  return { lift, sy, sx: 1 / Math.sqrt(sy), sink, u, air: u >= HOP_CONTACT, slide };
}
// 着地の土ぼこり（自走 142 回目: 跳ねの着地でつぶれるだけで、地面に何も起きなかった）。跳ねの周期の 0〜LAND_DUST_SPAN で
// 足元から左右へ広がって薄れる。返り値 null か { k: 広がり 0〜1, a: 濃さ 0〜1 }。w は跳ねの強さ（hopScaled と同じ）
export const LAND_DUST_SPAN = 0.5;
export function landDust(u, w = 1) {
  if (!(w > 0.05) || u < 0 || u >= LAND_DUST_SPAN) return null;
  const k = u / LAND_DUST_SPAN; return { k, a: Math.min(1, w) * (1 - k) ** 1.5 * Math.min(1, k * 12 + 0.25) };
}
// 跳ねの周期を進む速さに結びつける（12/9 自走 125 回目: 周期 0.39 秒の一定で、ゆっくりでも速くても同じ回数跳ね、
// 1 コマで高さが最大 0.25 動いていた）。返り値は anim を進める倍率（1 で π/8 秒に 1 回）。
// 基準の速さで 0.72（1 回 0.55 秒・2D で 1.4 セル進む）、列で足踏みして止まると 0.45（0.87 秒）、速いときは 0.83 まで。
// 急に変わらないよう 0.2 秒の時定数で近づける。r: 今の速さ÷基準の速さ
export const HOP_RATE_IDLE = 0.45, HOP_RATE_RUN = 0.72, HOP_RATE_TAU = 0.2;
export function hopRateTarget(r) { return HOP_RATE_IDLE + (HOP_RATE_RUN - HOP_RATE_IDLE) * Math.max(0, Math.min(1.4, r || 0)); }
export function hopRateStep(cur, r, dt) {
  const tg = hopRateTarget(r); if (cur === undefined) return tg;
  return cur + (tg - cur) * (1 - Math.exp(-dt / HOP_RATE_TAU));
}
// 送気の手応え（12/9 自走 128 回目: 一人称のノズルは送気しても指が握るだけで、手首が動かなかった）。
// 1 回の送気で手首が上へはね（反動）、減衰するばねで戻る。固有 7Hz・減衰比 0.45、はねの最大はおよそ 1（呼ぶ側で角度を掛ける）
export const KICK_HZ = 7, KICK_ZETA = 0.45;
export function makeKick() { return { a: 0, v: 0 }; }
export function kickHit(s, power = 1) { s.v += 75 * power; return s; } // 1 回で最大およそ 0.95
export function kickStep(s, dt) {
  const W = 2 * Math.PI * KICK_HZ, n = Math.max(1, Math.ceil(dt * 240)), h = Math.min(dt, 0.1) / n;
  for (let i = 0; i < n; i++) { s.v += (-W * W * s.a - 2 * KICK_ZETA * W * s.v) * h; s.a += s.v * h; }
  return s.a;
}
export function inflateAmount(inf, max) {
  if (inf.stage <= 0) return 0;
  let s = inf.stage;
  if (!inf.attached && inf.sinceAir >= RULES.deflateDelay) s -= Math.min(1, inf.deflAcc / RULES.deflateStep) * 0.35;
  return Math.max(0, Math.min(1, s / max));
}

// ---------- ポンプ（プレイヤー側） ----------
// state: idle → shoot（伸びる）→ attached（接続）／retract（外れ・空振りで戻る）→ idle
// hooks.advance(len) → { hit: enemy | null, blocked: bool }  … len まで伸ばしたときの当たり
// hooks.valid(enemy) → bool  … 接続を保てるか（射程・遮蔽・敵の状態）
// hooks.inflate(enemy) → 敵の makeInflate()
export function makePump() { return { state: 'idle', len: 0, target: null, cool: 0, lastPress: false }; }

export function pumpTick(p, input, dt, cfg, hooks, emit) {
  const pressed = input.pump && !p.lastPress;
  p.lastPress = input.pump;
  p.cool = Math.max(0, p.cool - dt);
  switch (p.state) {
    case 'idle':
      if (pressed && !input.moving) { p.state = 'shoot'; p.len = 0; emit('pump-shot'); }
      break;
    case 'shoot': {
      p.len = Math.min(cfg.range, p.len + cfg.speed * dt);
      const r = hooks.advance(p.len);
      if (r.hit) {
        p.state = 'attached'; p.target = r.hit; p.cool = cfg.interval;
        const inf = hooks.inflate(r.hit); inf.attached = true;
        emit('pump-hit', { enemy: r.hit });
        // 命中した瞬間に 1 段階目の送気（押した 1 回ぶん）
        doAir(p, cfg, hooks, emit);
      } else if (r.blocked || p.len >= cfg.range) { p.state = 'retract'; if (!r.sounded) emit('pump-miss'); } // 土に止まった音を出したときは空振りの音を重ねない
      break;
    }
    case 'retract':
      p.len = Math.max(0, p.len - cfg.speed * 1.6 * dt);
      if (p.len <= 0) p.state = 'idle';
      break;
    case 'attached': {
      const t = p.target;
      if (!t || !hooks.valid(t) || input.moving) { pumpDetach(p, hooks, emit); break; }
      // 連打（押した瞬間）でも長押しでも、共通の間隔 cfg.interval より速くは送気しない
      if ((pressed || input.pump) && p.cool <= 0) doAir(p, cfg, hooks, emit);
      break;
    }
  }
}
function doAir(p, cfg, hooks, emit) {
  const inf = hooks.inflate(p.target);
  const r = inflateAir(inf, cfg.max);
  p.cool = cfg.interval;
  if (r === 'pop') { emit('pop', { enemy: p.target }); p.target = null; p.state = 'retract'; }
  else emit('pump-air', { enemy: p.target, stage: inf.stage });
}
export function pumpDetach(p, hooks, emit) {
  if (p.target) { const inf = hooks.inflate(p.target); if (inf) inf.attached = false; if (emit) emit('detach', { enemy: p.target }); }
  p.target = null;
  if (p.state !== 'idle') p.state = 'retract';
}
export function pumpReset(p) { p.state = 'idle'; p.len = 0; p.target = null; p.cool = 0; }

// ---------- 岩 ----------
// held（支えあり）→ loose（支えを失った: 揺れ・砂・警告）→ fall（落下）→ landed（着地・崩れる）→ gone
// 落下中に当たった敵は kills に 1 回だけ入る。得点は着地したときに 1 回だけ（300×n×n）。
export function makeRockState() { return { state: 'held', t: 0, kills: [], scored: false, hitPlayer: false }; }
export function rockLoosen(r) { if (r.state === 'held') { r.state = 'loose'; r.t = 0; return true; } return false; }
export function rockTick(r, dt, warn, emit) {
  r.t += dt;
  if (r.state === 'loose' && r.t >= warn) { r.state = 'fall'; r.t = 0; emit('rock-fall', { rock: r }); }
  else if (r.state === 'landed' && r.t >= 0.9) { r.state = 'gone'; }
}
export function rockLand(r, emit) {
  if (r.state !== 'fall') return 0;
  r.state = 'landed'; r.t = 0;
  emit('rock-land', { rock: r });
  if (r.scored) return 0;
  r.scored = true;
  const n = r.kills.length;
  if (n) emit('rock-crush', { rock: r, count: n });
  return rockScore(n);
}
// 岩の着地の姿勢（12/9 自走 127 回目: 2D は一定の速さで落ちて、着いた瞬間から崩れ始めていた）。
// t: 着地からの秒。着地の瞬間に縦 0.8 までつぶれ、0.16 秒の周期で減衰しながら戻る。土ぼこり dust は 0〜1 で広がって消える。
// 崩れ crumble は ROCK_SETTLE 秒の後から始まる（0〜1）
export const ROCK_SETTLE = 0.25;
export function rockLandPose(t) {
  const sy = 1 - 0.2 * Math.exp(-t / 0.07) * Math.cos(2 * Math.PI * t / 0.16);
  return { sy, sx: 1 / Math.sqrt(sy), dust: Math.min(1, t / 0.45), crumble: Math.max(0, Math.min(1, (t - ROCK_SETTLE) / (0.9 - ROCK_SETTLE))) };
}
// 落ちる速さで縦に少し伸びる（速さの比 0〜1）
export function rockFallStretch(k) { const sy = 1 + 0.07 * Math.max(0, Math.min(1, k)); return { sy, sx: 1 / Math.sqrt(sy) }; }
// 3D の岩の姿勢（自走 148 回目: 3D の岩は着地の瞬間から一様に縮んで回るだけで、つぶれ・揺れ戻り・崩れの溜めが無かった）。
// 2D の rockLandPose / rockFallStretch と同じ量を使い、底（半分の高さ rh）を支点にする。返り値 { sx, sy, dy（中心の下げ）, rz（崩れの傾き）, crumble }
export function rockPose3d(state, t, k, rh = 0.78) {
  if (state === 'landed') { const LP = rockLandPose(t), cr = LP.crumble, m = 1 - cr * 0.55; return { sx: LP.sx * m, sy: LP.sy * m, dy: -rh * (1 - LP.sy * m) - cr * 0.25, rz: cr * 0.7, crumble: cr }; }
  const FS = state === 'fall' ? rockFallStretch(k) : { sx: 1, sy: 1 }; return { sx: FS.sx, sy: FS.sy, dy: 0, rz: 0, crumble: 0 };
}
export function rockAddKill(r, enemy) { if (!r.kills.includes(enemy)) { r.kills.push(enemy); return true; } return false; }

// ---------- 緊張の高まり（2D・3D 共通） ----------
// play 中だけ進む面の経過時間で「いそげ」、生き残り 1 体で「のこり 1 体」。敵の速さの倍率を返す
export function tensionTick(g, dt, emit) {
  g.playT = (g.playT || 0) + dt;
  const hurry = g.playT >= RULES.hurryAt[g.diff.id];
  if (hurry && !g.hurry) { g.hurry = true; emit('hurry'); }
  const alive = g.enemies.filter((e) => e.alive).length;
  const last = alive === 1 && g.enemies.length > 1;
  if (last && !g.lastOne) { g.lastOne = true; emit('last-one'); }
  g.tension = (hurry ? RULES.hurryMul : 1) * (last ? RULES.lastMul : 1);
  return g.tension;
}

// ---------- 得点 ----------
export function makeScore(prev = 0) { return { score: prev, dug: new Set(), extraGiven: 0 }; }
// 新しく掘ったセルだけ 10 点（同じセルで重複しない）
export function scoreDig(sc, key) { if (sc.dug.has(key)) return 0; sc.dug.add(key); sc.score += RULES.score.dig; return RULES.score.dig; }
export function scoreAdd(sc, pts) { sc.score += pts; return pts; }
// 残機追加の判定（得点が閾値を超えたら 1 回だけ）
export function scoreExtra(sc) {
  const th = RULES.extraLifeAt[sc.extraGiven];
  if (th != null && sc.score >= th) { sc.extraGiven++; return true; }
  return false;
}

// 12/10: 3D（デスクトップ）のカメラの「ずしん」。岩の着地・破裂で視点が下に沈み、減衰ばねで戻る（線形でなく、1 回だけ小さく行き過ぎて止まる）
export const CAM_KICK = { 'rock-land': 0.05, 'rock-crush': 0.07, pop: 0.025, miss: 0.06 };
export function camKick(age, amp, f = 7, zeta = 0.55) {
  if (!(age >= 0) || !(amp > 0) || age > 1.2) return { y: 0, pitch: 0 };
  const w = 2 * Math.PI * f, wd = w * Math.sqrt(1 - zeta * zeta);
  const tp = Math.atan(Math.sqrt(1 - zeta * zeta) / zeta) / wd, peak = Math.exp(-zeta * w * tp) * Math.sin(wd * tp);
  const u = -Math.exp(-zeta * w * age) * Math.sin(wd * age) / peak; // 0 から始まり下へ amp まで沈み、ばねで戻る
  return { y: amp * u, pitch: amp * 0.6 * u };
}

// 12/10: 得点の文字のアニメ原則。出だしは横につぶれてから縦に伸びて飛び出し（つぶれと伸び・予備動作）、
// 上昇は速く出てゆっくり止まる（スローアウト）、止まる手前で 1 回だけ大きさが行き過ぎて戻る（フォロースルー）
export function popupPose(t, life = 1.2) {
  const k = Math.max(0, Math.min(1, t / life));
  const kr = Math.max(0, Math.min(1, (t - 0.08) / (life - 0.08)));
  const rise = t < 0.08 ? -0.06 * Math.sin(Math.PI * t / 0.08) : 1 - Math.pow(1 - kr, 3); // ためで少し沈み、0→1 を速く出てゆっくり止まる
  let sx = 1, sy = 1;
  const a = t / 0.08, b = (t - 0.08) / 0.22;
  if (t < 0.08) { sx = 1 + 0.35 * a; sy = 0.6 + 0.2 * a; } // ためて横につぶれる
  else if (t < 0.3) { const d = Math.exp(-4 * b) * Math.cos(Math.PI * 1.5 * b); sx = 1 - 0.21 * d; sy = 1 + 0.4 * d; } // 縦に伸びて飛び出し、ばねで戻る
  const sc = 1 + 0.08 * Math.sin(Math.min(1, Math.max(0, (t - 0.3) / 0.25)) * Math.PI) * (t > 0.3 ? 1 : 0); // 止まり際の小さなふくらみ
  return { rise, sx: sx * sc, sy: sy * sc, alpha: Math.min(1, (1 - k) * 2.5) };
}

// 12/10: 低スペック対策。「60fps で 1 フレームに確率 p」で書いた粒の出方を、実際の経過時間に直す。
// 30fps でも 144fps でも 1 秒あたりの平均個数が同じになる（1 フレームの上限 cap）
export function spawnCount(p60, dt, rnd = Math.random, cap = 4) {
  if (!(dt > 0) || !(p60 > 0)) return 0;
  const e = p60 * Math.min(dt, 0.25) * 60, n = Math.floor(e);
  return Math.min(cap, n + (rnd() < e - n ? 1 : 0));
}
// 描画側のフレーム時間（止まっている間・タブ復帰の大きな飛びは 0.1 秒で切る）
export function frameDt(prevT, t) { return prevT == null || !(t > prevT) ? 0 : Math.min(0.1, t - prevT); }

// 12/11: ボイランの重さ（大きさ）。足音（stepIndex の切り替わり＝足が床に着く瞬間）と同じ時機に、
// 体が足元を支点にずしんと沈み（0.045 秒で最大）、ゆっくり戻る。周期は 1 歩 π/7 秒（約 0.45 秒）で、
// プクモの跳ね π/8 秒より遅く、重いものほど足の運びが遅い感じを合わせる。w は歩きの重み（0〜1）
export const HEAVY_SINK = 0.07;
export function heavyStep(anim, w = 1) {
  if (!(w > 0)) return { s: 0, sx: 1, sy: 1 };
  const u = ((((anim || 0) * 7) / Math.PI) % 1 + 1) % 1; // 直前の着地からの進み 0〜1
  const s = (u < 0.1 ? Math.sin((Math.PI / 2) * (u / 0.1)) : Math.exp(-(u - 0.1) / 0.18)) * w;
  return { s, sx: 1 + HEAVY_SINK * 0.6 * s, sy: 1 - HEAVY_SINK * s };
}

// 12/11: 2D の画面の揺れ（以前は 2 つの正弦を直線で弱めるだけで、方向も止まり方も無かった）。
// 3D のカメラと同じ減衰ばね（camKick）で画面が下へずしんと沈んで戻り、横は細かな震えがばねより速く消える。
// age 秒・amp はセル単位。戻り値もセル単位（呼ぶ側で S を掛ける）。視差効果を減らす設定では呼ぶ側で 0 にする
export function shake2d(age, amp, t) {
  if (!(amp > 0) || !(age >= 0)) return { x: 0, y: 0 };
  const K = camKick(age, amp);
  return { x: amp * 0.45 * Math.exp(-age * 14) * Math.sin(t * 91), y: -K.y };
}

// 12/11: 送気のひと押し（以前は sin(πp) の左右対称の山で、予備動作・誇張・緩急が無かった）。
// p は送気からの進み 0〜1（0 が空気を送った瞬間、1 で次を送れる）。0〜0.16 で一気に突き出して 1.15 まで行き過ぎ（誇張）、
// 0.75 までにゆっくり戻り（スローイン）、残りで次のひと押しに向けて後ろへ引く（予備動作 -0.3。押し続けるとそのまま次の突きへ）。
// arc はノズルの先が肩を中心に回る弧の上下（引くと上がり、突くと下がる）
export function pumpStroke(p) {
  if (!(p >= 0)) return { v: 0, arc: 0 };
  p = Math.min(1, p);
  const ss = (x) => x * x * (3 - 2 * x), W = 0.3;
  let v;
  if (p < 0.16) { const u = p / 0.16; v = -W + (1.15 + W) * (1 - (1 - u) ** 3); }
  else if (p < 0.75) v = 1.15 * (1 - ss((p - 0.16) / 0.59));
  else v = -W * Math.sin((Math.PI / 2) * ((p - 0.75) / 0.25));
  return { v, arc: -0.035 * Math.sin(v * 1.3) + 0.012 * v * v };
}

// 12/11: 岩の落ちる前（loose）の予備動作。以前は一定の速さ・大きさで横に揺れるだけだった。
// 揺れは時間とともに大きく速くなって緊張を高め（タイミング）、最後の 0.14 秒は揺れが止まって少し持ち上がり、
// 縦に縮んで（ためて）から落ちる（予備動作・誇張）。dx・dy はセル単位（dy は上が負）、sx・sy は倍率
export function rockLoosePose(t, warn, time) {
  if (!(t >= 0) || !(warn > 0)) return { dx: 0, dy: 0, sx: 1, sy: 1 };
  const k = Math.min(1, t / warn), lift = Math.max(0, (t - (warn - 0.14)) / 0.14); // 0〜1（最後の 0.14 秒）
  const amp = 0.03 + 0.05 * k * k, f = 32 + 22 * k;
  const dx = lift > 0 ? 0 : Math.sin(time * f) * amp * Math.min(1, t * 3);
  const L = Math.sin(Math.min(1, lift) * Math.PI / 2);
  return { dx, dy: -0.06 * L, sx: 1 + 0.05 * L, sy: 1 - 0.07 * L };
}

// 12/11: 個体差（個性）。同じ種類の敵でも、跳ねの高さ・つぶれ方・前のめり具合・揺れの大きさが少しずつ違う。
// seed は敵ごとの数（2D・3D とも id×0.91。まばたきの間隔と同じ）。id 0 は基準の個体。周期は変えない（足音と合わせたまま）
export function gaitIndiv(seed) {
  if (!seed) return { lift: 1, squash: 1, tilt: 0, sway: 1 }; // 1 体目（id 0）が基準の個体
  const h = (k) => { const x = Math.sin((seed || 0) * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
  return { lift: 0.8 + 0.4 * h(1), squash: 0.75 + 0.5 * h(2), tilt: (h(3) - 0.5) * 0.14, sway: 0.75 + 0.5 * h(4) };
}
export function hopIndiv(H, G) {
  if (!H || !G) return H;
  const sy = 1 + (H.sy - 1) * G.squash;
  return { ...H, lift: H.lift * G.lift, sy, sx: 1 / Math.sqrt(sy) };
}

// 12/11: 主人公の勝ちのしぐさ（以前はノズルを掲げて小さく振るだけ）。性格は「得意げで少しお調子者」:
// しゃがんで（予備動作）→ ノズルを突き上げながら跳び上がり（伸び・行き過ぎ）→ 着地でつぶれ → 胸を張って反り、
// ノズルを 2 回ぐいっと突き上げ、ときどき小さく跳ねる。ct はクリアからの秒。dy は上が負（主人公の 1 単位＝1 セル）
export function cheerPose(ct) {
  const c = Math.max(0, ct || 0), ss = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  let dy = 0, sy = 1, rot = -0.2, lean = 0;
  if (c < 0.12) { const k = ss(c / 0.12); sy = 1 - 0.12 * k; rot = -0.2 + 0.25 * k; lean = 0.08 * k; } // ため
  else if (c < 0.46) { const u = (c - 0.12) / 0.34; dy = -0.34 * 4 * u * (1 - u); sy = 1 + 0.1 * Math.sin(Math.PI * u) * (u < 0.5 ? 1 : 0.4); rot = -0.2 + 0.05 - 1.6 * ss(u / 0.55); lean = -0.05 * ss(u); } // 跳ぶ・突き上げ（-1.75 まで行き過ぎ）
  else if (c < 0.6) { const u = (c - 0.46) / 0.14; sy = 1 - 0.1 * Math.sin(Math.PI * u); rot = -1.75 + 0.4 * ss(u); lean = -0.05 - 0.05 * ss(u); } // 着地
  else { const L = c - 0.6, cyc = L % 1.8, pump = Math.max(0, Math.sin(Math.PI * Math.min(1, (cyc % 0.45) / 0.3))) * (cyc < 0.9 ? 1 : 0);
    rot = -1.35 - 0.3 * pump; lean = -0.1 + 0.02 * Math.sin(L * 3);
    const hu = (cyc - 1.2) / 0.3; if (hu > 0 && hu < 1) { dy = -0.08 * 4 * hu * (1 - hu); sy = 1 + 0.04 * Math.sin(Math.PI * hu); } } // 胸を張って 2 回突き上げ、小さく跳ねる
  return { dy, sy, sx: 1 / Math.sqrt(sy), rot, lean };
}

// 12/11: 崩れた岩の破片（以前は広がりながら薄れて、崩れ終わる 0.9 秒で消えていた）。
// 破片は崩れ（k 0〜1）の間に左右へ散りながら床（岩の中心から下 0.34）へ落ちて小さく跳ね、止まる。
// 岩が消えた後も床に RUBBLE_STAY 秒残り、最後の 0.6 秒で土に沈みながら消える。age は消えてからの秒
export const RUBBLE_STAY = 2.4;
export function rubblePiece(i, k, age = 0, n = 5) {
  const a = (i / n) * Math.PI * 2, side = Math.cos(a), seed = Math.sin(i * 91.7) * 0.5 + 0.5;
  const x0 = side * 0.17, y0 = Math.sin(a) * 0.17, x1 = side * (0.3 + 0.12 * seed), y1 = 0.34 - 0.03 * seed;
  const kk = Math.max(0, Math.min(1, k));
  const fall = kk < 0.7 ? (kk / 0.7) ** 2 : 1, bounce = kk >= 0.7 ? Math.abs(Math.sin(Math.PI * (kk - 0.7) / 0.3)) * 0.06 * (1 - (kk - 0.7) / 0.3) : 0;
  const x = x0 + (x1 - x0) * Math.min(1, kk / 0.8), y = y0 + (y1 - y0) * fall - bounce;
  const fade = age > RUBBLE_STAY - 0.6 ? Math.max(0, (age - (RUBBLE_STAY - 0.6)) / 0.6) : 0;
  return { x, y: y + 0.06 * fade, rot: a + kk * 2 + seed, s: 0.18 * (1 - 0.35 * fade), a: (age > 0 || kk > 0 ? Math.min(1, kk / 0.15 + (age > 0 ? 1 : 0)) : 0) * (1 - fade) };
}

// 12/11: プクモの飛びかかり（攻撃）。以前は主人公に触れるまでふつうに跳ねて近づくだけで、溜めも伸びも無かった。
// 主人公との距離 d（セル）が 1.6 を切ると体を低くして溜め（横に広がる）、1.0 を切ると主人公の方へ伸びて
// 少し前へ飛び出す（見た目だけ。当たり判定は変えない）。戻り値 crouch・lunge は 0〜1、off は前へ出る量（セル）
export function pouncePose(d) {
  if (!(d >= 0) || d >= 1.6) return { crouch: 0, lunge: 0, off: 0, cy: 1, cx: 1, ln: 1, lw: 1 };
  const ss = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  const crouch = d >= 1.0 ? ss((1.6 - d) / 0.6) : 1 - ss((1.0 - d) / 0.25), lunge = ss((1.0 - d) / 0.45);
  const cy = 1 - 0.14 * crouch, ln = 1 + 0.22 * lunge; // cy: 足元を支点に縦につぶれる溜め、ln: 主人公の方向への伸び（体積は保つ）
  return { crouch, lunge, off: 0.14 * lunge, cy, cx: 1 / Math.sqrt(cy), ln, lw: 1 / Math.sqrt(ln) };
}

// 12/11: ボイランの煙突の煙の勢い（揺れ物）。以前は状態で出る速さを切り替えるだけで（切り替えの瞬間に煙が跳ぶ）、
// 溜めの噴き上がりも、膨らんだときの途切れも無かった。
// smokePhase: 出る速さ rate（回/秒）を積分した位相。速さが変わっても煙の位置が飛ばない（s は敵ごとの状態）
export function smokePhase(s, rate, t) {
  if (s.spT == null || t < s.spT || t - s.spT > 0.25) { s.spT = t; s.sph = s.sph || 0; return s.sph; }
  s.sph = (s.sph || 0) + (t - s.spT) * rate; s.spT = t; return s.sph;
}
// puffShape: 1 つの煙の玉（k は 0〜1 の進み、cyc は何回目か）。mode: 0 ふだん、1 溜め（勢いよく噴き上がって減速し大きく広がる）、
// 2 膨らみ（押さえつけられてぷすぷすと途切れ、低く小さい）。rise は上がる量、r は半径、a は濃さ
export function puffShape(k, mode, cyc) {
  if (mode === 1) { const e = 1 - (1 - k) ** 2.2; return { rise: 0.55 * e, r: 0.06 + 0.11 * k, a: 0.75 * (1 - k) }; }
  if (mode === 2) { const on = Math.sin(cyc * 12.9898) * 43758.5453 % 1; const gate = Math.abs(on) > 0.45 ? 1 : 0; return { rise: 0.2 * k, r: 0.035 + 0.04 * k, a: 0.5 * (1 - k) * gate }; }
  return { rise: 0.35 * k, r: 0.05 + 0.07 * k, a: 0.55 * (1 - k) };
}

// 12/11: 主人公の目線（以前は待機のしぐさで見回すだけで、近い敵を見なかった）。いちばん近い敵への向き（dx, dy、盤の座標）を、
// 身構えの強さ threat（0〜1）の分だけ目で追う。faceSign は向き（右 1・左 -1）で、絵の中の前後に直す。後ろは見きれないので浅く
export function heroGaze(dx, dy, threat, faceSign) {
  const d = Math.hypot(dx, dy); if (!(d > 1e-6) || !(threat > 0)) return [0, 0];
  const w = Math.min(1, threat), fx = (dx / d) * (faceSign < 0 ? -1 : 1);
  return [Math.max(-0.4, fx) * w, (dy / d) * w];
}

// 12/11: ボイランの口の開き（2D の式を 3D と共有。以前の 3D は状態で大きさが 0.6 / 1.5 / 2.4 に 1 コマで切り替わっていた）。
// anger は angerEase でならした怒りの量、yawn はあくびの量。戻り値は 2D の絵の単位の開き（ふだん 0.015・吐くと 0.12）
export function fireMouthOpen(state, t, amt, anger, fright = 0, yawn = 0) {
  const breathing = state === 'breath', charging = state === 'charge';
  const FF = fireFace(anger, amt, fright);
  const tgt = breathing ? 0.12 : charging ? 0.04 + 0.05 * Math.min(1, (t || 0) * 2) : 0.015;
  return 0.015 + (tgt - 0.015) * Math.min(1, FF.brow / 0.95 + (breathing ? 1 : 0)) + FF.open + 0.11 * yawn;
}

// 12/11: プクモの喜び（主人公がやられたとき）。以前は何事もなかったように跳ね続けていた。
// やられてから 0.15〜0.4 秒で笑顔（目が「^ ^」・口が大きく開いた D の形）になり、その場で小刻みに跳ねて喜ぶ。
// ct は主人公がやられてからの秒、off は個体ごとのずれ。戻り値 joy 0〜1、hop は跳ねる高さ（絵の単位、上が正）
export function gloatJoy(ct, off = 0) {
  if (!(ct >= 0)) return { joy: 0, hop: 0 };
  const joy = smoothRange(0.15, 0.4, ct);
  return { joy, hop: Math.abs(Math.sin(ct * 9 + off * 2.3)) * 0.1 * joy };
}

// 12/11: 3D（デスクトップ一人称）のやられ。以前は視点が止まったまま暗くなるだけだった。
// 当たった瞬間に頭がはじかれて上を向き（0.12 秒）、横に傾きながら膝が落ちるように沈み（0.15〜0.85 秒）、
// 床に着くと小さく弾んで止まり、うつむく。岩につぶされたときは低く速く沈む。VR では使わない（酔うため暗転のみ）
// t はやられてからの秒、side は傾く向き（±1）。戻り値 y（目の高さの差 m・下が負）、pitch・roll（ラジアン）
export function fpDeathPose(t, cause = 'enemy', side = 1) {
  if (!(t >= 0)) return { y: 0, pitch: 0, roll: 0 };
  const crush = cause === 'rock', depth = crush ? 0.85 : 0.6, t1 = crush ? 0.45 : 0.85;
  const knock = t < 0.12 ? Math.sin((t / 0.12) * Math.PI / 2) : Math.exp(-(t - 0.12) * 9); // はじかれ: 速く出て、すぐ抜ける
  const fall = smoothRange(0.15, t1, t), k = fall * fall; // 膝が抜けるように、だんだん速く沈む
  const bounce = t > t1 ? Math.exp(-(t - t1) * 10) * Math.sin((t - t1) * 28) * 0.04 : 0; // 床に着いて小さく弾む
  return {
    y: -depth * k + bounce,
    pitch: (crush ? 0.08 : 0.22) * knock - 0.38 * smoothRange(0.3, t1 + 0.35, t),
    roll: side * (0.1 * knock + 0.3 * smoothRange(0.1, t1 + 0.1, t)),
  };
}

// 12/11: 3D の破裂の光の形。以前はどの敵も同じ白い丸い輪だった。
// プクモ（丸い体）は丸い輪で青緑、ボイラン（横に広い釜）は横長につぶれた輪で橙。光は速く広がって 0.45 秒で消え、
// 周りを照らす光の強さは (1-k)² で抜ける。k は 0〜1（輪の寿命に対する割合）
export function popFlash(type, k) {
  const u = Math.max(0, Math.min(1, k)), grow = 0.4 + (1 - (1 - u) * (1 - u)) * 2.4; // 速く出てゆっくり広がる
  const fire = type === 'fire';
  return { sx: grow * (fire ? 1.3 : 1), sy: grow * (fire ? 0.75 : 1), color: fire ? 0xffb347 : 0x7dffd0, opacity: 1 - u, light: 6 * (1 - u) * (1 - u) };
}

// 12/11: 主人公に追いついた瞬間の止まり。以前は敵が 1 tick でぴたりと止まり（速さ 3 セル/秒 → 0 の段差）、
// 見えない壁に当たったように見えた。止まる直前の速さ v（毎秒）の勢いで、時定数 tau で減速しながら少し滑って止まる。
// 戻り値は位置のずれ（v と同じ単位 × 秒）。滑る距離の合計は v × tau、半分は tau × 0.7 秒で進む
export function catchSlide(t, vx, vy, tau = 0.07) {
  if (!(t > 0)) return [0, 0];
  const k = tau * (1 - Math.exp(-t / tau));
  return [vx * k, vy * k];
}

// 12/11: 通り抜けから実体に戻るときの「高い所からの着地」。以前はその場で縦に伸びて戻るだけで、落ちてきた重さがなかった。
// 0.1 秒で上（0.35 セル）から縦に伸びて落ち（だんだん速く）、着いた瞬間に大きくつぶれ（縦 0.68・横 1.24）、
// 減衰ばねで揺れ戻す。着地と同時に土ぼこりが普段の跳ねより大きく広がる（dust は landDust に渡す秒、未着地は -1）
export const EMERGE_FALL = 0.1;
export function emergeDrop(k) {
  if (!(k >= 0)) return { dy: 0, sx: 1, sy: 1, dust: -1 };
  if (k < EMERGE_FALL) { const u = k / EMERGE_FALL; return { dy: -0.35 * (1 - u * u), sx: 0.86, sy: 1.22, dust: -1 }; }
  const k2 = k - EMERGE_FALL, w = Math.exp(-k2 * 8) * Math.cos(k2 * 22);
  return { dy: 0, sx: 1 + 0.24 * w, sy: 1 - 0.32 * w, dust: k2 };
}
// 12/11: 土ぼこりの色を地層に合わせる（以前はどの面・どの深さでも同じ砂色）。その深さの地層の色を明るい砂色へ寄せる
export function dustTint(hex, mix = 0.45) {
  const n = parseInt(String(hex).replace('#', ''), 16), c = [n >> 16 & 255, n >> 8 & 255, n & 255], s = [240, 220, 180];
  return c.map((v, i) => Math.round(v + (s[i] - v) * mix));
}
// 行 y（セル）が 4 段の地層のどれか（2D の土は 1 行目から下を 4 等分して塗っている）
export function bandAt(y, rows) { return Math.max(0, Math.min(3, Math.floor((y - 0.5) / ((rows - 1) / 4)))); }

// 12/11: 主人公が落石に驚いて跳び退く（見た目だけ。当たり判定・位置は変えない）。以前は真上で岩が落ち始めても棒立ちだった。
// 0〜0.06 秒: ためでしゃがむ（予備動作）→ 0.06〜0.36 秒: 後ろへ反って跳ぶ（上りは縦に伸び、頂点 0.3 セル、放物線）
// → 着地で大きくつぶれ（縦 0.74）、減衰ばねで戻る。t は落ち始めを見つけてからの秒。dust は着地からの秒（未着地は -1）
export const DODGE_UP = 0.06, DODGE_AIR = 0.3;
export function dodgeHop(t) {
  const none = { dy: 0, sx: 1, sy: 1, lean: 0, dust: -1, k: 0 };
  if (!(t >= 0) || t > 1) return none;
  if (t < DODGE_UP) { const u = Math.sin((t / DODGE_UP) * Math.PI / 2); return { dy: 0, sx: 1 + 0.1 * u, sy: 1 - 0.16 * u, lean: 0.12 * u, dust: -1, k: u }; }
  const a = t - DODGE_UP;
  if (a < DODGE_AIR) { const u = a / DODGE_AIR, v = 1 - 2 * u; // v: 上りで正、下りで負
    return { dy: -0.3 * 4 * u * (1 - u), sx: 1 - 0.06 * v, sy: 1 + 0.12 * v, lean: -0.22 * Math.sin(Math.PI * u), dust: -1, k: 1 }; }
  const b = a - DODGE_AIR, w = Math.exp(-b * 10) * Math.cos(b * 20);
  return { dy: 0, sx: 1 + 0.18 * w, sy: 1 - 0.26 * w, lean: 0.05 * w, dust: b, k: Math.exp(-b * 6) };
}

// 12/11: 3D の敵の向き変えの足の踏み替え。以前は体ごと 0.13 秒ほどで回るだけで、足が床の上を滑って回っていた。
// rem は体がまだ回り残している角（ラジアン、向けたい向き − 今の向き）。回り残しが大きいほど強く、
// 左右の足を交互に持ち上げ（毎秒 4 回）、着いている足は元の向きに残り、上がった足が新しい向きへ先に回る。
// 戻り値 feet[i] = { lift（m）, yaw（体に対する足の向き、ラジアン） }
export function turnShuffle(rem, t) {
  const w = Math.min(1, Math.max(0, (Math.abs(rem) - 0.05) / 0.45));
  return [0, 1].map((i) => {
    const up = w > 0 ? Math.max(0, Math.sin(t * 25 + i * Math.PI)) : 0;
    return { lift: 0.07 * w * up, yaw: w > 0 ? -rem * (1 - up) * 0.7 : 0 };
  });
}

// 12/11: プクモの触角を坑道の天井で曲げる。以前は横の通路（上が土）でも触角が天井の土に 0.2 セルほど刺さったまま描かれていた。
// 葉の先（ty − 0.06）が天井 ceil（体の座標、上が負）より上へ出る分だけ先を下げ、その分を外へ寝かせる（長さを保つ）。
// 根元が天井の下にあれば曲がるだけ、天井が無い（null）ときはそのまま。戻り値 [tx, ty, bent 0〜1]
export function antennaBend(s, bx, by, tx, ty, ceil) {
  if (ceil == null) return [tx, ty, 0];
  const over = ceil - (ty - 0.06); if (over <= 0) return [tx, ty, 0];
  const room = Math.max(0, by - ceil - 0.06), dn = Math.min(over, Math.max(0, by - ty - 0.02) * 0.95); // 根元より下へは曲げない
  return [tx + s * Math.min(0.2, dn * 0.9), ty + dn, Math.min(1, dn / 0.15) * (room > 0 ? 1 : 0.5)];
}

// 12/12: 岩の好機（戦術性の計測で、岩で倒した数が全面 0 だった。2 面以降は敵が岩の落ちる道に入る時間が 5〜17% あるのに、
// ポンプのほうが早くて岩という選択肢に気づかない）。支えられた岩の下の土が 1〜2 段で、その下の開いた通路（落ちる道）に
// 歩いている敵がいれば true。open(c, r) は開いたセルか、enemies は {x, y, alive, state}
export function rockOpportunity(open, rows, k, enemies) {
  if (k.state !== 'held' || open(k.c, k.r + 1)) return false;
  let r = k.r + 1; while (r < rows && !open(k.c, r)) r++;
  if (r >= rows || r - k.r > 3) return false;
  let bt = r; while (open(k.c, bt + 1)) bt++;
  return enemies.some((e) => e.alive && e.state === 'walk' && Math.abs(e.x - k.c) < 0.45 && e.y >= r - 0.5 && e.y < bt + 0.5);
}

// 12/12（自走 187 回目）: 岩の「誘い込み」の好機。横切る敵は揺れ（ふつう 0.8 秒）の間に通り過ぎてしまう（敵 2.6 セル/秒）ので、
// 人のやり方「追ってくる敵を岩の下へ連れてくる」を数える。支えられた岩の真下が土で、主人公がその土まで 5 セル以内、
// 歩いて追ってくる敵が主人公から 4 セル以内にいるとき true。自動プレイヤーの作戦と、2D の岩の光る輪の両方で使う
export const LURE_REACH = 5, LURE_CHASE = 4;
export function lureOpportunity(open, k, P, enemies) {
  if (k.state !== 'held' || open(k.c, k.r + 1)) return false;
  if (Math.abs(k.c - Math.round(P.x)) + Math.abs(k.r + 1 - Math.round(P.y)) > LURE_REACH) return false;
  return enemies.some((e) => e.alive && e.state === 'walk' && Math.hypot(e.x - P.x, e.y - P.y) < LURE_CHASE);
}

// 12/12（自走 188 回目）: 4 方向の入力の境目（45°）のねばり。タッチの方向パッドとスティックは、指が 45° 付近で少し揺れるだけで
// 上下と左右が入れ替わり、主人公が土をギザギザに掘っていた。今の向きの軸は境目から STICK_HYST 度ぶん越えるまで保つ（前の向きが無ければ従来どおり）
export const STICK_HYST = 12;
export function stickDir(dx, dy, prev = null) {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  let horiz = ax > ay;
  if (prev) {
    const t = Math.tan(((45 + STICK_HYST) * Math.PI) / 180), wasH = prev === 'left' || prev === 'right';
    horiz = wasH ? ay <= ax * t : ax > ay * t;
  }
  return horiz ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
}
