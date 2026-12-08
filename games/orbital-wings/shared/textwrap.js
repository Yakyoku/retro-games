// ORBITAL WINGS — 文字の折り返し（VR の板など、キャンバスに描く案内文用）
// 日本語の折り返し: まず句点・感嘆符・「／」の後で区切り、それでも幅を超える所は 1 文字ずつ詰めて折る
export function wrapJa(x, text, maxW) {
  const parts = String(text).split(/(?<=[。！？!?／])\s*/).filter(Boolean), out = [];
  for (const p of parts) {
    const prev = out[out.length - 1];
    if (prev != null && x.measureText(prev + p).width <= maxW) { out[out.length - 1] = prev + p; continue; }
    let cur = '';
    for (const ch of p) { if (cur && x.measureText(cur + ch).width > maxW) { out.push(cur); cur = ch.trimStart(); } else cur += ch; }
    if (cur) out.push(cur);
  }
  return out;
}
