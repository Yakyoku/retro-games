// Sky Climber VR — 本体。画面遷移（起動→トップ→操作方式・難易度→練習→ビル選択→プレイ→屋上到達→次のビル→4 棟達成）、
// 60Hz 固定のゲーム進行と補間描画、入力の振り分け（VR 直接／VR クラシック／ゲームパッド／キーボード／タッチ）、
// 音と振動、VR 内メニュー、一時停止と安全な復帰、自動画質を扱う。
import * as THREE from 'three';
import { World, QUALITY, QUALITY_ORDER, loadCharacterModels } from './render/world.js';
import { Game, Run } from './core/game.js';
import { BUILDINGS, stageById, WIN } from './core/stages.js';
import { TICK, DIFFICULTY, RULES } from './core/config.js';
import { classicBot } from './core/bot.js';
import { AudioEngine } from './audio/audio.js';
import { CLIMB_SONG, CLEAR_SONG } from './audio/music.js';
import { Store } from './core/save.js';
import { GamepadInput } from './input/gamepad.js';
import { KeyboardInput } from './input/keyboard.js';
import { TouchInput } from './input/touch.js';
import { XRInput } from './input/xr.js';
import { makeRepeat } from './input/dirs.js';
import { VRPanel, WristHUD } from './ui/vrui.js';
import { makeFrameClock } from './frame-clock.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/* スマホのビル選択用: 説明の文を頭から 28 文字に収まるところまで（「…」で切らない。251 回目） */
const shortDesc = (d) => { let out = ''; for (const t of d.split('。').filter(Boolean)) { if (out && (out + t).length > 27) break; out += t + '。'; } return out; };

