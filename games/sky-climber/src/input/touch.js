// Sky Climber VR — タッチ操作: 画面の左半分＝左手、右半分＝右手の操作パッド。指ごとに pointerId で追跡し、
// 片方の指を離してももう片方の入力は消えない。パッドは触れた位置に出る（浮きパッド）。指が大きく動いたら台座が追いかける。
// 2026-11-12 修正: 以前は「一度タッチされた端末」でだけ受け皿が反応する作りで、その最初のタッチ自体を受け取れず iPhone/iPad で操作できなかった。
//   → 受け皿はプレイ中つねに反応させ、タッチ端末の判定は文書全体の pointerdown と (pointer: coarse) で行う。
import { stickToDir } from './dirs.js';
const R = 56; // パッドの半径（px）
export class TouchInput {
  constructor(root) {
    this.root = root; this.pads = { L: null, R: null }; this.ghost = { L: null, R: null }; this.dirOn = { L: false, R: false }; this.active = false; this.spare = { L: null, R: null };
    this.el = {}; this.taps = 0;
    for (const s of ['L', 'R']) {
      const base = document.createElement('div'); base.className = 'tpad tpad-' + s; base.innerHTML = `<div class="knob"></div><span>${s === 'L' ? '左手' : '右手'}</span><i class="arrow"></i>`;
      root.appendChild(base); this.el[s] = base;
    }
    const markTouch = () => { if (!this.active) { this.active = true; document.body.classList.add('touch'); } };
    if (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches) markTouch();
    document.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') markTouch(); }, { capture: true, passive: true });
    const opt = { passive: false };
    root.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return; // マウスはメニューと一時停止ボタンだけ
      markTouch(); root.classList.add('busy');
      const s = e.clientX < innerWidth / 2 ? 'L' : 'R';
      if (this.pads[s]) { if (!this.spare[s]) { this.spare[s] = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { root.setPointerCapture(e.pointerId); } catch (er) { /* 無視 */ } } e.preventDefault(); return; }   /* 同じ側の 2 本目は控えとして覚えておく */
      this.pads[s] = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
      try { root.setPointerCapture(e.pointerId); } catch (er) { /* 無視 */ }
      this.show(s); e.preventDefault();
    }, opt);
    const move = (e) => {
      for (const s of ['L', 'R']) {
        const sp = this.spare[s]; if (sp && sp.id === e.pointerId) { sp.x = e.clientX; sp.y = e.clientY; }
        const p = this.pads[s]; if (!p || p.id !== e.pointerId) continue;
        p.x = e.clientX; p.y = e.clientY;
        // 指が半径の 1.6 倍より外へ出たら、台座を指の方へ引き寄せる（向きを変えやすく）
        const dx = p.x - p.x0, dy = p.y - p.y0, d = Math.hypot(dx, dy), lim = R * 1.6;
        if (d > lim) { p.x0 += dx / d * (d - lim); p.y0 += dy / d * (d - lim); }
        this.show(s); e.preventDefault();
      }
    };
    /* コマ落ちの間に「置いて・なぞって・離す」が終わってしまうと、poll が一度も読まないまま消えて入力が捨てられる。
       一度も読まれなかったなぞりは、離したときの向きを次の poll で 1 回ぶんだけ返す */
    const up = (e) => { for (const s of ['L', 'R']) { if (this.spare[s] && this.spare[s].id === e.pointerId) this.spare[s] = null; const p = this.pads[s]; if (p && p.id === e.pointerId) { if (!p.read && e.type === 'pointerup') this.ghost[s] = { nx: (p.x - p.x0) / R, ny: -(p.y - p.y0) / R }; const sp = this.spare[s]; this.spare[s] = null; this.pads[s] = sp ? { id: sp.id, x0: sp.x, y0: sp.y, x: sp.x, y: sp.y } : null; this.show(s); } } };   /* 先の指を離したら、同じ側に残っている指がパッドを引き継ぐ */
    root.addEventListener('pointermove', move, opt); root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up);
    // iOS Safari の拡大ジェスチャー・ダブルタップ拡大・ページのずれを止める
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), opt);
    root.addEventListener('touchmove', (e) => e.preventDefault(), opt);
    let last = 0; document.addEventListener('touchend', (e) => { const n = performance.now(); if (n - last < 320 && e.target.closest && e.target.closest('#touch, canvas')) e.preventDefault(); last = n; }, opt);
  }
  show(s) {
    const el = this.el[s], p = this.pads[s];
    if (!p) { el.classList.remove('on'); return; }
    el.classList.add('on'); el.style.left = p.x0 + 'px'; el.style.top = p.y0 + 'px';
    const dx = Math.max(-R, Math.min(R, p.x - p.x0)), dy = Math.max(-R, Math.min(R, p.y - p.y0));
    el.firstChild.style.transform = `translate(${dx}px, ${dy}px)`;
  }
  /* 347 回目: 読まれなかったなぞり（ghost）は、ゲームが 1 回以上進んだフレームの後で捨てる（以前は読んだ瞬間に捨て、ゲームの進まないフレーム＝120Hz 以上の画面で消えることがあった。キーボードの短い押しと同じ扱い） */
  clearTaps() { this.ghost = { L: null, R: null }; }
  poll() {
    const out = {};
    for (const s of ['L', 'R']) {
      const p = this.pads[s];
      if (!p) { const gh = this.ghost[s]; out[s] = gh ? stickToDir(gh.nx, gh.ny, false) : null; this.dirOn[s] = false; continue; }
      const gh0 = this.ghost[s];
      const nx = (p.x - p.x0) / R, ny = -(p.y - p.y0) / R;
      out[s] = stickToDir(nx, ny, this.dirOn[s]); this.dirOn[s] = !!out[s]; if (out[s]) p.read = true; else if (gh0) out[s] = stickToDir(gh0.nx, gh0.ny, false);   /* 控えの指が引き継いだ直後でも、先の指の読まれなかったなぞりは 1 回だけ返す */   /* 向きが 1 回でも読まれたら、離したあとの拾い直しはしない */
      /* いま入っている向きを、台座のふちの矢印で見せる（指で隠れない外側に出す） */
      const d = out[s], key = d ? `${Math.round(d.x * 2)},${Math.round(d.y * 2)}` : ''; if (this.el[s].dataset.dir !== key) { this.el[s].dataset.dir = key; this.el[s].classList.toggle('dir', !!d); if (d) this.el[s].lastChild.style.transform = `rotate(${Math.atan2(d.x, d.y)}rad) translateY(-84px)`; }
    }
    return out;
  }
  setVisible(v) { this.root.classList.toggle('play', v); if (!v) { this.pads = { L: null, R: null }; this.spare = { L: null, R: null }; this.ghost = { L: null, R: null }; this.show('L'); this.show('R'); } }
}
