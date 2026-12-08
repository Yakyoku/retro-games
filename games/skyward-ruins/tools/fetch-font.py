# 同梱フォント SkywardUI.ttf を作り直す：今の収録文字＋画面に出る全文字（tools/font-check.py で集める）を
# Google Fonts の text= サブセット配信（Noto Sans JP Medium・SIL OFL 1.1）から取り直す。
# 文言を足して font-check.py が NG を出したら実行する。使い方: python3 tools/fetch-font.py
import os, sys, urllib.parse, urllib.request, re, importlib.util
from fontTools.ttLib import TTFont
here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('fc', os.path.join(here, 'font-check.py')); fc = importlib.util.module_from_spec(spec); spec.loader.exec_module(fc)
old = TTFont(fc.FONT).getBestCmap()
chars = sorted(set(chr(c) for c in old) | set(fc.collect()), key=ord)
text = ''.join(ch for ch in chars if ch != ' ')
url = 'https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@500&text=' + urllib.parse.quote(text)
css = urllib.request.urlopen(url, timeout=60).read().decode()
src = re.search(r"url\((https://[^)]+)\) format\('truetype'\)", css).group(1)
data = urllib.request.urlopen(src, timeout=60).read()
tmp = fc.FONT + '.new'; open(tmp, 'wb').write(data)
new = TTFont(tmp).getBestCmap()
lost = [ch for ch in chars if ord(ch) not in new and ch != ' ']
print(f'収録 {len(old)} → {len(new)} 字（{len(data) // 1024} KB）、取れなかった文字: {"".join(lost) or "なし"}')
os.replace(tmp, fc.FONT)
