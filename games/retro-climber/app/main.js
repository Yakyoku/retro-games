// 鉄骨レスキュー — アプリ本体（起動・画面遷移・2D 表示・HUD・音と入力の配線）。VR は vr.js。
// 画面遷移: 読み込み → タイトル（入口）→ モード・難易度 → チュートリアル／第1〜4面 → 救出・エンディング → 結果 → 再挑戦／タイトル
import * as THREE from 'three';
import { createGame, step, startStage, startLoop, miss, hudInfo, DT } from '../shared/core.js';
import { STAGES, TUTORIAL } from '../shared/stages.js';
import { DIFFICULTY, DIFF_ORDER, SCORE, CAM2D, HAMMER } from '../shared/config.js';
import { World } from '../shared/render/world.js';
import { makeHero, poseHero, makeGiant, poseGiant, makeCaptive, poseCaptive } from '../shared/render/models.js';
import { Input, padLabels } from '../shared/input.js';
import { Save } from '../shared/save.js';
import { GameAudio } from '../shared/audio/audio.js';
import { EVENT_SFX } from '../shared/audio/sfx.js';
import { Bot, ROUTES } from '../shared/bot.js';
import { makeFrameClock } from '../shared/frame-clock.js';
import { installNoZoom } from '../shared/no-zoom.js';
import { MenuView, bar } from './menus.js';
import { Touch } from './touch.js';
import { VRMode } from './vr.js';

const Q = new URLSearchParams(location.search);
const DEBUG = Q.has('debug');
let SPEED = DEBUG ? Math.max(0.05, Math.min(20, +(Q.get('speed') || 1))) : 1;   // デバッグ専用の倍速・スロー（自動確認・撮影用。1 未満でスロー）
const $ = (id) => document.getElementById(id);
const loadMsg = (m, k) => { $('load-msg').textContent = m; if (k != null) $('load-bar').style.width = `${Math.round(k * 100)}%`; };

// ---------------------------------------------------------------- 基盤
const save = new Save();
const S = save.settings;
let shakeT = 0, shakeDir = 1, shakeOff = 0;   // 壊したときの画面の揺れ（fitCamera が起動直後から使うので先に宣言）
const audio = new GameAudio();
const input = new Input();
const touch = new Touch();
input.touch = touch;
input.setKeys({ jump: S.keyJump, act: S.keyAct });
const frameClock = makeFrameClock();

loadMsg('描画を準備しています…', 0.2);
const canvas = $('gl');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
} catch (e) {
  loadMsg('この端末では WebGL（3D 描画）を使えないため、ゲームを開始できません。\n別のブラウザーか端末でお試しください。', 1);
  $('load-retry').hidden = false; $('load-retry').onclick = () => location.reload();
  throw e;
}
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.xr.enabled = true;
const scene = new THREE.Scene();
const cam2d = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
cam2d.position.set(8, 8, 40);

// 画質: auto は画面の実ピクセルで決める（4K なら ultra）。大画面とQuestは別々の設定
function qualityLevel() {
  if (S.quality !== 'auto') return S.quality;
  const px = screen.width * devicePixelRatio;
  return px >= 3000 ? 'ultra' : 'high';
}
let quality = qualityLevel();
let dynScale = 1;  // 自動のときだけ、重い端末で描画倍率を下げる（下限 0.6）
function pixelRatio() {
  const dpr = devicePixelRatio || 1;
  const base = quality === 'ultra' ? Math.min(dpr, 3) : quality === 'standard' ? Math.min(dpr, 1.25) : Math.min(dpr, 2);
  return base * (S.quality === 'auto' ? dynScale : 1);
}
let world = new World({ quality, vr: false });
const stageHolder = new THREE.Group(); scene.add(stageHolder);
stageHolder.add(world.root); scene.add(world.env);

// 得点の数字（板）
const pops = new THREE.Group(); world.root.add(pops);
const popTex = new Map();
function popTexture(n, mult = 1) {
  const key = n + 'x' + mult; if (popTex.has(key)) return popTex.get(key);
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  g.font = '900 86px "Hiragino Sans","Noto Sans JP",system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (typeof n === 'string') {   // 「ぎりぎり +50」などの文字: 板の幅（256）に収まる大きさにする
    g.font = '900 50px "Hiragino Sans","Noto Sans JP",system-ui,sans-serif';
    const fs = Math.min(50, Math.floor(50 * 226 / g.measureText(n).width)); g.font = `900 ${fs}px "Hiragino Sans","Noto Sans JP",system-ui,sans-serif`;
  }
  g.lineWidth = typeof n === 'string' ? 9 : 14; g.strokeStyle = '#2a0f05'; g.strokeText(String(n), 128, 66); g.fillStyle = typeof n === 'string' ? '#ff7ad9' : n >= 1000 ? '#7ff3ff' : n >= 300 ? '#7dff9a' : '#ffe14a'; g.fillText(String(n), 128, 66);
  // 連続跳び越しの倍率（×2 など）を右上に小さく
  if (mult > 1) { g.font = '900 62px "Hiragino Sans","Noto Sans JP",system-ui,sans-serif'; g.lineWidth = 11; g.strokeText('×' + mult, 218, 30); g.fillStyle = '#ff9a3d'; g.fillText('×' + mult, 218, 30); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; popTex.set(key, t); return t;
}
const popSprites = [];
for (let i = 0; i < 16; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false })); s.renderOrder = 30; s.scale.set(1.0, 0.5, 1); s.visible = false; pops.add(s); popSprites.push(s); }

