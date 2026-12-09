// コメントに飲み込まれたコードを探す（tools/check.js から使う）。
// 改善 126 で、3D のイガ火の上下 `o.userData.body.position.y = …;` が 1 行の末尾の // コメントの中に入っていて、
// 構文は正しいので node --check でも試験でも見つからず、ずっと実行されていなかったのを見つけた。
// 1 行の中で、文字列と /* */ の外にある最初の // より前にコードがあり、// の後ろが「代入して ; で終わる」「) ; で終わる」
// 「} だけ」「const・let・if・for・return のあとに ; か {」のどれかなら、コードを書いたつもりがコメントになっている疑いとする。
export function findSwallowed(text) {
  const out = [];
  text.split('\n').forEach((ln, i) => {
    let q = null, cut = -1;
    for (let k = 0; k < ln.length - 1; k++) {
      const c = ln[k];
      if (q) { if (c === '\\') { k++; continue; } if (c === q) q = null; continue; }
      if (c === '"' || c === "'" || c === '`') { q = c; continue; }
      if (c === '/' && ln[k + 1] === '*') { const e = ln.indexOf('*/', k + 2); if (e < 0) break; k = e + 1; continue; }
      if (c === '/' && ln[k + 1] === '/') { cut = k; break; }
    }
    if (cut < 0) return;
    const code = ln.slice(0, cut).trim(), com = ln.slice(cut + 2);
    if (!code) return;
    if (/[A-Za-z_$][\w$.\]\[]*\s*(?:=|\+=|-=|\*=)\s*[^=>\s][^;]*;/.test(com) || /\)\s*;\s*$/.test(com.trim()) || /^\s*\}\s*\)?\s*;?\s*$/.test(com) || /\b(const|let|if|for|return)\b[^。、ぁ-んァ-ン一-龯]*[;{]/.test(com)) out.push({ line: i + 1, comment: com.trim().slice(0, 120) });
  });
  return out;
}
