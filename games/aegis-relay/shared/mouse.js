// AEGIS RELAY — マウス操作（2D 版）。マウスを動かすと自機がポインタを追いかけ、左ボタンを押している間は撃つ。右クリックでポーズ。
// キーボード・ゲームパッド・タッチを使うとマウス操作は止まる（もう一度マウスを動かすと再開）。
// 自機の速さは sim が決めるので、マウスでも速くはならない（向きと強さだけを渡す）。
import { TUNING, HZ } from './rules.js';

export function installMouse(root, input, app, getLayout) {
  const tgt = { x: 0, y: 0, on: false, down: false };
  const aim = (on) => document.documentElement.classList.toggle('aim', on); // マウスで動かしている間はポインタを照準の形にする
  const off = () => { aim(false); if (tgt.on) { tgt.on = false; tgt.down = false; input.ext.mx = input.ext.my = 0; input.ext.fire = false; } };
  const toField = (e) => { const l = getLayout(); if (!l) return false; tgt.x = (e.clientX - l.fx) / l.u; tgt.y = (e.clientY - l.fy) / l.u; return true; };
  addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || app.screen !== 'play') return; if (toField(e)) { tgt.on = true; input.device = 'mouse'; } });
  addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') { if (e.button === 0 && app.screen === 'play' && toField(e)) { tgt.on = true; tgt.down = true; input.device = 'mouse'; } } else off(); }, true);
  addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse' && e.button === 0) tgt.down = false; }, true);
  addEventListener('keydown', off, true); addEventListener('blur', off);
  addEventListener('contextmenu', (e) => { if (app.screen === 'play') { e.preventDefault(); app.pause('user'); } });
  return {
    get active() { return tgt.on; }, target: tgt,
    // 毎フレーム: ポインタへの向きと強さを input.ext に書く。近づいたら減速してぴたりと止まる
    update() {
      if (!tgt.on) return;
      const g = app.game; if (app.screen !== 'play' || !g) { off(); return; }
      aim(true);
      const p = g.player, dx = tgt.x - p.x, dy = tgt.y - p.y, d = Math.hypot(dx, dy), step = TUNING.player.speed / HZ;
      if (!p.alive || d < 0.35) { input.ext.mx = input.ext.my = 0; } else { const k = Math.min(1, d / step) / d; input.ext.mx = dx * k; input.ext.my = dy * k; }
      input.ext.fire = tgt.down;
    },
  };
}
