// NIGHT SHAFT 2D 版: 画面遷移・HUD・メニュー・入力・描画・音をつなぐ。
import { installErrorOverlay } from '../../shared/ui/error-overlay.js';
import { Game, STAGES, COMBO_WINDOW } from '../../shared/core/game.js';
import { Autopilot } from '../../shared/core/autopilot.js';
import { DIFF, W } from '../../shared/core/const.js';
import { Save } from '../../shared/core/save.js';
import { AudioEngine, playGameEvents, DEFAULT_VOLUME } from '../../shared/audio/engine.js';
import { STAGE_SONG } from '../../shared/audio/songs2.js';
import { Renderer2D } from './render2d.js';
import { Camera2D } from './camera2d.js';
import { Input2D, PAD_GLYPH } from './input2d.js';
import { CAST, drawPortrait } from './portraits.js';
import { BRIEF, drawBriefPic } from './brief2d.js';
import { areaOf } from '../../shared/art/areas.js';

installErrorOverlay('NIGHT SHAFT');
const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');
const NOTICE = 'このゲームは、Claude Codeのクラウドセッションで制作しました。';
const DISCLAIMER = '本作は独自に制作したオリジナル作品です。エレベーターで階を移動しながら書類を集める、1980年代のアーケード・アクションゲームの遊び方に着想を得ていますが、特定の作品の公式版・移植・再制作ではなく、キャラクター・音楽・効果音・画像はすべて新たに制作したものです。ゲーム会社・Anthropic による制作・監修・認定は受けていません。';
let BUILD = { commit: '', built: '' };
fetch('build-info.json').then((r) => r.ok ? r.json() : null).then((j) => { if (j) BUILD = j; }).catch(() => {});

const save = new Save('2d');
const S = save.data.settings;
const audio = new AudioEngine({ ...DEFAULT_VOLUME, ...(S.volume || {}) });
const input = new Input2D();
const cv = $('#cv');
const R = new Renderer2D(cv);
R.setZoom(S.camera || 'near');
R.lowFx = S.quality === 'light';
input.bindTouch($('#touch'));
document.body.classList.toggle('retro', !!S.retro);

let state = 'title';      // title | menu | play | pause | result | gameover
let game = null;          // 遊んでいるゲーム
let demo = null, demoBot = null; // タイトル背景の自動演技
let run = null;           // { difficulty, stage, score, lives, stageStartScore }
let menu = null;          // 表示中のメニュー
let toastT = 0, bgmAt = 0, playTime = 0;
let audioStarted = false;

// ---- 音: 最初の操作で有効化 ----
async function startAudio() {
  if (audioStarted) { audio.resume(); return; }
  audioStarted = true;
  await audio.init();
  if (state !== 'play') { audio.playBgm('title'); audio.setAmbience('night'); }
}
for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, startAudio, { passive: true });

// ---- 画面サイズ・画質 ----
// 画質「自動」の段階: 0=端末どおり、1=倍率 1.5 まで、2=1 倍＋光の合成を軽く。遊んでいる間の重さを測って下げる（上げ直しはしない＝ちらつかない）
let autoTier = 0; const perf = { slowT: 0, sumMs: 0, n: 0 };
function watchPerf(dt, ms) {
  if (S.quality !== 'auto' || autoTier >= 2 || state !== 'play') { perf.slowT = 0; return; }
  perf.sumMs += ms; perf.n++;
  const slow = dt > 1 / 42 || ms > 18; // 42fps を下回る、または描画が 18ms を超える
  perf.slowT = slow ? perf.slowT + dt : Math.max(0, perf.slowT - dt * 0.5);
  if (perf.slowT > 2.5) {
    autoTier++; perf.slowT = 0;
    R.lowFx = autoTier >= 2;
    layout(true);
    toast(autoTier >= 2 ? '描画が重いため、画質を自動で「軽量」に下げました（設定で変えられます）' : '描画が重いため、画質を自動で少し下げました', 'info', 3);
  }
}
function dprFor(w) {
  const d = devicePixelRatio || 1;
  const q = S.quality;
  if (q === 'light') return 1;
  if (q === 'standard') return Math.min(d, 2, 2560 / w);
  if (q === '4k') return Math.min(Math.max(d, 3840 / w), 4096 / w);
  // auto: 端末の倍率どおり（最大 4096px 幅）。重い端末では autoTier で段階的に下げる
  if (autoTier >= 2) return 1;
  if (autoTier === 1) return Math.min(d, 1.5, 4096 / w);
  return Math.min(d, 3, 4096 / w);
}
const portraitCtrlH = (h) => Math.max(165, Math.min(h * 0.27, 250));
function touchUi() { return input.device === 'touch' || (matchMedia('(pointer: coarse)').matches && input.device !== 'kb' && input.device !== 'pad'); }
let lastLayout = '';
function layout(force) {
  const app = $('#app').getBoundingClientRect();
  const w = Math.round(app.width), h = Math.round(app.height);
  const hudH = state === 'play' || state === 'pause' ? $('#hud').getBoundingClientRect().height || 52 : 0;
  const touch = touchUi() && (state === 'play');
  const key = [w, h, hudH, touch, S.quality, autoTier, devicePixelRatio].join(',');
  if (key === lastLayout && !force) return;
  lastLayout = key;
  let vp = { x: 0, y: hudH, w, h: h - hudH };
  document.body.classList.remove('portrait-touch');
  if (touch && w > h) { const g = Math.max(150, Math.min(w * 0.2, 250)); vp = { x: g, y: hudH, w: w - 2 * g, h: h - hudH }; }
  else if (touch) { const ch = portraitCtrlH(h); vp = { x: 0, y: hudH, w, h: h - hudH - ch }; document.body.classList.add('portrait-touch'); } // 縦長: 操作盤の帯を細くし、ゲーム画面を広く
  R.resize(w, h, dprFor(w), vp);
  fitTouch(touch && w > h ? vp.x : 0, h);
  const mm = $('#minimap');
  mm.style.top = `${hudH + 10}px`;
}
// 操作盤の大きさ: 設定の倍率 ×（横持ちでは左右の余白に収まる倍率）。位置: 下・中ほど
function fitTouch(gutter, h) {
  const b = document.body.style, size = S.touchSize || 1;
  let kl = size, kr = size;
  if (gutter > 0) { const T = $('#touch'), was = T.hidden; T.hidden = false; const L = $('.t-left'), Rt = $('.t-right');
    if (L && L.offsetWidth) kl = Math.min(size, (gutter - 6) / (L.offsetWidth + 14)); if (Rt && Rt.offsetWidth) kr = Math.min(size, (gutter - 6) / (Rt.offsetWidth + 14)); T.hidden = was; }
  b.setProperty('--tscaleL', String(Math.max(0.55, kl).toFixed(3))); b.setProperty('--tscaleR', String(Math.max(0.55, kr).toFixed(3)));
  b.setProperty('--tlift', S.touchPos === 'mid' ? `${Math.round(h * 0.16)}px` : '0px');
}
addEventListener('resize', () => layout());
if (window.visualViewport) visualViewport.addEventListener('resize', () => layout());
addEventListener('orientationchange', () => setTimeout(() => layout(true), 200));

