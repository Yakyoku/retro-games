// 月影の魔城 — 画面遷移とゲームループ（2D 版・3D/VR 版で共通）
// 読み込み → タイトル（制作注記）→ 操作説明・難易度 → プレイ → ボス → 結果 → 次ステージ → 最終クリア
// 物理は 60Hz 固定で回し、描画は補間する（リフレッシュレートで速さや難しさが変わらない）。
import { createGame, step, nextStage, retryStage, startLoop2, debugWarpBoss } from './core.js';
import { TICK, DIFFICULTY, QUALITY, WEAPONS, ENEMIES, BOSSES } from './config.js';
import { ZUKAN } from './zukan.js';
import { getStages } from './stages.js';
import { hitStop } from './hitfx.js';
import { PoseTrack } from './anim.js';
import { loadSave, writeSave, shakeK } from './save.js';
import { Input, ACTIONS, keyLabel, padLabel, padStyle, DEFAULT_KEYS, DEFAULT_PAD } from './input.js';
import { GameAudio } from './audio/audio.js';
import { musicTempo, musicDrive } from './audio/sfx.js';

export const CREDIT = '本作は、Claude Codeのクラウドセッションで制作しました。';
export const REFERENCE = '参考作品：1985年アーケード版『魔界村』／非公式作品';
export const TITLE = '月影の魔城';

