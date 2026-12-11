// ツイン・ガーデン VR — ヘッドセット内のメニュー・HUD・お知らせ（キャンバスを板に貼る）
// 文字は [漢字|かな] を読みがなつきで描く。メニューは左右どちらのレーザーでも選べる（行の位置を UV から求める）。
import * as THREE from 'three';
import { C } from '/shared/core/config.js';
import { parSec, stageSec } from '/shared/core/game.js';
import { MARKS, MARK_ORDER } from '/shared/ui/marks.js';
import { bannerText } from '/shared/ui/banner-lines.js';
import { segs, fitLine as fitLineFont } from '/shared/ui/textfit.js';
import { vrMenuHint, lookOffset } from '/shared/ui/dom-ui.js';
import { edgeShake, EDGE_SHAKE } from '/shared/ui/edge-shake.js';
import { drawCanvasFace, drawSpark, boardMood, boardFacePose } from '/shared/ui/canvas-face.js';

/** VR の文字の大きさ（tools/vr-text-audit.mjs で目から見た角度を点検: 本文 1.0 度・読みがな 0.6 度以上）。
 * menu・hud・ban は板の幅 ÷ 目からの距離、rubyMin は読みがなの最小の字の大きさ（canvas の px）、footer はメニューの下の操作の案内、
 * lineMin は結果・遊び方の行を縮める下限（それより長い行は 2 行に）、rows はメニューに一度に出す行の数（多ければ送る） */
export const VR_TEXT = { menu: 0.76, hud: 0.8, ban: 0.74, rubyMin: 19, footer: 30, lineMin: 30, rows: 8 };
const FONT = '"Hiragino Sans","Yu Gothic UI","Noto Sans JP","Noto Sans CJK JP",system-ui,sans-serif';

/** 読みがなつきの 1 行を描く。戻り値は幅 */
export function rubyText(g, s, x, y, size, align = 'left', color = '#fff', weight = 700) {
  const parts = segs(s);
  g.font = `${weight} ${size}px ${FONT}`;
  const widths = parts.map((p) => g.measureText(p.t).width);
  const W = widths.reduce((a, b) => a + b, 0);
  let cx = align === 'center' ? x - W / 2 : align === 'right' ? x - W : x;
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  parts.forEach((p, i) => {
    g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = color; g.fillText(p.t, cx, y);
    if (p.r) { g.font = `600 ${Math.max(size * 0.42, VR_TEXT.rubyMin)}px ${FONT}`; g.textAlign = 'center'; g.fillText(p.r, cx + widths[i] / 2, y - size * 0.92, widths[i] + size * 0.6); g.textAlign = 'left'; }
    cx += widths[i];
  });
  return W;
}

const fitLine = (g, s, maxW, base, min) => fitLineFont(g, s, maxW, base, min, FONT);

function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

class Panel {
  constructor(w, h, meters) {
    this.c = document.createElement('canvas'); this.c.width = w; this.c.height = h;
    this.g = this.c.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    this.tex.generateMipmaps = true; this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, h / w), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: true, toneMapped: false }));
    this.mesh.scale.setScalar(meters); this.mesh.renderOrder = 20;
    this.key = '';
  }
  resize(h) { if (this.c.height !== h) { this.c.height = h; this.mesh.geometry.dispose(); this.mesh.geometry = new THREE.PlaneGeometry(1, h / this.c.width); this.tex.dispose(); this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8; this.mesh.material.map = this.tex; } }
}

// 板の canvas の px を DOM の画面の px に寄せる倍率（板の顔 88px は DOM の顔 約 37px の 2.4 倍）
const VR_LOOK_K = 0.42;

