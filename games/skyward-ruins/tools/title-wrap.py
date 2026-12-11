# タイトルの 2 段組（左の段）で、副題と制作注記が決めた位置の改行で収まるかを、ゲームのフォント（SkywardUI.ttf）で測る。
# Unity の Text の最適サイズ（resizeTextForBestFit）を真似て、行が枠の幅に収まり、行数 × 行の高さが枠の高さに収まる最大の大きさを探す。
# 2026-12-11 実ビルド（run 48803104600）の 16:10 で副題が「…シュー」で切れ、注記の 3 行目に「た。」だけが出ていたのを受けて作った。
# スマホ横は画面の CSS 幅 × 600 ÷ CSS 高さ がキャンバスの幅（844×390 なら 1298）。文字の CSS での大きさは 大きさ × CSS 高さ ÷ 600（844×390 で副題 19 → 約 12px）
# 使い方: python3 tools/title-wrap.py
import os, sys
from PIL import ImageFont
HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, '..', 'unity', 'SkywardRuins', 'Assets', 'SkywardRuins', 'Fonts', 'SkywardUI.ttf')
LINE = 1.45   # Noto Sans JP の行の高さ（em）。Unity の Text は font.lineHeight × lineSpacing(1)
def fits(text, size, w, h):
    f = ImageFont.truetype(FONT, size * 4)   # 4 倍で測って誤差を減らす
    lines = text.split('\n')
    return all(f.getlength(l) / 4 <= w for l in lines) and len(lines) * size * LINE <= h + 0.5
def best(text, lo, hi, w, h):
    for s in range(hi, lo - 1, -1):
        if fits(text, s, w, h): return s
    return None
SUB_WIDE = "空の遺跡 — 対空と対地を撃ち分ける\n縦スクロール・シューティング"
NOTE_WIDE = "このゲームは Claude Code の\nクラウドセッションで制作しました。"
bad = 0
# 2 段組になる画面：キャンバス（参照 600×600・Expand）の幅 pw。左の段の幅 = pw - WideMenuW - 24 - 8、帯の高さ 250
for name, pw in [("16:10（960×600）", 960), ("16:9（1067×600）", 1067), ("21:9（1400×600）", 1400), ("スマホ横（844×390 → 1298×600）", 1298), ("スマホ横（932×430 → 1301×600）", 1301)]:
    mw = min(max(pw - 24 - 352, 584), 700); col = pw - mw - 24 - 8; H = 250
    sub = best(SUB_WIDE, 14, 24, col - 40, (0.52 - 0.30) * H)
    note = best(NOTE_WIDE, 15, 28, col * 0.94 - 24, (0.29 - 0.02) * H - 8)
    ok = sub is not None and note is not None
    bad += not ok
    print(f"{'OK' if ok else 'NG'}  {name}  左の段 {col:.0f}  副題 {sub}  注記 {note}")
print("すべて収まる" if not bad else f"収まらない画面 {bad}"); sys.exit(1 if bad else 0)
