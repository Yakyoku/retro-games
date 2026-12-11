// 3D 坑道モード（通常 3D ＋ Meta Quest 3 の WebXR 没入型 VR）。ゲーム進行と世界は共通で、視点・入力・UI を切り替える。
import * as THREE from 'three';
import { createGame3D, createTutorial3D, step3d, nextStage3D, TUTORIAL_STEPS_3D, isSolidAt, circleFree, tryStep } from '../../shared/game3d.js';
import { createWorld3D, textSprite } from '../../shared/render3d.js';
import { makeChaser, makeFire, poseEnemy, makeNozzle, makeHero, poseHero, heroCastWalk } from '../../shared/models3d.js';
import { drawMinimap } from '../../shared/minimap.js';
import { createVRMenu, createWristPanel } from '../../shared/vrui.js';
import { createInput } from '../../shared/input.js';
import { createMenu, CREDIT, onDprChange } from '../../shared/ui.js';
import { makeFrameClock } from '../../shared/frame-clock.js';
import { loadAudio, EVENT_SFX } from '../../shared/audio-safe.js';
import { DIFFICULTIES, DIFFICULTY_IDS, RULES, TUNE3D as T } from '../../shared/config.js';
import { STAGES_3D } from '../../shared/stages.js';
import { makeScore, stepLanded, jogBob, makeKick, kickHit, kickStep, camKick, CAM_KICK, fpDeathPose, smoothRange } from '../../shared/rules.js';
const KICK = makeKick(); // 送気の手首のはね
import * as save from '../../shared/save.js';

const DEBUG = /[?&]debug=1/.test(location.search);
const WANT_VR = /[?&]vr=1/.test(location.search);
const IS_QUEST = /OculusBrowser|Quest/i.test(navigator.userAgent);
const $ = (id) => document.getElementById(id);
const S = save.settings();
const bobS = { dist: 0, still: 1 }; // 一人称の走りの頭の上下（12/9）
const REDUCE_MOTION = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; // OS の「視差効果を減らす」では揺らさない
const quality = S.quality === 'auto' ? (IS_QUEST ? 'standard' : 'high') : S.quality;

// ---------- 描画の準備 ----------
const cv = $('cv');
const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFramebufferScaleFactor(quality === 'high' ? 1.2 : 1.0);
const maxDpr = quality === 'high' ? 2 : 1.25;
function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, maxDpr));
  renderer.setSize(innerWidth, innerHeight, false);
  world.resize(innerWidth, innerHeight);
}
const world = createWorld3D(renderer, { quality });
const { scene, rig, camera } = world;
addEventListener('resize', resize);
onDprChange(() => { if (!renderer.xr.isPresenting) resize(); }); // 別の拡大率のモニターへ移したとき（resize が来ない）も解像度を合わせる

const input = createInput();
const audio = await loadAudio(S);
const menu = createMenu(document.body, { onSound: (n) => audio.play(n) });
const vrMenu = createVRMenu((n) => audio.play(n)); scene.add(vrMenu.mesh);
$('loading').remove();
resize();

const camK = { t: 9, amp: 0 }; // 12/10: 岩・破裂で視点がずしんと沈む（デスクトップのみ）
let hitStop = 0; // 破裂・複数撃破の瞬間の一瞬の静止（秒）
let stickHold = 0; // 右スティックを倒しきっている時間
let seatHintShown = false, lastScoreVR = 0; const handPops = []; // VR の座位の案内・手元の得点表示
let mode = 'menu';      // 'menu' | 'play' | 'paused'
let g = null, run = null;
let acc = 0, simT = 0;
const clock = makeFrameClock();
let unlocked = false;
async function ensureAudio() { if (unlocked) return; unlocked = true; try { await audio.unlock(); } catch {} }
addEventListener('pointerdown', ensureAudio, { capture: true });
addEventListener('keydown', ensureAudio, { capture: true });
function toast(t, ms = 1800) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove('on'), ms); }
const inXR = () => renderer.xr.isPresenting;
const playMode = () => (inXR() ? 'vr' : '3d');
const recKey = (kind) => save.recordKey(run && run.mode || playMode(), run ? run.difficulty : S.difficulty, kind === 'practice' ? 'practice' : 'run', S.vrMove);
const diffName = () => DIFFICULTIES[S.difficulty].label;

// ---------- 視点（通常 3D） ----------
let yaw = 0, pitch = 0, dragLook = false, lastMouse = null;
let mouseDown = false;
cv.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  if (mode === 'play' && !inXR()) {
    if (document.pointerLockElement !== cv && cv.requestPointerLock) { try { const p = cv.requestPointerLock(); if (p && p.catch) p.catch(() => { dragLook = true; }); } catch { dragLook = true; } }
    mouseDown = true;
  }
});
addEventListener('mouseup', (e) => { if (e.button === 0) mouseDown = false; });
addEventListener('mousemove', (e) => {
  if (mode !== 'play' || inXR()) return;
  const locked = document.pointerLockElement === cv;
  if (!locked && !(dragLook && mouseDown)) return;
  const k = 0.0023 * S.mouseSens;
  yaw -= e.movementX * k; pitch -= e.movementY * k * (S.invertY ? -1 : 1);
  pitch = Math.max(-1.35, Math.min(1.35, pitch));
});
let hadLock = false;
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === cv;
  if (hadLock && !locked && mode === 'play') pause(); // 解除されたら一時停止
  hadLock = locked;
});
cv.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- VR の入力 ----------
const hands = { left: null, right: null }; // { src, ctrl, grip, prev: {} }
const ctrlObjs = [0, 1].map((i) => {
  const ctrl = renderer.xr.getController(i), grip = renderer.xr.getControllerGrip(i);
  rig.add(ctrl); rig.add(grip);
  const laser = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 1, 6).translate(0, 0.5, 0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc93c, transparent: true, opacity: 0.7 }));
  laser.visible = false; ctrl.add(laser);
  const glove = new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 12), new THREE.MeshStandardMaterial({ color: 0x8a4a26, roughness: 0.7 }));
  glove.scale.set(1, 0.8, 1.3); grip.add(glove);
  const o = { ctrl, grip, laser, glove, src: null, prev: {} };
  ctrl.addEventListener('connected', (e) => { o.src = e.data; hands[e.data.handedness] = o; layoutHands(); });
  ctrl.addEventListener('disconnected', () => { if (o.src) hands[o.src.handedness] = null; o.src = null; if (mode === 'play' && inXR()) pause(); });
  return o;
});
const wrist = createWristPanel();
const domHand = () => hands[S.leftHanded ? 'left' : 'right'] || hands.right || hands.left;
const offHand = () => hands[S.leftHanded ? 'right' : 'left'];
function layoutHands() {
  const d = domHand(), o = offHand();
  for (const h of ctrlObjs) { h.glove.visible = true; }
  if (d) { world.nozzle.userData.hand.visible = false; d.grip.add(world.nozzle); world.nozzle.position.set(0, -0.01, 0.02); world.nozzle.rotation.set(-0.35, 0, 0); d.glove.visible = false; }
  if (o) { o.grip.add(wrist.mesh); wrist.mesh.position.set(0, 0.06, 0.06); wrist.mesh.rotation.set(-1.1, 0, 0); }
}
function padOf(h) { return h && h.src && h.src.gamepad; }
function btn(h, i) { const gp = padOf(h); return !!(gp && gp.buttons[i] && gp.buttons[i].pressed); }
function axes(h) { const gp = padOf(h); if (!gp) return [0, 0]; const a = gp.axes; return a.length >= 4 ? [a[2], a[3]] : [a[0] || 0, a[1] || 0]; }
function edge(h, key, now) { if (!h) return false; const was = h.prev[key]; h.prev[key] = now; return now && !was; }

// ---------- 画面（DOM と VR で同じ項目を出す） ----------
let lastScreen = null;
function show(screen) {
  lastScreen = screen;
  if (inXR()) { menu.hide(); vrMenu.show(screen); vrMenu.place(camera); }
  else { vrMenu.hide(); menu.show(screen); }
}
function hideMenus() { menu.hide(); vrMenu.hide(); }

