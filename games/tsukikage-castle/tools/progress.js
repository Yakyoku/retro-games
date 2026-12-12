// 進捗ページ（progress.html）を progress/scores.json から作る。使い方: node tools/progress.js
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const d = JSON.parse(readFileSync(join(root, 'progress', 'scores.json'), 'utf8'));
const st = JSON.parse(readFileSync(join(root, 'progress', 'state.json'), 'utf8'));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const total = d.criteria.reduce((a, c) => a + c.score, 0), max = d.criteria.length * 10;
const low = Math.min(...d.criteria.map((c) => c.score));
const jst = (iso) => new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString().replace('T', ' ').slice(0, 16) + '（日本時間）';
const rows = d.criteria.map((c) => `<tr${c.score === low ? ' class="low"' : ''}><th scope="row">${esc(c.name)}<small>${esc(c.desc)}</small></th>
<td class="sc"><b>${c.score}</b><span>/10</span><i style="--w:${c.score * 10}%"></i></td><td>${esc(c.reason)}</td><td><ol>${c.plan.map((p) => `<li>${esc(p)}</li>`).join('')}</ol></td></tr>`).join('\n');
const subT = d.criteria.filter((c) => c.subs).map((c) => `<h2>「${esc(c.name)}」の観点別（${c.subs.length} 観点）</h2>
<table><thead><tr><th>観点</th><th>点数</th><th>根拠（測定値・撮影）</th></tr></thead><tbody>
${c.subs.map((x) => `<tr${x.score != null && x.score === Math.min(...c.subs.filter((y) => y.score != null).map((y) => y.score)) ? ' class="low"' : ''}><th scope="row">${esc(x.name)}</th><td class="sc">${x.score == null ? '<span>対象外</span>' : `<b>${x.score}</b><span>/10</span><i style="--w:${x.score * 10}%"></i>`}</td><td>${esc(x.reason)}</td></tr>`).join('\n')}
</tbody></table>`).join('\n');
const hist = d.history.slice().reverse().map((h) => `<li><time>${jst(h.at)}</time> ${esc(h.note)}<br><span class="hs">${d.criteria.map((c) => `${esc(c.name)} ${h.scores[c.id] ?? '-'}`).join('・')}</span></li>`).join('\n');
const html = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="generator" content="Claude Code"><meta name="color-scheme" content="dark">
<title>月影の魔城 — 進捗と自己採点</title><link rel="icon" href="icons/icon.svg" type="image/svg+xml"><script src="shared/error-overlay.js"></script>
<style>
:root{--bg:#07081a;--ink:#f2ead8;--dim:#b9b2a2;--gold:#f3c86a;--line:rgba(243,200,106,.3);--low:#ff8a6a}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.7 "Hiragino Sans","Yu Gothic UI","Meiryo","Noto Sans JP",system-ui,sans-serif}
main{max-width:1180px;margin:0 auto;padding:32px 16px 64px}h1{font:700 clamp(28px,4vw,44px) "Hiragino Mincho ProN","Yu Mincho",serif;margin:0;color:#e8eeff}
h2{font:700 22px "Hiragino Mincho ProN","Yu Mincho",serif;color:var(--gold);margin:40px 0 12px}.lead{color:var(--dim)}
.sum{display:flex;gap:16px;flex-wrap:wrap;margin:16px 0}.sum div{border:1px solid var(--line);border-radius:12px;padding:12px 18px;background:rgba(12,14,34,.7)}.sum b{font-size:28px;color:var(--gold)}
table{width:100%;border-collapse:collapse;font-size:15px}th,td{border-top:1px solid var(--line);padding:12px 10px;vertical-align:top;text-align:left}
thead th{color:var(--dim);font-weight:600;font-size:13px}tbody th{width:15%}tbody th small{display:block;color:var(--dim);font-weight:400;font-size:12px;line-height:1.5;margin-top:4px}
.sc{width:110px;white-space:nowrap}.sc b{font-size:30px}.sc span{color:var(--dim)}.sc i{display:block;height:6px;border-radius:3px;margin-top:6px;background:linear-gradient(90deg,var(--gold) var(--w),rgba(255,255,255,.1) var(--w))}
tr.low th,tr.low .sc b{color:var(--low)}ol{margin:0;padding-left:1.2em}li{margin:2px 0}
.shots{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px}.shots img{width:100%;border-radius:8px;border:1px solid var(--line)}
.wk li{margin:6px 0}.hs{color:var(--dim);font-size:13px}time{color:var(--gold);font-size:13px}
footer{margin-top:48px;color:var(--dim);font-size:14px;border-top:1px solid var(--line);padding-top:14px}
@media (max-width:760px){table,thead,tbody,tr,th,td{display:block}thead{display:none}tbody th{width:auto}td{border-top:none;padding-top:4px}tr{border-top:1px solid var(--line);padding:10px 0}}
</style></head><body><main>
<h1>月影の魔城 — 進捗と自己採点</h1>
<p class="lead">観点ごとに 10 点満点で厳しめに採点し、点数・理由・10 点に上げる具体策を並べています。120 分ごとにいちばん低い観点を 1 つ直し、実際に操作して確かめ、採点し直します。同じ観点で 3 回直しても点が上がらなければ、やり方か観点の立て方を変えます。最終更新 ${jst(d.updated)}</p>${d.schedule ? `<p class="lead">定期実行: ${esc(d.schedule)}</p>` : ''}
<div class="sum"><div>合計 <b>${total}</b> / ${max}</div><div>最低点 <b>${low}</b></div><div>観点 <b>${d.criteria.length}</b></div><div>Netlify 公開 <b style="font-size:18px">1 日 1 回 17 時台</b><br><small>最終公開 ${esc(st.lastNetlifyDeployJst)}</small></div></div>
<h2>観点別の採点</h2>
<table><thead><tr><th>観点</th><th>点数</th><th>理由（実際に操作・撮影して確かめた内容）</th><th>10 点に上げる具体策</th></tr></thead><tbody>
${rows}
</tbody></table>
${subT}
<h2>採点の方法</h2><p>${esc(d.method)}</p>
<h2>週末の実機確認（Claude だけでは確かめられないこと）</h2><ul class="wk">${d.weekend.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
<h2>確かめたときの画面</h2><div class="shots">${['play', 'catacomb', 'boss-tower', 'ipad', 'touch-size', 'touch-targets', 'slow-cpu-boss', 'vr-text', 'vr-far-text', 'loudness', 'softclip', 'contrast', 'geo-dispose', 'set-scroll', 'zukan-hint', 'touch-dir', 'foot-trace', '3d-blend', 'beast-gait', 'enemy-walk', '3d-turn', 'gaze', 'ankle', 'blink-knight', 'com-run', 'land-feet', 'idle-vary', 'blend-spring', 'run-start-feet', 'start-stop', 'biped-scale', 'wall-push', 'enemy-steps', 'jump-kick', 'beast-gallop', 'foot-roll', 'turn-brace', 'skid-dust', 'land-overshoot', 'idle-fidget', 'air-ankle', 'mouth-open', 'look-back', 'low-fps', 'shoulder-twist', 'cam-anchor', 'cape-sim', 'beast-steps', 'crouch-com', 'stop-steps', 'land-run', 'hit-dir', 'run-stride', 'land-idle', 'boss-gait', 'emotes-armor', 'pickup-grab', 'enemy-quirk', 'hit-knock', 'beast-joints', 'tell-cvd', 'hud-phone', 'menu-phone', 'map-phone', 'hud-portrait', 'howto-phone', 'keymap-phone', 'howto-rules', 'howto-portrait', 'hint-phone', 'zukan-phone', 'title-phone', 'ready-jump', 'vr-stage-cycle', 'load-preload', 'floor-steps', 'cam-follow', 'cape-3d', 'land-weight', 'land-reach', 'rev-pixel', 'throw-com', 'start-step', 'bare-fidget', 'idle-rest', 'land-run-absorb', 'heel-lift', 'pickup-held', 'throw-twist', 'stop-overlap', 'enemy-size', 'emote-sad', 'enemy-gaze', 'crouch-heel', 'toe-flex', 'enemy-knee3d', 'run-pushoff', 'sink-death', 'visor-kiai', 'hit-push', 'cue-distinct', 'sfx-sharp', 'melody-jump', 'beast-spine', 'fx-gravity', 'run-bob', '3d', '3d-knight', '3d-enemies', '3d-bosses', 'boss-pixel', 'bare-knight', 'vr-wrist', '3d-terrain', '3d-chunks', 'zukan', 'zukan-tells', 'song-form', 'mix-balance', 'voice-under', 'cue-masking', 'sfx-masking', 'moods', 'emotes', 'pixel-knight', 'knight-keys', 'pixel-enemies', 'pixel-enemies2', 'brute-guard', 'throw-keys', 'smear', 'hit-sparks', 'hitstop', 'boss-intro', 'ambush', 'difficulty-curve', 'lord-forms', 'pause-map', 'portrait-ui', 'fixed-stick', 'keymap', 'terrain-variants', 'frame-profile', 'boss-parts', 'boss-parts-witch', 'boss-parts-lord', 'boss-parts-rest', 'knight-keyframes', 'brute-chest', 'boss-bodies', 'boss-bodies2', 'landmark-detail', 'tower-windows', 'graze', 'climb-crouch-keys', 'secret-room', 'zukan-tells', 'hurt-flash', 'swing', 'bell', 'boss-tell', 'witch-bolt', 'geyser', 'feather-rain', 'fire-erupt', 'lava-tide', 'landmarks', 'far-motion', 'pixel-landmarks', '3d-landmarks', '3d-far-motion', 'death', 'boss-deaths', '3d-drops', 'crumble', 'blink', 'sink', 'stage-map', 'howto-art', 'title'].map((n) => `<img src="progress/shots/${n}.jpg" alt="${n}" loading="lazy">`).join('')}</div>
<h2>採点の履歴</h2><ul>${hist}</ul>
<footer>本作は、Claude Codeのクラウドセッションで制作しました。参考作品：1985年アーケード版『魔界村』／非公式作品　｜　<a href="./" style="color:var(--gold)">トップへ</a></footer>
</main></body></html>
`;
writeFileSync(join(root, 'progress.html'), html);
console.log(`[progress] 合計 ${total}/${max}・最低 ${low} → progress.html`);
