// Sky Climber VR — キーボード: 左手 WASD・右手 矢印キー・Esc 一時停止・Enter/Space 決定・Backspace 戻る
export class KeyboardInput {
  constructor() {
    this.down = new Set(); this.edges = new Set();
    /* 346 回目: 向きは「読んだ瞬間に押されているキー」だけで決めていたので、フレームの間に押して離した短い押し（遅い PC で 1 コマ 50ms のとき 40ms の軽い押し）は取りこぼした（実測で 8 回中 0 回）
       → 前に読んでから押されたキーも、その 1 回の読み取りでは押されていたものとして扱う */
    this.tapped = new Set();
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.down.add(e.code); this.edges.add(e.code); this.tapped.add(e.code);
      /* ボタンにフォーカスがあるときの Space は止めない（止めると Space で決定できなくなる） */
      if (/^Arrow|^Space$/.test(e.code) && !(e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) && !(e.code === 'Space' && e.target && /BUTTON|^A$/.test(e.target.tagName))) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
  }
  dir(up, left, down, right) {
    const on = (k) => this.down.has(k) || this.tapped.has(k);
    const x = (on(right) ? 1 : 0) - (on(left) ? 1 : 0), y = (on(up) ? 1 : 0) - (on(down) ? 1 : 0);
    if (!x && !y) return null; const m = Math.hypot(x, y); return { x: x / m, y: y / m };
  }
  /* 短い押しの記憶を捨てる。ゲームが 1 回以上進んだフレームの後（進まなかったフレームでは次のフレームへ持ち越す。120Hz 以上の画面ではゲームの進まないフレームがある） */
  clearTaps() { this.tapped.clear(); }
  poll() {
    const e = this.edges; this.edges = new Set();
    const L = this.dir('KeyW', 'KeyA', 'KeyS', 'KeyD'), R = this.dir('ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight');
    return {
      L, R,
      edge: { pause: e.has('Escape') || e.has('KeyP'), ok: e.has('Enter') || e.has('Space'), back: e.has('Backspace'), debug: e.has('F2') },
      any: this.down.size > 0,
    };
  }
}