function titleScreen() {
  mode = 'menu'; $('hud').hidden = true; audio.music.start('title'); audio.amb.stop();
  if (document.pointerLockElement) document.exitPointerLock();
  const xrOk = xrSupported;
  const m = inXR() ? 'vr' : '3d';
  const hi = save.getRecord(save.recordKey(m, S.difficulty, 'run', S.vrMove)).hi;
  show({
    kicker: inXR() ? 'VR · META QUEST 3' : 'FIRST PERSON 3D', title: '地底探検：ポンプ・パトロール', credit: true,
    text: inXR() ? `利き手トリガーで掘る／ポンプ。反対の手のスティックで移動。\nハイスコア（${diffName()}・${S.vrMove === 'step' ? '快適移動' : 'スムーズ移動'}）: ${hi.toLocaleString()}`
      : `一人称で坑道を掘り進み、敵を膨らませ、天井の岩を落とす。\nハイスコア（${diffName()}）: ${hi.toLocaleString()}`,
    items: [
      ...(!S.tutorialDone['3d'] ? [{ label: 'はじめて遊ぶ', sub: '遊び方（約 1 分）を試してから、そのまま 1 面へ', action: () => startRun('run') }] : []),
      ...(!inXR() && xrOk ? [{ label: 'VR で始める（Meta Quest 3）', sub: 'ヘッドセットの中でメニューが開きます', action: enterVR }] : []),
      { label: '難易度', kind: 'choice', get: () => S.difficulty, set: (v) => { save.setSetting('difficulty', v); titleScreen(); }, options: DIFFICULTY_IDS.map((id) => ({ value: id, label: DIFFICULTIES[id].label })) },
      ...(S.tutorialDone['3d'] ? [{ label: '通しプレイ', sub: '1〜6 面を続けて遊ぶ', action: () => startRun('run') }] : []),
      { label: '練習（ステージ選択）', action: practiceScreen },
      { label: '遊び方（チュートリアル）', action: () => startTutorial(null) },
      { label: 'キャラクター紹介', sub: '主人公と 2 種類の敵（立体で見る）', action: castScreen },
      { label: '記録', sub: '難易度・移動方式ごとの最高点', action: () => recordsScreen('3d', titleScreen) },
      { label: '操作方法', action: helpScreen },
      { label: '設定', action: () => settingsScreen(titleScreen) },
      inXR() ? { label: 'VR を終わる', back: true, action: () => renderer.xr.getSession() && renderer.xr.getSession().end() }
        : { label: 'トップページへ戻る', back: true, action: () => { location.href = '../../'; } },
    ],
    onBack: () => {},
  });
}
function practiceScreen() {
  const m = playMode(); const n = DEBUG ? 6 : save.unlocked(m, S.difficulty);
  show({ kicker: 'PRACTICE · ' + diffName(), title: '練習するステージ',
    items: [...STAGES_3D.map((st, i) => ({ label: `${i + 1}. ${st.name}`, sub: i < n ? st.goal : 'まだ選べません', disabled: i >= n, action: () => startRun('practice', i) })), { label: '戻る', back: true, action: titleScreen }],
    onBack: titleScreen });
}
// 記録の一覧（このモードの難易度ごとの通しプレイ・練習の最高点と到達面）
function recordsScreen(mode, back) {
  const kinds = [['run', '通しプレイ'], ['practice', '練習']];
  const modes = mode === '2d' ? [['2d', '']] : [['3d', '通常 3D'], ['vr-step', 'VR 快適'], ['vr-smooth', 'VR スムーズ']];
  let rows = ''; const plain = [];
  for (const [m, ml] of modes) for (const id of DIFFICULTY_IDS) {
    const cells = kinds.map(([k]) => { const key = m.startsWith('vr') ? save.recordKey('vr', id, k, m.slice(3)) : save.recordKey(m, id, k); const r = save.getRecord(key); return r.hi ? `${r.hi.toLocaleString()}<span style="color:#b9a99a;font-size:.8em">（${r.stage} 面）</span>` : '<span style="color:#6f625a">—</span>'; });
    rows += `<tr><td>${ml ? ml + '・' : ''}${DIFFICULTIES[id].label}</td><td style="text-align:right">${cells[0]}</td><td style="text-align:right">${cells[1]}</td></tr>`;
    const pr = kinds.map(([k]) => { const key = m.startsWith('vr') ? save.recordKey('vr', id, k, m.slice(3)) : save.recordKey(m, id, k); const r = save.getRecord(key); return r.hi ? r.hi.toLocaleString() : '—'; });
    plain.push(`${ml}・${DIFFICULTIES[id].label}　通し ${pr[0]}　練習 ${pr[1]}`);
  }
  if (inXR()) { show({ kicker: 'RECORDS', title: '記録', text: plain.join('\n'), items: [{ label: '戻る', back: true, action: back }], onBack: back }); return; }
  show({ kicker: 'RECORDS', title: '記録', wide: true, html: true,
    text: `<table><tr><td></td><td style="text-align:right;color:#ffc93c">通しプレイ</td><td style="text-align:right;color:#ffc93c">練習</td></tr>${rows}</table>\n記録はこのブラウザの中だけに保存されます（ほかの端末とは共有しません）。`,
    items: [{ label: '戻る', back: true, action: back }], onBack: back });
}
function helpScreen() {
  const vr = inXR();
  show({ kicker: 'HOW TO PLAY', title: '操作方法', wide: true, html: !vr,
    text: vr
      ? '利き手トリガー: 土を狙えば掘る／敵を狙えばポンプ（押したときに決まり、離すまで変わらない）\n反対の手のスティック: 移動（快適移動は 1 歩ずつフェード）\n利き手スティック左右: 向きを変える\nA／X: マップ　B／Y: 一時停止・設定'
      : '<table><tr><td>移動</td><td>WASD／矢印・左スティック</td></tr><tr><td>視点</td><td>マウス（画面をクリックで固定、Esc で解除＝一時停止）・右スティック</td></tr>' +
        '<tr><td>掘る／ポンプ</td><td>左クリック・Space・右トリガー（押した瞬間に狙っている物で決まる）</td></tr><tr><td>マップ</td><td>M・Y ボタン</td></tr><tr><td>一時停止</td><td>Esc／P・メニューボタン</td></tr></table>' +
        '\n<b>ルール</b>　木の支えを全部掘ると、天井の岩が揺れてから落ちる。床の赤い輪が落ちる場所。真下にいると「頭上の岩」の警告が出る。膨らんで止まった敵は安全。炎は土の壁で止まる。黒い岩盤の柱（5 面）は掘れないが炎の盾になる。横や背後の近い敵は、画面の縁の赤い光（気配）で分かる（設定で切れる）。',
    items: [{ label: '戻る', back: true, action: titleScreen }], onBack: titleScreen });
}
function settingsScreen(back) {
  const vol = (k, label) => ({ label, kind: 'slider', get: () => S.vol[k], set: (v) => { S.vol[k] = v; save.persist(); audio.setVolumes(S.vol); } });
  show({ kicker: 'SETTINGS', title: '設定',
    items: [
      { label: 'VR の移動', kind: 'choice', get: () => S.vrMove, set: (v) => save.setSetting('vrMove', v), options: [{ value: 'step', label: '快適（ステップ）' }, { value: 'smooth', label: 'スムーズ' }] },
      { label: 'スムーズ移動の速さ', kind: 'choice', get: () => S.vrSpeed, set: (v) => save.setSetting('vrSpeed', v), options: [{ value: 0.7, label: 'ゆっくり' }, { value: 1.0, label: 'ふつう' }, { value: 1.3, label: 'はやい' }] },
      { label: '移動中の周辺暗転', kind: 'choice', get: () => S.vrVignetteLevel, set: (v) => save.setSetting('vrVignetteLevel', v), options: [{ value: 0, label: 'オフ' }, { value: 1, label: '弱' }, { value: 2, label: '中' }, { value: 3, label: '強' }], sub: 'スムーズ移動のとき視界の周りを暗くして酔いを抑える' },
      { label: '座って遊ぶ（目の高さを合わせる）', kind: 'toggle', get: () => S.vrSeated, set: (v) => { save.setSetting('vrSeated', v); fitHeight(); }, sub: 'オンにすると、今の頭の高さを立ったときの目の高さ 1.55m に合わせる' },
      { label: '気配の表示', kind: 'toggle', get: () => S.threatHint !== false, set: (v) => save.setSetting('threatHint', v), sub: '横や背後の近い敵を、その方向の画面の縁の赤い光で知らせる' },
      { label: '向きを変える角度', kind: 'choice', get: () => S.snapTurn, set: (v) => save.setSetting('snapTurn', v), options: [{ value: 30, label: '30°' }, { value: 45, label: '45°' }] },
      { label: '左利き', kind: 'toggle', get: () => S.leftHanded, set: (v) => { save.setSetting('leftHanded', v); layoutHands(); } },
      vol('master', '全体の音量'), vol('bgm', '音楽'), vol('sfx', '効果音'), vol('amb', '環境音'),
      ...(inXR() ? [] : [ // VR では使わない項目は出さない
      { label: '視野角（通常 3D）', kind: 'choice', get: () => S.fov, set: (v) => { save.setSetting('fov', v); applyFov(); }, options: [{ value: 60, label: '狭い 60°' }, { value: 72, label: 'ふつう 72°' }, { value: 85, label: '広い 85°' }] },
      { label: 'マウス感度', kind: 'choice', get: () => S.mouseSens, set: (v) => save.setSetting('mouseSens', v), options: [{ value: 0.6, label: '低' }, { value: 1.0, label: '中' }, { value: 1.5, label: '高' }] }]),
      { label: '画質（次に開いたとき）', kind: 'choice', get: () => S.quality, set: (v) => save.setSetting('quality', v), options: [{ value: 'auto', label: '自動' }, { value: 'high', label: '高画質' }, { value: 'standard', label: '標準' }] },
      { label: 'FPS を表示', kind: 'toggle', get: () => S.showFps, set: (v) => save.setSetting('showFps', v) },
      { label: '戻る', back: true, action: back }],
    onBack: back });
}