// 出来事ごとの振動 [長さ ms, 強さ 0〜1]（コントローラー・Quest）。命中は武器で強さを変え、斧は重く
export const RUMBLE = {
  enemyHit: (e) => (e.weapon === 'axe' ? [45, 0.35] : e.weapon === 'dagger' ? [18, 0.12] : [25, 0.18]),
  bossHit: (e) => (e.weak ? [60, 0.5] : [35, 0.28]),
  enemyDie: (e) => (e.strong ? [70, 0.45] : [35, 0.22]),
  guard: () => [50, 0.35], armorBreak: () => [140, 0.7], death: () => [260, 1], bossDie: () => [400, 0.8],
  bellLand: () => [90, 0.5], crumble: () => [70, 0.3], tideWarn: () => [300, 0.22], jet: () => [60, 0.15],
  armorGet: () => [40, 0.2], weaponGet: () => [40, 0.2], treasure: () => [30, 0.15],
};
export const rumbleFor = (e) => (RUMBLE[e.type] ? RUMBLE[e.type](e) : null);
export class GameApp {
  constructor(opts) {
    this.variant = opts.variant; // '2d' | '3d'
    this.otherUrl = opts.otherUrl || null;
    const sv = loadSave();
    this.save = sv.data; this.saveStatus = sv.status;
    this.input = new Input(this.save.controls);
    this.audio = new GameAudio();
    this.audio.vol = { ...this.audio.vol, ...this.save.audio };
    this.screen = 'title'; this.menu = null; this.g = null; this.pose = new PoseTrack(TICK); this.acc = 0; this.hold = false; this.toast = null; this.flash = 0;
    this.debug = /[?&]debug=1/.test(location.search);
    this.renderer = null; this.started = false; this.t = 0; this.stats = { frames: 0, ms: [] };
    this.input.onDisconnect = () => { if (this.screen === 'play') this.pause(); this.say('コントローラーが切断されました'); };
    this.input.onConnect = (gp) => this.say(`コントローラー接続: ${padStyle(gp.id) === 'generic' ? '標準配置' : padStyle(gp.id).toUpperCase()}`);
    addEventListener('blur', () => { if (this.screen === 'play') this.pause(); });
    this.audio.onInterrupt = () => { if (this.screen === 'play' && !document.hidden) this.pause(); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (this.screen === 'play') this.pause(); this.audio.suspend(); } else if (this.started) this.audio.resume(); });
    this.openTitle();
  }
  persist() { this.save.audio = { ...this.audio.vol }; this.save.controls.keys = this.input.keys; this.save.controls.pad = this.input.pad; if (!writeSave(this.save)) this.saveFailed = true; }
  say(msg, sec = 2.4) { this.toast = { msg, t: sec }; }
  // 最初のユーザー操作で音を開始する
  async unlock() { if (this.started) { this.audio.resume(); return; } this.started = true; await this.audio.init(); if (this.screen === 'title') this.audio.music('title'); }
  get diff() { return this.save.difficulty; }

  // ---------------------------------------------------------------- メニュー
  setMenu(id, title, items, sub) { this.menu = { id, title, items, sel: 0, sub }; const first = items.findIndex((i) => !i.disabled && !i.info); if (first >= 0) this.menu.sel = first; }
  openTitle() {
    this.screen = 'title'; this.g = null;
    const reached = this.save.reached[this.diff];
    const items = [
      { label: 'はじめる（ステージ 1）', act: () => this.newGame(0) },
      { label: () => `つづきから（ステージ ${this.save.reached[this.diff] + 1} の先頭）`, act: () => this.newGame(this.save.reached[this.diff]), disabled: reached <= 0 },
      { label: () => `難易度: ${DIFFICULTY[this.diff].label}（残機 ${DIFFICULTY[this.diff].lives}・${DIFFICULTY[this.diff].time} 秒）`, adj: () => { this.save.difficulty = this.diff === 'hard' ? 'easy' : 'hard'; this.persist(); const sel = this.menu.sel; this.openTitle(); this.menu.sel = sel; } },
      { label: '操作説明', act: () => this.openHowto() },
      ...(this.variant === '2d' ? [{ label: () => `魔物図鑑（${this.zukanCount()} / ${ZUKAN.length}）`, act: () => this.openZukan() }] : []),
      { label: '設定', act: () => this.openSettings() },
    ];
    if (this.variant === '3d' && this.renderer && this.renderer.xrSupported) items.splice(2, 0, { label: 'VR で遊ぶ（Meta Quest 3）', act: () => this.renderer.enterVR() });
    if (this.otherUrl) items.push({ label: this.variant === '2d' ? '3D / VR 版を開く' : '2D 版を開く', act: () => { location.href = this.otherUrl; } });
    this.setMenu('title', TITLE, items);
    if (this.started) this.audio.music('title');
    this.audio.ambient(null);
    this.renderer && this.renderer.onScreen && this.renderer.onScreen('title');
  }
  zukanTotal() { return ZUKAN.length; }
  zukanEntry() { const z = ZUKAN[this.zukanSel || 0]; return { ...z, kills: (this.save.kills || {})[z.type] || 0, seen: !!(this.save.seen || {})[z.type], name: (z.kind === 'boss' ? BOSSES : ENEMIES)[z.type].name }; }
  zukanCount() { const seen = this.save.seen || {}; return ZUKAN.filter((z) => seen[z.type]).length; }
  openZukan(i = 0) {
    this.screen = 'zukan'; this.zukanSel = i;
    const z = () => ZUKAN[this.zukanSel], seen = () => !!(this.save.seen || {})[z().type];
    const name = () => (seen() ? (z().kind === 'boss' ? BOSSES : ENEMIES)[z().type].name : '？？？');
    this.setMenu('zukan', '魔物図鑑', [
      { label: () => `${this.zukanSel + 1} / ${ZUKAN.length}　${name()}`, adj: (d) => { this.zukanSel = (this.zukanSel + d + ZUKAN.length) % ZUKAN.length; this.audio.sfx('uiMove'); } },
      { label: '戻る', act: () => this.openTitle() },
    ], { back: () => this.openTitle() });
  }
  openHowto() {
    this.screen = 'howto';
    const L = this.input.labels();
    this.setMenu('howto', '操作説明', [
      { art: 'controls', h: 250, info: true, label: '', adj: (d) => { { const n = this.howtoPages || 3; this.howtoPage = ((this.howtoPage || 0) + d + n) % n; } this.audio.sfx('uiMove'); } }, // キーボード・コントローラー・タッチの図（ui.js controlsArt）。狭い画面では 1 枚ずつ大きく出し、←→ で切り替える（広い画面では 3 枚とも出るので変わらない）
      { info: true, label: 'Quest 3: 左スティック 移動・右 A ジャンプ・右トリガー 攻撃・右 B ポーズ・メニューはレーザーとトリガー' },
      { info: true, label: '鎧を着ていれば 1 回は耐える。鎧が壊れた後に当たるとやられる。穴・水・溶岩は即死' },
      { info: true, label: '攻撃ボタン長押しで連射。武器は拾うと持ち替え（槍・短剣・斧・火炎）。ボスは攻撃の後の隙に 1.5 倍のダメージ' },
      { info: true, label: `高難度: 残機 3・180 秒・跳んだら向きを変えられない ／ 易しい: 残機 5・300 秒・中間地点が多い・空中で少し寄せられる` },
      { label: '戻る', act: () => this.openTitle() },
    ]);
    // 1 枚ずつ出す狭い画面では、今使っている操作の図から見せる（コントローラー → 2 枚目、タッチ・指で操作する端末 → 3 枚目）
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    this.howtoPage = L.device === 'pad' ? 1 : L.device === 'touch' || coarse ? 2 : 0;
  }
  openSettings(from = this.screen) {
    const back = from === 'paused' ? () => this.openPause() : () => this.openTitle();
    this.screen = from === 'paused' ? 'paused' : 'settings';
    const v = this.audio.vol;
    const vol = (k, name) => ({ label: () => `${name}: ${v['mute' + k[0].toUpperCase() + k.slice(1)] ? 'ミュート' : Math.round(v[k] * 10)}`, adj: (d) => { v[k] = Math.min(1, Math.max(0, Math.round((v[k] + d * 0.1) * 10) / 10)); this.audio.applyVolume(); this.persist(); this.audio.sfx('uiMove'); },
      act: () => { const m = 'mute' + k[0].toUpperCase() + k.slice(1); v[m] = !v[m]; this.audio.applyVolume(); this.persist(); } });
    const qs = ['auto', 'ultra', 'standard', 'lite'];
    const qn = { auto: '自動', ultra: QUALITY.ultra.label, standard: QUALITY.standard.label, lite: QUALITY.lite.label };
    const items = [
      vol('music', '曲（BGM）'), vol('sfx', '効果音'), vol('ambient', '環境音'),
      { label: () => `画質: ${qn[this.save.quality]}`, adj: (d) => { this.save.quality = qs[(qs.indexOf(this.save.quality) + d + 4) % 4]; this.persist(); this.renderer && this.renderer.setQuality(this.save.quality); } },
      ...(this.variant === '2d' ? [
        { label: () => `表示: ${this.save.display === 'smooth' ? 'なめらか（高精細）' : 'ドット絵（アーケード）'}`, adj: () => { this.save.display = this.save.display === 'smooth' ? 'pixel' : 'smooth'; this.persist(); this.renderer && this.renderer.resize(); } },
        { label: () => `キャラの絵: ${this.save.knightArt === 'vector' ? 'ベクター（なめらか）' : 'ドット絵（手描き）'}`, adj: () => { this.save.knightArt = this.save.knightArt === 'vector' ? 'pixel' : 'vector'; this.persist(); } },
        { label: () => `網点（色数を絞った質感）: ${this.save.dither === false ? 'オフ' : 'オン'}`, adj: () => { this.save.dither = this.save.dither === false; this.persist(); } },
        { label: () => `走査線: ${this.save.scanlines ? 'オン' : 'オフ'}`, adj: () => { this.save.scanlines = !this.save.scanlines; this.persist(); } },
      ] : []),
      { label: () => `画面の揺れ: ${{ 1: '強い', 0.5: '弱い', 0: 'なし' }[this.save.shake] || `端末に従う（${shakeK(this.save) ? '強い' : 'なし'}）`}`, adj: (d) => { const L = [null, 1, 0.5, 0], i = L.indexOf(this.save.shake ?? null); this.save.shake = L[(i + (d < 0 ? L.length - 1 : 1)) % L.length]; this.persist(); } },
      { label: () => `画面の閃き（被弾・稲妻）: ${this.save.hurtFlash === false ? 'オフ' : 'オン'}`, adj: () => { this.save.hurtFlash = this.save.hurtFlash === false; this.persist(); } },
      { label: () => `左利き（タッチの左右を入れ替え・Quest は左手で操作）: ${this.save.controls.leftHanded ? 'オン' : 'オフ'}`, adj: () => { this.save.controls.leftHanded = !this.save.controls.leftHanded; this.persist(); this.renderer && this.renderer.onControls && this.renderer.onControls(); } },
      { label: () => `タッチのボタンの大きさ: ${['小さめ', '標準', '大きめ'][[0.85, 1, 1.2].indexOf(this.save.controls.touchScale ?? 1)] || '標準'}`, adj: (d) => { const L = [0.85, 1, 1.2], i = Math.max(0, L.indexOf(this.save.controls.touchScale ?? 1)); this.save.controls.touchScale = L[(i + (d || 1) + 3) % 3]; this.persist(); this.renderer && this.renderer.onControls && this.renderer.onControls(); } },
      { label: () => `タッチの方向の円: ${this.save.controls.touchStick === 'fixed' ? '決まった位置' : '触れた所が中心'}`, adj: () => { this.save.controls.touchStick = this.save.controls.touchStick === 'fixed' ? 'float' : 'fixed'; this.persist(); this.renderer && this.renderer.onControls && this.renderer.onControls(); } },
      { label: () => `タッチのボタンの高さ: ${['低め', '標準', '高め'][[0.5, 1, 1.8].indexOf(this.save.controls.touchLift ?? 1)] || '標準'}`, adj: (d) => { const L = [0.5, 1, 1.8], i = Math.max(0, L.indexOf(this.save.controls.touchLift ?? 1)); this.save.controls.touchLift = L[(i + (d || 1) + 3) % 3]; this.persist(); this.renderer && this.renderer.onControls && this.renderer.onControls(); } },
      { label: () => `振動（対応機器のみ）: ${this.save.controls.rumble ? 'オン' : 'オフ'}`, adj: () => { this.save.controls.rumble = this.input.rumbleOn = !this.save.controls.rumble; this.persist(); } },
      { label: 'キーボードの割り当て', act: () => this.openKeys(from) },
      { label: 'コントローラーの割り当て', act: () => this.openPadMap(from) },
    ];
    if (this.variant === '3d') items.push({ label: 'VR の表示（大きさ・距離・高さ・座位）', act: () => this.openVRSettings(from) });
    items.push({ label: '戻る', act: back });
    this.setMenu('settings', '設定', items, { back });
  }
  openVRSettings(from) {
    const vr = this.save.vr, r = this.renderer;
    const set = (k, d, a, b, st) => { vr[k] = Math.round(Math.min(b, Math.max(a, vr[k] + d * st)) * 100) / 100; this.persist(); r && r.applyVR && r.applyVR(); };
    this.setMenu('vrset', 'VR の表示', [
      { label: () => `表示スケール: ${vr.scale.toFixed(2)} 倍`, adj: (d) => set('scale', d, 0.6, 1.6, 0.1) },
      { label: () => `距離: ${vr.distance.toFixed(2)} m`, adj: (d) => set('distance', d, 0.9, 3, 0.1) },
      { label: () => `高さ: ${vr.height >= 0 ? '+' : ''}${vr.height.toFixed(2)} m`, adj: (d) => set('height', d, -0.6, 0.6, 0.05) },
      { label: () => `姿勢: ${vr.seated ? '座って遊ぶ' : '立って遊ぶ'}`, adj: () => { vr.seated = !vr.seated; this.persist(); r && r.applyVR && r.applyVR(); } },
      { label: () => `VR の画質: ${{ quality: '高画質優先', balanced: '標準', stable: '安定性優先' }[vr.quality]}`, adj: (d) => { const o = ['stable', 'balanced', 'quality']; vr.quality = o[(o.indexOf(vr.quality) + d + 3) % 3]; this.persist(); r && r.applyVR && r.applyVR(); this.say('VR の画質は次に VR を始めたときに反映されます'); } },
      { label: '正面を合わせ直す（再センタリング）', act: () => r && r.recenter && r.recenter() },
      { label: '戻る', act: () => this.openSettings(from) },
    ]);
  }
  openKeys(from) {
    const names = { left: '左', right: '右', up: '上（はしご）', down: '下（しゃがむ・はしご）', jump: 'ジャンプ', attack: '攻撃', pause: 'ポーズ' };
    const items = [{ art: 'keymap', h: 190, info: true, label: '' }]; // 今の割り当ての図（ui.js keymapArt。選んでいる動作を明るく）
    items.push(...ACTIONS.map((a) => ({ act0: a, label: () => `${names[a]}: ${this.input.keys[a].map(keyLabel).join(' / ')}`, act: () => {
      this.say(`${names[a]} に割り当てるキーを押してください`, 5);
      this.input.captureNext((k) => { this.input.keys[a] = [k.code, ...this.input.keys[a].filter((c) => c !== k.code)].slice(0, 2); this.persist(); this.say(`${names[a]}: ${keyLabel(k.code)}`); });
    } })));
    items.push({ label: '初期設定に戻す', act: () => { this.input.keys = structuredClone(DEFAULT_KEYS); this.persist(); } });
    items.push({ label: '戻る', act: () => this.openSettings(from) });
    this.setMenu('keys', 'キーボードの割り当て', items);
  }
  openPadMap(from) {
    const names = { jump: 'ジャンプ（決定）', attack: '攻撃', pause: 'ポーズ', back: '戻る（メニュー）' };
    const items = [{ art: 'padmap', h: 220, info: true, label: '' }]; // 今の割り当てをコントローラーの絵に色で示す（ui.js padmapArt）
    items.push(...Object.keys(names).map((a) => ({ act0: a, label: () => `${names[a]}: ${padLabel(padStyle(this.input.padId), this.input.pad[a])}`, act: () => {
      this.say(`${names[a]} に割り当てるボタンを押してください`, 5);
      this.input.waitPadButton((i) => { this.input._padWait = false; this.input.pad[a] = i; this.persist(); this.say(`${names[a]}: ${padLabel(padStyle(this.input.padId), i)}`); this.ignoreOk = 0.3; });
    } })));
    items.push({ info: true, label: '十字キーと左スティックは移動に固定。ホームボタンなどシステム用のボタンは使いません' });
    items.push({ label: '初期設定に戻す', act: () => { this.input.pad = { ...DEFAULT_PAD }; this.persist(); } });
    items.push({ label: '戻る', act: () => this.openSettings(from) });
    this.setMenu('pad', 'コントローラーの割り当て', items);
  }
  openPause() {
    this.screen = 'paused';
    this.setMenu('pause', 'ポーズ', [
      { label: '再開', act: () => this.resume() },
      { label: '設定', act: () => this.openSettings('paused') },
      { label: 'ステージをやり直す（残機 −1）', act: () => { this.resume(); if (this.g.mode === 'play') { this.g.player.inv = 0; import('./core.js').then((m) => m.killPlayer(this.g, 'retire')); } } },
      { label: 'タイトルへ戻る', act: () => this.toTitle() },
    ], { back: () => this.resume() });
  }
  pause() { if (this.screen !== 'play') return; if (this.killsDirty) { this.killsDirty = false; this.persist(); } this.openPause(); this.audio.sfx('pause'); this.audio.setPaused(true); this.input.releaseAll(); }
  resume() { this.screen = 'play'; this.menu = null; this.acc = 0; this.input.releaseAll(); this.audio.resume(); this.audio.setPaused(false); }
  toTitle() { if (this.g) this.recordHi(); this.audio.setPaused(false); this.openTitle(); }
  recordHi() { const d = this.diff; if (this.g && this.g.score > this.save.hi[d]) { this.save.hi[d] = this.g.score; this.persist(); } }

  // ---------------------------------------------------------------- ゲーム
  newGame(stage) {
    this.pose.reset();
    this.g = createGame({ difficulty: this.diff, stage, hi: this.save.hi[this.diff], seed: (Math.random() * 1e9) | 0, god: this.debug && /[?&]inv/.test(location.search) });
    this.screen = 'play'; this.menu = null; this.acc = 0;
    this.renderer.setStage(this.g);
    this.audio.music('start');
    this.audio.ambient(this.g.def.theme);
    this.input.releaseAll();
  }
  handleEvents(evs) {
    const g = this.g;
    this.audio.events(evs, g.stageIndex, g.player && g.player.x);
    for (const e of evs) {
      if (e.type === 'stageStart') { this.renderer.setStage(g); this.audio.ambient(g.def.theme); if (g.stageIndex > this.save.reached[this.diff]) { this.save.reached[this.diff] = g.stageIndex; this.persist(); } }
      const rb = rumbleFor(e); if (rb) this.input.rumble(rb[0], rb[1]);
      if (e.type === 'enemyDie' || e.type === 'bossDie') { const k = e.kind || e.boss; this.save.seen = this.save.seen || {}; if (k) { this.save.kills = this.save.kills || {}; this.save.kills[k] = (this.save.kills[k] || 0) + 1; this.killsDirty = true; } if (k && !this.save.seen[k]) { this.save.seen[k] = true; this.persist(); if (this.variant === '2d') this.say(`魔物図鑑に「${(e.boss ? BOSSES : ENEMIES)[k].name}」が加わった`); } }
      if ((e.type === 'death' || e.type === 'stageClear' || e.type === 'gameOver' || e.type === 'bossDie' || e.type === 'checkpoint') && this.killsDirty) { this.killsDirty = false; this.persist(); } // 倒した数はまとめて保存
      if (e.type === 'enemyDie') this.hitstop = Math.max(this.hitstop || 0, hitStop('enemyDie', e.weapon, e.strong)); // 武器ごとの重さ（斧は長く・短剣は止めない）
      if (e.type === 'enemyHit') this.hitstop = Math.max(this.hitstop || 0, hitStop('enemyHit', e.weapon));
      if (e.type === 'bossHit' && e.weak) this.hitstop = Math.max(this.hitstop || 0, hitStop('bossHit', e.weapon));
      if (e.type === 'bossDie') this.hitstop = 0.28;
      if (e.type === 'armorBreak') this.hitstop = Math.max(this.hitstop || 0, 0.09);
      if ((e.type === 'armorBreak' || e.type === 'death') && this.save.hurtFlash !== false && !(this.renderer && this.renderer.r && this.renderer.r.xr && this.renderer.r.xr.isPresenting)) this.flash = 1; // 被弾の閃き（VR では出さない）
      const WN = { lance: '槍', dagger: '短剣', axe: '斧', torch: '火炎' };
      if (e.type === 'weaponGet') this.notice = { msg: `${WN[e.weapon]}を手に入れた`, t: 2.2 };
      if (e.type === 'armorGet') this.notice = { msg: '鎧をまとった', t: 2.2, col: '#bcd8ff' };
      if (e.type === 'treasure') this.notice = { msg: '宝を見つけた　200 点', t: 2.0 };
      if (e.type === 'checkpoint') this.notice = { msg: '中間地点', t: 1.6, col: '#d8d0ff' };
      if (e.type === 'ambush') this.notice = { msg: '待ち伏せだ！　囲みを破れ', t: 1.8, col: '#d8a0ff' };
      if (e.type === 'ambushClear') this.notice = { msg: '囲みを破った　1000 点', t: 2.0, col: '#ffd860' };
      if (e.type === 'armorBreak') this.notice = { msg: '鎧が砕けた！', t: 1.6, col: '#ff8a6a' };
      if (e.type === 'gameOver') { this.recordHi(); this.openGameOver(); }
      if (e.type === 'ending') { this.recordHi(); this.save.clears[this.diff]++; this.persist(); this.openEnding(); }
      if (e.type === 'stageDone') { this.recordHi(); nextStage(g); }
      if (e.type === 'respawn') { this.audio.music(null); }
    }
    this.renderer.onEvents && this.renderer.onEvents(evs, g);
  }
  openGameOver() {
    this.screen = 'gameover';
    this.setMenu('gameover', 'GAME OVER', [
      { label: () => `ステージ ${this.g.stageIndex + 1} の先頭から再挑戦（残機 ${DIFFICULTY[this.diff].lives}・得点 0）`, act: () => { retryStage(this.g); this.screen = 'play'; this.menu = null; this.audio.music('start'); } },
      { label: 'タイトルへ戻る', act: () => this.toTitle() },
    ]);
  }
  openEnding() {
    this.screen = 'ending'; this.endT = 0;
    this.setMenu('ending', '夜明け', [
      { label: '2 周目へ（敵が強くなる）', act: () => { startLoop2(this.g); this.screen = 'play'; this.menu = null; this.audio.music('start'); } },
      { label: 'タイトルへ戻る', act: () => this.toTitle() },
    ]);
  }

  // ---------------------------------------------------------------- 毎フレーム
  frame(dt) {
    this.t += dt;
    this.input.pollPad();
    if (this.toast) { this.toast.t -= dt; if (this.toast.t <= 0) this.toast = null; }
    if (this.notice && this.screen === 'play') { this.notice.t -= dt; if (this.notice.t <= 0) this.notice = null; }
    if (this.ignoreOk > 0) this.ignoreOk -= dt;
    const m = this.input.menu(dt);
    if (m.ok || m.pause || m.back) { if (!this.started) this.unlock(); else if (this.audio.ctx && this.audio.ctx.state !== 'running' && !this.audio.held) this.audio.resume(); } // 端末に止められた音は次の押下（キー・パッド）で戻す
    if (this.screen === 'play' && this.g) {
      if (m.pause) { this.pause(); this.input.endFrame(); return; }
      if (this.flash > 0 && !this.hold) this.flash = Math.max(0, this.flash - dt / 0.28); // 被弾の閃きが引いていく（ポーズ中は止まる）
      if (this.hitstop > 0) { this.hitstop -= dt; return; } // 当てた瞬間のわずかな静止（手応え）。静止中の短い押しは捨てず、静止明けの最初の 1 歩に渡す
      if (!this.hold) {
        this.acc = Math.min(this.acc + dt, TICK * 8); // 大きく遅れたら追いつこうとしない（処理落ち時に一気に進めない）
        let n = 0;
        while (this.acc >= TICK && n < 8) {
          step(this.g, this.input.state()); n++;
          if (this.pose) this.pose.tick(this.g.player); // 騎士の描く前の補間も 1 歩ごと（画面の fps によらない）
          this.acc -= TICK;
          if (this.g.events.length) this.handleEvents(this.g.events.slice());
          if (this.screen !== 'play') break;
          if (this.debug) this.debugKeys();
        }
        if (n === 0) return; // 1 歩も進まないフレーム（120Hz の画面では 2 回に 1 回）は短い押しを次のフレームへ持ち越す
        if (this.g) { this.audio.tempo(musicTempo(this.g)); this.audio.drive(musicDrive(this.g)); } // 残り時間が少ない・鎧なしで曲を少し速める
      }
    } else if (this.menu) this.navigate(m);
    this.input.endFrame();
  }
  alpha() { return this.screen === 'play' && !this.hold ? this.acc / TICK : 1; }
  navigate(m) {
    const mn = this.menu, items = mn.items;
    const ok = (i) => !items[i].info && !items[i].disabled;
    const move = (d) => { let i = mn.sel; for (let k = 0; k < items.length; k++) { i = (i + d + items.length) % items.length; if (ok(i)) { mn.sel = i; this.audio.sfx('uiMove'); return; } } };
    if (m.up) move(-1);
    if (m.down) move(1);
    const it = items[mn.sel];
    if (!it) return;
    if ((m.left || m.right) && it.adj) it.adj(m.left ? -1 : 1);
    else if ((m.left || m.right) && mn.id === 'howto' && items[0].adj) items[0].adj(m.left ? -1 : 1); // 操作説明は選んでいる項目によらず ←→ で図をめくる
    if (m.ok && !(this.ignoreOk > 0) && ok(mn.sel)) { this.audio.sfx('uiSelect'); if (it.act) it.act(); else if (it.adj) it.adj(1); }
    if ((m.back || (m.pause && this.screen === 'paused')) && this.menu === mn) {
      const sub = mn.sub && mn.sub.back;
      if (sub) { this.audio.sfx('uiBack'); sub(); }
      else { const backItem = items.find((x) => x.label === '戻る'); if (backItem) { this.audio.sfx('uiBack'); backItem.act(); } }
    }
  }
  // ポインター（マウス・タッチ・VR のレーザー）で項目を選ぶ。x の位置で左右（値の変更）も判定
  pointerPick(i, side) {
    const mn = this.menu; if (!mn) return;
    const it = mn.items[i]; if (!it || (it.info && !it.adj) || it.disabled) return; // 説明の図でも ◀▶ を持つもの（操作説明）は押すとめくれる
    this.unlock();
    mn.sel = i;
    this.audio.sfx('uiSelect');
    if (it.adj && side) it.adj(side); else if (it.act) it.act(); else if (it.adj) it.adj(1);
  }
  debugKeys() {
    const k = this.input.down;
    if (k.has('KeyI')) { this.g.god = !this.g.god; k.delete('KeyI'); this.say('無敵 ' + this.g.god); }
    if (k.has('KeyN')) { k.delete('KeyN'); if (this.g.stageIndex < 5) { nextStage(this.g); } }
    if (k.has('KeyG')) { k.delete('KeyG'); debugWarpBoss(this.g); }
    if (k.has('KeyB') && this.g.boss) { k.delete('KeyB'); this.g.boss.hp = 0.1; }
    if (k.has('Digit1')) { k.delete('Digit1'); this.g.weapon = 'lance'; } if (k.has('Digit2')) { k.delete('Digit2'); this.g.weapon = 'dagger'; }
    if (k.has('Digit3')) { k.delete('Digit3'); this.g.weapon = 'axe'; } if (k.has('Digit4')) { k.delete('Digit4'); this.g.weapon = 'torch'; }
  }
}
export { WEAPONS, getStages };
