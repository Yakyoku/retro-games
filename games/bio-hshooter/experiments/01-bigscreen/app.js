// VOIDBLOOM 大画面版（50 インチ 4K 向け）
// ・描画は盤面 16:9 をネイティブ解像度で（devicePixelRatio をそのまま。重いときだけ自動で下げる）
// ・ロジックは 60Hz 固定、描画は表示の更新間隔（120Hz なども）で補間
import * as THREE from 'three';
import { hapticFor } from '../../shared/haptics.js';
import { TapLatch } from '../../shared/tap-latch.js';
import { createCam, camStep } from '../../shared/camera.js';
const tapLatch = new TapLatch();
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { createGame, step, DT, FIELD_W, FIELD_H, continueGame, nextLoop, startStage, killEnemy } from '../../shared/game-core.js';
import { STAGES } from '../../shared/stages.js';
import { BOSS } from '../../shared/bosses.js';
import { World } from '../../shared/render/world.js';
import { Input } from '../../shared/input.js';
import { TouchControls, isTouchDevice } from '../../shared/touch.js';
import { installNoZoom } from '../../shared/no-zoom.js';
const TOUCH = isTouchDevice();
// 自走 90: 指で遊ぶ端末では開始前の案内を「タップ」に（クリック・キー・F キーの説明は出さない）
if (TOUCH) { const b = document.querySelector('#boot .blink'), sm = document.querySelector('#boot .small'); if (b) b.textContent = '画面をタップして開始'; if (sm) sm.textContent = '音が鳴ります。横向きでお遊びください'; }
import { GameAudio } from '../../shared/audio/audio.js';
import { ENDING_TEXT } from '../../shared/story.js';
import { makeFrameClock } from '../../shared/frame-clock.js';
import { makeAutoScale } from '../../shared/auto-scale.js';
const frameClock = makeFrameClock();
let flashV = 0; const cam = createCam(); try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) cam.scale = 0.4; } catch (e) {} // 動きを減らす設定の端末では揺れを 4 割に

