// HUD の数字をドット書体（Core/PixelFont）で描く UI 部品。ドット 1 つを四角 1 枚で描くのでテクスチャは使わない。
// 文字が変わった時だけ形を作り直す（Hud が値の変化時にだけ text を入れる）。Shadow などの効果もそのまま使える。
using SkywardRuins.Core;
using UnityEngine;
using UnityEngine.UI;

namespace SkywardRuins
{
    public class PixelText : MaskableGraphic
    {
        string text = "";
        public float dot = 3f;          // ドット 1 つの大きさ（キャンバスの単位）
        public bool alignRight;         // 右寄せ（既定は左寄せ）。どちらも上端に揃える

        public string Text
        {
            get => text;
            set { if (value == text) return; text = value ?? ""; SetVerticesDirty(); }
        }

        protected override void OnPopulateMesh(VertexHelper vh)
        {
            vh.Clear();
            var r = GetPixelAdjustedRect();
            float w = PixelFont.Width(text) * dot;
            float x0 = alignRight ? r.xMax - w : r.xMin, y0 = r.yMax;
            var c = (Color32)color;
            for (int i = 0; i < text.Length; i++)
            {
                char ch = text[i];
                for (int y = 0; y < PixelFont.H; y++)
                    for (int x = 0; x < PixelFont.W; x++)
                    {
                        if (!PixelFont.Dot(ch, x, y)) continue;
                        float px = x0 + (i * PixelFont.Advance + x) * dot, py = y0 - (y + 1) * dot;
                        int v = vh.currentVertCount;
                        vh.AddVert(new Vector3(px, py), c, Vector2.zero);
                        vh.AddVert(new Vector3(px, py + dot), c, Vector2.zero);
                        vh.AddVert(new Vector3(px + dot, py + dot), c, Vector2.zero);
                        vh.AddVert(new Vector3(px + dot, py), c, Vector2.zero);
                        vh.AddTriangle(v, v + 1, v + 2); vh.AddTriangle(v + 2, v + 3, v);
                    }
            }
        }
    }
}
