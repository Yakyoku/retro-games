// お知らせの帯の中身（2D の DOM と VR の板の両方がここから作る。片方だけ文面が変わらないように）
// 戻り値は行の配列。k: h＝見出し・bad＝見出し（赤）・p＝本文・par＝金色の補足・stars＝星の数・stats＝折り返さないまとまりの列
import { C } from '../core/config.js';
import { parSec, stageSec } from '../core/game.js';
import { rubyAuto, parLine, starHint } from './dom-ui.js';
import { withKeyNames } from './input.js';

/** keys: キー設定（2D の帯だけ渡す。VR はスティックで動かすので練習の説明はそのまま） */
export function bannerModel(g, keys = null) {
  const L = [];
  if (g.phase === 'intro') {
    if (g.def.lesson) { L.push({ k: 'h', t: g.def.name }); for (const s of g.def.steps) L.push({ k: 'p', t: rubyAuto(keys ? withKeyNames(s, keys) : s) }); }
    else { L.push({ k: 'h', t: `${g.def.number}[面|めん]　[${g.def.name}|${g.def.ruby}]` }, { k: 'p', t: rubyAuto(g.def.tip) }, { k: 'par', t: parLine(g.def) }); }
  } else if (g.phase === 'bonusIntro') {
    L.push({ k: 'h', t: `ボーナス　[${g.bonus.def.name}|${g.bonus.def.ruby}]` }, { k: 'p', t: rubyAuto(g.bonus.def.tip) }, { k: 'par', t: `[制限|せいげん] ${C.bonusSec}[秒|びょう]` });
  } else if (g.phase === 'clear') {
    L.push({ k: 'h', t: 'クリア！' });
    if (g.stars) {
      L.push({ k: 'stars', n: g.stars });
      L.push({ k: 'stats', parts: [`${stageSec(g.stageTicks)}[秒|びょう]`, `（[目標|もくひょう] ${parSec(g.def)}[秒|びょう]）`, `ミス ${g.stageMisses}`] });
      const h = starHint(g); if (h) L.push({ k: 'par', t: h });
      if (g.newBest && g.newBest.stage === g.def.number && g.newBest.stars === g.stars) L.push({ k: 'par', t: '[自己|じこ]ベスト[更新|こうしん]！' });
    }
    if (g.pendingBonus) L.push({ k: 'p', t: '[宝|たから]がそろった！　ボーナスへ' });
  } else if (g.phase === 'miss') {
    L.push({ k: 'bad', t: 'ミス' });
    if (g.lastMiss) L.push({ k: 'p', t: g.lastMiss.cause === 'energy' ? 'エネルギーが0になった' : '[敵|てき]にさわった' });
    if (Number.isFinite(g.lives) && g.lives > 0) L.push({ k: 'p', t: `[残機|ざんき] ${g.lives}　[面|めん]の[最初|さいしょ]から` });
  } else if (g.phase === 'bonusEnd') L.push({ k: 'h', t: `${g.bonus.great ? 'すごい！ ' : ''}ボーナス ${g.bonus.points}[点|てん]` });
  else if (g.phase === 'gameover') L.push({ k: 'bad', t: 'ゲームオーバー' });
  else if (g.phase === 'complete') L.push({ k: 'h', t: g.mode === 'arcade' ? '[全|ぜん]12[面|めん]クリア！' : 'クリア！' });
  else if (g.kind === 'bonus' && g.bonus.type === 'memory' && g.bonus.showT > 0) L.push({ k: 'p', t: '[光|ひか]った[場所|ばしょ]を[覚|おぼ]えよう' });
  return L;
}

/** VR の板の行（文字列）。星は見出しの行に並べ、まとまりは全角の空白でつなぐ */
export function bannerText(g) {
  const out = [];
  for (const l of bannerModel(g)) {
    if (l.k === 'stars') out[0] += ` ${'★'.repeat(l.n)}${'☆'.repeat(3 - l.n)}`;
    else if (l.k === 'stats') out.push(l.parts.join('　'));
    else out.push(l.t);
  }
  return out;
}
