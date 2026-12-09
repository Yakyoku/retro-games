// VR の板（canvas）の文字の折り返し。[漢字|かな] の読みがなつきの文を、読みがなのかたまりを割らずに 1〜2 行に収める（vrui.js が使う。node の試験からも読める）
/** [漢字|かな] を {t, r} の列に */
export function segs(s) {
  const out = []; let last = 0; const re = /\[([^|\]]+)\|([^\]]+)\]/g; let m;
  while ((m = re.exec(s))) { if (m.index > last) out.push({ t: s.slice(last, m.index) }); out.push({ t: m[1], r: m[2] }); last = re.lastIndex; }
  if (last < s.length) out.push({ t: s.slice(last) });
  return out;
}

/** 1 行を幅 maxW に収める: base の大きさで入ればそのまま、min まで縮めて入ればその大きさ、入らなければ 2 行に分ける。
 * 分け目は読みがなのかたまりを割らない文字の境目（かっこの内側・句読点の前は除く）。両方が幅に入るなら句読点の後、次にかっこ・空白の後を優先し、
 * その中で長いほうの行がいちばん短くなる所。戻り値は [{s, size}] */
export function fitLine(g, s, maxW, base, min, font = 'sans-serif') {
  const width = (t, size) => { g.font = `600 ${size}px ${font}`; return segs(t).reduce((a, p) => a + g.measureText(p.t).width, 0); };
  const w = width(s, base);
  const shrink = (t) => { const tw = width(t, base); return { s: t, size: tw > maxW ? Math.max(Math.floor(base * maxW / tw), 1) : base }; };
  if (w <= maxW) return [{ s, size: base }];
  if (w * min / base <= maxW) return [{ s, size: Math.floor(base * maxW / w) }];
  const tok = segs(s).flatMap((p) => (p.r ? [`[${p.t}|${p.r}]`] : [...p.t]));
  // 分け目の候補: 開きかっこの後・閉じかっこや句読点の前では分けない。両方が幅に入る候補のうち、句読点の後→かっこ・空白の後の順に優先し、次に長いほうの行が短いもの
  let best = null;
  for (let k = 1; k < tok.length; k++) {
    const a = tok.slice(0, k).join(''), b = tok.slice(k).join('').replace(/^[\s　]+/, '');
    if (!b || /[（「『(]$/.test(a) || /^[）」』)、。・〜ー]/.test(b)) continue;
    const m = Math.max(width(a, base), width(b, base)), fits = m <= maxW, punct = /[、。]$/.test(a) ? 0 : /[・）」　 ]$/.test(a) ? 1 : 2;
    const key = [fits ? 0 : 1, fits ? punct : 2, m];
    if (!best || key[0] < best.key[0] || (key[0] === best.key[0] && (key[1] < best.key[1] || (key[1] === best.key[1] && key[2] < best.key[2])))) best = { key, a, b };
  }
  if (!best) return [shrink(s)];
  return [best.a, best.b].map(shrink);
}
