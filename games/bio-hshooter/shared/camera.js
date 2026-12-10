// 大画面のカメラ（動き 16 番、自走 154）: 自機の高さを遅れて追い、揺れは周期の違う正弦の和。
// 揺れの強さは論理の s.shake（1 tick ごとに ×0.9 で段々に落ちる）をそのまま使わず、
// 新しく強まったときだけ受け取り、あとは実時間の指数で落とす → 120Hz でも 1 コマおきの段が出ない。
import { FIELD_W, FIELD_H } from './game-core.js';

export const SHAKE_DECAY = -60 * Math.log(0.9); // 論理の 1 tick ×0.9 と同じ速さ（約 6.3/秒）
export const SHAKE_AMP = 0.5;
export const SHAKE_CAP = 0.6; // 揺れのずれの上限（u）。画面の高さ 18u の約 3%

export function createCam() { return { y: FIELD_H / 2, t: 0, sh: 0, raw: 0, scale: 1 }; }

export function camStep(c, py, shake, dt) {
  shake = shake || 0;
  if (shake > c.raw + 1e-4) c.sh = Math.max(c.sh, shake); // 強まった瞬間だけ受け取る（ボス前の地鳴りのように毎 tick 0.08 へ戻すものも含む）
  c.raw = shake;
  c.sh *= Math.exp(-SHAKE_DECAY * dt);
  if (c.sh < shake * 0.9 - 1e-4) c.sh = shake * 0.9; // 論理が強いまま保つ間（地鳴り）は下がりすぎない
  c.t += dt;
  const T = (py - FIELD_H / 2) * 0.05;
  c.y = FIELD_H / 2 + ((c.y - FIELD_H / 2) - T) * Math.exp(-3 * dt) + T;
  const a = c.sh * SHAKE_AMP * c.scale;
  let x = a * (Math.sin(c.t * 47) + 0.6 * Math.sin(c.t * 29 + 1.3)), y = a * (Math.sin(c.t * 41 + 2.1) + 0.6 * Math.sin(c.t * 33));
  // 動き 16 番（自走 181）: 揺れのずれを SHAKE_CAP で柔らかく頭打ち（小さな揺れはそのまま、大きな揺れは tanh で抑える）。
  // 以前は最後のボスの撃破で 0.95u（画面の高さの 5%）・カメラの速さ 57u/秒まで振れていた
  const off = Math.hypot(x, y); if (off > 1e-6) { const k = SHAKE_CAP * Math.tanh(off / SHAKE_CAP) / off; x *= k; y *= k; }
  return { x: FIELD_W / 2 + x, y: c.y + y, lookX: FIELD_W / 2 + x * 0.3, lookY: FIELD_H / 2 + (c.y - FIELD_H / 2) * 0.6 };
}