// ---------- プレイ ----------
function startRun(kind, stageIndex = 0) {
  run = { kind, difficulty: S.difficulty, mode: playMode() };
  const tk = inXR() ? '3d' : '3d';
  if (kind === 'run' && !S.tutorialDone[tk]) { startTutorial(() => startRun(kind, stageIndex)); return; }
  g = createGame3D({ difficulty: S.difficulty, stageIndex, score: makeScore(), seed: Date.now() & 0xffff });
  beginStage();
}
function startTutorial(after) {
  run = { kind: 'tutorial', difficulty: S.difficulty, mode: playMode(), after };
  g = createTutorial3D({ difficulty: 'easy', score: makeScore() });
  g.tutTargets = TUTORIAL_STEPS_3D.map((s) => s.target);
  beginStage();
}
async function beginStage() {
  hideMenus(); $('hud').hidden = inXR(); mode = 'play'; input.reset(); g._trig = true;
  placeAtStart();
  updateHud(true);
  audio.music.stop(); audio.amb.start(g.map.theme);
  // 座って遊んでいそうなのに目の高さ合わせがオフなら、1 回だけ案内する
  if (inXR() && !S.vrSeated && camera.position.y < 1.3 && !seatHintShown) { seatHintShown = true; setTimeout(() => banner('座って遊んでいますか？', 'B／Y で一時停止 →「目の高さを合わせる」', 6), 3200); }
  if (!g.tut) { g.holdStart = true; banner(`STAGE ${g.stageIndex + 1}　${g.map.name}`, g.map.goal); await audio.jingle('start'); g.holdStart = false; }
  audio.music.start(g.tut ? 'tutorial' : 'stage-' + g.map.theme);
}
// 開始・復活位置に立たせる（VR は頭の位置が開始点に来るように rig を動かす）
function placeAtStart(pos) {
  const P = g.player; const [x, z] = pos || [P.sx, P.sz];
  if (inXR()) {
    const head = new THREE.Vector3(); camera.getWorldPosition(head);
    // 向き: 開始時の向きへ（頭のヨーを打ち消す）
    const d = new THREE.Vector3(); camera.getWorldDirection(d); const headYaw = Math.atan2(-d.x, -d.z);
    const turn = P.yaw - headYaw; rotateRigAroundHead(turn);
    camera.getWorldPosition(head);
    rig.position.x += x - head.x; rig.position.z += z - head.z;
    P.x = P.bx = x; P.z = P.bz = z;
    if (S.vrSeated) rig.position.y = Math.max(0, T.eye - camera.position.y);
  } else { yaw = P.yaw; pitch = 0; P.x = P.bx = x; P.z = P.bz = z; }
}
// 座って遊ぶとき: 頭の実際の高さ（rig の中の高さ）を、立ったときの目の高さに持ち上げる
function fitHeight() {
  if (!inXR()) return;
  rig.position.y = S.vrSeated ? Math.max(0, T.eye - camera.position.y) : 0;
  if (S.vrSeated) toast(`目の高さを ${T.eye}m に合わせました`);
}
function applyFov() { if (!inXR()) { camera.fov = S.fov || 72; camera.updateProjectionMatrix(); } }
function rotateRigAroundHead(a) {
  const head = new THREE.Vector3(); camera.getWorldPosition(head);
  rig.rotation.y += a;
  rig.updateMatrixWorld(true);
  const h2 = new THREE.Vector3(); camera.getWorldPosition(h2);
  rig.position.x += head.x - h2.x; rig.position.z += head.z - h2.z;
}
function pause() {
  if (mode !== 'play') return;
  mode = 'paused'; audio.suspend(); input.reset(); stepFade.t = -1; bannerT = 0; // 案内の帯がメニューに重ならないように
  if (document.pointerLockElement) document.exitPointerLock();
  show({ kicker: 'PAUSE', title: '一時停止', credit: true,
    items: [
      { label: '続ける', action: resume },
      // VR を途中で出たときに、通しプレイを捨てずに VR に戻れるように（12/8）
      ...(!inXR() && xrSupported ? [{ label: 'VR に戻る', sub: '今の面の続きから', action: enterVR }] : []),
      // 座った高さなのに目の高さ合わせがオフ: 設定の奥まで行かずに 1 回で合わせられる
      ...(inXR() && !S.vrSeated && camera.position.y < 1.3 ? [{ label: '目の高さを合わせる（座って遊ぶ）', action: () => { save.setSetting('vrSeated', true); fitHeight(); resume(); } }] : []),
      { label: 'マップを見る', action: () => { mapBig = true; resume(); } },
      { label: '設定', action: () => settingsScreen(() => { mode = 'play'; pause(); }) },
      ...(g.tut ? [{ label: 'チュートリアルを飛ばす', action: finishTutorial }] : [{ label: 'この面をやり直す', action: retryStage }]),
      { label: 'タイトルへ', back: true, action: () => { audio.resume(); audio.music.stop(); titleScreen(); } },
    ], onBack: resume });
}
function resume() { hideMenus(); mode = 'play'; input.reset(); audio.resume(); $('hud').hidden = inXR(); for (const h of ctrlObjs) h.prev = { trig: true }; if (g) g._trig = true; }
function retryStage() { audio.resume(); g = createGame3D({ difficulty: run.difficulty, stageIndex: g.stageIndex, score: makeScore(), seed: Date.now() & 0xffff }); beginStage(); }
function finishTutorial() { S.tutorialDone['3d'] = true; save.persist(); audio.resume(); const a = run.after; if (a) a(); else titleScreen(); }

function afterClear() {
  mode = 'menu'; if (document.pointerLockElement) document.exitPointerLock();
  if (g.tut) { show({ kicker: 'TUTORIAL', title: 'チュートリアル完了', text: '本番の敵は道をたどって追ってくる。体が揺れて砂の輪郭になったら、土を通り抜けてくる合図。', items: [{ label: run.after ? '通しプレイを始める' : 'タイトルへ', action: finishTutorial }], onBack: finishTutorial }); return; }
  const idx = g.stageIndex;
  save.unlock(run.mode, run.difficulty, idx + 2);
  if (run.kind === 'practice') {
    const better = save.submitRecord(recKey('practice'), g.score.score, idx + 1);
    show({ kicker: 'PRACTICE CLEAR', hero: 'win', confetti: better, title: `${idx + 1}. ${STAGES_3D[idx].name} クリア`, text: `得点 ${g.score.score.toLocaleString()}${better ? '　練習の最高記録！' : ''}`,
      items: [...(idx + 1 < 6 ? [{ label: `次の面を練習`, action: () => startRun('practice', idx + 1) }] : []), { label: 'もう一度', action: () => startRun('practice', idx) }, { label: 'タイトルへ', back: true, action: titleScreen }], onBack: titleScreen });
    return;
  }
  if (idx + 1 >= STAGES_3D.length) {
    const better = save.submitRecord(recKey('run'), g.score.score, 6);
    audio.jingle(better ? 'highscore' : 'allclear');
    show({ kicker: 'ALL CLEAR', hero: 'win', title: '全 6 面クリア！', credit: true, confetti: true, text: `最終得点 ${g.score.score.toLocaleString()}　残機 ${g.lives}${better ? '\nハイスコア更新！' : ''}`,
      items: [{ label: '新しく挑戦する', action: () => startRun('run') }, { label: 'タイトルへ', back: true, action: titleScreen }], onBack: titleScreen });
    return;
  }
  show({ kicker: `STAGE ${idx + 1} CLEAR`, hero: 'win', title: `${STAGES_3D[idx].name} クリア`, text: `得点 ${g.score.score.toLocaleString()}（クリア +${RULES.score.clear}）　残機 ${g.lives}\n次: ${idx + 2}. ${STAGES_3D[idx + 1].name}`,
    items: [{ label: '次の面へ', action: () => { nextStage3D(g); beginStage(); } }, { label: 'タイトルへ（記録して終わる）', back: true, action: () => { save.submitRecord(recKey('run'), g.score.score, idx + 1); titleScreen(); } }], onBack: () => {} });
}
function gameOver() {
  mode = 'menu'; if (document.pointerLockElement) document.exitPointerLock();
  const better = save.submitRecord(recKey(run.kind), g.score.score, g.stageIndex);
  show({ kicker: 'GAME OVER', hero: 'lose', title: 'ゲームオーバー', confetti: better, text: `得点 ${g.score.score.toLocaleString()}　${g.stageIndex + 1} 面まで${better ? '\nハイスコア更新！' : ''}`,
    items: [{ label: '新しく挑戦する', action: () => startRun(run.kind, run.kind === 'practice' ? g.stageIndex : 0) }, { label: 'タイトルへ', back: true, action: titleScreen }], onBack: titleScreen });
}

// ---------- 音 ----------
// 手元の振動（Quest のコントローラー。使えない環境では何もしない）
function pulse(h, intensity, ms) {
  try { const a = h && h.src && h.src.gamepad && h.src.gamepad.hapticActuators && h.src.gamepad.hapticActuators[0]; if (a && a.pulse) a.pulse(intensity, ms); } catch {}
}
// 12/8 出来事と振動の対応表で、ポンプを撃つ・土に止められる・外れる・膨らませた敵が戻り始める・まとめて潰す・炎の溜め・1UP・いそげに
// 振動が無かったので追加。位置のある出来事（岩・敵）は遠いほど弱くする
const HAPTIC = { digging: ['dom', 0.12, 18], dig: ['dom', 0.4, 45], 'pump-shot': ['dom', 0.18, 25], 'pump-hit': ['dom', 0.45, 50], 'pump-air': ['dom', 0.3, 40],
  'pump-miss': ['dom', 0.15, 30], 'pump-blocked': ['dom', 0.3, 40], detach: ['dom', 0.35, 70], 'recover-warn': ['dom', 0.3, 90], pop: ['dom', 0.85, 90],
  'rock-shake': ['both', 0.15, 60], 'rock-overhead': ['both', 0.7, 180], 'rock-land': ['both', 0.6, 120], 'rock-crush': ['both', 0.75, 160],
  'fire-charge': ['off', 0.25, 90], miss: ['both', 1.0, 220], 'step-blocked': ['off', 0.25, 35], clear: ['both', 0.5, 160], extra: ['both', 0.4, 120], hurry: ['both', 0.3, 100] };
