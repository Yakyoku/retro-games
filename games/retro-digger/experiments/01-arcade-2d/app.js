// 2D アーケードモード: 画面遷移（難易度・ステージ選択 → チュートリアル → プレイ → 結果 → 次の面 → 全クリア）、HUD、保存、音
import { drawHero, drawChaser, drawFire } from '../../shared/sprites2d.js';
import { createGame2D, createTutorial2D, step, nextStage, TUTORIAL_STEPS_2D } from '../../shared/game2d.js';
import { createRenderer2D } from '../../shared/render2d.js';
import { createInput } from '../../shared/input.js';
import { installTouch } from '../../shared/touch.js';
import { createMenu, CREDIT, onDprChange } from '../../shared/ui.js';
import { installNoZoom } from '../../shared/no-zoom.js';
import { makeFrameClock } from '../../shared/frame-clock.js';
import { loadAudio, EVENT_SFX } from '../../shared/audio-safe.js';
import { DIFFICULTIES, DIFFICULTY_IDS, RULES } from '../../shared/config.js';
import { STAGES_2D } from '../../shared/stages.js';
import { makeScore, stepLanded } from '../../shared/rules.js';
import * as save from '../../shared/save.js';

const DEBUG = /[?&]debug=1/.test(location.search);
const cv = document.getElementById('cv');
const $ = (id) => document.getElementById(id);
const hud = $('hud');
const S = save.settings();
const input = createInput();
const audio = await loadAudio(S);
const menu = createMenu(document.body, { onSound: (n) => audio.play(n) });
const renderer = createRenderer2D(cv);
const touch = installTouch(input, { onPause: () => { if (mode === 'play') pause(); else input.tap('back'); }, floating: () => S.touchFloat });
$('loading').remove();

let hitStop = 0; // 破裂・複数撃破の瞬間の一瞬の静止（秒）
let mode = 'menu';     // 'menu' | 'play' | 'paused'
let g = null;          // 現在のゲーム
let run = null;        // { kind: 'run'|'practice'|'tutorial', difficulty }
let acc = 0, lastT = 0, simT = 0;
const clock = makeFrameClock();
let unlocked = false;

installNoZoom(() => { if (g) renderer.layout(g); });

async function ensureAudio() { if (unlocked) return; unlocked = true; try { await audio.unlock(); } catch {} }
addEventListener('pointerdown', ensureAudio, { capture: true });
addEventListener('keydown', ensureAudio, { capture: true });

function toast(t, ms = 1600) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove('on'), ms); }
const diffName = () => DIFFICULTIES[S.difficulty].label;
const recKey = (kind) => save.recordKey('2d', run ? run.difficulty : S.difficulty, kind === 'practice' ? 'practice' : 'run');