// ---- メニュー（キーボード・ゲームパッド・タッチ共通） ----
function showScreen(html, items = [], { onBack = null, veil = true } = {}) {
  const sc = $('#screen');
  sc.innerHTML = (veil ? '<div class="veil"></div>' : '') + html;
  const els = [...sc.querySelectorAll('.mi')];
  menu = { els, i: Math.max(0, els.findIndex((e) => e.classList.contains('primary') && !e.disabled)), onBack, items };
  els.forEach((el, i) => {
    el.addEventListener('click', () => { focusMenu(i); activate(el, 0); });
    el.addEventListener('pointerenter', () => focusMenu(i, true));
  });
  focusMenu(menu.i, true, true); // 開いた直後は上端から見せる（下の「始める」へ寄せると見出しが隠れる）
  sc.scrollTop = 0; for (const p of sc.querySelectorAll('.panel')) p.scrollTop = 0;
}
function focusMenu(i, silent, noScroll) {
  if (!menu || !menu.els.length) return;
  i = (i + menu.els.length) % menu.els.length;
  let guard = 0;
  while (menu.els[i].disabled && guard++ < menu.els.length) i = (i + 1) % menu.els.length;
  if (menu.i !== i && !silent) audio.ui('uiMove');
  menu.i = i;
  menu.els.forEach((e, k) => e.classList.toggle('focus', k === i));
  if (!noScroll) menu.els[i].scrollIntoView({ block: 'nearest' });
}
function activate(el, dx) {
  if (el.disabled) return;
  const fn = handlers[el.dataset.act];
  if (!fn) return;
  audio.ui(dx ? 'uiMove' : 'uiOk');
  fn(el, dx);
}
function menuInput(e) {
  if (!menu) return;
  if (e.up) focusMenu(menu.i - 1);
  if (e.down) focusMenu(menu.i + 1);
  const el = menu.els[menu.i];
  if (el && el.dataset.adj && (e.left || e.right)) activate(el, e.right ? 1 : -1);
  if (e.ok && el) activate(el, 0);
  else if (e.back && menu.onBack) { audio.ui('uiBack'); menu.onBack(); }
}
const mi = (act, label, { sub = '', val = '', primary = false, disabled = false, adj = false, data = '' } = {}) =>
  `<button class="mi${primary ? ' primary' : ''}" data-act="${act}" ${adj ? 'data-adj="1"' : ''} ${data} ${disabled ? 'disabled' : ''}><span>${label}${sub ? `<br><small>${sub}</small>` : ''}</span>${val !== '' ? `<span class="val">${val}</span>` : ''}</button>`;

const handlers = {};

