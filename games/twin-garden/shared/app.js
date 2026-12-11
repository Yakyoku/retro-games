// ツイン・ガーデン — アプリ本体（2D 版・VR 版で共通）。画面遷移・固定 tick・保存・音・一時停止をまとめる。
// 描画（view）と画面表示（ui）はページごとに差し替える。
//   view: { setGame(game), onEvents(events, game), render(game, alpha, dtSec, now) }
//   ui:   { showMenu(def, focus), hideMenu(), hud(game, app), banner(game, app), flash(text) }
import { Game } from './core/game.js';
import { FixedStepper } from './core/stepper.js';
import { STAGES, LESSONS } from './core/stages.js';
import { Input, RESERVED_KEYS } from './ui/input.js';
import { Store, lessonReached, arcadeReached } from './ui/save.js';
import { buildMenu } from './ui/menus.js';
import { Audio, playEvents, BEST_DELAY } from './audio/audio.js';
import { C } from './core/config.js';

// 使ったわざ（閉じ方 4 つ・れんさ・一度に捕まえた数）と、まだ使っていないわざの 1 つをやさしい言葉で「つぎは」。
// 結果の画面で見せ、遊び方の幅に気づかせる（2D・VR 共通。VR の文字盤は 1 行 26 字くらいまで）
export const WAZA = [
  { k: 'cross', name: 'くるり', hint: 'ラインを[自分|じぶん]で[横切|よこぎ]って[囲|かこ]む' },
  { k: 'edge', name: 'へん', hint: '[赤|あか]と[青|あお]を[同|おな]じ[辺|へん]へ[走|はし]らせる' },
  { k: 'corner', name: 'かど', hint: '[角|かど]をはさむ[二|ふた]つの[辺|へん]へ[分|わ]かれる' },
  { k: 'meet', name: 'ごっつん', hint: '[杭|くい]を[回|まわ]って[赤|あか]と[青|あお]を[会|あ]わせる' },
];
export function wazaLines(stats) {
  const w = stats.waza || {}, chain = stats.bestChain || 1, best = stats.bestCatch || 0;
  const out = [`[技|わざ]　${WAZA.map((z) => `${z.name}${w[z.k] ? '★' : '・'}`).join('　')}　れんさ${chain >= 2 ? '×' + chain : '・'}`];
  if (best) out.push(`いちどに ${best}[匹|ひき]`);
  const next = WAZA.find((z) => !w[z.k]);
  if (next) out.push(`つぎは「${next.name}」: ${next.hint}`);
  else if (chain < 2) out.push(`つぎは「れんさ」: ${C.chainSec}[秒|びょう]いないに[続|つづ]けて[捕|つか]まえる`);
  return out;
}