// ---------------- 画面 ----------------
function titleScreen() {
  mode = 'menu'; hud.hidden = true; audio.music.start('title'); audio.amb.stop();
  const hi = save.getRecord(save.recordKey('2d', S.difficulty, 'run')).hi;
  menu.show({
    kicker: 'ARCADE 2D', title: '地底探検：ポンプ・パトロール', credit: true,
    text: `地面の断面を掘り進み、ポンプで敵を膨らませて倒す。岩の支えを掘れば、まとめて落とせる。\n通しプレイのハイスコア（${diffName()}）: ${hi.toLocaleString()}`,
    items: [
      ...(!S.tutorialDone['2d'] ? [{ label: 'はじめて遊ぶ', sub: '遊び方（約 1 分）を試してから、そのまま 1 面へ', action: () => startRun('run') }] : []),
      { label: '難易度', kind: 'choice', get: () => S.difficulty, set: (v) => { save.setSetting('difficulty', v); titleScreen(); },
        options: DIFFICULTY_IDS.map((id) => ({ value: id, label: DIFFICULTIES[id].label })), sub: '残機・膨らませる回数・予兆の長さが変わる' },
      ...(S.tutorialDone['2d'] ? [{ label: '通しプレイ', sub: '1〜6 面を続けて遊ぶ（記録に残る）', action: () => startRun('run') }] : []),
      { label: '練習（ステージ選択）', sub: 'クリアした面までを選んで練習（記録は通しプレイと別）', action: practiceScreen },
      { label: '遊び方（チュートリアル）', sub: '掘る・ポンプ・落石を順番に試す', action: () => startTutorial(null) },
      { label: 'キャラクター紹介', sub: '主人公と 2 種類の敵', action: castScreen },
      { label: '記録', sub: '難易度ごとの最高点', action: () => recordsScreen('2d', titleScreen) },
      { label: '操作方法', action: helpScreen },
      { label: '設定', action: () => settingsScreen(titleScreen) },
      { label: 'トップページへ戻る', back: true, action: () => { location.href = '../../'; } },
    ],
    onBack: () => { location.href = '../../'; },
  });
}
function practiceScreen() {
  const n = DEBUG ? 6 : save.unlocked('2d', S.difficulty);
  menu.show({
    kicker: 'PRACTICE · ' + diffName(), title: '練習するステージ',
    items: [...STAGES_2D.map((st, i) => ({ label: `${i + 1}. ${st.name}`, sub: i < n ? st.goal : 'まだ選べません（通しプレイか、ひとつ前の面をクリア）', disabled: i >= n, action: () => startRun('practice', i) })),
      { label: '戻る', back: true, action: titleScreen }],
    onBack: titleScreen,
  });
}
// キャラクター紹介: 3 人を動く絵と名前・ひとことで（しぐさが順に切り替わる）
const CAST = [
  { name: 'ポンプ隊員', role: 'しゅじんこう', line: '黄色いヘルメットとヘッドランプがめじるし。背中のタンクの空気で、どんな相手もふくらませる。', color: '#ffcf2e' },
  { name: 'プクモ', role: 'ついせきがた', line: 'ふたばの触角をゆらす、まんまるの地底っ子。道をたどって追いかけ、ときどき砂になって土をすり抜ける。', color: '#5fe0b5' },
  { name: 'ボイラン', role: 'かえんがた', line: '頭のえんとつがじまんの、ねぼすけな釜。目がすわったら要注意。向いた方へ炎をはく。', color: '#ff7a3a' },
];
function castScreen() {
  const cards = CAST.map((c, i) => `<div style="display:grid;grid-template-columns:120px 1fr;gap:12px;align-items:center;margin:8px 0"><canvas data-cast="${i}" width="240" height="200" style="width:120px;height:100px;border-radius:14px;background:#1a0f0a"></canvas><div><b style="color:${c.color};font-size:1.15em">${c.name}</b>　<span style="color:#b9a99a;font-size:.85em">${c.role}</span><br>${c.line}</div></div>`).join('');
  menu.show({ kicker: 'CHARACTERS', title: 'キャラクター紹介', wide: true, html: true, text: cards,
    items: [{ label: '戻る', back: true, action: titleScreen }], onBack: titleScreen });
  const cvs = [...document.querySelectorAll('canvas[data-cast]')];
  (function anim(now) {
    if (!cvs[0] || !cvs[0].isConnected) return;
    const t = now / 1000, ph = Math.floor(t / 2.2) % 3; // しぐさ: 0 ふつう・1 動き・2 見せ場
    cvs.forEach((cv, i) => {
      const x = cv.getContext('2d'); x.clearRect(0, 0, 240, 200);
      x.fillStyle = '#2a1a10'; x.fillRect(0, 130, 240, 70);
      if (i === 0) drawHero(x, 120, 110, 120, { face: 'right', moving: ph === 1, walk: t, pumping: ph === 2 ? (t * 3.3) % 1 : -1 }, t);
      if (i === 1) drawChaser(x, 120, 112, 120, { state: ph === 2 ? 'inflated' : 'walk', anim: t, face: 'right', amt: ph === 2 ? 0.45 + 0.45 * Math.abs(Math.sin(t * 1.4)) : 0, look: [Math.sin(t), 0], t: 0 }, t);
      if (i === 2) drawFire(x, 120, 112, 120, { state: ph === 1 ? 'charge' : ph === 2 ? 'breath' : 'walk', anim: t, face: 'right', amt: 0, look: [1, 0], t: (t % 2.2) }, t);
    });
    requestAnimationFrame(anim);
  })(performance.now());
}
// 記録の一覧（このモードの難易度ごとの通しプレイ・練習の最高点と到達面）
function recordsScreen(mode, back) {
  const kinds = [['run', '通しプレイ'], ['practice', '練習']];
  const modes = mode === '2d' ? [['2d', '']] : [['3d', '通常 3D'], ['vr-step', 'VR 快適'], ['vr-smooth', 'VR スムーズ']];
  let rows = '';
  for (const [m, ml] of modes) for (const id of DIFFICULTY_IDS) {
    const cells = kinds.map(([k]) => { const key = m.startsWith('vr') ? save.recordKey('vr', id, k, m.slice(3)) : save.recordKey(m, id, k); const r = save.getRecord(key); return r.hi ? `${r.hi.toLocaleString()}<span style="color:#b9a99a;font-size:.8em">（${r.stage} 面）</span>` : '<span style="color:#6f625a">—</span>'; });
    rows += `<tr><td>${ml ? ml + '・' : ''}${DIFFICULTIES[id].label}</td><td style="text-align:right">${cells[0]}</td><td style="text-align:right">${cells[1]}</td></tr>`;
  }
  menu.show({ kicker: 'RECORDS', title: '記録', wide: true, html: true,
    text: `<table><tr><td></td><td style="text-align:right;color:#ffc93c">通しプレイ</td><td style="text-align:right;color:#ffc93c">練習</td></tr>${rows}</table>\n記録はこのブラウザの中だけに保存されます（ほかの端末とは共有しません）。`,
    items: [{ label: '戻る', back: true, action: back }], onBack: back });
}
// 案内文を入力機器に合わせて言い換える（キーボード・ゲームパッド・タッチ）
function devText(text, dev) {
  if (dev === 'gamepad') return text.replace('方向キー', '十字キー（左スティック）').replace('（Space）', '（A ボタン）');
  if (dev === 'touch') return text.replace('方向キー', '左のパッド').replace('（Space）', '（右の「ポンプ」ボタン）');
  return text;
}
function helpScreen() {
  menu.show({ kicker: 'HOW TO PLAY', title: '操作方法', wide: true, html: true,
    text: '<table>' +
      '<tr><td>移動</td><td>矢印キー／WASD　・　十字キー／左スティック　・　画面左のパッド</td></tr>' +
      '<tr><td>ポンプ</td><td>Space／J　・　A ボタン（RT でも可）　・　右の「ポンプ」ボタン<br>連打でも長押しでも、送気は 0.3 秒ごと</td></tr>' +
      '<tr><td>一時停止</td><td>Escape／P　・　メニューボタン　・　右上の II</td></tr>' +
      '<tr><td>メニュー</td><td>上下で選ぶ・Enter／A で決定・Backspace／B で戻る・左右で値を変える</td></tr>' +
      '</table>\n<b>ルール</b>　膨らんで止まっている敵には触れても平気。ポンプを外すと 1 秒後から縮み始める。' +
      '岩の真下を掘って離れると、揺れてから落ちる（落下中の岩は自分にも当たる）。揺れている岩の下には、落ちる道筋（赤い帯）と止まる位置（赤い線）が出る。火炎型は向きを決めて溜めてから炎を吐く。炎は土で止まる。黒い岩盤（5 面）は掘れないが炎の盾になる。',
    items: [{ label: '戻る', back: true, action: titleScreen }], onBack: titleScreen });
}
function settingsScreen(back) {
  const vol = (k, label) => ({ label, kind: 'slider', get: () => S.vol[k], set: (v) => { S.vol[k] = v; save.persist(); audio.setVolumes(S.vol); }, step: 0.1 });
  menu.show({ kicker: 'SETTINGS', title: '設定',
    items: [vol('master', '全体の音量'), vol('bgm', '音楽'), vol('sfx', '効果音'), vol('amb', '環境音（洞窟の気配）'),
      { label: '消音', kind: 'toggle', get: () => S.muted, set: (v) => { save.setSetting('muted', v); audio.setMuted(v); } },
      { label: 'タッチのパッド', kind: 'choice', get: () => S.touchFloat, set: (v) => save.setSetting('touchFloat', v), options: [{ value: false, label: '固定' }, { value: true, label: '浮き（指を置いた所が中心）' }] },
      { label: 'FPS を表示', kind: 'toggle', get: () => S.showFps, set: (v) => save.setSetting('showFps', v) },
      { label: 'チュートリアルをもう一度見る', sub: '次の通しプレイの前に表示', action: () => { S.tutorialDone['2d'] = false; save.persist(); toast('次の通しプレイの前に表示します'); } },
      { label: '戻る', back: true, action: back }],
    foot: save.saveStatus === 'unavailable' ? 'このブラウザでは保存できません（設定はこのページを閉じるまで有効）' : '設定と記録はこのブラウザの中に保存されます',
    onBack: back });
}