function onEvents() {
  const head = new THREE.Vector3(); camera.getWorldPosition(head);
  const d = new THREE.Vector3(); camera.getWorldDirection(d); const hy = Math.atan2(d.x, d.z);
  for (const e of g.events) {
    const name = EVENT_SFX[e.type];
    let pan = 0, gain = 1, back = 0;
    const src = e.enemy || e.rock;
    if (src) { const a = Math.atan2(src.x - head.x, src.z - head.z) - hy; pan = Math.max(-1, Math.min(1, -Math.sin(a))) * 0.8; back = Math.max(0, -Math.cos(a)); gain = Math.max(0.35, 1 - Math.hypot(src.x - head.x, src.z - head.z) / 25); }
    if (name) audio.play(name, { pan, back, gain, stage: e.stage || (e.count | 0) });
    if (e.type === 'digging') audio.play('dig', { gain: 0.6 });
    if (e.type === 'pump-air' || e.type === 'pump-hit') kickHit(KICK, e.type === 'pump-hit' ? 0.6 : 1); // 12/9: 送気のたびに手首が反動ではねる
    const hp = inXR() && HAPTIC[e.type];
    if (hp) { const k = src && e.type !== 'recover-warn' && e.type !== 'pop' ? Math.min(1, gain * 1.15) : 1; const hs = hp[0] === 'dom' ? [domHand()] : hp[0] === 'off' ? [offHand()] : [domHand(), offHand()]; for (const h of hs) pulse(h, hp[1] * k, hp[2]); if (DEBUG) (window.__pulseLog ||= []).push(e.type); }
    if (e.type === 'pop' || e.type === 'rock-crush') audio.play('score-pop');
    if (e.type === 'miss') { audio.music.stop(); audio.jingle('miss'); }
    if (e.type === 'respawn') { audio.music.start('stage-' + g.map.theme); respawnFadeT = 0; }
    if (e.type === 'miss-soft') toast('あぶない！ 開始位置に戻ります');
    if (e.type === 'clear') { audio.music.stop(); if (!g.tut) { audio.jingle('clear'); world.bigText('STAGE CLEAR!  +1000', '#ffe66b'); } }
    if (CAM_KICK[e.type] && !inXR()) { const near = src ? Math.max(0.3, 1 - Math.hypot(src.x - head.x, src.z - head.z) / 8) : 1; const a = CAM_KICK[e.type] * near; const cur = camKick(camK.t, camK.amp).y; if (a > -cur) { camK.t = 0; camK.amp = a; } }
    if (e.type === 'pop') hitStop = Math.max(hitStop, 0.06);
    if (e.type === 'rock-crush') hitStop = Math.max(hitStop, 0.05 + 0.03 * (e.count || 1));
    if (e.type === 'gameover') { audio.music.stop(); audio.jingle('gameover'); }
    if (e.type === 'extra') toast('残機が 1 つ増えた！');
    if (e.type === 'rock-overhead') { audio.play('rock-shake', { gain: 1 }); banner('頭上の岩が揺れている！', '岩の下からすぐ離れよう'); }
    if (e.type === 'rock-creak') { audio.play('rock-shake', { gain: 0.55 }); banner('岩がきしんだ', '支えはあと 1 本'); }
    if (e.type === 'pump-blocked' && (window.__blockedHint = (window.__blockedHint || 0) + 1) <= 2) toast('ポンプは土を通らない。敵と同じ通路から狙おう', 2600);
    if (e.type === 'hurry') { banner('いそげ！', '敵が速くなった'); audio.play('hurry'); audio.music.setTempo(1.2); }
    if (e.type === 'last-one') { banner('のこり 1 体！', ''); audio.play('last-one'); }
  }
}

// ---------- HUD ----------
let hudKey = '', mapBig = false;
function updateHud(force) {
  if (!g) return;
  const hi = Math.max(g.score.score, save.getRecord(recKey(run.kind)).hi);
  const goal = g.tut ? tutText3D(TUTORIAL_STEPS_3D[g.tut.step].text) : '';
  const key = [g.score.score, hi, g.lives, g.stageIndex, goal].join('|');
  if (force || key !== hudKey) {
    hudKey = key;
    $('h-score').textContent = g.score.score.toLocaleString(); $('h-hi').textContent = hi.toLocaleString();
    $('h-lives').innerHTML = '<i></i>'.repeat(Math.min(8, g.lives));
    $('h-stage').textContent = g.tut ? 'TUTORIAL' : `STAGE ${g.stageIndex + 1} / 6`; $('h-sname').textContent = g.tut ? 'れんしゅう' : g.map.name;
    $('h-diff').textContent = (run.kind === 'practice' ? '練習・' : '') + DIFFICULTIES[run.difficulty].label;
    $('h-goal').textContent = goal;
    wristDirty = true;
  }
  const cross = $('cross'); const k = g.act || (g.aim ? g.aim.kind : 'none'); cross.className = 'cross ' + (k === 'dig' || k === 'pump' ? k : '');
}
// チュートリアルの案内を入力機器（マウス＋キーボード・ゲームパッド・VR コントローラー）に合わせて言い換える
function tutText3D(text) {
  if (inXR()) return text.replace('トリガー（クリック）', '右手のトリガー').replace('マップ（M／A ボタン）', 'マップ（A／X ボタン）');
  if (input.device === 'gamepad') return text.replace('トリガー（クリック）', 'RT（A ボタン）').replace('を狙ってトリガー', 'を狙って RT').replace('マップ（M／A ボタン）', 'マップ（Y ボタン）');
  return text.replace('トリガー（クリック）', '左クリック（Space）').replace('を狙ってトリガー', 'を狙って左クリック').replace('マップ（M／A ボタン）', 'マップ（M キー）');
}
// VR では画面の案内文が見えないので、段階が変わるたび（と 15 秒ごと）に目の前の帯で出す
let tutShown = -1, tutRepeat = 0;
function tutVR(dt) {
  if (!g || !g.tut || !inXR() || g.phase !== 'play') { tutShown = -1; return; }
  tutRepeat -= dt;
  if (g.tut.step !== tutShown || tutRepeat <= 0) { tutShown = g.tut.step; tutRepeat = 15; banner(`れんしゅう ${Math.min(3, g.tut.step + 1)}/3`, tutText3D(TUTORIAL_STEPS_3D[g.tut.step].text), 7); }
}
let wristDirty = true, wristT = 0, bannerText = null, bannerT = 0;
function banner(a, b, dur = 3.0) { bannerText = [a, b]; bannerT = dur; if (!inXR()) toast(a + (b ? '　' + b : ''), 2600); }
function drawWrist(t) {
  const c = wrist.ctx, W = wrist.canvas.width, Hh = wrist.canvas.height;
  c.clearRect(0, 0, W, Hh);
  c.fillStyle = 'rgba(14,9,7,0.9)'; c.beginPath(); c.roundRect(0, 0, W, Hh, 40); c.fill();
  c.fillStyle = '#ffc93c'; c.font = '700 34px ui-monospace, monospace'; c.fillText(g.tut ? 'TUTORIAL' : `STAGE ${g.stageIndex + 1}/6`, 30, 56);
  c.fillStyle = '#fff'; c.font = '900 64px ui-monospace, monospace'; c.fillText(g.score.score.toLocaleString(), 30, 130);
  c.fillStyle = '#ffd9b0'; for (let i = 0; i < Math.min(8, g.lives); i++) { c.beginPath(); c.arc(50 + i * 52, 180, 20, 0, 7); c.fill(); }
  drawMinimap(c, g, 40, 230, W - 80, { yaw: headYaw(), t });
  if (mapBig) { c.fillStyle = '#ffc93c'; c.font = '700 28px system-ui'; c.fillText('A/X: マップを閉じる', 30, Hh - 24); }
  wrist.tex.needsUpdate = true;
}
function headYaw() { const d = new THREE.Vector3(); camera.getWorldDirection(d); return Math.atan2(-d.x, -d.z); }
// VR の大きなマップ・面の案内（目の前の板）
const bigCanvas = document.createElement('canvas'); bigCanvas.width = bigCanvas.height = 900;
const bigTex = new THREE.CanvasTexture(bigCanvas); bigTex.colorSpace = THREE.SRGBColorSpace;
const bigPanel = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: bigTex, transparent: true, depthTest: false }));
bigPanel.renderOrder = 40; bigPanel.visible = false; scene.add(bigPanel);
const bannerCanvas = document.createElement('canvas'); bannerCanvas.width = 1400; bannerCanvas.height = 300;
const bannerTex = new THREE.CanvasTexture(bannerCanvas); bannerTex.colorSpace = THREE.SRGBColorSpace;
const bannerMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.3), new THREE.MeshBasicMaterial({ map: bannerTex, transparent: true, depthTest: false }));
bannerMesh.renderOrder = 41; bannerMesh.visible = false; scene.add(bannerMesh);