// ---- タイトル ----
function titleScreen() {
  state = 'title';
  $('#hud').hidden = true; $('#touch').hidden = true; $('#hint').hidden = true; $('#minimap').hidden = true;
  if (!demo) startDemo();
  if (audioStarted) { audio.playBgm('title'); audio.setAmbience('night'); } // タイトルは夜景の環境音（街・風・遠いサイレン）
  const pad = PAD_GLYPH[input.padStyle];
  showScreen(`
    <div class="title-wrap">
      <div>
        <div class="hero-row"><h1 class="logo">NIGHT<em>SHAFT</em></h1><canvas class="hero" data-cast="kite" aria-label="主人公 KITE の立ち絵"></canvas></div>
        <p class="tagline">夜のビルに屋上から潜入せよ。エレベーターとエスカレーターを乗り継ぎ、赤いドアの部屋から機密書類をすべて回収して、1 階の出口から脱出する。</p>
        <div class="made"><b>${NOTICE}</b><small>${DISCLAIMER}</small></div>
      </div>
      <div class="panel">
        <div class="menu">
          ${mi('start', 'スタート', { sub: save.data.cleared.includes(0) ? '第1ビルから' : '訓練棟（チュートリアル）から', primary: true })}
          ${mi('select', 'ステージ・難易度を選ぶ', { val: DIFF[S.difficulty].label })}
          ${mi('settings', '設定', { sub: '音量・画質・ヒント' })}
          ${mi('help', '操作方法', { sub: `キーボード／ゲームパッド（${pad.jump}・${pad.fire}）／タッチ` })}
          ${mi('cast', 'キャラクター', { sub: '主人公 KITE とナイトウォッチ隊' })}
          ${mi('credits', 'クレジット')}
        </div>
        <p class="note">ハイスコア <b>${save.data.hi.toLocaleString()}</b>${save.ok ? '' : '　（この端末では保存できません）'}<br>Meta Quest 3 の VR 版: <a href="https://night-shaft-quest3.netlify.app/" style="color:#7fe0ff">night-shaft-quest3.netlify.app</a></p>
      </div>
    </div>`, [], { onBack: null });
}
handlers.start = () => withBrief(() => startRun(save.data.cleared.includes(0) ? 1 : 0, S.difficulty));
// ヒントの中のキーボードのキー名を、使っている機器の呼び方に置き換える（ゲームパッドはボタン名、タッチは画面のボタン名）
function deviceText(t) {
  const dev = input.device;
  if (dev === 'pad') { const g = PAD_GLYPH[input.padStyle]; return t.replace(/Z で/g, `${g.fire} ボタンで`).replace(/（X）/g, `（${g.jump} ボタン）`).replace(/←→ で/g, '左スティック／十字キーの ←→ で'); }
  if (dev === 'touch' || touchUi()) return t.replace(/Z で/g, '射撃ボタンで').replace(/（X）/g, '（ジャンプボタン）').replace(/←→ で/g, '方向パッドの ←→ で');
  return t;
}
// 初回だけ、始める前に要点を絵で見せる（操作方法の画面からいつでも見直せる）
function withBrief(go) { if (save.data.seenBrief) return go(); briefScreen(() => { save.data.seenBrief = true; save.write(); go(); }); }
function briefScreen(go, onBack = null) {
  briefGo = go;
  showScreen(`<div class="panel brief"><h2>ミッションの要点</h2><p class="sub">4 つだけ覚えれば遊べます</p>
    <div class="brief-grid">${BRIEF.map((b, i) => `<div class="brief-card"><canvas data-brief="${b.id}" aria-label="${b.title}の図"></canvas><b>${i + 1}. ${b.title}</b><p>${b.text}</p></div>`).join('')}</div>
    <div class="menu">${mi('briefGo', go ? 'わかった、始める' : '戻る', { primary: true })}</div></div>`, [], { onBack: onBack || (() => briefGo && briefGo()) });
  for (const cv of document.querySelectorAll('#screen canvas[data-brief]')) drawBriefPic(cv, cv.dataset.brief);
}
let briefGo = null;
handlers.briefGo = () => { const g = briefGo; briefGo = null; if (g) g(); else helpScreen(); };
handlers.brief = () => briefScreen(null, () => helpScreen());
handlers.select = () => selectScreen();
handlers.settings = () => settingsScreen(() => (state === 'pause' ? pauseScreen() : titleScreen()));
handlers.help = () => helpScreen();
handlers.credits = () => creditsScreen();
handlers.cast = () => castScreen();
function castScreen() {
  showScreen(`<div class="panel cast-panel"><h2>キャラクター</h2><p class="sub">夜のビルで出会う人たち</p>
    <div class="cast">${CAST.map((c) => `<div class="cast-card"><canvas class="portrait" data-cast="${c.id}"></canvas><p>${c.bio}</p></div>`).join('')}</div>
    <div class="menu" style="margin-top:12px">${mi('brief', '要点を絵で見る')}${mi('back', '戻る', { primary: true })}</div></div>`, [], { onBack: () => titleScreen() });
}
// 立ち絵をゆっくり動かす（呼吸・まばたき・マフラー）
function animatePortraits(t) {
  for (const cv of document.querySelectorAll('#screen canvas[data-cast]')) {
    const e = CAST.find((c) => c.id === cv.dataset.cast);
    if (e) drawPortrait(cv, e, t, { face: cv.classList.contains('hero') ? -1 : 1, plate: !cv.classList.contains('hero') && !cv.dataset.pose, pose: cv.dataset.pose || null });
  }
}

function startDemo() {
  demo = new Game({ stageIndex: 1, difficulty: 'normal', invincible: true });
  demoBot = new Autopilot(demo, { shoot: true });
  R.cam = new Camera2D();
}

function selectScreen() {
  const back = () => titleScreen();
  const rows = STAGES.map((s, i) => mi('stage', `${s.name}`, { sub: `${s.sub}${i ? '・30 階・書類 6 件' : '・6 階・書類 2 件'}`, disabled: !save.unlocked(i), val: save.data.cleared.includes(i) ? 'クリア済み' : save.unlocked(i) ? '' : '未解放', data: `data-i="${i}"`, primary: i === (save.data.cleared.includes(0) ? 1 : 0) })).join('');
  showScreen(`<div class="panel"><h2>ステージ・難易度</h2><p class="sub">難易度は ← → で切り替え。ステージはクリアすると次が解放されます。</p>
    <div class="menu">${mi('diff', '難易度', { val: DIFF[S.difficulty].label, adj: true, sub: diffNote(S.difficulty) })}${rows}${mi('back', '戻る')}</div></div>`, [], { onBack: back });
}
const diffNote = (d) => ({ easy: '残機 5・敵の構えが長い', normal: '残機 3・標準', hard: '残機 3・敵が多く弾が速い（構えの予兆は残る）' }[d]);
handlers.diff = (el, dx) => { const ks = Object.keys(DIFF); S.difficulty = ks[(ks.indexOf(S.difficulty) + (dx || 1) + 3) % 3]; save.write(); const i = menu.i; selectScreen(); focusMenu(i, true); };
handlers.stage = (el) => withBrief(() => startRun(Number(el.dataset.i), S.difficulty));
handlers.back = () => (state === 'pause' ? pauseScreen() : titleScreen());

