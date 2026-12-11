// Skyward Ruins — 操作の説明の 1 行を、意味の切れ目で 2 行に分ける。InputRouter と core-tests で同じ式を使う。
namespace SkywardRuins.Core
{
    public static class TextBreak
    {
        /// <summary>
        /// 「〜移動・対空…」の形の行を、移動の後（キーボードは「・対空」の前）で改行する。切れ目が無ければそのまま。
        /// 一時停止の見出しで、自動の折り返しが「対地 / X」のようにキー名だけを次の行に残していた（12/11 実ビルドの撮影）。
        /// </summary>
        public static string BindingLine(string s)
        {
            if (string.IsNullOrEmpty(s)) return s;
            int i = s.IndexOf("・対空");
            int m = s.IndexOf("移動・");
            // キーボードは「移動 ↑↓←→・WASD・対空 …」なので「・対空」の前、ほかは「…移動・」の後
            int cut = m >= 0 && (i < 0 || m + 2 < i) && s.IndexOf("WASD") < 0 ? m + 2 : i;
            if (cut <= 0 || cut >= s.Length - 1) return s;
            return s.Substring(0, cut) + "\n" + s.Substring(cut + 1);
        }
    }
}