// ---------------- プレイ ----------------
function startRun(kind, stageIndex = 0) {
  run = { kind, difficulty: S.difficulty, startStage: stageIndex };
  if (kind === 'run' && !S.tutorialDone['2d']) { startTutorial(() => startRun(kind, stageIndex)); return; }
  g = createGame2D({ difficulty: S.difficulty, stageIndex, score: makeScore(), seed: (Date.now() & 0xffff) });
  beginStage();
}
function startTutorial(after) {
  run = { kind: 'tutorial', difficulty: S.difficulty, after };
  g = createTutorial2D({ difficulty: 'easy', score: makeScore() });
  beginStage();
}
async function beginStage() {
  menu.hide(); hud.hidden = false; mode = 'play'; input.reset(); touch.reset();
  renderer.layout(g);
  updateHud(true);
  const theme = STAGES_2D[g.stageIndex] ? STAGES_2D[g.stageIndex].theme : 'soil';
  audio.music.stop();
  audio.amb.start(g.tut ? 'soil' : theme);
  if (!g.tut) { g.holdStart = true; await audio.jingle('start'); g.holdStart = false; }
  if (g.tut) audio.music.start('tutorial'); else audio.music.start('stage-' + theme);
}
function pause() {
  if (mode !== 'play') return;
  mode = 'paused'; audio.suspend(); input.reset(); touch.reset();
  menu.show({ kicker: 'PAUSE', title: '一時停止', credit: true,
    items: [
      { label: '続ける', action: resume },
      { label: '設定', action: () => settingsScreen(() => { mode = 'play'; pause(); }) },
      ...(g.tut ? [{ label: 'チュートリアルを飛ばす', action: finishTutorial }] : [{ label: 'この面をやり直す', sub: run.kind === 'run' ? '通しプレイでは得点を 0 からやり直します' : '', action: retryStage }]),
      { label: 'タイトルへ', back: true, action: () => { audio.resume(); audio.music.stop(); titleScreen(); } },
    ], onBack: resume });
}
function resume() { menu.hide(); mode = 'play'; input.reset(); audio.resume(); lastT = 0; }
function retryStage() {
  audio.resume();
  const st = g.stageIndex;
  g = createGame2D({ difficulty: run.difficulty, stageIndex: st, score: makeScore(), seed: (Date.now() & 0xffff) });
  beginStage();
}
function finishTutorial() {
  S.tutorialDone['2d'] = true; save.persist(); audio.resume();
  const after = run.after;
  if (after) after(); else titleScreen();
}

