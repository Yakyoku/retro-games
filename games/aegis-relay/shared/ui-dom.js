// AEGIS RELAY — HTML の HUD・メニュー・帯（2D 版と 3D 版の通常画面で共通）
// 文字は DOM で描くので 4K でもにじまない。盤面の大きさ（--u = 盤面の高さ / 320）に合わせて拡大する。
import { HOWTO, rubyHtml, tipFor } from './app.js';
import { store } from './store.js';
import { AREAS, FIELD, TUNING } from './rules.js';

// 盤面（3:4）を画面に置く。横長なら左右が HUD、縦長なら上に HUD の帯
export function computeLayout(w, h) {
  const portrait = w / h < 0.95;
  let fh, fw, fx, fy, hud;
  if (!portrait) {
    fh = h; fw = fh * FIELD.W / FIELD.H;
    if (fw > w * 0.7) { fw = w * 0.7; fh = fw * FIELD.H / FIELD.W; }
    fx = (w - fw) / 2; fy = (h - fh) / 2; hud = 'side';
  } else {
    const top = Math.max(56, Math.min(h * 0.11, w * 0.16)); // HUD の帯。画面が大きいほど太くする
    fw = w; fh = fw * FIELD.H / FIELD.W;
    if (fh > h - top) { fh = h - top; fw = fh * FIELD.W / FIELD.H; }
    fx = (w - fw) / 2; fy = Math.max(top, (h - fh) / 2 + top / 2); if (fy + fh > h) fy = h - fh; hud = h - fh >= 56 ? 'top' : 'overlay';
  }
  return { w, h, fx, fy, fw, fh, portrait, hud, band: portrait ? Math.min(fy, Math.max(56, Math.min(h * 0.11, w * 0.16))) : 0, u: fh / FIELD.H };
}

// いま何をすればよいか（HUD の「つぎの もくひょう」。2D・3D・VR で共通）
export function goalText(g) {
  const p = g.player, chain = Object.values(g.chains).find((c) => c.state === 'run'), twin = Object.values(g.twins).find((t) => !t.resolved);
  const core = [...g.ground.values()].some((o) => o.type === 'core' && !o.dead && o.y > -30 && o.y < FIELD.H);
  return g.phase === 'clear' ? 'やったね！ つぎの エリアへ' : chain ? `パネルを つづけて こわそう（${chain.count}/8）` : twin ? 'ジェミニが くっつく まえに りょうほう こわそう' : g.partner ? (g.flags.easy ? 'ARC が くるよ。まって がったいしよう！' : 'ARC に さわって がったいしよう！') : core ? 'エリアコアを こわそう！' : p.docked ? 'ARC と いっしょ！ エリアコアを めざそう' : 'きんいろの かくのうこを こわして ARC を たすけよう';
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n) => String(Math.floor(n)).padStart(7, ' ');

/* 123 回目: メニュー・設定・記録・ポーズ・リザルトの漢字に自動でふりがな（ruby の外にある文字だけ。長い語から当てる） */
const FURI = Object.entries({ 設定: 'せってい', 記録: 'きろく', 再開: 'さいかい', 次: 'つぎ', 戻: 'もど', 全体: 'ぜんたい', 音量: 'おんりょう', 曲: 'きょく', 効果音: 'こうかおん', 消音: 'しょうおん',
  自動連射: 'じどうれんしゃ', 補助: 'ほじょ', 別枠: 'べつわく', 画面: 'がめん', 揺: 'ゆ', 強: 'つよ', 光: 'ひかり', 撃破: 'げきは', 手応: 'てごた', 走査線: 'そうさせん', 風: 'ふう',
  画質: 'がしつ', 自動: 'じどう', 描画倍率: 'びょうがばいりつ', 手動: 'しゅどう', 文字: 'もじ', 大: 'おお', 当: 'あ', 判定: 'はんてい', 表示: 'ひょうじ', 合体: 'がったい',
  遊: 'あそ', 版: 'ばん', 選: 'えら', 決定: 'けってい', 矢印: 'やじるし', 大画面高精細: 'だいがめんこうせいさい', 高画質: 'こうがしつ', 軽量: 'けいりょう', 右: 'みぎ', 左: 'ひだり',
  位置: 'いち', 戦域: 'せんいき', 距離: 'きょり', 高: 'たか', 傾: 'かたむ', 正面: 'しょうめん', 合: 'あ', 直: 'なお', 再: 'さい', 機能: 'きのう', 使: 'つか',
  年代: 'ねんだい', 縦: 'たて', 影響: 'えいきょう', 受: 'う', 非公式: 'ひこうしき', 作品: 'さくひん', 名称: 'めいしょう', 機体: 'きたい', 新: 'あたら', 作: 'つく', 既存: 'きそん', 関係: 'かんけい',
  格納庫: 'かくのうこ', 金: 'きん', 単機: 'たんき', 中: 'ちゅう', 回: 'かい', 点: 'てん', 最高: 'さいこう', 押: 'お', 指: 'ゆび', 動: 'うご', 撃: 'う', 一時停止: 'いちじていし', 停止: 'ていし', 下: 'した' }).sort((a, b) => b[0].length - a[0].length);
