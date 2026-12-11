// ツイン・ガーデン — メニューの定義（2D の DOM 表示と VR のパネル表示で同じものを使う）
// 文字の [漢字|かな] は読みがなつき（DOM は <ruby>、VR は上に小さく）。
import { KEY_LABELS, keyName, DEFAULT_KEYS, keySetName, withKeyNames } from './input.js';
import { STAGES, LESSONS } from '../core/stages.js';
import { rubyAuto, parLine } from './dom-ui.js';

// 面の練習の一覧の説明（改善 206）: 星がまだ 3 つでない面は、3 つ目の条件（その面の目標時間）も出す
export function practiceDesc(def, stars, best) {
  const head = `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}　[練習|れんしゅう][最高|さいこう] ${best}`;
  return stars < 3 ? `${head}　${parLine(def)}` : head;
}

const OTHER_SITE = {
  '2d': { url: 'https://twin-garden-vr.netlify.app/', label: 'VR[版|ばん]（Meta Quest 3）へ' },
  vr: { url: 'https://twin-garden-2d.netlify.app/', label: '2D[版|ばん]（PC・タブレット）へ' },
};

export function stripRuby(s) { return String(s).replace(/\[([^|\]]+)\|[^\]]+\]/g, '$1'); }

/** はじめての人か（練習を 1 つも終えておらず、本番の得点もない） */
export function isFirstTime(st) { return st.lessonsDone === 0 && !st.high.easy && !st.high.normal && !st.high.hard; }
export const FIRST_HINT = 'はじめてなら ここから';
// 3D の版には指で動かす仕組みが無いので、指だけの端末（タブレット・スマホ）には 2D の版をすすめる
export const TOUCH_2D_HINT = '[指|ゆび]で[遊|あそ]ぶならこちら';
// VR に入れる端末で 2D の版を開いたら、VR の版をすすめる
export const VR_SITE_HINT = 'この[機械|きかい]ならVRで[遊|あそ]べる';
export function touchOnly(app) {
  if (app.input && app.input.lastDevice === 'touch') return true;
  if (app.input && app.input.lastDevice) return false;
  try { return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches; } catch { return false; }
}

const pct = (v) => `${Math.round(v * 100)}%`;

/**
 * 一時停止の操作のおさらい（2D）。最後に使った道具の説明だけを出す（指で遊んでいる子にキーの名前を見せない）。
 * まだ何も使っていなければ、キー・スティック・画面の全部を出す
 */
// キー設定の説明。指・パッドでは Esc が押せないので、ほかの項目を押すと取り消せることを案内する
export function keysSub(dev) {
  if (dev === 'touch' || dev === 'pad') return '[項目|こうもく]を[選|えら]んで、キーボードのキーを[押|お]す（ほかの[項目|こうもく]で[取消|とりけし]）';
  return '[項目|こうもく]を[選|えら]んで、[新|あたら]しいキーを[押|お]す（Escで[取消|とりけし]）';
}

// 遊び方の最後の行（メニューと一時停止の操作）。指の端末ではキーの名前ではなく画面の「Ⅱ」とタッチを案内する
export function howtoKeysLine(dev, pad, vr = false) {
  const ok = (pad && pad.ok) || 'A', back = (pad && pad.back) || 'B', pause = (pad && pad.pause) || 'START';
  // 3D／VR の版には指で動かす仕組み（2D の touch.js）が無い
  if (dev === 'touch' && vr) return '[立体|りったい]の[版|ばん]はキーボードかゲームパッドで[遊|あそ]ぶ。メニューは[項目|こうもく]をタッチ';
  if (dev === 'touch') return '[遊|あそ]ぶ[間|あいだ]は[画面|がめん]の「Ⅱ」で[一時停止|いちじていし]。メニューは[項目|こうもく]をタッチ';
  if (dev === 'pad') return `${ok}：[決定|けってい]　${back}：[戻|もど]る　${pause}：[一時停止|いちじていし]`;
  return 'Enter：[決定|けってい]　Esc：[一時停止|いちじていし]・[戻|もど]る　ゲームパッドだけでも[全部|ぜんぶ][操作|そうさ]できます';
}

