// ツイン・ガーデン — HTML のメニュー・HUD・お知らせ（2D 版と、VR 版の通常画面で使う）
// 文字は DOM なので 4K でもにじまない。[漢字|かな] は <ruby> にする。
import { MARK_ORDER, markSVG } from './marks.js';
import { C } from '../core/config.js';
import { parSec, stageSec } from '../core/game.js';
import { STAGES } from '../core/stages.js';
import { bannerModel } from './banner-lines.js';

// タイトルのアカネとソラの顔（改善 197）。遊ぶ画面と同じ目・ほっぺ・にっこり口。まばたきは CSS（.eye の blink、2 人で間隔をずらす）
// 結果の画面では気持ちの顔（改善 198）: joy は ∩ の目と大きく開いた口（クリア・新記録）、sad は下を見る目・への字・汗（ゲームオーバー）
const EYES = (dy) => [14, 26].map((x) => `<g class="eye"><ellipse cx="${x}" cy="18" rx="4" ry="5" fill="#fff"/><g class="look"><circle cx="${x + 1}" cy="${19 + dy}" r="2.4" fill="#1a1410"/><circle cx="${x + 1.8}" cy="${17.6 + dy}" r=".9" fill="#fff"/></g></g>`).join('');
/** 黒目のずらし（改善 202。SVG の 40×40 の座標）。dx・dy は顔から見たい点への画面の差（px）。
 * 黒目はもともと右下寄り（cx+1・cy+1）なので、左と上へ大きく・右と下へ小さく動かして白目からはみ出さない。しょんぼりの顔は下を向いているので下へは動かさない */
export const LOOK = { near: 160, left: 1.9, right: 0.5, up: 2.0, down: 1.0 };
export function lookOffset(dx, dy, mood = 'normal') {
  const n = Math.hypot(dx, dy);
  if (!(n > 0.5)) return { tx: 0, ty: 0 };
  const k = Math.min(1, n / LOOK.near) / n, ux = dx * k, uy = dy * k;
  return { tx: ux < 0 ? ux * LOOK.left : ux * LOOK.right, ty: uy < 0 ? uy * LOOK.up : mood === 'sad' ? 0 : uy * LOOK.down };
}
const CHEEKS = '<ellipse cx="9" cy="25" rx="3.2" ry="2" fill="#ff9aa8" opacity=".75"/><ellipse cx="31" cy="25" rx="3.2" ry="2" fill="#ff9aa8" opacity=".75"/>';
const LINE = 'stroke="#1a1410" stroke-width="2" fill="none" stroke-linecap="round"';
export function titleFace(mood = 'normal') {
  let inner;
  if (mood === 'joy') inner = `<path class="arc" d="M10 19 Q14 13 18 19 M22 19 Q26 13 30 19" ${LINE}/>${CHEEKS}<path d="M15 24 Q20 32 25 24 Z" fill="#7a1f2a" stroke="#1a1410" stroke-width="1.6" stroke-linejoin="round"/>`;
  else if (mood === 'sad') inner = `${EYES(2.2)}<path d="M10.5 13.8 L17 11 M29.5 13.8 L23 11" ${LINE}/>${CHEEKS}<path d="M16 29 Q20 25.5 24 29" ${LINE}/><path d="M33.5 8 Q36.5 12.5 33.5 14 Q30.5 12.5 33.5 8 Z" fill="#bfe6ff" stroke="#3a6a8a" stroke-width=".8"/>`;
  else inner = `${EYES(0)}${CHEEKS}<path d="M16 26 Q20 30.5 24 26" ${LINE}/>`;
  return `<svg class="face ${mood}" viewBox="0 0 40 40">${inner}</svg>`;
}
export const TITLE_FACE = titleFace();

/** HUD の面の名前の後ろに出す経過秒と目標（★★★が取れる間は金色、ミスか時間切れで灰色） */
export function parClock(g) {
  const sec = stageSec(g.stageTicks), par = parSec(g.def), lost = g.stageMisses > 0 || sec > par;
  return ` <span class="pclock${lost ? ' lost' : ''}" aria-label="${sec}びょう もくひょう ${par}びょう">★${sec}/${par}</span>`;
}

/** クリアで星が 3 つに届かなかったとき、何が足りなかったかの一言（読みは手で）。届いたら '' */
export function starHint(g) {
  if (!g.stars || g.stars >= 3) return '';
  const sec = stageSec(g.stageTicks), par = parSec(g.def), slow = sec > par, miss = g.stageMisses > 0;
  if (slow && !miss) return `あと ${sec - par}[秒|びょう] はやければ ★★★`;
  if (miss && !slow) return 'ミスなしなら ★★★';
  return 'ミスなしで ' + par + '[秒|びょう][以内|いない]なら ★★★';
}