function resize() {
  const w = innerWidth, h = innerHeight;
  if (!renderer.xr.isPresenting) { renderer.setPixelRatio(pixelRatio()); renderer.setSize(w, h, false); }
  fitCamera();
}
// 2D のカメラ。「追従」（既定）は主人公の高さを中心に約 11m の高さを映して寄る（主人公・樽が約 1.4 倍に見える）。
// 「全体」は面全体を常に映す。どちらも正投影・10° 見下ろし。左右は常に面の幅全体が入る
let camY = null, camX = null, camLeadY = 0, camLeadX = 0, camPrevY = null;   // 先読み: 上下に動いている向き・向いている向きへ少し先を映す
let hudFracV = 0, hudFracAt = -1;
function hudFrac() {
  const now = performance.now(); if (now - hudFracAt < 500) return hudFracV; hudFracAt = now;
  const hud = document.getElementById('hud'); let f = 0;
  // 札（チュートリアル・練習など）は得点の列のすぐ下に置く（狭い画面で得点の列が 2 段に折り返すと、決めた高さの札が 2 段目に重なったため。ui-audit で検出）
  const row = hud && hud.querySelector('.hud-row.top'), tags = hud && hud.querySelector('.hud-tags');
  if (row && tags) { const rb = row.getBoundingClientRect(); if (rb.height > 0) tags.style.top = Math.round(rb.bottom + 6) + 'px'; }
  if (hud && getComputedStyle(hud).display !== 'none') for (const el of hud.querySelectorAll('.hud-row.top, .hud-tags')) { const r = el.getBoundingClientRect(); if (r.height > 0 && r.width > 0) f = Math.max(f, (r.bottom + 6) / innerHeight); }
  hudFracV = Math.min(0.25, f);
  // HUD の帯（得点の列と札の下まで）を暗く敷く。帯の後ろは「見える範囲の外」なので、半分隠れたゴンザ・ミナが HUD とまざって見えないように
  document.documentElement.style.setProperty('--hud-band', (hudFracV * 100).toFixed(2) + 'vh');
  // 画面下のタッチのボタン（スティック・ジャンプ・道具）の上端。縦長の画面ではこの上に最下段の床が来るようにする
  touchFracV = 0; const tb = document.getElementById('touch');
  if (tb && getComputedStyle(tb).display !== 'none') for (const id of ['t-stick', 't-jump', 't-act']) { const e = document.getElementById(id); const r = e && e.getBoundingClientRect(); if (r && r.height > 0) touchFracV = Math.max(touchFracV, 1 - (r.top - 8) / innerHeight); }
  touchFracV = Math.min(0.35, touchFracV);
  return hudFracV;
}
let touchFracV = 0;
// 画面の外にいるゴンザ・ミナの方向を、画面の端（上は HUD のすぐ下）に「▲ ゴンザ」のように出す
// （追従のカメラでは上の階のゴンザ・ミナが画面の外や HUD の下に隠れ、どこを目指すか分からなかったため）
const edgeV = new THREE.Vector3();
function edgeMarks() {
  const marks = [['hud-edge-boss', run && run.g.boss && !run.g.boss.defeated ? run.g.boss : null, 'ゴンザ', 2.6], ['hud-edge-cap', run && run.g.captive, 'ミナ', 1.0]];
  const on = !!run && screenName === 'play' && !run.g.stage.tutorial && !paused && run.g.phase === 'play';
  const topPx = hudFracV * innerHeight + 4, botPx = innerHeight * (1 - touchFracV) - 4;
  for (const [id, o, name, head] of marks) {
    const el = document.getElementById(id); if (!el) continue;
    if (!on || !o) { el.hidden = true; continue; }
    edgeV.set(o.x, o.y + head, 0).project(cam2d);
    const x = (edgeV.x + 1) / 2 * innerWidth, y = (1 - edgeV.y) / 2 * innerHeight;
    const above = y < topPx, left = x < 0, right = x > innerWidth;
    if (!above && !left && !right && y < botPx) { el.hidden = true; continue; }
    const arrow = above ? (left ? '◤' : right ? '◥' : '▲') : left ? '◀' : right ? '▶' : '▼';
    const t = `${arrow} ${name}`; if (el.textContent !== t) el.textContent = t;
    el.hidden = false;
    const w = el.offsetWidth || 80;
    el.style.left = Math.max(w / 2 + 6, Math.min(innerWidth - w / 2 - 6, x)) + 'px';
    el.style.top = Math.max(topPx, Math.min(botPx - 30, y)) + 'px';
  }
  // 縦長の画面（左右も追う狭い表示）では、画面の左右の外から近づく樽を「◀ 樽」のように端に出す（最大 3 個）
  // （幅 10.5m しか映らず、横から転がってくる樽が見えたときにはもう間に合わないため）
  const shown = [];
  if (on && cam2d.right - cam2d.left < (world.stage ? world.stage.width : 99)) for (const b of run.g.barrels) {
    if (shown.length >= 3) break;
    if (b.gone) continue;
    edgeV.set(b.x, b.y + 0.3, 0).project(cam2d);
    const x = (edgeV.x + 1) / 2 * innerWidth, y = (1 - edgeV.y) / 2 * innerHeight;
    if (x >= 0 && x <= innerWidth) continue;
    if (y < topPx || y > botPx) continue;
    const d = b.state === 'roll' ? b.dir : Math.sign(b.vx || 0);
    if (!d || (x < 0 ? d < 0 : d > 0)) continue;   // 画面から遠ざかる樽は出さない
    shown.push([x < 0, y]);
  }
  for (let i = 0; i < 3; i++) {
    let el = document.getElementById('hud-edge-barrel' + i);
    if (!el) { if (!shown[i]) continue; el = document.createElement('div'); el.id = 'hud-edge-barrel' + i; el.className = 'edge-mark barrel'; el.hidden = true; document.getElementById('hud-edge-boss').after(el); }
    if (!shown[i]) { el.hidden = true; continue; }
    const [left, y] = shown[i], t = left ? '◀ 樽' : '樽 ▶';
    if (el.textContent !== t) el.textContent = t;
    el.hidden = false;
    const w = el.offsetWidth || 60;
    el.style.left = (left ? w / 2 + 6 : innerWidth - w / 2 - 6) + 'px';
    el.style.top = Math.max(topPx, Math.min(botPx - 30, y - 15)) + 'px';
  }
}
function fitCamera(dt = 0) {
  const st = world.stage || STAGES[0];
  const W = st.width, H = st.height;
  const aspect = innerWidth / innerHeight;
  const topPad = 2.0, bot = 1.0, side = 1.2;
  let follow = false;
  // チュートリアルは全体表示。ただし縦長の画面では、全体表示だと主人公が 10px ほどで下半分が黒く余るので、追従（幅 10m に寄る）にする（ui-audit で検出）
  try { follow = S.camera2d !== 'all' && !!run && (!run.g.stage.tutorial || aspect < 0.8) && screenName !== 'title'; } catch { /* 起動直後（状態の宣言より前）は全体表示 */ }
  let vw = W + side * 2, vh = follow ? 11 + topPad : H + topPad + bot;
  if (vw / vh < aspect) vw = vh * aspect; else vh = vw / aspect;
  // 縦長の画面（iPhone 縦など）で「追従」のときは、面の幅全体ではなく約 10.5m の幅を映し、主人公の左右の位置も追う
  // （幅全体だと縦長の画面では主人公・樽が小さく、下が余るため。左右の端より外は映さない）
  const narrow = follow && aspect < 0.8;
  if (narrow) { vw = Math.min(W + side * 2, CAM2D.portraitWidth); vh = vw / aspect; }
  // 背の低い横長の画面（iPhone 横など。高さ 500px 未満）の「追従」は、見える高さを約 8.5m に縮めて寄り、左右も追う
  // （高さ 13m ぶんだと主人公が 26px ほどと小さく、樽との間合いが読みにくかったため）
  const compact = follow && !narrow && innerHeight < CAM2D.compactPx;
  if (compact) { vh = Math.min(vh, CAM2D.compactHeight); vw = vh * aspect; if (vw > W + side * 2) { vw = W + side * 2; vh = vw / aspect; } }
  let cy = (H + topPad - bot) / 2 - 0.2;
  if (follow && vh < H + topPad + bot) {
    // 先読み: はしごを上り下りしている（高さが変わっている）向きへ最大 +1.4m／-1.0m 先を映す（上るときに次の階が早く見える）。ゆっくり追うので揺れない
    const py = run.g.player.y, vyN = camPrevY != null && dt ? (py - camPrevY) / dt : 0; camPrevY = py;
    const leadT = run.g.player.state === 'climb' ? Math.max(-1.0, Math.min(1.4, vyN * 1.0)) : 0;
    if (dt) camLeadY += (leadT - camLeadY) * (1 - Math.exp(-1.8 * dt));
    let want = Math.max(vh / 2 - bot, Math.min(H + topPad - vh / 2, py + 1.6 + camLeadY));
    // ゴンザ・ミナが見える範囲の上端にかかる（HUD の後ろに半分隠れる）ときは、主人公が下端から 1.4m 以上に残る範囲で
    // カメラを上げて全身を映す（体の半分だけが HUD に重なる絵を減らす。入りきらないときは端の印に任せる）
    for (const [o, head] of [[run.g.boss && !run.g.boss.defeated ? run.g.boss : null, 2.7], [run.g.captive, 1.15]]) {
      if (!o) continue;
      const top = o.y + head + 0.25, bottomO = o.y - 0.1;
      if (top > want + vh / 2 && bottomO < want + vh / 2) {
        const need = top - vh / 2;
        if (py - (need - vh / 2) >= 1.4 && need <= Math.max(H + topPad, top) - vh / 2) want = Math.max(want, need);
      }
    }
    camY = camY == null || !dt ? want : camY + (want - camY) * (1 - Math.exp(-3.5 * dt));
    cy = camY;
  } else { camY = null; camLeadY = 0; camPrevY = null; }
  // 画面上端の HUD（得点の列と装置などの札）の下だけを使えるように、見える高さを広げて中心を上げる
  // （HUD がゴンザや上の足場を隠していたため）。HUD の位置は 0.5 秒ごとに測る
  const hf = hudFrac();
  if (hf > 0) { const full = vh / (1 - hf); cy += (full - vh) / 2; vh = full; vw = vh * aspect; }
  // 縦長の画面の追従: 高さに余りがあれば、最下段の床（y=0 の少し下）をタッチのボタンの上端にそろえる（床と主人公がスティックに隠れないように）
  if (narrow && touchFracV > 0) {
    const cyB = -0.5 + vh / 2 - touchFracV * vh;
    if (cyB + vh / 2 - hf * vh >= H + 1.2) cy = cyB;
  }
  let cx = W / 2;
  if ((narrow || compact) && vw < W + side * 2) {
    const p = run.g.player; if (dt) camLeadX += (((p.facing || 1) * (p.moving ? 1.2 : 0.6)) - camLeadX) * (1 - Math.exp(-1.5 * dt));   // 進む向きの先を広く映す
    const wantX = Math.max(vw / 2 - side, Math.min(W + side - vw / 2, p.x + camLeadX));
    camX = camX == null || !dt ? wantX : camX + (wantX - camX) * (1 - Math.exp(-4 * dt));
    cx = camX;
  } else camX = null;
  cam2d.left = -vw / 2; cam2d.right = vw / 2; cam2d.top = vh / 2; cam2d.bottom = -vh / 2;
  // わずかに見下ろす（10°）。正投影なので移動と判定は平面のまま、足場の上面と奥行きが見える
  const pitch = THREE.MathUtils.degToRad(10);
  // ハンマーで壊した瞬間の画面の揺れ（2D だけ・設定で切れる）: 0.16 秒、打った向きの横 → 縦に減衰しながら 2 往復。最大 5cm（画面の高さの約 0.5%）
  if (shakeT > 0) { const k = shakeT / 0.16, a = 0.05 * k * k, ph = (1 - k) * Math.PI * 4; cx += Math.sin(ph) * a * shakeDir; cy += Math.cos(ph * 1.3) * a * 0.6; shakeOff = Math.hypot(Math.sin(ph) * a, Math.cos(ph * 1.3) * a * 0.6); if (dt) shakeT = Math.max(0, shakeT - dt); } else shakeOff = 0;
  cam2d.position.set(cx, cy + Math.sin(pitch) * 40, Math.cos(pitch) * 40); cam2d.lookAt(cx, cy, 0); cam2d.updateProjectionMatrix();
  if (world && world.skyFollow) world.skyFollow(follow && vh < H + topPad + bot ? cy : null);   // 遠景の視差（shared/render/world.js）。追っていないときは基準を取り直す
}
installNoZoom(resize);