export function pauseHowLines(app, kr, kb, vr = false) {
  const dev = app.input && app.input.lastDevice;
  // 3D（VR の外）には指で動かす仕組みが無い
  if (dev === 'touch' && vr) return ['[立体|りったい]の[版|ばん]は、キーボードかゲームパッドで[赤|あか]と[青|あお]を[動|うご]かす'];
  if (dev === 'touch') return ['[画面|がめん]の[左|ひだり]の[指|ゆび]で[赤|あか]、[右|みぎ]の[指|ゆび]で[青|あお]を[動|うご]かす'];
  if (dev === 'pad') return [app.input.faceBlue ? '[左|ひだり]スティックで[赤|あか]（アカネ）、[右|みぎ]の4つのボタンで[青|あお]（ソラ）。スタートで[再開|さいかい]' : '[左|ひだり]スティックで[赤|あか]（アカネ）、[右|みぎ]スティックで[青|あお]（ソラ）。スタートで[再開|さいかい]'];
  if (dev === 'key') return [`[赤|あか]（アカネ）：${kr}　[青|あお]（ソラ）：${kb}`, 'Esc で[再開|さいかい]'];
  if (vr) return [`[赤|あか]（アカネ）：${kr}・[左|ひだり]スティック`, `[青|あお]（ソラ）：${kb}・[右|みぎ]スティック`];
  return [`[赤|あか]（アカネ）：${kr}・[左|ひだり]スティック・[画面|がめん]の[左半分|ひだりはんぶん]`, `[青|あお]（ソラ）：${kb}・[右|みぎ]スティック・[画面|がめん]の[右半分|みぎはんぶん]`];
}