function settingsScreen(onBack) {
  const v = audio.vol;
  const pct = (x) => Math.round(x * 100) + '%';
  const [bw, bh] = R.bufferSize;
  const qLabel = { auto: autoTier ? `自動（重いので${autoTier >= 2 ? '軽量' : '倍率 1.5'}に下げ中）` : '自動（端末の倍率）', standard: '標準（最大 2 倍）', '4k': '大画面 4K・高画質', light: '軽量（1 倍）' };
  showScreen(`<div class="panel"><h2>設定</h2><p class="sub">← → で変更。変更はすぐに保存されます。</p><div class="menu">
    ${mi('vol', 'マスター音量', { val: v.muteMaster ? 'ミュート' : pct(v.master), adj: true, data: 'data-k="master"' })}
    ${mi('vol', 'BGM', { val: v.muteBgm ? 'ミュート' : pct(v.bgm), adj: true, data: 'data-k="bgm"' })}
    ${mi('vol', '効果音', { val: v.muteSfx ? 'ミュート' : pct(v.sfx), adj: true, data: 'data-k="sfx"' })}
    ${mi('vol', '補助音（メニューの音）', { val: v.muteUi ? 'ミュート' : pct(v.ui), adj: true, data: 'data-k="ui"' })}
    ${mi('quality', '画質', { val: qLabel[S.quality], adj: true, sub: `描画バッファ ${bw}×${bh}px（画面 ${innerWidth}×${innerHeight}・倍率 ${devicePixelRatio}）` })}
    ${mi('camera', 'カメラ', { val: (S.camera || 'near') === 'near' ? '寄り（人物を大きく）' : '全体（ビルの幅を全部）', adj: true })}
    ${mi('tsize', 'タッチ操作盤の大きさ', { val: Math.round((S.touchSize || 1) * 100) + '%', adj: true, sub: '横持ちでは左右の余白に収まるよう自動で小さくなります' })}
    ${mi('tpos', 'タッチ操作盤の位置', { val: S.touchPos === 'mid' ? '中ほど（親指を上に）' : '下', adj: true })}
    ${mi('hints', 'チュートリアルのヒント', { val: S.hints ? '表示' : '非表示', adj: true })}
    ${mi('retro', 'レトロ表示（走査線）', { val: S.retro ? 'オン' : 'オフ', adj: true, sub: '任意。標準の高精細表示は変わりません' })}
    ${mi('back2', '戻る')}
  </div><p class="note">決定ボタン（Enter・${PAD_GLYPH[input.padStyle].jump}・タップ）でミュートの切り替え。</p></div>`, [], { onBack });
  handlers.back2 = onBack;
}
handlers.tsize = (el, dx) => { const L = [0.8, 0.9, 1, 1.15, 1.3]; const i = L.indexOf(S.touchSize || 1); S.touchSize = L[Math.max(0, Math.min(L.length - 1, (i < 0 ? 2 : i) + (dx || 1)))] ; if (!dx && i === L.length - 1) S.touchSize = L[0]; save.write(); layout(true); const k = menu.i; settingsScreen(menu.onBack); focusMenu(k, true); };
handlers.tpos = () => { S.touchPos = S.touchPos === 'mid' ? 'low' : 'mid'; save.write(); layout(true); const k = menu.i; settingsScreen(menu.onBack); focusMenu(k, true); };
handlers.vol = (el, dx) => {
  const k = el.dataset.k; const mk = 'mute' + k[0].toUpperCase() + k.slice(1);
  const v = { ...audio.vol };
  if (!dx) v[mk] = !v[mk]; else { v[k] = Math.max(0, Math.min(1, Math.round((v[k] + dx * 0.1) * 10) / 10)); v[mk] = false; }
  audio.setVolume(v); S.volume = audio.vol; save.write();
  const i = menu.i; settingsScreen(menu.onBack); focusMenu(i, true);
};
handlers.quality = (el, dx) => {
  const ks = ['auto', 'standard', '4k', 'light']; S.quality = ks[(ks.indexOf(S.quality) + (dx || 1) + ks.length) % ks.length]; save.write(); autoTier = 0; R.lowFx = S.quality === 'light';
  layout(true); const i = menu.i; settingsScreen(menu.onBack); focusMenu(i, true);
};
handlers.camera = () => { S.camera = (S.camera || 'near') === 'near' ? 'far' : 'near'; save.write(); R.setZoom(S.camera); layout(true); const i = menu.i; settingsScreen(menu.onBack); focusMenu(i, true); };
handlers.hints = () => { S.hints = !S.hints; save.write(); const i = menu.i; settingsScreen(menu.onBack); focusMenu(i, true); };
handlers.retro = () => { S.retro = !S.retro; save.write(); document.body.classList.toggle('retro', S.retro); const i = menu.i; settingsScreen(menu.onBack); focusMenu(i, true); };

