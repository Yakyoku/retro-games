# Unity の画面に出る文字が、同梱フォント（Noto Sans JP のサブセット SkywardUI.ttf）に全部入っているかを確かめる。
# WebGL には OS のフォントへの代替がないので、入っていない文字は空白になって「▼ が出ない」などになる。
# 対象: Runtime の C# の文字列リテラル（<color> などのリッチテキストのタグは除く）、エリア名などの Data/*.json の文字列。
# 使い方: python3 tools/font-check.py （足りない文字があれば一覧を出して終了コード 1）
import json, os, re, sys, glob
from fontTools.ttLib import TTFont
here = os.path.dirname(os.path.abspath(__file__)); A = os.path.join(here, '..', 'unity', 'SkywardRuins', 'Assets', 'SkywardRuins')
FONT = os.path.join(A, 'Fonts', 'SkywardUI.ttf')
used = {}
def collect():
    """画面に出る文字 → 使われるファイルの集合。tools/fetch-font.py からも使う。"""
    def add(text, where):
        text = re.sub(r'</?(color|size|b|i)(=[^>]*)?>', '', text)
        for ch in text:
            if ch in '\n\r\t' or ord(ch) < 0x20: continue
            used.setdefault(ch, set()).add(where)
    for f in glob.glob(os.path.join(A, 'Runtime', '**', '*.cs'), recursive=True) + glob.glob(os.path.join(A, 'Core', '**', '*.cs'), recursive=True):
        src = open(f, encoding='utf-8').read()
        src = re.sub(r'//[^\n]*', '', src)                              # コメントは画面に出ない
        src = re.sub(r'/\*.*?\*/', '', src, flags=re.S)
        for m in re.finditer(r'\$?@?"((?:[^"\\\n]|\\.)*)"', src):
            s = m.group(1)
            if not re.search(r'[^\x00-\x7f]', s) and not re.search(r'[A-Za-z]{2}', s): continue
            add(re.sub(r'\{[^}]*\}', '', s), os.path.relpath(f, A))   # 補間の {式} は除く（数値は別に確認）
    for f in glob.glob(os.path.join(A, 'Data', '*.json')):
        def walk(v):
            if isinstance(v, str): add(v, os.path.relpath(f, A))
            elif isinstance(v, dict): [walk(x) for x in v.values()]
            elif isinstance(v, list): [walk(x) for x in v]
        walk(json.load(open(f, encoding='utf-8')))
    add('0123456789,.-+×%:/', '数値の表示')
    return used

if __name__ == '__main__':
    cmap = TTFont(FONT).getBestCmap(); collect()
    missing = sorted((ch for ch in used if ord(ch) not in cmap), key=ord)
    print(f'画面に出る文字 {len(used)} 種、フォント {len(cmap)} 字、足りない文字 {len(missing)} 種')
    for ch in missing: print(f'  NG U+{ord(ch):04X} {ch!r}  使われる所: {", ".join(sorted(used[ch])[:4])}')
    sys.exit(1 if missing else 0)