export function buildMenu(app, id) {
  // 操作の案内に出すキーの名前（キー設定で変えたキー）
  const kr = keySetName(app.input && app.input.keys, 'r'), kb = keySetName(app.input && app.input.keys, 'b');
  const st = app.store.data, S = st.settings;
  const vr = app.variant === 'vr';
  switch (id) {
    case 'title': return {
      id, title: 'ツイン・ガーデン', sub: 'TWIN GARDEN', back: null,
      note: app.store.notice || (vr ? app.xrNote || '' : ''),
      items: [
        ...(vr && app.xrSupported && !app.inXR ? [{ label: '[VR|ブイアール]で[遊|あそ]ぶ', ruby: true, act: () => app.enterVR() }] : []),
        { label: 'はじめる', act: () => app.openMenu('difficulty') },
        { label: '[練習|れんしゅう]', ...(isFirstTime(st) ? { desc: FIRST_HINT } : {}), act: () => app.openMenu('practice') },
        { label: '[設定|せってい]', act: () => app.openMenu('settings') },
        { label: '[記録|きろく]', act: () => app.openMenu('records') },
        { label: '[遊|あそ]び[方|かた]', act: () => app.openMenu('howto') },
        ...(app.inXR ? [] : [{ label: OTHER_SITE[app.variant].label, ...(vr && !app.xrSupported && touchOnly(app) ? { desc: TOUCH_2D_HINT } : !vr && app.xrSupported ? { desc: VR_SITE_HINT } : {}), act: () => { location.href = OTHER_SITE[app.variant].url; } }]),
      ],
      // はじめての人（練習も本番もまだ）は「練習」を選んだ状態で開く
      ...(isFirstTime(st) ? { focus: vr && app.xrSupported && !app.inXR ? 2 : 1 } : {}),
    };
    case 'difficulty': return {
      id, title: '[難|むずか]しさを[選|えら]ぶ', back: 'title',
      items: [
        { label: 'やさしい', desc: '[敵|てき]とエネルギー[減少|げんしょう]が0.7[倍|ばい]・[残機|ざんき]5', act: () => app.startGame('easy') },
        { label: '[標準|ひょうじゅん]', desc: '[残機|ざんき]3', act: () => app.startGame('normal') },
        { label: '[難|むずか]しい', desc: '[敵|てき]とエネルギー[減少|げんしょう]が1.25[倍|ばい]・[残機|ざんき]3', act: () => app.startGame('hard') },
        { label: '[戻|もど]る', act: () => app.openMenu('title') },
      ],
      focus: ['easy', 'normal', 'hard'].indexOf(S.lastDifficulty) >= 0 ? ['easy', 'normal', 'hard'].indexOf(S.lastDifficulty) : 1,
    };
    case 'practice': {
      const reached = Math.max(st.reached.easy, st.reached.normal, st.reached.hard);
      return {
        id, title: '[練習|れんしゅう]', sub: '[記録|きろく]は[通常|つうじょう]のハイスコアとは[別|べつ]', back: 'title',
        items: [
          ...LESSONS.map((l, i) => ({ label: l.name, desc: rubyAuto(withKeyNames(l.steps[0], app.input && app.input.keys)), act: () => app.startGame('practice', 'lesson', i) })),
          ...STAGES.slice(0, reached).map((s) => ({ label: `${s.number}[面|めん] [${s.name}|${s.ruby}]`, desc: practiceDesc(s, st.stars[s.number] || 0, st.practice[s.number] || 0), act: () => app.startGame('normal', 'stagePractice', s.index) })),
          { label: '[戻|もど]る', act: () => app.openMenu('title') },
        ],
        // まだ終えていない最初の練習を選んだ状態で開く（全部終えたら先頭）
        focus: st.lessonsDone < LESSONS.length ? st.lessonsDone : 0,
      };
    }
    case 'settings': return {
      id, title: '[設定|せってい]', back: app.settingsBack || 'title',
      items: [
        { label: 'マスター[音量|おんりょう]', kind: 'slider', value: () => pct(S.master), adj: (d) => app.setVol('master', d) },
        { label: '[音楽|おんがく]', kind: 'slider', value: () => pct(S.bgm), adj: (d) => app.setVol('bgm', d) },
        { label: '[効果音|こうかおん]', kind: 'slider', value: () => pct(S.sfx), adj: (d) => app.setVol('sfx', d) },
        { label: '[消音|しょうおん]', kind: 'toggle', value: () => (S.mute ? 'オン' : 'オフ'), adj: () => app.setSetting('mute', !S.mute), act: () => app.setSetting('mute', !S.mute) },
        ...(vr ? [
          { label: 'VR[操作|そうさ]', kind: 'toggle', value: () => (S.vrControl === 'stick' ? 'スティック' : '[直接|ちょくせつ]（トリガー）'), adj: () => app.setSetting('vrControl', S.vrControl === 'stick' ? 'direct' : 'stick'), act: () => app.setSetting('vrControl', S.vrControl === 'stick' ? 'direct' : 'stick') },
          { label: '[表示|ひょうじ]', kind: 'toggle', value: () => (S.vrScale === 'table' ? '[卓上|たくじょう]' : '[没入|ぼつにゅう]スケール'), adj: () => app.setSetting('vrScale', S.vrScale === 'table' ? 'immersive' : 'table'), act: () => app.setSetting('vrScale', S.vrScale === 'table' ? 'immersive' : 'table') },
          { label: '[姿勢|しせい]', kind: 'toggle', value: () => (S.vrPosture === 'seated' ? '[座|すわ]って' : '[立|た]って'), adj: () => app.setSetting('vrPosture', S.vrPosture === 'seated' ? 'standing' : 'seated'), act: () => app.setSetting('vrPosture', S.vrPosture === 'seated' ? 'standing' : 'seated') },
          { label: '[庭|にわ]の[高|たか]さ', kind: 'slider', value: () => `${S.tableHeight >= 0 ? '+' : ''}${Math.round(S.tableHeight * 100)}cm`, adj: (d) => app.setSetting('tableHeight', round2(clamp(S.tableHeight + d * 0.05, -0.4, 0.4))) },
          { label: '[庭|にわ]までの[距離|きょり]', kind: 'slider', value: () => `${S.tableDist >= 0 ? '+' : ''}${Math.round(S.tableDist * 100)}cm`, adj: (d) => app.setSetting('tableDist', round2(clamp(S.tableDist + d * 0.05, -0.4, 0.6))) },
          { label: '[庭|にわ]の[大|おお]きさ', kind: 'slider', value: () => `${Math.round(S.tableSize * 100)}%`, adj: (d) => app.setSetting('tableSize', round2(clamp(S.tableSize + d * 0.1, 0.6, 1.6))) },
          { label: 'VR[画質|がしつ]', kind: 'toggle', value: () => (S.vrQuality === 'high' ? 'Quest 3・[高画質|こうがしつ]' : 'Quest 3・[最高画質|さいこうがしつ]'), adj: () => app.setSetting('vrQuality', S.vrQuality === 'high' ? 'ultra' : 'high'), act: () => app.setSetting('vrQuality', S.vrQuality === 'high' ? 'ultra' : 'high') },
        ] : []),
        ...(!app.inXR ? [
          { label: '[画質|がしつ]', kind: 'toggle', value: () => (S.quality === 'max' ? '[大画面|だいがめん]・[最高画質|さいこうがしつ]' : '[自動|じどう]'), adj: () => app.setSetting('quality', S.quality === 'max' ? 'auto' : 'max'), act: () => app.setSetting('quality', S.quality === 'max' ? 'auto' : 'max') },
          { label: 'キー[設定|せってい]', act: () => app.openMenu('keys') },
        ] : []),
        { label: 'ボタンで[青|あお]を[動|うご]かす', desc: 'スティックの[無|な]いパッド[用|よう]。[右|みぎ]の4つのボタンが[青|あお]の[十字|じゅうじ]キー（[一時停止|いちじていし]はスタート）', kind: 'toggle', value: () => (S.padFace ? 'オン' : 'オフ'), adj: () => app.setSetting('padFace', !S.padFace), act: () => app.setSetting('padFace', !S.padFace) },
        { label: '[片手|かたて]モード', desc: '[青|あお]を[動|うご]かさないと、[青|あお]は[赤|あか]と[左右|さゆう][反対|はんたい]に[動|うご]く', kind: 'toggle', value: () => (S.mirror ? 'オン' : 'オフ'), adj: () => app.setSetting('mirror', !S.mirror), act: () => app.setSetting('mirror', !S.mirror) },
        { label: 'スティックの[遊|あそ]び', desc: '[小|ちい]さいほど[少|すこ]し[倒|たお]しただけで[動|うご]く', kind: 'slider', value: () => `${Math.round(S.stickDead * 100)}%`, adj: (d) => app.setSetting('stickDead', round2(clamp(S.stickDead + d * 0.04, 0.08, 0.4))) },
        ...(!vr ? [{ label: 'タッチの[大|おお]きさ', kind: 'slider', value: () => `${Math.round(S.touchSize * 100)}%`, adj: (d) => app.setSetting('touchSize', round2(clamp(S.touchSize + d * 0.1, 0.7, 1.5))) }] : []),
        ...(!vr ? [{ label: 'タッチ[操作|そうさ]', kind: 'toggle', value: () => ({ auto: '[自動|じどう]', on: '[常|つね]に[表示|ひょうじ]', off: '[表示|ひょうじ]しない' })[S.showTouch], adj: () => app.setSetting('showTouch', { auto: 'on', on: 'off', off: 'auto' }[S.showTouch]), act: () => app.setSetting('showTouch', { auto: 'on', on: 'off', off: 'auto' }[S.showTouch]) }] : []),
        { label: '[戻|もど]る', act: () => app.openMenu(app.settingsBack || 'title') },
      ],
    };
    case 'keys': {
      const keys = app.input.keys;
      return {
        id, title: 'キー[設定|せってい]', sub: keysSub(app.input.lastDevice), back: 'settings',
        items: [
          ...Object.keys(KEY_LABELS).map((k) => ({ label: KEY_LABELS[k], kind: 'toggle', value: () => (app.capturing === k ? (app.captureBad ? 'そのキーは[使|つか]えません。[別|べつ]のキーを' : '…[押|お]してください') : keyName(keys[k])), act: () => app.captureKey(k) })),
          { label: '[初期設定|しょきせってい]に[戻|もど]す', act: () => { app.input.keys = { ...DEFAULT_KEYS }; app.store.data.settings.keys = null; app.store.save(); app.refreshMenu(); } },
          { label: '[戻|もど]る', act: () => app.openMenu('settings') },
        ],
      };
    }
    case 'records': return {
      id, title: '[記録|きろく]', back: 'title',
      lines: [
        `やさしい　ハイスコア ${st.high.easy}　[到達|とうたつ] ${st.reached.easy}[面|めん]`,
        `[標準|ひょうじゅん]　　ハイスコア ${st.high.normal}　[到達|とうたつ] ${st.reached.normal}[面|めん]`,
        `[難|むずか]しい　ハイスコア ${st.high.hard}　[到達|とうたつ] ${st.reached.hard}[面|めん]`,
        `[星|ほし] ${Object.values(st.stars).reduce((a, b) => a + b, 0)}／36（[ミスなし|みすなし]＋[目標時間|もくひょうじかん]で★3）`,
        `[練習|れんしゅう]（[別記録|べつきろく]）　${Object.keys(st.practice).length ? Object.entries(st.practice).map(([k, v]) => `${k}[面|めん] ${v}`).join('・') : 'まだありません'}`,
      ],
      items: [{ label: '[戻|もど]る', act: () => app.openMenu('title') }],
    };
    case 'howto': return {
      id, title: '[遊|あそ]び[方|かた]', back: 'title',
      lines: vr ? [
        '[左|ひだり]スティックで[赤|あか]、[右|みぎ]スティックで[青|あお]を[動|うご]かす（[頭|あたま]の[向|む]きは[関係|かんけい]なし。[奥|おく]へ[倒|たお]すと[庭|にわ]の[奥|おく]へ）',
        '[直接操作|ちょくせつそうさ]にすると、トリガーを[握|にぎ]っている[間|あいだ]だけ、レーザーの[先|さき]へ[向|む]かう',
        'B / Y で[一時停止|いちじていし]。メニューはどちらの[手|て]のレーザーでも[選|えら]べる',
        '[赤|あか]と[青|あお]をつなぐラインを[杭|くい]に[掛|か]けて、[自分|じぶん]のラインを[横切|よこぎ]ると[囲|かこ]める',
        '[盤|ばん]の[同|おな]じ[辺|へん]や、[角|かど]をはさむ[隣|となり]の[辺|へん]に[両方|りょうほう]が[着|つ]いても、[辺|へん]とラインで[囲|かこ]める',
        '[植物|しょくぶつ]を[囲|かこ]むと[回復|かいふく]。150で8[秒|びょう][無敵|むてき]。[宝|たから]は[小|ちい]さく[囲|かこ]んで[探|さが]す',
        '4[秒|びょう][以内|いない]に[続|つづ]けて[捕|つか]まえると「れんさ」で[点|てん]が1[割|わり]ずつふえる',
        'のこり3[匹|びき]になると、キノコの[子|こ]が「あつまれ〜」と1か[所|しょ]に[集|あつ]まる。まとめて[囲|かこ]もう',
        '[囲|かこ]めそうになると[形|かたち]がうすく[光|ひか]る。「×[数|かず]」は、いま[閉|と]じたら[捕|つか]まる[数|かず]',
        'ラインがからまったら、[赤|あか]と[青|あお]をくっつけるとほどける',
        // 画面で遊ぶ 3D（VR の外）だけ、キー・パッド・指の操作を案内する
        ...(app.inXR ? [] : [howtoKeysLine(app.input && app.input.lastDevice, app.input && app.input.padNames ? app.input.padNames() : null, vr)]),
      ] : [
        '[赤|あか]い[丸|まる]のアカネと、[青|あお]い[四角|しかく]のソラ。ふたりをつなぐラインで[庭|にわ]の[仲間|なかま]を[囲|かこ]もう',
        `[赤|あか]：${kr}・[左|ひだり]スティック・[画面|がめん]の[左半分|ひだりはんぶん]　[青|あお]：${kb}・[右|みぎ]スティック・[画面|がめん]の[右半分|みぎはんぶん]`,
        '[赤|あか]と[青|あお]をつなぐラインを[杭|くい]に[掛|か]けて、[自分|じぶん]のラインを[横切|よこぎ]ると[囲|かこ]める（バシッ！）',
        '[盤|ばん]の[同|おな]じ[辺|へん]や、[角|かど]をはさむ[隣|となり]の[辺|へん]に[両方|りょうほう]が[着|つ]いても、[辺|へん]とラインで[囲|かこ]める',
        'キノコの[子|こ]をまとめて[囲|かこ]むと[倍率|ばいりつ]アップ。[敵|てき]も[囲|かこ]めば[捕|つか]まえられる（さわるとミス）',
        '4[秒|びょう][以内|いない]に[続|つづ]けて[捕|つか]まえると「れんさ」。1つ[続|つづ]くごとに[点|てん]が1[割|わり]ふえる（5れんさまで）',
        'のこり3[匹|びき]になると、キノコの[子|こ]が「あつまれ〜」と1か[所|しょ]に[集|あつ]まる。まとめて[囲|かこ]もう',
        '[囲|かこ]めそうになると[形|かたち]がうすく[光|ひか]る。「×[数|かず]」は、いま[閉|と]じたら[捕|つか]まる[数|かず]',
        'ラインがからまったら、[赤|あか]と[青|あお]をくっつけるとほどける',
        '[植物|しょくぶつ]を[囲|かこ]むとエネルギー[回復|かいふく]。150まで[貯|た]めると8[秒|びょう][無敵|むてき]',
        '[大|おお]きく[囲|かこ]むと「？」で[宝|たから]のありかを[教|おし]えてくれる。[小|ちい]さく[囲|かこ]むと[宝箱|たからばこ]、[出|で]てきた6つを[集|あつ]めるとボーナス',
        howtoKeysLine(app.input && app.input.lastDevice, app.input && app.input.padNames ? app.input.padNames() : null, vr),
      ],
      items: [{ label: '[戻|もど]る', act: () => app.openMenu('title') }],
    };
    case 'pause': return {
      id, title: '[一時停止|いちじていし]', back: 'resume',
      // 操作のおさらい
      lines: vr && app.inXR ? ['[左|ひだり]スティック：[赤|あか]（アカネ）　[右|みぎ]スティック：[青|あお]（ソラ）', 'B / Y：[一時停止|いちじていし]　レーザー＋トリガー：[決定|けってい]'] :
        [...pauseHowLines(app, kr, kb, vr), '[赤|あか]と[青|あお]をつなぐラインを[杭|くい]に[掛|か]けて、[自分|じぶん]のラインを[横切|よこぎ]ると[囲|かこ]める'],
      items: [
        { label: '[再開|さいかい]', act: () => app.resume() },
        { label: '[設定|せってい]', act: () => { app.settingsBack = 'pause'; app.openMenu('settings'); } },
        ...(app.variant === 'vr' && app.inXR ? [{ label: '[表示|ひょうじ]の[切|き]り[替|か]え（[卓上|たくじょう]⇔[没入|ぼつにゅう]）', act: () => app.setSetting('vrScale', S.vrScale === 'table' ? 'immersive' : 'table') }] : []),
        { label: 'タイトルへ', act: () => app.toTitle() },
        ...(app.inXR ? [{ label: 'VRを[終|お]わる', act: () => app.exitVR() }] : []),
      ],
    };
    case 'gameover': return {
      id, title: 'ゲームオーバー', back: 'title', mood: app.lastNewRecord ? 'joy' : 'sad', record: !!app.lastNewRecord, // 2 人の顔（改善 198）。新記録ならゲームオーバーでもよろこぶ（改善 199）
      lines: app.resultLines(),
      items: [
        { label: '[再挑戦|さいちょうせん]', act: () => app.startGame(app.lastStart.difficulty, app.lastStart.mode, app.lastStart.stage) },
        { label: 'タイトルへ', act: () => app.toTitle() },
        ...(app.inXR ? [{ label: 'VRを[終|お]わる', act: () => app.exitVR() }] : []),
      ],
    };
    case 'result': return {
      id, title: app.lastResultTitle || '[結果|けっか]', back: 'title', mood: 'joy', record: !!app.lastNewRecord, // 2 人の顔（改善 198）・新記録のきらめき（改善 199）
      lines: app.resultLines(),
      items: [
        ...(app.nextLesson != null ? [{ label: '[次|つぎ]の[練習|れんしゅう]へ', act: () => app.startGame('practice', 'lesson', app.nextLesson) }] : []),
        { label: 'もう[一度|いちど]', act: () => app.startGame(app.lastStart.difficulty, app.lastStart.mode, app.lastStart.stage) },
        { label: 'タイトルへ', act: () => app.toTitle() },
        ...(app.inXR ? [{ label: 'VRを[終|お]わる', act: () => app.exitVR() }] : []),
      ],
    };
    default: return null;
  }
}

function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
function round2(v) { return Math.round(v * 100) / 100; }