// ---------- 気配（視野の外にいる近い敵を、画面の縁の赤い光で知らせる） ----------
// 膨らませている敵の陰や背後から別の敵が来ても気づけるように。前方（見えている範囲）の敵には出さない
const THREAT_R = T.cell * 2.6;
const threatCv = document.createElement('canvas');
Object.assign(threatCv.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '4' });
document.body.appendChild(threatCv);
const threatVR = document.createElement('canvas'); threatVR.width = threatVR.height = 512;
const threatTex = new THREE.CanvasTexture(threatVR);
const threatMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), new THREE.MeshBasicMaterial({ map: threatTex, transparent: true, depthTest: false, depthWrite: false }));
threatMesh.renderOrder = 40; threatMesh.position.set(0, 0, -0.55); threatMesh.visible = false; camera.add(threatMesh);
let threatKey = '';
function threatList() {
  if (!g || mode !== 'play' || g.phase !== 'play' || g.player.dead || S.threatHint === false) return [];
  const head = new THREE.Vector3(); camera.getWorldPosition(head);
  const d = new THREE.Vector3(); camera.getWorldDirection(d); const hy = Math.atan2(d.x, d.z);
  const out = [];
  for (const e of g.enemies) {
    if (!e.alive || e.state === 'pop' || e.state === 'crushed' || e.state === 'inflated') continue;
    const dist = Math.hypot(e.x - head.x, e.z - head.z); if (dist > THREAT_R) continue;
    let a = Math.atan2(e.x - head.x, e.z - head.z) - hy; a = Math.atan2(Math.sin(a), Math.cos(a));
    if (Math.abs(a) < 0.8) continue; // 見えている
    out.push({ a: -a, k: Math.min(1, 1.25 - dist / THREAT_R), fire: e.type === 'fire' });
  }
  return out;
}
function drawThreat(c, W, H, list, t, rad, rs = 0.42) {
  c.clearRect(0, 0, W, H);
  for (const th of list) {
    const pulse = 0.75 + 0.25 * Math.sin(t * 9);
    const x = W / 2 + Math.sin(th.a) * W * rad, y = H / 2 - Math.cos(th.a) * H * rad, R = Math.min(W, H) * rs;
    const gr = c.createRadialGradient(x, y, 0, x, y, R);
    const col = th.fire ? '255,150,30' : '235,20,60';
    gr.addColorStop(0, `rgba(${col},${Math.min(1, 1.15 * th.k * pulse).toFixed(3)})`); gr.addColorStop(0.55, `rgba(${col},${(0.45 * th.k * pulse).toFixed(3)})`); gr.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = gr; c.beginPath(); c.arc(x, y, R, 0, 7); c.fill();
    // 外向きの矢じり
    c.save(); c.translate(W / 2 + Math.sin(th.a) * W * (rad - 0.05), H / 2 - Math.cos(th.a) * H * (rad - 0.05)); c.rotate(th.a);
    c.fillStyle = `rgba(255,240,230,${(0.95 * th.k).toFixed(3)})`; const s = Math.min(W, H) * 0.036;
    c.beginPath(); c.moveTo(0, -s * 1.2); c.lineTo(s, s * 0.4); c.lineTo(-s, s * 0.4); c.closePath(); c.fill(); c.restore();
  }
}
function updateThreat(t) {
  const list = threatList(); const xr = inXR();
  const key = list.map((x) => x.a.toFixed(2) + x.k.toFixed(2)).join('|');
  if (xr) {
    threatCv.style.display = 'none';
    threatMesh.visible = list.length > 0;
    if (list.length) { drawThreat(threatVR.getContext('2d'), 512, 512, list, t, 0.28, 0.2); threatTex.needsUpdate = true; }
  } else {
    threatMesh.visible = false; threatCv.style.display = '';
    const W = Math.round(innerWidth / 2), H = Math.round(innerHeight / 2);
    if (threatCv.width !== W || threatCv.height !== H) { threatCv.width = W; threatCv.height = H; }
    if (list.length || threatKey) drawThreat(threatCv.getContext('2d'), W, H, list, t, 0.47);
  }
  threatKey = list.length ? key : '';
}
window.__threats = threatList;
function placeInFront(mesh, dist, dy) {
  const p = new THREE.Vector3(); camera.getWorldPosition(p); const d = new THREE.Vector3(); camera.getWorldDirection(d); d.y = 0; d.normalize();
  mesh.position.copy(p).addScaledVector(d, dist); mesh.position.y = p.y + dy; mesh.lookAt(p.x, mesh.position.y, p.z);
}

// ---------- 快適移動（ステップとフェード） ----------
const stepFade = { t: -1, dir: null, cool: 0 };
let snapArmed = true, headFade = 0, respawnFadeT = 9; // 復活の暗転（12/9: 復活で視界が 4.8m 一瞬で跳ぶのに暗転が無かった）
const RESPAWN_FADE = 0.4;

// 反対の手のスティックを、頭の向きに合わせた水平の方向に直す
function stickWorld() {
  const [sx, sy] = axes(offHand()); const hy = headYaw();
  const fx = -Math.sin(hy), fz = -Math.cos(hy), rx = Math.cos(hy), rz = -Math.sin(hy);
  return { mag: Math.hypot(sx, sy), wx: fx * -sy + rx * sx, wz: fz * -sy + rz * sx };
}
// ステップ移動の行き先の予告（足元の輪。進めないときは赤い×）
const stepMarker = new THREE.Group(); stepMarker.visible = false; scene.add(stepMarker);
const smOk = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 40), new THREE.MeshBasicMaterial({ color: 0x5fe0b5, transparent: true, opacity: 0.85, depthWrite: false }));
smOk.rotation.x = -Math.PI / 2; stepMarker.add(smOk);
const smNg = new THREE.Group();
for (const r of [0.785, -0.785]) { const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.07), new THREE.MeshBasicMaterial({ color: 0xff5a3a, transparent: true, opacity: 0.9, depthWrite: false })); bar.rotation.set(-Math.PI / 2, 0, r); smNg.add(bar); }
stepMarker.add(smNg);
function updateStepMarker() {
  stepMarker.visible = false;
  if (!inXR() || !g || mode !== 'play' || S.vrMove !== 'step' || g.phase !== 'play') return;
  const st = stickWorld(); if (st.mag < 0.35) return;
  const s = tryStep(g, st.wx, st.wz, T.stepDist);
  stepMarker.visible = true; smOk.visible = !!s; smNg.visible = !s;
  if (s) stepMarker.position.set(s.x, 0.03, s.z);
  else { const L = Math.hypot(st.wx, st.wz) || 1; stepMarker.position.set(g.player.x + st.wx / L * 0.6, 0.03, g.player.z + st.wz / L * 0.6); }
}
const wristHead = new THREE.Vector3(), wristPos = new THREE.Vector3();

// ---------- 1 tick 分の入力を作る ----------
function buildInput(inp, dt) {
  const P = g.player;
  const out = { move: null, step: null, locomoting: false, aim: null, trigger: false, body: null };
  if (inXR()) {
    const head = new THREE.Vector3(); camera.getWorldPosition(head);
    out.body = [head.x, head.z];
    const dh = domHand(), oh = offHand();
    // 狙い: 利き手のコントローラーの向き
    if (dh) {
      const o = new THREE.Vector3(), q = new THREE.Quaternion(); dh.ctrl.getWorldPosition(o); dh.ctrl.getWorldQuaternion(q);
      const d = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
      out.aim = { o: [o.x, o.y, o.z], d: [d.x, d.y, d.z] };
      out.trigger = btn(dh, 0);
    }
    const [sx, sy] = axes(oh);
    const mag = Math.hypot(sx, sy);
    const hy = headYaw();
    // スティックの向きを頭の向きに合わせて水平の方向へ
    const fx = -Math.sin(hy), fz = -Math.cos(hy), rx = Math.cos(hy), rz = -Math.sin(hy);
    const wx = fx * -sy + rx * sx, wz = fz * -sy + rz * sx;
    if (S.vrMove === 'smooth') {
      if (mag > 0.2) { const sp = T.moveSpeed * S.vrSpeed * Math.min(1, (mag - 0.2) / 0.7) * dt / Math.max(1e-3, Math.hypot(wx, wz)); out.move = [wx * sp, wz * sp]; out.locomoting = true; }
    } else {
      stepFade.cool = Math.max(0, stepFade.cool - dt);
      if (mag > 0.7 && stepFade.t < 0 && stepFade.cool <= 0) { stepFade.t = 0; stepFade.dir = [wx, wz]; }
      if (stepFade.t >= T.stepFade / 2 && stepFade.dir) { out.step = [stepFade.dir[0], stepFade.dir[1], T.stepDist]; stepFade.dir = null; }
      out.locomoting = mag > 0.7;
    }
    // スナップターン（利き手スティック左右）
    const [tx] = axes(dh);
    if (snapArmed && Math.abs(tx) > 0.7) { rotateRigAroundHead(-Math.sign(tx) * S.snapTurn * Math.PI / 180); snapArmed = false; }
    if (Math.abs(tx) < 0.3) snapArmed = true;
  } else {
    // 通常 3D: WASD／矢印＋左スティック、マウス／右スティックで視点
    const a = inp.axes; const held = inp.heldDirs;
    let mx = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0) + a.lx, mz = (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0) + a.ly;
    const L = Math.hypot(mx, mz); if (L > 1) { mx /= L; mz /= L; }
    // 右スティックの加速カーブ: 小さく倒すと精密＋ 倒しきったまま 0.4 秒でさらに 1.5 倍まで加速
    const curve = (v) => 0.5 * v + 0.5 * v * Math.abs(v); // 半分はそのまま、半分は 2 乗（小さく倒しても止まりすぎない）
    stickHold = Math.hypot(a.rx, a.ry) > 0.92 ? stickHold + dt : 0;
    const boost = 1 + 0.5 * Math.min(1, Math.max(0, stickHold - 0.4) / 0.3);
    yaw -= curve(a.rx) * 3.2 * boost * dt * S.mouseSens; pitch -= curve(a.ry) * 2.4 * boost * dt * S.mouseSens * (S.invertY ? -1 : 1); pitch = Math.max(-1.35, Math.min(1.35, pitch));
    if (L > 0.05) {
      const sp = T.moveSpeed * dt; const s = Math.sin(yaw), c = Math.cos(yaw);
      out.move = [(mx * c + mz * s) * sp, (-mx * s + mz * c) * sp]; out.locomoting = L > 0.3;
    }
    const o = new THREE.Vector3(); camera.getWorldPosition(o); const d = new THREE.Vector3(); camera.getWorldDirection(d);
    out.aim = { o: [o.x, o.y, o.z], d: [d.x, d.y, d.z] };
    out.trigger = mouseDown || inp.pump || a.rt > 0.5;
    P.yaw = yaw;
  }
  return out;
}