export class VRUI {
  constructor(scene) {
    this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group);
    this.menu = new Panel(1024, 1024, 0.9); this.group.add(this.menu.mesh);
    this.hudP = new Panel(1024, 200, 0.9); this.group.add(this.hudP.mesh);
    this.ban = new Panel(1024, 300, 0.75); this.group.add(this.ban.mesh);
    this.rows = []; this.def = null; this.focus = 0; this.hover = -1;
    this.debugLine = '';
    // 板の顔は小さな板を子にして、まばたきと動きは小さい canvas だけ描き直す（大きな板のテクスチャを毎回送らない。改善 201）
    this.faces = ['r', 'b'].map((who) => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: true, toneMapped: false }));
      mesh.renderOrder = 21; mesh.visible = false; this.menu.mesh.add(mesh);
      return { who, c, g: c.getContext('2d'), tex, mesh, key: '', mood: null, x: 0, y: 0, k: 0 };
    });
    this.reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /** レーザーが板に当たっている点（uv、なければ null）。黒目の向きに使う */
  setLook(uv) { this.lookPx = uv ? { x: uv.x * this.menu.c.width, y: (1 - uv.y) * this.menu.c.height } : null; }
  /** 黒目が見る点（板の canvas の px）: レーザーの点、なければ選んでいる行の左寄り */
  lookTarget() {
    if (this.lookPx) return this.lookPx;
    const r = (this.rows || []).find((q) => q.i === this.focus), H = this.menu.c.height;
    return r ? { x: 300, y: ((r.y0 + r.y1) / 2) * H } : null;
  }
  /** 板の顔を動かす（毎フレーム。メニューが出ていないか顔のない板なら何もしない） */
  animate(t) {
    // つまみの端の揺れ（2D の CSS edge-shake と同じ 0.28 秒。動きを減らす設定では揺らさない）
    if (this.edgeT0 != null && this.menu.mesh.visible) {
      const dx = this.reduced ? 0 : edgeShake(t - this.edgeT0);
      if (dx !== this.edgeDx) { this.edgeDx = dx; this.drawMenu(); }
      if (t - this.edgeT0 > EDGE_SHAKE.sec) this.edgeT0 = null;
    }
    for (const f of this.faces) {
      if (!f.mood || !this.menu.mesh.visible) continue;
      const p = boardFacePose(f.who, f.mood, t, this.reduced);
      // 黒目はレーザーの当たっている点、なければ選んでいる行を見る（改善 203。2D の DOM と同じ lookOffset。0.25 刻みにして描き直しを減らす）
      const tg = this.lookTarget(), q = (v) => Math.round(v * 4) / 4;
      const lo = tg ? lookOffset((tg.x - f.cx) * VR_LOOK_K, (tg.y - f.cy) * VR_LOOK_K, f.mood) : { tx: 0, ty: 0 };
      const look = { tx: q(lo.tx), ty: q(lo.ty) };
      const key = f.mood + (p.closed ? '1' : '0') + look.tx + ',' + look.ty;
      if (key !== f.key) {
        f.key = key; f.g.clearRect(0, 0, 128, 128);
        drawCanvasFace(f.g, 64, 64, 112, f.who, f.mood, p.closed, look); f.tex.needsUpdate = true;
      }
      f.mesh.position.set(f.x, f.y - p.dy * f.k * (112 / 128), 0.002);
      f.mesh.rotation.z = -p.rot;
    }
  }

  /** 庭の位置に合わせて板を置く（庭の奥の上に HUD、手前の上にメニュー）。
   * 板の幅は目からの距離 × VR_TEXT の比（見かけの角度を一定に）。庭が大きく遠いほど板も大きく、卓上の上下のずらしも同じ割合で */
  place(garden, s, immersive, eye = 0) {
    const c = garden.position;
    const far = c.z - 9 * s; // 庭の奥の縁
    const E = eye || (immersive ? 1.3 : c.y + 0.58);
    const fit = (p, k) => { p.mesh.scale.setScalar(k * Math.hypot(p.mesh.position.x, p.mesh.position.y - E, p.mesh.position.z)); };
    if (immersive) {
      this.hudP.mesh.position.set(c.x, c.y + 1.7, far - 0.3); this.hudP.mesh.rotation.set(0, 0, 0);
      this.ban.mesh.position.set(c.x, c.y + 1.4, c.z); this.ban.mesh.rotation.set(-0.15, 0, 0);
      this.menu.mesh.position.set(c.x, E - 0.1, c.z + 9 * s - 0.9); this.menu.mesh.rotation.set(-0.12, 0, 0); // 目の高さの少し下（前は 1.3m 固定で、立つと下の行が斜めに小さく見えた）
    } else {
      // 庭の奥の縁に HUD（低く）、その上にお知らせ、その上にメニュー（目の高さあたり）。庭の上には重ねない
      const f = Math.max(0.6, Math.hypot(far, c.y - E) / 1.26);
      this.hudP.mesh.position.set(c.x, c.y + 0.14 * f, far - 0.03); this.hudP.mesh.rotation.set(-0.3, 0, 0);
      this.ban.mesh.position.set(c.x, c.y + 0.375 * f, far - 0.02); this.ban.mesh.rotation.set(-0.3, 0, 0);
      this.menu.mesh.position.set(c.x, c.y + 0.66 * f, far - 0.06); this.menu.mesh.rotation.set(-0.12, 0, 0);
    }
    fit(this.hudP, VR_TEXT.hud); fit(this.ban, VR_TEXT.ban); fit(this.menu, VR_TEXT.menu);
  }

  // edge・seq はつまみの端の項目と合図の番号（改善 205）。新しい合図なら真を返す（呼び出し元が振動させる）
  showMenu(def, focus, edge = -1, seq = 0) {
    if (!this.def || this.def.id !== def.id) this.scroll = 0;
    this.def = def; this.focus = focus; this.keepFocus = true; this.menu.mesh.visible = true;
    const fresh = edge >= 0 && seq !== this.edgeSeq;
    this.edgeSeq = seq; this.edge = edge;
    if (fresh) this.edgeT0 = performance.now() / 1000;
    this.edgeDx = 0; this.drawMenu();
    return fresh;
  }
  hideMenu() { this.def = null; this.menu.mesh.visible = false; }
  /** レーザーの当たっている行（-2・-3 は上下の「まだあります」の帯。当て続けると 0.35 秒ごとに 1 行ずつ送る） */
  setHover(i, now = performance.now()) {
    if (i <= -2) { if (now - (this.lastScroll || 0) > 350) { this.lastScroll = now; this.scrollStep(i === -2 ? -1 : 1); } }
    if (i !== this.hover) { this.hover = i; if (i >= 0) this.focus = i; this.drawMenu(); }
  }
  /** 行の多いメニューを 1 行ずつ送る（選んでいる行は動かさない） */
  scrollStep(d) { const n = this.def ? this.def.items.length : 0, max = Math.max(0, n - VR_TEXT.rows), s = Math.min(max, Math.max(0, this.scroll + d)); if (s !== this.scroll) { this.scroll = s; this.keepFocus = false; this.drawMenu(); } }

  drawMenu() {
    const d = this.def; if (!d) return;
    const g = this.menu.g, W = 1024;
    const lines = d.lines ? d.lines.flatMap((l) => fitLine(g, l, 904, 32, VR_TEXT.lineMin)) : [];
    const rowH = 92, top = 210 + lines.length * 64;
    // 行が VR_TEXT.rows より多いときは窓を作って送る（縦に長い板は首を大きく動かさないと読めず、下の行ほど斜めで小さく見える）
    const many = d.items.length > VR_TEXT.rows, n = many ? VR_TEXT.rows : d.items.length, strip = many ? 80 : 0; // 帯は 72px（レーザーで狙う的として 2 度以上。56px では 1.5〜1.8 度だった）
    this.scroll = Math.min(Math.max(0, d.items.length - n), Math.max(0, this.scroll || 0));
    if (this.keepFocus) { if (this.focus < this.scroll) this.scroll = this.focus; else if (this.focus >= this.scroll + n) this.scroll = this.focus - n + 1; }
    const H = Math.min(2048, top + strip * 2 + n * (rowH + 12) + 160);
    this.menu.resize(H);
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(12,24,18,0.97)'; rr(g, 8, 8, W - 16, H - 16, 44); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 3; g.stroke();
    const grd = g.createLinearGradient(200, 0, 824, 0); grd.addColorStop(0, '#ff8a8e'); grd.addColorStop(0.5, '#ffe08a'); grd.addColorStop(1, '#7cc1ff');
    rubyText(g, d.title, W / 2, 128, 76, 'center', grd, 800);
    // 見出しの左右にアカネとソラの顔（改善 200。2D の DOM の顔と同じ。タイトルはふだん、結果・ゲームオーバーは気持ちの顔、新記録は ✦）
    const mood = boardMood(d);
    for (const f of this.faces) { f.mood = null; f.mesh.visible = false; }
    if (mood) {
      g.font = `800 76px ${FONT}`;
      const tw = Math.min(800, g.measureText(String(d.title).replace(/\[([^|\]]*)\|[^\]]*\]/g, '$1')).width);
      const size = Math.min(88, (W - tw) / 2 - 56);
      if (size >= 48) {
        const off = tw / 2 + 24 + size / 2;
        // 板の平面は幅 1・高さ H/W、中心が原点。canvas の (px, py) は ((px − W/2)/W, (H/2 − py)/W)
        this.faces.forEach((f, i) => {
          f.mood = mood; f.k = size * (128 / 112) / W; f.mesh.scale.set(f.k, f.k, 1);
          f.x = (W / 2 + (i ? off : -off) - W / 2) / W; f.y = (H / 2 - 104) / W; f.mesh.visible = true;
          f.cx = W / 2 + (i ? off : -off); f.cy = 104; f.key = '';
        });
        this.animate(performance.now() / 1000);
        if (d.record) [[-off - size * 0.62, 62, 20], [off + size * 0.62, 62, 20], [-off + size * 0.62, 36, 13]].forEach(([dx, y, r]) => drawSpark(g, W / 2 + dx, y, r));
      }
    }
    if (d.sub) rubyText(g, d.sub, W / 2, 182, 30, 'center', '#b9c4b5', 600);
    let y = 230;
    // 結果・遊び方の行は文字盤の幅（左右 60px を残す 904px）に収まるよう、VR_TEXT.lineMin まで縮め、それでも長ければ 2 行に分けた（fitLine）
    for (const l of lines) { rubyText(g, l.s, 60, y + 30, l.size, 'left', '#f4f1e6', 600); y += 64; }
    this.rows = []; this.strips = [];
    const strip1 = (y0, up, on) => {
      this.strips.push({ y0: y0 / H, y1: (y0 + strip - 8) / H, code: up ? -2 : -3 });
      if (!on) return;
      g.fillStyle = 'rgba(255,255,255,0.1)'; rr(g, 300, y0, W - 600, strip - 8, 20); g.fill();
      g.font = `700 30px ${FONT}`; g.fillStyle = '#ffd36b'; g.textAlign = 'center'; g.fillText(up ? '▲ うえにも あります' : '▼ したにも あります', W / 2, y0 + (strip - 8) / 2 + 11); g.textAlign = 'left';
    };
    if (many) strip1(top, true, this.scroll > 0);
    for (let k = 0; k < n; k++) {
      const i = this.scroll + k, it = d.items[i];
      const ry = top + strip + k * (rowH + 12);
      const f = i === this.focus;
      g.fillStyle = f ? 'rgba(255,211,107,0.22)' : 'rgba(255,255,255,0.06)'; rr(g, 48, ry, W - 96, rowH, 22); g.fill();
      if (f) { g.strokeStyle = 'rgba(255,211,107,0.95)'; g.lineWidth = 4; g.stroke(); }
      rubyText(g, it.label, 80, ry + 64, 40, 'left', '#fff', 700);
      const atEdge = i === this.edge; // つまみの端: 値を赤みにして animate で左右に揺らす（改善 205）
      if (it.value) rubyText(g, (it.kind === 'slider' || it.kind === 'toggle' ? '◀ ' : '') + it.value() + (it.kind === 'slider' || it.kind === 'toggle' ? ' ▶' : ''), W - 80 + (atEdge ? this.edgeDx || 0 : 0), ry + 64, 34, 'right', atEdge ? '#ffb3a8' : '#ffd36b', 700);
      this.rows.push({ i, y0: ry / H, y1: (ry + rowH) / H });
    }
    if (many) strip1(top + strip + n * (rowH + 12), false, this.scroll + n < d.items.length);
    // 操作の案内は 2 行（1 行では VR_TEXT.footer の大きさで幅に収まらない）
    const foot = vrMenuHint(d.items);
    rubyText(g, foot[0], W / 2, H - 100, VR_TEXT.footer, 'center', '#b9c4b5', 600);
    rubyText(g, foot[1], W / 2, H - 44, VR_TEXT.footer, 'center', '#b9c4b5', 600);
    this.menu.tex.needsUpdate = true;
  }

  /** レーザーが当たった UV から項目の番号（上下の帯は -2・-3、なければ -1） */
  rowAt(uv) {
    const y = 1 - uv.y, r = this.rows.find((q) => y >= q.y0 && y <= q.y1);
    if (r) return r.i;
    const s = (this.strips || []).find((q) => y >= q.y0 && y <= q.y1);
    return s ? s.code : -1;
  }

  hud(g, extra = '') {
    if (!g) { this.hudP.mesh.visible = false; this.ban.mesh.visible = false; return; }
    this.hudP.mesh.visible = true;
    const left = g.mush.filter((m) => m.alive).length;
    const key = [g.score, g.lives, Math.ceil(g.energy), g.powerT > 0 ? Math.ceil(g.powerT / 60) : 0, left, g.gemsGot, g.def.number, g.kind, g.bonus ? Math.ceil(g.bonus.t / 60) : 0, stageSec(g.stageTicks), g.stageMisses, extra].join('|');
    if (key !== this.hudP.key) {
      this.hudP.key = key;
      const c = this.hudP.g, W = 1024, H = 200;
      c.clearRect(0, 0, W, H);
      c.fillStyle = 'rgba(8,16,12,0.82)'; rr(c, 6, 6, W - 12, H - 12, 30); c.fill();
      rubyText(c, '[得点|とくてん]', 34, 62, 26, 'left', '#b9c4b5', 600);
      c.font = `900 64px ${FONT}`; c.fillStyle = '#fff'; c.fillText(String(g.score).padStart(6, '0'), 30, 132);
      const title = g.kind === 'bonus' ? `ボーナス ${Math.ceil(g.bonus.t / 60)}[秒|びょう]` : g.def.lesson ? g.def.name : `${g.def.number}[面|めん] [${g.def.name}|${g.def.ruby}]`;
      rubyText(c, title, 560, 70, 34, 'center', '#ffe9a8', 800);
      // エネルギー
      const bx = 330, by = 96, bw = 460, bh = 36;
      c.fillStyle = 'rgba(255,255,255,0.12)'; rr(c, bx, by, bw, bh, 18); c.fill();
      const pw = g.powerT > 0, e = g.energy / C.energyMax;
      c.fillStyle = pw ? '#ffd36b' : g.energy < 25 ? '#ff6b4a' : '#6fdc8c'; rr(c, bx, by, Math.max(18, bw * e), bh, 18); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.7)'; c.fillRect(bx + bw * (C.powerEndEnergy / C.energyMax), by, 3, bh);
      c.font = `800 26px ${FONT}`; c.fillStyle = '#10241a'; c.textAlign = 'center'; c.fillText(pw ? `むてき ${Math.ceil(g.powerT / 60)}` : String(Math.ceil(g.energy)), bx + bw / 2, by + 27); c.textAlign = 'left';
      // 残機・残り・宝
      rubyText(c, `[残機|ざんき] ${Number.isFinite(g.lives) ? g.lives : '∞'}`, 830, 70, 30, 'left', '#fff', 700);
      rubyText(c, `[残|のこ]り ${g.kind === 'bonus' && g.bonus.type !== 'harvest' ? '—' : left}`, 830, 122, 30, 'left', '#fff', 700);
      MARK_ORDER.forEach((m, i) => {
        const got = g.gemsGot & (1 << i), mk = MARKS[m], x0 = 360 + i * 40, y0 = 166;
        c.beginPath(); mk.pts.forEach(([x, y], k) => (k ? c.lineTo(x0 + x * 15, y0 + y * 15) : c.moveTo(x0 + x * 15, y0 + y * 15))); c.closePath();
        if (got) { c.fillStyle = mk.color; c.fill(); } else { c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 2; c.stroke(); }
      });
      if (g.kind !== 'bonus' && !g.def.lesson) { // 経過秒と目標（★★★が取れる間は金色、ミスか時間切れで灰色。2D の parClock と同じ）
        const sec = stageSec(g.stageTicks), par = parSec(g.def), lost = g.stageMisses > 0 || sec > par;
        c.font = `800 30px ${FONT}`; c.fillStyle = lost ? 'rgba(255,255,255,0.45)' : '#ffd36b'; c.fillText(`★${sec}/${par}`, 600, 178);
      }
      if (extra) { c.font = `600 18px ui-monospace,monospace`; c.fillStyle = '#9fe'; c.fillText(extra, 790, 180); }
      this.hudP.tex.needsUpdate = true;
    }
    // お知らせ
    const lines = bannerLines(g);
    const bk = lines.join('\n');
    if (bk !== this.ban.key) {
      this.ban.key = bk;
      this.ban.mesh.visible = lines.length > 0;
      const c = this.ban.g; c.clearRect(0, 0, 1024, 300);
      if (lines.length) {
        c.fillStyle = 'rgba(6,14,10,0.75)'; rr(c, 10, 10, 1004, 280, 36); c.fill();
        // 本文が 3 行（練習の説明・クリアの補足つき）のときは見出しを小さく上へ詰める
        const many = lines.length > 3;
        rubyText(c, lines[0], 512, many ? 82 : 120, many ? 54 : 66, 'center', /ミス|ゲームオーバー/.test(lines[0]) ? '#ff9a9a' : '#ffd36b', 900);
        lines.slice(1, 4).forEach((l, i) => rubyText(c, l, 512, (many ? 140 : 196) + i * 56, 32, 'center', '#fff', 600));
      }
      this.ban.tex.needsUpdate = true;
    }
  }
}

export function bannerLines(g) { return bannerText(g); }