// ---------------------------------------------------------------- 状態
let run = null;          // 遊んでいる回: { g, mode, practice, ... }
let demo = null, demoBot = null;
let screenName = 'loading';
let paused = false;
// ヒットストップ: ハンマーで壊した瞬間、論理と動きを数フレーム止めて手応えを出す（HAMMER.hitStop）
let hitStop = 0, hitStopTotal = 0;
let acc = 0, lastNow = 0, timeSec = 0;
const vr = new VRMode({ renderer, scene, stageHolder, getWorld: () => world, input, audio, save, app: null });
let wantMode = '2d';

// ---------------------------------------------------------------- 音の準備（最初の操作で開く）
function unlockAudio() {
  if (audio.unlock()) {
    applyVolumes();
    if (audio.pending) { const p = audio.pending; audio.pending = null; audio.music(p); }
  }
}
for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, unlockAudio, { passive: true });
// タッチのボタンの大きさ・左右の入れ替え（設定から）
function applyTouch() {
  const k = { s: 0.82, m: 1, l: 1.22 }[S.touchSize] || 1;
  document.body.style.setProperty('--tk', k);
  document.body.classList.toggle('touch-swap', !!S.touchSwap);
}
applyTouch();
function applyVolumes() {
  audio.ambientOn = S.ambient;
  audio.spatial = vr.active && S.vrSpatialAudio;
  audio.setVolume({ master: S.volMaster / 10, music: S.volMusic / 10, sfx: S.volSfx / 10, ambient: S.volAmbient / 10 });
}

// ---------------------------------------------------------------- メニュー
const titleMenu = new MenuView($('title-menu'), (s) => audio.play(s));
const panelMenu = new MenuView($('panel-menu'), (s) => audio.play(s));
let activeMenu = null, panelBack = null, panelModel = null;

function show(id, on) { $(id).classList.toggle('show', on); }
function setScreen(name) {
  screenName = name;
  if (charsOn && !(name === 'panel' && panelIsChars)) { charsOn = false; charsMode = 'intro'; $('panel').classList.remove('bottom'); }
  panelIsChars = false;
  show('title', name === 'title');
  show('panel', name === 'panel');
  $('hud').classList.toggle('show', name === 'play' || (name === 'panel' && !!run && !charsOn));   // 3D の 3 人を見せる画面では HUD を隠す
  if (charsOn) { $('hud-banner').hidden = true; bannerT = 0; }
  touch.show(name === 'play');
  activeMenu = name === 'title' ? titleMenu : name === 'panel' ? panelMenu : null;
  vr.setMenu(name === 'title' ? titleModel() : name === 'panel' ? panelModel : null);
}
function titleModel() { return { title: '鉄骨レスキュー', sub: 'IRON SUMMIT  2D / VR', menu: titleMenu, note: 'このゲームはClaudeセッションで制作しました。', lines: [recordsLine()] }; }
function openPanel({ title, html = '', lines = null, items, hint = '', back = null, sel = 0 }) {
  $('panel-title').textContent = title;
  $('panel-body').innerHTML = html;
  $('panel-hint').textContent = hint;
  panelMenu.set(items, sel);
  panelBack = back;
  panelModel = { title, lines: lines || htmlToLines(html), menu: panelMenu, hint };
  setScreen('panel');
}
function htmlToLines(html) {
  if (!html) return [];
  const d = document.createElement('div'); d.innerHTML = html.replace(/<\/(p|tr|li|div|h3)>/g, '\n').replace(/<br\s*\/?>/g, '\n').replace(/<\/t[dh]>/g, '　');
  return d.textContent.split('\n').map((s) => s.trim()).filter(Boolean);
}

function recordsLine() {
  const d = S.difficulty;
  const r2 = save.data.records[`2d:${d}`], r3 = save.data.records[`vr:${d}`];
  return `最高記録（${DIFFICULTY[d].label}）  2D ${r2.hi.toLocaleString()} ／ VR ${r3.hi.toLocaleString()}　　解放 ${save.data.unlocked}/${STAGES.length} 面`;
}

function showTitle() {
  if (run) endRun(false);
  paused = false;
  const items = [
    { label: '2Dで遊ぶ', primary: true, act: () => modeMenu('2d') },
    { label: '3D VRで遊ぶ', primary: true, note: vr.supportText(), act: () => tryVR() },
    { label: 'キャラクター紹介', act: () => charsPanel(showTitle) },
    { label: '遊び方・操作', act: () => helpPanel(showTitle) },
    { label: '設定', act: () => settingsPanel(showTitle) },
  ];
  titleMenu.set(items, wantMode === 'vr' ? 1 : 0);
  $('title-records').textContent = recordsLine();
  setScreen('title');
  startDemo();
  audio.music('title');
}

function modeMenu(mode, sel = 0) {
  wantMode = mode;
  const unlocked = save.data.unlocked;
  let practiceStage = Math.min(unlocked, 4) - 1;
  const items = [
    { label: '難易度', value: () => DIFFICULTY[S.difficulty].label, lr: (d) => { const i = DIFF_ORDER.indexOf(S.difficulty); save.setSetting('difficulty', DIFF_ORDER[(i + d + 3) % 3]); } },
    { label: '最初から（通しプレイ）', primary: true, act: () => beginRun({ mode, stage: 0, practice: false }) },
    { label: 'チュートリアル', primary: !save.data.tutorialDone, note: save.data.tutorialDone ? '済' : 'はじめての人はここから', act: () => beginRun({ mode, stage: 'tutorial', practice: true }) },
    { label: '面を選んで練習', value: () => `${STAGES[practiceStage].name}`, lr: (d) => { practiceStage = (practiceStage + d + unlocked) % unlocked; }, act: () => beginRun({ mode, stage: practiceStage, practice: true }) },
    { label: 'もどる', act: showTitle },
  ];
  const d = DIFFICULTY[S.difficulty];
  openPanel({ title: mode === 'vr' ? '3D VR' : '2D クラシック', items, sel: sel || (save.data.tutorialDone ? 1 : 2), back: showTitle,   // チュートリアルが済むまでは、決定を 2 回押すだけでチュートリアルが始まる
    html: `<p class="center">残機 ${d.lives}　各面 ${d.time} 秒　${d.midCheckpoint ? '中間地点から復帰' : '面の最初から復帰'}<br>練習（面選択・チュートリアル）は記録に残りません。</p>`,
    hint: '◀▶ で切り替え　決定で開始' });
}