/** 面の始まりに出す星 3 つの条件（目標時間は面ごと。parSec） */
export function parLine(def) { return `★★★＝ミスなし・${parSec(def)}[秒|びょう][以内|いない]`; }

// 項目の説明は全角空白で区切ったまとまりごとに折り返す（まとまりの途中で「90／秒以内」と割れないように。改善 206）
function descHtml(d) { const g = String(d).split('　'); return g.length < 2 ? ruby(d) : g.map((x) => `<span class="grp">${ruby(x)}</span>`).join('　'); }

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// 文の最後の 2 字（読みがなのかたまりは 1 字と数える）と後ろの句読点は折り返さない（最後の 1 字だけが次の行に落ちないように）
const TAIL_P = /^[。、！？!?）」』・…\s]$/;
export function ruby(s) {
  s = String(s);
  const u = s.match(/\[[^|\]]+\|[^\]]+\]|[\s\S]/g) || [];
  let i = u.length, k = 0;
  while (i > 0 && TAIL_P.test(u[i - 1])) i--;
  while (i > 0 && k < 2 && !/^\s$/.test(u[i - 1])) { i--; k++; }
  if (k < 2 || i < 3) return rubyRaw(s);
  return rubyRaw(u.slice(0, i).join('')) + `<span class="nw">${rubyRaw(u.slice(i).join(''))}</span>`;
}
function rubyRaw(s) {
  let out = '', last = 0;
  const re = /\[([^|\]]+)\|([^\]]+)\]/g;
  let m;
  while ((m = re.exec(s))) { out += esc(s.slice(last, m.index)) + `<ruby>${esc(m[1])}<rt aria-hidden="true">${esc(m[2])}</rt></ruby>`; last = re.lastIndex; }
  return out + esc(s.slice(last));
}

/**
 * メニューの下の操作の案内。最後に使った道具（input.lastDevice）の分だけ出す（指の端末にキーの名前を見せない）。
 * まだ何も使っていなければキーとパッドの両方。←→ は調整できる項目があるメニューだけ
 */
export function menuKeysHint(dev, pad, hasAdj, hasSlider = false) {
  // 指: 項目を押すと決定（オン／オフは切り替わる）。数の項目（スライダー）は行の左半分で減らす・右半分で増やす
  if (dev === 'touch') return hasSlider ? '[項目|こうもく]をタッチ。[数|かず]は[左側|ひだりがわ]で[減|へ]らす・[右側|みぎがわ]で[増|ふ]やす' : '[項目|こうもく]をタッチして[決定|けってい]';
  const adj = hasAdj ? '　←→：[調整|ちょうせい]' : '';
  if (dev === 'pad') return `[十字|じゅうじ]キー：[選|えら]ぶ${adj}　${pad.ok}：[決定|けってい]　${pad.back}：[戻|もど]る`;
  if (dev === 'key') return `↑↓：[選|えら]ぶ${adj}　Enter：[決定|けってい]　Esc：[戻|もど]る`;
  return `↑↓：[選|えら]ぶ${adj}　Enter / ${pad.ok}：[決定|けってい]　Esc / ${pad.back}：[戻|もど]る`;
}

/** VR の板のメニューの下の操作の案内（2 行）。「調整」は調整できる項目があるメニューだけ */
export function vrMenuHint(items) {
  const adj = (items || []).some((it) => it.adj);
  return ['レーザー＋トリガー：[決定|けってい]　B / Y：[戻|もど]る', 'スティック：[選|えら]ぶ' + (adj ? '・[調整|ちょうせい]' : '')];
}