function helpScreen() {
  const g = PAD_GLYPH[input.padStyle];
  showScreen(`<div class="panel"><h2>操作方法</h2><p class="sub">ミッション: 赤いドア（書類マーク）の部屋で書類をすべて回収し、1 階の出口へ。敵を全滅させる必要はありません。</p>
    <div class="keys">
      <span><kbd>←</kbd><kbd>→</kbd> / <kbd>A</kbd><kbd>D</kbd></span><span>移動</span>
      <span><kbd>↑</kbd> / <kbd>W</kbd></span><span>ドアに入る・かごを呼ぶ・エスカレーター（上り口）／乗車中は上昇</span>
      <span><kbd>↓</kbd> / <kbd>S</kbd></span><span>しゃがむ・エスカレーター（下り口）／乗車中は下降</span>
      <span><kbd>Z</kbd></span><span>射撃（0.25 秒間隔・弾数無制限）</span>
      <span><kbd>X</kbd> / <kbd>Space</kbd></span><span>ジャンプ。跳んで敵に当たるとキック</span>
      <span><kbd>Esc</kbd></span><span>一時停止</span>
      <span>ゲームパッド</span><span>十字キー／左スティック: 移動・上下　${g.jump}: ジャンプ　${g.fire}: 射撃　${g.pause}: 一時停止　${g.back}: 戻る</span>
      <span>タッチ</span><span>左: 方向パッド　右: 射撃・ジャンプ・操作（↑）</span>
    </div>
    <p class="note">・敵はバイザーが光ってから撃ちます。高い弾はしゃがみ、低い弾はジャンプでよける。木箱などの遮蔽物は弾を止めます。<br>
    ・ジャンプ中に撃つと天井の照明を落とせます（下の敵を倒す・300 点）。消えた場所は暗く、敵に見つかりにくくなります。<br>
    ・かごの屋根に乗ったまま上昇すると挟まれます。屋根の上にいる敵は、かごを上げると倒せます（300 点）。<br>
    ・得点: 射撃 100／キック 200／照明・昇降機 300／書類 500／脱出 1000</p>
    <div class="menu" style="margin-top:12px">${mi('back', '戻る', { primary: true })}</div></div>`, [], { onBack: () => titleScreen() });
}
function creditsScreen() {
  showScreen(`<div class="panel"><h2>クレジット</h2>
    <div class="made" style="margin-top:6px"><b>${NOTICE}</b><small>${DISCLAIMER}</small></div>
    <p class="note">企画・プログラム・キャラクター・背景・作曲・効果音: Claude Code のクラウドセッションで制作（人間の専門家やゲーム会社の参加・監修はありません）。<br>
    描画: Canvas 2D（ベクター描画）。音: 自作のチップ音源風シンセサイザー（Web Audio）。外部の画像・音源ファイルは使っていません。<br>
    版: ${BUILD.commit || '開発版'} ${BUILD.built ? '・' + BUILD.built.slice(0, 10) : ''}</p>
    <div class="menu" style="margin-top:12px">${mi('back', '戻る', { primary: true })}</div></div>`, [], { onBack: () => titleScreen() });
}

// ---- ゲームの進行 ----
function startRun(stage, difficulty) {
  run = { difficulty, stage, score: 0, lives: DIFF[difficulty].lives };
  startStage();
}
function startStage() {
  run.stageStartScore = run.score;
  game = new Game({ stageIndex: run.stage, difficulty: run.difficulty, score: run.score, lives: run.lives });
  state = 'play'; playTime = 0;
  $('#screen').innerHTML = ''; menu = null;
  $('#hud').hidden = false; $('#minimap').hidden = false;
  R.cam = new Camera2D(); R.fx = []; R.popups = []; R.scarf = null;
  audio.stopAll(); audio.clearPaused(); audio.setIntensity(0);
  audio.setStage(run.stage, STAGE_SONG[run.stage]);
  const d = audio.playJingle('start') || 0;
  bgmAt = d ? d - 0.35 : 0.01; // ジングルがまだ描けていない時も、ステージの BGM は必ず始める
  toast(`${STAGES[run.stage].name}　書類 ${game.docTotal} 件を回収せよ`, 'info', 3.2);
  layout(true);
}
function retryStage() {
  run.score = run.stageStartScore; run.lives = DIFF[run.difficulty].lives;
  startStage();
}
function pause() {
  if (state !== 'play') return;
  state = 'pause';
  audio.pauseBgm(); audio.setHum(false); audio.stopJingle();
  input.releaseAll();
  pauseScreen();
}
function pauseScreen() {
  state = 'pause';
  showScreen(`<div class="panel"><h2>一時停止</h2><p class="sub">${STAGES[run.stage].name}・${DIFF[run.difficulty].label}・書類 ${game.docsGot}/${game.docTotal}${game.remainingDocFloors().length ? `（残り: ${game.remainingDocFloors().map((f) => f + 'F').join('・')}）` : ''}</p>
    <div class="menu">${mi('resume', '再開', { primary: true })}${mi('settings', '設定')}${mi('help2', '操作方法')}${mi('retry', 'リトライ', { sub: 'このステージを最初から（残機は初期値に戻る）' })}${mi('quit', 'タイトルへ戻る')}</div></div>`, [], { onBack: resume });
}
function resume() {
  state = 'play'; $('#screen').innerHTML = ''; menu = null;
  input.releaseAll();
  if (playTime >= bgmAt) audio.resumeBgm(); else audio.clearPaused();
  layout(true);
}
handlers.resume = resume;
handlers.retry = () => retryStage();
handlers.quit = () => { audio.stopAll(); game = null; titleScreen(); };
handlers.help2 = () => { helpScreen(); menu.onBack = pauseScreen; document.querySelector('[data-act="back"]').dataset.act = 'backPause'; };
handlers.backPause = () => pauseScreen();