// ---------- ループ ----------
let fpsN = 0, fpsT = 0, fps = 0, frameMs = 0, lostT = 0;
const tmp = new THREE.Vector3();
renderer.setAnimationLoop((now, frame) => {
  const t0 = performance.now();
  input.poll();
  const inp = input.read();
  const dt = clock(now);
  const xr = inXR();
  // メニュー操作
  if (!xr && menu.open) menu.handle(inp);
  if (xr) vrMenuInput(dt);
  if (xr && frame && mode === 'play') { // 追跡の喪失 → 一時停止
    const pose = frame.getViewerPose(renderer.xr.getReferenceSpace());
    if (!pose || pose.emulatedPosition) { lostT += dt; if (lostT > 0.5) { pause(); toast('位置の追跡が途切れたので一時停止しました'); } } else lostT = 0;
  }
  if (mode === 'play' && g) {
    if (!xr && (inp.pressed.has('pause') || (inp.pressed.has('back') && inp.device === 'gamepad'))) pause();
    else if (!xr && inp.pressed.has('map')) mapBig = !mapBig;
    if (mode === 'play' && !g.holdStart) {
      if (stepFade.t >= 0) { stepFade.t += dt; if (stepFade.t >= T.stepFade) { stepFade.t = -1; stepFade.cool = T.stepCooldown; } }
      if (hitStop > 0) { hitStop -= dt; acc = 0; } else acc = Math.min(acc + dt, 0.25);
      while (acc >= RULES.tick) {
        const P = g.player; const bx = P.x, bz = P.z;
        const ti = buildInput(inp, RULES.tick);
        step3d(g, ti);
        if (xr && ti.body) { // ロジックが動かした分だけ rig を動かす（頭の実際の動きはそのまま）
          rig.position.x += P.x - ti.body[0]; rig.position.z += P.z - ti.body[1];
        }
        void bx; void bz;
        onEvents();
        inp.pressed.clear();
        acc -= RULES.tick; simT += RULES.tick;
        if (g.phase === 'clear' || g.phase === 'over') break;
      }
      audio.music.setWalking(g.phase === 'play' && g.player.moved > 0.001 && !g.tut);
      // 12/9: 一定の 0.32 秒ごとではなく、いちばん近い敵の足が床に着いた瞬間に鳴らす（跳ねの着地・ボイランの一歩）
      { const P = g.player; const all = g.enemies.filter((e) => e.alive && e.state === 'walk'), landed = new Set(all.filter((e) => stepLanded(e)));
        const w = all.filter((e) => Math.hypot(e.x - P.x, e.z - P.z) < 14);
        if (g.phase === 'play' && !(g.player.moved > 0.001) && !g.tut && w.length) {
          const n = w.reduce((a, b) => (Math.hypot(a.x - P.x, a.z - P.z) < Math.hypot(b.x - P.x, b.z - P.z) ? a : b));
          if (landed.has(n)) { const d = new THREE.Vector3(); camera.getWorldDirection(d); const a = Math.atan2(n.x - P.x, n.z - P.z) - Math.atan2(d.x, d.z); audio.play(n.type === 'fire' ? 'enemy-step-fire' : 'enemy-step', { pan: Math.max(-1, Math.min(1, -Math.sin(a))) * 0.7, back: Math.max(0, -Math.cos(a)), far: Math.max(0, Math.min(1, (Math.hypot(n.x - P.x, n.z - P.z) - 3) / 10)), gain: Math.max(0.3, 1 - Math.hypot(n.x - P.x, n.z - P.z) / 14) }); } // 自走 158 回目: 遠い足音はこもって低く
        } }
      if (g.phase === 'clear' && g.phaseT >= RULES.clearDuration) afterClear(); // 着地・得点・CLEAR の表示を見せてから
      else if (g.phase === 'over') { g.phase = 'overShown'; setTimeout(gameOver, 1800); }
    }
    updateHud();
    updateThreat(simT);
  } else { audio.music.setWalking(false); if (threatKey || threatMesh.visible) { threatKey = ''; threatMesh.visible = false; threatCv.getContext('2d').clearRect(0, 0, threatCv.width, threatCv.height); } }
  // 視点
  if (!xr && g) {
    // 12/9: 走りの頭の上下（進んだ距離に結びつける。止まると 0.15 秒でおさまる。VR では使わない）
    const mv = Math.hypot(g.player.x - (bobS.x ?? g.player.x), g.player.z - (bobS.z ?? g.player.z)); bobS.x = g.player.x; bobS.z = g.player.z;
    if (mv > 0.002 && mv < 0.5 && g.phase === 'play') { bobS.dist += mv; bobS.still = 0; } else bobS.still += dt;
    const jb = REDUCE_MOTION ? { x: 0, y: 0 } : jogBob(bobS.dist, bobS.still);
    rig.position.set(g.player.x, 0, g.player.z); rig.rotation.set(0, 0, 0);
    camK.t += dt; const ck = REDUCE_MOTION ? { y: 0, pitch: 0 } : camKick(camK.t, camK.amp);
    // 自走 176 回目: やられると頭がはじかれ、傾きながら膝から崩れて沈む（動きを減らす設定では沈みだけを半分に）
    const dp = g.phase === 'miss' ? fpDeathPose(g.phaseT, g.player.cause, (g.lives | 0) % 2 ? -1 : 1) : null, dk = REDUCE_MOTION ? 0.5 : 1;
    camera.position.set(Math.cos(yaw) * jb.x, T.eye + jb.y + ck.y + (dp ? dp.y * dk : 0), -Math.sin(yaw) * jb.x); camera.rotation.set(pitch + ck.pitch + (dp && !REDUCE_MOTION ? dp.pitch : 0), yaw, dp && !REDUCE_MOTION ? dp.roll : 0, 'YXZ');
  }
  if (!xr && !g) { rig.position.set(0, 0, 0); }
  // 道具の位置
  // 縦長の画面では横の視野が狭く、ノズルが右へはみ出していた（12/8 画面の大きさの総当たりで発見）→ 横の視野に合わせて寄せる
  const nozX = Math.min(0.17, 0.36 * Math.tan(camera.fov * Math.PI / 360) * camera.aspect * 0.62);
  const kick = kickStep(KICK, dt); // 送気の反動（-0.3〜1 ほど）
  // 12/9: 手を少し外へ傾け（z -0.22）、指の並びが一人称の角度から読めるように。送気で手首が上へはね、少し手前へ戻る
  if (!xr) { if (world.nozzle.parent !== camera) camera.add(world.nozzle); world.nozzle.userData.hand.visible = true; world.nozzle.userData.mirror = true; world.nozzle.position.set(nozX, -0.16 + kick * 0.006, -0.36 + kick * 0.012); world.nozzle.rotation.set(0.08 + kick * 0.16, 0.12, -0.22); world.nozzle.scale.setScalar(0.65);
    // クリア時: ノズルを掲げて回す（勝ちのポーズ）
    if (g && (g.phase === 'clear' || g.phase === 'done')) { const k = Math.min(1, g.phaseT / 0.35), e = 1 - (1 - k) * (1 - k);
      world.nozzle.position.set(nozX - 0.07 * e, -0.16 + 0.17 * e + Math.sin(g.phaseT * 9) * 0.012 * e, -0.36 - 0.04 * e);
      world.nozzle.rotation.set(0.08 + 1.05 * e, 0.12, -0.25 * e + Math.sin(g.phaseT * 7) * 0.18 * e); world.nozzle.rotateZ(g.phaseT * 6 * e); }
    // 自走 176 回目: やられると手が力なく下へ落ち、ノズルが傾く（以前は構えたままだった）
    if (g && g.phase === 'miss' && !REDUCE_MOTION) { const k = smoothRange(0.1, 0.7, g.phaseT); world.nozzle.position.y -= 0.14 * k * k; world.nozzle.position.x += 0.03 * k; world.nozzle.rotation.x -= 0.7 * k; world.nozzle.rotation.z -= 0.5 * k; } world.nozzle.visible = !!g && mode === 'play'; }
  else world.nozzle.visible = true;
  if (g) {
    const handPos = new THREE.Vector3(); world.nozzle.localToWorld(handPos.copy(world.nozzle.userData.muzzle));
    const o = new THREE.Vector3(); camera.getWorldPosition(o);
    world.update(g, mode === 'play' ? acc / RULES.tick : 1, simT, mode === 'play' ? dt : 0, { aimO: o, handPos, vr: xr });
  }
  // VR: レーザー・頭が壁に入ったときの暗転・周辺暗転・ステップのフェード
  if (xr) {
    for (const h of ctrlObjs) h.laser.visible = false;
    const dh = domHand();
    if (dh && mode === 'play' && g && g.aim) {
      const k = g.act || g.aim.kind; dh.laser.visible = true;
      const len = g.aim.enemy && k !== 'dig' ? g.aim.enemyT : g.aim.cell ? Math.min(6, g.aim.cell.t) : 6;
      dh.laser.scale.set(1, 1, Math.max(0.05, len)); dh.laser.material.color.set(k === 'pump' ? 0x5fe0b5 : k === 'dig' ? 0xffc93c : 0xaaaaaa);
    }
    camera.getWorldPosition(tmp);
    const inWall = g && (isSolidAt(g.map, tmp.x, tmp.z) || !circleFree(g, tmp.x, tmp.z, 0.12));
    headFade += ((inWall ? 0.92 : 0) - headFade) * Math.min(1, dt * 12);
    let f = headFade;
    if (stepFade.t >= 0) f = Math.max(f, 1 - Math.abs(stepFade.t / (T.stepFade / 2) - 1));
    // ミス演出の終わりに暗くし、復活の移動は暗いうちに行い、そのあと明るく戻す（離れた場所への瞬間移動を見せない）
    if (g && g.phase === 'miss') f = Math.max(f, Math.min(1, Math.max(0, (g.phaseT - (RULES.missDuration - RESPAWN_FADE - 0.15)) / RESPAWN_FADE)));
    if (respawnFadeT < RESPAWN_FADE) { respawnFadeT += dt; f = Math.max(f, 1 - respawnFadeT / RESPAWN_FADE); }
    world.setFade(f);
    const moving = S.vrMove === 'smooth' && g && g.player.locoT > 0;
    world.setVignette(moving ? [0, 0.55, 0.82, 0.97][S.vrVignetteLevel | 0] : 0, S.vrVignetteLevel | 0);
    wristT += dt; if (g && (wristDirty || wristT > 0.1)) { drawWrist(simT); wristT = 0; wristDirty = false; }
    wrist.mesh.visible = !!g;
    // 手首を顔に近づけると、表示が大きくなって読みやすくなる
    if (wrist.mesh.parent) { camera.getWorldPosition(wristHead); wrist.mesh.getWorldPosition(wristPos); const near = wristPos.distanceTo(wristHead) < 0.5; const tgt = near ? 1.9 : 1.0; const k = wrist.mesh.scale.x + (tgt - wrist.mesh.scale.x) * Math.min(1, dt * 10); wrist.mesh.scale.setScalar(k);
      if (near) { const gp = new THREE.Vector3(); wrist.mesh.parent.getWorldPosition(gp); const at = gp.clone().lerp(wristHead, 0.3); at.y += 0.07; wrist.mesh.position.copy(wrist.mesh.parent.worldToLocal(at)); wrist.mesh.lookAt(wristHead); } else { wrist.mesh.position.set(0, 0.06, 0.06); wrist.mesh.rotation.set(-1.1, 0, 0); } }
    updateStepMarker();
    // 得点が増えたら、利き手のノズルのそばに小さく「+10」（照準から目を離さずに分かる）
    if (g && g.score.score !== lastScoreVR) {
      const gain = g.score.score - lastScoreVR; lastScoreVR = g.score.score;
      if (gain > 0 && gain < 100000 && domHand()) {
        const sp = textSprite('+' + gain, gain >= 300 ? '#ffe66b' : '#ffffff'); sp.scale.set(0.05 * sp.userData.aspect, 0.05, 1);
        const at = new THREE.Vector3(0, 0.06, -0.08); domHand().grip.localToWorld(at); sp.position.copy(at); scene.add(sp); handPops.push({ sp, t: 0 });
      }
    }
    for (let i = handPops.length - 1; i >= 0; i--) { const h = handPops[i]; h.t += dt; h.sp.position.y += dt * 0.08; h.sp.material.opacity = Math.max(0, 1 - h.t / 0.9); if (h.t > 0.9) { scene.remove(h.sp); h.sp.material.map.dispose(); handPops.splice(i, 1); } }
    // 大きなマップ
    bigPanel.visible = mapBig && !!g && mode === 'play';
    if (bigPanel.visible) { const c = bigCanvas.getContext('2d'); c.clearRect(0, 0, 900, 900); drawMinimap(c, g, 40, 40, 820, { full: true, yaw: headYaw(), t: simT }); bigTex.needsUpdate = true; if (!bigPanel.userData.placed) { placeInFront(bigPanel, 1.2, -0.15); bigPanel.userData.placed = true; } }
    else bigPanel.userData.placed = false;
    // 面の案内（チュートリアル中は段階の説明も）
    tutVR(dt);
    bannerT -= dt; bannerMesh.visible = bannerT > 0 && !!bannerText;
    if (bannerMesh.visible) {
      if (bannerMesh.userData.text !== bannerText) {
        const c = bannerCanvas.getContext('2d'); c.clearRect(0, 0, 1400, 300); c.fillStyle = 'rgba(14,9,7,0.85)'; c.beginPath(); c.roundRect(0, 0, 1400, 300, 40); c.fill();
        c.fillStyle = '#ffc93c'; c.font = '900 76px system-ui, "Noto Sans JP", sans-serif'; c.textAlign = 'center'; c.fillText(bannerText[0], 700, 120);
        c.fillStyle = '#fff'; c.font = '600 44px system-ui, "Noto Sans JP", sans-serif';
        { // 長い文は 2 行に折り返す（行頭に句読点を置かない）
          const t2 = bannerText[1] || ''; const lines = []; let cur = '';
          for (const ch of t2) { if (c.measureText(cur + ch).width > 1300 && !'、。！？）」'.includes(ch)) { lines.push(cur); cur = ch; } else cur += ch; }
          lines.push(cur);
          if (lines.length > 1) { // 句読点で切れるなら、真ん中にいちばん近い「、」「。」の後ろで切る
            let best = -1; [...t2].forEach((ch, i) => { if ('、。！'.includes(ch) && i < t2.length - 2 && c.measureText(t2.slice(0, i + 1)).width <= 1300 && c.measureText(t2.slice(i + 1)).width <= 1300 && (best < 0 || Math.abs(i - t2.length / 2) < Math.abs(best - t2.length / 2))) best = i; });
            if (best >= 0) { lines.length = 0; lines.push(t2.slice(0, best + 1), t2.slice(best + 1)); }
          }
          if (lines.length === 1) c.fillText(lines[0], 700, 210);
          else { c.font = '600 40px system-ui, "Noto Sans JP", sans-serif'; c.fillText(lines[0], 700, 190); c.fillText(lines.slice(1).join(''), 700, 248); }
        }
        bannerTex.needsUpdate = true; bannerMesh.userData.text = bannerText; placeInFront(bannerMesh, 1.8, 0.35);
      }
    }
    vrMenu.tick();
  } else {
    world.setFade(0); world.setVignette(0);
    const mc = $('mapc');
    if (g && mode === 'play') { mc.classList.toggle('big', mapBig); const c = mc.getContext('2d'); c.clearRect(0, 0, mc.width, mc.height); drawMinimap(c, g, 24, 30, mc.width - 48, { full: mapBig, yaw, t: simT }); }
  }
  if (!g) { idleScene(now / 1000); updateCast(now / 1000); }
  renderer.render(scene, camera);
  if (cast && cast.on && !inXR() && cast.grp.parent === cast.anchor) { renderer.autoClear = false; renderer.clearDepth(); renderer.render(cast.castScene, camera); renderer.autoClear = true; }
  frameMs = frameMs * 0.95 + (performance.now() - t0) * 0.05;
  fpsN++; if (now - fpsT > 500) { fps = Math.round(fpsN * 1000 / (now - fpsT)); fpsN = 0; fpsT = now;
    if ((S.showFps || DEBUG) && g) { const sz = renderer.getDrawingBufferSize(new THREE.Vector2()); $('h-diff').textContent = `${fps}fps · CPU ${frameMs.toFixed(1)}ms · ${sz.x}×${sz.y} · ${renderer.info.render.calls} draws`; } }
});