export class App {
  constructor({ variant, view, ui }) {
    this.variant = variant;
    this.store = new Store(`twin-garden.${variant}.v1`);
    const S = this.store.data.settings;
    this.input = new Input(S.keys);
    this.input.dead = S.stickDead;
    this.input.mirror = !!S.mirror;
    this.input.faceBlue = !!S.padFace;
    this.audio = new Audio();
    this.audio.setVolume({ master: S.master, bgm: S.bgm, sfx: S.sfx, mute: S.mute });
    this.view = view; this.ui = ui;
    this.stepper = new FixedStepper();
    this.game = null;
    this.screen = 'title';   // title | menu | play | pause
    this.menuId = 'title'; this.focus = 0;
    this.inXR = false;
    this.lastT = 0;
    this.listeners = [];
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.autoPause('hidden'); else this.wake(); });
    addEventListener('blur', () => this.autoPause('blur'));
    addEventListener('pagehide', () => this.autoPause('hidden'));
    // 戻る操作でキャッシュから戻ったとき（pagehide で音を止めたまま）。visibilitychange が来ないブラウザーもあるので音を開け直す
    addEventListener('pageshow', (e) => { if (e && e.persisted) this.wake(); });
    // 遊んでいる途中でゲームパッドが外れたら（電池切れ・無線の切断）一時停止する。2 人とも止まったまま敵に当たらないように
    addEventListener('gamepaddisconnected', () => this.autoPause('pad'));
  }

  on(f) { this.listeners.push(f); }
  emitChange(what) { for (const f of this.listeners) f(what, this); }

  boot() {
    this.openMenu('title');
    const loop = (now) => { this.frame(now); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }

  /** VR 側から: XR のアニメーションループに切り替えるときに使う */
  setLoopDriver(fn) {
    cancelAnimationFrame(this.raf);
    if (fn) fn((now, frame) => this.frame(now, frame));
    else { const loop = (now) => { this.frame(now); this.raf = requestAnimationFrame(loop); }; this.raf = requestAnimationFrame(loop); }
  }

  frame(now, xrFrame) {
    const dt = this.lastT ? Math.min(0.25, (now - this.lastT) / 1000) : 0;
    this.lastT = now;
    this.input.poll(now);
    if (this.preFrame) this.preFrame(dt, xrFrame);
    for (const cmd of this.input.takeMenu()) this.command(cmd);
    if (this.screen === 'play' && this.game) {
      this.stepper.advance(dt, () => {
        this.game.step(this.input.dir());
        if (this.game.events.length) this.handleEvents(this.game.events);
      });
    }
    if (this.game) this.ui.hud(this.game, this);
    this.view.render(this.game, this.screen === 'play' ? this.stepper.alpha : 1, dt, now, xrFrame);
  }

  handleEvents(ev) {
    playEvents(this.audio, this.game, ev);
    // 練習は 4 課を続けて遊ぶので、1 課終えて次の課に進んだ時点で進みを保存する（途中でやめても次は続きから選べる）
    const done = lessonReached(this.game, ev, this.store.data.lessonsDone);
    if (done !== this.store.data.lessonsDone) { this.store.data.lessonsDone = done; this.store.save(); }
    // 本番で新しい面に入った時点で到達を保存する（一時停止からタイトルへ戻っても、面の練習に出る）
    if (this.game && this.game.mode === 'arcade') {
      const R = this.store.data.reached, k = this.game.diffId, r = arcadeReached(this.game, ev, R[k]);
      if (r !== R[k]) { R[k] = r; this.store.save(); }
    }
    // ゲームパッドの振動（VR 中はコントローラーの振動を VR 側で鳴らす）
    if (!this.inXR) for (const e of ev) {
      if (e.type === 'capture' && e.items.length) this.input.rumble(Math.min(1, 0.25 + 0.08 * (e.n || 1)), 0.4, 70);
      else if (e.type === 'miss') this.input.rumble(1, 1, 260);
      else if (e.type === 'power' || e.type === 'chest' || e.type === 'freeze') this.input.rumble(0.6, 0.8, 140);
      else if (e.type === 'chain') this.input.rumble(0.2 + 0.08 * e.n, 0.3, 70 + 15 * e.n); // れんさ: 続くほど少し強く
      else if (e.type === 'spring') this.input.rumble(0.2, 0.5, 80);
      else if (e.type === 'aim') this.input.rumble(0.08, 0.3, 45);
    }
    this.view.onEvents(ev, this.game);
    if (this.ui.onEvents) this.ui.onEvents(ev, this.game, this);
    for (const e of ev) {
      // 面の星（本番のみ）を、面をクリアした時点で保存する
      if (e.type === 'clear' && e.stars && this.game.mode === 'arcade') {
        const st = this.store.data.stars, k = String(this.game.def.number);
        const prev = st[k] || 0;
        if (e.stars > prev) { st[k] = e.stars; this.store.save(); if (prev > 0) { this.game.newBest = { stage: this.game.def.number, stars: e.stars }; this.audio.sfx('best', 0, BEST_DELAY); } }
      }
      if (e.type === 'gameover' || e.type === 'complete') this.finishRun(e.type);
    }
  }

  // ───────── メニュー ─────────
  command(cmd) {
    if (this.screen === 'play') {
      if (cmd === 'pause' || (cmd === 'back' && !this.input.faceBlue)) this.pause(); // ボタンで青を動かすときは B は青の右（一時停止はスタート）
      return;
    }
    if (this.capturing) return;
    const def = this.menuDef;
    if (!def) return;
    const n = def.items.length;
    this.edgeItem = -1;
    if (cmd === 'up') { this.focus = (this.focus - 1 + n) % n; this.audio.sfx('move'); this.refreshMenu(); }
    else if (cmd === 'down') { this.focus = (this.focus + 1) % n; this.audio.sfx('move'); this.refreshMenu(); }
    else if (cmd === 'left' || cmd === 'right') {
      const it = def.items[this.focus];
      if (it && it.adj) { this.adjustItem(this.focus, cmd === 'left' ? -1 : 1); this.refreshMenu(); }
    } else if (cmd === 'ok') this.activate(this.focus);
    else if (cmd === 'back' || cmd === 'pause') {
      if (def.back === 'resume') this.resume();
      else if (def.back) { this.audio.sfx('back'); this.openMenu(def.back); }
    }
  }

  activate(i) {
    this.audio.unlock();
    const it = this.menuDef?.items[i];
    if (!it) return;
    // キー設定の受付中に指やマウスでほかの項目を押したら受付をやめる（キーボードの無い端末で受付が残らないように）
    this.cancelCapture();
    this.focus = i;
    this.audio.sfx('ok');
    if (it.act) it.act(); else if (it.adj) { it.adj(1); this.refreshMenu(); }
  }

  openMenu(id) {
    const def = buildMenu(this, id);
    if (!def) return;
    this.cancelCapture();
    if (id === 'title') this.settingsBack = null;
    this.menuId = id; this.menuDef = def; this.focus = def.focus ?? 0;
    if (this.screen !== 'pause') this.screen = this.game && (this.game.phase === 'gameover' || this.game.phase === 'complete') ? 'menu' : (this.game ? this.screen : 'title');
    if (!this.game) this.screen = 'title';
    if (this.screen === 'play') this.screen = 'pause';
    this.ui.showMenu(def, this.focus, this);
    if (id === 'title' && !this.game && this.audio.ready) this.audio.playSong('title');
  }
  refreshMenu() {
    if (!this.menuDef) return;
    // 作り直すと項目の数が変わることがある（VR を終えると「VRを終わる」などが消える）。同じ項目を選んだままにし、
    // 無ければ先頭（一時停止なら「再開」）へ。範囲の外のままだと何も選ばれず、末尾へ寄せると「タイトルへ」を続けて押しかねない
    const was = this.menuDef.items[this.focus]?.label;
    this.menuDef = buildMenu(this, this.menuId);
    const same = this.menuDef.items.findIndex((it) => it.label === was);
    this.focus = same >= 0 ? same : 0;
    this.ui.showMenu(this.menuDef, this.focus, this);
  }

  // ───────── 進行 ─────────
  startGame(difficulty, mode, stage = 0) {
    this.audio.unlock();
    if (!mode) mode = difficulty === 'practice' ? 'lesson' : 'arcade';
    this.lastStart = { difficulty, mode, stage };
    if (mode === 'arcade') { this.store.data.settings.lastDifficulty = difficulty; this.store.save(); }
    this.game = new Game({ difficulty, mode, startStage: stage, seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0 });
    this.nextLesson = null;
    this.view.setGame(this.game);
    this.stepper.reset();
    this.input.releaseAll();
    this.screen = 'play';
    this.ui.hideMenu(this);
    this.handleEvents(this.game.events); // 最初の stage イベント
    this.emitChange('start');
  }

  pause() {
    if (this.screen !== 'play') return;
    // 終わりの演出の間（ゲームオーバー・全面クリアの 1.8〜2.6 秒）は一時停止しない。一時停止を開いても結果の画面にすぐ差し替わり、
    // 設定を開いていると途中で消えてしまうため
    if (this.ending()) return;
    this.screen = 'pause';
    this.input.releaseAll();
    // 曲は止めて位置を覚える（効果音・メニューの音は鳴らせる）
    this.pausedSong = this.audio.songPos();
    this.audio.stopSong();
    this.settingsBack = 'pause';
    this.openMenu('pause');
    this.audio.sfx('back');
    this.emitChange('pause');
  }

  ending() { const ph = this.game?.phase; return ph === 'gameover' || ph === 'complete'; }

  resume() {
    if (this.screen !== 'pause' || !this.game) return;
    this.screen = 'play';
    this.ui.hideMenu(this);
    this.stepper.reset();
    this.input.releaseAll();
    this.game.latch = [true, true]; // 復帰時に押しっぱなしのキーで勝手に動かない
    this.audio.resume();
    const ps = this.pausedSong;
    this.audio.resumeSong(ps); // 繰り返す曲も短い曲（始まり・クリア・ミス）も、止めた位置から
    this.pausedSong = null;
    this.emitChange('resume');
  }

  /** タブ非表示・フォーカス喪失・VR の追跡喪失: 一時停止し、非表示なら音声全体も止める */
  autoPause(why) {
    if (this.screen === 'play') this.pause();
    if (why === 'hidden') this.audio.pause();
  }
  wake() { this.audio.resume(); }

  toTitle() {
    this.audio.unlock();
    this.audio.resume();
    this.game = null;
    this.view.setGame(null);
    this.screen = 'title';
    this.audio.stopSong();
    this.openMenu('title');
    this.audio.playSong('title');
    this.emitChange('title');
  }

  finishRun(kind) {
    const g = this.game, r = g.result, st = this.store.data;
    this.lastNewRecord = false;
    if (g.mode === 'arcade') {
      if (r.score > st.high[g.diffId]) { st.high[g.diffId] = r.score; this.lastNewRecord = true; }
      st.reached[g.diffId] = Math.max(st.reached[g.diffId], Math.min(STAGES.length, g.stageIndex + (kind === 'complete' ? 0 : 1)));
    } else if (g.mode === 'stagePractice') {
      const k = String(g.startStage + 1);
      if (r.score > (st.practice[k] || 0)) { st.practice[k] = r.score; this.lastNewRecord = true; }
    } else if (g.mode === 'lesson' && kind === 'complete') {
      st.lessonsDone = Math.max(st.lessonsDone, g.stageIndex);
    }
    this.store.save();
    if (g.mode === 'lesson') this.nextLesson = null; // 練習は 4 課を続けて遊ぶので「次の練習へ」は出さない
    this.lastResultTitle = kind === 'complete' ? (g.mode === 'arcade' ? '[全|ぜん]12[面|めん]クリア！' : 'クリア！') : 'ゲームオーバー';
    setTimeout(() => {
      if (this.game !== g) return;
      this.screen = 'menu';
      this.openMenu(kind === 'complete' ? 'result' : 'gameover');
      this.emitChange('end');
    }, kind === 'complete' ? 2600 : 1800);
  }

  resultLines() {
    const g = this.game; if (!g || !g.result) return [];
    const r = g.result, st = this.store.data;
    const d = { easy: 'やさしい', normal: '[標準|ひょうじゅん]', hard: '[難|むずか]しい', practice: '[練習|れんしゅう]' }[g.diffId];
    const lines = [`[得点|とくてん] ${r.score}${this.lastNewRecord ? '　★[新記録|しんきろく]' : ''}`];
    if (g.mode === 'arcade') lines.push(`${d}　ハイスコア ${st.high[g.diffId]}　[到達|とうたつ] ${r.stage}[面|めん]`);
    else lines.push(g.mode === 'lesson' ? '[練習|れんしゅう]（[記録|きろく]は[別|べつ]）' : `${g.startStage + 1}[面|めん]の[練習|れんしゅう]（[通常|つうじょう]の[記録|きろく]とは[別|べつ]）`);
    lines.push(`[捕獲|ほかく] ${r.stats.captures}[回|かい]　[最高倍率|さいこうばいりつ] ×${r.stats.bestMult.toFixed(2)}　[宝箱|たからばこ] ${r.stats.chests}　ボーナス ${r.stats.bonuses}`);
    lines.push(...wazaLines(r.stats));
    return lines;
  }

  // ───────── 設定 ─────────
  // 項目を調整する。値が変わらなければ（つまみの端）にぶい音と揺れで知らせる（改善 204）
  adjustItem(i, d) {
    const it = this.menuDef && this.menuDef.items[i];
    if (!it || !it.adj) return false;
    const before = it.value ? String(it.value()) : null;
    it.adj(d);
    const changed = before === null || it.kind !== 'slider' || String(it.value()) !== before;
    this.edgeItem = changed ? -1 : i;
    if (!changed) this.edgeSeq = (this.edgeSeq || 0) + 1; // VR の板の揺れと振動の合図（改善 205）
    this.audio.sfx(changed ? 'move' : 'edge');
    return changed;
  }
  setVol(k, d) {
    const S = this.store.data.settings;
    S[k] = Math.round(Math.min(1, Math.max(0, S[k] + d * 0.1)) * 10) / 10;
    this.audio.setVolume({ [k]: S[k] });
    this.store.save();
  }
  setSetting(k, v) {
    const S = this.store.data.settings;
    S[k] = v;
    if (k === 'mute') this.audio.setVolume({ mute: v });
    if (k === 'stickDead') this.input.dead = v;
    if (k === 'mirror') this.input.mirror = !!v;
    if (k === 'padFace') this.input.faceBlue = !!v;
    this.store.save();
    this.refreshMenu();
    this.emitChange('setting:' + k);
  }
  cancelCapture() { if (this.capturing || this.input.capture) { this.capturing = null; this.captureBad = false; this.input.capture = null; } }
  captureKey(k) {
    this.capturing = k;
    this.captureBad = false;
    this.refreshMenu();
    const take = (code) => {
      // 決定・戻る・一時停止のキーは割り当てない。受付は続け、表示で別のキーを頼む
      if (code && RESERVED_KEYS.includes(code)) { this.captureBad = true; this.audio.sfx('back'); this.input.capture = take; this.refreshMenu(); return; }
      this.capturing = null; this.captureBad = false;
      if (code) {
        // 同じキーがほかに割り当てられていたら入れ替える
        const keys = this.input.keys;
        for (const [kk, vv] of Object.entries(keys)) if (vv === code && kk !== k) keys[kk] = keys[k];
        keys[k] = code;
        this.store.data.settings.keys = { ...keys };
        this.store.save();
      }
      this.refreshMenu();
    };
    this.input.capture = take;
  }

  // VR 版が上書きする
  enterVR() {}
  exitVR() {}
}

export { STAGES, LESSONS };
