// AEGIS RELAY — 画面の流れ（2D 版・3D 版で共通）
// boot → title → howto → play ⇄ pause（設定・再開・タイトルへ） → over → result → リトライ / タイトル
// 描画側（renderer）は app.screen / app.menu / app.game を読んで描くだけ。ルールはここと sim.js にしかない。
import { createGame, step, debug as simDebug } from './sim.js';
import { makeStepper } from './stepper.js';
import { routeSound } from './sound-map.js';
import { store, modeOf } from './store.js';
import { AREAS, FIELD } from './rules.js';

// あそびかた。{漢字|よみ} はふりがな（HTML では ruby、VR のキャンバスでは漢字だけ）。1 文は短く
export const HOWTO = [
  { h: 'おはなし', lines: ['{空|そら}に うかぶ{大陸|たいりく}から、ひかりが{消|き}えた。', '8 つの「エリアコア」が、{星|ほし}の ひかりを{閉|と}じこめている。', 'きみは{小|ちい}さな{船|ふね}「イージス」の パイロット。', 'なかまの ARC と{力|ちから}を{合|あ}わせて、ひかりを とりもどそう！'] },
  { h: 'あそびかた', lines: ['{動|うご}いて、{前|まえ}へ{撃|う}とう。', '{空|そら}の{敵|てき}と、{地面|じめん}の{標的|ひょうてき}をこわして{進|すす}む。', 'エリアの{最後|さいご}の「エリアコア」をこわすと、{次|つぎ}のエリアへ。', 'むずかしいときは、タイトルで「やさしい」をえらぼう。'] },
  { h: 'なかまの ARC（アーク）', steps: [['dock', 'こわす'], ['arc', 'さわる'], ['relay', '{合体|がったい}！']], lines: ['{金色|きんいろ}の{格納庫|かくのうこ}をこわすと、なかまの「ARC」が{出|で}てくる。', 'ARC にさわると{合体|がったい}！ {弾|たま}が 3 {列|れつ}になって{強|つよ}くなる。', 'やられると{合体|がったい}はとける。もういちど{助|たす}けよう。', '「やさしい」では、ARC が じぶんから{来|き}てくれる。{当|あ}たっても 1 {回|かい}まもってくれる。'] },
  { h: 'ボーナス', lines: ['ジェミニ: {左右|さゆう}から{来|く}る 2 {機|き}を、くっつく{前|まえ}に{両方|りょうほう}こわすと 5000 {点|てん}。', 'ラティス: ならんだ 8 {枚|まい}のパネルを、つづけてこわすと 10000 {点|てん}。', 'シジル: {地面|じめん}のどこかに、かくれた{印|しるし}がある。かすかに{光|ひか}る{場所|ばしょ}を{撃|う}とう。'] },
  // キャラクター紹介（cast: 2D 版では絵つきのカードで出す。lines は絵のない画面・VR 用）
  ...[[['ship', 'イージス', 'きみの{船|ふね}。まっすぐ{前|まえ}へ{撃|う}つ。'], ['arc', 'アーク', 'なかま。さわると{合体|がったい}して{強|つよ}くなる。'], ['scout', 'スカウト', 'むれで{来|く}る、いたずらっこ。'], ['weaver', 'ウィーバー', 'ゆらゆらゆれて{飛|と}ぶ、ひとつ{目|め}。'], ['slicer', 'スライサー', '{横|よこ}からすべってくる、まるい{刃|やいば}。']],
    [['gunner', 'ガンナー', 'ねらって{撃|う}ってくる。{早|はや}めにたおそう。'], ['spinner', 'スピナー', 'くるくる{回|まわ}って、{弾|たま}をまく。'], ['diver', 'ダイバー', '{赤|あか}くおこったら、とっしんしてくる！'], ['lancer', 'ランサー', '{大|おお}きくてかたい。5 {回|かい}あてよう。'], ['twinM', 'ジェミニ', 'ふたごがくっつくと、{大|おお}きなひとつ{目|め}に。']],
    [['core', 'エリアコア', 'エリアの さいごに まっている ボス。{星|ほし}の ひかりを {閉|と}じこめている。{顔|かお}は エリアごとに ちがう。'], ['dock', 'きんいろの かくのうこ', 'こわすと、なかに とじこめられた ARC が {出|で}てくる。']],
  ].map((cast, i) => ({ h: `なかまと てき ${i + 1}`, cast, lines: cast.map(([, n, t]) => `${n}: ${t}`) })),
  { h: 'そうさ', lines: ['{移動|いどう}: やじるしキー / WASD・{左|ひだり}スティック・マウス（{船|ふね}がついてくる）', '{射撃|しゃげき}: Space / Z・A ボタン・マウスの{左|ひだり}ボタン（おしつづけて{連射|れんしゃ}）', 'ポーズ: Esc・Start・{右|みぎ}クリック　タッチ: {左|ひだり}でうごく、{右下|みぎした}で{撃|う}つ'] },
];
// エリアごとの ひとこと（エリアの始まりに、名前の下へ出す）
// 8 エリアを全部クリアしたときの結末（次の周のはじめに出す）
export const ENDING = '8つの ひかりが ぜんぶ もどった！ つぎは もっと とおくの そらへ';
export const STORY = [
  '{灰|はい}に うもれた{浅瀬|あさせ}。さいしょの ひかりを とりもどそう。',
  '{氷|こおり}の{島|しま}じま。こおった ひかりを とかしに{行|い}こう。',
  '{火|ひ}の{階段|かいだん}。あつさに{負|ま}けず、{前|まえ}へ{進|すす}め。',
  'こわれた{歯車|はぐるま}の{墓場|はかば}。{動|うご}きだす{前|まえ}に{通|とお}りぬけよう。',
  '{苔|こけ}の{丸天井|まるてんじょう}。しずかな{森|もり}に ひかりを。',
  '{黄金|おうごん}の{広間|ひろま}。まぶしさに だまされるな。',
  '{黒|くろ}い{砦|とりで}。あと{少|すこ}しで {空|そら}の てっぺんだ。',
  '{天|てん}の{玉座|ぎょくざ}。さいごの ひかりを とりもどそう！',
];
// エリアコアの名前（そのエリアの主）。コアが見えたときに名乗る
export const CORE_NAMES = ['モクモク', 'カチコチ', 'メラメラ', 'ギリギリ', 'モサモサ', 'ピカピカ', 'ゴツゴツ', 'キラボシ'];
// ゲームオーバーのとき ARC が出す「つぎは ここを ためそう」のひとこと（結果から 1 つだけ選ぶ）
export function tipFor(r) {
  const st = r.stats || {};
  if (!st.docks) return '{金色|きんいろ}の{格納庫|かくのうこ}を{撃|う}って、ぼくを{助|たす}けてね。{合体|がったい}すると {弾|たま}が 3 {列|れつ}になるよ！';
  if (r.mode !== 'easy' && r.area === 0 && r.loop === 0) return 'タイトルの「むずかしさ」を「やさしい」にすると、ぼくが 1 {回|かい} まもってあげられるよ。';
  if (st.kills < 25) return 'にげるだけじゃなく、{敵|てき}の{正面|しょうめん}に{入|はい}って {撃|う}ってみよう。';
  if (r.area === 0 && r.loop === 0) return '{敵|てき}の{弾|たま}を よく{見|み}て、{早|はや}めに {大|おお}きく よけよう。もうすこしで エリアコアだよ！';
  return `エリア ${r.area + 1} まで{来|き}たね、すごい！ つぎは もっと{先|さき}へ {行|い}こう。`;
}
export const rubyHtml = (s, esc) => esc(s).replace(/\{([^|{}]+)\|([^|{}]+)\}/g, '<ruby>$1<rt>$2</rt></ruby>');
export const rubyPlain = (s) => s.replace(/\{([^|{}]+)\|([^|{}]+)\}/g, '$1');