export class DomUI {
  constructor(root) {
    this.root = root;
    root.insertAdjacentHTML('beforeend', `
      <div id="hud" class="hud" role="region" aria-label="じょうほう" hidden>
        <div class="hud-l"><div class="hud-k">${ruby('[得点|とくてん]')}</div><div class="hud-v" id="h-score">0</div></div>
        <div class="hud-c">
          <div class="hud-stage" id="h-stage"></div>
          <div class="ebar" id="h-ebar"><div class="efill" id="h-efill"></div><div class="emark" style="left:${(C.powerEndEnergy / C.energyMax) * 100}%"></div><span id="h-etext"></span><span class="ecap">${C.energyMax}で むてき</span></div>
        </div>
        <div class="hud-r">
          <div class="hud-row"><span class="hud-k">${ruby('[残機|ざんき]')}</span><span id="h-lives"></span></div>
          <div class="hud-row"><span class="hud-k">${ruby('[残|のこ]り')}</span><span id="h-left"></span></div>
          <div class="hud-gems" id="h-gems"></div>
        </div>
      </div>
      <div id="banner" class="banner" role="status" aria-live="polite" hidden></div>
      <div id="menu" class="menu" hidden><div class="panel" role="dialog" aria-modal="true" aria-labelledby="menu-title"></div></div>
      <div id="toast" class="toast" role="status" aria-live="polite" hidden></div>`);
    this.$ = (id) => root.querySelector('#' + id);
    this.hudEl = this.$('hud');
    this.menuEl = this.$('menu');
    this.panel = this.menuEl.querySelector('.panel');
    this.bannerEl = this.$('banner');
    this.bannerT = 0;
    this.cache = {};
    // 2 人の顔の目が、指（マウス）の先を見る（改善 202。描き直しはフレームに 1 回だけ）
    this.lookPt = null;
    if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('pointermove', (e) => {
      if (this.menuEl.hidden) return;
      const first = !this.lookPt; this.lookPt = { x: e.clientX, y: e.clientY };
      if (first) requestAnimationFrame(() => { const p = this.lookPt; this.lookPt = null; if (p) this.aimFaces(p.x, p.y); });
    }, { passive: true });
  }
  /** メニューの 2 人の黒目を画面の点 (x, y) へ向ける */
  aimFaces(x, y) {
    for (const d of this.panel.querySelectorAll('.logo .dot')) {
      const r = d.getBoundingClientRect(), mood = d.closest('.mood-sad') ? 'sad' : 'normal';
      const o = lookOffset(x - (r.left + r.width / 2), y - (r.top + r.height / 2), mood);
      d.style.setProperty('--tx', o.tx.toFixed(2)); d.style.setProperty('--ty', o.ty.toFixed(2));
    }
  }

