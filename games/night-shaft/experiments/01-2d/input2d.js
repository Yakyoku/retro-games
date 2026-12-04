// 2D 版の入力: キーボード・ゲームパッド・タッチを 1 つの「操作」にまとめる。
// フォーカス喪失・タブ切替・タッチのキャンセル・ゲームパッド切断では、押しっぱなしを必ず解除する。
const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  KeyZ: 'fire', KeyJ: 'fire', KeyX: 'jump', Space: 'jump', KeyK: 'jump', Escape: 'pause', KeyP: 'pause', Enter: 'ok', NumpadEnter: 'ok', Backspace: 'back',
};
const DEAD = 0.38;

export class Input2D {
  constructor() {
    this.keys = new Set(); this.tapped = new Set(); this.touch = {}; this.prev = {}; this.device = 'kb'; this.pad = null; this.padName = ''; this.padStyle = 'xbox';
    this.listeners = [];
    this.onDevice = null; this.onPadChange = null;
    addEventListener('keydown', (e) => {
      const a = KEYMAP[e.code];
      if (!a) return;
      if (!e.metaKey && !e.ctrlKey) e.preventDefault();
      this.keys.add(a); this.tapped.add(a); this.setDevice('kb');
    }, { passive: false });
    addEventListener('keyup', (e) => { const a = KEYMAP[e.code]; if (a) this.keys.delete(a); });
    const clear = () => this.releaseAll();
    addEventListener('blur', clear);
    document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); });
    addEventListener('gamepadconnected', (e) => { this.padLabel(e.gamepad); this.onPadChange && this.onPadChange(true, e.gamepad.id); });
    addEventListener('gamepaddisconnected', (e) => { this.padHeld = {}; this.onPadChange && this.onPadChange(false, e.gamepad.id); });
  }
  releaseAll() { this.keys.clear(); this.tapped.clear(); this.touch = {}; this.padHeld = {}; this.resetTouchUi && this.resetTouchUi(); }
  setDevice(d) { if (this.device !== d) { this.device = d; this.onDevice && this.onDevice(d); } }
  padLabel(gp) {
    const id = (gp && gp.id || '').toLowerCase();
    this.padName = gp ? gp.id : '';
    this.padStyle = /054c|playstation|dualsense|dualshock/.test(id) ? 'ps' : /057e|nintendo|pro controller/.test(id) ? 'nin' : 'xbox';
  }

  // タッチ操作盤をつなぐ（index.html の #touch）
  bindTouch(root) {
    const pad = root.querySelector('[data-pad]');
    const btns = root.querySelectorAll('[data-btn]');
    const padState = new Map();
    const updPad = () => {
      let l = false, r = false, u = false, d = false;
      for (const v of padState.values()) { l ||= v.l; r ||= v.r; u ||= v.u; d ||= v.d; }
      Object.assign(this.touch, { left: l, right: r, up: u, down: d });
      pad.dataset.dir = (u ? 'u' : '') + (d ? 'd' : '') + (l ? 'l' : '') + (r ? 'r' : '');
    };
    const padMove = (e) => {
      const b = pad.getBoundingClientRect();
      const dx = (e.clientX - (b.left + b.width / 2)) / (b.width / 2), dy = (e.clientY - (b.top + b.height / 2)) / (b.height / 2);
      const mag = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      const v = { l: false, r: false, u: false, d: false };
      if (mag > 0.22) {
        // 8 方向。左右は広め（移動を優先）、上下は斜めでも入るが ±35°
        const deg = a * 180 / Math.PI;
        v.r = deg > -60 && deg < 60; v.l = deg > 120 || deg < -120;
        v.u = deg < -35 && deg > -145; v.d = deg > 35 && deg < 145;
      }
      padState.set(e.pointerId, v); updPad();
    };
    pad.addEventListener('pointerdown', (e) => { e.preventDefault(); pad.setPointerCapture(e.pointerId); this.setDevice('touch'); padMove(e); });
    pad.addEventListener('pointermove', (e) => { if (padState.has(e.pointerId)) padMove(e); });
    const padEnd = (e) => { padState.delete(e.pointerId); updPad(); };
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(ev, padEnd);
    // ボタン: 右側の操作盤全体で受け、指にいちばん近いボタン（半径の 1.4 倍まで）に割り当てる。
    // ボタンの間のすき間を押しても反応し、指を滑らせると隣のボタンに切り替わる（ジャンプ→射撃など）
    const panel = btns.length ? btns[0].parentElement : null;
    const owner = new Map(); // pointerId → ボタン名
    const nearest = (x, y) => {
      let best = null, bd = Infinity;
      for (const b of btns) {
        const r = b.getBoundingClientRect(); const rad = r.width / 2;
        const d = Math.hypot(x - (r.left + rad), y - (r.top + r.height / 2)) / rad;
        if (d < bd) { bd = d; best = b.dataset.btn; }
      }
      return bd <= 1.4 ? best : null;
    };
    const updBtns = () => {
      const on = new Set(owner.values());
      for (const b of btns) { const v = on.has(b.dataset.btn); this.touch[b.dataset.btn] = v; b.classList.toggle('on', v); }
    };
    this.touchAt = nearest; // 試験用
    if (panel) {
      panel.addEventListener('pointerdown', (e) => { const n = nearest(e.clientX, e.clientY); if (!n) return; e.preventDefault(); panel.setPointerCapture(e.pointerId); owner.set(e.pointerId, n); updBtns(); this.setDevice('touch'); });
      panel.addEventListener('pointermove', (e) => { if (!owner.has(e.pointerId)) return; const n = nearest(e.clientX, e.clientY); if (n && n !== owner.get(e.pointerId)) { owner.set(e.pointerId, n); updBtns(); } });
      const end = (e) => { if (owner.delete(e.pointerId)) updBtns(); };
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) panel.addEventListener(ev, end);
    }
    this.resetTouchUi = () => { padState.clear(); updPad(); owner.clear(); updBtns(); };
  }

  pollPad() {
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
    const gp = pads.find((p) => p.connected);
    const h = {};
    if (gp) {
      if (gp.id !== this.padName) this.padLabel(gp);
      const b = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      const mag = Math.hypot(ax, ay);
      const sx = mag > DEAD ? ax : 0, sy = mag > DEAD ? ay : 0;
      h.left = b(14) || sx < -0.5; h.right = b(15) || sx > 0.5;
      h.up = b(12) || sy < -0.6; h.down = b(13) || sy > 0.6;
      h.jump = b(0); h.fire = b(2) || b(3) || b(7) || b(5); h.pause = b(9); h.back = b(1); h.ok = b(0);
      if (Object.values(h).some(Boolean)) this.setDevice('pad');
    }
    this.padHeld = h;
    return h;
  }

  poll() {
    const pad = this.pollPad();
    // 1 フレームの間に押して離したキーも、次の読み取りまでは押されたことにする（短い押下を取りこぼさない）
    const kb = (a) => this.keys.has(a) || this.tapped.has(a);
    const k = (a) => kb(a) || !!pad[a] || !!this.touch[a];
    const cur = {
      left: k('left'), right: k('right'), up: k('up'), down: k('down'), fire: k('fire'), jump: k('jump'),
      pause: k('pause'), ok: kb('ok') || kb('jump') || !!pad.ok, back: kb('back') || !!pad.back || kb('pause'),
    };
    this.tapped.clear();
    const edge = {};
    for (const [a, v] of Object.entries(cur)) edge[a] = v && !this.prev[a];
    this.prev = cur;
    return { held: cur, edge };
  }
}

export const PAD_GLYPH = {
  xbox: { jump: 'A', fire: 'X', back: 'B', pause: 'Menu' },
  ps: { jump: '×', fire: '□', back: '○', pause: 'OPTIONS' },
  nin: { jump: 'B', fire: 'Y', back: 'A', pause: '+' },
};
