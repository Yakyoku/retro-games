# 画面の文字が背景から読めるかを、実ビルドの撮影から測る（WCAG のコントラスト比。小さい文字の目安 4.5:1、大きい文字 3:1）。
# 指定した範囲の画素のうち、文字色に近いものを除いた残りを背景とみなし、背景の明るさの中央と明るい側 90% で比を出す（明るい所に重なった時がいちばん読みにくい）。
# 文字の影・縁取りは背景に数えるので、影の効果も含めた比になる。
# 2026-12-12 「評価が 3 回上がらなければ視点を変える」決まりで、画面まわりを「不具合探し」から「遊ぶ人が読めるか」の測定に切り替えて作った。
# 使い方: python3 tools/text-contrast.py <画像> <CSS 幅>x<CSS 高さ> <x0,y0,x1,y1（CSS）> <文字色 #rrggbb> [名前]
import sys
from PIL import Image
def lum(c):
    def ch(v):
        v /= 255; return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = c[:3]; return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)
def measure(path, view, rect, color):
    W, H = map(int, view.split('x')); im = Image.open(path).convert('RGB').resize((W, H))
    x0, y0, x1, y1 = rect; tc = tuple(int(color[i:i + 2], 16) for i in (1, 3, 5))
    bg = []
    for y in range(int(y0), int(y1)):
        for x in range(int(x0), int(x1)):
            p = im.getpixel((x, y))
            if sum((p[i] - tc[i]) ** 2 for i in range(3)) < 60 ** 2: continue   # 文字の画素
            bg.append(lum(p))
    bg.sort(); Lt = lum(tc)
    def ratio(Lb): a, b = max(Lt, Lb), min(Lt, Lb); return (a + 0.05) / (b + 0.05)
    med, p90 = bg[len(bg) // 2], bg[int(len(bg) * 0.9)]
    return ratio(med), ratio(p90)
if __name__ == '__main__':
    path, view, rect, color = sys.argv[1:5]; name = sys.argv[5] if len(sys.argv) > 5 else ''
    m, w = measure(path, view, [float(v) for v in rect.split(',')], color)
    print(f"{'OK' if w >= 4.5 else 'NG'}  {name}  背景の中央で {m:.1f}:1  明るい所で {w:.1f}:1（目安 4.5:1）")