// ---------- キャラクター紹介（3D・VR）: 本物の 3D モデルをメニューの上に並べ、しぐさを順に見せる ----------
const CAST3D = [
  { name: 'ポンプ隊員（あなた）', line: '手元のノズルで土を掘り、空気で敵をふくらませる。' },
  { name: 'プクモ（ついせきがた）', line: '道をたどって追う地底っ子。砂になって土をすり抜ける。' },
  { name: 'ボイラン（かえんがた）', line: 'ねぼすけな釜。目がすわったら、向いた方へ炎をはく。' },
];
let cast = null;
function castScreen() {
  if (!cast) {
    const grp = new THREE.Group(), noz = makeHero(), ch = makeChaser(), fi = makeFire();
    noz.scale.setScalar(0.42); noz.position.set(-0.8, 0, 0);
    ch.scale.setScalar(0.42); ch.position.set(0, 0, 0); fi.scale.setScalar(0.38); fi.position.set(0.8, 0, 0);
    const lamp = new THREE.PointLight(0xfff0d8, 6, 6, 1.5); lamp.position.set(0, 1.2, 1.2);
    grp.add(noz, ch, fi, lamp, new THREE.HemisphereLight(0xffeedd, 0x302018, 0.9));
    // 通常 3D では人形だけの場面を、坑道を描いた後に奥行きだけ消して重ねて描く（狭い坑道の壁に埋もれず、人形どうしの前後は正しい）
    const castScene = new THREE.Scene(), anchor = new THREE.Group(); castScene.add(anchor);
    cast = { grp, noz, ch, fi, on: false, castScene, anchor };
  }
  cast.on = true;
  const back = () => { cast.on = false; cast.grp.removeFromParent(); titleScreen(); };
  show({ kicker: 'CHARACTERS', title: 'キャラクター紹介', text: CAST3D.map((c) => `${c.name}\n　${c.line}`).join('\n'),
    items: [{ label: '戻る', back: true, action: back }], onBack: back });
}
function updateCast(t) {
  if (!cast || !cast.on) return;
  const head = new THREE.Vector3(); camera.getWorldPosition(head);
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
  if (inXR()) { // VR: メニューの板の上に 3 つ並べ、こちらを向かせる
    if (cast.grp.parent !== scene) scene.add(cast.grp);
    cast.noz.visible = true; cast.noz.position.set(-0.8, 0, 0); cast.ch.position.set(0, 0, 0); cast.fi.position.set(0.8, 0, 0);
    const mp = new THREE.Vector3(); vrMenu.mesh.getWorldPosition(mp); cast.grp.position.copy(mp).add(new THREE.Vector3(0, 0.72, 0));
    cast.grp.lookAt(head.x, cast.grp.position.y, head.z);
  } else { // 通常 3D: 画面のメニューの左右（カメラに固定）。手元のノズルはプレイ中に見えるので出さない
    if (cast.grp.parent !== cast.anchor) cast.anchor.add(cast.grp);
    camera.updateMatrixWorld(); camera.matrixWorld.decompose(cast.anchor.position, cast.anchor.quaternion, cast.anchor.scale);
    const d = 1.5, half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect * d;
    cast.grp.position.set(0, 0, 0); cast.grp.rotation.set(0, 0, 0); cast.noz.visible = true;
    cast.noz.position.set(-half * 0.72, -0.42, -d); cast.ch.position.set(half * 0.76, 0.02, -d); cast.fi.position.set(half * 0.76, -0.5, -d);
  }
  const ph = Math.floor(t / 2.2) % 3, k = t % 2.2; // しぐさ: 0 待機・1 歩く・2 見せ場（膨らむ／炎の溜め）
  poseEnemy(cast.ch, { state: ph === 0 ? 'wait' : 'walk', anim: t, t: k }, ph === 2 ? 0.45 + 0.4 * Math.abs(Math.sin(t * 1.4)) : 0, false, t, [Math.sin(t), 0]);
  poseEnemy(cast.fi, { state: ph === 0 ? 'wait' : ph === 1 ? 'walk' : 'charge', anim: t, t: k }, 0, false, t, [0, 0]);
  poseHero(cast.noz, ph === 0 ? 'wait' : ph === 1 ? 'walk' : 'pump', t);
  // 画面の端に置いても横顔にならないよう、それぞれカメラの方へ向けてから軽く揺らす
  const faceY = (o) => (inXR() ? 0 : Math.atan2(-o.position.x, -o.position.z));
  // 自走 140 回目: 歩く間はその場で小さな円を 1 周歩く（足踏みのまま靴が床を滑って見えていた）。体の進みは脚の角度から逆算
  const nsc = (inXR() ? 0.52 : 0.6) * (inXR() ? 1 : 0.8);
  let yawT = faceY(cast.noz) + Math.sin(t * 0.5) * 0.25;
  if (ph === 1) { const w = heroCastWalk(t, t - k, 2.2, inXR() ? 1 : -1); /* 通常 3D はメニューの板と反対の左へ回る */ cast.noz.position.x += w.x * nsc; cast.noz.position.z += w.z * nsc; yawT = w.yaw; }
  const cdt = cast.lt === undefined || t < cast.lt || t - cast.lt > 0.2 ? 1 : 1 - Math.exp(-(t - cast.lt) / 0.08); cast.lt = t;
  if (cast.nYaw === undefined) cast.nYaw = yawT;
  const dY = Math.atan2(Math.sin(yawT - cast.nYaw), Math.cos(yawT - cast.nYaw)); cast.nYaw += dY * cdt; // 近い回り方で向きを寄せる
  cast.noz.rotation.y = cast.nYaw; cast.ch.rotation.y = faceY(cast.ch) + Math.sin(t * 0.7) * 0.3; cast.fi.rotation.y = faceY(cast.fi) - Math.sin(t * 0.6) * 0.3;
  const sc = inXR() ? 1 : 0.8; cast.ch.scale.setScalar(0.42 * sc); cast.fi.scale.setScalar(0.38 * sc); cast.noz.scale.setScalar((inXR() ? 0.52 : 0.6) * sc);
}

