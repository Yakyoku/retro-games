// ツイン・ガーデン — 入力（キーボード・ゲームパッド）を共通コマンドへ変換する
// 出力: dir() → { r:{x,y}, b:{x,y} }（盤面の向き。y は下向き＝手前）、menu() → 'up'|'down'|'left'|'right'|'ok'|'back'|'pause' の列
// タッチ（2D）と WebXR コントローラー（VR）は、それぞれのページから extra として足し込む。

export const DEFAULT_KEYS = {
  rUp: 'KeyW', rDown: 'KeyS', rLeft: 'KeyA', rRight: 'KeyD',
  bUp: 'ArrowUp', bDown: 'ArrowDown', bLeft: 'ArrowLeft', bRight: 'ArrowRight',
};
/** 移動に割り当てられないキー（決定・戻る・一時停止・フォーカスの移動に使う）。割り当てると押すたびに一時停止などが起きる */
export const RESERVED_KEYS = ['Enter', 'NumpadEnter', 'Space', 'Escape', 'Backspace', 'KeyP', 'Tab'];

export const KEY_LABELS = {
  rUp: '[赤|あか] [上|うえ]', rDown: '[赤|あか] [下|した]', rLeft: '[赤|あか] [左|ひだり]', rRight: '[赤|あか] [右|みぎ]',
  bUp: '[青|あお] [上|うえ]', bDown: '[青|あお] [下|した]', bLeft: '[青|あお] [左|ひだり]', bRight: '[青|あお] [右|みぎ]',
};
const DEAD = 0.2;

// 記号のキーと左右のある修飾キーの見せ方。前は Up・Left などを文字列のどこでも矢印に置き換えていたので、
// ShiftLeft が「Shift←」、PageUp が「Page↑」と矢印のキーのように見えた（VR の板にも出るので、左右はひらがな）
const KEY_SYMBOL = { Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Minus: '-', Equal: '=',
  BracketLeft: '[', BracketRight: ']', Backquote: '`', IntlRo: 'ろ', IntlYen: '¥', CapsLock: 'Caps', ContextMenu: 'Menu',
  NumpadAdd: 'テンキー+', NumpadSubtract: 'テンキー-', NumpadMultiply: 'テンキー*', NumpadDivide: 'テンキー/', NumpadDecimal: 'テンキー.' };
const ARROW = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
const MOD = { Shift: 'Shift', Control: 'Ctrl', Alt: 'Alt', Meta: 'Meta', OS: 'Meta' };
export function keyName(code) {
  if (!code) return '—';
  if (ARROW[code]) return ARROW[code];
  if (KEY_SYMBOL[code]) return KEY_SYMBOL[code];
  let m = /^(Shift|Control|Alt|Meta|OS)(Left|Right)$/.exec(code);
  if (m) return (m[2] === 'Left' ? 'ひだり' : 'みぎ') + MOD[m[1]];
  if ((m = /^Numpad(\d)$/.exec(code))) return 'テンキー' + m[1];
  return code.replace(/^Key/, '').replace(/^Digit/, '');
}

const SIDE_DIRS = ['Up', 'Left', 'Down', 'Right'];
/**
 * 赤（side 'r'）・青（'b'）の 4 つのキーをまとめた呼び名（遊び方・一時停止の操作のおさらい・練習 1 の説明に使う）。
 * 前は文に「WASD」「矢印キー」と書いてあり、キー設定を変えても古いキーが案内されていた。
 * WASD・矢印キーの並びならその名前、ほかは 上・左・下・右 の順に並べる（1 字ずつなら続けて、長い名前があれば空白で）。
 * ruby が true なら「矢印」に読みを付ける（rubyAuto を通す文に入れるときは false）
 */
export function keySetName(keys, side, ruby = true) {
  const ks = SIDE_DIRS.map((d) => (keys && keys[side + d]) || DEFAULT_KEYS[side + d]);
  const same = (pre) => SIDE_DIRS.every((d, i) => ks[i] === DEFAULT_KEYS[pre + d]);
  if (same('r')) return 'WASD';
  if (same('b')) return ruby ? '[矢印|やじるし]キー' : '矢印キー';
  const names = ks.map(keyName);
  return names.every((n) => n.length === 1) ? names.join('') : names.join(' ');
}
/** 決まった文の「WASD」「矢印」を、変えたキーの名前に置き換える（変えていない側はそのまま） */
export function withKeyNames(text, keys) {
  let s = String(text);
  const r = keySetName(keys, 'r', false), b = keySetName(keys, 'b', false);
  if (r !== 'WASD') s = s.replace('WASD', r);
  if (b !== '矢印キー') s = s.replace(/矢印(キー)?/, b);
  return s;
}