export function createApp({ input, audio, variant, hooks = {} }) {
  const params = new URLSearchParams(location.search);
  const DEBUG = params.has('debug');
  const app = {
    variant, screen: 'title', menu: null, game: null, howtoPage: 0, result: null, debug: DEBUG,
    flash: null, // 画面中央の短い文字（エリア名など）
    banner(text, sub, ticks = 120, note = '') { app.flash = { text, sub, t: 0, ticks, note }; },
    speech: null, // ARC のせりふ（ふきだし）。at: 'partner' = ARC のそば / 'player' = 自機のそば
    say(text, at = 'player', ticks = 110) { app.speech = { text, at, t: 0, ticks }; },
  };
  let stepper = null;
  const settings = store.settings;

  const applyAudio = () => { audio.setStyle?.(settings.soundStyle); audio.setVolumes({ master: settings.master, bgm: settings.bgm, se: settings.se, mute: settings.mute }); };
  applyAudio();

  // ── メニューの定義 ──
  const pct = (v) => `${Math.round(v * 100)}%`;
  function range(label, key, min, max, stepV, fmt = pct, after) {
    return { kind: 'range', label, get: () => fmt(settings[key]), left: () => set(key, Math.max(min, +(settings[key] - stepV).toFixed(3))), right: () => set(key, Math.min(max, +(settings[key] + stepV).toFixed(3))), after };
  }
  function toggle(label, key, after, on = 'オン', off = 'オフ') { return { kind: 'toggle', label, get: () => (settings[key] ? on : off), act: () => set(key, !settings[key]), left: () => set(key, !settings[key]), right: () => set(key, !settings[key]), after }; }
  function choice(label, key, opts) {
    const idx = () => Math.max(0, opts.findIndex((o) => o[0] === settings[key]));
    return { kind: 'choice', label, get: () => opts[idx()][1], left: () => set(key, opts[(idx() + opts.length - 1) % opts.length][0]), right: () => set(key, opts[(idx() + 1) % opts.length][0]), act: () => set(key, opts[(idx() + 1) % opts.length][0]) };
  }
  let previewT = 0;
  function set(k, v) { store.set(k, v); applyAudio(); hooks.settingsChanged?.(k, v); preview(k); }
  /* 126 回目: 音量を変えたらその場で試しに鳴らす。ポーズ中は音が止まっている（suspend）ので、少しのあいだだけ動かして聞かせ、また止める */
  function preview(k) {
    if (!['master', 'bgm', 'se', 'mute', 'soundStyle'].includes(k) || settings.mute) return;
    const paused = !!app.game && settingsFrom === 'pause';
    const play = () => { if (k !== 'bgm') audio.se(k === 'soundStyle' ? 'dock' : 'killMid'); };
    if (paused) Promise.resolve(audio.resume()).then(play, play); else play(); // resume は非同期。動き出してから鳴らす
    clearTimeout(previewT);
    if (paused) previewT = setTimeout(() => { if (app.screen === 'pause' || app.screen === 'settings') audio.suspend(); }, k === 'bgm' ? 1100 : 600);
  }

  function settingsItems() {
    const items = [
      range('全体の音量', 'master', 0, 1, 0.1), range('曲の音量', 'bgm', 0, 1, 0.1), range('効果音の音量', 'se', 0, 1, 0.1), toggle('消音', 'mute'),
      choice('サウンド', 'soundStyle', [['modern', 'モダン'], ['chip', 'クラシック（チップ音源）']]),
      toggle('自動連射（補助・記録は別枠）', 'autofire', null, 'オン', 'オフ'),
      toggle('操作の重さ（重いと慣性がつく・記録は別枠）', 'heavy', null, '重い', '軽い'),
      range('画面の揺れ', 'shake', 0, 1, 0.5), range('強い光', 'flash', 0, 1, 0.5),
      toggle('ヒットストップ（撃破の手応え）', 'hitstop'),
      choice('画質', 'quality', [['auto', '自動'], ['big', '大画面高精細'], ['quest', 'Quest 高画質'], ['light', '軽量'], ['manual', '手動']]),
      range('描画倍率（手動）', 'renderScale', 0.5, 2, 0.1, (v) => v.toFixed(1) + '×'),
      range('文字の大きさ', 'uiScale', 0.8, 1.6, 0.1, (v) => v.toFixed(1) + '×'),
      toggle('当たり判定を表示', 'hitbox'),
    ];
    /* タッチで遊べる端末だけ: FIRE ボタンの左右と、ボタンの大きさ（Quest のブラウザでは出さない） */
    if (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && !/OculusBrowser|Quest/.test(navigator.userAgent || '')) items.splice(12, 0,
      choice('タッチ: FIRE の位置', 'touchSide', [['right', '右'], ['left', '左']]), range('タッチ: ボタンの大きさ', 'touchSize', 1, 1.5, 0.1, (v) => v.toFixed(1) + '×'));
    if (variant === '2d') items.splice(9, 0, range('走査線（CRT 風）', 'crt', 0, 1, 0.5));
    if (variant === '3d') items.push(
      range('戦域の距離', 'vrDist', 0.6, 1.6, 0.05, (v) => v.toFixed(2)), range('戦域の高さ', 'vrHeight', -0.4, 0.4, 0.05, (v) => (v >= 0 ? '+' : '') + v.toFixed(2) + 'm'),
      range('戦域の傾き', 'vrTilt', -0.4, 0.4, 0.05, (v) => Math.round(v * 57.3) + '°'), range('戦域の大きさ', 'vrScale', 0.6, 1.6, 0.05, (v) => v.toFixed(2) + '×'),
      { kind: 'action', label: '正面に合わせ直す（再センタリング）', act: () => hooks.recenter?.() });
    items.push({ kind: 'action', label: '戻る', act: () => back() });
    return items;
  }
  const menus = {
    title: () => ({ title: null, items: [
      { kind: 'action', label: 'ゲームスタート', act: () => startGame() },
      choice('むずかしさ', 'level', [['standard', 'ふつう'], ['easy', 'やさしい']]),
      ...(hooks.titleExtra ? hooks.titleExtra() : []),
      { kind: 'action', label: 'あそびかた', act: () => go('howto') },
      { kind: 'action', label: '設定', act: () => go('settings', 'title') },
      { kind: 'action', label: '記録', act: () => go('records') },
      ...(hooks.otherVariant ? [{ kind: 'action', label: hooks.otherVariant.label, act: hooks.otherVariant.go }] : []),
    ] }),
    pause: () => ({ title: 'ポーズ', items: [
      { kind: 'action', label: '再開', act: () => resume() },
      { kind: 'action', label: '設定', act: () => go('settings', 'pause') },
      ...(hooks.pauseExtra ? hooks.pauseExtra() : []),
      { kind: 'action', label: 'タイトルへ戻る', act: () => toTitle() },
    ] }),
    settings: () => ({ title: '設定', items: settingsItems() }),
    howto: () => ({ title: HOWTO[app.howtoPage].h, items: [
      { kind: 'action', label: app.howtoPage < HOWTO.length - 1 ? '次へ' : 'ゲームスタート', act: () => { if (app.howtoPage < HOWTO.length - 1) { app.howtoPage++; refresh(); } else startGame(); } },
      { kind: 'action', label: '戻る', act: () => { if (app.howtoPage > 0) { app.howtoPage--; refresh(); } else back(); } },
    ] }),
    records: () => ({ title: '記録', items: [{ kind: 'action', label: '戻る', act: () => back() }] }),
    result: () => ({ title: 'リザルト', items: [
      { kind: 'action', label: 'リトライ', act: () => startGame() },
      { kind: 'action', label: 'タイトルへ', act: () => toTitle() },
    ] }),
  };
  let settingsFrom = 'title';
  function go(screen, from) {
    if (screen === 'settings') settingsFrom = from || app.screen;
    if (screen === 'howto' && app.screen !== 'howto') app.howtoPage = 0;
    app.screen = screen; refresh(0);
  }
  function refresh(keepIdx) {
    const m = menus[app.screen] ? menus[app.screen]() : null;
    if (m) m.idx = keepIdx === undefined && app.menu && app.menu.title === m.title ? Math.min(app.menu.idx, m.items.length - 1) : 0;
    app.menu = m; hooks.menuChanged?.(app);
  }
  function back() {
    audio.se('uiBack');
    if (app.screen === 'settings') return go(settingsFrom === 'pause' ? 'pause' : 'title');
    if (app.screen === 'pause') return resume();
    go('title');
  }

  function startGame() {
    audio.unlock();
    const g = createGame({ easy: settings.level === 'easy', autofire: settings.autofire, heavy: !!settings.heavy, invincible: DEBUG && params.has('inv'), startArea: DEBUG ? (+params.get('area') || 0) : 0 });
    if (DEBUG) g.flags.tainted = true; // デバッグ用の URL で遊んだ回は記録しない → ハイスコアのジングルも鳴らさない（sound-map の isRecord が見る）
    app.game = g; app.result = null; app.mode = modeOf(settings); coreSaid = '';
    stepper = makeStepper(() => step(g, input.state()));
    input.clear();
    app.screen = 'play'; app.menu = null; hooks.menuChanged?.(app); hooks.gameStarted?.(g);
  }
  function pause(reason) {
    if (app.screen !== 'play') return;
    app.screen = 'pause'; app.pauseReason = reason || 'user'; input.clear(); audio.se('pause');
    setTimeout(() => { if (app.screen === 'pause' || app.screen === 'settings') audio.suspend(); }, 160);
    refresh(0);
  }
  function resume() {
    if (!app.game) return toTitle();
    audio.resume();
    input.clear(); stepper.reset(); hitstop = 0;
    // 再開直後の不意な被弾を防ぐ: 1 秒無敵（点滅）＋敵は 0.5 秒撃たない
    const p = app.game.player; if (p.alive) p.invuln = Math.max(p.invuln, 60); app.game.calm = Math.max(app.game.calm, 30);
    app.screen = 'play'; app.menu = null; hooks.menuChanged?.(app);
  }
  function toTitle() {
    audio.resume(); app.game = null; app.screen = 'title'; refresh(0); audio.playMusic('title');
  }
  function finish() {
    const g = app.game;
    const rank = store.record(app.mode, { score: g.score, area: g.area + 1, loop: g.loop + 1 }, g.flags.tainted || DEBUG);
    app.result = { score: g.score, area: g.area, loop: g.loop, rank, tainted: g.flags.tainted || DEBUG, mode: app.mode, stats: { ...g.stats }, best: store.best(app.mode) };
    app.screen = 'result'; refresh(0);
  }

  // ── メニュー操作 ──
  function menuInput(a) {
    const m = app.menu; if (!m) return;
    const it = m.items[m.idx];
    if (a === 'up') { m.idx = (m.idx + m.items.length - 1) % m.items.length; audio.se('uiMove'); }
    else if (a === 'down') { m.idx = (m.idx + 1) % m.items.length; audio.se('uiMove'); }
    else if (a === 'left' && it.left) { it.left(); audio.se('uiMove'); refresh(); return; }
    else if (a === 'right' && it.right) { it.right(); audio.se('uiMove'); refresh(); return; }
    else if (a === 'ok') { audio.unlock(); if (it.act) { audio.se('uiOk'); it.act(); if (app.screen === 'settings') refresh(); } return; }
    else if (a === 'back' || (a === 'pause' && app.screen === 'pause')) { back(); return; }
    else return;
    hooks.menuChanged?.(app);
  }
  app.select = (i) => { if (!app.menu) return; app.menu.idx = i; menuInput('ok'); };
  app.adjust = (i, dir) => { if (!app.menu) return; app.menu.idx = i; menuInput(dir < 0 ? 'left' : 'right'); };
  app.hover = (i) => { if (app.menu && app.menu.idx !== i) { app.menu.idx = i; hooks.menuChanged?.(app); } };

  // ── 毎フレーム ──
  let overT = 0, hitstop = 0, lastAlpha = 0, coreSaid = '';
  app.update = (dt) => {
    input.poll();
    const acts = input.take();
    if (app.speech) { app.speech.t += dt * 60; if (app.speech.t > app.speech.ticks) app.speech = null; }
    if (app.flash) { app.flash.t += dt * 60; if (app.flash.t > app.flash.ticks) app.flash = null; }
    if (app.screen === 'play') {
      for (const a of acts) {
        if (a === 'pause' || a === 'back') { pause('user'); return 0; }
        if (DEBUG) {
          if (a === 'debugInv') { app.game.flags.invincible = !app.game.flags.invincible; app.game.flags.tainted = true; }
          if (a === 'debugNext') simDebug.nextArea(app.game);
          if (a === 'debugCore') simDebug.skipToCore(app.game);
        }
      }
      const g = app.game;
      // エリアコアが見えたら名乗る（エリアごとに 1 回）
      if (g.phase === 'play' && coreSaid !== g.area + ':' + g.loop && [...g.ground.values()].some((o) => o.type === 'core' && !o.dead && o.y > 10 && o.y < FIELD.H)) {
        coreSaid = g.area + ':' + g.loop; app.banner('エリアコア', `「${CORE_NAMES[g.area % CORE_NAMES.length]}」が あらわれた！`, 130, 'まんなかを {撃|う}って、ひかりを とりもどそう！');
      }
      // ヒットストップ中は論理を進めない（描画・音・頭の追跡は続く）
      if (hitstop > 0) { hitstop -= dt; routeSound(audio, [], g); return lastAlpha; }
      const alpha = lastAlpha = stepper.advance(dt);
      const evs = g.events.splice(0);
      if (evs.length) {
        routeSound(audio, evs, g);
        for (const e of evs) {
          if (settings.hitstop) {
            if (e.t === 'kill' && e.type === 'core') hitstop = Math.max(hitstop, 0.12);
            else if (e.t === 'kill' && e.big) hitstop = Math.max(hitstop, 0.05);
            else if (e.t === 'die') hitstop = Math.max(hitstop, 0.09);
            else if (e.t === 'twinBreak' || e.t === 'chainBonus' || e.t === 'sigil') hitstop = Math.max(hitstop, 0.06);
          }
          const ending = e.t === 'areaStart' && g.loop > 0 && e.area === 0; // 8 エリアを全部クリアして 次の周へ入ったところ = おはなしの結末
          if (e.t === 'areaStart') app.banner(`AREA ${e.area + 1}${g.loop ? '  —  LOOP ' + (g.loop + 1) : ''}`, `${AREAS[e.area].name}　${AREAS[e.area].yomi}`, ending ? 300 : g.loop ? 150 : 230, ending ? ENDING : g.loop ? '' : STORY[e.area] || '');
          if (e.t === 'areaStart' && ending) { app.say('そらが あかるくなったよ！ ありがとう！', 'player', 240); audio.se('arcYay', { x: g.player.x }); }
          if (e.t === 'loop') app.banner(`LOOP ${e.loop + 1}`, '周回達成 — 敵が速くなる', 150);
          if (e.t === 'guard') { app.banner('ARC が まもった！', 'もういちど ARC を たすけよう', 110); app.say('あぶない！ まもるよ！', 'player', 100); }
          if (e.t === 'partnerFree') app.say('たすけてくれて ありがとう！', 'partner', 120);
          if (e.t === 'dock') app.say('いっしょに いこう！', 'player', 110);
          if (e.t === 'partnerLost') app.say('またね…', 'partner', 80);
          if (e.t === 'respawn' && g.lives === 1) app.say('さいごの 1き！ ARC が ついてるよ！', 'player', 130);
          if (e.t === 'coreMiss') app.banner('CORE MISSED', '大陸の手前から再接近', 120);
          if (e.t === 'gameover') app.banner('GAME OVER', '', 190, 'もういちど ちょうせんしよう！'); // 119 回目: 最後の 1 機を失ってから結果の画面まで約 3 秒、何も出ていなかった
          if (e.t === 'areaClear') app.banner('AREA CLEAR', g.deathsThisArea === 0 ? 'NO MISS BONUS' : '', 150, `ひかりが もどった！（${g.area + 1} / ${AREAS.length}）`);
        }
        hooks.events?.(evs, g);
      } else routeSound(audio, evs, g);
      if (g.mode === 'over') { overT += dt; if (overT > 3.2) { overT = 0; finish(); } } else overT = 0;
      return alpha;
    }
    for (const a of acts) {
      if (app.screen === 'title' && a === 'pause') continue;
      menuInput(a);
    }
    return 0;
  };
  app.pause = pause; app.resume = resume; app.toTitle = toTitle; app.startGame = startGame; app.refresh = refresh; app.go = go;
  app.settings = settings;
  refresh(0);
  return app;
}