// タイトルの背景: 最初の面をゆっくり見回す
let idleG = null;
function idleScene(t) {
  if (!idleG) { idleG = createGame3D({ difficulty: 'easy' }); idleG.phase = 'play'; }
  if (!inXR()) { rig.position.set(idleG.player.x, 0, idleG.player.z); camera.position.set(0, T.eye, 0); camera.rotation.set(-0.05, idleG.player.yaw + (cast && cast.on ? 0 : Math.sin(t * 0.2) * 0.8), 0, 'YXZ'); } // 紹介中は坑道の奥を向いて止める（モデルが壁に埋もれない）
  const o = new THREE.Vector3(); camera.getWorldPosition(o);
  world.update(idleG, 1, t, 1 / 60, { aimO: o, handPos: null });
}

// ---------- VR メニューの操作（レーザー＋トリガー、スティック上下＋A） ----------
let menuStickArmed = true;
function vrMenuInput(dt) {
  // 一時停止・マップのボタン（システム予約ボタンは使わない）。A/X = buttons[4]、B/Y = buttons[5]
  for (const h of [hands.left, hands.right]) {
    if (!h) continue;
    const a = edge(h, 'a', btn(h, 4)), b = edge(h, 'b', btn(h, 5));
    if (mode === 'play') { if (b) pause(); else if (a) mapBig = !mapBig; }
    else if (vrMenu.open && b) vrMenu.back();
  }
  if (!vrMenu.open) { for (const h of ctrlObjs) if (h.src) h.prev.trig = btn(h, 0); return; }
  let hovered = -1;
  for (const h of ctrlObjs) {
    if (!h.src) continue;
    const o = new THREE.Vector3(), q = new THREE.Quaternion(); h.ctrl.getWorldPosition(o); h.ctrl.getWorldQuaternion(q);
    const d = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const hit = vrMenu.pick(o, d);
    h.laser.visible = true; h.laser.scale.z = hit ? o.distanceTo(hit.point) : 1.5; h.laser.material.color.set(hit && hit.idx !== -1 ? 0xffc93c : 0xffffff);
    if (hit && hit.idx !== -1) hovered = hit.idx;
    if (edge(h, 'trig', btn(h, 0)) && hit && hit.idx !== -1) vrMenu.activate(hit.idx, hit.side);
  }
  vrMenu.setHover(hovered);
  // スティック上下で選び、A（どちらの手でも）で決定
  let sy = 0; for (const h of [hands.left, hands.right]) { const [, y] = axes(h); if (Math.abs(y) > Math.abs(sy)) sy = y; }
  if (menuStickArmed && Math.abs(sy) > 0.7) { vrMenu.move(sy > 0 ? 1 : -1); menuStickArmed = false; }
  if (Math.abs(sy) < 0.3) menuStickArmed = true;
  for (const h of [hands.left, hands.right]) if (h && h.prev.a && !h.prev.aUsed) { h.prev.aUsed = true; vrMenu.activate(vrMenu.focus, 1); }
  for (const h of [hands.left, hands.right]) if (h && !h.prev.a) h.prev.aUsed = false;
}

// ---------- WebXR の開始・終了 ----------
let xrSupported = false;
async function enterVR() {
  if (!navigator.xr) { toast('このブラウザは WebXR に対応していません'); return; }
  try {
    await ensureAudio();
    const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
    session.addEventListener('end', onXREnd);
    session.addEventListener('visibilitychange', () => { if (session.visibilityState !== 'visible') { if (mode === 'play') pause(); audio.suspend(); } else audio.resume(); });
    await renderer.xr.setSession(session);
    try { renderer.xr.setFoveation(quality === 'high' ? 0.3 : 0.6); } catch {}
    try { if (session.updateTargetFrameRate && session.supportedFrameRates && [...session.supportedFrameRates].includes(72)) await session.updateTargetFrameRate(72); } catch {}
    rig.rotation.set(0, 0, 0); camera.position.set(0, 0, 0); camera.rotation.set(0, 0, 0);
    input.reset();
    xrInfo(session);
    setTimeout(() => { if ((mode === 'play' || mode === 'paused') && g) { placeAtStart([g.player.x, g.player.z]); mode = 'play'; pause(); } else titleScreen(); }, 300);
  } catch (e) {
    toast('VR を開始できませんでした: ' + (e && e.message || e), 4000);
  }
}
// 実際の片眼レンダーサイズ（パネル解像度とは別）を記録する
function xrInfo(session) {
  setTimeout(() => {
    const l = (renderer.xr.getBaseLayer && renderer.xr.getBaseLayer()) || session.renderState.baseLayer;
    if (!l) return;
    const w = l.framebufferWidth || l.textureWidth * 2, h = l.framebufferHeight || l.textureHeight;
    window.__xrInfo = { framebuffer: [w, h], perEye: [w / 2, h], frameRate: session.frameRate || null, scale: quality === 'high' ? 1.2 : 1.0 };
    if (DEBUG || S.showFps) toast(`VR 描画 片眼 ${w / 2}×${h}${session.frameRate ? '・' + session.frameRate + 'Hz' : ''}`, 5000);
  }, 1200);
}
function onXREnd() {
  // VR を出たら安全に一時停止し、入力を初期化して HTML のメニューへ
  vrMenu.hide(); bigPanel.visible = false; bannerMesh.visible = false;
  rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
  for (const h of ctrlObjs) { h.prev = {}; }
  input.reset();
  // 'end' の時点ではまだ isPresenting が true のため、そのまま pause() すると一時停止のメニューが VR の板に出て、
  // 画面には何も出ない（12/8 VR の出入りの繰り返し試験で発見）。セッションが閉じきってから HTML に出す
  const toHtml = () => {
    if (inXR()) { setTimeout(toHtml, 30); return; }
    vrMenu.hide();
    // 終了の途中（コントローラーの切断・追跡の喪失）で VR 用に作られた一時停止は、HTML 用に作り直す（「VR に戻る」を出す）
    if (mode === 'play' || mode === 'paused') { mode = 'play'; pause(); } else if (lastScreen) show(lastScreen); else titleScreen();
    resize();
  };
  setTimeout(toHtml, 0);
}
if (navigator.xr && navigator.xr.isSessionSupported) {
  navigator.xr.isSessionSupported('immersive-vr').then((ok) => { xrSupported = ok; if (mode === 'menu' && !g) titleScreen(); if (WANT_VR && !ok) toast('このブラウザでは VR を使えません。通常の 3D で遊べます', 4000); }).catch(() => {});
} else if (WANT_VR) toast('このブラウザは WebXR に対応していません。通常の 3D で遊べます', 4000);

// タブ非表示・フォーカス喪失で一時停止
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (mode === 'play' && !inXR()) pause(); if (!inXR()) audio.suspend(); } });
addEventListener('blur', () => { if (mode === 'play' && !inXR()) pause(); });

if (DEBUG) {
  window.__game = () => g; window.__world = world; window.__renderer = renderer; window.__camera = camera; window.__vr = { vrMenu, hands, ctrlObjs }; window.__look = (y, p = 0) => { yaw = y; pitch = p; }; window.__audio = audio; window.__kick = KICK;
  addEventListener('keydown', (e) => { if (!g || mode !== 'play') return; if (e.code === 'KeyN') for (const en of g.enemies) en.alive = false; if (e.code === 'KeyI') { g.player.guard = 9999; toast('無敵'); } });
}
window.__credit = CREDIT;
applyFov();
titleScreen();