/** 円形のデッドゾーン（中心付近を 0、外側を 0〜1 に引き伸ばす）と長さ 1 への正規化 */
export function deadzone(x, y, d = DEAD) {
  const l = Math.hypot(x, y);
  if (!(l > d)) return { x: 0, y: 0 };
  const k = Math.min(1, (l - d) / (1 - d)) / l;
  return { x: x * k, y: y * k };
}

/** 反対向きのキー（左右・上下）を同時に押したときは、あとから押したほうへ進む（打ち消して止まらない）。
 *  down は押した順に並ぶ Set（押しっぱなしのキーの繰り返しでは順番は変わらない） */
export function keyAxis(down, neg, pos) {
  const n = down.has(neg), p = down.has(pos);
  if (n && p) { let last = 0; for (const c of down) { if (c === neg) last = -1; else if (c === pos) last = 1; } return last; }
  return (p ? 1 : 0) - (n ? 1 : 0);
}

/** 片手モード: on で、青の入力がほぼ 0 なら赤の入力を左右反対にして青に入れる（両手で動かすのが難しい子ども向け。青を自分で動かせばそちらが優先） */
/** 標準配置のパッドの右側の 4 ボタン（0 下・1 右・2 左・3 上）を、青の十字キーとして読む（スティックの無いパッド用） */
export function faceDir(pressed) { return { x: (pressed(1) ? 1 : 0) - (pressed(2) ? 1 : 0), y: (pressed(0) ? 1 : 0) - (pressed(3) ? 1 : 0) }; }

export function mirrorAssist(out, on) {
  if (on && Math.hypot(out.b.x, out.b.y) < 0.05) { out.b.x = -out.r.x; out.b.y = out.r.y; }
  return out;
}