function onEvents(g) {
  for (const e of g.events) {
    const name = EVENT_SFX[e.type];
    const pan = e.enemy ? Math.max(-1, Math.min(1, (e.enemy.x - g.board.cols / 2) / (g.board.cols / 2))) * 0.6 : 0;
    if (name) audio.play(name, { pan, stage: e.stage || (e.count | 0) });
    if (e.type === 'pop' || e.type === 'rock-crush') audio.play('score-pop');
    if (e.type === 'miss') { audio.music.stop(); audio.jingle('miss'); }
    if (e.type === 'respawn') audio.music.start('stage-' + g.board.theme);
    if (e.type === 'clear') { audio.music.stop(); if (!g.tut) audio.jingle('clear'); }
    if (e.type === 'pop') hitStop = Math.max(hitStop, 0.06);
    if (e.type === 'rock-crush') hitStop = Math.max(hitStop, 0.05 + 0.03 * (e.count || 1));
    if (e.type === 'gameover') { audio.music.stop(); audio.jingle('gameover'); }
    if (e.type === 'extra') toast('残機が 1 つ増えた！');
    if (e.type === 'pump-blocked' && (window.__blockedHint = (window.__blockedHint || 0) + 1) <= 2) toast('ポンプは土を通らない。敵と同じ通路から狙おう', 2600);
    if (e.type === 'hurry') { toast('いそげ！ 敵が速くなった'); audio.play('hurry'); audio.music.setTempo(1.2); }
    if (e.type === 'last-one') { toast('のこり 1 体！'); audio.play('last-one'); }
    if (e.type === 'miss-soft') toast('あぶない！ 開始位置に戻ります');
  }
}

