// AudioWorklet を 1 本の文字列にまとめる（テスト専用）。Playwright のリクエスト差し替えは
// audioWorklet.addModule の読み込みに効かないので、blob URL で渡すために使う。
// 各モジュールを関数で包み、import { a, b as c } from './x.js' を __m['x.js'] からの取り出しに置きかえる。
const fs = require('fs'), path = require('path');
module.exports = function bundle(dir, entry = 'worklet.js') {
  const done = new Map(), order = [];
  const visit = (f) => {
    if (done.has(f)) return; done.set(f, true);
    let s = fs.readFileSync(path.join(dir, f), 'utf8');
    const deps = [], names = [];
    s = s.replace(/^import\s*\{([^}]*)\}\s*from\s*'\.\/([^']+)';?/gm, (_, list, dep) => {
      deps.push(dep);
      const parts = list.split(',').map((x) => x.trim()).filter(Boolean).map((x) => x.replace(/\s+as\s+/, ': '));
      return `const { ${parts.join(', ')} } = __m['${dep}'];`;
    });
    s = s.replace(/^export\s+(const|let|class|function)\s+([A-Za-z_$][\w$]*)/gm, (_, kw, n) => { names.push(n); return `${kw} ${n}`; });
    if (/^\s*export\b/m.test(s) || /^\s*import\b/m.test(s)) throw new Error('まとめられない書き方: ' + f);
    deps.forEach(visit);
    order.push(`__m['${f}'] = (() => {\n${s}\nreturn { ${names.join(', ')} };\n})();`);
  };
  visit(entry);
  return 'const __m = {};\n' + order.join('\n');
};
