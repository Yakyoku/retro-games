// iPad の Safari（WebKit）で動かない・効かない書き方を、ソースから静的に探す（改善 163）。
// コンテナに WebKit が無く playwright install もしないので、実機の代わりの最低限の点検。目標は Safari 16（iPadOS 16、2022 年）。
// - CSS: Safari が今も（または 18 より前は）-webkit- を要るプロパティを、同じ宣言のまとまりに -webkit- 付きなしで書いていないか
// - JS: Safari 16 に無い API を、存在の確かめ（typeof・?.・in）なしで呼んでいないか
// 使い方: node tools/compat-audit.mjs（問題があれば終了コード 1）。tests/compat.test.js からも呼ぶ
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..');

// Safari で接頭辞が要るプロパティ（括弧は接頭辞なしで動き始めた版）
export const CSS_PREFIX = { 'backdrop-filter': '18', 'user-select': '—', 'text-size-adjust': '—', 'mask-image': '15.4', 'box-decoration-break': '—' };
// Safari 16 に無い JS（括弧は入った版）。存在を確かめてから使っていれば数えない
export const JS_MISSING = [
  { re: /\brequestIdleCallback\s*\(/, name: 'requestIdleCallback（Safari に無い）', key: 'requestIdleCallback' },
  { re: /\bnavigator\.vibrate\s*\(/, name: 'navigator.vibrate（iOS に無い）', key: 'vibrate' },
  { re: /\bOffscreenCanvas\b/, name: 'OffscreenCanvas（16.4）', key: 'OffscreenCanvas' },
  { re: /\.toSorted\(|\.toReversed\(|\.toSpliced\(/, name: 'toSorted など（16）', key: 'to' },
  { re: /\bstatic\s*\{/, name: 'クラスの static ブロック（16.4）', key: 'static' },
  { re: /\bnew\s+AudioContext\s*\(/, name: 'AudioContext（webkitAudioContext の予備が無い）', okIf: /webkitAudioContext/ },
  { re: /\.letterSpacing\s*=/, name: 'canvas の letterSpacing（Safari に無い）', key: 'AudioContext', key: 'letterSpacing' },
  { re: /\bArray\.fromAsync\b/, name: 'Array.fromAsync（16.4）', key: 'fromAsync' },
];
const GUARD = /typeof\s+[\w.]+\s*[!=]==?\s*['"]|\?\.\s*\(|\?\.\w|\bin\s+(navigator|window|globalThis)\b|if\s*\(\s*(window\.|navigator\.|globalThis\.)?\w+\s*\)/;

function files(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { if (f !== 'node_modules') files(p, out); } else if (['.js', '.css', '.html'].includes(extname(f))) out.push(p);
  }
  return out;
}

export function audit() {
  const issues = [], list = [...files(join(here, 'shared')), ...files(join(here, 'experiments')), join(here, 'index.html')];
  for (const f of list) {
    const src = readFileSync(f, 'utf8'), rel = relative(here, f);
    if (/\.(css|html)$/.test(f)) {
      // 宣言のまとまり { ... } ごとに見る（style 属性・<style> の中も同じ形）
      for (const m of src.matchAll(/\{([^{}]*)\}/g)) {
        const body = m[1], line = src.slice(0, m.index).split('\n').length;
        for (const p of Object.keys(CSS_PREFIX)) {
          const plain = new RegExp(`(^|[;\\s"'])${p}\\s*:`).test(body), pre = new RegExp(`-webkit-${p}\\s*:`).test(body);
          if (plain && !pre) issues.push({ file: rel, line, what: `CSS ${p} に -webkit-${p} が無い（Safari ${CSS_PREFIX[p]}）` });
        }
      }
    }
    if (/\.(js|html)$/.test(f)) {
      const lines = src.split('\n');
      lines.forEach((ln, i) => {
        for (const r of JS_MISSING) {
          if (!r.re.test(ln)) continue;
          const ctx = lines.slice(Math.max(0, i - 2), i + 1).join('\n');
          if ((GUARD.test(ctx) && ctx.split('\n').some((l) => GUARD.test(l) && l.includes(r.key))) || (r.okIf && r.okIf.test(ctx))) continue; // 確かめは同じ API の名前を含む行だけ数える
          issues.push({ file: rel, line: i + 1, what: `JS ${r.name}` });
        }
      });
    }
  }
  return { files: list.length, issues };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = audit();
  for (const x of r.issues) console.log(`${x.file}:${x.line} ${x.what}`);
  console.log(`[compat] ${r.files} ファイル・問題 ${r.issues.length} 件（目標 Safari 16）`);
  process.exit(r.issues.length ? 1 : 0);
}