function afterClear() {
  if (g.tut) {
    menu.show({ kicker: 'TUTORIAL', title: 'チュートリアル完了', text: 'これで基本はばっちり。本番の敵は道をたどって追いかけ、ときどき土を通り抜ける（その前に体が揺れて砂の輪郭になる）。',
      items: [{ label: run.after ? '通しプレイを始める' : 'タイトルへ', action: finishTutorial }], onBack: finishTutorial });
    mode = 'menu'; return;
  }
  const kind = run.kind; const idx = g.stageIndex;
  save.unlock('2d', run.difficulty, idx + 2);
  mode = 'menu';
  if (kind === 'practice') {
    const better = save.submitRecord(recKey('practice'), g.score.score, idx + 1);
    menu.show({ kicker: 'PRACTICE CLEAR', hero: 'win', confetti: better, title: `${idx + 1}. ${STAGES_2D[idx].name} クリア`, text: `得点 ${g.score.score.toLocaleString()}${better ? '\n練習の最高記録を更新！' : ''}`,
      items: [
        ...(idx + 1 < 6 ? [{ label: `次の面（${idx + 2}. ${STAGES_2D[idx + 1].name}）を練習`, action: () => startRun('practice', idx + 1) }] : []),
        { label: 'もう一度', action: () => startRun('practice', idx) }, { label: 'タイトルへ', back: true, action: titleScreen }], onBack: titleScreen });
    return;
  }
  if (idx + 1 >= STAGES_2D.length) {
    const better = save.submitRecord(recKey('run'), g.score.score, 6);
    audio.jingle(better ? 'highscore' : 'allclear');
    menu.show({ kicker: 'ALL CLEAR', hero: 'win', title: '全 6 面クリア！', credit: true, confetti: true,
      text: `${diffName()}　最終得点 ${g.score.score.toLocaleString()}　残機 ${g.lives}${better ? '\nハイスコア更新！' : ''}`,
      items: [{ label: '新しく挑戦する', action: () => startRun('run') }, { label: 'タイトルへ', back: true, action: titleScreen }], onBack: titleScreen });
    return;
  }
  menu.show({ kicker: `STAGE ${idx + 1} CLEAR`, hero: 'win', title: `${STAGES_2D[idx].name} クリア`,
    text: `得点 ${g.score.score.toLocaleString()}（クリア +${RULES.score.clear}）　残機 ${g.lives}\n次: ${idx + 2}. ${STAGES_2D[idx + 1].name}`,
    items: [{ label: '次の面へ', action: () => { nextStage(g); beginStage(); } }, { label: 'タイトルへ（記録して終わる）', back: true, action: () => { save.submitRecord(recKey('run'), g.score.score, idx + 1); titleScreen(); } }],
    onBack: () => {} });
}
function gameOver() {
  mode = 'menu';
  const better = run.kind === 'tutorial' ? false : save.submitRecord(recKey(run.kind), g.score.score, g.stageIndex);
  menu.show({ kicker: 'GAME OVER', hero: 'lose', title: 'ゲームオーバー', confetti: better, text: `得点 ${g.score.score.toLocaleString()}　${g.stageIndex + 1} 面まで${better ? '\nハイスコア更新！' : ''}`,
    items: [{ label: '新しく挑戦する', sub: '得点を 0 から', action: () => startRun(run.kind, run.kind === 'practice' ? g.stageIndex : 0) }, { label: 'タイトルへ', back: true, action: titleScreen }],
    onBack: titleScreen });
}