const Q = new URLSearchParams(location.search);
const DEBUG = Q.has('debug');
const $ = (id) => document.getElementById(id);
const LS = { get(k, d) { try { const v = localStorage.getItem('voidbloom:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('voidbloom:' + k, JSON.stringify(v)); } catch {} } };
const opts = Object.assign({ master: 8, music: 8, sfx: 9, scale: 'auto', bloom: true, fps: false }, LS.get('opts', {}));

// ---------------------------------------------------------------- 描画の準備
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.info.autoReset = false;
const scene = new THREE.Scene();
scene.fog = null;
const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.5, 4000);
const CAM_Z = (FIELD_H / 2) / Math.tan(THREE.MathUtils.degToRad(15));
camera.position.set(FIELD_W / 2, FIELD_H / 2, CAM_Z);
const world = new World(renderer, { vr: false, lite: Q.has('lite') || TOUCH }); // スマートフォンは粒子などを控えめに
scene.add(world.root);
scene.fog = world.fog; // 奥ほど毒の色の闇に沈む

let composer, bloomPass, rt, gradePass;
// 自動露出（自走 47）: 0.5 秒ごとに描き上がった画面を 192×108 に縮めて（32×18 だと間引きで小さな光を取りこぼし、平均が 1/3 ほどに出た）平均の明るさを測り、暗すぎる場面だけ露出を上げる（最大 1.35 倍・約 1.5 秒で追う）。
// ボス戦の暗転（意図した暗さ）と大爆発の閃光の間は上げない。描画と同じフレームの中で読むので preserveDrawingBuffer は要らない
const autoExp = {
  k: 1, mean: -1, t: 0, want: 1, cv: null, cx: null,
  measure(dt) {
    this.k += (this.want - this.k) * (1 - Math.exp(-dt / 1.5));
    if ((this.t += dt) < 0.5) return; this.t = 0;
    try {
      if (!this.cv) { this.cv = document.createElement('canvas'); this.cv.width = 192; this.cv.height = 108; this.cx = this.cv.getContext('2d', { willReadFrequently: true }); }
      this.cx.drawImage(renderer.domElement, 0, 0, 192, 108);
      const d = this.cx.getImageData(0, 0, 192, 108).data; let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      const cur = sum / (d.length / 4) / 255; this.mean = cur / this.k; // 露出を掛ける前の明るさに直す
      const boss = game && game.boss && !game.boss.dying, TARGET = 0.03; // 測った平均（露出前）で第 2・3 面が約 0.03、第 1・4 面が 0.014〜0.019
      this.want = boss || flashV > 0.05 || !game || $('hud').hidden ? 1 : Math.max(1, Math.min(1.35, Math.pow(TARGET / Math.max(0.02, this.mean), 0.6)));
    } catch (err) { this.want = 1; this.err = String(err); }
  },
};
let scale = opts.scale === 'auto' ? 1 : +opts.scale, baseDpr = window.devicePixelRatio || 1;
function setupComposer() {
  const w = canvas.clientWidth, h = canvas.clientHeight, pr = Math.min(baseDpr * scale, 2.5);
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
  rt && rt.dispose();
  rt = new THREE.WebGLRenderTarget(Math.round(w * pr), Math.round(h * pr), { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(pr); composer.setSize(w, h);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.8, 0.55, 0.8); // 暗い場面で毒の光だけがにじむ
  bloomPass.enabled = opts.bloom;
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
  // 仕上げ: 周辺を暗く落とし（周辺減光）、黒をつぶし、明るい毒の色だけ彩度を残す。うっすら粒子（フィルムの粒）と、画面の端の色ずれ
  gradePass = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: 0.62 }, uGrain: { value: 0.035 }, uCA: { value: 0.0035 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uVig, uGrain, uCA; varying vec2 vUv;
      void main(){ vec2 c = vUv - 0.5; float r = dot(c, c);
        vec2 off = c * uCA * r * 4.0;
        vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
        float l = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 g = mix(vec3(l), col, 0.78 + 0.35 * smoothstep(0.25, 0.85, l));
        g = max(g - 0.012, 0.0) * 1.03; g = pow(g, vec3(1.1));
        g *= 1.0 - uVig * smoothstep(0.08, 0.62, r * 1.7) * (1.0 - 0.75 * smoothstep(0.3, 0.85, l)); // 自走 118: 明るい物（弾・光）は周辺減光をほぼ受けない。盤面の右の角で敵弾が背景との差 26〜36（中央は約 80）まで沈んでいた
        float n = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 917.0, vec2(12.9898, 78.233))) * 43758.5453);
        g += (n - 0.5) * uGrain * (0.4 + 0.6 * (1.0 - l));
        gl_FragColor = vec4(g, 1.0); }`,
  });
  composer.addPass(gradePass);
  world.setViewportHeight(h * pr, pr);
}
function resize() {
  const u = Math.min(innerHeight / 100, innerWidth / 177.7778);
  $('stage').style.setProperty('--u', u + 'px');
  document.documentElement.style.setProperty('--u', u + 'px');
  fitStname(); // 文字の大きさが変わるので面の名前の収まりを測り直す
  document.body.classList.toggle('need-rotate', matchMedia('(pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) < 600 && innerHeight > innerWidth); // 回して意味があるのは画面の短い辺が 600px 未満の端末（スマートフォン）だけ。iPad の画面分割で縦長になっても回す必要はない
  { const bandV = (innerHeight - u * 100) / 2; document.body.classList.toggle('tall', bandV >= Math.max(130, u * 36) + 60); } // 縦長の窓（iPad の縦向き・画面分割）で盤面の上下が大きく空くときは、操作ボタンを盤面の外（下の帯）へ
  { const band = (innerWidth - u * 177.7778) / 2, wide = band >= u * 22; document.body.classList.toggle('wide', wide); document.documentElement.style.setProperty('--band', (wide ? band : 0) + 'px'); } // 16:9 より横長（21:9 など）で左右の黒帯が広いときは、得点・残機・装備を黒帯へ寄せて盤面を空ける
  baseDpr = Math.min(window.devicePixelRatio || 1, TOUCH ? 2 : 4); // スマートフォンは描画倍率を 2 までに
  setupComposer();
}
// 画面の大きさが変わったら（iPad のツールバー・回転・分割表示も含めて）盤面を合わせ直す。拡大ジェスチャーは止める
const layout = installNoZoom(resize); // 最初の 1 回もここで呼ばれる

// ---------------------------------------------------------------- 状態
const touch = new TouchControls(document.body); // 画面全体に置く（横長のスマホでは盤面の左右の黒帯にボタンが来る）
const input = new Input(touch);
const audio = new GameAudio();
audio.setVolume({ master: opts.master / 10, music: opts.music / 10, sfx: opts.sfx / 10 });
let hi = LS.get('hi', 50000);
let stopT = 0, screen = 'boot', game = null, demo = null, acc = 0, menuIdx = 0, contT = 0, endingT = 0, bannerT = 0;
function newDemo() { const d = createGame({ stage: Math.floor(Math.random() * STAGES.length), seed: Date.now() & 0xffff }); d.spawnIdx = d.stage.spawns.length; d.player.alive = false; d.player.x = -50; d.scrollSpeed *= 1.4; d.events.length = 0; return d; }
demo = newDemo();

function show(id, on) { $(id).hidden = !on; }
function setScreen(s) {
  screen = s;
  for (const id of ['boot', 'title', 'pause', 'cont', 'ending']) show(id, id === s);
  show('hud', s === 'play' || s === 'pause' || s === 'cont');
  if (s !== 'play' && s !== 'pause' && s !== 'cont') { show('banner', false); bannerT = 0; } // タイトル・エンディングへ戻ったら面の名前の札を残さない（タイトルに STAGE 1 が重なっていた）
  $('banner').style.visibility = s === 'pause' ? 'hidden' : ''; // 一時停止中は面の名前を隠す（PAUSE と重なっていた）
  if (s === 'title') { buildMenu(); audio.music('title'); $('hi2').textContent = String(hi).padStart(8, '0'); }
}

// ---------------------------------------------------------------- メニュー
let menuMode = 'main', practice = 0;
const SCALES = ['auto', '1', '0.85', '0.7', '0.5'];
function menuItems() {
  if (menuMode === 'main') return [
    { t: 'GAME START', go: () => startGame(0) },
    { t: 'PRACTICE', v: `STAGE ${practice + 1}  ${STAGES[practice].name}`, go: () => startGame(practice), lr: (d) => { practice = (practice + d + STAGES.length) % STAGES.length; } },
    { t: 'OPTIONS', go: () => { menuMode = 'opt'; menuIdx = 0; } },
    { t: 'SOUND TEST', go: () => { location.href = '../../sound-test.html'; } },
    { t: 'GALLERY', go: () => { location.href = '../../gallery.html'; } },
    { t: 'EXIT', go: () => { location.href = '../../'; } },
  ];
  const vol = (k, label) => ({ t: label, v: '■'.repeat(opts[k]) + '□'.repeat(10 - opts[k]), lr: (d) => { opts[k] = Math.max(0, Math.min(10, opts[k] + d)); applyOpts(); } });
  return [
    vol('master', 'MASTER'), vol('music', 'MUSIC'), vol('sfx', 'SE'),
    { t: 'RENDER SCALE', v: opts.scale === 'auto' ? 'AUTO（重いと自動で下げる）' : Math.round(+opts.scale * 100) + '%', lr: (d) => { opts.scale = SCALES[(SCALES.indexOf(opts.scale) + d + SCALES.length) % SCALES.length]; scale = opts.scale === 'auto' ? 1 : +opts.scale; if (opts.scale === 'auto') Object.assign(autoSc, makeAutoScale(1)); /* AUTO に戻したら最初から */ applyOpts(); setupComposer(); } },
    { t: 'BLOOM', v: opts.bloom ? 'ON' : 'OFF', lr: () => { opts.bloom = !opts.bloom; bloomPass.enabled = opts.bloom; applyOpts(); } },
    { t: 'FPS', v: opts.fps ? 'ON' : 'OFF', lr: () => { opts.fps = !opts.fps; applyOpts(); } },
    { t: 'BACK', go: () => { menuMode = 'main'; menuIdx = 2; } },
  ];
}
function applyOpts() { LS.set('opts', opts); audio.setVolume({ master: opts.master / 10, music: opts.music / 10, sfx: opts.sfx / 10 }); buildMenu(); }
function buildMenu() {
  const ul = $('menu'); ul.innerHTML = '';
  menuItems().forEach((it, k) => {
    const li = document.createElement('li'); li.className = k === menuIdx ? 'on' : '';
    li.innerHTML = it.t + (it.v ? `<span class="val">${it.lr ? '◀ ' : ''}${it.v}${it.lr ? ' ▶' : ''}</span>` : '');
    // 左右で値を変える項目は、値の左半分を押すと戻す・右半分で進める（指でもマウスでも）
    li.onclick = (ev) => { menuIdx = k; const r = li.getBoundingClientRect(); if (it.lr && !(it.go && ev.clientX < r.left + r.width * 0.45)) it.lr(ev.clientX < r.left + r.width * 0.72 ? -1 : 1); else if (it.go) it.go(); audio.sfx('select'); buildMenu(); };
    li.onmouseenter = () => { if (menuIdx !== k) { menuIdx = k; buildMenu(); } };
    ul.appendChild(li);
  });
  $('help').textContent = (TOUCH && input.lastDevice !== 'key' && input.lastDevice !== 'pad') ? '左半分をなぞって移動 ／ 右の「撃つ」（長押しで溜め）・SEED・連射 ／ 右上 Ⅱ で一時停止 ／ メニューは指で選ぶ'
    : input.lastDevice === 'pad'
    ? '左スティック 移動 ／ A 撃つ（長押しで溜め） ／ B・LB・RB SEED 切り離し・呼び戻し ／ X・RT 連射 ／ START 一時停止'
    : '矢印・WASD 移動 ／ Z 撃つ（長押しで溜め） ／ X SEED 切り離し・呼び戻し ／ C 連射 ／ Esc 一時停止 ／ F フルスクリーン';
}
function menuNav(inp, items, rebuild) {
  if (inp.pressed.up) { menuIdx = (menuIdx - 1 + items.length) % items.length; audio.sfx('select'); rebuild(); }
  if (inp.pressed.down) { menuIdx = (menuIdx + 1) % items.length; audio.sfx('select'); rebuild(); }
  const it = items[menuIdx];
  if (it && it.lr && (inp.pressed.left || inp.pressed.right)) { it.lr(inp.pressed.left ? -1 : 1); audio.sfx('select'); rebuild(); }
  if (it && (inp.pressed.fire || inp.pressed.start) && it.go) { audio.sfx('start'); it.go(); rebuild(); }
}
const pauseItems = () => [
  { t: 'RESUME', go: () => setScreen('play') },
  { t: 'RESTART STAGE', go: () => { startStage(game, game.stageIndex, 0, false); onEvents(game); setScreen('play'); } },
  { t: 'TITLE', go: () => { game = null; setScreen('title'); } },
];
// 一時停止中の操作一覧（いま使っている機器に合わせて切り替え）
const CTRL = {
  key: [['矢印・WASD', '移動'], ['Z', '撃つ ／ 長押しで溜め撃ち'], ['C', '押しっぱなしで連射'], ['X', 'SEED 切り離し・呼び戻し'], ['Esc', '一時停止'], ['F', 'フルスクリーン']],
  pad: [['左スティック', '移動'], ['A', '撃つ ／ 長押しで溜め撃ち'], ['X・RT', '押しっぱなしで連射'], ['B・LB・RB', 'SEED 切り離し・呼び戻し'], ['START', '一時停止']],
  touch: [['左半分をなぞる', '移動'], ['「撃つ」', '押すたびに 1 発 ／ 長押しで溜め撃ち'], ['「連射」', '押しっぱなしで連射'], ['「SEED」', '切り離し・呼び戻し'], ['右上の Ⅱ', '一時停止']],
};
function buildKeys() { const el = $('pkeys'); if (!el) return; el.innerHTML = CTRL[hints.dev()].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join(''); }
function buildPause() { buildKeys(); const ul = $('pmenu'); ul.innerHTML = ''; pauseItems().forEach((it, k) => { const li = document.createElement('li'); li.className = k === menuIdx ? 'on' : ''; li.textContent = it.t; li.onclick = () => { menuIdx = k; it.go(); }; ul.appendChild(li); }); }

function startGame(stage) {
  game = createGame({ stage, hi, seed: (Date.now() & 0xffffff) >>> 0, invincible: DEBUG && Q.has('inv') });
  acc = 0;
  setScreen('play');
  banner(`STAGE ${stage + 1}`, STAGES[stage].name, 2.2);
  hints.start();
}
// ---------- 操作のヒント（遊び始めの 3 回だけ。画面左上の小さな札に順に出す。盤面の中央を隠さない）
const hints = {
  step: -1, t: 0, podShown: false, on: false,
  dev() { return (TOUCH && input.lastDevice !== 'key' && input.lastDevice !== 'pad') ? 'touch' : input.lastDevice === 'pad' ? 'pad' : 'key'; },
  text(k) {
    const d = this.dev(), T = {
      fire: { key: '<b>Z</b> 撃つ ／ <b>長押し</b>で溜め撃ち（段階が上がると音と光の輪）', pad: '<b>A</b> 撃つ ／ <b>長押し</b>で溜め撃ち（段階が上がると音と光の輪）', touch: '<b>撃つ</b>ボタン ／ <b>長押し</b>で溜め撃ち（段階が上がると音と光の輪）' },
      rapid: { key: '<b>C</b> 押しっぱなしで連射', pad: '<b>X・RT</b> 押しっぱなしで連射', touch: '<b>連射</b>ボタンを押しっぱなし' },
      pod: { key: 'SEED を手に入れた ／ <b>X</b> で切り離し（独りで撃つ）・もう一度で呼び戻し', pad: 'SEED を手に入れた ／ <b>B・LB・RB</b> で切り離し・呼び戻し', touch: 'SEED を手に入れた ／ <b>SEED</b>ボタンで切り離し・呼び戻し' },
    };
    return T[k][d];
  },
  show(k, sec) { const el = $('hint'); el.innerHTML = this.text(k); el.hidden = false; el.classList.remove('out'); this.t = sec; this.cur = k; },
  start() { const n = LS.get('hintsSeen', 0); this.on = n < 3 && !DEBUG; LS.set('hintsSeen', n + 1); this.step = 0; this.t = 1.2; this.podShown = false; $('hint').hidden = true; },
  burst() { if (this.cur === 'fire') this.t = Math.min(this.t, 1.2); }, // 溜め撃ちができたら早めに次へ
  tick(dt, s) {
    if (!this.on || !s || s.mode !== 'play') return;
    if (s.pod && !this.podShown && this.step >= 2) { this.podShown = true; this.show('pod', 8); return; }
    if (this.t > 0) { this.t -= dt; if (this.t <= 0.6) $('hint').classList.add('out'); if (this.t > 0) return; }
    $('hint').hidden = true; this.cur = null;
    if (this.step === 0) { this.step = 1; this.show('fire', 9); }
    else if (this.step === 1) { this.step = 2; this.show('rapid', 6); }
  },
  hide() { $('hint').hidden = true; this.on = false; },
};
function banner(a, b, sec = 3) { const el = $('banner'); el.innerHTML = `${a}<svg viewBox="0 0 700 50" preserveAspectRatio="none"><path d="M10 40 C 180 40, 250 8, 350 8 S 520 40, 690 40" stroke="url(#swGrad)"/></svg><small>${b || ''}</small>`; el.hidden = false; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; bannerT = sec; }

// ---------------------------------------------------------------- 起動（音の許可を取る）
async function boot(e) {
  if (screen !== 'boot') return;
  if (e && e.pointerType === 'touch') { try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation.lock('landscape'); } catch {} }
  await audio.init();
  setScreen('title');
}
addEventListener('pointerdown', boot);
addEventListener('keydown', (e) => {
  if (e.code === 'KeyF') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }
  if (DEBUG && game) debugKey(e.code);
  boot();
});

// ---------------------------------------------------------------- ゲームのイベント
function onEvents(s) {
  const ev = s.events;
  audio.handle(ev);
  world.handle(ev);
  for (const e of ev) {
    { const h = hapticFor(e); if (h) input.rumble(h[0], h[1], h[2]); } // 手触り（自走 127）: ゲームパッドの振動（最後に使ったのがゲームパッドのときだけ）
    if (e.t === 'stage' && game) banner(`STAGE ${e.index + 1}`, e.name, 2.2);
    else if (e.t === 'approach') banner('', '奥から巨大な鼓動が近づいてくる', 2.8);
    else if (e.t === 'boss') { $('warnname').textContent = e.name; show('warn', true); setTimeout(() => show('warn', false), 2600); }
    else if (e.t === 'clear') banner('STAGE CLEAR', STAGES[e.index].ja + ' を浄化した', 5);
    else if (e.t === 'gameover') { contT = 10; setScreen('cont'); }
    else if (e.t === 'complete') { endingT = 0; $('roll').textContent = ENDING_TEXT(s); setScreen('ending'); }
    else if (e.t === 'extend') banner('EXTEND', '', 1.5);
    else if (e.t === 'sfx' && e.id === 'death' && touch.visible) touch.vibrate(120);
    else if (e.t === 'hitstop') stopT = Math.max(stopT, e.sec); // 大型の敵を倒した瞬間のごく短い停止
    else if (e.t === 'sfx' && e.id === 'burst') hints.burst();
  }
  ev.length = 0;
  if (s.score > hi) { hi = s.score; }
}

// ---------------------------------------------------------------- HUD
const fmt = (n) => String(Math.floor(n)).padStart(8, '0');
let hudCache = {};
// UI（自走 166）: 面の名前が HI（盤面の上の中央に固定）まで届くときは字間を詰め（.tight）、それでも入らなければ短い形、最後は CSS の text-overflow で …
function fitStname() {
  const el = $('stname'); if (!el || !el.dataset.full) return; const over = () => el.scrollWidth > el.clientWidth + 1;
  el.textContent = el.dataset.full; el.classList.remove('tight'); if (!over()) return;
  el.classList.add('tight'); if (over()) el.textContent = el.dataset.short; // 最後は「L2 · S4 …」の短い形
}
function hud(s) {
  const set = (id, v) => { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } };
  set('score', fmt(s.score)); set('hi', fmt(Math.max(hi, s.score)));
  const cn = s.chain >= 3 && s.tick - s.chainT <= 60 ? s.chain : 0; // 連鎖（3 以上・つながっている間だけ）。段が上がるたびに弾ませる
  if (hudCache.chain !== cn) { const el = $('chain'); if (cn) { el.textContent = '×' + cn; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); } el.classList.toggle('on', !!cn); el.classList.toggle('hot', cn >= 8); hudCache.chain = cn; }
  const sn = `${s.loop > 1 ? 'LOOP ' + s.loop + ' · ' : ''}STAGE ${s.stageIndex + 1} ${s.stage.name}`;
  if (hudCache.stname !== sn) { hudCache.stname = sn; const el = $('stname'); el.dataset.full = sn; el.dataset.short = `${s.loop > 1 ? 'L' + s.loop + ' · ' : ''}S${s.stageIndex + 1} ${s.stage.name}`; fitStname(); }
  const lv = `${s.lives}|${s.player.speedLv}`;
  if (hudCache.lives !== lv) { hudCache.lives = lv; $('lives').innerHTML = '<i></i>'.repeat(Math.min(8, s.lives)) + `<span class="spd">SPEED ${'▸'.repeat(s.player.speedLv + 1)}</span>`; }
  const ch = Math.round(s.player.charge * 100);
  if (hudCache.beam !== ch) { hudCache.beam = ch; $('beam').style.width = ch + '%'; $('beam').parentElement.classList.toggle('full', ch >= 100); }
  const pod = s.pod;
  const eq = (pod ? `SEED ${pod.level ? '<b style="background:' + ({ C: '#4fe3ff', M: '#ff4fb4', A: '#ffb347' })[pod.color] + '">' + ({ C: 'LANCE', M: 'RICOCHET', A: 'CRAWLER' })[pod.color] + ' ' + 'Ⅰ Ⅱ Ⅲ'.split(' ')[pod.level - 1] + '</b>' : '—'} ${pod.state === 'front' ? '前' : pod.state === 'back' ? '後' : '離'}` : 'SEED なし') + (s.bits.length ? `<span class="sep"> · </span>SPORELET ×${s.bits.length}` : '');
  if (hudCache.eq !== eq) { hudCache.eq = eq; $('equip').innerHTML = eq; }
  const b = s.boss;
  show('bossbar', !!b && !b.dying);
  if (b) { set('bossname', BOSS[b.type].name); $('bosshp').style.width = Math.max(0, (b.hp / b.maxHp) * 100) + '%'; }
}

// ---------------------------------------------------------------- デバッグ
function debugKey(code) {
  if (code === 'KeyI') game.opts.invincible = !game.opts.invincible;
  if (code === 'KeyN') startStage(game, (game.stageIndex + 1) % STAGES.length, 0, true);
  if (code === 'KeyB' && game.boss) killEnemy(game, game.boss);
  if (code === 'KeyG') { game.scrollX = game.stage.bossStop - 8; game.spawnIdx = game.stage.spawns.findIndex((x) => x.x >= game.stage.bossStop + 20); }
  if (code === 'KeyE') { for (const k of ['C', 'C', 'C', 'B', 'B', 'S']) game.items.push({ id: Math.random(), kind: k, x: game.player.x, y: game.player.y, px: game.player.x, py: game.player.y, t: 0 }); }
}

// ---------------------------------------------------------------- ループ
let last = performance.now(), fpsAcc = 0, fpsN = 0, fps = 60;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = frameClock(now); last = now;
  fpsAcc += dt; fpsN++;
  if (fpsAcc >= 1) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; autoScale(); }
  const inp = input.poll();
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) show('banner', false); }
  if (screen === 'play') hints.tick(dt, game); else if (screen === 'title') $('hint').hidden = true;

  let s = game || demo;
  if (screen === 'title') {
    if (menuMode === 'main' && inp.pressed.back) { /* なし */ }
    if (menuMode === 'opt' && inp.pressed.back) { menuMode = 'main'; menuIdx = 2; buildMenu(); }
    menuNav(inp, menuItems(), buildMenu);
  } else if (screen === 'play') {
    if (inp.pressed.pause) { setScreen('pause'); menuIdx = 0; buildPause(); audio.sfx('pause'); }
    else {
      if (stopT > 0) stopT -= dt; else acc += dt * (game.mode === 'bossdown' && game.timer < 50 ? 0.3 : 1); // ボス撃破の瞬間は 0.3 倍速（ゲームの中身は同じ、見せ方だけ）
      let n = 0;
      tapLatch.feed(inp); while (acc >= DT && n++ < 8) { step(game, tapLatch.forStep(inp)); acc -= DT; onEvents(game); } // 手触り（自走 124）: tick の進まないフレームの間の短い押下も撃つ
      if (acc > DT * 8) acc = 0;
    }
  } else if (screen === 'pause') {
    if (inp.pressed.pause) setScreen('play');
    else menuNav(inp, pauseItems(), buildPause);
  } else if (screen === 'cont') {
    contT -= dt; $('count').textContent = Math.max(0, Math.ceil(contT - 1));
    if (inp.pressed.fire || inp.pressed.start || inp.touchTap) { continueGame(game); onEvents(game); setScreen('play'); acc = 0; }
    else if (contT <= 1) { LS.set('hi', hi); game = null; setScreen('title'); }
    acc += dt; while (acc >= DT) { step(game || demo, {}); acc -= DT; if (game) onEvents(game); }
  } else if (screen === 'ending') {
    endingT += dt;
    acc += dt; while (acc >= DT) { step(game, {}); acc -= DT; game.events.length = 0; }
    if (endingT > 6 && (inp.pressed.fire || inp.pressed.start || inp.touchTap)) { LS.set('hi', hi); nextLoop(game); onEvents(game); setScreen('play'); }
    if (endingT > 40) { LS.set('hi', hi); game = null; setScreen('title'); }
  }
  if (!game) {
    s = demo; acc += screen === 'play' ? 0 : dt;
    while (acc >= DT) { step(demo, {}); acc -= DT; demo.events.length = 0; }
    if (demo.scrollX > demo.stage.bossStop - 2) demo = newDemo();
  }
  if (game && game.score >= hi) LS.set('hi', game.score);

  renderer.info.reset();
  const alpha = Math.max(0, Math.min(1, acc / DT));
  world.sync(s, alpha, dt);
  if (game && screen === 'play') for (const o of world.sfxOut) audio.sfx(o.id || o, o.tr || 0); // 描画側の出来事の音（スティルターの足音）
  // カメラ: わずかに自機の高さを追い、揺れを足す
  const py = s.player && s.player.alive ? s.player.y : FIELD_H / 2;
  const cv = camStep(cam, py, s.shake, dt); // 動き 16 番（自走 154）: shared/camera.js
  camera.position.set(cv.x, cv.y, CAM_Z);
  camera.lookAt(cv.lookX, cv.lookY, 0);
  // 大爆発の閃光: すぐ立ち上がり、白から黒へは指数で滑らかに戻る（以前は tick 数に比例して直線で落ち、最後にかくっと止まっていた）
  flashV = Math.max((s.flash || 0) / 20, flashV * Math.exp(-3.2 * dt));
  renderer.toneMappingExposure = (1.05 + flashV * 0.85) * autoExp.k;
  // ブルームの自動調整: 光の板（弾・光線・火花）が多い混んだ場面ほど、にじみを弱く・しきい値を高くして白飛びを防ぐ（減衰で滑らかに）
  if (bloomPass) {
    const load = Math.max(0, world.sprites.n + world.bulletSB.n - 160);
    const wantS = Math.max(0.42, 0.8 / (1 + load / 420)), wantT = 0.8 + Math.min(0.14, load / 2400);
    const kk = 1 - Math.exp(-4 * dt);
    bloomPass.strength += (wantS - bloomPass.strength) * kk; bloomPass.threshold += (wantT - bloomPass.threshold) * kk;
  }
  if (gradePass) gradePass.uniforms.uTime.value = performance.now() / 1000;
  if (opts.bloom) composer.render(); else { renderer.setRenderTarget(null); renderer.render(scene, camera); }
  autoExp.measure(dt);
  touch.update(screen === 'play', game ? game.player.charge : 0);
  document.body.classList.toggle('touching', touch.visible);
  if (game && (screen === 'play' || screen === 'pause' || screen === 'cont')) hud(game);
  if (DEBUG || opts.fps) {
    show('debug', true);
    const i = renderer.info.render;
    $('debug').textContent = `FPS ${fps.toFixed(0)}  scale ${(renderer.getPixelRatio()).toFixed(2)}  ${renderer.domElement.width}×${renderer.domElement.height}\ncalls ${i.calls} tris ${(i.triangles / 1000).toFixed(0)}k  profile ${world.q.name}  exp ${autoExp.k.toFixed(2)} (平均 ${autoExp.mean.toFixed(3)})` +
      (game ? `\nscroll ${game.scrollX.toFixed(1)} enemies ${game.enemies.length} bullets ${game.ebullets.length} shots ${game.shots.length}\n${game.opts.invincible ? 'INVINCIBLE ' : ''}[I]無敵 [N]次の面 [G]ボス前へ [B]ボス撃破 [E]装備` : '') + `\naudio ${audio.mode || '-'}  pad ${input.padName ? input.padName.slice(0, 40) : '-'}`;
  }
}
// 重いときだけ描画解像度を下げる（AUTO のとき）
const autoSc = makeAutoScale(); // 自走 193: 下げるだけでなく、軽くなれば戻す（shared/auto-scale.js）
function autoScale() {
  if (opts.scale !== 'auto') return;
  if (autoSc.tick(fps, performance.now() / 1000)) { scale = autoSc.scale; setupComposer(); }
}

setScreen('boot');
requestAnimationFrame(frame);
window.__vb = { get game() { return game; }, world, renderer, camera, audio, hints, autoExp, scene, get composer() { return composer; }, opts }; // scene・composer・opts は測定用（tools/flash.mjs）
