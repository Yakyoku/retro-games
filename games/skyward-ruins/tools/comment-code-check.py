# 行の途中のコメント（//）の後ろに、コードの文（代入や呼び出しで ; で終わるもの）が入り込んでいないかを調べる。
# 例: `a = 1;   // 説明 b = 2;` の b = 2; は実行されない（12/9 に CanvasScaler の Expand 指定がこれで効いていなかった）。
# 使い方: python3 tools/comment-code-check.py  → 見つかった行を表示。0 件なら終了コード 0
import re, sys, pathlib
root = pathlib.Path(__file__).resolve().parent.parent / 'unity/SkywardRuins/Assets/SkywardRuins'
stmt = re.compile(r'(?<![\w.])[A-Za-z_][\w]*(\.[A-Za-z_]\w*)+\s*(=[^=]|\()[^;]*;\s*$')
bad = []
for f in root.rglob('*.cs'):
    for n, line in enumerate(f.read_text(encoding='utf-8').splitlines(), 1):
        code = re.sub(r'"(\\.|[^"\\])*"', '""', line)   # 文字列の中の // は無視
        i = code.find('//')
        if i < 0: continue
        if stmt.search(code[i + 2:]): bad.append(f'{f.relative_to(root)}:{n}: {line.strip()[:160]}')
for b in bad: print(b)
print(f'コメントの後ろに入り込んだコード {len(bad)} 件')
sys.exit(1 if bad else 0)
