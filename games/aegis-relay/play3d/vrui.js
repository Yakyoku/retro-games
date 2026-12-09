// AEGIS RELAY — VR 内の HUD とメニュー（キャンバスを板に貼る。奥行きテストを切り、地形に隠れない）
// ・メニューはコントローラーのレーザー＋トリガー、または左スティック上下＋A（決定）・B（戻る）で操作
// ・プレイ中も HUD の板の「II メニュー」をレーザーで押すか、B / Y でポーズメニューを開ける（常に使える）
import * as THREE from 'three';
import { HOWTO, tipFor } from '../shared/app.js';
import { goalText } from '../shared/ui-dom.js';
import { store } from '../shared/store.js';
import { AREAS } from '../shared/rules.js';

function panel(w, h, pxW, pxH) {
  const cv = document.createElement('canvas'); cv.width = pxW; cv.height = pxH;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
  m.renderOrder = 50;
  return { mesh: m, cv, c: cv.getContext('2d'), tex, w, h };
}
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
// ARC の顔（金色の丸い頭・アンテナ・暗いバイザーに水色の目。on=false なら灰色）
function arcFace(c, x, y, r, on) {
  c.save(); c.translate(x, y); c.globalAlpha = on ? 1 : 0.45;
  c.strokeStyle = on ? '#ffd166' : '#8fa0c2'; c.lineWidth = r * 0.09; c.lineCap = 'round';
  for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * r * 0.45, -r * 0.75); c.lineTo(s * r * 0.7, -r * 1.12); c.stroke(); c.fillStyle = on ? '#fff3c4' : '#b9c3d8'; c.beginPath(); c.arc(s * r * 0.7, -r * 1.12, r * 0.1, 0, 7); c.fill(); }
  const g = c.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.1, 0, 0, r); g.addColorStop(0, on ? '#fff0b0' : '#c8d0e0'); g.addColorStop(1, on ? '#d99a1c' : '#5c6780');
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, r * 0.9, 0, 7); c.fill();
  c.fillStyle = '#0c1226'; c.beginPath(); c.roundRect(-r * 0.66, -r * 0.42, r * 1.32, r * 0.78, r * 0.36); c.fill();
  if (on) { c.strokeStyle = '#9ff4ff'; c.lineWidth = r * 0.11; for (const s of [-1, 1]) { c.beginPath(); c.arc(s * r * 0.3, r * 0.04, r * 0.17, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); } c.lineWidth = r * 0.07; c.beginPath(); c.arc(0, r * 0.12, r * 0.14, Math.PI * 0.15, Math.PI * 0.85); c.stroke(); }
  else { c.fillStyle = '#7fa8c0'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * r * 0.3, -r * 0.03, r * 0.13, r * 0.18, 0, 0, 7); c.fill(); } }
  c.restore();
}
// ふりがなつきの文（{漢字|よみ}）を折り返して描く。次の行の y を返す
// キャラクター紹介の絵（shared/cast/*.png）。読み込めたらメニューを描き直す
const castImgs = {}; let castDirty = false;
function castImage(k) {
  let e = castImgs[k]; if (!e) { e = castImgs[k] = { im: new Image(), ok: false }; e.im.onload = () => { e.ok = true; castDirty = true; }; e.im.src = new URL('../shared/cast/' + k + '.png', import.meta.url).href; }
  return e.ok ? e.im : null;
}
function rubyDraw(c, text, x, y, maxW, px, lh, color = '#e8eefc') {
  const toks = []; let m, last = 0; const re = /\{([^|{}]+)\|([^|{}]+)\}/g;
  while ((m = re.exec(text))) { for (const ch of text.slice(last, m.index)) toks.push({ b: ch }); toks.push({ b: m[1], r: m[2] }); last = re.lastIndex; }
  for (const ch of text.slice(last)) toks.push({ b: ch });
  c.textAlign = 'left'; c.textBaseline = 'alphabetic'; let cx = x, cy = y;
  /* 折り返し: 行の長さをそろえ、読点・句点・空白・助詞の後ろで切る（「…閉じこめてい / る。」のように 1〜2 文字だけ次の行に残さない） */
  c.font = FONT(px, 400); let total = 0; for (const t of toks) { t.w = c.measureText(t.b).width; total += t.w; }
  const NO_HEAD = /^[、。！？!?」』）)ーっゃゅょゎぁぃぅぇぉッャュョ・:：]/, NO_TAIL = /[「『（(]$/, PUNCT = /[、。！？!? 　]$/, PART = /^[がをにはとでもへ]$/, KATA = /^[ァ-ヶー]$/, ASC = /^[A-Za-z0-9]$/;
  const brk = new Set(); let i0 = 0, rest = total;
  while (rest > maxW) {
    const n = Math.ceil(rest / maxW), target = rest / n; let w = 0, best = -1, bestS = Infinity;
    for (let i = i0; i < toks.length - 1; i++) {
      w += toks[i].w; if (w > maxW) break;
      if (NO_HEAD.test(toks[i + 1].b) || NO_TAIL.test(toks[i].b) || (KATA.test(toks[i].b) && KATA.test(toks[i + 1].b)) || (ASC.test(toks[i].b) && ASC.test(toks[i + 1].b))) continue; /* カタカナ語・英数字の途中では切らない */
      const bonus = PUNCT.test(toks[i].b) || /^[・\/]$/.test(toks[i].b) ? 0.14 * maxW : PART.test(toks[i].b) && !toks[i + 1].r && !/^[ぁ-ん]$/.test(toks[i + 1].b) ? 0.07 * maxW : PART.test(toks[i].b) ? 0.03 * maxW : 0;
      const sc = Math.abs(w - target) - bonus; if (sc < bestS) { bestS = sc; best = i; }
    }
    if (best < 0) { w = 0; for (let i = i0; i < toks.length; i++) { w += toks[i].w; if (w > maxW) { best = Math.max(i0, i - 1); break; } } }
    brk.add(best); let used = 0; for (let i = i0; i <= best; i++) used += toks[i].w; rest -= used; i0 = best + 1;
  }
  toks.forEach((t, i) => {
    const w = t.w; c.font = FONT(px, 400);
    c.fillStyle = color; c.fillText(t.b, cx, cy);
    if (t.r) { c.font = FONT(px * 0.46, 400); c.fillStyle = '#9fb4dc'; c.textAlign = 'center'; c.fillText(t.r, cx + w / 2, cy - px * 0.98); c.textAlign = 'left'; }
    cx += w; if (brk.has(i)) { cx = x; cy += lh; }
  });
  return cy + lh;
}
const FONT = (px, w = 800) => `${w} ${px}px 'AR Sans', sans-serif`;

