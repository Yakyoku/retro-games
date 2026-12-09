// 相棒ピコの表情の移り変わり（見た目専用）: 表情を一瞬で切り替えず、0.2 秒かけて寄せ、少し残してから 0.35 秒で戻す
// うれしさには強さがある（スピードアップなど小さい装備 0.6、レーザー・オプション・シールドなど大きい装備 1.0）
export const FACE = { attack: 0.2, release: 0.35, fireIn: 0.08, fireOut: 0.15, hold: { happy: 0.9, wow: 0.7 } };
const BIG = { LASER: 1, OPTION: 1, SHIELD: 1, '?': 1 };
export const joyOf = (item) => (BIG[item] ? 1 : 0.6);
// 合図から気分を作る（render2d・render3d の両方）
export function moodFrom(ev, now) {
  if (ev.t === 'powerup') return { m: 'happy', k: joyOf(ev.item), until: now + FACE.hold.happy, at: now };
  if (ev.t === 'shieldhit' || ev.t === 'die') return { m: 'wow', k: 1, until: now + FACE.hold.wow, at: now };
  return null;
}
const toward = (v, t, up, down, dt) => (t > v ? Math.min(t, v + dt / up) : Math.max(t, v - dt / down));
// st: ピコ 1 体ぶんの状態。戻り値の happy・wow・fire は 0..1（happy は強さを掛けた値）
export function face(st, mood, now, firing, dt) {
  const md = mood && mood.until > now ? mood : null;
  const th = md && md.m === 'happy' ? md.k : 0, tw = md && md.m === 'wow' ? 1 : 0, tf = firing && !md ? 1 : 0;
  dt = Math.min(Math.max(dt, 0), 0.1);   // 時間が戻った時（タブの切り替え・描画の割り込み）に表情が範囲の外へ飛ばないように
  st.h = toward(st.h || 0, th, FACE.attack, FACE.release, dt);
  st.w = toward(st.w || 0, tw, FACE.attack * 0.5, FACE.release, dt);   // びっくりは速めに出る
  st.f = toward(st.f || 0, tf, FACE.fireIn, FACE.fireOut, dt);
  st.ph = (st.ph || 0) + dt * (st.h > 0.01 ? 1 : 0); if (st.h <= 0.01) st.ph = 0;
  return { happy: st.h, wow: st.w, fire: st.f * (1 - Math.max(st.h, st.w)), hop: -Math.abs(Math.sin(st.ph * 10)) * 0.07 * st.h, calm: 1 - Math.max(st.h, st.w) };
}
// ボスの怒りの表情（見た目だけ）: 体力が 1/3 を切った瞬間に切り替えず、0.35 秒かけて目を細め・瞳孔を細め・虹彩を赤へ移す。
// 出だしと終わりをゆるめる（smoothstep）。怒りが解けることはない（倒れた時は消える）
export const ANGER = { dur: 0.35 };
export function angerLevel(st, angry, dt) {
  st.ar = Math.max(0, Math.min(1, (st.ar || 0) + (angry ? 1 : -1) * Math.min(Math.max(dt, 0), 0.1) / ANGER.dur));
  const u = st.ar; return u * u * (3 - 2 * u);
}