function resultScreen() {
  state = 'result';
  run.score = game.score; run.lives = game.lives;
  save.markCleared(run.stage);
  const hi = save.submitScore(run.score);
  const last = run.stage >= STAGES.length - 1;
  if (last) { audio.playJingle('allclear'); }
  const mins = Math.floor(playTime / 60), secs = Math.floor(playTime % 60);
  showScreen(`<div class="panel"><canvas class="victory" data-cast="kite" data-pose="victory" aria-label="書類を掲げる KITE"></canvas><h2>${last ? '全ステージ達成！' : 'ステージクリア'}</h2><p class="sub">${STAGES[run.stage].name}から脱出しました${last ? '。すべての書類が本部に届きました。' : ''}</p>
    <div class="big">${run.score.toLocaleString()}</div>
    <table class="tbl"><tr><td>書類</td><td>${game.docsGot} / ${game.docTotal}</td></tr><tr><td>撃破</td><td>${game.kills}</td></tr><tr><td>最大連続撃破</td><td>${game.maxCombo || 0}</td></tr><tr><td>時間</td><td>${mins}:${String(secs).padStart(2, '0')}</td></tr><tr><td>残機</td><td>${game.lives}</td></tr><tr><td>ハイスコア</td><td>${hi ? '更新！ ' : ''}${save.data.hi.toLocaleString()}</td></tr></table>
    <div class="menu" style="margin-top:14px">${last ? mi('quit', 'タイトルへ', { primary: true }) : mi('next', '次のステージへ', { primary: true, sub: STAGES[run.stage + 1].name })}${last ? '' : mi('quit', 'タイトルへ')}</div></div>`, [], { onBack: null });
}
handlers.next = () => { run.stage++; startStage(); };
function gameoverScreen() {
  state = 'gameover';
  const hi = save.submitScore(game.score);
  showScreen(`<div class="panel"><canvas class="victory" data-cast="kite" data-pose="defeat" aria-label="膝をつく KITE"></canvas><h2>ゲームオーバー</h2><p class="sub">${STAGES[run.stage].name}・書類 ${game.docsGot}/${game.docTotal}</p>
    <div class="big">${game.score.toLocaleString()}</div><p class="note">${hi ? 'ハイスコア更新！' : `ハイスコア ${save.data.hi.toLocaleString()}`}</p>
    <div class="menu" style="margin-top:10px">${mi('retry', 'リトライ', { primary: true, sub: 'このステージを最初から' })}${mi('quit', 'タイトルへ戻る')}</div></div>`, [], { onBack: null });
}