// ---------------- HUD ----------------
let hudCache = '';
function updateHud(force) {
  if (!g) return;
  const hi = Math.max(g.score.score, save.getRecord(recKey(run.kind)).hi);
  const step = g.tut ? TUTORIAL_STEPS_2D[g.tut.step] : null;
  const dev = input.device;
  const goal = g.tut ? devText(step.text, dev)
    : g.phase === 'ready' ? g.board.goal : '';
  const key = [g.score.score, hi, g.lives, g.stageIndex, goal].join('|');
  if (!force && key === hudCache) return;
  hudCache = key;
  $('h-score').textContent = g.score.score.toLocaleString();
  $('h-hi').textContent = hi.toLocaleString();
  $('h-lives').innerHTML = '<i></i>'.repeat(Math.min(8, g.lives));
  $('h-stage').textContent = g.tut ? 'TUTORIAL' : `STAGE ${g.stageIndex + 1} / 6`;
  $('h-sname').textContent = g.tut ? 'れんしゅう' : g.board.name;
  $('h-diff').textContent = (run.kind === 'practice' ? '練習・' : '') + DIFFICULTIES[run.difficulty].label;
  // 縦長の画面では下の情報の帯に同じ目標が出ているので、下の吹き出しは出さない（帯に重なる）
  $('h-goal').textContent = renderer.hasStrip && !g.tut ? '' : goal;
  // 縦長の画面のチュートリアル: 説明の吹き出しを下の帯にぴったり重ねる（帯の半分に掛かって敵の数を隠していた）
  const sr = g.tut && renderer.stripRect(), gs = $('h-goal').style;
  if (sr) Object.assign(gs, { left: sr.x + sr.w / 2 + 'px', bottom: (innerHeight - sr.y - sr.h) + 'px', width: sr.w + 'px', maxWidth: 'none', minHeight: sr.h + 'px', borderRadius: '14px', display: goal ? 'flex' : 'none', alignItems: 'center', justifyContent: 'center', background: 'rgb(12,8,6)', fontSize: Math.max(13, Math.min(17, sr.h / 4.2)) + 'px' });
  else for (const k of ['left', 'bottom', 'width', 'maxWidth', 'minHeight', 'borderRadius', 'display', 'alignItems', 'justifyContent', 'background', 'fontSize']) gs[k] = '';
}