// ---------------------------------------------------------------- キャラクター紹介（3 人を 3D の台の上で回して見せる）
let charsOn = false, panelIsChars = false, chars = null, charsMode = 'intro';
function buildChars() {
  const sc = new THREE.Scene(); sc.background = new THREE.Color(0x14203a);
  sc.add(new THREE.HemisphereLight(0xdfeeff, 0x3a2a20, 1.4));
  const key = new THREE.DirectionalLight(0xfff2dc, 2.4); key.position.set(3, 6, 6); sc.add(key);
  const rim = new THREE.DirectionalLight(0x7fd8ff, 1.2); rim.position.set(-4, 3, -4); sc.add(rim);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100); cam.position.set(0, 1.0, 10.5); cam.lookAt(0, 0.15, 0);   // 下のパネルに隠れないよう、3 人を画面の上半分へ
  const mk = (m, x, s) => { const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 0.18, 40), new THREE.MeshStandardMaterial({ color: 0x2a3550, roughness: 0.5, metalness: 0.4 })); base.position.set(x, -0.09, 0); sc.add(base);
    const g = new THREE.Group(); g.position.set(x, 0, 0); g.scale.setScalar(s); g.add(m); sc.add(g); return g; };
  const hero = makeHero(), giant = makeGiant(), mina = makeCaptive();
  mina.userData.bub.visible = false;
  const res = { sc, cam, hero, giant, mina, gh: mk(hero, -2.6, 1.9), gg: mk(giant, 0, 0.82), gm: mk(mina, 2.6, 1.9), t: 0, react: null };
  for (const g of [res.gh, res.gg, res.gm]) g.userData.base = g.scale.x;
  // タップで反応（画面の 3 人をレイで当てる）
  const ray = new THREE.Raycaster();
  canvas.addEventListener('pointerdown', (e) => {
    if (!charsOn) return;
    const v = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(v, res.cam);
    for (const [who, g] of [['hero', res.gh], ['giant', res.gg], ['mina', res.gm]]) if (ray.intersectObject(g, true).length) { charsTap(who); break; }
  });
  return res;
}
function renderChars(dt) {
  if (!chars) chars = buildChars();
  const c = chars; c.t += dt;
  c.cam.aspect = innerWidth / innerHeight; c.cam.position.z = innerWidth / innerHeight < 1.2 ? 15 : 10.5; c.cam.updateProjectionMatrix();
  for (const g of [c.gh, c.gg, c.gm]) g.rotation.y = Math.sin(c.t * 0.6 + g.position.x) * 0.4;   // 振り幅を控えめに（顔が横を向きすぎない）
  const end = charsMode === 'ending';   // エンディング: テツは勝利、ミナは喜び、ゴンザは目を回す
  // タップ（クリック）した人がしばらく反応する: テツは勝利、ゴンザは怒る、ミナは喜ぶ
  const r = (who) => c.react && c.react.who === who && c.t - c.react.t < 2.2;
  poseHero(c.hero, { state: 'ground', vy: 0, moving: false, walkPhase: 0, climbPhase: 0, hammer: 0, swingT: 0, landT: 0, facing: 1, front: true, victory: end || r('hero') || (!c.react && Math.sin(c.t * 0.5) > 0.6) }, dt);
  poseGiant(c.giant, { state: end ? 'dizzy' : 'idle', t: c.t, mood: r('giant') ? 1 : c.react ? 0 : Math.sin(c.t * 0.4) > 0.3 ? 1 : 0, kind: 'barrel' }, dt);
  poseCaptive(c.mina, { state: end || r('mina') || (!c.react && Math.sin(c.t * 0.45) > 0.5) ? 'happy' : 'idle', yaw: 0 }, dt);
  for (const [who, g] of [['hero', c.gh], ['giant', c.gg], ['mina', c.gm]]) { const k = r(who) ? 1 + Math.max(0, 0.08 - (c.t - c.react.t) * 0.08) : 1; g.scale.setScalar(g.userData.base * k); }
  c.giant.rotation.z = end ? Math.sin(c.t * 1.5) * 0.05 : 0;
  c.mina.userData.bub.visible = false;
  renderer.render(c.sc, c.cam);
}
function charsTap(who) {
  if (!chars) return;
  chars.react = { who, t: chars.t };
  audio.play(who === 'giant' ? 'lift' : who === 'mina' ? 'checkpoint' : 'jumpOver');
}
function charsPanel(back) {
  const html = `<table>
    <tr><th>テツ</th><td>工事現場の作業員。黄色い安全帽と作業灯、太い口ひげがトレードマーク。高い所は少し苦手だけど、仲間のためなら鉄骨をどこまでも登る。好きなもの: 朝の缶コーヒー。</td></tr>
    <tr><th>ゴンザ</th><td>現場に住みついた力持ちの巨大な類人猿。小さすぎる安全帽がお気に入り。樽を投げるのは遊んでほしいからという説も。怒ると鼻息で胸がふくらむ。</td></tr>
    <tr><th>ミナ</th><td>新人の技術者。最上階の点検中にゴンザに連れ去られた。こわがりだけど、テツが来ると笑顔で手を振る。好きなもの: 設計図と夕焼け。</td></tr></table><p class="center" style="margin:.4em 0 0;opacity:.8">3 人をタップ（クリック）すると反応します</p>`;
  charsOn = true; panelIsChars = true; charsMode = 'intro';
  openPanel({ title: 'キャラクター紹介', html, items: [{ label: 'もどる', act: back }], back });
  $('panel').classList.add('bottom');
  charsOn = true;
}

function helpPanel(back) {
  const pl = padLabels(input.padId);
  const html = `
  <table>
  <tr><th>目的</th><td>樽や危険をかわし、はしごで上へ。1〜4 面は最上段の足場に着けばクリア（4 面の鉄塔は縦に 2 画面ぶん）。5 面は装置 ①〜④ を順に解除してミナを救出。</td></tr>
  <tr><th>キーボード</th><td><kbd>←</kbd><kbd>→</kbd>/<kbd>A</kbd><kbd>D</kbd> 移動　<kbd>↑</kbd><kbd>↓</kbd>/<kbd>W</kbd><kbd>S</kbd> はしご　<kbd>${({ Space: 'Space', KeyZ: 'Z', KeyJ: 'J', KeyK: 'K' })[S.keyJump]}</kbd> ジャンプ　<kbd>${({ KeyF: 'F', KeyX: 'X', KeyK: 'K', KeyL: 'L' })[S.keyAct]}</kbd> 道具・装置　<kbd>Esc</kbd> ポーズ</td></tr>
  <tr><th>ゲームパッド</th><td>左スティック／十字キー 移動・昇降　${pl.south} ジャンプ　${pl.west} 道具・装置　${pl.start} ポーズ　${pl.east} もどる<br><small>（接続中: ${input.padConnected ? pl.family : 'なし'}）</small></td></tr>
  <tr><th>タッチ</th><td>左のスティックで移動・昇降、右の大きいボタンでジャンプ、小さいボタンで道具・装置。右上 Ⅱ でポーズ</td></tr>
  <tr><th>Quest</th><td>左スティック 移動　右スティック左右 30° 回転　右 A ジャンプ　はしごの前でグリップ つかむ／もう一度で離す　つかんで左スティック上下 昇降　右トリガー 道具・装置・決定　右 B ポーズ<br>俯瞰の模型: 左スティック左右で移動・上下で昇降、右スティックで模型を回して見る</td></tr>
  <tr><th>得点</th><td>跳び越し ${SCORE.jumpOver}　ハンマーで破壊 ${SCORE.smash}　ぎりぎりの跳び越し +${SCORE.close}　ミナの落とし物 ${SCORE.bonus}　装置 ${SCORE.device}　面クリア ${SCORE.clear}＋残り秒×${SCORE.perSecond}</td></tr>
  <tr><th>技</th><td>はしごの途中で左右に倒しながらジャンプ → 横へ跳び降りる（下りてくる樽から逃げられる）<br>上がっている昇降機の上で跳ぶと、昇降機の勢いが足されて高く跳べる（約 1.5m。ふつうは 1.1m）</td></tr>
  <tr><th>ハンマー</th><td>拾うと 8 秒。地上でだけ振れる（0.45 秒ごと）。持ったままジャンプ・昇降できるが、その間は振れない</td></tr>
  <tr><th>ミス</th><td>当たる・落ちる・時間切れで残機が 1 減り、復帰後 2 秒は無敵。ミスするとその復帰点のあとに取った得点は消える</td></tr>
  </table>`;
  // 今使っている入力機器の行を、目的の次に「いま使用中」の印つきで出す
  const dev = vr.active ? 'Quest' : { key: 'キーボード', pad: 'ゲームパッド', touch: 'タッチ', xr: 'Quest' }[input.lastDevice] || 'キーボード';
  const d0 = document.createElement('div'); d0.innerHTML = html;
  const rows = [...d0.querySelectorAll('tr')], hit = rows.find((r) => r.querySelector('th') && r.querySelector('th').textContent === dev);
  if (hit && rows[0]) { hit.querySelector('th').innerHTML = `${dev}<br><small style="color:var(--teal)">いま使用中</small>`; hit.style.background = 'rgba(39,180,196,.14)'; rows[0].after(hit); }
  openPanel({ title: '遊び方・操作', html: d0.innerHTML, items: [{ label: 'もどる', act: back }], back });
}