  // ───────── メニュー ─────────
  showMenu(def, focus, app) {
    this.menuEl.hidden = false;
    this.menuEl.classList.toggle('over-game', !!app.game);
    const items = def.items.map((it, i) => {
      const v = it.value ? `<span class="mv">${ruby(it.value())}</span>` : '';
      const arrows = it.kind === 'slider' || it.kind === 'toggle' ? ' has-adj' : '';
      const onOff = it.kind === 'toggle' && it.value ? String(it.value()) : '', isChk = onOff === 'オン' || onOff === 'オフ', role = isChk ? 'menuitemcheckbox' : 'menuitem', chk = isChk ? ` aria-checked="${onOff === 'オン'}"` : ''; // 読み上げ: オン／オフの切り替えだけチェックの項目にする
      const edge = app.edgeItem === i ? ' edge' : '';
      return `<li class="mi${i === focus ? ' focus' : ''}${arrows}${edge}" data-i="${i}" role="${role}"${chk}${i === focus ? ' aria-current="true"' : ''} tabindex="${i === focus ? 0 : -1}"><span class="ml">${ruby(it.label)}${it.desc ? `<small>${descHtml(it.desc)}</small>` : ''}</span>${v}</li>`;
    }).join('');
    const pad = app.input.padNames();
    this.panel.innerHTML = `
      ${def.id === 'title' ? `<div class="logo"><span class="who"><span class="dot r" aria-hidden="true">${TITLE_FACE}</span><b>アカネ</b><small>${ruby("「いっしょに[囲|かこ]もう！」")}</small></span><span class="who"><span class="dot b" aria-hidden="true">${TITLE_FACE}</span><b>ソラ</b><small>${ruby("「あわてず、ゆっくり[回|まわ]ろう」")}</small></span></div>` : ''}
      ${def.mood ? `<div class="logo mood-${def.mood}${def.record ? ' record' : ''}" aria-hidden="true">${def.record ? '<span class="spark s1">✦</span><span class="spark s2">✦</span><span class="spark s3">✦</span>' : ''}<span class="who"><span class="dot r">${titleFace(def.mood)}</span></span><span class="who"><span class="dot b">${titleFace(def.mood)}</span></span></div>` : ''}
      <h1 id="menu-title">${ruby(def.title)}</h1>${def.sub ? `<p class="sub">${ruby(def.sub)}</p>` : ''}
      ${def.lines ? `<div class="lines">${def.lines.map((l) => `<p>${ruby(l)}</p>`).join('')}</div>` : ''}
      <ul class="items" role="menu" aria-labelledby="menu-title">${items}</ul>
      ${def.note ? `<p class="note">${ruby(def.note)}</p>` : ''}
      <p class="keys">${ruby(menuKeysHint(app.input.lastDevice, pad, def.items.some((it) => it.adj), def.items.some((it) => it.kind === 'slider')))}</p>
      ${def.id === 'title' ? `<p class="made">MADE WITH CLAUDE ・ ${ruby('リブルラブルの「ラインで[囲|かこ]む」[遊|あそ]びを[参考|さんこう]にしたファンメイドの[作品|さくひん]です（[公式|こうしき][作品|さくひん]ではありません）')}</p>` : ''}`;
    for (const li of this.panel.querySelectorAll('.mi')) {
      const i = +li.dataset.i;
      li.addEventListener('pointerenter', () => { if (app.focus !== i) { app.focus = i; for (const x of this.panel.querySelectorAll('.mi')) { const on = +x.dataset.i === i; x.classList.toggle('focus', on); x.tabIndex = on ? 0 : -1; if (on) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current'); } } });
      li.addEventListener('click', (e) => {
        const it = def.items[i];
        if (it.adj && it.kind === 'slider') {
          const r = li.getBoundingClientRect();
          app.audio.unlock(); app.adjustItem(i, e.clientX < r.left + r.width / 2 ? -1 : 1); app.refreshMenu();
        } else app.activate(i);
      });
    }
    const f = this.panel.querySelector('.mi.focus');
    if (f && f.scrollIntoView) f.scrollIntoView({ block: 'nearest' });
    if (f && f.getBoundingClientRect) { const r = f.getBoundingClientRect(); this.aimFaces(r.left + Math.min(r.width / 2, 120), r.top + r.height / 2); } // 選んでいる項目を 2 人が見る（改善 202）
    if (f && f.focus) f.focus({ preventScroll: true }); // 読み上げソフトが選んでいる項目を追えるよう、本当のフォーカスも移す（キーの処理は window で受けるので変わらない）
  }
  hideMenu() { this.menuEl.hidden = true; }

  // ───────── HUD ─────────
  hud(g, app) {
    this.hudEl.hidden = !g;
    if (!g) return;
    const set = (id, html) => { if (this.cache[id] !== html) { this.cache[id] = html; this.$(id).innerHTML = html; } };
    set('h-score', String(g.score).padStart(6, '0'));
    const st = g.kind === 'bonus' ? `ボーナス　${ruby('[' + stripR(g.bonus.def.name) + '|' + g.bonus.def.ruby + ']')}　<b>${Math.ceil(g.bonus.t / 60)}</b>${ruby('[秒|びょう]')}` :
      g.def.lesson ? ruby(g.def.name) : `${g.def.number}${ruby('[面|めん]')}<span class="of12">／12</span><span class="sname">　${ruby(`[${g.def.name}|${g.def.ruby}]`)}</span>${parClock(g)}`;
    set('h-stage', st);
    const lives = Number.isFinite(g.lives) ? '<i class="life"></i>'.repeat(Math.max(0, g.lives)) : '∞';
    set('h-lives', lives);
    const nLeft = g.mush.filter((m) => m.alive).length;
    set('h-left', g.kind === 'bonus' && g.bonus.type !== 'harvest' ? '—' : `<span class="${nLeft > 0 && nLeft <= 3 ? 'few' : ''}"><i class="mush"></i>×${nLeft}</span>`); // 残り 3 匹以下は金色で知らせる
    set('h-gems', MARK_ORDER.map((m, i) => `<span class="gem${g.gemsGot & (1 << i) ? ' got' : ''}">${markSVG(m, 20, !!(g.gemsGot & (1 << i)))}</span>`).join(''));
    const e = g.energy, pw = g.powerT > 0;
    const fill = this.$('h-efill');
    const w = `${(e / C.energyMax) * 100}%`;
    if (fill.style.width !== w) fill.style.width = w;
    this.$('h-ebar').classList.toggle('power', pw);
    this.$('h-ebar').classList.toggle('low', !pw && e < 25);
    set('h-etext', pw ? `むてき ${Math.ceil(g.powerT / 60)}` : `${Math.ceil(e)}`);
    this.banner(g, app);
  }

  banner(g, app) {
    const html = bannerModel(g, app && app.input && app.input.keys).map((l) => l.k === 'h' ? `<h2>${ruby(l.t)}</h2>` : l.k === 'bad' ? `<h2 class="bad">${ruby(l.t)}</h2>`
      : l.k === 'stars' ? `<p class="stars">${'★'.repeat(l.n)}<span>${'★'.repeat(3 - l.n)}</span></p>`
      : l.k === 'stats' ? `<p>${l.parts.map((t) => `<span class="nw">${ruby(t)}</span>`).join(' ')}</p>`
      : `<p${l.k === 'par' ? ' class="par"' : ''}>${ruby(l.t)}</p>`).join('');
    // 記憶の宝: 光る場所と反対側（上下）に出し、覚える間は小さく（光った場所を隠さない）
    const mem = g.kind === 'bonus' && g.bonus.type === 'memory' && g.bonus.spot;
    const cls = `banner${mem && g.bonus.spot.y < 9 ? ' at-bottom' : ''}${mem && g.phase === 'bonus' ? ' mini' : ''}`;
    if (this.bannerEl.className !== cls) this.bannerEl.className = cls;
    if (this.cache.banner !== html) { this.cache.banner = html; this.bannerEl.innerHTML = html; this.bannerEl.hidden = !html; }
  }
}

function stripR(s) { return s; }
// 練習・ヒントの文に出る漢字へ読みがなを付ける（よく出る語だけ）
const AUTO = [['赤', 'あか'], ['青', 'あお'], ['動', 'うご'], ['杭', 'くい'], ['引', 'ひ'], ['掛', 'か'], ['自分', 'じぶん'], ['横切', 'よこぎ'], ['囲', 'かこ'], ['全部', 'ぜんぶ'], ['本番', 'ほんばん'], ['少', 'すこ'], ['減', 'へ'],
  ['植物', 'しょくぶつ'], ['回復', 'かいふく'], ['貯', 'た'], ['秒間', 'びょうかん'], ['芽', 'め'], ['育', 'そだ'], ['宝箱', 'たからばこ'], ['宝', 'たから'], ['隠', 'かく'], ['大', 'おお'], ['教', 'おし'], ['小', 'ちい'], ['盤', 'ばん'], ['以下', 'いか'], ['見', 'み'],
  ['飛', 'と'], ['出', 'だ'], ['集', 'あつ'], ['左右', 'さゆう'], ['同時', 'どうじ'], ['回', 'まわ'], ['列', 'れつ'], ['細長', 'ほそなが'], ['作', 'つく'], ['端', 'はし'], ['一部', 'いちぶ'], ['角', 'かど'], ['追', 'お'], ['込', 'こ'], ['閉', 'と'], ['真', 'ま'], ['中', 'なか'],
  ['分', 'わ'], ['形', 'かたち'], ['口', 'くち'], ['入', 'はい'], ['別々', 'べつべつ'], ['島', 'しま'], ['順番', 'じゅんばん'], ['長', 'なが'], ['輪', 'わ'], ['匂', 'にお'], ['絞', 'しぼ'], ['格子', 'こうし'], ['倍率', 'ばいりつ'], ['上', 'あ'], ['十字', 'じゅうじ'], ['庭', 'にわ'],
  ['攻', 'せ'], ['近', 'ちか'], ['本', 'ほん'], ['組', 'くみ'], ['考', 'かんが'], ['内', 'うち'], ['外', 'そと'], ['二重', 'にじゅう'], ['最後', 'さいご'], ['光', 'ひか'], ['場所', 'ばしょ'], ['覚', 'おぼ'], ['花', 'はな'], ['時間内', 'じかんない'], ['捕', 'つか'], ['周', 'しゅう'],
  ['左', 'ひだり'], ['右', 'みぎ'], ['使', 'つか'], ['秒', 'びょう'], ['月光花', 'げっこうか'], ['止', 'と'], ['水', 'みず'], ['流', 'なが'], ['乗', 'の'], ['速', 'はや'], ['逆', 'さか'], ['遅', 'おそ'], ['敵', 'てき'], ['光', 'ひか'], ['無敵', 'むてき'], ['矢印', 'やじるし'], ['練習', 'れんしゅう'], ['4本', '4ほん'], ['内側', 'うちがわ'], ['1周', '1しゅう'], ['8秒間', '8びょうかん']];
AUTO.sort((a, b) => b[0].length - a[0].length);
export function rubyAuto(s) {
  if (/\[/.test(s)) return s;
  let out = '';
  for (let i = 0; i < s.length;) {
    const hit = AUTO.find(([k]) => s.startsWith(k, i));
    if (hit && /[一-鿿]/.test(hit[0])) { out += `[${hit[0]}|${hit[1]}]`; i += hit[0].length; }
    else { out += s[i]; i++; }
  }
  return out;
}
export { STAGES };
