// 閉じそうな形の予告の当たり具合の点検（自動・共通コアだけ）。par-bot のボットで全 12 面×3 通りを遊ばせ、毎 tick 2D・3D と同じ
// closePreview（赤 → 掛かった杭 → 青）を計算して、本当に囲めた形（capture の poly）と比べる。
//   予告あり: 囲む直前 0.5 秒（30 tick）の間に予告が出ていたか（出ていなければ「予告なしの囲み」）
//   形の一致: 直前の予告の形と実際の形の重なり（IoU。0.1 単位の格子で数える）
//   数の一致: 直前の予告の「×N」（previewCatch）と実際に捕まえたキノコの子・敵の数が同じか
//   空振り: 予告が 0.3 秒以上続いたのに、消えてから 0.5 秒以内に囲めなかった回数（予告は近づいた合図なので 0 にはならない）
// 結果 docs/preview-audit.json。使い方（作品フォルダで）: node tools/preview-audit.mjs
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runStage } from './par-bot.mjs';
import { closePreview, previewCatch } from '../shared/core/preview.js';
import { C } from '../shared/core/config.js';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');

function inPoly(p, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; }
export function iou(p, q, step = 0.1) {
  const xs = [...p, ...q].map((v) => v.x), ys = [...p, ...q].map((v) => v.y);
  let both = 0, any = 0;
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += step) for (let y = Math.min(...ys); y <= Math.max(...ys); y += step) {
    const a = inPoly({ x, y }, p), b = inPoly({ x, y }, q); if (a && b) both++; if (a || b) any++;
  }
  return any ? both / any : 0;
}

export function audit(seeds = 3) {
  const rows = [];
  for (let s = 0; s < 12; s++) for (let k = 0; k < seeds; k++) {
    const hist = []; let shown = 0, lastEnd = -1e9, ep = 0;
    const st = { catchChecked: 0, catchMatch: 0, caps: 0, withPrev: 0, ious: [], misses: 0, episodes: 0, howNo: {} };
    let tick = 0, pendingEnd = null;
    runStage(s, 1000 + k, (g) => {
      tick++;
      let pv = null;
      if (g.phase === 'play') pv = closePreview([g.red, ...g.rope.anchors.map((a) => g.pegs[a.peg]), g.blue], C.minLoopArea);
      for (const e of g.events) if (e.type === 'capture' && e.items && e.items.length && e.poly) {
        st.caps++;
        const prev = hist.filter((h) => tick - h.t <= 30).pop();
        if (prev) { st.withPrev++; st.ious.push(iou(prev.poly, e.poly)); const real = e.items.filter((it) => it.kind === 'mush' || it.kind === 'patrol' || it.kind === 'chaser').length; if (real) { st.catchChecked++; if (prev.n === real) st.catchMatch++; } }
        else { const how = e.poly.how || 'cross'; st.howNo[how] = (st.howNo[how] || 0) + 1; }
      }
      for (const e of g.events) if (e.type === 'capture' || e.type === 'hint' || e.type === 'untangle') { pendingEnd = null; st.closed = (st.closed || 0) + 1; } // 閉じた（中身なしも含む）ので空振りではない
      if (pv) { hist.push({ t: tick, poly: pv.poly, n: previewCatch(g, pv.poly).length }); if (hist.length > 40) hist.shift(); ep++; if (ep === 1) st.shownN = (st.shownN || 0) + 1; }
      else { if (ep >= 18) pendingEnd = tick; ep = 0; }
      if (pendingEnd !== null && tick - pendingEnd > 30) { st.misses++; pendingEnd = null; }
      if (pv && ep === 1) { st.withItems = st.withItems || 0; if (g.mush.some((m) => m.alive && inPoly(m, pv.poly))) st.withItems++; } // 出た予告の形に中身があったか
      if (ep === 18) st.episodes++;
      void shown; void lastEnd;
    });
    rows.push({ stage: s + 1, seed: 1000 + k, ...st, iouMed: st.ious.length ? +st.ious.sort((a, b) => a - b)[st.ious.length >> 1].toFixed(2) : null });
  }
  const sum = (f) => rows.reduce((a, r) => a + f(r), 0);
  const ious = rows.flatMap((r) => r.ious).sort((a, b) => a - b);
  const howNo = {}; for (const r of rows) for (const [h, n] of Object.entries(r.howNo)) howNo[h] = (howNo[h] || 0) + n;
  return {
    catchChecked: sum((r) => r.catchChecked), catchMatch: sum((r) => r.catchMatch), captures: sum((r) => r.caps), withPreview: sum((r) => r.withPrev), recall: +(sum((r) => r.withPrev) / Math.max(1, sum((r) => r.caps))).toFixed(3),
    iouMedian: ious.length ? +ious[ious.length >> 1].toFixed(2) : null, iouLow10: ious.length ? +ious[Math.floor(ious.length * 0.1)].toFixed(2) : null,
    episodes: sum((r) => r.episodes), emptyEpisodes: sum((r) => r.misses), previewsShown: sum((r) => r.shownN || 0), previewsWithItems: sum((r) => r.withItems || 0), noPreviewByHow: howNo,
    stages: rows.map(({ ious, ...r }) => r),
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = audit(+(process.argv[2] || 3));
  writeFileSync(join(here, 'docs/preview-audit.json'), JSON.stringify({ at: new Date().toISOString(), ...r }, null, 1) + '\n');
  console.log(`囲み ${r.captures}・予告あり ${r.withPreview}（${(r.recall * 100).toFixed(1)}%）・形の一致 中央値 ${r.iouMedian}・下位 10% ${r.iouLow10}・予告 ${r.episodes} 回のうち空振り ${r.emptyEpisodes}`);
  console.log(`×N の一致 ${r.catchMatch}/${r.catchChecked}`);
  console.log('予告なしの囲み（閉じ方別）', JSON.stringify(r.noPreviewByHow), `出た予告 ${r.previewsShown} 回のうち中身あり ${r.previewsWithItems}`);
  for (const s of r.stages) console.log(s.stage, s.seed, `囲み ${s.caps} 予告あり ${s.withPrev} 一致 ${s.iouMed}`, JSON.stringify(s.howNo));
}