// ---- HUD ----
const hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function setHtml(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).innerHTML = v; } }
function toast(msg, kind = '', sec = 2.4) { const t = $('#toast'); t.textContent = msg; t.className = kind; t.hidden = false; toastT = sec; }
function updateHud(dt) {
  if (!game) return;
  setText('#h-score', game.score.toLocaleString());
  setText('#h-hi', Math.max(save.data.hi, game.score).toLocaleString());
  setText('#h-docs', `${game.docsGot}/${game.docTotal}`);
  setText('#h-floor', `${game.playerFloor}F`);
  { const left = game.remainingDocFloors(); const maxChips = innerWidth < 400 ? 1 : innerWidth < 500 ? 2 : innerWidth < 900 ? 4 : 6; // 入りきらない分は「+N」にまとめる（札が途中で切れない）
    setHtml('#h-left', left.slice(0, maxChips).map((f) => `<span>${f}F</span>`).join('') + (left.length > maxChips ? `<span class="more">+${left.length - maxChips}</span>` : '')); }
  { // 連続撃破：画面左上に回数・次の撃破のボーナス・途切れるまでの残り時間
    const on = game.combo >= 1 && game.comboT > 0 && state === 'play';
    if (hudCache.comboOn !== on) { hudCache.comboOn = on; $('#combo').hidden = !on; }
    if (on) {
      setHtml('#combo', `<b>${game.combo}</b><span>COMBO</span><small>次 +${Math.min(350, game.combo * 50)}</small><i style="transform:scaleX(${Math.max(0, game.comboT / COMBO_WINDOW).toFixed(3)})"></i>`);
      $('#combo').classList.toggle('hot', game.comboT < 1);
    }
  }
  setHtml('#h-lives', '<i></i>'.repeat(Math.max(0, game.lives - (game.phase === 'dead' ? 1 : 0))));
  const hint = S.hints && game.hint && state === 'play' ? deviceText(game.hint) : '';
  if (hudCache.hint !== hint) { hudCache.hint = hint; $('#hint').textContent = hint; $('#hint').hidden = !hint; }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('#toast').hidden = true; }
  const touch = touchUi() && state === 'play';
  $('#touch').hidden = !touch;
  $('#hint').style.bottom = touch ? (innerWidth > innerHeight ? '14px' : `${portraitCtrlH(innerHeight) + 8}px`) : '';
  const ctx = game.player.ctx;
  setText('#t-ctx', !ctx ? '↑' : { door: '書類', escUp: '上へ', call: '呼ぶ', car: '上昇', escDown: '↑' }[ctx.kind] || '↑');
  drawMinimap();
}
function drawMinimap() {
  // 縦は階、横はビルの左右。昇降路（縦線とかご）・エスカレーター（斜線）・区画（左の色帯）・書類の階（赤）・出口（緑）・自分（橙）
  const mm = $('#minimap'); const big = mm.classList.contains('big');
  if (big && performance.now() > mmBigUntil) mm.classList.remove('big');
  const cw = big ? 192 : 96, ch = big ? 600 : 300; if (mm.width !== cw) { mm.width = cw; mm.height = ch; }
  const c = mm.getContext('2d');
  const st = game.stage; const n = st.floors;
  const w = mm.width, h = mm.height;
  c.clearRect(0, 0, w, h);
  c.fillStyle = 'rgba(8,12,22,.85)'; c.fillRect(0, 0, w, h);
  const fh = (h - 8) / n, L = 12, Rr = w - 4, sx = (x) => L + (x / W) * (Rr - L);
  const fy = (f) => h - 4 - f * fh; // f 階の上端
  const ZC = { dark: '#e0414f', cover: '#b8a640', guard: '#3d6bd6', plain: 'rgba(255,255,255,.18)' };
  for (const z of st.zones || []) { c.fillStyle = ZC[z.kind] || ZC.plain; c.fillRect(3, fy(z.hi), 4, (z.hi - z.lo + 1) * fh - 1); }
  const docs = new Set(game.remainingDocFloors());
  for (let f = 1; f <= n; f++) {
    c.fillStyle = docs.has(f) ? 'rgba(224,65,79,.85)' : 'rgba(255,255,255,.07)';
    c.fillRect(L, fy(f) + 1, Rr - L, Math.max(1, fh - 2));
  }
  c.strokeStyle = 'rgba(127,224,255,.55)'; c.lineWidth = 2;
  for (const e of st.escalators) { c.beginPath(); c.moveTo(sx(e.xBot), fy(e.upper - 1) + fh * 0.8); c.lineTo(sx(e.xTop), fy(e.upper) + fh * 0.8); c.stroke(); }
  for (const car of game.cars) {
    const x = sx(car.x);
    c.fillStyle = car.auto ? 'rgba(255,211,107,.45)' : 'rgba(233,238,247,.4)';
    c.fillRect(x - 1, fy(car.hi), 2, (car.hi - car.lo + 1) * fh);
    c.fillStyle = car.auto ? '#ffd36b' : '#e9eef7';
    c.fillRect(x - 3, fy(car.y / 3 + 1) + 1, 6, Math.max(2, fh - 2));
  }
  c.fillStyle = '#36f08a'; c.fillRect(sx(st.exit.x) - 4, fy(1) + 1, 8, fh - 1);
  const p = game.player;
  c.fillStyle = '#ff9b3a'; c.strokeStyle = '#000'; c.lineWidth = 1;
  // 自分の印は階の高さに合わせる（階が少ない訓練棟でも大きくなりすぎない）
  c.beginPath(); c.arc(sx(p.x), fy(p.y / 3 + 1) + fh / 2, Math.min(6, Math.max(3.5, fh * 0.45)), 0, 7); c.fill(); c.stroke();
  // 警備隊長（生きている間だけ、赤いひし形）
  const b = game.boss;
  if (b && b.alive) { const bx = sx(b.x), by = fy(b.y / 3 + 1) + fh / 2, r = Math.min(6, Math.max(3.5, fh * 0.45)); c.fillStyle = (performance.now() % 600) < 300 ? '#ff4a3a' : '#ffd36b'; c.beginPath(); c.moveTo(bx, by - r); c.lineTo(bx + r, by); c.lineTo(bx, by + r); c.lineTo(bx - r, by); c.closePath(); c.fill(); c.stroke(); }
  if (big) { // 大きいときは 5 階ごとに階の数字と、書類の残る階の数字
    c.font = '700 15px system-ui, sans-serif'; c.textAlign = 'right'; c.textBaseline = 'middle';
    for (let f = 1; f <= n; f++) if (f % 5 === 0 || f === 1 || docs.has(f)) { c.fillStyle = docs.has(f) ? '#fff' : 'rgba(255,255,255,.55)'; c.fillText(String(f), Rr - 2, fy(f) + fh / 2); }
    c.textAlign = 'left';
  }
  mm.style.height = big ? Math.min(innerHeight * 0.72, 560) + 'px' : Math.min(innerHeight * 0.35, 220) + 'px';
}
// ミニマップを押す（タップ・クリック）と大きく表示（もう一度押すか 5 秒で戻る）
let mmBigUntil = 0;
$('#minimap').addEventListener('pointerdown', (ev) => { ev.preventDefault(); ev.stopPropagation(); const mm = $('#minimap'); const on = !mm.classList.contains('big'); mm.classList.toggle('big', on); mmBigUntil = on ? performance.now() + 5000 : 0; if (game && state === 'play') drawMinimap(); });

// ---- 入出力のつなぎ ----
input.onPadChange = (on) => { toast(on ? 'ゲームパッドが接続されました' : 'ゲームパッドが切断されました（一時停止）', 'info', 2.2); if (!on) pause(); };
input.onDevice = () => layout(true);
$('#btn-pause').addEventListener('click', () => pause());
addEventListener('blur', () => pause());
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); audio.suspend(); } else if (audioStarted) audio.resume(); });

