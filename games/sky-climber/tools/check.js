// 静的点検: 全 HTML の generator メタ・エラー表示・外部 URL の不使用・import 先の存在・トップページの制作注釈。
// 使い方: node tools/check.js（失敗があれば終了コード 1）
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const bad = [], files = [];
(function walk(d) { for (const f of readdirSync(d)) { if (['node_modules', 'dist', '.git'].includes(f)) continue; const p = join(d, f); const st = statSync(p); if (st.isDirectory()) walk(p); else files.push(p); } })(root);
const rel = (p) => relative(root, p);
for (const f of files.filter((f) => f.endsWith('.html'))) {
  const s = readFileSync(f, 'utf8');
  if (!s.includes('<meta name="generator" content="Claude Code">')) bad.push(`${rel(f)}: generator メタがない`);
  if (!/error-overlay\.js/.test(s)) bad.push(`${rel(f)}: error-overlay.js を読んでいない`);
  if (/(src|href)\s*=\s*["']https?:/i.test(s)) bad.push(`${rel(f)}: 外部 URL を読み込んでいる`);
}
for (const f of files.filter((f) => f.endsWith('.js') && rel(f).startsWith('src'))) {
  const s = readFileSync(f, 'utf8');
  if (/from\s+['"]https?:|import\(\s*['"]https?:/.test(s)) bad.push(`${rel(f)}: 外部 URL を import している`);
  for (const m of s.matchAll(/(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const spec = m[1] || m[2];
    if (!spec.startsWith('.')) { if (!(spec === 'three' || spec.startsWith('three/addons/'))) bad.push(`${rel(f)}: 想定外の bare import "${spec}"`); continue; }
    if (!existsSync(resolve(dirname(f), spec))) bad.push(`${rel(f)}: import 先がない "${spec}"`);
  }
}
// 構文チェック: ブラウザーで読む全モジュール（テストが import しない app.js などの書き損じを push 前に止める）
for (const f of files.filter((f) => f.endsWith('.js') && rel(f).startsWith('src') && !rel(f).endsWith('error-overlay.js'))) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { bad.push(`${rel(f)}: 構文エラー ${String(e.stderr || e.message).split('\n').slice(0, 3).join(' ')}`); }
}
// フォントの収録漏れ: 画面と文で使っている字（コメントを除く）が、同梱の日本語フォントに入っているか。文言を足したら tools/make-font.py で作り直す
{ const cov = existsSync(join(root, 'fonts/chars.txt')) ? new Set(readFileSync(join(root, 'fonts/chars.txt'), 'utf8')) : null;
  const OUTSIDE = new Set('✋✔❚🔒');   /* 元の Noto Sans JP にも無い絵文字・記号（端末の字体に任せる） */
  if (!cov) bad.push('fonts/chars.txt がない（tools/make-font.py で作る）');
  else { const miss = new Map();
    for (const f of files.filter((f) => /\.(html|js)$/.test(f) && (rel(f).startsWith('src') || !rel(f).includes('/')))) {
      const s = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
      for (const ch of s) if (ch.codePointAt(0) > 0x7f && !cov.has(ch) && !OUTSIDE.has(ch)) miss.set(ch, rel(f)); }
    if (miss.size) bad.push(`フォントに無い字 ${[...miss].map(([c, f]) => c + '（' + f + '）').join(' ')} → tools/make-font.py で作り直す`); } }
const top = readFileSync(join(root, 'index.html'), 'utf8');
const NOTE = '本ゲームはClaude Codeのクラウドセッションで制作しました。';
if (!top.includes(`<span>${NOTE}</span>`)) bad.push('index.html: トップページ下部の制作注釈（テキスト）がない');
for (const m of ['README.md', 'CLAUDE.md']) { if (!existsSync(join(root, m))) { bad.push(`${m} がない`); continue; } const head = readFileSync(join(root, m), 'utf8').split('\n').slice(0, 4).join('\n'); if (!/Claude/.test(head)) bad.push(`${m}: 冒頭に Claude で作った旨の一文がない`); }
if (bad.length) { console.error('[check] NG\n  ' + bad.join('\n  ')); process.exit(1); }
console.log(`[check] OK（${files.length} ファイル）`);