const FURI_RE = new RegExp(FURI.map((e) => e[0]).join('|'), 'g'), FURI_MAP = Object.fromEntries(FURI);
function autoRuby(el) {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), list = [];
  for (let n; (n = w.nextNode());) if (/[\u4e00-\u9fff]/.test(n.nodeValue) && !n.parentElement.closest('ruby,canvas,script,style')) list.push(n);
  for (const n of list) { const h = esc(n.nodeValue).replace(FURI_RE, (k) => `<ruby>${k}<rt>${FURI_MAP[k]}</rt></ruby>`); if (h === esc(n.nodeValue)) continue; const t = document.createElement('template'); t.innerHTML = h; n.replaceWith(t.content); }
}

export function createDomUI(root, app, opts = {}) {
  root.innerHTML = `
    <div class="dim"></div>
    <div class="hud left"></div><div class="hud right"></div><div class="hud top"></div>
    <div class="banner" style="opacity:0"><div class="t"></div><div class="s"></div><div class="n"></div></div>
    <div class="say" style="opacity:0"></div>
    <div class="menu"></div>
    <div class="fade"></div>
    <div class="foot">MADE WITH CLAUDE</div>`;
  const L = root.querySelector('.hud.left'), R = root.querySelector('.hud.right'), TOP = root.querySelector('.hud.top');
  /* 108 回目: タイトルで「何をするゲームか」が絵で分からなかった（辛口レビュー）→ 横長の画面では右の余白に 3 こまの説明（うつ → 金の格納庫をこわす → ARC と合体） */
  const titleSide = document.createElement('div'); titleSide.className = 'titleside';
  titleSide.innerHTML = [['ship', 'うって よけて すすむ'], ['dock', '<ruby>金<rt>きん</rt></ruby>いろの <ruby>格納庫<rt>かくのうこ</rt></ruby>を こわす'], ['relay', 'ARC と <ruby>合体<rt>がったい</rt></ruby>して 3&nbsp;れんしゃ']].map(([k, t], i) => `<div class="step"><img src="../shared/cast/${k}.png" alt=""><span><b>${i + 1}</b>${t}</span></div>`).join('<i>▼</i>');
  root.appendChild(titleSide);
  const banner = root.querySelector('.banner'), menuEl = root.querySelector('.menu'), dimEl = root.querySelector('.dim'), fadeEl = root.querySelector('.fade');
  let layout = null, hudMode = '', H = null, shown = {}, dispScore = 0, lastT = 0, lastScreen = '';

  function place(lay) {
    layout = lay;
    document.documentElement.style.setProperty('--u', lay.u + 'px');
    document.documentElement.style.setProperty('--ui', app.settings.uiScale);
    const side = lay.hud === 'side';
    // HUD は画面の大きさに合わせて拡大する（50 インチ・4K でも離れて読める）。横長は左右の余白の幅と高さ、縦長は盤面の幅が基準
    const hu = side ? Math.min(lay.fx / 235, lay.fh / 520) : lay.fw / 475;
    document.documentElement.style.setProperty('--hu', Math.max(side ? 0.85 : 1, Math.min(4.5, hu)) * app.settings.uiScale);
    // 4:3 に近い横長（iPad 横など）は左右の余白がせまく、HUD 全体は大きくできない。高さには余裕があるので、小さい文字（ラベル・札・目標・エリア名）だけ最大 1.3 倍にする
    document.documentElement.style.setProperty('--hf', side ? Math.max(1, Math.min(1.3, lay.fx / 175, lay.fh / 520 / Math.max(0.85, Math.min(4.5, hu)))) : 1);
    L.style.display = R.style.display = side ? 'flex' : 'none';
    TOP.style.display = side ? 'none' : 'flex';
    TOP.classList.toggle('narrow', !side && lay.fw < 520); // せまい画面では HI を省いて 1 段に収める（412〜430px でも「やさしい」「デバッグ」の札が付くと 2 段になっていた）
    if (side) {
      const sw = lay.fx;
      Object.assign(L.style, { left: '0', top: lay.fy + 'px', width: sw + 'px', alignItems: 'flex-end', height: lay.fh + 'px' });
      Object.assign(R.style, { left: lay.fx + lay.fw + 'px', top: lay.fy + 'px', width: sw + 'px', alignItems: 'flex-start' });
    } else if (lay.hud === 'top') Object.assign(TOP.style, { left: lay.fx + 'px', top: 'auto', bottom: lay.h - lay.fy + 'px', width: lay.fw + 'px' }); // 盤面のすぐ上に下揃え（折り返しても盤面に重ならない）
    else Object.assign(TOP.style, { left: lay.fx + 'px', top: lay.fy + 'px', bottom: 'auto', width: lay.fw + 'px' });
    // 横向きスマホなど、盤面が低い横長の画面: メニューは盤面より広く取る（盤面の幅だけだと文字と行がきゅうくつ）
    // 大きい横長の画面（盤面の高さ 1000px 以上: 1440p・4K など）: 離れて見るので、メニューを盤面の 1.3 倍の幅に取り、文字も 1.25 倍にする
    const big = side && lay.fh >= 1000 && lay.fx >= lay.fw * 0.2;
    const wide = side && lay.fh < 480, mw = wide ? Math.min(lay.w - 24, Math.max(lay.fw, 560)) : big ? lay.fw * 1.3 : lay.fw;
    menuEl.classList.toggle('wide', wide);
    menuEl.style.setProperty('--ui', app.settings.uiScale * (big ? 1.25 : 1));
    Object.assign(menuEl.style, { left: lay.fx + lay.fw / 2 - mw / 2 + 'px', top: lay.fy + 'px', width: mw + 'px', height: lay.fh + 'px' });
    Object.assign(banner.style, { left: lay.fx + lay.fw / 2 + 'px', top: lay.fy + lay.fh * 0.4 + 'px' });
    Object.assign(dimEl.style, { left: lay.fx + 'px', top: lay.fy + 'px', width: lay.fw + 'px', height: lay.fh + 'px' });
    hudMode = '';
  }

  const card = (id, lab, cls = 'val') => `<div class="card"><div class="lab" data-k="${id}Lab">${lab}</div><div class="${cls}" data-k="${id}"></div></div>`;
  function buildHud(mode) {
    hudMode = mode; shown = {}; L.innerHTML = R.innerHTML = TOP.innerHTML = '';
    if (mode === 'none') { H = null; return; }
    if (mode === 'side') {
      L.innerHTML = card('score', 'SCORE') + card('best', 'HI-SCORE', 'val small') + `<div class="card"><div class="lab">AREA</div><div class="val small" data-k="area"></div><div class="lab" data-k="areaName" style="margin-top:4px"></div><div class="lights" data-k="lights" title="とりもどした ひかり">${'<i></i>'.repeat(AREAS.length)}</div></div>` + (layout.fh >= 540 ? `<div class="card route"><div class="lab">みちのり</div><div class="track" data-k="route">${AREAS.map((_, i) => `<b style="bottom:${i / AREAS.length * 100}%">${i + 1}</b>`).join('')}<b class="end" style="bottom:100%">★</b><u data-k="routeFill"></u><i data-k="routeShip"></i></div></div>` : '');
      R.innerHTML = `<div class="card"><div class="lab">SHIPS</div><div class="lives" data-k="lives"></div></div>` + card('relay', 'RELAY', 'val small relay') + `<div class="card goal"><div class="lab">つぎの もくひょう</div><div class="goalrow"><div class="arcbox">${opts.portrait ? '<canvas data-c="arc" data-k="arcPic"></canvas>' : '<img src="../shared/cast/arc.png" alt="" data-k="arcPic">'}<span class="arcname">ARC</span></div><div class="bonus" data-k="bonus"></div></div></div><div data-k="tags"></div>`;
    } else {
      TOP.innerHTML = card('score', 'SCORE') + card('best', 'HI') + `<div class="card"><div class="lab" data-k="area"></div><div class="lives" data-k="lives"></div><div class="lights mini" data-k="lights" title="とりもどした ひかり">${'<i></i>'.repeat(AREAS.length)}</div></div>` + card('relay', 'RELAY', 'val relay') + `<div data-k="tags"></div><div class="goalline"><span class="lab">つぎは</span><span data-k="bonus"></span></div>`;
    }
    H = {}; for (const el of root.querySelectorAll('[data-k]')) H[el.dataset.k] = el;
  }
  // 値が変わったときだけ書き換え、pop=true なら弾むアニメを付ける
  function put(k, v, pop, html) {
    const el = H[k]; if (!el || shown[k] === v) return;
    const first = shown[k] === undefined; shown[k] = v;
    if (html) el.innerHTML = v; else el.textContent = v;
    if (pop && !first) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  }
  function hud() {
    const g = app.game, now = performance.now(), dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    const showHud = g && (app.screen === 'play' || app.screen === 'pause' || app.screen === 'settings');
    { const on = app.screen === 'title' && layout && layout.hud === 'side' && layout.fx >= 150; titleSide.style.display = on ? 'flex' : 'none';
      if (on && shown._tsW !== layout.w + 'x' + layout.h) { shown._tsW = layout.w + 'x' + layout.h; Object.assign(titleSide.style, { left: layout.fx + layout.fw + 'px', top: layout.fy + 'px', width: layout.fx + 'px', height: layout.fh + 'px' }); } }
    const want = showHud ? (layout.hud === 'side' ? 'side' : 'top') : 'none';
    if (want !== hudMode) { buildHud(want); if (g) dispScore = g.score; }
    if (!showHud) return;
    const mode = app.mode || (app.settings.level === 'easy' ? 'easy' : app.settings.autofire ? 'assist' : app.settings.heavy ? 'heavy' : 'standard');
    const p = g.player;
    // スコアは実際の値へ向かって数え上がる（0.25 秒ほどで追いつく）
    if (dispScore > g.score) dispScore = g.score;
    if (dispScore < g.score) dispScore = Math.min(g.score, dispScore + Math.max(10, (g.score - dispScore) * Math.min(1, dt * 10)));
    const sc = Math.floor(dispScore / 10) * 10 === g.score ? g.score : Math.floor(dispScore / 10) * 10;
    const best = Math.max(store.best(mode), sc);
    const bonus = goalText(g);
    const nLives = Math.max(0, Math.min(TUNING.maxLives, g.lives - (p.alive ? 1 : 0)));
    put('score', fmt(sc)); put('best', fmt(best));
    if (H.lights) { // とりもどした ひかり（縦長の画面の上の HUD にも小さく出す）（クリアしたエリアの数だけ金色の星がともる。2 周目からは全部）
      const lit = g.loop > 0 ? AREAS.length : g.area, box = H.lights;
      if (box && box.dataset.n !== String(lit)) { const old = +(box.dataset.n ?? lit); box.dataset.n = lit; [...box.children].forEach((el, i) => { el.className = i < lit ? (i >= old ? 'on pop' : 'on') : ''; }); }
    }
    if (H.route) { /* みちのり: いまのエリアの中でどこまで来たか（下が 1、上の ★ がゴール） */
      const pr = Math.max(0, Math.min(0.999, g.scroll / g.def.coreWy)), at = Math.round((g.area + pr) / AREAS.length * 1000) / 10;
      if (shown.routeAt !== at) { shown.routeAt = at; H.routeShip.style.bottom = H.routeFill.style.height = at + '%'; }
      const key = g.area + '/' + g.loop; if (shown.routeKey !== key) { shown.routeKey = key; [...H.route.querySelectorAll('b')].forEach((el, i) => { el.classList.toggle('on', i < g.area || (g.loop > 0 && i !== g.area)); el.classList.toggle('now', i === g.area); }); }
    }
    if (hudMode === 'side') { put('area', `${g.area + 1} / ${AREAS.length}　LOOP ${g.loop + 1}`, true); put('areaName', rubyHtml(AREAS[g.area].yomi, esc), false, true); put('relay', p.docked ? '<ruby>合体中<rt>がったいちゅう</rt></ruby> ×3' : '<ruby>単機<rt>たんき</rt></ruby>', true, true); /* 漢字にはふりがな */ put('bonus', bonus, true); if (H.arcPic) { H.arcPic.classList.toggle('off', !p.docked && !g.partner); if (shown.talkKey !== bonus) { const first = shown.talkKey === undefined; shown.talkKey = bonus; if (!first) { /* 目標の文章が変わったら ARC が話す（ぴょこっと動いて光る） */ H.arcPic.classList.remove('talk'); void H.arcPic.offsetWidth; H.arcPic.classList.add('talk'); } } } }
    else { put('area', `AREA ${g.area + 1}・LOOP ${g.loop + 1}`); put('relay', p.docked ? '×3' : '—', true); put('bonus', bonus, true); }
    H.relay.classList.toggle('off', !p.docked);
    put('lives', nLives ? '<i></i>'.repeat(nLives) : '<span class="lab">—</span>', true, true);
    const sideHud = hudMode === 'side'; // 縦長の帯では短い札にして 1 行に収める
    put('tags', (mode === 'easy' ? `<span class="tag">${sideHud ? 'やさしい（別枠の記録）' : 'やさしい'}</span>` : mode === 'assist' ? `<span class="tag">${sideHud ? '補助: 自動連射（別枠の記録）' : '自動連射'}</span>` : mode === 'heavy' ? `<span class="tag">${sideHud ? '操作が重い（別枠の記録）' : '重い'}</span>` : '') + (g.flags.tainted ? `<span class="tag hot">${sideHud ? '記録しない（デバッグ）' : 'デバッグ'}</span>` : ''), false, true);
  }

  function menu() {
    const m = app.menu, s = app.screen;
    const changed = s !== lastScreen, from = lastScreen; lastScreen = s;
    menuEl.className = 'menu' + (s === 'settings' ? ' settings' : '') + (layout && layout.hud === 'side' && layout.fh < 480 ? ' wide' : '');
    const bigMenu = layout && layout.hud === 'side' && layout.fh >= 1000 && layout.fx >= layout.fw * 0.2;
    L.style.visibility = R.style.visibility = (menuEl.classList.contains('wide') || bigMenu) && s !== 'play' ? 'hidden' : ''; /* 広いメニューが左右の HUD の札に重なるので、メニュー中は札を消す */
    dimEl.classList.toggle('on', !!app.game && (s === 'pause' || s === 'settings' || s === 'result'));
    if (changed && ((from === 'title' || from === 'howto' || from === 'result') && s === 'play' || s === 'result' || (s === 'title' && (from === 'pause' || from === 'result')))) {
      fadeEl.classList.remove('go'); void fadeEl.offsetWidth; fadeEl.classList.add('go');
    }
    if (!m || s === 'play') { menuEl.innerHTML = ''; return; }
    if (changed) { void menuEl.offsetWidth; menuEl.classList.add('enter'); }
    else if (from === s) menuEl.classList.add('still');
    let head = '';
    if (s === 'title') {
      head = `<div class="logo">AEGIS RELAY</div><div class="logo-kana">イージス・リレー</div>
        <div class="note"><span>1980 年代の縦スクロールシューティングに</span><span>影響を受けた<b>非公式のオリジナル作品</b>です。</span><br><span>名称・機体・ステージ・曲・効果音は</span><span>すべて新しく作ったもので、</span><span>既存作品とは関係ありません。</span></div>`;
    } else if (s === 'howto') {
      head = `<h2>${esc(m.title)}　<span style="color:var(--dim);font-size:.6em">${app.howtoPage + 1} / ${HOWTO.length}</span></h2>${HOWTO[app.howtoPage].cast
        ? `<div class="page cast">${HOWTO[app.howtoPage].cast.map(([k, n, t]) => `<div class="who">${opts.portrait ? `<canvas data-c="${k}"></canvas>` : `<img src="../shared/cast/${k}.png" alt="">`}<div><b>${esc(n)}</b><p>${rubyHtml(t, esc)}</p></div></div>`).join('')}</div>`
        : `<div class="page">${HOWTO[app.howtoPage].steps ? `<div class="steps">${HOWTO[app.howtoPage].steps.map(([k, t]) => `<div class="step">${opts.portrait ? `<canvas data-c="${k}"></canvas>` : `<img src="../shared/cast/${k}.png" alt="">`}<span>${rubyHtml(t, esc)}</span></div>`).join('<i>▶</i>')}</div>` : ''}${HOWTO[app.howtoPage].lines.map((l) => `<p>${rubyHtml(l, esc)}</p>`).join('')}</div>`}`;
    } else if (s === 'records') {
      const rows = (mode) => { const l = store.hiList(mode); return l.length ? l.map((r, i) => `<tr><td>${i + 1}</td><td>${r.score}</td><td>AREA ${r.area}・LOOP ${r.loop}</td><td>${esc(r.date || '')}</td></tr>`).join('') : '<tr><td colspan="4" style="text-align:center">まだ記録がありません</td></tr>'; };
      head = `<h2>記録</h2><table><tr><th colspan="4" style="text-align:left">補助なし</th></tr>${rows('standard')}<tr><th colspan="4" style="text-align:left">補助: 自動連射</th></tr>${rows('assist')}<tr><th colspan="4" style="text-align:left">やさしい</th></tr>${rows('easy')}<tr><th colspan="4" style="text-align:left">操作が重い（慣性）</th></tr>${rows('heavy')}</table>
        ${store.writable ? '' : '<div class="warn">この環境では保存できません（記録は今回だけ）</div>'}`;
    } else if (s === 'result') {
      const r = app.result;
      head = `<h2>GAME OVER</h2><div class="big">${r.score}</div>
        <div class="hint stats"><span>AREA ${r.area + 1}・LOOP ${r.loop + 1}</span> <span>撃破 ${r.stats.kills}</span> <span>合体 ${r.stats.docks}</span> <span>ラティス ${r.stats.chainsFull}</span> <span>ジェミニ ${r.stats.twinBreaks}</span> <span>シジル ${r.stats.sigils}</span></div>
        <div class="hint">${r.tainted ? 'デバッグ機能を使ったので記録しません' : r.rank === 0 ? '★ ハイスコア更新！' : r.rank > 0 ? `${r.rank + 1} 位に記録しました` : '記録の 10 位までに入りませんでした'}　（${({ easy: 'やさしい（別枠の記録）', assist: '補助: 自動連射', heavy: '操作が重い（別枠の記録）', standard: '補助なし' })[r.mode]}）</div>
        <div class="tip">${opts.portrait ? '<canvas data-c="arc"></canvas>' : '<img src="../shared/cast/arc.png" alt="">'}<div><b>ARC の ひとこと</b><p>${tipFor(r).split(/(?<=[。！、]) ?/).filter(Boolean).map((t) => `<span class="ph">${rubyHtml(t, esc)}</span>`).join(' ')}</p></div></div>`; // 句読点ごとのかたまりで折り返す（「3／列になるよ」のように文の途中で割れない）
    } else if (m.title) head = `<h2>${esc(m.title)}</h2>`;
    const items = m.items.map((it, i) => {
      const v = it.get ? `<span class="v"><span class="arr" data-i="${i}" data-d="-1">◀</span>${esc(it.get())}<span class="arr" data-i="${i}" data-d="1">▶</span></span>` : '';
      return `<li class="${i === m.idx ? 'sel' : ''} ${v ? '' : 'center'}" data-i="${i}"><span>${esc(it.label)}</span>${v}</li>`;
    }).join('');
    /* 118 回目: ポーズ中に「いま何をすればよいか」と操作をもう一度見られるように（似たジャンルの作品はポーズに操作の案内がある） */
    const pauseHint = s === 'pause' && app.game ? `<div class="hint"><span>いまの もくひょう: ${goalText(app.game)}</span><br>${matchMedia('(pointer: coarse)').matches ? '<span>うごく: ひだりはんぶんを なぞる</span>　<span>うつ: みぎしたの FIRE</span>' : '<span>うごく: 矢印・スティック・マウス</span>　<span>うつ: Z・A ボタン・クリック</span>'}</div>` : '';
    const hint = s === 'pause' ? pauseHint : s === 'title' ? `<div class="hint">${(opts.titleHint || '↑↓ で選び Enter / Z / A ボタンで決定').split('　｜　').map((t) => `<span>${t}</span>`).join('')}</div>` : '';
    menuEl.innerHTML = head + `<ul>${items}</ul>` + hint; autoRuby(menuEl);
    const sel = menuEl.querySelector('li.sel'); if (sel && s === 'settings') sel.scrollIntoView({ block: 'nearest' });
    if (s === 'settings') { // 項目が入りきらない画面（スマホ縦）では「下に つづく」の目印を出す。いちばん下まで送ると消える
      const ul = menuEl.querySelector('ul'), more = document.createElement('div'); more.className = 'more'; more.textContent = '▼ 下に つづく（指で おくる）'; menuEl.appendChild(more);
      const upd = () => { more.style.display = ul.scrollHeight - ul.clientHeight - ul.scrollTop > 4 ? '' : 'none'; }; ul.addEventListener('scroll', upd, { passive: true }); upd();
    }
  }
  menuEl.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return; // 右クリック（ポーズ）でメニューを選ばない
    const a = e.target.closest('.arr'); if (a) { app.adjust(+a.dataset.i, +a.dataset.d); return; }
    const li = e.target.closest('li'); if (li) app.select(+li.dataset.i);
  });
  menuEl.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; const li = e.target.closest('li'); if (li) app.hover(+li.dataset.i); });

  // ARC のせりふ（ふきだし）: 話している相手（ARC か自機）の上について動く。盤面の位置が分かる 2D 版だけ
  const sayEl = root.querySelector('.say');
  function sayUpdate() {
    const f = app.speech, g = app.game;
    if (!f || !g || app.screen !== 'play' || !opts.bubbles) { sayEl.style.opacity = 0; return; }
    if (shown._say !== f.text) { shown._say = f.text; sayEl.textContent = f.text; }
    const q = f.at === 'partner' && g.partner ? g.partner : g.player, u = layout.u, hw = sayEl.offsetWidth / 2 / u + 3;
    const x = Math.max(hw, Math.min(FIELD.W - hw, q.x)), y = Math.max(34, q.y - 20);
    const tin = Math.min(1, f.t / 10), tout = Math.max(0, Math.min(1, (f.ticks - f.t) / 16)), ein = 1 - (1 - tin) ** 3;
    sayEl.style.opacity = ein * tout;
    sayEl.style.transform = `translate(${layout.fx + x * u}px, ${layout.fy + y * u}px) translate(-50%, -100%) scale(${0.7 + 0.3 * ein})`;
    sayEl.style.setProperty('--tail', (50 + (q.x - x) / (hw * 2) * 100) + '%');
  }
  function bannerUpdate() {
    const f = app.flash;
    if (!f || app.screen !== 'play') { banner.style.opacity = 0; return; }
    if (shown._bt !== f.text) { shown._bt = f.text; banner.querySelector('.t').textContent = f.text; banner.querySelector('.s').innerHTML = rubyHtml(f.sub || '', esc); banner.querySelector('.n').innerHTML = f.note ? rubyHtml(f.note, esc) : ''; }
    // 入り: 0.3 秒で広がりながら現れる（ease-out）、出: 0.35 秒で上へ抜ける
    const tin = Math.min(1, f.t / 18), tout = Math.max(0, Math.min(1, (f.ticks - f.t) / 21));
    const ein = 1 - (1 - tin) ** 3, eout = tout * tout * (3 - 2 * tout);
    banner.style.opacity = ein * eout;
    banner.style.transform = `translate(-50%, calc(-50% + ${(1 - ein) * 14 - (1 - eout) * 10}px)) scale(${0.92 + 0.08 * ein})`;
    banner.style.letterSpacing = (0.14 + (1 - ein) * 0.25) + 'em';
  }
  // キャラクター紹介の絵（ゲーム中と同じスプライトを、動くまま小さな canvas に描く）
  let pf = 0;
  function portraits() {
    if (!opts.portrait || (app.screen !== 'howto' && app.screen !== 'result' && !H)) return;
    if (app.screen === 'play' && (pf = (pf + 1) % 2)) return; /* 125 回目: ゲーム中の HUD の ARC は 30 コマ/秒で十分（JavaScript の時間を半分に） */
    const dpr = Math.min(3, window.devicePixelRatio || 1), t = performance.now() / 1000;
    for (const cv of root.querySelectorAll('canvas[data-c]')) {
      const px = Math.round(cv.clientWidth * dpr); if (!px) continue;
      if (cv.width !== px) cv.width = cv.height = px;
      opts.portrait(cv.getContext('2d'), cv.dataset.c, px, t);
    }
  }
  return { place, frame() { hud(); bannerUpdate(); sayUpdate(); portraits(); }, menu, get layout() { return layout; } };
}