export class Input {
  constructor(keys) {
    this.keys = { ...DEFAULT_KEYS };
    // 保存された割り当てのうち、知っている項目で使えるキーだけを使う（古い保存や壊れた保存で一時停止のキーが移動にならないように）
    for (const [k, v] of Object.entries(keys || {})) if (k in DEFAULT_KEYS && typeof v === 'string' && !RESERVED_KEYS.includes(v)) this.keys[k] = v;
    this.dead = DEAD; // スティックの遊び（設定で変えられる）
    this.faceBlue = false; // 右の 4 ボタンで青を動かす（スティックの無いパッド用。遊んでいる間は B で一時停止しない）
    this.mirror = false; // 片手モード: 青に何も入力していないとき、赤の動きを左右反対にして青も動かす
    this.down = new Set();
    this.queue = [];
    this.padPrev = new Map();
    this.padRepeat = new Map();
    this.padLabel = 'xbox';
    this.capture = null; // キー変更中: (code) => void
    this.extra = [];     // 追加の方向入力源: () => ({r,b}) | null
    this.enabled = true;
    // 最後に使った操作の道具（'key'・'pad'・'touch'。まだ何も使っていなければ null）。一時停止の操作のおさらいを、その道具の説明だけにする
    this.lastDevice = null;
    this._kd = (e) => this.onKey(e, true);
    this._ku = (e) => this.onKey(e, false);
    addEventListener('keydown', this._kd);
    addEventListener('keyup', this._ku);
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' || e.pointerType === 'pen') this.lastDevice = 'touch'; }, { passive: true });
    addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.releaseAll(); });
    addEventListener('gamepaddisconnected', () => { this.releaseAll(); this.padPrev.clear(); this.pad = null; });
  }

  // 押されているものをすべて離したことにする。ゲームパッドの「直前の状態」は消さない
  // （消すと、押したままのボタンが次のフレームでもう一度「押された」ことになり、一時停止がすぐ解除される）
  releaseAll() { this.down.clear(); this.padRepeat.clear(); }

  onKey(e, isDown) {
    if (this.capture && isDown) {
      e.preventDefault();
      const f = this.capture; this.capture = null;
      f(e.code === 'Escape' ? null : e.code);
      return;
    }
    const code = e.code;
    const bound = Object.values(this.keys).includes(code);
    if (bound || ['Enter', 'Space', 'Escape', 'KeyP', 'Tab'].includes(code)) {
      if (!(e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) e.preventDefault();
    }
    if (isDown) {
      this.lastDevice = 'key';
      if (!e.repeat || ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        if (code === 'Enter' || code === 'Space') this.queue.push('ok');
        else if (code === 'Escape' || code === 'Backspace') this.queue.push('back');
        else if (code === 'KeyP') this.queue.push('pause');
        else if (code === 'ArrowUp' || code === this.keys.rUp) this.queue.push('up');
        else if (code === 'ArrowDown' || code === this.keys.rDown) this.queue.push('down');
        else if (code === 'ArrowLeft' || code === this.keys.rLeft) this.queue.push('left');
        else if (code === 'ArrowRight' || code === this.keys.rRight) this.queue.push('right');
      }
      this.down.add(code);
    } else this.down.delete(code);
  }

  /** 1 回の描画ごとに呼ぶ。ゲームパッドの状態を読み、メニュー用のコマンドを積む */
  poll(now = performance.now()) {
    this.pad = { r: { x: 0, y: 0 }, b: { x: 0, y: 0 }, any: false };
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      if (/054c|playstation|dualsense|dualshock/i.test(gp.id)) this.padLabel = 'ps';
      else if (/057e|nintendo|pro controller/i.test(gp.id)) this.padLabel = 'nintendo';
      else this.padLabel = 'xbox';
      const ax = gp.axes || [];
      const l = deadzone(ax[0] || 0, ax[1] || 0, this.dead), r = deadzone(ax[2] || 0, ax[3] || 0, this.dead);
      const b = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
      // 十字キーは赤の補助（スティックの無いパッド用）
      const dx = (b(15) ? 1 : 0) - (b(14) ? 1 : 0), dy = (b(13) ? 1 : 0) - (b(12) ? 1 : 0);
      this.pad.r.x += l.x + dx; this.pad.r.y += l.y + dy;
      this.pad.b.x += r.x; this.pad.b.y += r.y;
      if (this.faceBlue) { const f = faceDir(b); this.pad.b.x += f.x; this.pad.b.y += f.y; }
      // メニュー: 押した瞬間だけ。上下左右は押し続けで繰り返し
      const prev = this.padPrev.get(gp.index) || {};
      const cur = { ok: b(0), back: b(1), pause: b(9), up: b(12) || l.y < -0.6, down: b(13) || l.y > 0.6, left: b(14) || l.x < -0.6, right: b(15) || l.x > 0.6 };
      for (const k of Object.keys(cur)) {
        if (cur[k] && !prev[k]) { this.queue.push(k); this.padRepeat.set(gp.index + k, now + 380); }
        else if (cur[k] && ['up', 'down', 'left', 'right'].includes(k) && now > (this.padRepeat.get(gp.index + k) || Infinity)) { this.queue.push(k); this.padRepeat.set(gp.index + k, now + 110); }
      }
      if (Object.values(cur).some(Boolean) || l.x || l.y || r.x || r.y || (this.faceBlue && [0, 1, 2, 3].some(b))) { this.pad.any = true; this.lastDevice = 'pad'; }
      this.padPrev.set(gp.index, cur);
    }
  }

  takeMenu() { const q = this.queue; this.queue = []; return q; }

  dir() {
    const k = this.keys, d = this.down;
    const v = (u, dn, lf, rt) => ({ x: keyAxis(d, lf, rt), y: keyAxis(d, u, dn) });
    const out = { r: v(k.rUp, k.rDown, k.rLeft, k.rRight), b: v(k.bUp, k.bDown, k.bLeft, k.bRight) };
    if (this.pad) { out.r.x += this.pad.r.x; out.r.y += this.pad.r.y; out.b.x += this.pad.b.x; out.b.y += this.pad.b.y; }
    for (const f of this.extra) {
      const e = f();
      if (!e) continue;
      if (e.r) { out.r.x += e.r.x; out.r.y += e.r.y; }
      if (e.b) { out.b.x += e.b.x; out.b.y += e.b.y; }
    }
    for (const s of [out.r, out.b]) { const l = Math.hypot(s.x, s.y); if (l > 1) { s.x /= l; s.y /= l; } }
    mirrorAssist(out, this.mirror);
    if (!this.enabled) return { r: { x: 0, y: 0 }, b: { x: 0, y: 0 } };
    return out;
  }

  /** 画面に出すボタン名（実際のパッドに合わせる） */
  /** ゲームパッドの振動（対応しているパッドだけ。strong・weak は 0〜1、ms は長さ） */
  rumble(strong, weak, ms) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      const a = gp && gp.connected && gp.vibrationActuator;
      if (a && a.playEffect) a.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch?.(() => {});
    }
  }

  padNames() {
    if (this.padLabel === 'ps') return { ok: '×', back: '○', pause: 'OPTIONS' };
    if (this.padLabel === 'nintendo') return { ok: 'B', back: 'A', pause: '＋' };
    return { ok: 'A', back: 'B', pause: 'START' };
  }
}