function settingsPanel(back, sel = 0) {
  const vol = (k, label) => ({ label, value: () => bar(S[k]), lr: (d) => { save.setSetting(k, Math.max(0, Math.min(10, S[k] + d))); applyVolumes(); } });
  const cyc = (k, label, opts, names, after) => ({ label, value: () => names[opts.indexOf(S[k])] ?? String(S[k]), lr: (d) => { const i = opts.indexOf(S[k]); save.setSetting(k, opts[(i + d + opts.length) % opts.length]); after && after(); } });
  const items = [
    vol('volMaster', '全体の音量'), vol('volMusic', '曲'), vol('volSfx', '効果音'), vol('volAmbient', '工事現場の環境音'),
    cyc('ambient', '環境音', [true, false], ['あり', 'なし'], () => { applyVolumes(); audio.ambient(S.ambient && screenName === 'play'); }),
    { label: 'ジャンプのキー', value: () => ({ Space: 'Space', KeyZ: 'Z', KeyJ: 'J', KeyK: 'K' }[S.keyJump]), lr: (d) => { const o = ['Space', 'KeyZ', 'KeyJ', 'KeyK'].filter((k) => k !== S.keyAct); save.setSetting('keyJump', o[(o.indexOf(S.keyJump) + d + o.length) % o.length]); input.setKeys({ jump: S.keyJump, act: S.keyAct }); } },
    { label: '道具・装置のキー', value: () => ({ KeyF: 'F', KeyX: 'X', KeyK: 'K', KeyL: 'L' }[S.keyAct]), lr: (d) => { const o = ['KeyF', 'KeyX', 'KeyK', 'KeyL'].filter((k) => k !== S.keyJump); save.setSetting('keyAct', o[(o.indexOf(S.keyAct) + d + o.length) % o.length]); input.setKeys({ jump: S.keyJump, act: S.keyAct }); } },
    cyc('rumble', 'ゲームパッドの振動', [true, false], ['あり', 'なし']),
    cyc('touchSize', 'タッチのボタンの大きさ', ['s', 'm', 'l'], ['小', '中', '大'], applyTouch),
    cyc('touchSwap', 'タッチの左右', [false, true], ['左で移動・右でジャンプ', '左でジャンプ・右で移動'], applyTouch),
    cyc('shake2d', '壊したときの画面の揺れ（2D）', [true, false], ['あり', 'なし'], () => {}),
    cyc('camera2d', '2D のカメラ', ['follow', 'all'], ['主人公を追う（大きく）', '面の全体'], () => fitCamera()),
    cyc('quality', '画質（大画面）', ['auto', 'ultra', 'high', 'standard'], ['自動', 'Ultra（4K）', 'High', 'Standard'], () => { quality = qualityLevel(); dynScale = 1; resize(); }),
    cyc('vrView', 'VR の視点', ['first', 'model'], ['体験（一人称）', '俯瞰の模型'], () => vr.applySettings()),
    cyc('vrMoveBasis', 'VR の移動の基準', ['head', 'stage'], ['頭の向き', '舞台の左右'], () => vr.applySettings()),
    cyc('vrStance', 'VR の姿勢', ['standing', 'seated'], ['立って', '座って'], () => vr.applySettings()),
    { label: 'VR の高さ補正', value: () => `${S.vrHeight >= 0 ? '+' : ''}${Math.round(S.vrHeight * 100)} cm`, lr: (d) => { save.setSetting('vrHeight', Math.max(-0.6, Math.min(0.6, Math.round((S.vrHeight + d * 0.05) * 100) / 100))); vr.applySettings(); } },
    cyc('vrVignette', 'VR の周辺減光', [true, false], ['あり', 'なし']),
    cyc('vrQuality', 'VR の画質（Quest）', ['high', 'standard'], ['Quest High', 'Standard'], () => vr.applySettings()),
    cyc('vrRefresh', 'VR のリフレッシュレート', [72, 90], ['72Hz', '90Hz'], () => vr.applySettings()),
    cyc('vrSpatialAudio', 'VR の位置音響', [true, false], ['あり', 'なし（2D と同じ）'], applyVolumes),
    cyc('showFps', 'FPS 表示', [false, true], ['なし', 'あり']),
    { label: '記録と設定を初期化', act: () => confirmPanel('記録・設定・解放面をすべて初期化します。よろしいですか？', () => { save.reset(); Object.assign(S, save.settings); location.reload(); }, () => settingsPanel(back, 21)) },
    { label: 'もどる', act: back },
  ];
  openPanel({ title: '設定', items, sel, back, hint: save.recovered ? `保存データを復旧しました（${save.fixes.join('、')}）` : '設定はこの端末に保存されます' });
}

function confirmPanel(msg, yes, no) {
  openPanel({ title: '確認', html: `<p class="center">${msg}</p>`, items: [{ label: 'はい', act: yes }, { label: 'いいえ', act: no }], sel: 1, back: no });
}
function messagePanel(title, html, items, back) { openPanel({ title, html, items, back: back || items[items.length - 1].act }); }

// ---------------------------------------------------------------- 遊ぶ回
function beginRun({ mode, stage, practice }) {
  if (mode === 'vr' && !vr.active) { pendingRun = { mode, stage, practice }; tryVR(true); return; }
  stopDemo();
  const g = createGame({ difficulty: S.difficulty, stage: stage === 'tutorial' ? 0 : stage, practice, mode, seed: (Date.now() & 0x7fffffff) >>> 0, ladderNeedsGrab: mode === 'vr' && S.vrView === 'first' });
  if (stage === 'tutorial') startStage(g, 'tutorial');
  else if (DEBUG && +Q.get('loop') > 1) { for (let k = 1; k < +Q.get('loop'); k++) startLoop(g); startStage(g, stage); }   // ?debug&loop=2: 2 周目（鏡写し）の面を直接
  run = { g, mode, practice, tutorial: stage === 'tutorial', stageStartScore: g.score, stageScores: [], missesAtStart: 0, musicKey: '', switched: false, startStage: stage };
  setupStage();
  paused = false;
  setScreen('play');
}
let pendingRun = null;
function calmRun(g) { g.boss = g.boss ? { ...g.boss, timer: 1e9 } : null; g.bots.forEach((b) => (b.alive = false)); g.stage = { ...g.stage, dispensers: [], vents: [] }; g.dispT = []; }

function setupStage() {
  const g = run.g;
  if (DEBUG && Q.has('calm')) calmRun(g);
  if (world.vr !== (run.mode === 'vr')) rebuildWorld(run.mode === 'vr');
  world.build(g.stage);
  world.capture(g); world.capture(g);
  run.stageStartScore = g.score; run.stageStartLives = g.lives;
  fitCamera();
  vr.onStage(g);
  $('hud-stage').textContent = g.stage.name;
  $('hud-stage-sub').textContent = (g.loop > 1 ? `${g.loop} 周目 · ` : '') + g.stage.sub;
  banner(`${g.loop > 1 ? `${g.loop} 周目　` : ''}${g.stage.name}\n<small>${g.stage.sub}　—　READY${g.loop > 1 ? '　（樽が速い）' : ''}</small>${g.stage.tip ? `<small class="tip">${g.stage.tip}</small>` : ''}`, g.stage.tutorial ? 1.0 : 2.2);
  audio.ambient(S.ambient);
}
function rebuildWorld(isVR) {
  stageHolder.remove(world.root); scene.remove(world.env);
  world.clearStatic();
  world = new World({ quality: isVR ? 'high' : quality, vr: isVR });
  stageHolder.add(world.root); scene.add(world.env); world.root.add(pops);
}

function endRun(recordIt = true) {
  if (!run) return;
  if (recordIt) finishRecord();
  run = null;
  audio.ambient(false);
}
function finishRecord() {
  const g = run.g;
  const reached = g.stage.tutorial ? 0 : g.stageIdx + 1;
  const cleared = g.phase === 'ending';
  // デバッグ（危険を止める・自動プレイ）の回は記録に入れない
  if (DEBUG && (Q.has('calm') || Q.has('autoplay') || autoBot)) return false;
  if (!run.practice && !run.switched && g.runFromStart) {
    return save.recordRun({ mode: run.mode, difficulty: g.difficulty, score: g.score, stageReached: reached, cleared, practice: false });
  }
  return false;
}