// ---- ループ ----
let slowMo = 0; let hitStop = 0; // 撃破の瞬間だけ時間を止める（連続撃破ほど長い）
let last = performance.now(), fpsAcc = 0, fpsN = 0, fps = 0, frameMs = 0;
const frameLog = new Float32Array(600); let frameLogI = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = Math.min(1, Math.max(0, (now - last) / 1000)); // 実際に経った時間（重さの判定用。1 秒まで）
  const dt = Math.min(0.1, rawDt);
  last = now;
  const t0 = performance.now();
  const inp = input.poll();
  if (state === 'play' && game) {
    if (inp.edge.pause) pause();
    else {
      // ヒットストップ中はほぼ止める（0.05 倍）。描画と粒子はそのまま動く
      // 照明・かごで倒したときはスロー（0.25 倍）を少し長めに
      const sdt = hitStop > 0 ? dt * 0.05 : slowMo > 0 ? dt * 0.25 : dt; hitStop = Math.max(0, hitStop - dt); slowMo = Math.max(0, slowMo - dt);
      game.step(sdt, inp.held);
      playTime += sdt;
      if (bgmAt && playTime >= bgmAt && game.phase === 'play') { audio.playBgm('stage'); bgmAt = 0; }
      const evs = game.drainEvents();
      R.onEvents(game, evs);
      playGameEvents(audio, game, evs, { panOf: (x) => (x - game.player.x) / W * 0.8 });
      for (const ev of evs) {
        if (ev.type === 'kill' && (ev.how === 'light' || ev.how === 'car')) slowMo = Math.max(slowMo, 0.55);
        if (ev.type === 'kill') hitStop = Math.max(hitStop, 0.05 + Math.min(0.05, ((ev.combo || 1) - 1) * 0.015));
        if (ev.type === 'zone' && ev.kind === 'plain') { const ar = areaOf(game.stage.theme, ev.lo); if (ar) toast(`${ev.lo}〜${ev.hi}F ${ar.name}`, 'info', 3); }
        else if (ev.type === 'zone') { const ar = areaOf(game.stage.theme, ev.lo); toast(`${ev.lo}〜${ev.hi}F ${ar ? ar.name + '／' : ''}${ev.name}：${ev.hint}`, 'info', 4); }
        if (ev.type === 'needDocs') toast(`書類があと ${ev.left} 件：${ev.floors.map((f) => f + 'F').join('・')}`, '', 2.6);
        if (ev.type === 'doc' && ev.got === ev.total) toast('書類をすべて回収！ 1 階の出口へ', 'info', 3);
        if (ev.type === 'boss') toast(`警報！ 警備隊長が出口に。弾 ${ev.hp} 発か照明・キックで倒せ（高い弾と低い弾を交互に撃つ）。出口の階の周りは増援が早い`, 'info', 5);
        if (ev.type === 'boss' && game.boss && game.boss.tactic === 'lure') toast('隊長は照明の真下を避けて構え、2 発撃つと照明の下で弾を込める。その瞬間を狙え', '', 4);
        if (ev.type === 'boss' && game.boss && game.boss.tactic === 'cover') toast('隊長は防弾板を置いて陰から陰へ移る。立ち上がって構えた瞬間を撃て', '', 4);
        if (ev.type === 'needBoss') toast('警備隊長を倒さないと出口は開かない', '', 2.4);
        if (ev.type === 'bossDown') toast('警備隊長を倒した！ 出口へ', 'info', 2.6);
        if (ev.type === 'bossDown') slowMo = Math.max(slowMo, 0.7);
        if (ev.type === 'nearMiss') slowMo = Math.max(slowMo, 0.12);
      }
      if (game.phase === 'clear' && game.phaseT > 2.4) resultScreen();
      if (game.phase === 'gameover' && game.phaseT > 2.6) gameoverScreen();
    }
  } else {
    menuInput(inp.edge);
    if (state === 'title' && demo) {
      demo.step(dt, demoBot.input()); demo.drainEvents();
      if (demo.phase === 'clear' || demo.time > 150) startDemo();
    }
  }
  const g = state === 'title' || !game ? demo : game;
  R.noPrompts = g === demo;
  R.steps.length = 0;
  if (g) R.draw(g, now / 1000, state === 'play' ? dt : (state === 'title' ? dt : 0));
  if (state === 'play' && game) for (const st of R.steps) { const dy = Math.abs(st.y - game.player.y); if (dy < 0.6 && (st.player || Math.abs(st.x - game.player.x) < 7)) audio.step(st.gain, st.player ? 0 : (st.x - game.player.x) / 10, st.surf, st.who); }
  if (state !== 'play' && Math.floor(now / 33) !== animatePortraits.last) { animatePortraits.last = Math.floor(now / 33); animatePortraits(now / 1000); }
  if (state === 'play' || state === 'pause') updateHud(dt);
  frameMs = performance.now() - t0;
  frameLog[frameLogI++ % frameLog.length] = frameMs; // 計測用（tools/e2e/frame-time.cjs）
  watchPerf(rawDt, frameMs); // 重い端末（数 fps）でも実時間 2.5 秒で 1 段下げる
  fpsAcc += dt; fpsN++;
  if (fpsAcc >= 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; if (DEBUG) debugInfo(); }
}
function debugInfo() {
  const d = $('#debug'); d.hidden = false;
  const [bw, bh] = R.bufferSize;
  const g = game || demo;
  d.textContent = `fps ${fps.toFixed(1)}  frame ${frameMs.toFixed(2)}ms\nbuffer ${bw}x${bh}  css ${innerWidth}x${innerHeight}  dpr ${devicePixelRatio}\nstate ${state}  phase ${g && g.phase}  enemies ${g ? g.enemies.length : 0}\naudio ${audio.ctx ? audio.ctx.state : 'off'} render ${audio.renderMs.toFixed(0)}ms  device ${input.device}`;
}
if (DEBUG) {
  addEventListener('keydown', (e) => {
    if (!game) return;
    if (e.code === 'KeyI') { game.opts.invincible = !game.opts.invincible; toast('（デバッグ）無敵 ' + (game.opts.invincible ? 'オン' : 'オフ'), 'info'); }
    if (e.code === 'KeyC') { for (const d of game.doors) if (d.kind === 'doc' && !d.collected) { d.collected = true; game.docsGot++; } toast('（デバッグ）書類をすべて回収済みにしました', 'info'); }
  });
}
window.__ns = { frameStats() { const n = Math.min(frameLogI, frameLog.length); const a = Array.from(frameLog.slice(0, n)).sort((x, y) => x - y); const q = (k) => a[Math.min(n - 1, Math.floor(n * k))] || 0; return { n, p50: q(0.5), p95: q(0.95), max: a[n - 1] || 0 }; }, resetFrames() { frameLogI = 0; }, get autoTier() { return autoTier; }, get game() { return game; }, get demo() { return demo; }, get state() { return state; }, audio, R, save, input, startRun, pause, resume };

layout(true);
titleScreen();
$('#loading').hidden = true;
requestAnimationFrame(frame);