// ---------------- ループ ----------------
let fpsN = 0, fpsT = 0, fps = 0;
function frame(now) {
  requestAnimationFrame(frame);
  input.poll();
  const inp = input.read();
  const dt = clock(now);
  if (menu.open) menu.handle(inp);
  if (mode === 'play' && g) {
    if (inp.pressed.has('pause') || inp.pressed.has('back') && input.device === 'gamepad') { pause(); }
    else if (!g.holdStart) {
      if (hitStop > 0) { hitStop -= dt; acc = 0; } else acc = Math.min(acc + dt, 0.25);
      while (acc >= RULES.tick) {
        step(g, inp); acc -= RULES.tick; simT += RULES.tick;
        onEvents(g);
        inp.pressed.clear();
        if (g.phase !== 'play' && g.phase !== 'ready' && g.phase !== 'miss') break;
      }
      audio.music.setWalking(g.phase === 'play' && g.player.moving && !g.tut);
      // 止まっている間は、歩いている敵の足音が聞こえる（原作の「停止時はモンスター歩行音」にならう）
      // 12/9: 一定の 0.32 秒ごとではなく、いちばん近い敵の足が床に着いた瞬間に鳴らす（跳ねの着地・ボイランの一歩）
      { const w = g.enemies.filter((e) => e.alive && e.state === 'walk'), landed = new Set(w.filter((e) => stepLanded(e)));
        if (g.phase === 'play' && !g.player.moving && !g.tut && w.length) {
          const n = w.reduce((a, b) => (Math.hypot(a.x - g.player.x, a.y - g.player.y) < Math.hypot(b.x - g.player.x, b.y - g.player.y) ? a : b));
          if (landed.has(n)) { const dd = Math.hypot(n.x - g.player.x, n.y - g.player.y); audio.play(n.type === 'fire' ? 'enemy-step-fire' : 'enemy-step', { pan: Math.max(-1, Math.min(1, (n.x - g.player.x) / 7)) * 0.7, far: Math.max(0, Math.min(1, (dd - 2) / 8)), gain: 0.8 * Math.max(0.45, 1 - Math.max(0, dd - 2) / 14) }); } // 自走 158 回目: 遠い足音はこもって低く小さく
        } }
      if (g.phase === 'clear' && g.phaseT >= RULES.clearDuration) afterClear(); // 着地・得点・CLEAR の表示を見せてから
      else if (g.phase === 'over' && g.phaseT >= 0.1) { setTimeout(gameOver, 1800); g.phase = 'overShown'; }
    }
    updateHud();
  } else audio.music.setWalking(false);
  if (g) renderer.draw(g, mode === 'play' ? acc / RULES.tick : 1, mode === 'play' ? simT : simT);
  else drawIdle(now);
  fpsN++; if (now - fpsT > 500) { fps = Math.round(fpsN * 1000 / (now - fpsT)); fpsN = 0; fpsT = now; if (S.showFps || DEBUG) $('h-sname').dataset.fps = fps; }
  if ((S.showFps || DEBUG) && g) $('h-diff').textContent = `${DIFFICULTIES[run.difficulty].label} · ${fps}fps · ${cv.width}×${cv.height}`;
}
// タイトル中の背景（最初の面を飾りとして描く）
let idleG = null;
function drawIdle(now) {
  if (!idleG) { idleG = createGame2D({ difficulty: 'easy', score: makeScore() }); idleG.phase = 'play'; renderer.layout(idleG); }
  renderer.draw(idleG, 1, now / 1000);
}

// 一時停止の自動化: タブ非表示・フォーカス喪失
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (mode === 'play') pause(); audio.suspend(); } else if (mode !== 'play') { /* 再開はメニューから */ } });
addEventListener('blur', () => { if (mode === 'play') pause(); });
const relayout = () => { hudCache = ''; if (g) renderer.layout(g); else if (idleG) renderer.layout(idleG); };
addEventListener('resize', relayout);
onDprChange(relayout); // 別の拡大率のモニターへ移したとき（大きさが同じで resize が来ない）も描き直す

if (DEBUG) {
  addEventListener('keydown', (e) => {
    if (!g || mode !== 'play') return;
    if (e.code === 'KeyN') { for (const en of g.enemies) en.alive = false; }
    if (e.code === 'KeyI') { g.player.guard = 9999; toast('無敵'); }
  });
  window.__game = () => g; window.__audio = audio; window.__renderer = renderer;
}
window.__credit = CREDIT;
titleScreen();
requestAnimationFrame(frame);