function pauseGame(reason = '') {
  if (!run || paused || screenName !== 'play') return;
  paused = true; input.releaseAll();
  audio.play('pause'); audio.stopMusic(); audio.ambient(false);
  pauseMenu(reason);
}
function pauseMenu(reason = '', sel = 0) {
  const other = run.mode === 'vr' ? '2D に切り替える' : '3D VR に切り替える';
  const items = [
    { label: '再開', primary: true, act: resumeGame },
    { label: '遊び方・操作', act: () => helpPanel(() => pauseMenu(reason, 1)) },
    { label: '設定', act: () => settingsPanel(() => pauseMenu(reason, 2)) },
  ];
  if (run.mode === 'vr') {
    items.push({ label: 'VR の視点', value: () => (S.vrView === 'first' ? '体験（一人称）' : '俯瞰の模型'), lr: () => { save.setSetting('vrView', S.vrView === 'first' ? 'model' : 'first'); vr.applySettings(); run.g.ladderNeedsGrab = S.vrView === 'first'; } });
    items.push({ label: 'リセンター（正面を合わせる）', act: () => { vr.recenter(); pauseMenu(reason, 4); } });
  }
  items.push({ label: other, act: () => switchModeConfirm() });
  items.push({ label: 'タイトルへ', act: () => confirmPanel('タイトルへ戻ります。この回の得点は記録に残します（練習を除く）。', () => { endRun(true); if (vr.active) vr.exit(); showTitle(); }, () => pauseMenu(reason)) });
  openPanel({ title: 'ポーズ', html: reason ? `<p class="center">${reason}</p>` : '', items, sel, back: resumeGame, hint: `${run.g.stage.name}　SCORE ${run.g.score.toLocaleString()}　${run.practice || run.switched ? '練習扱い' : '通しプレイ'}` });
}
function resumeGame() {
  if (!run) return;
  paused = false; input.releaseAll();
  run.musicKey = '';
  setScreen('play');
  audio.ambient(S.ambient);
}

function switchModeConfirm() {
  const to = run.mode === 'vr' ? '2D' : '3D VR';
  confirmPanel(`${to} に切り替えます。<br>今の面（${run.g.stage.name}）の最初から再開します。解放済みの面と設定はそのまま、得点はこの面の開始時に戻り、以後は練習扱い（記録に残らない）になります。`,
    () => doSwitchMode(), () => pauseMenu());
}
async function doSwitchMode() {
  const g = run.g;
  const toVR = run.mode !== 'vr';
  if (toVR) {
    const ok = await vr.enter();
    if (!ok) { messagePanel('VR を開始できません', `<p class="center">${vr.lastError || 'この端末・ブラウザーでは VR を開始できませんでした。'}</p>`, [{ label: '2D で続ける', act: () => pauseMenu() }]); return; }
  } else if (vr.active) vr.exit();
  run.mode = toVR ? 'vr' : '2d';
  run.switched = true; run.practice = true; g.practice = true;
  g.score = run.stageStartScore;
  g.ladderNeedsGrab = toVR && S.vrView === 'first';
  const idx = g.stage.tutorial ? 'tutorial' : g.stageIdx;
  startStage(g, idx);
  if (DEBUG && Q.has('calm')) calmRun(g);
  setupStage();
  applyVolumes();
  paused = false; setScreen('play');
}

async function tryVR(fromRun = false) {
  unlockAudio();
  const sup = await vr.isSupported();
  if (!sup) {
    messagePanel('3D VR を使えません', `<p class="center">${vr.lastError || 'この端末・ブラウザーは WebXR の immersive-vr に対応していません。'}<br>Meta Quest 3 の Meta Quest Browser で、このページ（HTTPS）を開いてください。</p>`,
      [{ label: '2D で遊ぶ', act: () => { pendingRun = null; modeMenu('2d'); } }, { label: 'タイトルへ', act: showTitle }]);
    return;
  }
  const ok = await vr.enter();
  if (!ok) {
    messagePanel('VR を開始できません', `<p class="center">${vr.lastError || 'VR の開始が許可されませんでした。'}</p>`, [{ label: 'もう一度', act: () => tryVR(fromRun) }, { label: '2D で遊ぶ', act: () => modeMenu('2d') }, { label: 'タイトルへ', act: showTitle }]);
    return;
  }
  applyVolumes();
  if (pendingRun) { const p = pendingRun; pendingRun = null; beginRun(p); }
  else modeMenu('vr');
}
vr.onExit = () => {
  // VR 終了: 遊んでいたら 2D でポーズして待つ（追跡喪失・入力切断と同じ扱い）
  applyVolumes();
  if (run && run.mode === 'vr') { paused = false; screenName = 'play'; pauseGame('VR を終了しました。「2D に切り替える」で続けるか、「3D VR に切り替える」で再入場できます。'); }
  else if (screenName === 'title' || !run) showTitle();
};
vr.onPauseRequest = (why) => pauseGame(why);

// ---------------------------------------------------------------- タイトルの背景（自動で登るデモ）
function startDemo() {
  demo = createGame({ difficulty: 'easy', stage: 0, practice: true, seed: 7 });
  demo.player.invT = 1e9;
  world.demoMode = true;   // 見本では面の始まりの案内（矢印）を出さない
  demoBot = new Bot(ROUTES.girders, { dodge: true });   // 見本も樽を跳び越し・はしごで待つ（無敵だが、すり抜けて見せない）
  if (world.vr && !vr.active) rebuildWorld(false);
  world.build(demo.stage); world.capture(demo); fitCamera();
}
function stopDemo() { demo = null; demoBot = null; world.demoMode = false; }

// ---------------------------------------------------------------- HUD・演出
let bannerT = 0;
function banner(html, sec = 2) { const b = $('hud-banner'); b.innerHTML = html.replace(/\n/g, '<br>'); b.hidden = false; bannerT = sec; vr.banner(htmlToLines(html.replace(/\n/g, '<br>')), sec); }
const hudCache = {};
function hudSet(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function updateHUD(dt) {
  if (!run) return;
  const h = hudInfo(run.g);
  const rec = save.data.records[`${run.mode}:${run.g.difficulty}`];
  hudSet('hud-score', h.score.toLocaleString());
  hudSet('hud-hi', Math.max(rec.hi, run.practice ? 0 : h.score).toLocaleString());
  hudSet('hud-time', h.stage.tutorial ? '—' : String(h.time));
  $('hud-time').classList.toggle('low', h.time <= 30 && !h.stage.tutorial);
  hudSet('hud-lives', h.stage.tutorial ? '∞' : '⛑'.repeat(Math.max(0, h.lives)) || '0');
  $('hud-practice').hidden = !(run.practice || run.switched);
  $('hud-practice').textContent = run.tutorial ? 'チュートリアル' : '練習';
  $('hud-hammer').hidden = !(h.hammer > 0); if (h.hammer > 0) hudSet('hud-hammer-t', h.hammer.toFixed(1) + ' 秒');
  const dev = h.nextDevice && h.devices.length && !h.stage.tutorial && h.nextDevice <= h.devices.length;   // 全部解除したら隠す（救出の場面のミナに重ねない）
  $('hud-device').hidden = !dev;
  if (dev) hudSet('hud-device', `装置 ${h.devices.map((d) => (d.done ? '●' : d.order === h.nextDevice ? '◎' : '○')).join(' ')}　次は ${'①②③④'[Math.min(4, h.nextDevice) - 1] || '—'}`);
  const tut = $('hud-tutorial');
  if (h.tutorialStep) { tut.hidden = false; hudSet('hud-tutorial', `${h.tutorialIndex + 1}/${h.stage.steps.length}　${h.tutorialStep.text}`); } else tut.hidden = true;
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) $('hud-banner').hidden = true; }
  vr.hud(h, rec, run);
}

function handleEvents(g) {
  for (const e of g.events) {
    const name = e.type === 'step' && e.surf === 'belt' ? 'stepBelt' : e.type === 'step' && e.surf === 'lift' ? 'stepLift' : EVENT_SFX[e.type];   // 足音は床の種類で変える
    if (name) audio.play(name, { pos: e.x != null ? vr.worldPos(e.x, e.y ?? 0) : null });
    switch (e.type) {
      case 'miss': if (S.rumble) input.rumble(1, 1, 260); if (DEBUG) console.log('[t] miss', e.cause, g.stage.id, g.player.x.toFixed(2), g.player.y.toFixed(2), g.player.state); banner(e.cause === 'time' ? '時間切れ！' : e.cause === 'fall' ? '落ちた！' : e.cause === 'crush' ? 'はさまれた！' : 'ミス！', 1.8); vr.onMiss(); break;
      case 'respawn': vr.onRespawn(); break;
      case 'clear': banner(`クリア！\n<small>ボーナス ${e.bonus.toLocaleString()}</small>`, 3); break;
      case 'rescue': banner(`救出成功！\n<small>ボーナス ${e.bonus.toLocaleString()}</small>`, 4); break;
      case 'checkpoint': banner('中間地点', 1.2); break;
      case 'bonus': banner(`ミナの落とし物を見つけた！\n<small>工具箱 +${SCORE.bonus}</small>`, 1.6); if (S.rumble) input.rumble(0.3, 0.3, 100); vr.haptic(1, 0.4, 60); break;
      case 'deviceWrong': banner(`順番が違う！ 次は ${'①②③④'[e.need - 1]}`, 1.2); break;
      case 'device': if (g.nextDevice <= 4 && !g.stage.tutorial) banner(`装置 ${'①②③④'[e.order - 1]} 解除`, 1.0); break;
      case 'go': banner('GO!', 0.7); break;
      case 'tutorialDone': banner('チュートリアル完了！', 2); break;
      case 'hammer': vr.haptic(1, 0.4, 60); if (S.rumble) input.rumble(0.2, 0.6, 80); break;
      case 'device': if (S.rumble) input.rumble(0.4, 0.4, 120); break;
      case 'smash': hitStop = Math.max(hitStop, HAMMER.hitStop[e.kind] || 0.05); hitStopTotal++; if (S.shake2d !== false && !vr.active) { shakeT = 0.16; shakeDir = run && run.g.player.facing > 0 ? 1 : -1; } vr.haptic(1, 0.8, 80); if (S.rumble) input.rumble(0.7, 0.4, 90); break;
      case 'jump': vr.haptic(1, 0.15, 20); break;
      case 'boostJump': vr.haptic(1, 0.35, 40); break;
    }
  }
}