class App {
  constructor() {
    try { this.comboKnown = localStorage.getItem("skyclimber-yk.v1.comboKnown") === "1"; } catch (e) { this.comboKnown = false; }
    this.store = new Store();
    this.settings = this.store.settings();
    this.progress = this.store.progress();
    this.audio = new AudioEngine();
    // 主人公の掛け声に合わせて口を動かす（声の長さぶん）
    { const VO = { yoisho: 0.55, itte: 0.35, are: 0.75, ganbare: 0.55, yatta: 0.6, wa: 0.25 }, play = this.audio.play.bind(this.audio);
      this.audio.play = (n, o) => { const r = play(n, o); if (r && VO[n]) this.world?.climber?.say?.(VO[n], r.env, r.rate, r.vow); else if (r && (n === 'kora' || n === 'hoi') && o?.pos) this.world?.residentSay?.(o.pos, r.env, r.rate, r.vow); return r; }; }
    this.applyAudioSettings();
    this.world = new World($('#view'));
    /* 画面の手が保持点に着いた tick でつかむ音を鳴らす（つかんだ時にはもう鳴らさない） */
    this.preGrab = { L: null, R: null };
    this.world.onFoot = (e, g) => { if (!g || g === this.attract || this.vr) return; this.audio.play('foot', { pos: { x: e.x, y: e.y, z: e.z }, gain: 0.55 + Math.min(0.45, e.d * 1.2), minGap: 0.09, side: e.side }); };   /* 足を置く音: 描画の足が足場に着いた tick に鳴らす（遠い一歩ほど少し強く） */
    this.world.onPreGrab = (side, hold, g) => { if (!g || g === this.attract || this.vr) return; this.preGrab[side] = hold; this.audio.play('grab', { pos: handPos(g, side), kind: g.b.holds[hold]?.kind, side }); this.haptic(side, 0.35, 30); };
    this.pad = new GamepadInput(); this.kb = new KeyboardInput(); this.touch = new TouchInput($('#touch'));
    this.xr = new XRInput(this.world.renderer);
    this.rep = makeRepeat();
    this.clock = makeFrameClock();
    this.screen = 'boot'; this.paused = false; this.overlay = null;
    this.acc = 0; this.game = null; this.run = null; this.vr = false;
    this.prevPose = null; this.curPose = null;
    this.lastInputKind = matchMedia('(pointer: coarse)').matches ? 'touch' : 'kb';
    this.idle = 0; this.sinceHit = 9; this.ganbare = false;
    this.perf = { frames: [], long: 0, lastAdjust: 0, log: [] };
    this.calib = { seat: 0, headZ: 0, armScale: this.settings.reach };
    this.vrPanel = new VRPanel(0.9, 0.62); this.vrPanel.mesh.visible = false; this.world.camera.add(this.vrPanel.mesh); this.vrPanel.mesh.position.set(0, -0.05, -0.85);
    this.hud = new WristHUD(); this.vrCoach = new VRPanel(0.6, 0.2, 960); this.vrCoach.mesh.visible = false; this.vrCoach.mesh.renderOrder = 14; this.vrCoach.mesh.scale.setScalar(0.75);
    this.rayLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(), V(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0xffd34a, transparent: true, opacity: 0.8, depthTest: false }));
    this.rayLine.renderOrder = 30; this.rayLine.visible = false;
    this.fadeMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
    this.fadeMesh.renderOrder = 40; this.fadeMesh.position.z = -0.2; this.world.camera.add(this.fadeMesh);
    this.vignette = this.makeVignette(); this.world.camera.add(this.vignette);
    this.bindDom();
    this.pad.onDisconnect = () => { if (this.screen === 'play' && !this.vr) { this.pause('コントローラーの接続が切れました。つなぎ直すと続けられます。'); } this.toast('ゲームパッドの接続が切れました'); };
    this.pad.onConnect = (g) => { this.toast(`ゲームパッドを認識しました（${this.pad.labels.ok} 決定・${this.pad.labels.back} 戻る・${this.pad.labels.start} 一時停止）`); this.updatePadLabels(); };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (this.screen === 'play') this.pause('タブが非表示になったので一時停止しました。'); this.audio.suspend(); }
      else this.audio.resume();
    });
    this.xr.onVisibility = (v) => { if (v !== 'visible' && this.screen === 'play') this.pause('ヘッドセットのメニューまたは装着の中断で一時停止しました。'); };
    this.xr.onEnd = () => this.onXREnd();
    addEventListener('resize', () => this.world.resize());
    if (!this.store.ok) setTimeout(() => this.toast(this.store.error, 8000), 1200);
  }

  // ---------- 起動 ----------
  async boot() {
    this.setLoad(0.1, '描画の準備…');
    try { this.world.setQuality(this.pickQuality(false)); }
    catch (e) { this.fail('WebGL2 を初期化できませんでした。ブラウザーのハードウェアアクセラレーションを有効にしてください。', e); return; }
    await new Promise((r) => setTimeout(r, 30));
    this.setLoad(0.25, 'キャラクターを読み込み中…');
    try { await loadCharacterModels(); } catch (e) { this.fail('キャラクターのモデルを読み込めませんでした（通信を確かめて再読み込みしてください）。', e); return; }
    this.setLoad(0.35, 'ビルを建てています…');
    // トップページの代表映像: 昼の市街地のビルを主人公が自動で登る
    this.attract = new Game({ stageId: 'b1', noHazards: false, difficulty: 'beginner' });
    this.attractBot = classicBot(this.attract);
    for (let i = 0; i < 60 * 9; i++) this.attract.step({ classic: this.attractBot() });
    await new Promise((r) => setTimeout(r, 30));
    try { this.world.setStage(this.attract); } catch (e) { this.fail('3D の素材を作れませんでした。', e); return; }
    this.setLoad(0.8, '日本語の文字を読み込み中…');
    try { await Promise.race([document.fonts.load('800 32px "Noto Sans JP"'), new Promise((r) => setTimeout(r, 2500))]); await document.fonts.load('500 24px "Noto Sans JP"'); } catch (e) { /* システムの字体で続ける */ }
    const ok = await this.xr.ready;
    $('#btn-vr').disabled = !ok; if (!ok) $('#btn-vr small').textContent = 'このブラウザーでは使えません（Quest Browser で開く）';
    $('#vr-note').textContent = ok ? 'このブラウザーで VR を始められます（Meta Quest Browser 推奨）' : (window.isSecureContext ? 'このブラウザーは WebXR の VR に対応していません。Quest 3 の Meta Quest Browser で開いてください。' : 'HTTPS で開いたときだけ VR を始められます。');
    this.setLoad(1, '');
    this.world.renderer.setAnimationLoop((t, f) => this.loop(t, f));
    this.show('top');
    this.refreshTop();
    window.__sky = this;
  }
  setLoad(p, msg) { $('#load-bar').style.width = Math.round(p * 100) + '%'; $('#load-msg').textContent = msg; }
  fail(msg, e) { console.error(e); $('#load-msg').textContent = msg; $('#load-retry').hidden = false; window.__showError?.(msg, e && e.stack); }
  pickQuality(xr) {
    if (this.settings.quality !== 'auto') return this.settings.quality;
    /* 自動で下げた画質は、この起動中は覚えておく（以前は棟を始めるたびに元の重い画質へ戻り、毎回カクつきと「下げました」の表示が出ていた） */
    const cap = this.autoCap && this.autoCap[xr ? 'xr' : 'flat']; if (cap) return cap;
    if (xr) return 'questHigh';
    const touch = matchMedia('(pointer: coarse)').matches;
    if (touch) return Math.min(screen.width, screen.height) < 500 ? 'light' : 'standard';   /* スマートフォンは最初から軽い設定で */
    const px = screen.width * (window.devicePixelRatio || 1);
    return px >= 2500 ? 'pcHigh' : 'standard';
  }

  // ---------- DOM の画面 ----------
  bindDom() {
    const on = (sel, fn) => $$(sel).forEach((b) => b.addEventListener('click', (e) => { this.audio.unlock(); this.audio.play('uiOk'); fn(e, b); }));
    on('#btn-flat', () => { this.vr = false; this.show('setup'); });
    on('#btn-vr', () => this.enterVR());
    on('#btn-continue', () => this.continueRun());
    on('#btn-settings, .open-settings', () => this.openSettings());
    on('#btn-help, .open-help', () => this.openOverlay('help'));
    on('.close-overlay', () => this.closeOverlay()); this.bindMore();
    on('#btn-setup-next', () => { this.saveSettings(); this.show('calib'); });
    on('#btn-practice', () => this.startPractice());
    on('#btn-skip-practice', () => this.show('select'));
    /* 遊んでいる途中で進み具合が消えるボタンは 2 回押しで確かめる（231 回目。『再開』の隣にあって押しまちがえやすかった）。1 回目で文が変わり、3 秒以内にもう一度押すと実行 */
    const twice = (el, fn) => { if (this.screen !== 'play' || !el) return fn(); if (el.dataset.armed) { clearTimeout(this.confirmT); delete el.dataset.armed; el.classList.remove('confirm'); el.textContent = el.dataset.label; return fn(); }
      el.dataset.label ??= el.textContent; el.dataset.armed = '1'; el.classList.add('confirm'); el.textContent = 'もう一度押す（進み具合が消えます）'; clearTimeout(this.confirmT); this.confirmT = setTimeout(() => { delete el.dataset.armed; el.classList.remove('confirm'); el.textContent = el.dataset.label; }, 3000); };
    on('.back-top', (e, b) => twice(b.closest('#ov-pause') ? b : null, () => this.toTop()));
    on('#btn-pause', () => this.pause());
    on('#btn-resume', () => this.resume());
    on('#btn-retry', (e, b) => twice(b, () => this.retryBuilding()));
    on('#btn-next', () => this.nextBuilding());
    on('#btn-over-retry', () => this.retryBuilding(true));
    /* 253 回目の初見の評価（2 人に共通）: 結果画面から同じビルをもう一度登る道がない → バッジの取り直し用に、このビルから新しく始める */
    on('#btn-again', () => this.retryBuilding(true));
    /* 232 回目の初見の指摘: ゲームオーバーから難易度を下げる道がない → 1 段やさしくして、このビルから新しく始める */
    on('#btn-over-easier', () => { const d = this.easierDifficulty(); if (!d || !this.run) return; const i = this.run.index; this.settings.difficulty = d; this.saveSettings(); this.syncSettingsUI?.(); this.startRun(i); });
    on('#btn-final-again', () => { this.run = null; this.show('select'); });
    on('#load-retry', () => location.reload());
    // 難易度・操作方式・画質の選択（トップと設定で共通の data-set）
    $$('[data-set]').forEach((el) => {
      const key = el.dataset.set;
      const evt = el.tagName === 'INPUT' && el.type === 'range' ? 'input' : 'change';
      if (el.tagName === 'BUTTON') el.addEventListener('click', () => { this.setSetting(key, el.dataset.val); this.audio.unlock(); this.audio.play('uiMove'); });
      else el.addEventListener(evt, () => { const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value; this.setSetting(key, v); });
    });
    $('#hud').addEventListener('pointerdown', () => this.audio.unlock());
    // iOS Safari は touchend／click の中でないと音を出せないことがあるので、そちらでも開始する
    document.addEventListener('touchend', () => this.audio.unlock(), { passive: true });
    document.addEventListener('click', () => this.audio.unlock(), { passive: true });
    document.addEventListener('pointerdown', () => this.audio.unlock(), { once: false, passive: true });
    this.syncSettingsUI();
  }
  setSetting(key, v) {
    const s = this.settings;
    if (key.startsWith('vol.')) { s.vol[key.slice(4)] = v; this.audio.setVolume(key.slice(4), v); }
    else if (key.startsWith('mute.')) { s.mute[key.slice(5)] = v; this.audio.setMute(key.slice(5), v); }
    else { s[key] = ['reach', 'speed', 'pull', 'grabAssist', 'height', 'guideRate'].includes(key) ? +v : v; }
    if (key === 'quality') { const q = this.pickQuality(this.vr); this.world.setQuality(q); if (this.game || this.attract) this.reloadStageVisual(); }
    if (key === 'audioMode') this.audio.setMode(v);
    /* 254 回目の初見の評価（2 人に共通）: 遊んでいる途中で難易度や速さを変えても今のビルには効かない → その場で知らせる */
    if (this.game && this.screen === 'play' && ['difficulty', 'speed', 'autoGrab'].includes(key)) this.toast(key === 'difficulty' ? '難易度は、次に新しく始めたときから変わります' : '次に登るビルから変わります', 2600);
    this.saveSettings(); this.syncSettingsUI();
  }
  saveSettings() { if (!this.store.saveSettings(this.settings)) this.toast(this.store.error); }
  syncSettingsUI() {
    const s = this.settings;
    $$('[data-set]').forEach((el) => {
      const key = el.dataset.set;
      const val = key.startsWith('vol.') ? s.vol[key.slice(4)] : key.startsWith('mute.') ? s.mute[key.slice(5)] : s[key];
      if (el.tagName === 'BUTTON') el.classList.toggle('sel', String(val) === el.dataset.val), el.setAttribute('aria-pressed', String(String(val) === el.dataset.val));
      else if (el.type === 'checkbox') el.checked = !!val; else el.value = val;
      const out = el.parentElement?.querySelector('output'); if (out && el.type === 'range') out.textContent = key.startsWith('vol.') ? Math.round(val * 100) + '%' : key === 'height' ? val + 'cm' : (+val).toFixed(2) + '×';
    });
  }
  applyAudioSettings() { for (const [k, v] of Object.entries(this.settings.vol)) this.audio.vol[k] = v; for (const [k, v] of Object.entries(this.settings.mute)) this.audio.mute[k] = v; this.audio.setMode(this.settings.audioMode); }
  show(name) {
    this.screen = name;
    $$('.screen').forEach((el) => el.classList.toggle('show', el.id === 'scr-' + name));
    document.body.dataset.screen = name;
    this.touch.setVisible(name === 'play');
    if (name === 'top') { this.refreshTop(); this.audio.music('title', { loop: false }); }
    if (name === 'select') this.refreshSelect();
    if (name === 'calib') { $('#calib-vr').hidden = !this.vr; $('#calib-flat').hidden = this.vr; }
    if (this.vr) this.drawVRScreen();
    requestAnimationFrame(() => this.focusFirst());
  }
  /* 設定の「くわしい設定」: 押すと直後のまとまりを開閉する */
  bindMore() { document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-more]'); if (!b) return; const body = b.nextElementSibling, open = body.hidden; body.hidden = !open; b.setAttribute('aria-expanded', String(open)); const nm = b.dataset.more || 'くわしい設定'; b.textContent = open ? nm + 'をとじる ▲' : nm + ' ▼'; if (this.vr) this.drawVRScreen?.(); }); }
  focusFirst() { const root = this.overlay ? $('#ov-' + this.overlay) : $('#scr-' + this.screen); const f = root?.querySelector('[autofocus]:not([disabled]):not([hidden])') || root?.querySelector('button:not([disabled]):not([hidden])'); if (f && !this.vr) f.focus({ preventScroll: true }); }
  openOverlay(n) { this.overlay = n; $$('.overlay').forEach((o) => o.classList.toggle('show', o.id === 'ov-' + n)); this.focusFirst(); if (this.vr) this.drawVRScreen();
    /* 板の下にまだ続きがあるときは「▼ 下に続きがあります」を出す（初めての人の目で「音の欄が切れていて続きに気づかない」と言われた） */
    const p = $('#ov-' + n + ' .panel'); if (p) { const f = () => p.classList.toggle('more-below', p.scrollHeight - p.scrollTop - p.clientHeight > 12); if (!p.dataset.mb) { p.dataset.mb = 1; p.addEventListener('scroll', f, { passive: true }); p.addEventListener('click', () => setTimeout(f, 50)); } requestAnimationFrame(f); } }
  closeOverlay() { const was = this.overlay; this.overlay = null; $$('.overlay').forEach((o) => o.classList.remove('show')); if (was === 'settings' && this.screen === 'play' && this.paused) this.openOverlay('pause'); else this.focusFirst(); if (this.vr) this.drawVRScreen(); }
  openSettings() { this.syncSettingsUI(); this.openOverlay('settings'); }
  toast(msg, ms = 3500) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(this.toastT); this.toastT = setTimeout(() => t.classList.remove('show'), ms); }
  updatePadLabels() { const l = this.pad.labels; $$('.pad-ok').forEach((e) => (e.textContent = l.ok)); $$('.pad-back').forEach((e) => (e.textContent = l.back)); $$('.pad-start').forEach((e) => (e.textContent = l.start)); }
  refreshTop() {
    const r = this.progress.run;
    $('#btn-continue').hidden = !r;
    if (r) $('#btn-continue').querySelector('small').textContent = `${BUILDINGS[r.index]?.ja ?? ''}から・${DIFFICULTY[r.difficulty]?.ja ?? ''}・${r.score.toLocaleString()} 点・残り ${r.lives}`;
    const best = this.store.allBest(), rows = Object.entries(best).sort((a, b) => b[1] - a[1]).slice(0, 3);
    $('#best-list').innerHTML = rows.length ? rows.map(([k, v]) => { const [d, c] = k.split('|'); return `<li><b>${v.toLocaleString()}</b> ${DIFFICULTY[d]?.ja ?? d}・${controlJa(c)}</li>`; }).join('') : '<li>まだ記録がありません</li>';
  }
  refreshSelect() {
    const list = $('#bld-list'); list.innerHTML = '';
    { const n = this.badgeCount(), all = BUILDINGS.length * 2, lv = this.bandLevel(), book = $('#bdg-book'); this.world.setBand(lv);
      /* 349 回目の新しい目: 上の ◆◇ の点が何か分からない・全体の進みが見えない → 点は「バッジ」の文字の横へ移し、☆ の合計（全ビル）も並べる */
      const stT = BUILDINGS.reduce((t, x) => t + (this.progress.stars?.[x.id]?.stars || 0), 0), pips = `<span class="pips">${Array.from({ length: all }, (_, i) => `<i class="${i < n ? 'on' : ''}${i === all / 2 - 1 || i === all - 1 ? ' goal' : ''}"></i>`).join('')}</span>`;
      if (book) book.innerHTML = `<span class="star-how">☆ は 3 つ: 屋上まで・一度も落ちない・目標タイム以内（1 つできるごとに ☆ 1 つ）</span>${Object.keys(this.progress.cleared || {}).length ? `<span class="st-all">★ 合計 <b>${stT}</b> / ${BUILDINGS.length * 3}</span><span>バッジ ${pips} <b>${n}</b> / ${all}<small class="bk-how">（各ビル 2 個・クリアのあとに挑戦）</small></span><span class="rw${lv >= 1 ? ' got' : ''}">${lv >= 1 ? '✔' : '4 個で'} 金のハチマキ</span><span class="rw rb${lv >= 2 ? ' got' : ''}">${lv >= 2 ? '✔' : '8 個で'} 虹のハチマキ</span>` : ''}`; }
    BUILDINGS.forEach((b, i) => {
      const unlocked = i === 0 || this.progress.cleared[BUILDINGS[i - 1].id] || DEBUG;
      /* クリア済みの棟には、まだ取っていないバッジの条件を出す（次の目標が選ぶ前に分かるように）。条件は結果画面と同じ式 */
      const bg = this.progress.stars?.[b.id]?.badges || {}, half = Math.round(Math.round(b.floors * 2.6 * 4) / 2);
      const bh = this.progress.cleared[b.id] && !(bg.nohit && bg.fast) ? `<span class="bh">${bg.nohit ? '' : `<i>◇無傷: 落下 0・ぶつかる ${i === 0 ? '0 回' : i + ' 回まで'}</i>`}${bg.fast ? '' : `<i>◇はやわざ: ${fmtTime(half)} 以内</i>`}</span>` : '';
      const el = document.createElement('button'); el.className = 'bld t-' + b.theme; el.disabled = !unlocked; el.dataset.idx = i;
      el.innerHTML = `<span class="no">${i + 1}</span><strong>${b.ja}</strong><em>${b.en}</em><span class="d">${b.desc}</span><span class="ds">${shortDesc(b.desc)}</span><span class="h">${b.floors} 階・約 ${Math.round(b.floors * 2.6)}m<span class="par"><i>・</i>☆の目標 ${fmtTime(Math.round(b.floors * 2.6 * 4))}</span>${this.progress.cleared[b.id] ? '・クリア済み' : ''}</span><span class="stars">${'★'.repeat(this.progress.stars?.[b.id]?.stars || 0)}${'☆'.repeat(3 - (this.progress.stars?.[b.id]?.stars || 0))}${this.progress.stars?.[b.id]?.time != null ? ' 最速 ' + fmtTime(this.progress.stars[b.id].time) : ''}${this.progress.stars?.[b.id]?.badges?.nohit ? ' <i class="bd">◆無傷</i>' : ''}${this.progress.stars?.[b.id]?.badges?.fast ? ' <i class="bd">◆はやわざ</i>' : ''}</span>${bh}${unlocked ? '<span class="go">▶ 登る</span>' : '<span class="lock">前のビルをクリアすると登れます</span>'}`;
      el.addEventListener('click', () => { this.audio.unlock(); this.audio.play('uiOk'); this.startRun(i); });
      list.appendChild(el);
    });
  }

  // ---------- 進行 ----------
  controlKind() { return this.vr ? (this.settings.vrControl === 'direct' ? 'vr-direct' : 'vr-classic') : this.lastInputKind === 'pad' ? 'flat-pad' : this.lastInputKind === 'touch' ? 'flat-touch' : 'flat-kb'; }
  newGame(stageId, run) {
    const s = this.settings, direct = this.vr && s.vrControl === 'direct';
    const autoGrab = s.autoGrab === 'on' || (s.autoGrab === 'touch' && this.touch.active && !this.vr);
    /* 挑戦の途中で設定の難易度を変えても、その挑戦は始めたときの難易度のまま（記録の難易度と中身がずれないように） */
    const g = new Game({ stageId, difficulty: run?.difficulty ?? s.difficulty, control: direct ? 'direct' : 'classic', run, autoGrab, reachMul: s.reach, speedMul: s.speed, pull: s.pull, grabAssist: s.grabAssist, gripMode: s.gripMode });
    if (g.solver) g.solver.offset.z = 0.42 - this.calib.headZ;
    return g;
  }
  startPractice() { this.run = null; this.beginGame(this.newGame('practice', { score: 0, lives: RULES.lives }), true); }
  easierDifficulty() { return { challenge: 'standard', standard: 'beginner' }[this.run?.difficulty] || null; }
  startRun(i) { if (this.stageLoading) return; this.run = new Run({ difficulty: this.settings.difficulty, control: this.controlKind(), startIndex: i });
    /* 新しく始めたら、前の挑戦の「続きから」は消す（古い得点・残機が残り続けないように） */
    if (this.progress.run) { this.progress.run = null; this.store.saveProgress(this.progress); }
    this.beginGame(this.newGame(this.run.stageId, this.run)); }
  continueRun() {
    const r = this.progress.run; if (!r) return;
    if (this.stageLoading || !BUILDINGS[r.index]) return;
    this.settings.difficulty = r.difficulty; this.saveSettings(); this.syncSettingsUI();
    /* 保存してあった得点・残機のまま、その棟をすぐ始める（以前はビル選択へ戻していて、カードを選ぶと 0 点・残機 3 の新しい挑戦になっていた） */
    this.run = new Run({ difficulty: r.difficulty, control: r.control, startIndex: r.index, score: r.score, lives: r.lives });
    if (Array.isArray(r.results)) this.run.results = r.results.slice();   /* 1 棟目から通した挑戦の続きなら、最後に「全棟制覇」まで届くように */
    this.beginGame(this.newGame(this.run.stageId, this.run));
  }
  /* 棟の組み立てと材質の準備は時間がかかるので、「準備中」を出してから行い、準備が済んでから時計を動かす */
  beginGame(g, practice = false) {
    if (this.vr) return this.beginGameNow(g, practice);
    if (this.stageLoading) return; this.stageLoading = true; const tok = this.loadTok = (this.loadTok || 0) + 1;
    const el = $('#stage-load'); el.querySelector('b').textContent = (practice ? '練習壁' : g.def.ja) + ' を準備中…'; el.classList.add('show');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (tok !== this.loadTok) return;   /* 準備中にタイトルへ戻った */
      try { this.beginGameNow(g, practice); this.warmFrames = 4; }
      catch (e) { this.warmFrames = 0; this.stageLoading = false; el.classList.remove('show'); throw e; }
    }));
  }
  beginGameNow(g, practice = false) {
    this.game = g; this.practice = practice; this.attract = null;
    if (!practice && this.run) this.runAtStart = { run: this.run, score: this.run.score, lives: this.run.lives };
    this.splits = {}; this.hitLog = {};
    this.reloadStageVisual();
    this.prevPose = this.capture(); this.curPose = this.capture();
    this.acc = 0; this.paused = false; this.sinceHit = 9; this.idle = 0; this.ganbare = false; this.resumeGuard = 0;
    this.world.updateFlatCamera(0, g.climber.body, { snap: true });
    this.show('play'); this.closeOverlay();
    this.audio.stopMusic(); this.audio.music('start', { loop: false }); this.audio.prepare(practice ? 'practice' : CLIMB_SONG[g.def.theme]);
    this.startT = performance.now(); this.songT = 1.7;
    this.audio.startAmbient(g.def.theme);
    $('#hud-stage').textContent = g.def.ja;
    this.banner(practice ? '練習壁' : g.def.ja, practice ? '左右の手を交互に。窓と落下物を体験しよう' : 'スタート！');
    if (practice) this.audio.say(this.vr && this.settings.vrControl === 'direct' ? '窓枠に手を近づけて、グリップを握ってつかみます。つかんだ手を下へ引くと体が上がります。' : '左右の手を交互に上へ伸ばして登ります。片手は必ず窓枠をつかんでおきましょう。', this.settings.guideRate);
    this.coachStart(practice);
    if (this.vr) this.positionRigForStart();
  }
  reloadStageVisual() { this.world.setQuality(this.pickQuality(this.vr)); this.world.setStage(this.game || this.attract); if (this.vr) this.attachVRBits(); }
  retryBuilding(fromOver = false) {
    if (this.stageLoading || !this.game) return;
    const id = this.game.def.id;
    if (this.practice) return this.startPractice();
    if (fromOver || !this.run) this.run = new Run({ difficulty: this.settings.difficulty, control: this.controlKind(), startIndex: BUILDINGS.findIndex((b) => b.id === id) });
    /* 一時停止からのやり直しは、この棟を始めたときの得点・残機に戻す（以前は得点を持ったまま最初から登れて、同じ高さの得点を何度でも足せた） */
    else if (this.runAtStart && this.runAtStart.run === this.run) { this.run.score = this.runAtStart.score; this.run.lives = Math.max(this.runAtStart.lives, 1); }
    else { this.run.lives = Math.max(this.run.lives, 1); }
    this.beginGame(this.newGame(id, this.run));
  }
  nextBuilding() {
    if (this.practice || !this.run) return this.show('select');
    if (this.run.done) { if (this.run.results.length < BUILDINGS.length) return this.show('select'); this.audio.music('allclear', { loop: false }); return this.show('final'); }
    this.beginGame(this.newGame(this.run.stageId, this.run));
  }
  toTop() {
    this.paused = false; this.closeOverlay(); this.game = null; this.audio.stopAmbient();
    if (this.stageLoading) { this.loadTok = (this.loadTok || 0) + 1; this.stageLoading = false; $('#stage-load').classList.remove('show'); }
    this.attract = new Game({ stageId: 'b1', difficulty: 'beginner' }); this.attractBot = classicBot(this.attract);
    for (let i = 0; i < 60 * 9; i++) this.attract.step({ classic: this.attractBot() });
    this.reloadStageVisual();
    this.show('top');
  }
  pause(msg) {
    if (this.screen !== 'play' || this.paused) return;
    if (['clear', 'over'].includes(this.game?.state)) return;
    this.paused = true;
    /* 今どこまで来ているかを一時停止の板に出す（やり直すか続けるかを決めやすく）。理由の文があれば先に出す */
    { const g = this.game, st = g ? `${g.def.ja}・${Math.max(0, Math.floor(g.climber.body.y - 1.45))}m / ${Math.round(g.top)}m・得点 ${g.run.score.toLocaleString()}${this.practice ? '' : '・残機 ' + g.run.lives}` : ''; $('#pause-msg').textContent = [msg, st].filter(Boolean).join('　'); }
    this.openOverlay('pause'); this.audio.play('uiBack');
    this.audio.setPaused(true);
  }
  resume() {
    if (!this.paused) return;
    if (!this.vr && this.game && this.game.control === 'direct') { this.paused = false; this.closeOverlay(); this.audio.setPaused(false); return this.retryBuilding(); }   /* VR を抜けたあとの直接操作の棟は、通常 3D の操作で最初から */
    this.paused = false; this.closeOverlay(); this.clock = makeFrameClock(); this.acc = 0;
    this.resumeGuard = 1.2; // 復帰直後の 1.2 秒は、握り直さなくても保持を外さない（直後の落下を防ぐ）
    this.audio.setPaused(false);
    this.banner('再開', '');
  }
  onClear() {
    const g = this.game;
    this.audio.stopMusic(0.05); this.audio.music(CLEAR_SONG[g.def.id], { loop: false });
    this.audio.play('yatta');
    /* 最後の区間（屋上まで）も区間タイムの比較に入れる */
    if (!this.practice && this.splits) { const tm = Math.round(g.top); if (this.splits[tm] == null) this.splits[tm] = Math.round(g.time * 10) / 10; }
    setTimeout(() => {
      if (this.game !== g) return;
      if (this.practice) { this.fillResult(g, true); this.show('result'); return; }
      this.progress.cleared[g.def.id] = true;
      this.lastGoals = this.recordGoals(g);
      this.run.finishBuilding(g);
      /* 最後の棟でも、まずその棟の結果（星・バッジ・ごほうび・区間タイム）を見せてから「全棟制覇」へ進む。
         以前は制覇の画面へ直行していて、4 棟目で取ったバッジや虹のハチマキが一度も表示されなかった。自己ベストの判定は表示を作る前に行う */
      if (this.run.done) { this.progress.run = null; this.newBest = !!this.store.submitBest(this.run.difficulty, this.run.control, this.run.score); this.fillFinal(); this.store.saveProgress(this.progress); this.fillResult(g, false); $('#btn-next').textContent = this.run.results.length < BUILDINGS.length ? 'ビル選択へ' : '全棟制覇の結果へ ▶'; this.show('result'); }
      else { this.progress.run = { index: this.run.index, score: this.run.score, lives: this.run.lives, difficulty: this.run.difficulty, control: this.run.control, results: this.run.results }; this.store.saveProgress(this.progress); this.fillResult(g, false); this.show('result'); }
    }, 3600);
  }
  onGameOver() {
    const g = this.game;
    { const d = this.easierDifficulty(), b = $('#btn-over-easier'); if (b) { b.hidden = !d; if (d) b.textContent = `難易度を「${DIFFICULTY[d].ja}」にして再挑戦`; } }
    this.audio.stopMusic(0.05); this.audio.music('gameover', { loop: false });
    const prevBest = this.run ? this.store.best(this.run.difficulty, this.run.control) : 0;
    const isNew = this.run ? this.store.submitBest(this.run.difficulty, this.run.control, this.run.score) : false;
    this.progress.run = null; this.store.saveProgress(this.progress);
    setTimeout(() => { if (this.game !== g) return; $('#over-score').textContent = (this.run?.score ?? 0).toLocaleString(); { const sc = this.run?.score ?? 0, bs = this.store.best(this.run?.difficulty, this.run?.control);   /* 349 回目: 「自己ベスト更新！」だけでは、何の記録がどれだけ伸びたか分からなかった（新しい目 2 人の共通の高・中）→ 得点の記録と、前の記録・伸びた点数・届かなかった点数を書く */
        $('#over-best').textContent = isNew ? (prevBest > 0 ? `得点の自己ベスト更新！ ${prevBest.toLocaleString()} → ${sc.toLocaleString()} 点（+${(sc - prevBest).toLocaleString()}）` : '得点の自己ベスト（初めての記録）') : `得点の自己ベスト ${bs.toLocaleString()} 点（あと ${Math.max(0, bs - sc).toLocaleString()} 点で更新）`; }
      /* 349 回目: 「29m / 42m」が文字だけで、惜しかった感じが弱かった（2 人の共通の中）→ ビルの高さの横棒に、届いた所まで色を付ける */
      { const bar = $('#over-bar'); if (bar) { const k = Math.max(0, Math.min(1, g.maxMeters / Math.max(1, g.top))); bar.style.setProperty('--k', k.toFixed(3)); bar.dataset.label = `${Math.round(k * 100)}%`; } } $('#over-height').textContent = `${g.maxMeters}m / ${Math.round(g.top)}m（${g.def.ja}）・屋上まであと ${Math.max(1, Math.round(g.top) - g.maxMeters)}m`;
      /* いちばん多く当たった障害に合わせて、次に試すことを 1 行で（責めずに、具体的な動きを言う） */
      { const TIP = { drop: '落下物: 「▼ 上から！」が出た列から、横の手がかりへ 1 列ずれてやり過ごそう', bird: 'カモメ: 札の「上へ／手を下ろして」のとおりに動くと当たりにくい。止まって待つのがいちばん当たる', neon: 'ネオン看板: 光りだす前の「ジジッ」が聞こえたら、帯の外で待とう', gondola: 'ゴンドラ: 通り道の帯の外で、通り過ぎるのを待ってから登ろう', crane: '鉄骨: 往復の向きを見て、離れていく間に帯を抜けよう' };
        if (this.vr) Object.assign(TIP, { drop: '落下物: 住人の「こらー！」が聞こえたら、横の手がかりへ 1 列ずれてやり過ごそう', bird: 'カモメ: 鳴き声のする方を見て、飛んでくる高さより上か下へ体をずらそう。止まって待つのがいちばん当たる' });  /* VR には画面の札（▼ 上から！・よける向き）が出ないので、声と鳴き声を手がかりに言う */
        const top = Object.entries(this.hitLog || {}).sort((p, q) => q[1] - p[1])[0]; const tp = $('#over-tip'); if (tp) tp.textContent = top && TIP[top[0]] ? `ヒント — ${TIP[top[0]]}（今回 ${top[1]} 回ぶつかった）` : ''; } this.show('over'); }, 2200);
  }
  // ビルごとの 3 つの目標（星）: 登りきる・一度も落ちない・目標タイム以内。最高記録を保存する
  // 目標タイムは、自動操作の最速（1 棟目 39 秒）の約 3 倍を目安に（高さ 1m あたり 4 秒）
  goalsFor(g) { const par = Math.round(g.top * 4); return { par, got: [true, g.falls === 0, g.time <= par] }; }
  /* バッジ集めのごほうび: 全 8 個のうち 4 個で「金のハチマキ」、8 個で「虹のハチマキ」。主人公の見た目が変わる */
  badgeCount() { let n = 0; for (const b of BUILDINGS) { const x = this.progress.stars?.[b.id]?.badges; if (x?.nohit) n++; if (x?.fast) n++; } return n; }
  bandLevel() { const n = this.badgeCount(), all = BUILDINGS.length * 2; return n >= all ? 2 : n >= all / 2 ? 1 : 0; }
  recordGoals(g) {
    const r = this.goalsFor(g), n = r.got.filter(Boolean).length, st = (this.progress.stars = this.progress.stars || {}), prev = st[g.def.id] || { stars: 0, time: null };
    const isNew = n > prev.stars, faster = prev.time == null || Math.round(g.time) < prev.time;
    /* やりこみバッジ: 無傷（落下なし・命中は棟ごとの許容まで）・はやわざ（目標タイムの半分以内）。一度とれば残る。
       命中の許容: 1 棟目 0 回・2 棟目 1 回・3 棟目 2 回・4 棟目 3 回。計測（tools/dodge-sim.mjs の「予告を見て動く操作」16 回ずつ）で、命中 0 回は
       3 棟目 0〜2 回・4 棟目 0 回しか出ず、虹のハチマキ（バッジ 8 個）に事実上届かなかったため、後半の棟ほどゆるめた（同じ計測で 3〜5 回に 1 回届く見込み） */
    const allow = Math.max(0, BUILDINGS.findIndex((b) => b.id === g.def.id));
    const pb = prev.badges || {}, half = Math.round(r.par / 2), now = { nohit: g.falls === 0 && g.hits <= allow, fast: g.time <= half }, badges = { nohit: !!pb.nohit || now.nohit, fast: !!pb.fast || now.fast };
    r.badge = { half, allow, now, had: { nohit: !!pb.nohit, fast: !!pb.fast } }; const lvBefore = this.bandLevel();
    st[g.def.id] = { stars: Math.max(prev.stars, n), time: faster ? Math.round(g.time) : prev.time, splits: faster ? { ...(this.splits || {}) } : prev.splits, badges };
    r.bandUp = this.bandLevel() > lvBefore ? this.bandLevel() : 0; r.badgeCount = this.badgeCount(); this.world.setBand(this.bandLevel());
    return { ...r, n, isNew, faster, prevTime: prev.time, prevSplits: prev.splits || null, splits: { ...(this.splits || {}) } };
  }
  fillResult(g, practice) {
    $('#res-title').textContent = practice ? '練習完了！' : `${g.def.ja} 屋上到達！`;
    /* 数字 4 つは 1 行にまとめる（ごほうびカードが出ても、区間タイムまで 1 画面に収めるため） */
    $('#res-stats').innerHTML = `<li class="nums"><span>到達 <b>${Math.max(g.maxMeters, Math.round(g.top))}m（屋上）</b></span><span>時間 <b>${fmtTime(g.time)}</b></span><span>落下 <b>${g.falls}</b> 回・ぶつかった <b>${g.hits}</b> 回</span><span>得点 <b>${g.run.score.toLocaleString()}</b>（クリア +${RULES.clearBonus}）</span></li>`;
    if (!practice && this.lastGoals) { const G = this.lastGoals, names = ['屋上まで登りきる', '一度も落ちない', `星の目標タイム ${fmtTime(G.par)} 以内`];
      $('#res-stats').innerHTML += `<li class="goals"><b class="lbl">星（クリアの目標）${G.got.filter(Boolean).length} / 3</b>${names.map((nm, i) => `<span class="${G.got[i] ? 'ok' : 'ng'}">${G.got[i] ? '★' : '☆'} ${nm}</span>`).join('')}</li><li>${G.isNew ? '<b>星の記録を更新！</b> ' : ''}${G.prevTime != null ? `前回までの最速 ${fmtTime(G.prevTime)}${G.faster ? ' → <b>最速更新！</b>' : ''}` : 'はじめてのクリア！'}</li>`; }
    if (!practice && this.lastGoals?.badge) { const B = this.lastGoals.badge, row = (k, nm, hint) => `<span class="bdg${B.now[k] ? ' got' : B.had[k] ? ' had' : ''}">${B.now[k] || B.had[k] ? '◆' : '◇'} ${nm}${B.now[k] ? (B.had[k] ? '' : ' <b>NEW!</b>') : B.had[k] ? '（獲得ずみ）' : `<i>${hint}</i>`}</span>`;
      $('#res-stats').innerHTML += `<li class="goals bdgs"><b class="lbl">バッジ（やりこみ）</b>${[['nohit', row('nohit', B.allow ? `無傷バッジ（ぶつかるのは ${B.allow} 回まで）` : '無傷バッジ', (B.allow ? `まだ — ぶつかるのを ${B.allow} 回までにすると取れる` : 'まだ — 一度もぶつからずに登ると取れる') + `（今回 ぶつかった ${g.hits} 回${g.falls ? `・落下 ${g.falls}` : ''}）`)], ['fast', row('fast', `はやわざバッジ（${fmtTime(B.half)} 以内で登る）`, `まだ — あと ${Math.max(1, Math.ceil(g.time - B.half))} 秒速く`)]].sort((x, y) => (B.now[y[0]] && !B.had[y[0]]) - (B.now[x[0]] && !B.had[x[0]])).map(x => x[1]).join('')}</li>`; }
    if (!practice && this.lastGoals?.badge) { const G = this.lastGoals, all = BUILDINGS.length * 2, next = G.badgeCount >= all ? 0 : G.badgeCount >= all / 2 ? all : all / 2;
      /* 手に入れた瞬間は、文字 1 行ではなく「ごほうびカード」を結果のいちばん上に出す（ハチマキの絵＋きらめき） */
      /* ごほうびの合図: 連続つかみの音を、低い音から高い音へ 5 つ続けて鳴らす（新しい音の素材は足さない） */
      if (G.bandUp && !this.rewardRung) { this.rewardRung = true; [3, 5, 6, 7, 8].forEach((n, i) => setTimeout(() => { if (this.screen === 'result') this.audio.play('combo', { n, gain: 0.7 }); }, 700 + i * 120)); setTimeout(() => { this.rewardRung = false; }, 2500); }
      if (G.bandUp) $('#res-stats').insertAdjacentHTML('afterbegin', `<li class="reward lv${G.bandUp}"><span class="hk"><i></i><i></i></span><span class="rt"><small>ごほうび GET！</small><b>${G.bandUp === 2 ? '虹のハチマキ' : '金のハチマキ'}</b><em>バッジを ${G.badgeCount} 個あつめた。次に登るときから身につけます</em></span></li>`);
      $('#res-stats').innerHTML += `<li class="bandrow">${G.bandUp ? `<b class="bandup lv${G.bandUp}">${G.bandUp === 2 ? '虹のハチマキ' : '金のハチマキ'}を手に入れた！</b> ` : ''}バッジ ${G.badgeCount} / ${all}${next ? `（あと ${next - G.badgeCount} 個で${next === all ? '虹' : '金'}のハチマキ。主人公の頭の帯が${next === all ? '虹色' : '金色'}になる）` : '・全部そろった！'}</li>`; }
    if (!practice && this.lastGoals) $('#res-stats').innerHTML += this.sectionHtml(this.lastGoals.splits, this.lastGoals.prevSplits);
    { const ag = $('#btn-again'); if (ag) ag.hidden = !!practice; }
    $('#btn-next').textContent = practice ? 'ビル選択へ' : `次のビル: ${BUILDINGS[this.run.index]?.ja ?? ''}`;
  }
  /* VR の結果の板: 画面用の結果（#res-stats）を、板で読みやすい行に組み直す（数字は 1 行にまとめ、星・バッジは色分け、区間は「次にねらう所」と各区間の秒だけ） */
  vrResultLines() { const out = [], plain = [];
    for (const li of $$('#res-stats li')) { const cl = li.classList;
      if (cl.contains('reward')) out.push({ text: '★ ごほうび GET！ ' + (li.querySelector('b')?.textContent || ''), color: '#ffd34a', bold: true, size: 38 });
      else if (cl.contains('goals') && !cl.contains('bdgs')) out.push({ size: 26, parts: [...li.querySelectorAll('span')].map((sp) => ({ text: sp.textContent, bold: sp.classList.contains('ok'), color: sp.classList.contains('ok') ? '#ffd34a' : '#93a3b6' })) });
      else if (cl.contains('goals')) for (const sp of li.querySelectorAll('span')) out.push({ text: sp.querySelector('i') ? sp.textContent.replace(sp.querySelector('i').textContent, ' — ' + sp.querySelector('i').textContent)  /* 括弧の中に括弧が重なって読みにくかったので、区切りは「—」に */ : sp.textContent, size: 27, bold: sp.classList.contains('ok') || sp.classList.contains('got'), color: sp.classList.contains('ok') ? '#ffd34a' : sp.classList.contains('got') ? '#7fe3ff' : sp.classList.contains('had') ? '#6fb6c9' : '#93a3b6' });
      else if (cl.contains('bandrow')) out.push({ text: li.textContent, size: 25, color: '#cfe0ff' });
      else if (cl.contains('secs')) { out.push({ text: '区間（秒） ' + [...li.querySelectorAll('.sp')].map((sp) => sp.querySelector('em').textContent + ' ' + sp.querySelector('b').textContent).join(' ／ '), size: 23, color: '#9fb4d6' , opt: true }); out.push({ text: '→ ' + (li.querySelector('.sec-aim')?.textContent || ''), size: 26, bold: true, color: '#ffe9a8' }); }
      else if (cl.contains('nums')) for (const sp of li.querySelectorAll('span')) plain.push(sp.textContent.trim());
      else plain.push(li.textContent.trim()); }
    const head = []; if (plain.length >= 4) { head.push({ text: plain.slice(0, 3).join(' ・ '), size: 29, bold: true, color: '#ffffff' }); head.push({ text: plain[3], size: 29, bold: true, color: '#ffffff' }); plain.splice(0, 4); }
    const ri = out.findIndex((l) => l.size === 38), reward = ri >= 0 ? out.splice(ri, 1) : [];
    return [...reward, ...head, ...plain.map((t) => ({ text: t, size: 25, color: '#cfe0ff' })), ...out]; }
  /* 結果画面: 5m ごとの区間タイムを自己ベストの区間と比べ、次にねらう区間を 1 つ示す */
  sectionHtml(cur, best) {
    const ms = Object.keys(cur || {}).map(Number).sort((x, y) => x - y); if (ms.length < 2) return '';
    const r1 = (v) => Math.round(v * 10) / 10, rows = ms.map((m, i) => { const p = ms[i - 1], t = r1(cur[m] - (p ? cur[p] : 0));
      const b = best && best[m] != null && (!p || best[p] != null) ? r1(best[m] - (p ? best[p] : 0)) : null; return { from: p || 0, m, t, d: b == null ? null : r1(t - b) }; });
    const cmp = rows.some((r) => r.d != null); let aim, msg;
    if (cmp) { aim = rows.filter((r) => r.d != null).sort((x, y) => y.d - x.d)[0]; msg = aim.d > 0 ? `次は <b>${aim.from}〜${aim.m % 5 ? '屋上' : aim.m + 'm'}</b> をねらおう（自己ベストより ${aim.d.toFixed(1)} 秒おそかった）` : '<b>全区間で自己ベスト以上！</b> 次はどこをちぢめる？'; if (aim.d <= 0) aim = null; }
    else { aim = rows.slice().sort((x, y) => y.t - x.t)[0]; msg = `いちばん時間がかかったのは <b>${aim.from}〜${aim.m % 5 ? '屋上' : aim.m + 'm'}</b>。次はここをねらおう`; }
    const chip = (r) => `<span class="sp${r.d == null ? '' : r.d < 0 ? ' fast' : r.d > 0 ? ' slow' : ''}${r === aim ? ' aim' : ''}"><em>${r.from}〜${r.m % 5 ? '屋上' : r.m + 'm'}</em><b>${r.t.toFixed(1)}</b>秒${r.d == null ? '' : `<i>${r.d > 0 ? '+' : r.d < 0 ? '−' : '±'}${Math.abs(r.d).toFixed(1)}</i>`}</span>`;
    return `<li class="secs"><div class="sec-aim">${msg}</div><details class="sec-more"><summary class="sec-h">区間タイムを見る${cmp ? '（自己ベストとの差）' : ''}</summary><div class="sec-row">${rows.map(chip).join('')}</div></details></li>`;   /* 243 回目: 結果画面の文字を減らす（区間の表は押すと開く） */
  }
  fillFinal() {
    $('#fin-score').textContent = this.run.score.toLocaleString();
    $('#fin-list').innerHTML = this.run.results.map((r) => `<li><b>${stageById(r.id).ja}</b> <span style="color:var(--acc)">${'★'.repeat(this.progress.stars?.[r.id]?.stars || 0)}${'☆'.repeat(3 - (this.progress.stars?.[r.id]?.stars || 0))}</span>　屋上 ${Math.round(stageById(r.id).floors * 2.6)}m・${fmtTime(r.time)}・ぶつかった ${r.hits ?? 0}・落下 ${r.falls}</li>`).join('');
    $('#fin-best').textContent = this.newBest ? '自己ベスト更新！' : `自己ベスト ${this.store.best(this.run.difficulty, this.run.control).toLocaleString()} 点（${DIFFICULTY[this.run.difficulty].ja}・${controlJa(this.run.control)}）`;
  }
  banner(a, b) { const el = $('#banner'); el.querySelector('b').textContent = a; el.querySelector('span').textContent = b; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); this.vrBanner = { a, b, t: 2.2 }; this.vrBannerDrawn = false; }

  // ---------- 1 フレーム ----------
  loop(t, frame) {
    const dt = this.clock(t);
    this.trackPerf(dt);
    const pad = this.pad.poll(), kb = this.kb.poll(), tc = this.touch.poll();
    if (!this.game || this.paused || this.screen !== 'play') { this.kb.clearTaps(); this.touch.clearTaps(); }   /* 346・347 回目: メニュー・一時停止の間の押しを、遊びの始まりに持ち込まない */
    if (pad.connected && (pad.L || pad.R || Object.values(pad.edge).some(Boolean))) this.lastInputKind = 'pad';
    else if (kb.any) this.lastInputKind = 'kb';
    else if (tc.L || tc.R) this.lastInputKind = 'touch';
    const xi = this.vr ? this.xr.poll() : null; this.lastXI = xi;
    this.handleUIInput(dt, pad, kb, xi);
    if (kb.edge.debug) $('#debug').hidden = !$('#debug').hidden;
    const g = this.game;
    if (g && this.screen === 'play') {
      /* スマホを縦に持つと「横向きに」の幕が出る。その間に進まないよう一時停止する */
      if (!this.vr && !this.paused && !this.warmFrames && (this.rotMQ ||= matchMedia('(orientation:portrait) and (pointer:coarse) and (max-width:700px)')).matches) this.pause('横向きにしてから「再開」を押してください');
      const trackingLost = this.vr && (!xi?.head || xi.head.emulated);
      if (!this.paused && !trackingLost && !this.warmFrames) {
        this.acc = Math.min(this.acc + dt, 0.25);
        if (this.songT > 0) { this.songT -= dt; if (this.songT <= 0) this.audio.music(this.practice ? 'practice' : CLIMB_SONG[g.def.theme], { loop: true }); }
        let ran = 0;
        while (this.acc >= TICK) {
          this.acc -= TICK; ran++;
          this.prevPose = this.curPose;
          g.step(this.buildInput(pad, kb, tc, xi));
          this.curPose = this.capture();
          this.handleEvents(g.takeEvents());
          this.resumeGuard = Math.max(0, this.resumeGuard - TICK);
        }
        if (ran) { this.kb.clearTaps(); this.touch.clearTaps(); }   /* 346・347 回目: 短い押しは、ゲームが進んだフレームで使い終わる */
        this.sinceHit += dt;
        const moving = (pad.L || pad.R || kb.L || kb.R || tc.L || tc.R || this.vrMoving);
        this.idle = moving ? 0 : this.idle + dt;
        if (this.idle > 6 && !this.ganbare && g.state === 'play' && g.climber.heldCount() === 2) { this.audio.play('ganbare'); this.ganbare = true; }
        if (moving) this.ganbare = false;
      } else if (trackingLost && !this.paused) { this.toastOnce('追跡が途切れています。周りを明るくするか、コントローラーを視界に戻してください', 'track'); }
      this.updateHUD(g, dt);
    } else if (this.attract) {
      // トップの代表映像: 自動で登り、屋上に着いたら下からやり直す
      this.acc = Math.min(this.acc + dt, 0.25);
      while (this.acc >= TICK) { this.acc -= TICK; this.prevPose = this.curPose || this.capture(this.attract); this.attract.step({ classic: this.attractBot() }); this.curPose = this.capture(this.attract); this.attract.takeEvents(); }
      if (this.attract.state === 'clear' || this.attract.time > 240) { this.attract = new Game({ stageId: 'b1', difficulty: 'beginner' }); this.attractBot = classicBot(this.attract); this.world.game = this.attract; this.prevPose = this.curPose = null; }
    }
    const G = g || this.attract;
    if (G && this.curPose) {
      const a = Math.max(0, Math.min(1, this.acc / TICK));
      const interp = lerpPose(this.prevPose || this.curPose, this.curPose, a);
      const view = { mode: this.vr ? 'xr' : 'flat', noPip: this.screen !== 'play', interp, sinceHit: this.sinceHit, idle: this.idle, markers: this.settings.markers && g ? this.markersFor(G, interp, xi) : [] };
      this.world.update(dt, G, view);
      if (this.vr) this.updateVR(dt, G, interp, xi);
      else {
        // トップ等の画面: 主人公を画面の右寄りに置き、下から見上げてビルの高さを見せる
        const menu = this.screen !== 'play';
        const off = menu ? V(-1.4 + Math.sin(t / 7000) * 0.5, -1.3, 5.2) : undefined, lo = menu ? V(-2.3, 1.3, 0) : undefined;
        /* 266 回目: 高い所でも画面には壁しか映らず、高さを感じにくかった → ひとやすみの床（地上 4m より上）で 1.2 秒立ち止まったら、カメラをゆっくり後ろへ引いて街と空を見せる。動き出したらすぐ戻す */
        let vo = off, vl = lo;
        if (!menu && G && G.state === 'play' && !this.paused) { const c = G.climber, rest = c.body.y > 4 && c.grounded() && this.idle > 1.2; this.vistaT = Math.max(0, Math.min(1, (this.vistaT || 0) + (rest ? dt / 1.6 : -dt / 0.35))); }
        else this.vistaT = 0;
        /* 268 回目: ひとやすみの床に立つと体が壁から 1m 手前（カメラに近い所）に出て、画面の下で上半身が切れていた → 床に立っている間は注視点を下げる */
        if (!menu && G && G.state === 'play') { const c = G.climber, on = c.body.y > 4 && c.grounded(); this.standT = Math.max(0, Math.min(1, (this.standT || 0) + (on ? dt / 0.4 : -dt / 0.4))); } else this.standT = 0;
        /* 292 回目: 初見 2 人とも 3 回続けて「登っている間は 5m と 24m が同じ絵」→ 高さに応じて（6m〜30m で）カメラを少し上と後ろへ引き、わずかに見下ろす。
           壁が下へ遠ざかって窓が小さく並ぶ遠近が画面の下に入り、高いほど足もとが深く見える。上の見える範囲は 0.25m ほどしか減らない（落下物の予告は別に出る） */
        if (!menu && G && G.state === 'play' && !vo) { const y = interp.body.y, u0 = Math.max(0, Math.min(1, (y - 6) / 24)), hk = u0 * u0 * (3 - 2 * u0);
          vo = V(0.95 + 1.2 * hk, 0.35 + 0.35 * hk, 3.7 + 0.6 * hk); vl = V(-0.6 * hk, 0.85 - 0.4 * hk, 0); }   /* 305 回目: 5 回続けて「登っている間は壁しか映らない」→ 高い所ほど斜め右から見る（向きは最大 約 32°）。壁が奥へ遠ざかる遠近と、左の奥にビルの端の向こう（街・空）が入る */
        if (this.standT > 0 && !(this.vistaT > 0)) { const u = this.standT; vo = V(0.95, 0.35 + 0.15 * u, 3.7 + 0.5 * u); vl = V(0, 0.85 - 0.75 * u, 0); }
        /* 282 回目: 初見 2 人とも「5m と 24m が同じ絵で高さを感じない」→ 壁にぶら下がって（両手でつかんで）2.5 秒止まっていたら、カメラを 1.6 秒かけて上と後ろへ引き、壁ぞいに足もとを見下ろす（地上 8m より上。
           落下物・カモメ・閉まる窓が近いときは出さない＝上の予告を隠さない）。窓が遠くへ小さく並び、高い所にいることが画面から分かる。動き出すと 0.35 秒で戻す */
        if (!menu && G && G.state === 'play' && !this.paused && !(this.vistaT > 0)) { const c = G.climber, hz = G.hz, by = c.body.y;
          const calm = !hz.items.some((it) => Math.abs(it.x - c.body.x) < 2.5 && it.y > by - 1) && !hz.birds.some((q) => q.phase === 'warn' || (q.phase === 'fly' && Math.abs(q.y - by) < 3)) && !hz.win.some((w, i) => w.active && w.state === 'closing' && Math.abs(G.b.windows[i].y - by) < 3 && Math.abs(G.b.windows[i].x - c.body.x) < 2.5);
          const hang = by > 8 && !c.grounded() && c.hands.L.hold != null && c.hands.R.hold != null && !c.hands.L.reach && !c.hands.R.reach && this.idle > 2.5 && calm;
          this.downT = Math.max(0, Math.min(1, (this.downT || 0) + (hang ? dt / 1.6 : -dt / 0.35))); } else this.downT = 0;
        if (this.downT > 0) { const u = this.downT * this.downT * (3 - 2 * this.downT); vo = V(0.95 + 0.6 * u, 0.35 + 1.6 * u, 3.7 + 1.6 * u); vl = V(0.3 * u, 0.85 - 4.2 * u, 0); }
        if (this.vistaT > 0) { const u = this.vistaT * this.vistaT * (3 - 2 * this.vistaT); const sd = -1; vo = V(0.95 + sd * 4.0 * u, 0.35 + 1.6 * u, 3.7 + 4.8 * u); vl = V(sd * 5.0 * u, 0.85 - 0.8 * u, 0); }   /* 293 回目: 見下ろしが強く、壁と隣のビルしか映らなかった → 左外へ大きく回り、見下ろしを弱めて空と街並みを画面の左に入れる（主人公は画面の右寄り） */   /* 少し見下ろして、足もとの深さと遠くの街並みを入れる */   /* 左の壁の端へ寄せて、ビルの外（街・空）が画面の横に入るように（右は隣のビルの横の壁が近く、縞だけが大きく映った） */
        this.world.updateFlatCamera(dt, interp.body, !menu && this.clearCam(G) || { offset: vo, lookOffset: vl });
        /* 通常画面でも「聞く人」を主人公のそば（壁から 1.6m 手前）に追従させる。これまでは地面の原点に置いたままで、登った高さによって効果音の大きさが変わっていた（実測で 4〜6dB） */
        if (G && this.audio.ready) { const cp = this.world.camera.position; this.audio.setListener({ x: interp.body.x, y: interp.body.y + 0.3, z: 1.6 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 }, { x: interp.body.x, y: cp.y, z: cp.z }); }   /* 向きはカメラの距離から（190 回目。カメラは右へ 0.95m ずらしてあるが、注視点は体の真上なので左右の基準は体の x） */
      }
      this.updateFade(dt, G);
    }
    if (this.warmFrames === 2) this.world.prewarm(); else { this.world.render(); if (!this.vr) this.syncPip(); }   /* 311 回目: 小窓の枠は描いた直後に合わせる（前のフレームの位置を使うと、小窓が出た最初のフレームは枠なしの四角い絵だけになり、初見 2 人とも「切り抜きの粗い四角」と指摘） */
    if (this.warmFrames && --this.warmFrames === 0) { this.stageLoading = false; $('#stage-load').classList.remove('show'); this.acc = 0; this.clock = makeFrameClock(); this.startT = performance.now(); this.songT = 1.7; }
    if (DEBUG) this.drawDebug(dt);
  }
  capture(g = this.game) { const c = g.climber; return { body: { ...c.body }, hands: { L: { x: c.hands.L.x, y: c.hands.L.y }, R: { x: c.hands.R.x, y: c.hands.R.y } } }; }
  buildInput(pad, kb, tc, xi) {
    const g = this.game;
    if (g.control === 'direct') {
      const s = this.settings, seat = this.calib.seat;
      const head = xi?.head ? { x: xi.head.x, y: xi.head.y + seat, z: xi.head.z } : { x: 0, y: 1.6, z: 0 };
      const ctrl = {};
      this.vrMoving = false;
      for (const side of ['L', 'R']) {
        const c = xi?.[side];
        if (!c || c.x == null) { ctrl[side] = { valid: false }; continue; }
        // 到達距離の補助: 肩からの距離を伸ばす（腕の長さの設定）
        const sh = { x: head.x + (side === 'L' ? -0.18 : 0.18), y: head.y - 0.25, z: head.z + 0.05 };
        const k = s.reach;
        const p = { x: sh.x + (c.x - sh.x) * k, y: sh.y + (c.y + seat - sh.y) * k, z: sh.z + (c.z - sh.z) * k };
        let grip = s.gripMode === 'toggle' ? c.grip : c.grip;
        if (this.resumeGuard > 0 && g.solver.hands[side].held) grip = true;
        ctrl[side] = { ...p, valid: c.valid, grip };
        if (c.grip) this.vrMoving = true;
      }
      return { head, ctrl };
    }
    const fromXR = (side) => { const c = xi?.[side]; if (!c) return null; const m = Math.hypot(c.stick.x, c.stick.y); if (m < 0.5) return null; const a = Math.round(Math.atan2(c.stick.y, c.stick.x) / (Math.PI / 4)) * (Math.PI / 4); return { x: Math.cos(a), y: Math.sin(a) }; };
    // クラシック: どの入力機器でも「左の操作＝左手、右の操作＝右手」。同じ手に複数の入力があれば最初の 1 つだけ（二重に効かない）
    const L = (this.vr && fromXR('L')) || pad.L || kb.L || tc.L || null;
    const R = (this.vr && fromXR('R')) || pad.R || kb.R || tc.R || null;
    this.vrMoving = !!(L || R);
    return { classic: { L, R } };
  }
  handleEvents(evs) {
    const g = this.game, A = this.audio, b = g.b;
    const wpos = (i) => { const w = b.windows[i]; return { x: w.x, y: w.y + WIN.y0 + 0.7, z: 0 }; };
    /* 窓の音は、手や体に近い窓だけ大きく鳴らす。上下 9m 以内の窓はすべて開け閉めするので、全部を予告音で鳴らすと 1 分に 40〜80 回になり、
       そのたびに曲も下がって、肝心の近い窓の予告が埋もれていた（計測: 予告の約 7 割は 5m 以上離れた、手の届かない窓） */
    const zdist = (e) => { const z = g.hz.zones.find((q) => q.id === e.id), c = g.climber.body; if (!z) return 0; const dx = Math.max(0, Math.abs(c.x - z.x) - (z.w || 0) / 2), dy = Math.max(0, z.y0 - c.y, c.y - z.y1); return Math.hypot(dx, dy); };
    const wnear = (i) => { const p = wpos(i), c = g.climber; return Math.min(Math.hypot(p.x - c.body.x, p.y - c.body.y), Math.hypot(p.x - c.hands.L.x, p.y - c.hands.L.y), Math.hypot(p.x - c.hands.R.x, p.y - c.hands.R.y)); };
    for (const e of evs) {
      this.coachEvent(e);
      switch (e.type) {
        case 'reach': if (this.preGrab) this.preGrab[e.side] = null; this.world.climber?.impulse('reach', e.side); A.play('reach', { pos: handPos(g, e.side), gain: 0.7 }); break;
        case 'noreach': this.noReachFx(g, e); break;
        case 'miss': { /* 345 回目: 伸ばした手が届いたのにつかめなかった（その間に窓が閉まった・届かなくなった）とき、音も印も何も出ず、手が黙って戻るだけだった（遊びの出来事と音の対応表で見つけた抜け）→ 低く鈍い「壁をたたく」音（コンクリートの手ざわりの音を遅く・小さく）と、手の位置に赤い輪 */
          const h = g.climber.hands[e.side]; A.play('grab', { pos: handPos(g, e.side), material: 'concrete', side: e.side, gain: 0.45, rate: 0.72, minGap: 0.2 }); this.haptic(e.side, 0.2, 40);
          if (!this.vr && this.attract !== g) { (this.pulses = this.pulses || []).push({ x: h.x, y: h.y, side: 'X', t0: performance.now() }); if (this.pulses.length > 6) this.pulses.shift(); } break; }
        case 'grab': g.coachGrabs = (g.coachGrabs || 0) + 1; this.grabFx(g, e); this.world.climber?.impulse('grab', e.side); if (this.preGrab?.[e.side] !== e.hold) { A.play('grab', { pos: handPos(g, e.side), kind: g.b.holds[e.hold]?.kind, side: e.side }); this.haptic(e.side, 0.35, 30); } if (this.preGrab) this.preGrab[e.side] = null; if (Math.random() < 0.12 && g.climber.hands[e.side].y > 3) A.play('yoisho', { minGap: 10 });   /* 掛け声は 10 秒に 1 回まで（3 秒に 1 回だと 1 分に約 20 回で、耳につく） */ break;
        case 'release': if (e.reason === 'window') { A.play('itte'); this.haptic(e.side, 0.8, 80); } break;
        case 'windowWarn': { const d = wnear(e.win); if (d < 3) A.play('windowWarn', { pos: wpos(e.win), warn: true, gain: 1.5, duck: 0.6, duckLen: 0.45, minGap: 0.2 });   /* 265 回目: 曲と分けて録ると、近い窓の予告が曲の上に中央値 −1.7〜3.5 LU しか出ていなかった → +3.5dB・曲を少し深く長く下げる */ else if (d < 5.5) A.play('windowWarn', { pos: wpos(e.win), gain: 0.35, minGap: 0.4 }); break; }
        case 'windowClose': { const d = wnear(e.win); if (d < 5.5) A.play('windowClose', { pos: wpos(e.win), gain: d < 3 ? 0.9 : 0.4 }); break; }
        case 'windowOpen': if (wnear(e.win) < 4) A.play('windowOpen', { pos: wpos(e.win), gain: 0.5 }); break;
        case 'dropWarn': A.play('kora', { pos: { x: e.x, y: e.y, z: 0.1 }, warn: true, minGap: 0.5 }); break;
        case 'dropFall': A.play('hoi', { pos: { x: e.x, y: e.y, z: 0.1 } }); A.play('dropFall', { pos: { x: e.x, y: e.y, z: 0.3 }, warn: true, duck: 0.8, duckLen: 0.3 }); break;
        case 'dropBreak': A.play('dropBreak', { pos: { x: e.x, y: e.y, z: 0.3 }, item: e.item }); this.world.burst(e.x, e.y, e.item); break;
        case 'birdWarn': A.play('birdCall', { pos: { x: e.x, y: e.y, z: 0.4 }, warn: true, gain: 1.4, duck: 0.55 });   /* 265 回目: カモメの予告は曲の上に 0.8〜2.4 LU → +3dB・曲を深めに下げる */ A.sting?.('bird'); break;
        case 'birdFly': A.play('flap', { pos: { x: e.x, y: e.y, z: 0.4 } }); break;
        /* ネオンの帯電も窓と同じく、帯までの距離で鳴らし分ける（計測: 予告の中央値は主人公から 14m、3m 以内は 1 分に約 1 回だけだった） */
        case 'zoneWarn': { const d = zdist(e); if (d < 3.5) A.play('buzz', { pos: { x: e.x, y: e.y, z: 0.2 }, warn: true, duck: 0.75, duckLen: 0.4 }); else if (d < 6) A.play('buzz', { pos: { x: e.x, y: e.y, z: 0.2 }, gain: 0.35 }); break; }
        case 'zoneOn': { const d = zdist(e); if (d < 6) A.play('zap', { pos: { x: e.x, y: e.y, z: 0.2 }, gain: d < 3.5 ? 1 : 0.4 }); break; }
        case 'hit': this.hitLog[e.kind || 'drop'] = (this.hitLog[e.kind || 'drop'] || 0) + 1; this.hitFx(g, e); this.world.climber?.impulse('hit', e.side || 'R', { kind: e.kind, from: this.hitFrom(g, e), item: e.item, target: e.target }); A.play('hit'); A.play(e.kind === 'bird' ? 'wa' : 'itte', { minGap: 0.3 }); this.sinceHit = 0; if (e.side) this.haptic(e.side, 1, 120); this.world.burst(e.x, e.y, e.kind === 'neon' ? 'spark' : 'glass'); if (!this.vr) this.pad.rumble(120, 0.8); break;
        case 'combo': A.play('combo', { n: e.n }); this.popCombo(e); break;
        case 'grace': A.play('grace'); break;
        case 'fall': A.tapeStop(); A.play('fall'); A.play('are', { minGap: 0.5 }); if (!this.vr) this.pad.rumble(300, 1); this.haptic('L', 0.6, 200); this.haptic('R', 0.6, 200); break;
        case 'respawn': A.tapeStart(); A.play('respawn'); this.banner(e.ledge ? '「ひとやすみ」から もう一度' : '下から もう一度', this.practice ? '練習は何度でも' : `残り ${g.run.lives}`); if (this.vr) this.positionRigForStart(); break;
        case 'mantle': A.play('yoisho'); break;
        case 'clear': this.coachStart(false); $('#hit-pop')?.classList.remove('show'); $('#reach-tip')?.classList.remove('show');  /* 屋上到達の文字と、直前の当たりの知らせが重ならないように */ this.banner('屋上到達！', `+${RULES.clearBonus} 点`); this.onClear(); break;
        case 'gameover': this.banner('ゲームオーバー', ''); this.onGameOver(); break;
        case 'meter': if (e.m % 10 === 0) { A.play('floor'); if (this.world) this.world.cheer = 1.6; }   /* 10m ごとに少し嬉しい顔（203 回目） */ this.splitAt(g, e.m); break;
      }
    }
    // 音へ状況を伝える: 高度（環境音・曲の層）、片手・危険（緊張の層・心拍）、近くの大型障害とヘリ（ループ音の大きさ）
    { const c = g.climber, by = c.body.y, lp = { motor: 0, creak: 0, hum: 0, heli: Math.max(0, 1 - (g.top + 2 - by) / 14) };
      for (const z of g.hz.zones) { const k = Math.max(0, 1 - Math.hypot(z.x - c.body.x, (z.y0 + z.y1) / 2 - by) / 9); if (z.kind === 'gondola') lp.motor = Math.max(lp.motor, k * (z.wait > 0 ? 0.3 : 1)); else if (z.kind === 'crane') lp.creak = Math.max(lp.creak, k); else lp.hum = Math.max(lp.hum, k * (z.on || z.state === 'warn' ? 1 : 0.35)); }
      A.updateAmbient(by);
      /* 片手の継続時間はゲームの時間で数える（音の見回りの 0.12 秒ごとの実時間で数えると、描画が重い端末では短い片手が長く数えられ、心拍が鳴りっぱなしになっていた） */
      const oh = g.state === 'play' && c.heldCount() === 1 && !c.grounded(); if (!oh) this.ohStart = null; else if (this.ohStart == null || this.ohStart > g.time) this.ohStart = g.time;
      A.setIntensity({ height01: (by - 1.45) / Math.max(1, g.top - 1.45), oneHand: oh, oneHandFor: oh ? g.time - this.ohStart : 0, danger: g.state === 'grace' || g.hz.items.some((it) => it.phase === 'fall') || g.hz.birds.some((b) => b.phase === 'fly'), lives: this.practice ? 3 : g.run.lives, loops: lp }); }
  }
  haptic(side, i, ms) { if (this.vr) this.xr.pulse(side, i, ms); }
  toastOnce(msg, key) { if (this.toasted === key) return; this.toasted = key; this.toast(msg); setTimeout(() => { if (this.toasted === key) this.toasted = null; }, 6000); }
  /* 自己ベストとのタイム差: 5m ごとの通過時刻を覚え、最速のときの通過時刻と比べて見せる（練習壁は対象外） */
  splitAt(g, m) { if (this.practice || !this.splits || m % 5 || m <= 0 || this.splits[m] != null) return; const t = Math.round(g.time * 10) / 10; this.splits[m] = t;
    const best = this.progress.stars?.[g.def.id]?.splits?.[m]; if (best == null) return; const d = Math.round((t - best) * 10) / 10, el = $('#split-pop');
    el.textContent = `${m}m  自己ベストより ${Math.abs(d).toFixed(1)} 秒 ${d <= 0 ? 'はやい' : 'おそい'}`; el.classList.toggle('slow', d > 0); el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); }
  /* 屋上に着いたら、屋上側へ回り込んで、喜ぶ主人公の顔を正面から映す（ふだんは背中しか見えないので） */
  clearCam(g) { return g && g.state === 'clear' ? { offset: V(0.6, 0.45, -1.55), lookOffset: V(0, 0.4, 0), arc: true } : null; }
  /* つかんだ手ごたえ: その保持点から手の色の輪が広がり、画面がわずかに沈む（通常画面のみ） */
  grabFx(g, e) { if (this.vr || this.attract === g) return; const h = g.b.holds[e.hold]; if (!h) return; (this.pulses = this.pulses || []).push({ x: h.x, y: h.y, side: e.side, t0: performance.now() }); if (this.pulses.length > 6) this.pulses.shift(); this.world.camKickY = 0.035; }
  /* 倒した向きに届く所がないとき: その向きに赤い輪を小さく出し、低い音で知らせる（無反応に見えないように） */
  noReachFx(g, e) { if (this.vr || this.attract === g) return; const h = g.climber.hands[e.side], l = Math.hypot(e.dx, e.dy) || 1; (this.pulses = this.pulses || []).push({ x: h.x + e.dx / l * 0.3, y: h.y + e.dy / l * 0.3, side: 'X', t0: performance.now() }); if (this.pulses.length > 6) this.pulses.shift(); this.audio.play('uiBack', { gain: 0.35, minGap: 0.25 });
    /* 同じ理由で続けて手が出なかったら（6 秒以内に 2 回）、理由を短い文で知らせる。1 回だけなら × 印と音だけ（うるさくしない） */
    const now = performance.now(), nr = this._nr && this._nr.why === e.why && now - this._nr.t < 6000 ? this._nr : { why: e.why, n: 0 }; nr.n++; nr.t = now; this._nr = nr;
    /* 登り方が分かるまで（4m 未満）は 1 回目から知らせる（254 回目の初見の評価: 輪のない向きを押すとどうなるか分からない） */
    if (nr.n >= ((this.game?.maxMeters ?? 9) < 4 ? 1 : 2)) { nr.n = 0; const el = $('#reach-tip'); if (el) { el.textContent = e.why === 'unsupported' ? '片手だけでは動かせない。先に反対の手でつかもう' : 'その向きには手がかりがない。輪の出ている向きへ'; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); } } }
  /* 当たった原因を知らせる: 何が・どちらから・どこに当たったかを短い文と、その向きの画面のふちの赤い光で（次によけられるように） */
  /* 当たった物がどちらから来たか（体の反応と知らせの文で共通） */
  hitFrom(g, e) { const b = g.climber.body, dx = e.x - b.x, dy = e.y - b.y;
    const bird = e.kind === 'bird' ? g.hz.birds.filter((q) => q.phase === 'fly').sort((p, q) => Math.abs(p.x - e.x) - Math.abs(q.x - e.x))[0] : null;   /* カモメは飛んでいる向きから */
    return e.kind === 'drop' ? 'up' : bird ? (bird.dir > 0 ? 'left' : 'right') : e.kind === 'bird' || e.kind === 'gondola' || e.kind === 'crane' ? (dx < 0 ? 'left' : 'right') : Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy > 0 ? 'up' : 'down'; }
  hitFx(g, e) { if (this.vr || this.attract === g) return; const b = g.climber.body, dx = e.x - b.x, dy = e.y - b.y;
    const what = { drop: '落下物', bird: 'カモメ', gondola: 'ゴンドラ', crane: '鉄骨', neon: 'ネオンの火花' }[e.kind] || '障害物';
    const from = this.hitFrom(g, e);
    const where = e.target === 'L' ? '左手' : e.target === 'R' ? '右手' : '体';
    /* 323 回目: 「左からのネオンの火花が左手に！」は長くて、とっさに読めなかった（rv7）→ 向きは矢印だけ、物の名前は短く（ネオンの火花→火花）: 「◀ 火花が左手に！」 */
    const el = $('#hit-pop'), wd = e.kind === 'neon' ? '火花' : what, ar = { up: '▲ ', left: '◀ ', right: '', down: '▼ ' }[from] ?? ''; el.textContent = `${ar}${wd}が${where}に！${from === 'right' ? ' ▶' : ''}`;
    el.dataset.from = from; this.hitPopAt = performance.now(); el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); $('#reach-tip')?.classList.remove('show');   /* 当たりの知らせと重ならないよう、手の案内は消す */
    const ed = $('#hit-edge'); ed.dataset.from = from; ed.classList.remove('show'); void ed.offsetWidth; ed.classList.add('show'); }
  pulseAge(p) { return (performance.now() - p.t0) / 1000; }
  popCombo(e) { const el = $('#combo-pop'); el.textContent = `コンボ ×${e.n}  +${e.pts}`; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); }
  // 上から来る落下物の目印: その列の画面上の位置に「▼ 上から！」を出す（投げる住人が画面の外でも気づける）
  /* 練習壁の案内: 読まなくても、1 手ずつやってみて覚えられるように（通常画面のみ） */
  coachStart(on) { this.coach = on ? { step: 0, n: 0, shown: -1, doneT: 0 } : null; const el = $('#coach'); if (el) { el.hidden = !on; el.classList.remove('done'); } if (on) this.coachDraw(); }
  coachText(step) {
    const k = this.controlKind();
    if (k === 'vr-direct') return [['1 / 5', '左手を上の手がかりへのばそう', 'とどいたら、中指のボタン（グリップ）をにぎる'], ['2 / 5', '次は右手を上の手がかりへ', 'にぎったら、左手ははなしてだいじょうぶ'], ['3 / 5', '左・右・左…と交互に登ろう', 'にぎった手を胸へ引くと体が上がる（あと ' + Math.max(0, 4 - this.coach.n) + ' 手）'],
      ['4 / 5', '赤く光る窓と、縦の赤い帯の列はよけよう', '横の手がかりへ手をのばすと、となりの列へ移れる（あと ' + Math.max(0, 4 - this.coach.n) + ' 手）'], ['5 / 5', 'そのまま屋上まで登ろう！', '左手の甲に、高さと得点が出ています'], ['OK!', 'できました！', 'あとは屋上まで']][step];
    const L = k === 'flat-pad' || k === 'vr-classic' ? '左スティックを上へたおして、もどす' : k === 'flat-touch' ? '画面の左がわを上へなぞって、はなす' : 'W キーを押して、はなす';
    const R = k === 'flat-pad' || k === 'vr-classic' ? '右スティックを上へたおして、もどす' : k === 'flat-touch' ? '画面の右がわを上へなぞって、はなす' : '↑ キーを押して、はなす';
    const side = k === 'flat-pad' || k === 'vr-classic' ? 'スティックを横へたおすと、となりの列へ手が出ます' : k === 'flat-touch' ? '横へなぞると、となりの列へ手が出ます' : 'A・D（左手）と ←・→（右手）で、となりの列へ手が出ます';
    return [['1 / 5', '左手を上へのばそう', L], ['2 / 5', '次は右手を上へ', R], ['3 / 5', '左・右・左…と交互に登ろう', '3 回つづくとコンボで得点アップ（あと ' + Math.max(0, 4 - this.coach.n) + ' 手）'],
      ['4 / 5', '赤い帯の窓と「▼」の列はよけよう', side + '（あと ' + Math.max(0, 4 - this.coach.n) + ' 手）'], ['5 / 5', 'そのまま屋上まで登ろう！', '青い丸＝左手、オレンジの丸＝右手の行き先です'], ['OK!', 'できました！', 'あとは屋上まで']][step];
  }
  coachDraw() { const c = this.coach, el = $('#coach'); if (!c || !el) return; const t = this.coachText(c.step), key = c.step + ':' + c.n + ':' + this.controlKind(); if (key === c.key) return; c.key = key;
    if (this.vr) this.vrCoach.drawCoach(t[0], t[1], t[2], c.step === 5); el.querySelector('i').textContent = t[0]; el.querySelector('b').textContent = t[1]; el.querySelector('span').textContent = t[2];
    if (c.shown !== c.step) { c.shown = c.step; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); } }
  coachEvent(e) { const c = this.coach; if (!c || e.type !== 'grab') return; const was = c.step;
    if (c.step === 0 && e.side === 'L') c.step = 1; else if (c.step === 1 && e.side === 'R') c.step = 2;
    else if (c.step === 2 || c.step === 3) { if (++c.n >= 4) { c.step++; c.n = 0; } }
    else if (c.step === 4) { if (++c.n >= 6) { c.step = 5; $('#coach').classList.add('done'); c.doneT = 4; } }
    if (c.step !== was && c.step < 5) this.audio.play('combo', { gain: 0.5, minGap: 0.2 });
    this.coachDraw(); }
  coachTick(dt) { const c = this.coach; if (!c) return; this.coachDraw(); if (c.step === 5 && (c.doneT -= dt) <= 0) this.coachStart(false); }
  updateHazardHints(g) {
    const el = $('#hz-ind'); if (!el) return; if (this.vr) { el.innerHTML = ''; return; }
    const cam = this.world.camera, by = g.climber.body.y, out = [];
    for (const it of g.hz.items) {
      if (it.y < by - 0.3) continue;
      const v = new THREE.Vector3(it.x, by + 1.2, 0.3).project(cam); const x = (v.x * 0.5 + 0.5) * innerWidth;
      if (x < 30 || x > innerWidth - 30) continue;
      /* 325 回目: 住人が画面に見えているとき、札が住人の頭に重なり、予告の相手そのものを隠していた（rv7）→ 予告中で住人の頭が札の高さに近いときは、札を頭の真上（70px 上）へ。頭が画面の上端に近くて真上に置けないときは、頭の横（右へ 120px）へずらす */
      let st = `left:${Math.round(x)}px`;
      if (it.phase !== 'fall') { const w = g.b.windows[it.win]; if (w) { const hv = new THREE.Vector3(w.x, w.y + WIN.y0 + 0.35, -0.1).project(cam), hy = (1 - (hv.y * 0.5 + 0.5)) * innerHeight;
        if (hv.z < 1 && hy > 60 && hy < innerHeight * 0.7) { if (hy - 70 >= 84) st += `;top:${Math.round(hy - 70)}px`; else if (hy < 84 + 80) st = `left:${Math.round(Math.min(innerWidth - 90, x + 120))}px`; } } }
      out.push(`<i class="${it.phase === 'fall' ? 'fall' : ''}" style="${st}">▼ ${it.phase === 'fall' ? '落ちてくる！' : '上から！'}</i>`);
    }
    /* 304 回目: 当たりの知らせ（1.8 秒）が消えかけのまま次の「▼ 落ちてくる！」と同じ高さに重なり、両方読めなかった（初見 2 人の高）→ 次の予告が出たら、前の当たりの知らせはすぐ消す（これから来る物の方が大事） */
    if (out.length && this.hitPopAt && performance.now() - this.hitPopAt < 1800) { const hp = $('#hit-pop'); if (hp && hp.classList.contains('show')) hp.classList.remove('show'); }
    /* カモメ: 来る側の画面の端に、飛んでくる高さで「どちらへよければよいか」を出す。
       その場で止まって待つといちばん当たりやすい（計測で約 8 割）ので、上か下の近い側を具体的に言う。
       「下へ」に切り替える高さは、案内どおりに動く自動操作で比べて決めた（胸より 0.45m 上から → 0.2m 上から、にすると命中 13.7% → 7.3%）*/
    { const c = g.climber, top = Math.max(c.hands.L.y, c.hands.R.y);
      for (const bd of g.hz.birds) { if (bd.phase !== 'warn' && (bd.x - c.body.x) * bd.dir > 0.6) continue;
        const v = new THREE.Vector3(c.body.x, bd.y, 0.4).project(cam), y = Math.max(96, Math.min(innerHeight - 96, (-v.y * 0.5 + 0.5) * innerHeight));
        const safe = (bd.y - top > 0.62 && bd.y - (by + 0.15) > 0.7) || (by - 0.7) - bd.y > 0.7, down = bd.y - by > 0.2 && !c.grounded(), fromL = bd.dir > 0;
        /* 地面や「ひとやすみ」に立っているときは下がれない。上にいるカモメへ「上へ」と言うと当たりに行ってしまうので、手を下ろして待つ */
        const msg = safe ? (bd.y > by ? '止まって待とう ✋' : 'そのまま！') : down ? '下へよけよう ▼' : c.grounded() && bd.y > by ? '手を下ろして待とう ✋' : '上へよけよう ▲';
        out.push(`<i class="bird ${fromL ? 'fl' : 'fr'}${safe ? ' ok' : ''}" style="top:${Math.round(y)}px">${fromL ? '▶ ' : ''}カモメ！ ${msg}${fromL ? '' : ' ◀'}</i>`); } }
    const html = out.join(''); if (html !== this._hzHtml) { el.innerHTML = html; this._hzHtml = html;
      /* カモメの札の幅を測って、小窓を札のすぐ外側に置く（札の文が長いと小窓に重なっていた） */
      let bw = 0; for (const q of el.querySelectorAll('.bird')) { const r = q.getBoundingClientRect(); bw = Math.max(bw, q.classList.contains('fl') ? r.right : innerWidth - r.left); } this.world.birdLabelW = bw; }
    this.syncPip();
  }
  syncPip() {
    { const pf = $('#pip'), pr = this.world.pipRect; if (pf) { if (pr) { pf.style.cssText = `left:${pr.x}px;top:${pr.y}px;width:${pr.w}px;height:${pr.h}px`; pf.hidden = false; const lb = pf.firstElementChild, tx = pr.bird ? 'クワッ！' : 'こらー！'; if (lb && lb.textContent !== tx) lb.textContent = tx; } else pf.hidden = true; } }
  }
  /* 237 回目の初見の指摘: どのキーでどの輪へ手が伸びるか画面にない → 登り方が分かるまで（下の操作案内と同じ間）、輪の横にキーを出す */
  updateRingKeys(g) {
    const el = $('#ring-keys'); if (!el) return; const k = this.lastInputKind, c = g.climber;
    const show = !this.vr && (k === 'kb' || k === 'pad' || k === 'touch') && g.control !== 'direct' && g.state === 'play' && !this.paused && (g.practice || (g.maxMeters < 4 && g.time <= 25));
    let html = '';
    if (show) { const cam = this.world.camera, K = k !== 'kb' ? { L: ['↑', '←'], R: ['↑', '→'] } : { L: ['W', 'A'], R: ['↑', '→'] };
      for (const s of ['L', 'R']) { if (c.hands[s].reach) continue; const t = c.findTarget(s, 0, 1), sd = c.findTarget(s, s === 'L' ? -1 : 1, 0);
        for (const [h, key, big] of [[t, K[s][0], 1], [sd && (!t || sd.id !== t.id) && sd.id !== c.hands[s].hold ? sd : null, K[s][1], 0]]) { if (!h) continue;
          const v = new THREE.Vector3(h.x, h.y, 0.1).project(cam), x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight;
          html += `<i class="${s}${big ? '' : ' sm'}" style="left:${Math.round(x + (s === 'L' ? -1 : 1) * (big ? 34 : 24))}px;top:${Math.round(y)}px">${key}</i>`; } } }
    if (el.innerHTML !== html) el.innerHTML = html;
    { const co = $('#kb-coach'); if (co) { const on = !this.vr && (k === 'kb' || k === 'pad') && g.control !== 'direct' && g.state === 'play' && !this.paused && !c.autoGrab && (g.coachGrabs || 0) < 2 && g.time <= 40 && !(performance.now() - (this.hitPopAt || -1e9) < 1800);   /* 当たりの知らせ（同じ高さに出る）の間は隠す */
      if (on) { const t = k === 'pad' ? ['倒して 伸ばす', '戻して つかむ'] : ['キーを押して 伸ばす', '離して つかむ']; const b = co.querySelectorAll('b'); if (b[0].textContent !== t[0]) { b[0].textContent = t[0]; b[1].textContent = t[1]; } }
      if (co.classList.contains('on') !== on) co.classList.toggle('on', on); } }
    /* 247 回目の初見の指摘: 「押す＝伸ばす・離す＝つかむ」は直感に反する → 届いたのに 0.7 秒以上押し続けていたら、1 回の挑戦で 3 回まで「離すとつかむ」と大きく出す */
    if (!this.vr && g.control !== 'direct' && g.state === 'play' && !this.paused && !c.autoGrab) { const now = performance.now(); this.holdWait ??= { L: 0, R: 0 };
      for (const s of ['L', 'R']) { const r = c.hands[s].reach;
        if (r && r.t >= 1) { if (!this.holdWait[s]) this.holdWait[s] = now; else if (now - this.holdWait[s] > 700 && (g.releaseTips || 0) < 3) { g.releaseTips = (g.releaseTips || 0) + 1; this.holdWait[s] = Infinity;
            const tip = $('#reach-tip'); if (tip) { tip.textContent = k === 'pad' ? 'スティックを戻すと つかむ！' : 'キーを離すと つかむ！'; tip.classList.remove('show'); void tip.offsetWidth; tip.classList.add('show'); } } }
        else this.holdWait[s] = 0; } }
  }
  updateHUD(g, dt = 1 / 60) {
    this.updateHazardHints(g);
    this.updateRingKeys(g);
    /* 下の操作案内: 登り方が分かったら（4m 登る か 25 秒たつ）消して足元を見やすくする。練習壁と一時停止中は出したまま */
    { const ht = $('#hud .hint') || document.querySelector('.hint'); if (ht) { const off = !g.practice && !this.paused && (g.maxMeters >= 4 || g.time > 25); if (ht.classList.contains('off') !== off) ht.classList.toggle('off', off); } const tz = $('#touch'); if (tz) { const ln = !g.practice && (g.maxMeters >= 4 || g.time > 25); if (tz.classList.contains('learned') !== ln) tz.classList.toggle('learned', ln); } }
    this.coachTick(this.paused ? 0 : dt);  /* 画面の更新回数（60/90/120Hz）によらず、できました表示は 4 秒 */
    const h = Math.max(0, Math.floor(g.climber.body.y - 1.45));
    $('#hud-height').textContent = `${h}m / ${Math.round(g.top)}m`;
    $('#hud-score').textContent = g.run.score.toLocaleString();
    $('#hud-lives').textContent = this.practice ? '∞' : '♥'.repeat(Math.max(0, g.run.lives));
    { const cb = $('#hud-combo'), v = g.combo >= 2 ? `×${g.combo}` : '0'; if (cb.textContent !== v) { cb.textContent = v; cb.classList.toggle('idle', g.combo < 2); if (g.combo >= 3 && !this.comboKnown) { this.comboKnown = true; try { localStorage.setItem('skyclimber-yk.v1.comboKnown', '1'); } catch (e) { /* 保存できなくても表示だけ切り替える */ } } } if (this.comboKnown !== this._cbShown) { this._cbShown = this.comboKnown; $('#hb-combo')?.classList.toggle('known', !!this.comboKnown); } }   /* 「—」では何をすれば増えるか分からない（初見の評価で 4 回指摘） */
    $('#hud-prog').style.height = Math.min(100, (g.climber.body.y / (g.top + 1.45)) * 100) + '%';
  }
  // 保持点の目印: 手の近く（1.2m 以内）の、つかめる保持点
  markersFor(g, P, xi) {
    const out = [], c = g.climber, seen = new Set();
    const targets = new Set(['L', 'R'].map((s) => c.hands[s].reach?.to).filter((v) => v != null));
    for (const h of c.index.near(P.body.x, P.body.y + 0.3, 1.25)) {
      if (out.length >= 48) break;
      const avail = g.hz.holdAvailable(h); const w = h.win >= 0 ? g.hz.win[h.win] : null;
      const closing = w && w.active && w.state === 'closing';
      if (!avail) continue;
      if (!this.vr && g.control !== 'direct' && !targets.has(h.id) && !closing) continue;   /* 321 回目: 通常画面のクラシック操作では、ほかの手がかりの点は出さない（行き先と横の行き先の輪で、入力ごとの行き先は分かる。点が多いと「意味の分からない灰色の丸」に見えた: rv6・rv7） */
      const d = Math.hypot(h.x - P.body.x, h.y - P.body.y - 0.3);
      out.push({ x: h.x, y: h.y, state: targets.has(h.id) ? 'target' : closing ? 'closing' : 'ok', a: Math.max(0.15, 1 - d / 1.3) * 0.75 });
      seen.add(h.id);
    }
    // 次の行き先: 上へ倒したら左右の手がどこへ伸びるかを、手ごとの色（左＝青・右＝橙）の大きな輪で先に見せる
    /* 274 回目: 左右の行き先が同じ・すぐ近くの手がかりだと、青と橙の輪が重なって 1 つに見えた（初見 2 人の指摘）→ 近いときは左右へ 9cm ずつ開いて少し小さく（2 つの輪が並ぶ） */
    const nx = g.control !== 'direct' && g.state === 'play' ? { L: c.hands.L.reach ? null : c.findTarget('L', 0, 1), R: c.hands.R.reach ? null : c.findTarget('R', 0, 1) } : {}, close = nx.L && nx.R && Math.hypot(nx.L.x - nx.R.x, nx.L.y - nx.R.y) < 0.16;
    if (g.control !== 'direct' && g.state === 'play') for (const s of ['L', 'R']) { if (c.hands[s].reach) continue; const t = nx[s]; if (t) out.unshift(close ? { x: t.x + (s === 'L' ? -0.09 : 0.09), y: t.y, state: s === 'L' ? 'nextL' : 'nextR', k: 0.78, a: 1 } : { x: t.x, y: t.y, state: s === 'L' ? 'nextL' : 'nextR', a: 1 });
      /* 横へ倒したときの行き先（左手は左、右手は右）も、小さめの輪で先に見せる */
      const sd = c.findTarget(s, s === 'L' ? -1 : 1, 0); if (sd && (!t || sd.id !== t.id) && sd.id !== c.hands[s].hold) out.unshift({ x: sd.x, y: sd.y, state: s === 'L' ? 'sideL' : 'sideR' }); }
    for (const p of this.pulses || []) { const k = this.pulseAge(p) / 0.32; if (k >= 0 && k < 1) out.unshift(p.side === 'X' ? { x: p.x, y: p.y, state: 'closing', s: 1.6 - k * 0.7, a: 1 - k * k } : { x: p.x, y: p.y, state: 'pulse' + p.side, s: 1.4 + k * 3.2, a: 1 - k * k }); }
    if (this.vr && g.control === 'direct') for (const s of ['L', 'R']) { const k = this.lastCtrlWorld?.[s]; if (!k) continue; const hd = g.findGrab(k); if (hd && !g.solver.hands[s].held) out.push({ x: hd.x, y: hd.y, state: 'grab', a: 1 }); }
    /* 307 回目: 輪は物の陰に隠さない描き方なので、胴の上の手がかりの輪が背中・胴の真ん中に重なり、体の形が読みにくかった（初見 2 人の共通の中）→ 胴の範囲（体の中心から横 0.26m・下 0.95m〜上 0.4m）にある輪は、
       小さな輪は 35% の大きさ（点）に、行き先の大きな輪は 0.85 倍にする（輪は 1 つの材質でまとめて描くので濃さでなく大きさで控えめにする。通常画面のみ） */
    if (!this.vr) for (const m of out) if (Math.abs(m.x - P.body.x) < 0.26 && m.y > P.body.y - 0.95 && m.y < P.body.y + 0.4) { if (m.state === 'nextL' || m.state === 'nextR') { m.k = (m.k ?? 1) * 0.85; } else if (m.state !== 'target') { m.a = (m.a ?? 1) * 0.35; m.dim = true; } }
    return out;
  }

  // ---------- 落下・壁への接近の暗転、ビネット ----------
  updateFade(dt, g) {
    let target = 0;
    if (g.state === 'fall') target = this.settings.fallFx ? Math.min(1, g.stateT / RULES.fallAnim) * 0.95 : 0.95;
    if (g.state === 'respawn') target = 1 - Math.min(1, g.stateT / RULES.fadeTime);
    if (this.vr && this.headWallFade) target = Math.max(target, this.headWallFade);
    if (this.vr && this.paused) target = Math.max(target, 0.55);
    this.world.fade += (target - this.world.fade) * (1 - Math.exp(-dt * 12));
    this.fadeMesh.material.opacity = this.world.fade; this.fadeMesh.visible = this.world.fade > 0.005;
    $('#fade').style.opacity = this.vr ? 0 : this.world.fade;
    // ビネット（VR で身体が動くときだけ視野の外側を暗く）
    if (this.vignette) { const mv = this.vr && this.settings.vignette ? Math.min(1, (this.rigSpeed || 0) / 1.2) : 0; this.vignette.material.uniforms.uAmt.value += (mv - this.vignette.material.uniforms.uAmt.value) * (1 - Math.exp(-dt * 8)); this.vignette.visible = this.vignette.material.uniforms.uAmt.value > 0.01; }
  }
  makeVignette() {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { uAmt: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform float uAmt; varying vec2 vUv; void main(){ float d = length(vUv - 0.5) * 2.0; gl_FragColor = vec4(0.0, 0.0, 0.0, smoothstep(0.55, 1.05, d) * uAmt * 0.85); }' }));
    m.position.z = -0.25; m.renderOrder = 35; m.visible = false; return m;
  }

  // ---------- VR ----------
  async enterVR() {
    try {
      await this.audio.unlock();
      this.vr = true;
      this.world.setQuality(this.pickQuality(true));
      this.world.renderer.xr.setFramebufferScaleFactor(this.world.quality.xrScale);
      await this.xr.start();
      const fv = this.world.quality.foveation; try { this.world.renderer.xr.setFoveation(fv); } catch (e) { /* 非対応 */ }
      this.audio.setMode(this.settings.audioMode);
      this.attachVRBits();
      this.world.scene.add(this.rayLine);
      this.vrScreen = 'vr-setup';
      if (this.screen === 'play' && this.game) { this.positionRigForStart(); this.pause('VR を開始しました。'); }
      else this.show('setup');
      this.perf.xrRate = this.xr.rate; this.perf.xrRates = this.xr.rates;
      this.toast(`VR 開始（${this.xr.rate ? this.xr.rate + 'Hz' : 'リフレッシュレート不明'}）`);
    } catch (e) { this.vr = false; this.toast('VR を開始できませんでした: ' + (e.message || e), 6000); console.error(e); }
  }
  onXREnd() {
    this.vr = false; this.rayLine.visible = false; this.vrPanel.mesh.visible = false; this.vrCoach.mesh.visible = false;
    this.world.rig.position.set(0, 0, 0); this.world.camera.position.set(0, 2, 4); this.world.setQuality(this.pickQuality(false)); this.world.resize();
    /* 直接つかむ操作の途中で VR を抜けると、通常画面では手を動かせない。その棟を通常 3D の操作で最初からやり直せるようにする */
    const direct = this.game && this.game.control === 'direct';
    if (this.screen === 'play') this.pause(direct ? 'VR を終了しました。「再開」を押すと、このビルを通常 3D の操作で最初から始めます。' : 'VR を終了しました。通常 3D で続けられます。');
    else if (this.screen === 'calib') this.show('calib');
    this.audio.resume();
  }
  attachVRBits() {
    if (!this.world.fpHands) return;
    this.world.stageRoot.add(this.hud.mesh); this.world.stageRoot.add(this.vrCoach.mesh);
  }
  positionRigForStart() {
    const g = this.game; if (!g) return;
    const xi = this.xr.poll(); const head = xi.head || { x: 0, y: 1.6, z: 0 };
    if (g.solver) { g.solver.offset.z = 0.42 - head.z; this.calib.headZ = head.z; g.solver.offset.x = g.climber.body.x - head.x; }
  }
  updateVR(dt, g, P, xi) {
    const rig = this.world.rig, seat = this.calib.seat;
    let rx, ry, rz;
    if (g.solver) { rx = g.solver.offset.x; ry = g.solver.offset.y + seat; rz = g.solver.offset.z; }
    else { const head = xi?.head || { x: 0, y: 1.6, z: 0 }; rx = P.body.x - head.x; ry = P.body.y + 0.2 - head.y; rz = 0.42 - (this.calib.headZ || head.z); }
    const prev = rig.position.clone();
    if (this.screen !== 'play') { rx = rig.position.x; ry = this.game ? ry : 0; rz = this.game ? rz : 4.5; if (!this.game) { rx = 1.5; ry = 6; } }
    rig.position.set(rx, ry, rz);
    this.rigSpeed = prev.distanceTo(rig.position) / Math.max(dt, 1e-3);
    // 頭が壁に近すぎる → 暗転（頭の姿勢は上書きしない）
    const headW = xi?.head ? V(xi.head.x + rx, xi.head.y + ry, xi.head.z + rz) : null;
    this.headWallFade = headW && this.game ? Math.max(0, Math.min(1, (0.14 - headW.z) / 0.08)) : 0;
    if (headW) this.audio.setListener(headW, V(0, 0, -1).applyQuaternion(xi.head.q), V(0, 1, 0).applyQuaternion(xi.head.q));
    // 一人称の手
    this.lastCtrlWorld = {};
    const fp = this.world.fpHands;
    for (const s of ['L', 'R']) {
      const c = xi?.[s];
      const held = g.climber.hands[s].hold != null ? g.b.holds[g.climber.hands[s].hold] : null;
      if (!c || c.x == null) { fp.hands[s].g.visible = !!held; if (held) fp.set(s, V(held.x, held.y - 0.06, 0.07), new THREE.Quaternion(), 0.9, V(held.x, held.y - 0.06, 0.07)); continue; }
      fp.hands[s].g.visible = true;
      const k = this.settings.reach, head = xi.head || { x: 0, y: 1.6, z: 0 };
      const sh = { x: head.x + (s === 'L' ? -0.18 : 0.18), y: head.y - 0.25, z: head.z + 0.05 };
      const local = V(sh.x + (c.x - sh.x) * k, sh.y + (c.y - sh.y) * k, sh.z + (c.z - sh.z) * k);
      const world = local.clone().add(V(rx, ry, rz));
      this.lastCtrlWorld[s] = { x: world.x, y: world.y, z: world.z };
      const curl = held ? 0.9 : c.grip ? 0.75 : c.trigger ? 0.45 : 0.15;
      // 腕は自分の肩のほうへ伸びる（袖が宙に浮いた棒に見えないように）
      const shoulderW = V(sh.x + rx, sh.y + ry, sh.z + rz);
      if (g.control !== 'direct' && this.screen === 'play') {
        // クラシック操作: 手はスティックで動く「論理の手」の位置に出す（保持点をつかむ／伸ばしている途中）
        const lp = P.hands[s], reaching = !!g.climber.hands[s].reach;
        const at = V(lp.x, lp.y - 0.06, reaching ? 0.12 : 0.07);
        fp.set(s, at, c.q, held ? 0.9 : reaching ? 0.1 : 0.3, at, dt, shoulderW);
      } else fp.set(s, world, c.q, curl, held ? V(held.x, held.y - 0.06, 0.07) : null, dt, held ? shoulderW : null);
    }
    // 手首の HUD（左手の甲）
    const lh = fp.hands.L.hand.group;
    this.hud.mesh.visible = this.screen === 'play' && fp.hands.L.g.visible;
    if (this.hud.mesh.visible) {
      this.hud.mesh.position.copy(lh.position).add(V(0, -0.02, 0.06).applyQuaternion(lh.quaternion));
      if (headW) this.hud.mesh.lookAt(headW);
      this.hud.draw({ height: Math.max(0, Math.floor(g.climber.body.y - 1.45)), score: g.run.score, lives: this.practice ? 9 : g.run.lives, combo: g.combo, label: g.def.ja });
    }
    /* 練習の案内の板: 頭の右側に、壁の少し手前（壁から 0.2m）でゆっくりついてくる（左手の甲の表示と重ならない側。頭に固定しないので酔いにくい）。
       以前は頭の 0.72m 前に置いていたが、壁までは 0.4m ほどしか無く、板が「壁より奥の距離なのに壁の手前に描かれる」状態になっていた（両目の距離感と前後関係が食い違い、目が疲れる）。
       壁より手前に収め、近くなるぶん小さくした */
    const cm = this.vrCoach.mesh; cm.visible = !!(this.coach && this.screen === 'play' && headW && !this.vrMenuActive());
    if (cm.visible) { const tx = headW.x + 0.42, ty = headW.y - 0.12, tz = Math.max(0.2, headW.z - 0.72); if (!this.vrCoachOn) cm.position.set(tx, ty, tz); else { const k = 1 - Math.exp(-dt * 2.2); cm.position.x += (tx - cm.position.x) * k; cm.position.y += (ty - cm.position.y) * k; cm.position.z += (tz - cm.position.z) * k; } cm.lookAt(headW); }
    this.vrCoachOn = cm.visible;
    // VR 内メニュー: 光線とトリガー
    const menu = this.vrMenuActive();
    this.vrPanel.mesh.visible = menu || (this.vrBanner && this.vrBanner.t > 0);
    if (this.vrBanner && this.vrBanner.t > 0 && !menu) { this.vrBanner.t -= dt; if (!this.vrBannerDrawn) { this.vrPanel.draw({ title: this.vrBanner.a, sub: this.vrBanner.b }); this.vrBannerDrawn = true; } if (this.vrBanner.t <= 0) { this.vrBannerDrawn = false; if (!menu) this.vrPanel.mesh.visible = false; } }
    this.rayLine.visible = menu;
    if (menu && xi) {
      const src = (xi.R && xi.R.ray) ? xi.R : xi.L;
      if (src?.ray) {
        const o = src.ray.origin.clone().add(V(rx, ry, rz)), d = V(0, 0, -1).applyQuaternion(src.ray.q);
        const h = this.vrPanel.hit(o, d);
        this.vrPanel.setHover(h.index);
        this.rayLine.position.copy(o); this.rayLine.quaternion.copy(src.ray.q); this.rayLine.scale.setScalar(h.point ? h.point.distanceTo(o) : 2);
        const pressed = (xi.R?.edge.trigger) || (xi.L?.edge.trigger) || (xi.R?.edge.a);
        if (pressed && h.index >= 0) { this.audio.play('uiOk'); this.vrAction(this.vrPanel.items[h.index].id); }
      }
    }
    // 一時停止: B/Y ボタン
    if (this.screen === 'play' && !this.paused && (xi?.L?.edge.b || xi?.R?.edge.b)) this.pause();
  }
  vrMenuActive() { return this.vr && (this.screen !== 'play' || this.paused || this.overlay); }
  // VR 内の画面（DOM の画面と同じ遷移を、板の上のボタンで）
  drawVRScreen() {
    if (!this.vr) return;
    if (this.screen === 'play' && !this.paused && !this.overlay) { this.vrBannerDrawn = false; return; } // プレイ中はメニューを描かない（バナーだけ）
    this.vrBanner = null;
    const s = this.settings, P = this.vrPanel;
    const diff = Object.values(DIFFICULTY).map((d) => ({ id: 'diff:' + d.id, label: d.ja, sel: s.difficulty === d.id }));
    if (this.overlay !== 'settings' && (this.paused || this.overlay === 'pause')) return P.draw({ title: '一時停止', sub: $('#pause-msg').textContent || '', buttons: [{ id: 'resume', label: '再開' }, { id: 'retry', label: 'このビルを最初から' }, { id: 'vrset', label: '設定' }, { id: 'top', label: 'タイトルへ' }], cols: 2 });
    if (this.overlay === 'settings') return P.draw({ title: '設定', sub: 'VR の操作と快適さ',
      buttons: [{ id: 'ctl', label: s.vrControl === 'direct' ? '操作: 直接つかむ' : '操作: クラシック', sub: 'スティックで手を動かす方式と切替' }, { id: 'grip', label: s.gripMode === 'hold' ? '保持: 握り続ける' : '保持: 押して切替' },
        { id: 'stance', label: s.stance === 'stand' ? '姿勢: 立って' : '姿勢: 座って' }, { id: 'reach', label: `到達距離 ${s.reach.toFixed(2)}×`, sub: '押すたびに 1.0→1.15→1.3' },
        { id: 'vig', label: s.vignette ? 'ビネット: 入' : 'ビネット: 切' }, { id: 'amode', label: s.audioMode === 'vr' ? '音: モダン' : s.audioMode === 'retrovr' ? '音: レトロ' : '音: クラシック' },
        { id: 'qual', label: `画質: ${s.quality === 'auto' ? '自動' : QUALITY[s.quality].ja}` }, { id: 'close', label: '閉じる' }], cols: 2, bh: 70 });
    switch (this.screen) {
      case 'setup': return P.draw({ title: 'SKY CLIMBER VR', sub: '操作方式と難易度', buttons: [
        { id: 'ctl:direct', label: '直接つかむ（標準）', sub: 'グリップで窓枠を握り、引いて登る', sel: s.vrControl === 'direct' }, { id: 'ctl:classic', label: 'クラシック', sub: '左右のスティックで左右の手', sel: s.vrControl === 'classic' },
        ...diff, { id: 'next', label: '次へ' }], cols: 2, bh: 82, footer: '本ゲームはClaude Codeのクラウドセッションで制作しました。' });
      case 'calib': return P.draw({ title: '高さを合わせる', lines: [{ text: 'まっすぐ立つ（または座る）姿勢で「測る」を押してください。頭の高さと前後の位置を記録し、座っている場合は届く高さを補います。' }],
        buttons: [{ id: 'measure:stand', label: '立って測る' }, { id: 'measure:seat', label: '座って測る' }, { id: 'practice', label: '練習壁で練習' }, { id: 'select', label: '練習をとばす' }], cols: 2 });
      case 'select': return P.draw({ title: 'ビル選択', buttons: BUILDINGS.map((b, i) => ({ id: 'bld:' + i, label: `${i + 1}. ${b.ja}`, sub: `${b.floors} 階・${this.progress.cleared[b.id] ? 'クリア済み・' + '★'.repeat(this.progress.stars?.[b.id]?.stars || 0) + '☆'.repeat(3 - (this.progress.stars?.[b.id]?.stars || 0)) + (this.progress.stars?.[b.id]?.time != null ? '・最速 ' + fmtTime(this.progress.stars[b.id].time) : '')  /* 平面の選択画面と同じ星の並び */ : (i === 0 || this.progress.cleared[BUILDINGS[i - 1].id] || DEBUG) ? '登れます' : '前のビルをクリア'}`, disabled: !(i === 0 || this.progress.cleared[BUILDINGS[i - 1].id] || DEBUG) })).concat(this.progress.run && BUILDINGS[this.progress.run.index] ? [{ id: 'continue', label: '続きから', sub: `${BUILDINGS[this.progress.run.index].ja}・${DIFFICULTY[this.progress.run.difficulty]?.ja ?? ''}・${this.progress.run.score.toLocaleString()} 点・残り ${this.progress.run.lives}` }] : []).concat([{ id: 'practice', label: '練習壁' }, { id: 'top', label: 'タイトルへ' }]), cols: 2, bh: 76 });
      case 'result': return P.draw({ title: $('#res-title').textContent, lines: this.vrResultLines(), buttons: [{ id: 'next', label: $('#btn-next').textContent }, { id: 'top', label: 'タイトルへ' }], cols: 2 });
      case 'final': return P.draw({ title: '4 棟すべて制覇！', sub: `${$('#fin-score').textContent} 点`, lines: $$('#fin-list li').map((l) => ({ text: l.textContent, size: 26 })).concat([{ text: $('#fin-best').textContent, color: '#ffd34a', bold: true }]), buttons: [{ id: 'select', label: 'もう一度' }, { id: 'top', label: 'タイトルへ' }], cols: 2 });
      case 'over': return P.draw({ title: 'ゲームオーバー', sub: `${$('#over-score').textContent} 点・${$('#over-height').textContent}`, lines: [{ text: $('#over-best').textContent, color: '#ffd34a' }].concat($('#over-tip')?.textContent ? [{ text: $('#over-tip').textContent, size: 22 }] : []), buttons: [{ id: 'overretry', label: 'このビルから再挑戦' }].concat(this.easierDifficulty() ? [{ id: 'overeasier', label: $('#btn-over-easier').textContent }] : [], [{ id: 'top', label: 'タイトルへ' }]), cols: 2 });
      case 'top': default: return P.draw({ title: 'SKY CLIMBER VR', sub: 'VR を始めました', buttons: [{ id: 'gosetup', label: 'はじめる' }, { id: 'exitvr', label: 'VR を終了' }], cols: 2, footer: '本ゲームはClaude Codeのクラウドセッションで制作しました。' });
    }
  }
  vrAction(id) {
    const s = this.settings;
    const [k, v] = id.split(':');
    if (k === 'diff') this.setSetting('difficulty', v);
    else if (k === 'ctl' && v) this.setSetting('vrControl', v);
    else if (id === 'ctl') this.setSetting('vrControl', s.vrControl === 'direct' ? 'classic' : 'direct');
    else if (id === 'grip') this.setSetting('gripMode', s.gripMode === 'hold' ? 'toggle' : 'hold');
    else if (id === 'stance') this.setSetting('stance', s.stance === 'stand' ? 'seat' : 'stand');
    else if (id === 'reach') this.setSetting('reach', s.reach >= 1.29 ? 1.0 : s.reach >= 1.14 ? 1.3 : 1.15);
    else if (id === 'vig') this.setSetting('vignette', !s.vignette);
    else if (id === 'amode') this.setSetting('audioMode', s.audioMode === 'vr' ? 'retrovr' : s.audioMode === 'retrovr' ? 'classic' : 'vr');
    else if (id === 'qual') { const order = ['auto', ...QUALITY_ORDER]; this.setSetting('quality', order[(order.indexOf(s.quality) + 1) % order.length]); }
    else if (id === 'close') this.closeOverlay();
    else if (id === 'next') { if (this.screen === 'setup') this.show('calib'); else this.nextBuilding(); }
    else if (k === 'measure') {
      let xi = this.xr.poll(); if (!xi.head && this.lastXI && this.lastXI.head) xi = this.lastXI; const hy = xi.head ? xi.head.y : 1.6;
      this.settings.stance = v === 'seat' ? 'seat' : 'stand';
      const standEye = (s.height / 100) * 0.93;
      /* 立って測って目の高さが 1.4m 未満（子ども・小柄な人）のときは、座位と同じように目の高さを補い、腕の届く距離も背の比で伸ばす。
         こうしないと、手がかりの間隔（約 0.66m）に短い腕が届かず登れない。届く距離は上げるだけで、手で広げた設定は下げない */
      const small = v !== 'seat' && hy > 0.7 && hy < 1.4;
      this.calib.seat = v === 'seat' || small ? Math.max(0, standEye - hy) : 0;
      this.calib.headZ = xi.head ? xi.head.z : 0;
      let grew = 0; if (small) { const auto = Math.min(1.4, Math.round((standEye / hy) * 20) / 20); if (auto > s.reach) { s.reach = auto; grew = auto; if (this.game) this.game.climber.reachMul = auto; } }
      this.saveSettings(); this.toast(v === 'seat' ? `座位: 目の高さを ${this.calib.seat.toFixed(2)}m 補います` : small ? `目の高さ ${hy.toFixed(2)}m に合わせて、高さを ${this.calib.seat.toFixed(2)}m 補いました${grew ? `（腕の届く距離 ×${grew.toFixed(2)}）` : ''}` : `立位: 目の高さ ${hy.toFixed(2)}m を記録しました`);
      this.audio.play('respawn');
    }
    else if (id === 'practice') this.startPractice();
    else if (id === 'continue') this.continueRun();
    else if (id === 'select') { this.run = null; this.show('select'); }
    else if (k === 'bld') this.startRun(+v);
    else if (id === 'top') this.toTop();
    else if (id === 'gosetup') this.show('setup');
    else if (id === 'exitvr') this.xr.end();
    else if (id === 'resume') this.resume();
    else if (id === 'retry') this.retryBuilding();
    else if (id === 'overretry') this.retryBuilding(true);
    else if (id === 'overeasier') $('#btn-over-easier').click();
    else if (id === 'vrset') this.openOverlay('settings');
    this.drawVRScreen();
  }

  // ---------- ゲームパッド・キーボードでの画面操作 ----------
  handleUIInput(dt, pad, kb, xi) {
    if (this.vr) return;
    const start = pad.edge.start || kb.edge.pause;
    if (start) { if (this.screen === 'play') { if (this.paused) this.resume(); else this.pause(); } else if (this.overlay) this.closeOverlay(); }
    const inMenu = this.overlay || this.screen !== 'play' || this.paused;
    if (!inMenu) return;
    const nx = pad.nav.x, ny = pad.nav.y;
    const mv = [['r', nx > 0], ['l', nx < 0], ['u', ny > 0], ['d', ny < 0]].find(([k, h]) => this.rep(k, h, dt) && h);
    for (const [k, h] of [['r', nx > 0], ['l', nx < 0], ['u', ny > 0], ['d', ny < 0]]) if (!h) this.rep(k, false, dt);
    if (mv) { this.moveFocus(mv[0]); this.audio.play('uiMove'); }
    const root = this.overlay ? $('#ov-' + this.overlay) : $('#scr-' + this.screen);
    if (pad.edge.ok) { const a = document.activeElement; if (a && a !== document.body && root?.contains(a)) { if (a.type === 'range') { /* 左右で値を変える */ } else a.click(); } else this.focusFirst(); }
    if (pad.edge.back || kb.edge.back) { this.audio.play('uiBack'); if (this.overlay) { if (this.overlay === 'pause') this.resume(); else this.closeOverlay(); } else if (['setup', 'calib', 'select', 'help'].includes(this.screen)) this.show(this.screen === 'select' ? 'calib' : this.screen === 'calib' ? 'setup' : 'top'); }
  }
  moveFocus(dir) {
    const root = this.overlay ? $('#ov-' + this.overlay) : $('#scr-' + this.screen);
    if (!root) return;
    const els = Array.from(root.querySelectorAll('button:not([disabled]):not([hidden]), input, select')).filter((e) => e.offsetParent !== null);
    if (!els.length) return;
    const a = document.activeElement;
    if (!els.includes(a)) { els[0].focus(); return; }
    /* 選択肢（画質など）は左右で切り替える。ゲームパッドだけでも変えられるように */
    if (a.tagName === 'SELECT' && (dir === 'l' || dir === 'r')) { const n = a.options.length, i = Math.max(0, Math.min(n - 1, a.selectedIndex + (dir === 'r' ? 1 : -1))); if (i !== a.selectedIndex) { a.selectedIndex = i; a.dispatchEvent(new Event('change', { bubbles: true })); this.audio.play('uiMove'); } return; }
    if (a.type === 'range' && (dir === 'l' || dir === 'r')) { const st = +a.step || 0.05; a.value = +a.value + (dir === 'r' ? st : -st); a.dispatchEvent(new Event('input')); return; }
    const r0 = a.getBoundingClientRect(), c0 = { x: r0.left + r0.width / 2, y: r0.top + r0.height / 2 };
    let best = null, bs = Infinity;
    for (const e of els) { if (e === a) continue; const r = e.getBoundingClientRect(), c = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; const dx = c.x - c0.x, dy = c.y - c0.y;
      const ok = dir === 'r' ? dx > 4 : dir === 'l' ? dx < -4 : dir === 'u' ? dy < -4 : dy > 4; if (!ok) continue;
      const hz = dir === 'r' || dir === 'l', main = hz ? Math.abs(dx) : Math.abs(dy);
      /* 横ずれは「中心どうしの差」ではなく「幅（高さ）の重なり」で測る。重なっていれば 0。こうしないと、行いっぱいの横長ボタンは中心が遠いので選ばれず、十字移動で届かない部品ができていた */
      const gap = hz ? Math.max(0, r.top - r0.bottom, r0.top - r.bottom) : Math.max(0, r.left - r0.right, r0.left - r.right), side = gap > 0 ? gap + 8 : Math.min(hz ? Math.abs(dy) : Math.abs(dx), 6) * 0.2; const sc = main + side * 2.5; if (sc < bs) { bs = sc; best = e; } }
    (best || a).focus(); best?.scrollIntoView?.({ block: 'nearest' });
  }

  // ---------- 性能の記録と自動画質 ----------
  trackPerf(dt) {
    const p = this.perf; p.frames.push(dt); if (p.frames.length > 240) p.frames.shift();
    if (dt > 0.05) p.long++;
    if (this.settings.quality !== 'auto' || this.screen !== 'play' || this.paused) return;
    const now = performance.now(); if (now - p.lastAdjust < 8000 || p.frames.length < 200) return;
    const sorted = [...p.frames].sort((a, b) => a - b), p90 = sorted[Math.floor(sorted.length * 0.9)];
    const target = this.vr ? 1 / (this.xr.rate || 72) : 1 / 60;
    const i = QUALITY_ORDER.indexOf(this.world.quality.id);
    // 下げるのは 90% 値が目標の 1.25 倍を超えたときだけ。上げ直しはしない（頻繁に往復させない）
    if (p90 > target * 1.25 && i < QUALITY_ORDER.length - 1) {
      const nq = QUALITY_ORDER[i + 1]; p.log.push({ t: Math.round(now / 1000), from: this.world.quality.id, to: nq, p90 }); p.lastAdjust = now; p.frames = [];
      (this.autoCap = this.autoCap || {})[this.vr ? 'xr' : 'flat'] = nq;
      this.world.setQuality(nq); this.toast(`動きを滑らかにするため、画質を「${QUALITY[nq].ja}」に下げました（設定で固定できます）`);
    }
  }
  drawDebug(dt) {
    const p = this.perf, el = $('#debug'); if (el.hidden) el.hidden = false;
    if ((this.dbgT = (this.dbgT || 0) + dt) < 0.25) return; this.dbgT = 0;
    const s = [...p.frames].sort((a, b) => a - b), avg = s.reduce((a, b) => a + b, 0) / (s.length || 1), p95 = s[Math.floor(s.length * 0.95)] || 0;
    const info = this.world.renderer.info, ds = this.world.drawSize(), mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + 'MB' : '-';
    el.textContent = `FPS ${(1 / avg).toFixed(1)}  p95 ${(p95 * 1000).toFixed(1)}ms  長いフレーム ${p.long}\n描画 ${info.render.calls} 回  三角形 ${(info.render.triangles / 1000).toFixed(0)}k  テクスチャ ${info.memory.textures}\n描画バッファ ${ds.w}×${ds.h}（CSS ${ds.css.w}×${ds.css.h}・DPR ${ds.dpr}）  画質 ${this.world.quality.id}\nJS ヒープ ${mem}  XR ${this.vr ? (this.xr.rate || '?') + 'Hz' : '-'}  状態 ${this.game?.state ?? '-'}`;
  }
}
function lerpPose(a, b, t) {
  const L = (p, q) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
  // 復帰などの大きな跳び（1m 超）は補間しない
  const jump = Math.hypot(a.body.x - b.body.x, a.body.y - b.body.y) > 1;
  if (jump) return b;
  return { body: L(a.body, b.body), hands: { L: L(a.hands.L, b.hands.L), R: L(a.hands.R, b.hands.R) } };
}
function handPos(g, s) { const h = g.climber.hands[s]; return { x: h.x, y: h.y, z: 0.1 }; }
function fmtTime(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${m}:${String(s).padStart(2, '0')}`; }
function controlJa(c) { return { 'vr-direct': 'VR 直接', 'vr-classic': 'VR クラシック', 'flat-pad': 'ゲームパッド', 'flat-kb': 'キーボード', 'flat-touch': 'タッチ' }[c] || c; }

const app = new App();
app.boot();
