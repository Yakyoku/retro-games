// 2D 版のカメラ（描画から切り離した純粋な計算。tools/e2e/motion-measure.mjs で毎フレーム記録して確かめる）
// 縦はプレイヤーの階を、横は（寄りのとき）向いている方を少し先まで見せて追う。回転・強い揺れはしない。
// かごで移動している間は進む向きへ視野を寄せ、行き先の階を早めに見せる。
// 追従は臨界減衰のばね（smoothDamp）。速さが段差なく変わり（行き先が急に変わってもカメラは急発進しない）、
// フレームレートが変わっても同じ時間で追いつく。
import { W } from '../../shared/core/const.js';

export const CAM_K = { yTime: 0.2, xTime: 0.38, leadOn: 2.2, leadOff: 1.6, lookAhead: 2.4, faceHold: 0.25, carLead: 1.7, headY: 1.35 };
const ease = (k, dt) => 1 - Math.exp(-k * dt);
// 臨界減衰で cur を target へ近づける。st: 追いつくまでのおよその時間（秒）。戻り値 [位置, 速さ]
export function smoothDamp(cur, target, vel, st, dt) {
  const w = 2 / st, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const ch = cur - target, tmp = (vel + w * ch) * dt;
  return [target + (ch + tmp) * e, (vel - w * tmp) * e];
}

export class Camera2D {
  constructor() { this.x = null; this.y = null; this.vx = 0; this.vy = 0; this.lead = 0; this.ground = null; this.lookFace = null; this.faceT = 0; }
  // viewW: 横に見える幅（m）、near: 寄りのとき true。戻り値は視野の左端 x と中心 y（m）
  update(p, dt, viewW, near, snap = false) {
    const rc = p.support && p.support.kind === 'car' ? p.support.car : null;
    const leadT = rc && rc.state === 'moving' ? Math.sign(rc.target - rc.y) * CAM_K.carLead : 0;
    this.lead += (leadT - this.lead) * ease(leadT ? CAM_K.leadOn : CAM_K.leadOff, dt);
    if (snap) this.lead = 0;
    // 跳んでいる間は着地前の高さを見続ける（小さなジャンプで画面が上下しない）。0.6m より下へ落ちたら追う
    if (this.ground == null || snap || p.grounded || p.state !== 'play') this.ground = p.y;
    else if (p.y < this.ground - 0.6) this.ground = p.y + 0.6;
    const ty = this.ground + CAM_K.headY + this.lead;
    if (this.y == null || snap) { this.y = ty; this.vy = 0; }
    [this.y, this.vy] = smoothDamp(this.y, ty, this.vy, CAM_K.yTime, dt);
    const x0min = -1.2, x0max = W + 1.2 - viewW;
    // 先読みの向きは、新しい向きが 0.25 秒続いてから切り替える（後ろへ 1 発撃ち返すだけでカメラが振れないように）
    const face = p.face || 1;
    if (this.lookFace == null || snap) { this.lookFace = face; this.faceT = 0; }
    else if (face !== this.lookFace) { this.faceT += dt; if (this.faceT >= CAM_K.faceHold) { this.lookFace = face; this.faceT = 0; } }
    else this.faceT = 0;
    const look = near ? this.lookFace * CAM_K.lookAhead : 0;
    const tx = Math.max(x0min, Math.min(x0max, p.x + look - viewW / 2));
    if (this.x == null || snap) { this.x = tx; this.vx = 0; }
    [this.x, this.vx] = smoothDamp(this.x, tx, this.vx, CAM_K.xTime, dt);
    return { x0: viewW >= W + 2 ? -(viewW - W) / 2 : this.x, cy: this.y };
  }
}