function musicFor(g) {
  switch (g.phase) {
    case 'intro': return [g.stage.id === 'summit' ? 'startBoss' : 'start', 'intro' + g.stage.id];   // 最上階（対決）は短調の合図
    case 'play': return g.player.hammerT > 0 ? ['hammer', 'h'] : [g.stage.tutorial ? 'training' : ({ girders: 'stage', conveyors: 'conveyor', elevators: 'lift', tower: 'tower', summit: 'summit' }[g.stage.id] || 'stage'), 'p' + g.stage.id];   // 面ごとに曲を変える
    case 'dying': return ['miss', 'd' + g.stats.misses];
    case 'clear': case 'stageDone': return ['clear', 'c' + g.stage.id];
    case 'rescue': case 'ending': return ['rescue', 'r'];
    case 'gameover': return ['gameover', 'go'];
    default: return [null, g.phase];
  }
}

// クリア直前: ゴールの足場の 3m 下（1 階下）より上にいる。装置の面（最上階）は装置が残り 1 つ
function nearGoal(g) {
  if (g.devices && g.devices.length) return g.devices.filter((d) => !d.done).length === 1;
  const goal = g.stage.platforms.find((q) => q.goal); if (!goal) return false;
  return g.player.y >= Math.min(goal.y0, goal.y1) - 3.0;
}

function afterTick() {
  const g = run.g;
  handleEvents(g);
  world.onEvents(g);
  const [song, key] = musicFor(g);
  if (key !== run.musicKey && !paused) { run.musicKey = key; if (song) audio.music(song, { restart: true }); else audio.stopMusic(); }
  // 残り 30 秒を切ったら曲を 1.15 倍の速さに（急ぎの合図。チュートリアルは時間がないので対象外）
  audio.hurry(g.phase === 'play' && !g.stage.tutorial && g.time <= 30 ? 1.15 : 1);
  audio.climax(g.phase === 'play' && !g.stage.tutorial && !(g.player.hammerT > 0) && nearGoal(g));
  if ((g.phase === 'stageDone' || g.phase === 'ending') && !run.stageLogged?.[g.stageIdx] && !g.stage.tutorial) {
    (run.stageLogged ||= {})[g.stageIdx] = true;
    (run.stageScores ||= []).push({ name: (g.loop > 1 ? `${g.loop}周目 ` : '') + g.stage.name, score: g.score - run.stageStartScore, bonus: g.clearBonus || 0, misses: g.stats.misses - (run.missesAtStart || 0) });
    run.missesAtStart = g.stats.misses;
  }
  if (g.phase === 'stageDone') {
    const next = g.stageIdx + 1;
    save.unlock(next + 1);
    if (next < STAGES.length) { startStage(g, next); setupStage(); }
  } else if (g.phase === 'ending' && !run.endShown) {
    run.endShown = true; save.unlock(STAGES.length); setTimeout(() => endingPanel(), 400);
  } else if (g.phase === 'gameover' && !run.endShown) {
    run.endShown = true; setTimeout(() => resultsPanel('ゲームオーバー'), 2600);
  } else if (g.phase === 'tutorialDone' && !run.endShown) {
    run.endShown = true; save.data.tutorialDone = true; save.save();
    setTimeout(() => messagePanel('チュートリアル完了', '<p class="center">移動・ジャンプ・はしご・危険の見分け・ハンマー・装置を体験しました。<br>本番では樽が次々に転がってきます。周期を読んで進もう。</p>',
      [{ label: '第1面から始める', act: () => { const m = run.mode; endRun(false); beginRun({ mode: m, stage: 0, practice: false }); } }, { label: 'もう一度', act: () => { const m = run.mode; endRun(false); beginRun({ mode: m, stage: 'tutorial', practice: true }); } }, { label: 'タイトルへ', act: () => { endRun(false); if (vr.active) vr.exit(); showTitle(); } }]), 1200);
  }
}

function endingPanel() {
  const g = run.g;
  charsMode = 'ending'; charsOn = true; panelIsChars = true;
  messagePanel('エンディング', `<p class="center">最後のボルトが外れ、ゴンザは足場ごと地上の砂山へ転がり落ちて目を回した。<br>ミナ「来てくれると思ってた！」<br>夜明けの鉄骨の上で、二人は町を見下ろした。</p><p class="big">${g.score.toLocaleString()}</p>`,
    [...(run.practice ? [] : [{ label: `${(g.loop || 1) + 1} 周目へ（樽が速い・残機 +1）`, act: () => nextLoop() }]), { label: '結果へ', act: () => resultsPanel('救出成功') }]);
  $('panel').classList.add('bottom'); charsOn = true;
}
// 救出のあと、得点と残機を持ち越して第1面から（樽が速い）。結果の表には周の番号を付ける
function nextLoop() {
  const g = run.g;
  startLoop(g);
  run.endShown = false; run.stageLogged = {}; run.stageStartScore = g.score; run.missesAtStart = g.stats.misses; run.musicKey = '';
  setupStage(); paused = false; setScreen('play');
}
function resultsPanel(title) {
  const g = run.g, mode = run.mode;
  const before = save.data.records[`${mode}:${g.difficulty}`].hi;
  const isRecord = finishRecord() && g.score > before;
  const counted = !run.practice && !run.switched && g.runFromStart && !(DEBUG && (Q.has('calm') || Q.has('autoplay') || autoBot));
  const reached = g.stage.tutorial ? 'チュートリアル' : (g.loop > 1 ? `${g.loop} 周目 ` : '') + g.stage.name;
  const html = `<p class="big">${g.score.toLocaleString()}</p>
    <p class="center">${isRecord ? '★ 最高記録を更新！<br>' : ''}到達: ${reached}　ミス ${g.stats.misses} 回　ジャンプ ${g.stats.jumps} 回（跳び越し ${g.stats.jumpOvers || 0}・最大連続 ${g.stats.bestCombo || 0}・ぎりぎり ${g.stats.closeCalls || 0}）　破壊 ${g.stats.smashes}<br>
    ${counted ? `記録（${mode === 'vr' ? 'VR' : '2D'}・${DIFFICULTY[g.difficulty].label}）: ${save.data.records[`${mode}:${g.difficulty}`].hi.toLocaleString()}` : '練習扱いのため記録には残りません'}</p>`
    + (run.stageScores && run.stageScores.length ? `<table><tr><th>面</th><th>得点</th><th>うちクリアボーナス</th><th>ミス</th></tr>${run.stageScores.map((q) => `<tr><td>${q.name}</td><td>${q.score.toLocaleString()}</td><td>${q.bonus.toLocaleString()}</td><td>${q.misses}</td></tr>`).join('')}</table>` : '');
  const again = { mode, stage: run.practice && !run.switched ? (g.stage.tutorial ? 'tutorial' : g.stageIdx) : 0, practice: run.practice && !run.switched };
  run.recorded = true;
  messagePanel(title, html, [
    { label: 'もう一度', act: () => { run = null; beginRun(again); } },
    { label: 'タイトルへ', act: () => { run = null; if (vr.active) vr.exit(); showTitle(); } },
  ]);
}

// ---------------------------------------------------------------- 入力（メニュー操作）
function menuInput(o) {
  const m = activeMenu; if (!m) return;
  if (o.pressed.up) m.move(-1);
  if (o.pressed.down) m.move(1);
  if (o.pressed.left) m.lr(-1);
  if (o.pressed.right) m.lr(1);
  if (o.pressed.confirm || (o.pressed.jump && input.lastDevice === 'pad')) m.confirm();
  else if (o.pressed.back || (o.pressed.pause && screenName === 'panel')) { if (screenName === 'panel' && panelBack) { audio.play('menuBack'); panelBack(); } }
}