export function createVrUI(scene, stage, app) {
  // HUD の板の大きさ: 目から約 1.73m（戦域の奥の縁の上）。文字の高さが視野で 0.9° 以上になるように決めた。
  // 幅 1.25m ÷ 1800px = 0.69mm/px → 小さい見出し 40px = 0.92°、目標の文 52px = 1.2°、得点 86px = 2.0°（以前の幅 0.9m では 0.66°・0.86°・1.4°）
  const HUD_W = 1.25, HUD_H = HUD_W * 480 / 1800;
  const hud = panel(HUD_W, HUD_H, 1800, 480); stage.add(hud.mesh);
  const menu = panel(0.66, 0.66, 1400, 1400); stage.add(menu.mesh);
  let hudKey = '', menuKey = '', rects = [], menuBtn = null;

  const _far = new THREE.Vector3();
  function place(world) {
    // HUD: 戦域の奥の縁の少し上。メニュー: 正面・目の少し下（毎フレーム呼ぶので、オブジェクトを作らない）
    const c = world.boardCorners();
    _far.copy(c[0]).add(c[1]).multiplyScalar(0.5); stage.worldToLocal(_far);
    hud.mesh.position.set(_far.x, _far.y + 0.07 + HUD_H / 2, _far.z - 0.02); hud.mesh.rotation.set(-0.15, 0, 0);
    menu.mesh.position.set(0, 1.08 + app.settings.vrHeight * 0.5, -0.78); menu.mesh.rotation.set(-0.12, 0, 0);
  }

  function drawHud() {
    const g = app.game, c = hud.c, W = hud.cv.width, H = hud.cv.height;
    const best = Math.max(store.best(app.mode || 'standard'), g ? g.score : 0);
    const goal = g ? goalText(g) : '', mode = app.mode || 'standard';
    const key = g ? [g.score, g.lives, g.area, g.loop, g.player.docked, g.player.alive, best, app.screen, app.flash?.text, app.speech?.text, hoverHud, goal, mode].join('|') : 'none' + app.screen;
    if (key === hudKey) return; hudKey = key;
    c.clearRect(0, 0, W, H);
    if (!g) { hud.tex.needsUpdate = true; return; }
    rr(c, 8, 8, W - 16, H - 16, 40); c.fillStyle = 'rgba(8,14,30,.82)'; c.fill(); c.strokeStyle = 'rgba(46,197,255,.5)'; c.lineWidth = 4; c.stroke();
    const col = (x, lab, val, color = '#e8eefc') => { c.fillStyle = '#8fa0c2'; c.font = FONT(40, 400); c.fillText(lab, x, 90); c.fillStyle = color; c.font = FONT(86); c.fillText(val, x, 190); };
    c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    col(50, 'SCORE', String(g.score));
    col(520, 'HI-SCORE', String(best));
    col(960, `AREA ${g.area + 1}・LOOP ${g.loop + 1}`, '✈'.repeat(Math.max(0, g.lives - (g.player.alive ? 1 : 0))) || '—');
    col(1320, 'RELAY', g.player.docked ? '×3' : '—', g.player.docked ? '#ffd166' : '#8fa0c2');
    // メニューボタン
    menuBtn = { x: 1560, y: 60, w: 200, h: 140 };
    rr(c, menuBtn.x, menuBtn.y, menuBtn.w, menuBtn.h, 28); c.fillStyle = hoverHud ? 'rgba(46,197,255,.45)' : 'rgba(46,197,255,.18)'; c.fill(); c.strokeStyle = '#2ec5ff'; c.stroke();
    c.fillStyle = '#fff'; c.font = FONT(38); c.textAlign = 'center'; c.fillText('II メニュー', menuBtn.x + menuBtn.w / 2, menuBtn.y + 84, menuBtn.w - 24);
    c.textAlign = 'left'; c.fillStyle = '#8fa0c2'; c.font = FONT(40, 400); c.fillText(AREAS[g.area].jp + '　' + AREAS[g.area].name + (mode === 'easy' ? '　｜　やさしい' : mode === 'assist' ? '　｜　自動連射' : ''), 50, 290);
    /* とりもどした ひかり（クリアしたエリアの数だけ金色の星。2 周目からは全部）: エリア名の行の右 */
    { const lit = g.loop > 0 ? AREAS.length : g.area; for (let i = 0; i < AREAS.length; i++) { const x = 1180 + i * 46, y = 276, R = 19, r = 5; c.beginPath(); for (let k = 0; k < 8; k++) { const a2 = (k / 8) * Math.PI * 2 - Math.PI / 2, q = k % 2 ? r * 1.6 : R; c[k ? 'lineTo' : 'moveTo'](x + Math.cos(a2) * q, y + Math.sin(a2) * q); } c.closePath(); if (i < lit) { c.shadowColor = 'rgba(255,209,102,.9)'; c.shadowBlur = 14; c.fillStyle = '#ffd166'; } else { c.shadowBlur = 0; c.fillStyle = 'rgba(140,170,220,.28)'; } c.fill(); } c.shadowBlur = 0; }
    // つぎの目標（ARC の顔つき）。エリア名などの知らせが出ている間はそちらを出す
    rr(c, 40, 320, W - 80, 124, 30); c.fillStyle = 'rgba(46,197,255,.12)'; c.fill();
    arcFace(c, 110, 382, 44, g.player.docked || !!g.partner);
    const kana = (t) => t.replace(/\{[^|{}]+\|([^|{}]+)\}/g, '$1'); // ふりがなつきの文は、よみだけにして 1 行に収める
    if (app.speech) { const nt = app.flash && app.flash.note; /* 結末などの知らせと ARC のせりふが重なるときは、上の行に知らせ・下の行にせりふ（VR には中央の帯がないので、知らせが読めなくならないように） */ c.fillStyle = nt ? '#ffe9a8' : '#8fa0c2'; c.font = nt ? FONT(38) : FONT(34, 400); c.fillText(nt ? kana(nt) : 'ARC', 190, 362, W - 260); c.fillStyle = '#ffd166'; c.font = FONT(56); c.fillText('「' + app.speech.text + '」', 190, 426, W - 260); } // ARC のせりふ
    else if (app.flash && app.flash.note) { c.fillStyle = '#9ff4ff'; c.font = FONT(34); c.fillText(app.flash.text + (app.flash.sub ? '　' + app.flash.sub.replace(/\{([^|}]*)\|[^}]*\}/g, '$1') : ''), 190, 364, W - 260); c.fillStyle = '#ffe9a8'; c.font = FONT(46); c.fillText(kana(app.flash.note), 190, 424, W - 260); }
    else if (app.flash) { c.fillStyle = '#9ff4ff'; c.font = FONT(60); c.fillText(app.flash.text + (app.flash.sub ? '　' + app.flash.sub.replace(/\{([^|}]*)\|[^}]*\}/g, '$1') : ''), 190, 404, W - 260); }
    else { c.fillStyle = '#8fa0c2'; c.font = FONT(34, 400); c.fillText('つぎの もくひょう', 190, 362); c.fillStyle = '#ffe9a8'; c.font = FONT(52); c.fillText(goal, 190, 424, W - 260); }
    hud.tex.needsUpdate = true;
  }

  function drawMenu() {
    const m = app.menu, s = app.screen, c = menu.c, W = menu.cv.width, H = menu.cv.height;
    menu.mesh.visible = !!m && s !== 'play';
    if (!menu.mesh.visible) return;
    const key = [s, m.idx, m.items.map((i) => i.label + (i.get ? i.get() : '')).join(), app.howtoPage, hoverIdx, app.result?.score].join('|');
    if (key === menuKey && !castDirty) return; menuKey = key; castDirty = false;
    c.clearRect(0, 0, W, H);
    rr(c, 10, 10, W - 20, H - 20, 60); c.fillStyle = 'rgba(6,10,24,.9)'; c.fill(); c.strokeStyle = 'rgba(46,197,255,.55)'; c.lineWidth = 5; c.stroke();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    let y = 120;
    if (s === 'title') {
      const gr = c.createLinearGradient(0, 60, 0, 200); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#2ec5ff'); c.fillStyle = gr; c.font = FONT(150); c.fillText('AEGIS RELAY', W / 2, 150);
      c.fillStyle = '#8fa0c2'; c.font = FONT(46, 400); c.fillText('イージス・リレー　—　非公式のオリジナル作品', W / 2, 260); y = 340;
    } else if (s === 'howto') {
      c.fillStyle = '#e8eefc'; c.font = FONT(80); c.fillText(`${m.title}  ${app.howtoPage + 1}/${HOWTO.length}`, W / 2, 120);
      // 文はふりがなつき。行が多いページは字を少し小さくして、項目の上（y < 930）に収める
      const pg = HOWTO[app.howtoPage], lines = pg.lines, px = lines.length > 4 ? 44 : 50, lh = px * 1.95; let ty = 250;
      if (pg.cast) { // キャラクター紹介: 同梱の絵（shared/cast）＋名前＋ひとこと
        ty = 205; const sz = pg.cast.length > 3 ? 124 : 170;
        for (const [k, name, text] of pg.cast) {
          const im = castImage(k); rr(c, 90, ty, sz, sz, 22); c.fillStyle = '#0d1630'; c.fill(); c.strokeStyle = 'rgba(46,197,255,.35)'; c.lineWidth = 2; c.stroke();
          if (im) c.drawImage(im, 90, ty, sz, sz);
          c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = '#ffd166'; c.font = FONT(48); c.fillText(name, 90 + sz + 34, ty + 46);
          const by = rubyDraw(c, text, 90 + sz + 34, ty + 110, W - 180 - sz - 34, 40, 74) - 60;
          ty = Math.max(ty + sz, by) + 18;
        }
      } else {
        let px2 = px, lh2 = lh;
        if (pg.steps) { // 合体までの 3 コマ（こわす ▶ さわる ▶ 合体！）。絵は紹介と同じ shared/cast
          const sz = 132, gap = 150, x0 = W / 2 - (pg.steps.length * sz + (pg.steps.length - 1) * gap) / 2; px2 = 42; lh2 = px2 * 1.9;
          pg.steps.forEach(([k, t], i) => { const sx = x0 + i * (sz + gap), im = castImage(k);
            rr(c, sx, 190, sz, sz, 22); c.fillStyle = '#0d1630'; c.fill(); c.strokeStyle = 'rgba(46,197,255,.35)'; c.lineWidth = 2; c.stroke(); if (im) c.drawImage(im, sx, 190, sz, sz);
            c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = '#ffd166'; c.font = FONT(40); c.fillText(t.replace(/\{([^|}]*)\|[^}]*\}/g, '$1'), sx + sz / 2, 190 + sz + 48);
            if (i) c.fillText('▶', sx - gap / 2, 190 + sz / 2 + 14); });
          ty = 190 + sz + 48 + 76;
        }
        for (const l of lines) ty = rubyDraw(c, l, 90, ty, W - 180, px2, lh2) + px2 * 0.25;
      }
      c.textAlign = 'center'; c.textBaseline = 'middle'; y = Math.max(760, Math.min(1010, ty + 10));
    } else if (s === 'result') {
      const r = app.result; c.fillStyle = '#e8eefc'; c.font = FONT(90); c.fillText('GAME OVER', W / 2, 130);
      c.font = FONT(170); c.fillText(String(r.score), W / 2, 300);
      c.font = FONT(44, 400); c.fillStyle = '#8fa0c2';
      c.fillText(`AREA ${r.area + 1}・LOOP ${r.loop + 1}　撃破 ${r.stats.kills}　合体 ${r.stats.docks}`, W / 2, 430);
      c.fillText(r.tainted ? 'デバッグ機能を使ったので記録しません' : r.rank === 0 ? '★ ハイスコア更新！' : r.rank > 0 ? `${r.rank + 1} 位に記録` : '10 位以内に入りませんでした', W / 2, 500);
      c.textAlign = 'left'; c.fillStyle = '#ffd166'; let ty = 610; for (const part of tipFor(r).split(/(?<=[。！]) ?/).filter(Boolean)) ty = rubyDraw(c, part, 110, ty, W - 220, 46, 90, '#ffd166'); /* 文ごとに行を分ける（文の途中で折れにくくする） */ c.textAlign = 'center'; c.fillStyle = '#e8eefc'; y = Math.max(760, ty + 40);
    } else if (s === 'records') {
      c.fillStyle = '#e8eefc'; c.font = FONT(80); c.fillText('記録', W / 2, 110); c.font = FONT(40, 400);
      ['standard', 'assist', 'easy'].forEach((mode, k) => { c.fillStyle = '#8fa0c2'; c.fillText({ standard: '補助なし', assist: '補助: 自動連射', easy: 'やさしい' }[mode], W / 2, 190 + k * 290); store.hiList(mode).slice(0, 4).forEach((r, i) => { c.fillStyle = '#e8eefc'; c.fillText(`${i + 1}.  ${r.score}   AREA ${r.area}・LOOP ${r.loop}`, W / 2, 250 + k * 290 + i * 56); }); });
      y = 1060;
    } else { c.fillStyle = '#e8eefc'; c.font = FONT(84); c.fillText(m.title || '', W / 2, 110); y = 210; }
    const n = m.items.length, avail = H - 60 - y, ih = Math.min(118, Math.floor(avail / n) - 12);
    rects = [];
    m.items.forEach((it, i) => {
      const x = 110, w = W - 220, yy = y + i * (ih + 12);
      rr(c, x, yy, w, ih, 26);
      c.fillStyle = i === m.idx ? 'rgba(46,197,255,.32)' : i === hoverIdx ? 'rgba(46,197,255,.16)' : 'rgba(20,30,58,.85)'; c.fill();
      c.strokeStyle = i === m.idx ? '#2ec5ff' : 'rgba(120,180,255,.25)'; c.lineWidth = 4; c.stroke();
      c.fillStyle = '#e8eefc'; c.font = FONT(Math.min(52, ih * 0.46), it.get ? 400 : 800);
      if (it.get) { c.textAlign = 'left'; c.fillText(it.label, x + 40, yy + ih / 2); c.textAlign = 'right'; c.fillStyle = '#2ec5ff'; c.font = FONT(Math.min(52, ih * 0.46)); c.fillText(`◀  ${it.get()}  ▶`, x + w - 40, yy + ih / 2); c.textAlign = 'center'; }
      else c.fillText(it.label, W / 2, yy + ih / 2);
      rects.push({ i, x, y: yy, w, h: ih, adjustable: !!it.left });
    });
    if (s === 'pause' && app.game) { /* 121 回目: 2D の 118 回目と同じく、ポーズに「いまの もくひょう」と VR の操作を出す */
      const y2 = y + n * (ih + 12) + 70; c.fillStyle = '#8fa0c2'; c.font = FONT(36, 400); c.fillText('いまの もくひょう', W / 2, y2 - 10); c.fillStyle = '#ffd166'; c.font = FONT(46); { let line = '', yy = y2 + 52; for (const w of goalText(app.game).split(' ')) { const t = line ? line + ' ' + w : w; if (c.measureText(t).width > W - 220 && line) { c.fillText(line, W / 2, yy); line = w; yy += 62; } else line = t; } c.fillText(line, W / 2, yy); } /* 空白の所で折り返す（英字の途中で折れないように） */
      c.fillStyle = '#c4d0ea'; c.font = FONT(38, 400); c.fillText('うごく: 左スティック　うつ: 右トリガー　ポーズ: B / Y', W / 2, y2 + 200); }
    menu.tex.needsUpdate = true;
  }
  function wrap(c, text, x, y, maxW, lh) {
    let line = '', yy = y;
    for (const ch of text) { if (c.measureText(line + ch).width > maxW) { c.fillText(line, x, yy); line = ch; yy += lh; } else line += ch; }
    c.fillText(line, x, yy);
  }

  // ── レーザー ──
  const ray = new THREE.Raycaster(); let hoverIdx = -1, hoverHud = false;
  const lasers = [];
  function addLaser(ctrl) {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x9ff4ff, transparent: true, opacity: 0.8, depthTest: false }));
    line.renderOrder = 60; line.scale.z = 1.5; ctrl.add(line);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false })); dot.renderOrder = 61; dot.visible = false; scene.add(dot);
    lasers.push({ ctrl, line, dot });
  }
  const tmpM = new THREE.Matrix4();
  // 毎フレーム: どの項目を指しているか。click=true ならトリガーを引いた瞬間
  function pointer(click) {
    hoverIdx = -1; hoverHud = false; let hit = null;
    for (const L of lasers) {
      L.dot.visible = false;
      if (!L.ctrl.visible) continue;
      tmpM.identity().extractRotation(L.ctrl.matrixWorld);
      ray.ray.origin.setFromMatrixPosition(L.ctrl.matrixWorld); ray.ray.direction.set(0, 0, -1).applyMatrix4(tmpM);
      const targets = [menu.mesh.visible ? menu.mesh : null, app.game && app.screen === 'play' ? hud.mesh : null].filter(Boolean);
      const hits = ray.intersectObjects(targets, false);
      L.line.scale.z = hits[0] ? hits[0].distance : 1.5;
      if (hits[0]) { L.dot.visible = true; L.dot.position.copy(hits[0].point); hit = hits[0]; L.hit = hit; } else L.hit = null;
    }
    if (!hit) return;
    const uv = hit.uv;
    if (hit.object === menu.mesh) {
      const px = uv.x * menu.cv.width, py = (1 - uv.y) * menu.cv.height;
      const r = rects.find((q) => px >= q.x && px <= q.x + q.w && py >= q.y && py <= q.y + q.h);
      if (r) { hoverIdx = r.i; if (click) { if (r.adjustable && px > r.x + r.w * 0.55) app.adjust(r.i, px > r.x + r.w * 0.8 ? 1 : -1); else app.select(r.i); } }
    } else if (hit.object === hud.mesh && menuBtn) {
      const px = uv.x * hud.cv.width, py = (1 - uv.y) * hud.cv.height;
      if (px >= menuBtn.x && px <= menuBtn.x + menuBtn.w && py >= menuBtn.y && py <= menuBtn.y + menuBtn.h) { hoverHud = true; if (click) app.pause('user'); }
    }
  }
  return {
    addLaser, place,
    frame(xr, click) {
      hud.mesh.visible = xr && !!app.game && app.screen !== 'title';
      for (const L of lasers) L.line.visible = xr;
      if (!xr) { menu.mesh.visible = false; return; }
      pointer(click); drawHud(); drawMenu();
    },
    invalidate() { hudKey = menuKey = ''; },
    // 自動検証用: メニューの i 番目の項目（-1 なら HUD のメニューボタン）の中心の、空間の中での位置。レーザーをそこへ向けて操作を確かめる
    itemPoint(i) {
      const P = i < 0 ? hud : menu, r = i < 0 ? menuBtn : rects.find((q) => q.i === i); if (!r) return null;
      const g = P.mesh.geometry.parameters, v = new THREE.Vector3(((r.x + r.w * 0.3) / P.cv.width - 0.5) * g.width, (0.5 - (r.y + r.h / 2) / P.cv.height) * g.height, 0);
      P.mesh.updateMatrixWorld(true); return P.mesh.localToWorld(v).toArray();
    },
    get hover() { return { idx: hoverIdx, hud: hoverHud }; },
    // 自動検証用: VR に入らずに HUD とメニューの板を描いて返す
    snapshot() { hudKey = menuKey = ''; drawHud(); drawMenu(); return { hud: hud.cv.toDataURL('image/png'), menu: menu.mesh.visible ? menu.cv.toDataURL('image/png') : null }; },
  };
}
