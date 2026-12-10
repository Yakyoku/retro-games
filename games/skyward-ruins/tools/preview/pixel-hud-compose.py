# HUD の得点・ハイスコアをドット書体（Core/PixelFont）にした見た目の合成。
# 実ビルドの撮影から SCORE の文字を消し（下の地面で埋める）、core-tests の pixelfont 見本で描き直して前後を並べる。
# 使い方: python3 tools/preview/pixel-hud-compose.py <撮影.png> <pixelfont 見本.txt> <出力.png>
import sys
from PIL import Image, ImageDraw
src, sample, out = sys.argv[1:4]
im = Image.open(src).convert("RGB")
rows = open(sample).read().split("\n")
blocks, cur = [], []
for r in rows:
    if r == "":
        if cur: blocks.append(cur); cur = []
    else: cur.append(r)
gx = 257  # 2D のゲーム画面の左端（撮影 960×600 の横長）
after = im.copy()
after.paste(im.crop((gx, 80, gx + 200, 150)), (gx, 0))   # 元の SCORE を地面で隠す
d = ImageDraw.Draw(after)
def draw(block, x0, y0, dot, color):
    for sx, sy, col in ((2, 2, (0, 0, 0)), (0, 0, color)):   # Hud の Shadow(2,-2) と同じ影
        for y, line in enumerate(block):
            for x, ch in enumerate(line):
                if ch == "#":
                    px, py = x0 + x * dot + sx, y0 + y * dot + sy
                    d.rectangle([px, py, px + dot - 1, py + dot - 1], fill=col)
draw(blocks[0], gx + 10, 9, 2.6, (242, 245, 250))      # SCORE（Ink・ドット 2.6）
draw(blocks[1], gx + 10, 38, 2.2, (255, 209, 89))    # HI（Accent・ドット 2.2）
w, h = 300, 90
canvas = Image.new("RGB", (w * 2 * 2 + 12, h * 2), (20, 20, 24))
canvas.paste(im.crop((gx, 0, gx + w, h)).resize((w * 2, h * 2), Image.NEAREST), (0, 0))
canvas.paste(after.crop((gx, 0, gx + w, h)).resize((w * 2, h * 2), Image.NEAREST), (w * 2 + 12, 0))
canvas.save(out)
after.save(out.replace(".png", "-full.png"))