// ---------------------------------------------------------------- 非表示・フォーカス喪失
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { input.releaseAll(); pauseGame('画面が隠れたので一時停止しました。'); audio.suspend(); }
  else audio.resume();
});
addEventListener('blur', () => { input.releaseAll(); if (!vr.active) pauseGame('ウィンドウのフォーカスが外れたので一時停止しました。'); });
input.onPadChange = (on) => { if (!on) pauseGame('ゲームパッドが切断されました。'); };

// ---------------------------------------------------------------- デバッグ
const fpsBox = $('hud-fps');
let fpsAcc = 0, fpsN = 0, fpsShow = 0, slowT = 0, frameTimes = [];
if (DEBUG) addEventListener('keydown', (e) => {
  if (!run) return;
  const g = run.g;
  if (e.code === 'KeyI') g.player.invT = g.player.invT > 100 ? 0 : 1e9;
  if (e.code === 'KeyN' && !g.stage.tutorial) { g.phase = 'stageDone'; }
  if (e.code === 'KeyK') miss(g, 'barrel');
  if (e.code === 'KeyT') g.time = 5;
  if (e.code === 'KeyB' && g.devices.length) for (const d of g.devices) if (!d.done) { g.player.x = d.x; g.player.y = d.y; g.player.plat = d.plat; g.player.state = 'ground'; break; }
});
let autoBot = null;
window.__game = { get hitStops() { return hitStopTotal; }, get autoBot() { return DEBUG ? autoBot : null; }, get shake() { return shakeOff; }, hold: (sec) => { if (DEBUG) hitStop = sec; }, speed: (v) => { if (DEBUG) SPEED = Math.max(0.05, Math.min(20, v)); }, charsTap: (w) => charsTap(w), cam: cam2d, get run() { return run; }, get screen() { return screenName; }, get world() { return world; }, renderer, save, audio, vr,
  start: (o) => beginRun({ mode: '2d', stage: 0, practice: false, ...o }), auto: (on = true) => { autoBot = on ? 'auto' : null; }, menu: () => activeMenu, title: () => showTitle() };

// ---------------------------------------------------------------- ループ
let prevFrame = performance.now();
// ゲームパッドで操作しているのに音が開いていない（パッドのボタンはブラウザーの「操作」にならない）ときだけ案内を出す
function soundHint() {
  const need = input.lastDevice === 'pad' && !vr.active && (!audio.ctx || audio.ctx.state !== 'running');
  if (need && !audio.ctx) unlockAudio();   // 以前にこのサイトで操作していれば、パッドからでも開けることがある
  const el = $('sound-hint'); if (el.hidden === need) el.hidden = !need;
}
function loop(now, xrFrame) {
  soundHint();
  const dt = frameClock(now);
  timeSec += dt;
  const o = input.poll();
  if (screenName === 'play' && run && !paused) {
    if (o.pressed.pause) pauseGame();
    else {
      if (hitStop > 0) hitStop = Math.max(0, hitStop - dt); else acc += dt * SPEED;
      let n = 0;
      while (acc >= DT && n < 5 * Math.max(1, SPEED)) {
        let gi = Input.toGame(o);
        if (vr.active) gi = vr.gameInput(gi, run.g);
        if (autoBot && run.g.stage) {
          if (autoBot === 'auto' || autoBot.stage !== run.g.stage.id || autoBot.gen !== run.g.snapshot) autoBot = { bot: new Bot(ROUTES[run.g.stage.id], { dodge: true }), stage: run.g.stage.id, gen: run.g.snapshot };
          gi = autoBot.bot.input(run.g);
        }
        step(run.g, gi);
        // ミスで復帰点へ戻ったら、自動プレイも戻った位置に合う命令から続ける（テスト・clear-rate と同じ Bot.resume。出だしの間合いも変える）。
        // 前は作り直さず、戻った主人公の位置と命令の続きが合わずに同じ場所で止まった（第2面で 197 秒。playthrough の PT_REAL で検出）
        if (autoBot && autoBot.bot && run.g.events.some((e) => e.type === 'respawn')) autoBot.bot = Bot.resume(autoBot.bot, ROUTES[run.g.stage.id], run.g, { dodge: true, retry: run.g.stats.misses });
        // 同じ tick の押下を次の tick で繰り返さない
        o.pressed = {};
        world.capture(run.g);
        afterTick();
        if (!run) break;
        acc -= DT; n++;
      }
      if (acc > DT * 5 * Math.max(1, SPEED)) acc = 0;
    }
  } else if (demo && screenName !== 'play') {
    acc += dt;
    while (acc >= DT) {
      step(demo, demoBot.input(demo)); world.capture(demo); acc -= DT;
      if (demoBot.done || demo.phase !== 'play' && demo.phase !== 'intro') { if (demo.phase === 'clear' || demoBot.done) startDemo(); }
    }
    menuInput(o);
  } else {
    acc = 0;
    menuInput(o);
  }
  if (screenName === 'panel' && run) { /* ポーズ中は進めない */ }
  const g = run ? run.g : demo;
  if (g && world.stage) {
    world.update(g, Math.min(1, acc / DT), hitStop > 0 ? 0 : screenName === 'play' && !paused ? dt * Math.min(1, SPEED) : dt * 0.25, timeSec);
    // 得点の数字
    popSprites.forEach((s, i) => {
      const p = g.pops[i];
      if (!p) { s.visible = false; return; }
      s.visible = true; s.material.map = popTexture(p.n, p.mult || 1); s.material.needsUpdate = s.material.map !== s.userData.map; s.userData.map = s.material.map;
      s.position.set(p.x, p.y + p.t * 0.9, 0.9); s.material.opacity = Math.min(1, (1 - p.t) * 2.5);
    });
  }
  updateHUD(dt);
  if (vr.active) { vr.charsMode = charsOn ? charsMode : null; vr.frame(dt, timeSec, run, xrFrame, o, activeMenu); renderer.render(scene, vr.camera); }
  else if (charsOn) { renderChars(dt); }
  else { fitCamera(dt); renderer.render(scene, cam2d); edgeMarks(); }
  // 計測（平均だけでなく、遅いフレームの割合も）
  const ft = now - prevFrame; prevFrame = now;
  frameTimes.push(ft); if (frameTimes.length > 240) frameTimes.shift();
  fpsAcc += dt; fpsN++;
  if (fpsAcc >= 0.5) {
    fpsShow = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
    if (S.quality === 'auto' && !renderer.xr.isPresenting && screenName === 'play') {
      if (fpsShow < 48) { slowT += 0.5; if (slowT >= 2 && dynScale > 0.6) { dynScale = Math.max(0.6, dynScale * 0.85); resize(); fitCamera(); renderer.render(scene, cam2d); /* 大きさを変えると画面が消えるので、すぐ描き直す（遅い端末で一瞬暗くならない） */ slowT = 0; } } else slowT = 0;
    }
    if (S.showFps || DEBUG) {
      const sorted = [...frameTimes].sort((a, b) => a - b);
      const p95 = sorted[Math.floor(sorted.length * 0.95)] || 0, p99 = sorted[Math.floor(sorted.length * 0.99)] || 0;
      const size = new THREE.Vector2(); renderer.getDrawingBufferSize(size);
      const info = renderer.info.render;
      fpsBox.hidden = false;
      fpsBox.textContent = `${fpsShow.toFixed(0)} fps  p95 ${p95.toFixed(1)}ms  p99 ${p99.toFixed(1)}ms\n内部 ${size.x}×${size.y}（倍率 ${renderer.getPixelRatio().toFixed(2)}）画質 ${quality}${S.quality === 'auto' ? ` ×${dynScale.toFixed(2)}` : ''}\n描画 ${info.calls} 回  三角形 ${info.triangles}${vr.active ? '\n' + vr.stats() : ''}`;
    } else fpsBox.hidden = true;
  }
}

// ---------------------------------------------------------------- 起動
async function boot() {
  loadMsg('面を組み立てています…', 0.5);
  await new Promise((r) => setTimeout(r, 0));
  resize();
  startDemo();
  loadMsg('準備ができました', 1);
  renderer.setAnimationLoop(loop);
  await new Promise((r) => setTimeout(r, 60));
  $('loading').classList.remove('show');
  showTitle();
  if (Q.get('start')) beginRun({ mode: '2d', stage: Q.get('start') === 'tutorial' ? 'tutorial' : Math.max(0, Math.min(STAGES.length - 1, +Q.get('start') - 1)), practice: Q.get('start') !== '1' });
  if (Q.has('autoplay')) autoBot = 'auto';
}
boot().catch((e) => {
  loadMsg(`起動に失敗しました: ${e.message}\n「もう一度読み込む」を押してください。`, 1);
  $('load-retry').hidden = false; $('load-retry').onclick = () => location.reload();
  throw e;
});
