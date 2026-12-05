// 静的点検: 全 HTML の generator メタ・エラー表示・外部 URL の不使用・import 先の存在・MADE WITH CLAUDE の印。
// 使い方: node tools/check.js   （失敗があれば終了コード 1）
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const bad = [];
const files = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    if (['node_modules', 'dist', '.git'].includes(f)) continue;
    const p = join(d, f); const st = statSync(p);
    if (st.isDirectory()) walk(p); else files.push(p);
  }
})(root);

const rel = (p) => relative(root, p);
for (const f of files.filter((f) => f.endsWith('.html'))) {
  const s = readFileSync(f, 'utf8');
  if (!s.includes('<meta name="generator" content="Claude Code">')) bad.push(`${rel(f)}: generator メタがない`);
  if (!/error-overlay\.js/.test(s)) bad.push(`${rel(f)}: error-overlay.js を読んでいない`);
  if (/(src|href)\s*=\s*["']https?:/i.test(s)) bad.push(`${rel(f)}: 外部 URL を読み込んでいる`);
  if (/https?:\/\/(cdn|unpkg|fonts\.|esm\.)/i.test(s)) bad.push(`${rel(f)}: CDN を参照している`);
}
for (const f of files.filter((f) => f.endsWith('.js') && !rel(f).startsWith('tools') && !rel(f).startsWith('tests'))) {
  const s = readFileSync(f, 'utf8');
  if (/from\s+['"]https?:|import\(\s*['"]https?:/.test(s)) bad.push(`${rel(f)}: 外部 URL を import している`);
  for (const m of s.matchAll(/(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const spec = m[1] || m[2];
    if (!spec.startsWith('.')) { if (!(spec === 'three' || spec.startsWith('three/addons/'))) bad.push(`${rel(f)}: 想定外の bare import "${spec}"`); continue; }
    if (!existsSync(resolve(dirname(f), spec))) bad.push(`${rel(f)}: import 先がない "${spec}"`);
  }
}
// 行末のコメント（//）に、後ろのコードが巻き込まれていないか（実際に 4 回起きた: 閉じかっこ・ボタンの描画・星雲の層の向き・効果音の音量）。
// 「日本語の説明の後ろに、空白をはさんでコードらしいもの（代入・関数の呼び出し）が続き、; や } で終わる」行を見つける。説明の途中にコードを書きたいときは /* */ を使う
for (const f of files) {
  if (!f.endsWith('.js') || rel(f).startsWith('tests') || rel(f).startsWith('tools')) continue;
  readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    if (line.trimStart().startsWith('//')) return;
    const m = /(?<![:'"`\\])\/\/([^\n]*)$/.exec(line); if (!m) return;
    const c = m[1];
    if (/[;})]\s*(?:\/\*.*\*\/\s*)?$/.test(c) && /[　-鿿）。、」][)）]? +(?:const |let |var |if \(|for \(|return |[A-Za-z_$][\w$.\[\]']*\s*(?:=[^=]|\(|\.[a-zA-Z_$]+\())/.test(c)) bad.push(`${rel(f)}:${i + 1}: 行末のコメントにコードが巻き込まれているかもしれない（/* */ に直すか、改行する）`);
  });
}
const mustMark = ['index.html'];
for (const m of mustMark) if (!readFileSync(join(root, m), 'utf8').includes('MADE WITH CLAUDE')) bad.push(`${m}: MADE WITH CLAUDE がない`);
for (const m of ['README.md', 'CLAUDE.md']) {
  const head = readFileSync(join(root, m), 'utf8').split('\n').slice(0, 4).join('\n');
  if (!/Claude/.test(head)) bad.push(`${m}: 冒頭に Claude で作った旨の一文がない`);
}
if (bad.length) { console.error('[check] NG\n  ' + bad.join('\n  ')); process.exit(1); }
console.log(`[check] OK（${files.length} ファイル）`);
